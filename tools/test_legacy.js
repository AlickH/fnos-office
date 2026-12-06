const { webkit } = require('/Users/alick/.npm/_npx/705bc6b22212b352/node_modules/playwright-core');
const fs = require('fs');
(async () => {
  const b = await webkit.launch();
  const p = await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message.split('\n')[0]));
  const conv = fs.readFileSync('/tmp/otest/converted_out.docx');
  await p.route('**/api/read*', async r => {
    await r.fulfill({status:200, contentType:'application/json', body: JSON.stringify({
      ok:true, path:'/tmp/otest/legacy.doc', name:'legacy.docx', size:conv.length,
      ext:'docx', converted_from:'doc', encoding:'base64', data:conv.toString('base64')
    })});
  });
  await p.route('**/api/write', r => r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'}));
  await p.goto('http://127.0.0.1:8799/index.html?path=' + encodeURIComponent('/tmp/otest/legacy.doc'),
               {waitUntil:'networkidle',timeout:40000}).catch(e=>errs.push('goto:'+e.message));
  await p.waitForTimeout(7000);
  const st = await p.evaluate(() => {
    const f = document.getElementById('vo-frame');
    let txt=''; try { const d=f.contentDocument.body.cloneNode(true);
      d.querySelectorAll('[class*=task],[id*=taskpane]').forEach(n=>n.remove()); txt=d.innerText.replace(/\s+/g,' '); } catch(e){ txt='xdoc'; }
    return { title:(document.getElementById('office-title')||{}).textContent,
             toast:(document.getElementById('office-toast')||{}).textContent,
             frame: f.src.split('/').slice(-2).join('/'), txt: txt.slice(0,150), len: txt.length };
  });
  console.log('标题:', st.title);
  console.log('提示:', st.toast);
  console.log('iframe:', st.frame);
  console.log('渲染内容长度:', st.len);
  console.log('内容片段:', st.txt);
  console.log('错误:', errs.slice(0,3).join(' | ') || 'none');
  await p.screenshot({path:'/tmp/test_legacy.png'});
  await b.close();
})();
