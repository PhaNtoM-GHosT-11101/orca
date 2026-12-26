import {execFileSync as x,spawn} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const here=import.meta.dirname,pages=process.env.PAGES,root=process.env.OUT,target=process.argv[2]
const sh=(c,a,o={})=>x(c,a,{encoding:'utf8',maxBuffer:1e8,...o}).trim(),tryit=f=>{try{return f()}catch(e){return 'ERR '+String(e.stderr||e.message).slice(0,300)}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),ID='scratch.webglcheck'
const mac=target==='macos',major=target.replace('ios','')
let dev,label=target,appPath=path.join(root,target+'-app','webglcheck.app')
const procs=n=>sh('ps',['-axo','pid=,command=']).split('\n').filter(l=>l.includes('com.apple.WebKit.'+n)&&l.includes('RuntimeRoot')===!mac).map(l=>+l.trim().split(/\s+/)[0])
fs.mkdirSync(root,{recursive:true})
if(mac)label='macos-'+sh('sw_vers',['-productVersion'])
else{
 const rt=JSON.parse(sh('xcrun',['simctl','list','runtimes','-j'])).runtimes.filter(r=>r.isAvailable&&r.platform==='iOS'&&r.version.startsWith(major)).sort((a,b)=>a.version.localeCompare(b.version,undefined,{numeric:true})).at(-1)
 if(!rt){console.log('no iOS '+major+' runtime on this runner');process.exit(0)}
 const t=rt.supportedDeviceTypes.filter(d=>d.productFamily==='iPhone'&&/^iPhone \d+ Pro$/.test(d.name)).at(-1)??rt.supportedDeviceTypes.filter(d=>d.productFamily==='iPhone').at(-1)
 label=`ios-${rt.version}`;dev=sh('xcrun',['simctl','create','xterm-speed',t.identifier,rt.identifier]);console.log(label,rt.buildversion,t.name)
 if(process.env.SIMSLIM)console.log(sh('simslim',['on',dev]));else sh('xcrun',['simctl','boot',dev]);sh('xcrun',['simctl','bootstatus',dev,'-b'])}
const mc=mac?path.join(appPath,'Contents/MacOS'):appPath,rs=mac?path.join(appPath,'Contents/Resources'):appPath
fs.mkdirSync(mc,{recursive:true});fs.mkdirSync(rs,{recursive:true})
fs.copyFileSync(path.join(here,mac?'mac-main.swift':'ios-main.swift'),path.join(root,'main.swift'))
const arch=process.arch==='arm64'?'arm64':'x86_64'
sh('xcrun',['-sdk',mac?'macosx':'iphonesimulator','swiftc','-swift-version','5','-O','-target',mac?`${arch}-apple-macos14.0`:`${arch}-apple-ios16.0-simulator`,path.join(root,'main.swift'),path.join(here,'Core.swift'),'-o',path.join(mc,'webglcheck')],{stdio:['ignore','pipe','inherit']})
fs.copyFileSync(path.join(here,'Info.plist'),path.join(mac?path.join(appPath,'Contents'):appPath,'Info.plist'))
for(const f of ['hooks.js','driver.js'])fs.copyFileSync(path.join(here,f),path.join(rs,f));for(const f of ['old.html','old2.html','mid.html','new.html','pold.html','pold2.html','pnew.html','fixtures.js'])fs.copyFileSync(path.join(pages,f),path.join(rs,f))
sh('codesign',['-s','-','--force',appPath],{stdio:'pipe'});if(!mac)sh('xcrun',['simctl','install',dev,appPath])
const foot=pid=>{const o=tryit(()=>sh('sudo',['vmmap','-summary',String(pid)],{timeout:60000,stdio:'pipe'}));const m=/Physical footprint:\s+([\d.]+)([KMG])/.exec(o),p=/Physical footprint \(peak\):\s+([\d.]+)([KMG])/.exec(o),mb=v=>v&&+v[1]*{K:1/1024,M:1,G:1024}[v[2]];return{mb:mb(m),peak:mb(p),err:m?undefined:o.slice(0,200)}}
async function answer(q,dir){
 if(q.t==='shot')return mac?'none':tryit(()=>(x('xcrun',['simctl','io',dev,'screenshot','--type=png',path.join(dir,q.name)],{stdio:'pipe'}),'ok'))
 if(q.t==='mem')return JSON.stringify({gpu:procs('GPU').map(foot),web:procs('WebContent').map(foot)})
 if(q.t==='killgpu'){const p=procs('GPU');return tryit(()=>(p.forEach(i=>sh('sudo',['kill','-9',String(i)])),'killed '+p.length))}
 if(q.t==='background'){if(mac)return 'skipped';tryit(()=>sh('xcrun',['simctl','launch',dev,'com.apple.Preferences']));await sleep(8000);return tryit(()=>(sh('xcrun',['simctl','launch',dev,ID]),'ok'))}
 if(q.t==='sample'){for(const n of ['GPU','WebContent'])for(const p of procs(n)){const f=path.join(dir,`sample-${n}.txt`);await new Promise(r=>spawn('sudo',['sample',String(p),'2','-file',f],{stdio:'ignore'}).on('close',r));tryit(()=>sh('sudo',['chmod','644',f]))}return 'ok'}
 return 'ok'}
async function run(engine,mode,name){
 const dir=path.join(root,label,name);fs.mkdirSync(dir,{recursive:true});let child
 if(mac)child=spawn(path.join(mc,'webglcheck'),[engine,mode,dir],{stdio:'inherit'})
 else sh('xcrun',['simctl','launch','--terminate-running-process',dev,ID,engine,mode,dir])
 const end=Date.now()+12*60e3;let n=1,ok=false
 while(Date.now()<end){const f=path.join(dir,`req-${n}.json`);if(!fs.existsSync(f)){await sleep(30);continue}
  const q=JSON.parse(fs.readFileSync(f,'utf8')),r=await answer(q,dir),o=path.join(dir,`res-${n}.txt`);fs.writeFileSync(o+'.tmp',r);fs.renameSync(o+'.tmp',o);n++;if(q.t==='done'){ok=true;break}}
 await sleep(300);if(mac)child.kill();else tryit(()=>sh('xcrun',['simctl','terminate',dev,ID],{stdio:'pipe'}))
 for(const f of fs.readdirSync(dir))if(/^(req|res|metal)/.test(f))fs.rmSync(path.join(dir,f))
 console.log(new Date().toISOString(),label,name,ok?'done':'TIMEOUT',fs.existsSync(path.join(dir,'driver-error.txt'))?fs.readFileSync(path.join(dir,'driver-error.txt'),'utf8'):'');await sleep(400)}
const A=process.env.KIND==='served'?['pold','pnew','pold2']:['old','new','old2','mid'],N=+(process.env.ROUNDS||24),COLS=process.env.COLS||'45'
for(let i=0;i<N;i++){const o=A.map((_,k)=>A[(k+(i>>1))%A.length]);if(i%2)o.reverse();for(const e of o)await run(e,COLS+'-'+i%6,`c${COLS}-${String(i).padStart(2,'0')}-${e}`)}
fs.rmSync(path.join(root,target+'-app'),{recursive:true,force:true});if(dev)tryit(()=>sh('xcrun',['simctl','delete',dev]))
