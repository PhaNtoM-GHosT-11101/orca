(async()=>{
const host=m=>webkit.messageHandlers.host.postMessage(m),file=(name,data)=>host({t:'file',name,data,b64:false})
try{
const E='\x1b[',sleep=ms=>new Promise(r=>setTimeout(r,ms)),term=()=>__terms[__terms.length-1],[cols,rot]=__MODE.split('-').map(Number)
const L=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('\r\n')+'\r\n',lorem='lorem ipsum dolor sit amet consectetur '
const corpora={
 mixed:()=>L(20000,i=>`${E}${31+i%6}mline ${i}${E}0m `+lorem.repeat(1+i%4)+(i%5?'':'日本語')),
 plain:()=>L(22000,i=>`line ${i} `+lorem.repeat(1+i%4)),
 short:()=>L(60000,i=>'ok '+i),
 color:()=>L(12000,i=>`${E}${31+i%6}m${i}${E}0m ${E}1;38;5;${i%256}mword${E}0m ${E}48;2;${i%255};9;40mbg${E}0m ${E}3mrest of it${E}0m ${E}32m+ok${E}0m`),
 wide:()=>L(14000,i=>'日本語の表示テスト中文字符한국어'.repeat(1+i%2)+i),
 emoji:()=>L(9000,i=>'e\u0301te\u0301 é ñ 😀🚀 👩‍💻 🇯🇵 ❤️ naïve '+i)}
for(let i=0;i<300&&!__msgs.some(m=>m.type==='web-ready');i++)await sleep(50)
if(!__msgs.some(m=>m.type==='web-ready'))throw new Error('no web-ready '+__logs.join())
const names=Object.keys(corpora),res={ua:navigator.userAgent,cols,rot,w:{}}
for(let k=0;k<names.length;k++){const n=names[(k+rot)%names.length],data=corpora[n]()
 window.postMessage(JSON.stringify({type:'init',id:k+1,cols,rows:38,initialData:'$ \r\n',scrollbackRows:5000,frame:{width:innerWidth,height:innerHeight}}),'*');await sleep(500)
 const t=term();t.options.cursorBlink=false;if(t.cols!==cols)throw new Error('cols '+t.cols)
 const write=async()=>{const s=performance.now();await new Promise(r=>t.write(data,r));return performance.now()-s},ms=[]
 for(let i=0;i<5;i++){ms.push(await write());await sleep(350)}
 // Longest time a posted message waits, during the burst and in the second after it.
 const c=new MessageChannel();let last=performance.now(),on=true;const gaps=[];c.port1.onmessage=()=>{const x=performance.now();if(x-last>1)gaps.push([last,x-last]);last=x;if(on)c.port2.postMessage(0)};c.port2.postMessage(0)
 await sleep(30);const from=performance.now();await write();const end=performance.now();await sleep(900);on=false;c.port1.close()
 const top=f=>Math.max(0,...gaps.filter(g=>g[0]>=from-1&&f(g[0])).map(g=>g[1])),burst=top(x=>x<end),after=top(x=>x>=end);
 const b=t.buffer.normal;res.w[n]={kb:data.length/1024|0,ms,burst,after,len:b.length,last:b.getLine(b.length-2)?.translateToString(true).slice(0,40)}}
await file('state.json',JSON.stringify(res))
}catch(e){await file('driver-error.txt',String(e)+'\n'+(e&&e.stack))}
await host({t:'done'})
})()
