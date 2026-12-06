const { webkit } = require('/Users/alick/.npm/_npx/705bc6b22212b352/node_modules/playwright-core');
const fs = require('fs');
(async () => {
  const b = await webkit.launch();
  const p = await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
  const errs=[];
  p.on('pageerror', e=>errs.push('PAGEERR: '+e.message.split('\n')[0]));
  p.on('console', m=>{ if(m.type()==='error') errs.push('CONSOLE: '+m.text().slice(0,100)); });
  p.on('response', r=>{ if(r.status()>=400) errs.push('HTTP '+r.status()+' '+r.url().replace('http://127.0.0.1:8799','')); });
  const conv = fs.readFileSync('/Users/alick/Developer/fnos-office/tools/fixtures/test.docx');
  await p.route('**/app/fnosoffice/api/read*', async r => {
    await r.fulfill({status:200, contentType:'application/json', body: JSON.stringify({
      ok:true, path:'/Users/alick/Developer/fnos-office/tools/fixtures/test.docx', name:'t.docx', size:conv.length,
      ext:'docx', converted_from:'', encoding:'base64', data:conv.toString('base64')
    })});
  });
  await p.goto('http://127.0.0.1:8799/app/fnosoffice/?path=' + encodeURIComponent('/Users/alick/Developer/fnos-office/tools/fixtures/test.docx'),
               {waitUntil:'networkidle', timeout:40000}).catch(e=>errs.push('GOTO: '+e.message));
  await p.waitForTimeout(7000);
  const st = await p.evaluate(() => {
    const f = document.getElementById('vo-frame');
    let len = 0, txt = '';
    try { const d=f.contentDocument; len=d.body.innerHTML.length;
          const c=d.body.cloneNode(true); c.querySelectorAll('[class*=task],[id*=taskpane]').forEach(n=>n.remove());
          txt=c.innerText.replace(/\s+/g,' ').slice(0,80); } catch(e){ len=-1; }
    return { frameSrc: f ? f.src.replace(location.origin,'') : 'none', len, txt,
             bodyLen: document.body.innerHTML.length,
             err: (document.getElementById('office-error')||{}).textContent || '' };
  });
  console.log('页面内容长度:', st.bodyLen);
  console.log('iframe src:', st.frameSrc);
  console.log('iframe 内容长度:', st.len);
  console.log('文档文本:', st.txt || '(空)');
  console.log('错误显示:', st.err || '(无)');
  console.log('ERRS:', errs.slice(0,5).join(' | ') || 'none');
  await p.screenshot({path:'/tmp/test_gw.png'});
  await b.close();
})();
