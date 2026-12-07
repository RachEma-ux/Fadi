const { chromium } = require('playwright'); const fs=require('fs'); const path=require('path');
const [src, out] = process.argv.slice(2); const canvas=JSON.parse(fs.readFileSync(path.join(src,'canvas.json')));
(async()=>{ const b=await chromium.launch(); 
 for (const [i,f] of canvas.order.entries()){ const bd=canvas.boards[f];
   const p=await b.newPage({viewport:{width:bd.w,height:bd.h},deviceScaleFactor:1});
   const html=fs.readFileSync(path.join(src,f),'utf8').replace(/<sc-for\b/g,'<template').replace(/<\/sc-for>/g,'</template>'); fs.writeFileSync('/tmp/rendu/'+f,html);
   const errs=[]; p.on('pageerror',e=>errs.push(e.message));
   await p.goto('file:///tmp/rendu/'+f); await p.waitForSelector('body[data-pret]',{timeout:5000}).catch(()=>errs.push('pas prêt'));
   const restant=await p.evaluate(()=>document.body.innerText.includes('{{'));
   const nom=`ecran-${i+1}-${f.replace('.dc.html','').toLowerCase()}.png`; await p.screenshot({path:path.join(out,nom)});
   console.log(nom, errs.join('|')||'ok', restant?'MOUSTACHES RESTANTES':''); await p.close(); }
 await b.close(); })();
