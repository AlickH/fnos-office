const { webkit } = require('/Users/alick/.npm/_npx/705bc6b22212b352/node_modules/playwright-core');
const fs = require('fs');
const BASE = '/Users/alick/Developer/fnos-office/app/app/ui/';
const cases = [
  ['docx', '/tmp/otest/converted.docx','quire'],
  ['xlsx', '/tmp/otest/t.xlsx',    'ledger'],
  ['pptx', '/tmp/otest/t.pptx',    'lectern'],
];
(async () => {
  const b = await webkit.launch();
  for (const [ext, file, app] of cases) {
    const p = await (await b.newContext({ viewport:{width:1400,height:900} })).newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message.split('\n')[0]));
    await p.route('**/api/read*', async route => {
      const data = fs.readFileSync(file);
      await route.fulfill({ status:200, contentType:'application/json',
        body: JSON.stringify({ ok:true, path:file, name:file.split('/').pop(), size:data.length,
          ext, encoding:'base64', data:data.toString('base64') })});
    });
    await p.route('**/api/write', r => r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'}));
    await p.goto('http://127.0.0.1:8799/index.html?path=' + encodeURIComponent(file),
                 { waitUntil:'networkidle', timeout:40000 }).catch(e=>errs.push('goto:'+e.message));
    await p.waitForTimeout(7000);
    // 读 iframe 内部是否真的渲染了文档内容（不是欢迎页）
    const st = await p.evaluate(() => {
      const f = document.getElementById('vo-frame');
      try {
        const doc = f.contentDocument;
        // 右侧常驻 Getting Started 面板会干扰判断，先剔除它
        const clone = doc.body.cloneNode(true);
        clone.querySelectorAll('[class*=task], [id*=taskpane]').forEach(n => n.remove());
        const txt = (clone.innerText || '');
        const bodyTxt = (doc.body.innerText || '');
        return {
          len: txt.length,
          // 真正的欢迎页特征：正文里出现示例标题
          hasWelcome: /Welcome to (Quire|Ledger|Lectern)|Sample document|Sample presentation/i.test(txt),
          sample: txt.replace(/\s+/g,' ').slice(0,110),
        };
      } catch (e) { return { len:-1, hasWelcome:false, sample:'xdoc' }; }
    });
    console.log(`${ext.padEnd(5)} ${app.padEnd(8)} len=${String(st.len).padStart(6)} welcome=${st.hasWelcome} | ${st.sample}`);
    if (errs.length) console.log('       errs:', errs.slice(0,2).join(' | '));
    await p.screenshot({ path: `/tmp/test_${ext}.png` });
    await p.close();
  }
  await b.close();
})();
