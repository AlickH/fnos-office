/**
 * Office 应用前端入口：从飞牛双击文件进来时，URL 带 ?path=<NAS 路径>。
 * 负责：按扩展名选对 vibeoffice 子应用 → 并行拉取文件字节与加载子应用 → 注入打开 → 接管保存。
 */
(function () {
  'use strict';

  // 接口与静态资源的根路径。
  // 不能依赖 location.pathname：网关可能把页面加载在 /app/ 而不是
  // /app/<appname>/，此时相对路径会解析成 /app/xxx 而 404。
  // 应用名固定，直接写死最可靠；本地调试时可用 window.__OFFICE_BASE 覆盖。
  var BASE = window.__OFFICE_BASE || '/app/fnosoffice/';

  var APP_BY_EXT = {
    docx: 'quire', docm: 'quire', dotx: 'quire', dotm: 'quire',
    rtf: 'quire', htm: 'quire', html: 'quire', txt: 'quire', md: 'quire', markdown: 'quire', zip: 'quire',
    xlsx: 'ledger', xlsm: 'ledger', xltx: 'ledger', xltm: 'ledger', csv: 'ledger', tsv: 'ledger', xml: 'ledger',
    pptx: 'lectern', pptm: 'lectern', ppsx: 'lectern', ppsm: 'lectern', potx: 'lectern', potm: 'lectern',
    // 老格式：后端会先转成对应 OOXML，前端按转换后的类型选应用
    doc: 'quire', xls: 'ledger', ppt: 'lectern',
  };

  // 走 openFile(File) 的扩展名：非 OOXML 的文本类，必须由各子应用自己的读取器解析
  var OPEN_BY_FILE = { txt: 1, htm: 1, html: 1, md: 1, markdown: 1, rtf: 1, zip: 1 };

  // 只有 quire 提供 openBytes(字节)；ledger/lectern 只认 openFile(File)，
  // 对它们调用 openBytes 会静默失败并停在欢迎页，所以这两个子应用强制走 openFile。
  var APP_HAS_OPENBYTES = { quire: 1 };

  // 大文档段落阈值：超过此数量的 docx 自动启用极速流式视图，避免 200+ 页同步分页拖死同源桌面主线程
  var LARGE_DOC_BLOCKS = 1500;

  var MIME_BY_EXT = {
    txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown',
    htm: 'text/html', html: 'text/html', rtf: 'application/rtf',
    csv: 'text/csv', tsv: 'text/tab-separated-values', xml: 'application/xml',
    zip: 'application/zip',
  };

  var BUILD = '2026-12-06-REV9';   // 排查用：加载时会打印，可判断浏览器拿的是哪版
  if (window.console) console.log('[Office] script build =', BUILD);

  var tBoot = performance.now();
  var perf = { ua: navigator.userAgent, fetchMs: 0, frameMs: 0, readMs: 0, renderMs: 0, blocks: 0, view: '' };
  var state = { path: '', name: '', ext: '', app: 'quire', data: null, convertedFrom: '', opened: false, frameReady: false };

  function param(name) {
    var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search + '&' + location.hash);
    return m ? decodeURIComponent(m[1]) : '';
  }

  // 直接拿二进制：不走 JSON+base64。几 MB 的文件若用 atob 加逐字节循环，
  // 会在主线程上卡死数秒；arrayBuffer 由浏览器原生实现，不阻塞 UI。
  function apiRead(path) {
    var t0 = performance.now();
    return fetch(BASE + 'api/raw?path=' + encodeURIComponent(path), { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            throw new Error(j.error || ('HTTP ' + r.status));
          });
        }
        var name = decodeURIComponent(r.headers.get('X-Office-Name') || '');
        var ext = r.headers.get('X-Office-Ext') || '';
        var from = r.headers.get('X-Office-From') || '';
        return r.arrayBuffer().then(function (buf) {
          perf.fetchMs = Math.round(performance.now() - t0);
          return {
            ok: true, name: name, ext: ext, converted_from: from,
            data: new Uint8Array(buf),
          };
        });
      });
  }

  function apiWrite(path, bytes, encoding) {
    var payload;
    if (encoding === 'base64') {
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      payload = { path: path, encoding: 'base64', data: btoa(bin) };
    } else {
      payload = { path: path, encoding: 'utf-8', data: new TextDecoder().decode(bytes) };
    }
    return fetch(BASE + 'api/write', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(function (r) { return r.json(); });
  }

  function showError(msg) {
    var fr = frame();
    if (fr) fr.style.display = 'none';
    var box = document.getElementById('office-error');
    if (!box) return;
    box.textContent = msg;
    box.style.display = 'block';
  }

  function frame() {
    return document.getElementById('vo-frame');
  }

  function openInFrame() {
    var f = frame();
    if (!f) return;
    f.style.display = '';
    // 带 ?new 参数跳过 VibeOffice 默认构建并渲染示例欢迎文档（节省一次完整排版）
    var target = BASE + 'vendor/vibeoffice/' + state.app + '/index.html?new';
    var t0 = performance.now();
    f.onload = function () {
      perf.frameMs = Math.round(performance.now() - t0);
      state.frameReady = true;
      tryInject(f);
    };
    f.src = target;
  }

  var injectTimer = 0;
  function tryInject(f) {
    if (state.opened || !state.data || !state.frameReady) return;
    if (injectTimer) return;
    var win = f.contentWindow;
    var tries = 0;
    injectTimer = setInterval(function () {
      tries++;
      if (state.opened) { clearInterval(injectTimer); injectTimer = 0; return; }
      try {
        var app = win.L && win.L.app;
        if (app && state.data) {
          var useFile = OPEN_BY_FILE[state.ext] || !APP_HAS_OPENBYTES[state.app];
          if (useFile && app.openFile) {
            clearInterval(injectTimer); injectTimer = 0;
            state.opened = true;
            var mime = MIME_BY_EXT[state.ext] || 'application/octet-stream';
            var file = new win.File([state.data], state.name, { type: mime });
            var t0 = performance.now();
            Promise.resolve(app.openFile(file)).then(function () {
              perf.renderMs = Math.round(performance.now() - t0);
              logPerf();
            });
            hookSave(win);
          } else if (state.app === 'quire' && app.readDocx && app.loadDoc) {
            clearInterval(injectTimer); injectTimer = 0;
            state.opened = true;
            openQuireOptimized(win, app);
            hookSave(win);
          } else if (app.openBytes) {
            clearInterval(injectTimer); injectTimer = 0;
            state.opened = true;
            app.openBytes(state.data, state.name, {});
            hookSave(win);
          }
        }
      } catch (e) { /* 跨文档访问未就绪，继续等 */ }
      if (tries > 200) { clearInterval(injectTimer); injectTimer = 0; }
    }, 50);
  }

  function openQuireOptimized(win, app) {
    var tRead0 = performance.now();
    var bytes = state.data;
    var buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    app.readDocx(buf, state.name, {}).then(function (res) {
      perf.readMs = Math.round(performance.now() - tRead0);
      var doc = res.doc;
      var blocks = (doc && doc.main && doc.main.blocks) ? doc.main.blocks.length : 0;
      perf.blocks = blocks;

      // 超大文档（如 >1500 段 / 上百页）先切换到流式视图（normal），跳过逐段同步分页回流，秒开且不卡死 fnOS 桌面
      var isLarge = blocks > LARGE_DOC_BLOCKS;
      if (isLarge && win.L && win.L.layout) {
        app.view = 'normal';
        win.L.layout.view = 'normal';
        var sc = win.document.getElementById('scroller');
        if (sc) sc.classList.add('flowview');
      }
      perf.view = (win.L && win.L.layout && win.L.layout.view) || 'print';

      var tRender0 = performance.now();
      var titleName = String(state.name || 'Document').replace(/\.(docx|docm|dotx|dotm)$/i, '');
      app.loadDoc(doc, titleName, { saved: true, type: 'docx', newWindow: false });
      perf.renderMs = Math.round(performance.now() - tRender0);
      logPerf();

      if (isLarge) {
        toast('大文档（' + blocks + ' 段）已启用极速流式视图，可在左下角切换打印分页视图');
      }
    }).catch(function (e) {
      showError('解析文档失败：' + (e && e.message ? e.message : e));
    });
  }

  function logPerf() {
    if (!window.console) return;
    perf.totalMs = Math.round(performance.now() - tBoot);
    perf.fileKB = state.data ? Math.round(state.data.byteLength / 1024) : 0;
    console.log('[Office perf]', JSON.stringify(perf));
  }

  function hookSave(win) {
    // 不能拦 createObjectURL：VibeOffice 加载文档时也会用它处理图片，会误触发保存。
    // 改为包装 A.save —— 只有用户点保存才会走到这里，直接用它的返回值取字节。
    try {
      var app = win.L && win.L.app;
      if (!app || typeof app.save !== 'function' || app.save.__hooked) return;
      var origSave = app.save;
      var wrapped = function () {
        var ret = origSave.apply(app, arguments);
        Promise.resolve(ret).then(function (out) {
          toBytesAsync(out).then(function (bytes) {
            if (!bytes) return;
            if (state.convertedFrom) {
              // 转换预览：不写回原 .doc，只提示
              toast('老格式为转换预览，原 .' + state.convertedFrom + ' 未被修改');
              return;
            }
            apiWrite(state.path, bytes, 'base64').then(function (r) {
              if (r && r.ok) toast('已保存到 NAS');
              else toast('保存失败：' + ((r && r.error) || '未知错误'));
            });
          });
        }).catch(function (e) {
          toast('保存失败：' + (e && e.message ? e.message : e));
        });
        return ret;
      };
      wrapped.__hooked = true;
      app.save = wrapped;
    } catch (e) { /* 忽略 */ }
  }

  function toBytesAsync(out) {
    if (!out) return Promise.resolve(null);
    if (out instanceof Uint8Array) return Promise.resolve(out);
    if (out instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(out));
    if (typeof out.arrayBuffer === 'function') {
      return out.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }
    return Promise.resolve(null);
  }

  function toast(msg) {
    var el = document.getElementById('office-toast');
    if (!el) { alert(msg); return; }
    el.textContent = msg;
    el.style.opacity = '1';
    setTimeout(function () { el.style.opacity = '0'; }, 3500);
  }

  function init() {
    state.path = param('path');
    if (!state.path) {
      var fr = frame();
      if (fr) {
        fr.style.display = '';
        fr.src = BASE + 'vendor/vibeoffice/index.html';
      }
      return;
    }
    state.name = state.path.split('/').pop();
    state.ext = (state.name.split('.').pop() || '').toLowerCase();
    state.app = APP_BY_EXT[state.ext] || '';
    if (!state.app) {
      showError('暂不支持打开 .' + state.ext + ' 文件。请右键使用系统「Office文档」打开。');
      return;
    }
    try { document.title = state.name ? state.name + ' - Office' : 'Office'; } catch (e) { /* 标题失败不影响打开 */ }

    // 关键优化：iframe 静态资源加载 与 /api/raw 文件拉取 并行发起，省掉一整个串行等待
    openInFrame();
    apiRead(state.path).then(function (r) {
      if (!r || !r.ok) {
        showError((r && r.error) || '读取文件失败');
        return;
      }
      state.data = r.data;
      if (r.converted_from) {
        state.convertedFrom = r.converted_from;
        state.ext = r.ext;              // 后端已换成 docx/xlsx/pptx
        state.app = APP_BY_EXT[state.ext] || state.app;
        toast('已把 .' + r.converted_from + ' 转换为 .' + r.ext + ' 预览');
      }
      var f = frame();
      if (f) tryInject(f);
    }).catch(function (e) {
      showError(e && e.message ? e.message : ('读取文件失败：' + e));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
