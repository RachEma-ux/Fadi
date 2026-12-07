window.DCLogic = class {};
function get(ctx, p){ return p.split('.').reduce((o,k)=>o==null?undefined:o[k], ctx); }
function interp(s, ctx){ return s.replace(/\{\{\s*([\w.$]+)\s*\}\}/g, (_,p)=>{const v=get(ctx,p); return v==null?'':String(v);}); }
function rendre(node, ctx){
  if (node.nodeType===3){ node.textContent = interp(node.textContent, ctx); return; }
  if (node.nodeType!==1) return;
  if (node.tagName==='SC-FOR' || (node.tagName==='TEMPLATE' && node.hasAttribute('list'))){
    const m=/\{\{\s*([\w.$]+)\s*\}\}/.exec(node.getAttribute('list')); const liste=get(ctx,m[1])||[]; const as=node.getAttribute('as');
    const frag=document.createDocumentFragment(); const tpl=[...(node.tagName==='TEMPLATE'?node.content.childNodes:node.childNodes)];
    liste.forEach((it,i)=>{ const c={...ctx,[as]:it,$index:i}; tpl.forEach(t=>{const k=t.cloneNode(true); frag.appendChild(k); rendre(k,c);}); });
    node.replaceWith(frag); return;
  }
  for (const a of [...node.attributes]){ if(a.value.includes('{{')){ const v=interp(a.value,ctx);
      if((a.name==='disabled')&&(v==='false'||v==='')) node.removeAttribute(a.name); else node.setAttribute(a.name,v);} }
  [...node.childNodes].forEach(n=>rendre(n,ctx));
}
document.addEventListener('DOMContentLoaded',()=>{
  const sc=document.querySelector('script[data-dc-script]'); let vals={};
  if(sc){ const C=new Function(sc.textContent+'\n;return Component;')(); vals=new C().renderVals()||{}; }
  const root=document.querySelector('x-dc'); const h=root.querySelector('helmet'); if(h){ document.head.append(...h.childNodes); h.remove(); }
  rendre(root, vals); document.body.setAttribute('data-pret','1');
});
