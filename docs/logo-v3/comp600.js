// node comp.js fps out [t1,t2,...]
const {chromium}=require('playwright'),fs=require('fs');(async()=>{const [,,fps,out,only]=process.argv;const c={};for(const f of fs.readdirSync(__dirname+'/sq')){const k=f.split('-')[0];c[k]=(c[k]||0)+1}
fs.writeFileSync(__dirname+'/comp600.out.html',fs.readFileSync(__dirname+'/comp600.html','utf8').replace('LOGO<div',()=>fs.readFileSync(__dirname+'/../lg7/t1.svg','utf8')+'<div').replace('CNT',JSON.stringify(c)));
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});const b=await chromium.launch();const K=only?1:4;let ts=null;
await Promise.all(Array.from({length:K},async(_,w)=>{const p=await b.newPage({viewport:{width:600,height:600}});p.on('pageerror',e=>console.log('ERR',e.message));await p.goto('file://'+__dirname+'/comp600.out.html');await p.evaluate(async()=>{await document.fonts.load('900 40px FR','א');await load()});const len=await p.evaluate(()=>LEN);
const T=only?only.split(',').map(Number):Array.from({length:Math.round(len*fps)},(_,i)=>i/fps);if(!w)console.log('len',len,T.length);
for(let i=w;i<T.length;i+=K){await p.evaluate(async t=>{render(t);await Promise.all([...document.querySelectorAll('.sh img')].filter(x=>x.src).map(x=>x.decode().catch(()=>{})))},T[i]);await p.screenshot({path:`${out}/f${String(i).padStart(4,'0')}.png`})}}));await b.close()})()
