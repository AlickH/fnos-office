/**
 * fnos.office 常驻服务（Node）。
 *
 * 为什么用 Node 而不是 Python：
 * - 转换器 @p10node/convert 本身就是 JS，同进程 import 即可，省掉每次转换 fork 进程的 200-300ms
 * - 与 fnOS 的 nodejs_v24 运行时一致，不需要额外解释器
 *
 * 监听 ${TRIM_APPDEST}/app.sock，飞牛网关把 /app/fnos.office/* 转发进来。
 */
import { createServer } from 'node:http';
import { readFile, writeFile, rename, unlink, stat, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chmodSync, rmSync, createReadStream } from 'node:fs';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { basename, dirname, extname, join, normalize, sep, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WWW_ROOT = join(HERE, 'public');   // 网页放在 server/public；ui/ 只放 config 与图标
const CONVERTER_DIR = join(HERE, 'converter');
const PREFIX = process.env.GATEWAY_PREFIX || '/app/fnosoffice';
const SOCKET_PATH = process.env.SOCKET_PATH || '';
const VAR_DIR = process.env.TRIM_PKGVAR || '/tmp';
const CACHE_DIR = join(VAR_DIR, 'convert_cache');

const ALLOWED_PREFIXES = ['/vol1/1000/', '/vol1/2000/'];
const TEXT_EXTS = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'htm', 'html', 'xml', 'json']);
const LEGACY_TO_OOXML = { doc: 'docx', xls: 'xlsx', ppt: 'pptx' };
const OLE2_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const gzipAsync = promisify(gzip);
const MAX_READ = 512 * 1024 * 1024;
const MAX_RAW = 20 * 1024 * 1024;   // 超过 20MB 提示改用系统「Office文档」打开，避免纯前端内存/主线程过载
const GZIP_EXTS = new Set(['.js', '.css', '.html', '.json', '.svg', '.webmanifest']);
const gzipCache = new Map();        // key: target|mtimeMs -> Buffer
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

/** 转换器按需加载一次，之后复用（ESM 动态 import 会缓存） */
let converterMod = null;
async function getConverter() {
  if (!converterMod) {
    converterMod = await import(join(CONVERTER_DIR, 'index.js'));
  }
  return converterMod;
}

/** 把老格式字节转成 OOXML，返回 { data, ext, name }。纯内存操作，不落盘中间文件。 */
async function convertLegacyBytes(buf, srcName, ext) {
  const mod = await getConverter();
  const conv = await mod.convert(new Uint8Array(buf), { name: srcName, to: LEGACY_TO_OOXML[ext] });
  if (!conv || !conv.data || conv.data.length === 0) {
    throw new Error('转换结果为空');
  }
  return conv;
}

function cacheControl(filePath) {
  const parts = filePath.split(sep);
  return parts.includes('vendor') ? 'public, max-age=604800' : 'no-cache, must-revalidate';
}

async function statFile(p) {
  try { return await stat(p); } catch { return null; }
}

function isOle2(buf) {
  return buf.length >= 8 && buf.subarray(0, 8).equals(OLE2_MAGIC);
}

function safePath(raw) {
  if (!raw) return null;
  const p = posix.normalize(raw);
  if (!ALLOWED_PREFIXES.some((pre) => p.startsWith(pre))) return null;
  if (raw.includes('../') || raw.includes('\0')) return null;
  return p;
}

async function cacheKeyOf(p) {
  const st = await stat(p);
  return createHash('sha1').update(`${p}|${st.size}|${Math.floor(st.mtimeMs)}`).digest('hex');
}

/** 把 .doc/.xls/.ppt 转成 OOXML；结果按 大小+mtime 缓存 */
async function convertLegacy(srcPath, ext) {
  const target = LEGACY_TO_OOXML[ext];
  if (!target) throw new Error(`不支持转换 .${ext}`);
  await mkdir(CACHE_DIR, { recursive: true });
  const outPath = join(CACHE_DIR, `${await cacheKeyOf(srcPath)}.${target}`);
  const existing = await statFile(outPath);
  if (existing && existing.size > 0) return outPath;

  const mod = await getConverter();
  const convert = mod.convert || mod.default || mod.convertFile;
  if (typeof convert !== 'function') {
    throw new Error('转换器未导出 convert 函数');
  }
  const tmpPath = `${outPath}.part`;
  try {
    await convert({ input: srcPath, output: tmpPath, force: true });
  } catch (e) {
    // 兼容不同签名：部分版本用位置参数
    if (typeof convert === 'function' && !/signature|argument/i.test(String(e))) throw e;
    await convert(srcPath, tmpPath);
  }
  const outStat = await statFile(tmpPath);
  if (!outStat || outStat.size === 0) {
    await unlink(tmpPath).catch(() => {});
    throw new Error('转换产物为空');
  }
  await rename(tmpPath, outPath);
  return outPath;
}

function json(res, code, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-cache, must-revalidate',
  });
  res.end(body);
}

async function serveStatic(req, res, route, headOnly) {
  const rel = route ? posix.normalize(`/${route}`).replace(/^\/+/, '') : 'index.html';
  let target = join(WWW_ROOT, rel);
  const rootAbs = normalize(WWW_ROOT + sep);
  if (!normalize(target + sep).startsWith(rootAbs) && target !== WWW_ROOT) {
    return json(res, 403, { ok: false, error: '越权访问' });
  }
  let st = await statFile(target);
  if (st && st.isDirectory()) {
    target = join(target, 'index.html');
    st = await statFile(target);
  }
  if (!st || !st.isFile()) return json(res, 404, { ok: false, error: '资源不存在' });

  const ext = extname(target).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  const cc = cacheControl(target);
  const etag = `W/"${st.size}-${Math.floor(st.mtimeMs)}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { 'ETag': etag, 'Cache-Control': cc });
    return res.end();
  }

  const acceptGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
  if (acceptGzip && GZIP_EXTS.has(ext) && st.size >= 1024) {
    const ck = `${target}|${Math.floor(st.mtimeMs)}`;
    let gz = gzipCache.get(ck);
    if (!gz) {
      gz = await gzipAsync(await readFile(target), { level: 6 });
      if (gzipCache.size > 200) gzipCache.clear();
      gzipCache.set(ck, gz);
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Encoding': 'gzip',
      'Content-Length': gz.length,
      'Vary': 'Accept-Encoding',
      'ETag': etag,
      'Cache-Control': cc,
    });
    if (headOnly) return res.end();
    return res.end(gz);
  }

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': st.size,
    'ETag': etag,
    'Cache-Control': cc,
  });
  if (headOnly) return res.end();
  createReadStream(target).pipe(res);
}

async function handleRead(res, url) {
  const raw = url.searchParams.get('path') || '';
  const p = safePath(raw);
  if (!p) return json(res, 400, { ok: false, error: '路径不合法' });
  const st = await statFile(p);
  if (!st || !st.isFile()) return json(res, 404, { ok: false, error: '文件不存在' });
  if (st.size > MAX_READ) return json(res, 413, { ok: false, error: '文件超过 512MB' });

  const ext0 = extname(p).slice(1).toLowerCase();
  let name = basename(p);
  let data = await readFile(p);
  let ext = ext0;
  let convertedFrom = '';

  if (LEGACY_TO_OOXML[ext0] && isOle2(data)) {
    // 转换结果按内容哈希缓存到磁盘：同一文件第二次打开直接命中，不再重复转换
    await mkdir(CACHE_DIR, { recursive: true });
    const key = createHash('sha1')
      .update(`${p}|${st.size}|${Math.floor(st.mtimeMs)}`).digest('hex');
    const cached = join(CACHE_DIR, `${key}.${LEGACY_TO_OOXML[ext0]}`);
    const cachedStat = await statFile(cached);
    if (cachedStat && cachedStat.size > 0) {
      data = await readFile(cached);
    } else {
      let conv;
      try {
        conv = await convertLegacyBytes(data, name, ext0);
      } catch (e) {
        return json(res, 422, {
          ok: false, legacy: true, error: String(e.message || e),
          hint: '老格式需转换后打开；若转换失败请用「Office文档」',
        });
      }
      data = Buffer.from(conv.data);
      await writeFile(cached, data).catch(() => { /* 缓存失败不影响本次返回 */ });
    }
    convertedFrom = ext0;
    ext = LEGACY_TO_OOXML[ext0];
    name = `${name.slice(0, name.length - ext0.length - 1)}.${ext}`;
  }

  const enc = TEXT_EXTS.has(ext) ? 'utf-8' : 'base64';
  return json(res, 200, {
    ok: true, path: p, name, size: data.length, ext,
    converted_from: convertedFrom, encoding: enc,
    data: enc === 'utf-8' ? data.toString('utf8') : data.toString('base64'),
  });
}

/**
 * 二进制直传：直接把文件字节作为响应体返回，附带头部说明元信息。
 * 相比 JSON+base64，省掉 33% 体积膨胀，也避免前端 atob + 逐字节循环
 * （几 MB 的文件会让主线程卡死数秒）。
 */
async function handleRaw(req, res, url) {
  const p = safePath(url.searchParams.get('path') || '');
  if (!p) return json(res, 400, { ok: false, error: '路径不合法' });
  const st = await statFile(p);
  if (!st || !st.isFile()) return json(res, 404, { ok: false, error: '文件不存在' });
  if (st.size > MAX_RAW) {
    const mb = (st.size / (1024 * 1024)).toFixed(1);
    return json(res, 413, { ok: false, error: `文件较大（${mb} MB，超过 20 MB 限制），请右键改用系统「Office文档」打开。` });
  }

  const etag = `"${createHash('sha1').update(`${p}|${st.size}|${Math.floor(st.mtimeMs)}`).digest('hex')}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { 'ETag': etag, 'Cache-Control': 'no-cache, must-revalidate' });
    return res.end();
  }

  const ext0 = extname(p).slice(1).toLowerCase();
  let name = basename(p);
  let data = await readFile(p);
  let ext = ext0;
  let convertedFrom = '';

  if (LEGACY_TO_OOXML[ext0] && isOle2(data)) {
    await mkdir(CACHE_DIR, { recursive: true });
    const key = createHash('sha1')
      .update(`${p}|${st.size}|${Math.floor(st.mtimeMs)}`).digest('hex');
    const cached = join(CACHE_DIR, `${key}.${LEGACY_TO_OOXML[ext0]}`);
    const cachedStat = await statFile(cached);
    if (cachedStat && cachedStat.size > 0) {
      data = await readFile(cached);
    } else {
      let conv;
      try {
        conv = await convertLegacyBytes(data, name, ext0);
      } catch (e) {
        return json(res, 422, { ok: false, legacy: true, error: String(e.message || e) });
      }
      data = Buffer.from(conv.data);
      await writeFile(cached, data).catch(() => {});
    }
    convertedFrom = ext0;
    ext = LEGACY_TO_OOXML[ext0];
    name = `${name.slice(0, name.length - ext0.length - 1)}.${ext}`;
  }

  // 非 ASCII 的头部值要编码，避免 Node 拒绝写入
  const asciiName = encodeURIComponent(name);
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': data.length,
    'X-Office-Name': asciiName,
    'X-Office-Ext': ext,
    'X-Office-From': convertedFrom,
    'ETag': etag,
    'Cache-Control': 'no-cache, must-revalidate',
  });
  res.end(data);
}

async function handleWrite(req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let payload;
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return json(res, 400, { ok: false, error: '请求体不是合法 JSON' });
  }
  const p = safePath(String(payload.path || ''));
  if (!p) return json(res, 400, { ok: false, error: '路径不合法' });
  const st = await statFile(p);
  if (!st || !st.isFile()) return json(res, 404, { ok: false, error: '文件不存在' });
  if (typeof payload.data !== 'string') return json(res, 400, { ok: false, error: '缺少 data' });

  const raw = payload.encoding === 'base64'
    ? Buffer.from(payload.data, 'base64')
    : Buffer.from(payload.data, 'utf8');
  const tmp = `${p}.officesave.tmp`;
  try {
    await writeFile(tmp, raw);
    await rename(tmp, p);
  } catch (e) {
    await unlink(tmp).catch(() => {});
    return json(res, 500, { ok: false, error: String(e.message || e) });
  }
  return json(res, 200, { ok: true, size: raw.length });
}

function pickRoute(pathname) {
  let route = pathname;
  if (route.startsWith(PREFIX)) route = route.slice(PREFIX.length);
  const idx = route.indexOf('index.cgi');
  if (idx >= 0) route = route.slice(idx + 'index.cgi'.length);
  return route.replace(/^\/+|\/+$/g, '');
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // 诊断用：记录收到的原始路径与 query，确认网关是否把 ?path= 传进来
  if (process.env.OFFICE_DEBUG) {
    console.log(`[req] ${req.method} ${req.url}${url.searchParams.get('path') ? ' | path=' + url.searchParams.get('path') : ''}`);
  }
  const route = pickRoute(url.pathname);
  try {
    if (route === 'api/raw') return await handleRaw(req, res, url);
    if (route === 'api/read') return await handleRead(res, url);
    if (route === 'api/write' && req.method === 'POST') return await handleWrite(req, res);
    return await serveStatic(req, res, route, req.method === 'HEAD');
  } catch (e) {
    return json(res, 500, { ok: false, error: String(e.message || e) });
  }
});

if (!SOCKET_PATH) {
  console.error('SOCKET_PATH 未设置');
  process.exit(1);
}
rmSync(SOCKET_PATH, { force: true });
server.listen(SOCKET_PATH, () => {
  try { chmodSync(SOCKET_PATH, 0o777); } catch { /* 权限交由系统 */ }
  console.log('listening on', SOCKET_PATH);
});
