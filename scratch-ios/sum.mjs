// node sum.mjs <dir>...: medians per arm. Spread = 95% range of the median difference between the two identical old arms (bootstrap).
import fs from 'node:fs';import path from 'node:path'
const med=a=>{a=[...a].sort((x,y)=>x-y);const h=a.length>>1;return a.length%2?a[h]:(a[h-1]+a[h])/2}
const D={};for(const root of process.argv.slice(2))for(const d of fs.readdirSync(root)){const m=/^c(\d+)-(\d+)-(\w+)$/.exec(d),f=path.join(root,d,'state.json');if(!m)continue;if(!fs.existsSync(f)){console.log('MISSING',d);continue}
 const s=JSON.parse(fs.readFileSync(f));for(const[n,w]of Object.entries(s.w)){const v={first:w.ms[0],repeat:(w.ms[1]+w.ms[2]+w.ms[3]+w.ms[4])/4,burst:w.burst,after:w.after};for(const k in v)((D[`${m[3][0]==='p'?'served':'app'} ${m[1]} ${k} ${n}`]??={})[m[3].replace(/^p/,'')]??=[]).push(v[k])}}
const pick=a=>a.map(()=>a[Math.random()*a.length|0])
for(const k of Object.keys(D).sort()){const x=D[k],o=med(x.old),o2=med(x.old2),mi=x.mid?med(x.mid):NaN,n=med(x.new),all=[...x.old,...x.old2],diff=[];for(let i=0;i<4000;i++)diff.push(med(pick(all).slice(0,x.old.length))-med(pick(all).slice(0,x.old2.length)));diff.sort((a,b)=>a-b);const sp=diff[3900]
 const strict=n<=Math.max(o,o2)
 console.log(k.padEnd(25),'n',x.new.length,'old',o.toFixed(1),'old2',o2.toFixed(1),'mid',mi.toFixed(1),'new',n.toFixed(1),'noise',sp.toFixed(1),'new/old',(n/med(all)).toFixed(3),strict?'ok':n-med(all)<=sp?'ok(noise)':'SLOWER')}
