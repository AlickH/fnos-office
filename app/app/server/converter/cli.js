#!/usr/bin/env node
import{a,l,c}from"./chunk-nxex8x10.js";import{n}from"./chunk-agakf0x8.js";import{closeSync as _,constants as R,createReadStream as D,existsSync as M,fstatSync as z,ftruncateSync as G,openSync as V,statSync as P,writeSync as K}from"node:fs";import{availableParallelism as W}from"node:os";import{basename as q,dirname as Z,extname as U,join as J,resolve as X}from"node:path";import{parseArgs as Y}from"node:util";var w={name:"@p10node/convert",version:"0.20.0",description:"Office files converted on a server without LibreOffice: DOC, XLS, PPT, RTF, OpenDocument, Pages, Keynote, Numbers, Visio, CSV, Markdown, HTML to DOCX / XLSX / PPTX, and documents to text, Markdown, HTML or CSV. A function, a CLI and an HTTP service with Gotenberg's routes; no dependency",type:"module",license:"MIT",files:["dist"],main:"./dist/index.js",module:"./dist/index.js",types:"./dist/index.d.ts",bin:{"office-convert":"./dist/cli.js"},exports:{".":{types:"./dist/index.d.ts",import:"./dist/index.js"}},engines:{node:">=22",bun:">=1.3"},sideEffects:!1,keywords:["docx","xlsx","pptx","doc","xls","ppt","odt","convert","gotenberg","libreoffice","server"],homepage:"https://github.com/p10node/office-engine/tree/main/packages/convert#readme",repository:{type:"git",url:"git+https://github.com/p10node/office-engine.git",directory:"packages/convert"},publishConfig:{access:"public"}};var S=`office-convert ${w.version}: Office files converted without LibreOffice

Usage:
  office-convert [options] <file…>     each file next to itself, or into --out
  office-convert <in> <out>            the format from the output's extension
  office-convert serve [options]       the HTTP service (POST /convert, Gotenberg's routes)

Options:
  -t, --to <format>     docx, xlsx, pptx, txt, md, html, csv, tsv
                        (default: the Office format the file opens as: .doc → .docx, .csv → .xlsx)
  -o, --out <path>      the output file (one input; - for stdout) or an existing directory
      --name <name>     the name of the file read from stdin (-): its extension tells text formats
      --sheet <n|name>  CSV / TSV: the sheet written (default: the one the file was saved on)
      --encoding <enc>  text files: the encoding they are read in (default: a guess)
  -f, --force           overwrite files that exist
  -j, --jobs <n>        files converted at once (default: the number of CPUs)
      --timeout <s>     seconds a file may take (default 120; 0: no limit)
      --max-size <MB>   largest file read (default 100)

serve:
  -p, --port <n>        port (default $PORT or 3000)
      --host <addr>     address (default $HOST or 0.0.0.0)
  -j, --jobs <n>        conversions at once (default $WORKERS or the number of CPUs)
      --timeout <s>     seconds a file may take (default $TIMEOUT or 120)
      --max-size <MB>   largest request (default $MAX_SIZE or 100)
      --max-files <n>   files in one request (default $MAX_FILES or 20)

  -h, --help, -v, --version
`,h=(e,t=2)=>{process.stderr.write(`office-convert: ${e}
`),process.exit(t)},{values:o,positionals:j}=(()=>{try{return Y({allowPositionals:!0,options:{to:{type:"string",short:"t"},out:{type:"string",short:"o"},name:{type:"string"},sheet:{type:"string"},encoding:{type:"string"},force:{type:"boolean",short:"f"},jobs:{type:"string",short:"j"},timeout:{type:"string"},"max-size":{type:"string"},"max-files":{type:"string"},port:{type:"string",short:"p"},host:{type:"string"},help:{type:"boolean",short:"h"},version:{type:"boolean",short:"v"}}})}catch(e){return h(`${e.message}

${S}`)}})(),p=(e,t,i,f)=>{let r=e??t;if(r===void 0||r==="")return i;let d=Number(r);if(!Number.isFinite(d)||d<0)h(`${f} must be a number, not “${r}”`);return d};if(o.help)process.stdout.write(S),process.exit(0);if(o.version)process.stdout.write(`${w.version}
`),process.exit(0);var y=process.env;if(j[0]==="serve"){if(j.length>1)h(`serve takes no files

${S}`);let e=p(o["max-size"],y.MAX_SIZE,100,"--max-size")*1024*1024,t=new a({workers:p(o.jobs,y.WORKERS,NaN,"--jobs")||void 0,timeout:p(o.timeout,y.TIMEOUT,120,"--timeout")*1000}),i=l(t,{maxBytes:e,maxFiles:p(o["max-files"],y.MAX_FILES,20,"--max-files"),version:w.version}),f=await c(i,{port:p(o.port,y.PORT,3000,"--port"),host:o.host??y.HOST??"0.0.0.0",maxBytes:e});process.stderr.write(`office-convert ${w.version} listening on ${f.url} (${t.workers} threads)
`);let r=()=>{f.close().then(()=>t.close()).then(()=>process.exit(0))};process.on("SIGINT",r),process.on("SIGTERM",r)}else await Q();async function Q(){let e=j,t=o.out,i;if(o.to)i=n(o.to)??h(`Unknown format “${o.to}”: docx, xlsx, pptx, txt, md, html, csv, tsv`);if(!t&&!i&&e.length===2&&n(U(e[1]))){if(!M(e[1]))t=e[1],e=[e[0]];else if(o.force)h(`${e[1]} exists: give --out ${e[1]} to write it, or --to / --out <directory> to convert both files`)}if(!e.length)h(`No file given

${S}`);let f=t&&t!=="-"&&M(t)&&P(t).isDirectory()?t:void 0;if(t&&!f&&e.length>1)h("--out names a file, but there are several inputs: give a directory");if(t&&!f&&t!=="-"&&!i)i=n(U(t))??void 0;let r=p(o["max-size"],void 0,100,"--max-size")*1024*1024,d=()=>Error(`larger than ${r/1024/1024} MB (--max-size)`),T=new a({workers:Math.min(e.length,p(o.jobs,void 0,0,"--jobs")||W()),timeout:p(o.timeout,void 0,120,"--timeout")*1000,bytes:1/0}),O=(s)=>`${s.dev}:${s.ino}`,E=new Set;for(let s of e)if(s!=="-"&&M(s))E.add(O(P(s)));else if(s==="-"){let m=z(0);if(m.isFile())E.add(O(m))}let k=new Map,N=async(s)=>{let m=s==="-";if(!m&&P(s).size>r)throw d();let x=await ee(m?process.stdin:D(s),r,d),g=await T.convert(x,{...i?{to:i}:{},name:m?o.name??"document":q(s),...o.sheet!==void 0?{sheet:o.sheet}:{},...o.encoding?{encoding:o.encoding}:{}});for(let u of g.warnings)process.stderr.write(`${s}: ${u}
`);if(t==="-"){await new Promise((u,F)=>process.stdout.write(g.data,(C)=>C?F(C):u()));return}let v=t&&!f?t:J(f??(m?".":Z(s)),g.name),L=k.get(X(v));if(L)throw Error(`${v} is written from ${L} already`);k.set(X(v),s);let b=V(v,o.force?R.O_WRONLY|R.O_CREAT:"wx");try{if(E.has(O(z(b))))throw Error(`${v} is one of the inputs: give --out or --to`);G(b,0);for(let u=0;u<g.data.byteLength;)u+=K(b,g.data,u,g.data.byteLength-u,u)}finally{_(b)}process.stderr.write(`${s} → ${v}
`)},I=0,A=0,B=async()=>{while(A<e.length){let s=e[A++];try{await N(s)}catch(m){I++;let x=m;process.stderr.write(`${s}: ${x.code==="EEXIST"?`${x.path??"the output"} exists (--force overwrites it)`:x.message}
`)}}};await Promise.all(Array.from({length:Math.max(1,T.workers)},B)),await T.close(),process.exitCode=I?1:0}async function ee(e,t,i){let f=[],r=0;for await(let d of e){if(r+=d.byteLength,r>t)throw i();f.push(d)}return Buffer.concat(f)}

//# debugId=FFF3631DC59DE06D64756E2164756E21
//# sourceMappingURL=cli.js.map
