import{t,r}from"./chunk-agakf0x8.js";import{parentPort as o}from"node:worker_threads";o.on("message",async({id:s,data:a,opts:n})=>{try{let e=await r(a,n);o.postMessage({id:s,ok:!0,result:e},[e.data.buffer])}catch(e){let i=e;o.postMessage({id:s,ok:!1,error:i?.message??String(e),...e instanceof t?{code:e.code}:{}})}});

//# debugId=8667F3147529204464756E2164756E21
//# sourceMappingURL=worker.js.map
