// 直接打 NAS 上的服务（绕过网关登录），看页面本身是否有 JS 错误
const { webkit } = require('/Users/alick/.npm/_npx/705bc6b22212b352/node_modules/playwright-core');
const { execSync } = require('child_process');
(async () => {
  // 用 ssh 隧道把 NAS socket 映射到本地 TCP
  const b = await webkit.launch();
  const p = await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
  const errs = [], reqs = [];
  p.on('pageerror', e => errs.push('PAGEERR: ' + e.message.split('\n')[0]));
  p.on('console', m => { const t=m.text(); errs.push('CONSOLE['+m.type()+']: '+t.slice(0,150)); });
  p.on('requestfailed', r => reqs.push('FAILED: ' + r.url() + ' ' + (r.failure()||{}).errorText));
  p.on('response', r => { if (r.status() >= 400) reqs.push('HTTP'+r.status()+': '+r.url()); });

  await p.goto(process.env.TARGET, { waitUntil:'networkidle', timeout: 30000 }).catch(e=>errs.push('GOTO: '+e.message));
  await p.waitForTimeout(6000);
  const st = await p.evaluate(() => ({
    build: (window.console && document.documentElement.innerHTML.indexOf('office-shell')>=0) ? 'loaded' : 'unknown',
    bodyLen: document.body.innerHTML.length,
    bodyText: document.body.innerText.slice(0,200),
    frameLen: (()=>{ try { return document.getElementById('vo-frame').contentDocument.body.innerHTML.length; } catch(e){ return 'xdoc:'+e.message.slice(0,40); } })(),
    errBox: (document.getElementById('office-error')||{}).textContent || '',
  }));
  console.log('bodyLen:', st.bodyLen);
  console.log('bodyText:', JSON.stringify(st.bodyText));
  console.log('iframeLen:', st.frameLen);
  console.log('errBox:', st.errBox || '(无)');
  console.log('--- 前 8 条 console/错误 ---');
  errs.slice(0,8).forEach(e=>console.log('  ', e));
  console.log('--- 失败/4xx 请求 ---');
  reqs.slice(0,10).forEach(r=>console.log('  ', r));
  await p.screenshot({path:'/tmp/live.png'});
  await b.close();
})();
