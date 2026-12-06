const { webkit } = require('/Users/alick/.npm/_npx/705bc6b22212b352/node_modules/playwright-core');
(async () => {
  const b = await webkit.launch();
  const p = await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
  const timings = [];
  const t0 = Date.now();
  p.on('response', async r => {
    const u = r.url();
    if (!u.includes('/app/fnosoffice')) return;
    timings.push({ url: u.replace(/^https?:\/\/[^/]+/, '').slice(0, 70), status: r.status(), at: Date.now()-t0 });
  });
  await p.goto(process.env.TARGET, { waitUntil:'networkidle', timeout:60000 }).catch(e=>console.log('goto:', e.message));
  const tLoad = Date.now()-t0;
  await p.waitForTimeout(5000);
  const st = await p.evaluate(() => ({
    frameLen: (()=>{ try { return document.getElementById('vo-frame').contentDocument.body.innerHTML.length; } catch(e){ return 0; } })(),
  }));
  console.log('到 networkidle:', tLoad, 'ms');
  console.log('请求总数:', timings.length);
  console.log('iframe 内容:', st.frameLen, st.frameLen > 100000 ? '✓ 已渲染' : '✗ 未渲染');
  // 按时间分布
  const buckets = {};
  timings.forEach(t => { const s = Math.floor(t.at/1000); buckets[s] = (buckets[s]||0)+1; });
  console.log('每秒请求数:', Object.entries(buckets).map(([k,v])=>k+'s:'+v).join(' '));
  const slow = timings.filter(t=>t.status>=400);
  if (slow.length) { console.log('失败请求:'); slow.slice(0,5).forEach(s=>console.log('  ',s.status,s.url)); }
  await b.close();
})();
