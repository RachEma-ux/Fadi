/** Fonction autonome : transmettre à addInitScript sans importer le code produit. */
export function installerCapteurs({ gpu = false, capacite = 256 } = {}) {
  const tailleMax = Math.max(8, Math.min(1024, capacite));
  const buffers = { frames: [], longtask: [], gpu: [] };
  const stats = { gpuContexte: "aucun", longtask: "absent", gpu: "inactif", disjoint: 0, conflits: 0, expirations: 0, pertes: 0 };
  const empiler = (k, v) => { const a=buffers[k]; if(a.length===tailleMax)a.shift();a.push(v); };
  const taches = new Set();
  const contextes = [];
  const comptage = typeof WeakRef === "function";
  let phase = null;
  let observeur = null;
  if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes("longtask")) {
    try {
      observeur = new PerformanceObserver(l=>{
        for(const e of l.getEntries())empiler("longtask",{t:e.startTime,ms:e.duration});
      });
      observeur.observe({type:"longtask",buffered:true});
      stats.longtask = "mesurable";
    } catch { stats.longtask = "indisponible"; }
  }
  let raf=0, avant=null;
  const boucle = t => {
    if(!phase)return;
    if(avant!==null)empiler("frames",{t,ms:t-avant});
    avant=t;
    raf=requestAnimationFrame(boucle);
  };
  if(gpu && typeof HTMLCanvasElement!=="undefined"){
    const prototype=HTMLCanvasElement.prototype, getContext=prototype.getContext;
    const vus=new WeakSet();
    prototype.getContext=function(type,...args){
      const g=Reflect.apply(getContext,this,[type,...args]);
      if(!g)return g;
      if(type==="webgl2" && !vus.has(g)){
        vus.add(g);
        stats.gpuContexte="webgl2";
        const no=contextes.length+1;
        const compte={tampons:0,textures:0};
        const el=this;
        if(comptage)contextes.push({no,ref:new WeakRef(g),compte});
        if(comptage)for(const [suffixe,champ] of [["Buffer","tampons"],["Texture","textures"]]){
          const cree=g["create"+suffixe], efface=g["delete"+suffixe], objets=new WeakSet();
          if(typeof cree!=="function"||typeof efface!=="function")continue;
          g["create"+suffixe]=function(...a){
            const r=Reflect.apply(cree,this,a);
            if(r){objets.add(r);compte[champ]++;}
            return r;
          };
          g["delete"+suffixe]=function(r){
            const out=Reflect.apply(efface,this,[r]);
            if(r&&objets.delete(r))compte[champ]--;
            return out;
          };
        }
        const ext=g.getExtension("EXT_disjoint_timer_query_webgl2");
        if(!ext){stats.gpu="extension absente";return g;}
        stats.gpu="mesurable";
        let active=null;
        const retour=(q,token,nom,t,essai=0)=>{
          if(!taches.has(q))return;
          if(g.isContextLost()||dernierJeton!==token){
            g.deleteQuery(q);taches.delete(q);stats.pertes++;return;
          }
          if(g.getParameter(ext.GPU_DISJOINT_EXT)){
            g.deleteQuery(q);taches.delete(q);stats.disjoint++;return;
          }
          if(g.getQueryParameter(q,g.QUERY_RESULT_AVAILABLE)){
            const ns=g.getQueryParameter(q,g.QUERY_RESULT);
            g.deleteQuery(q);taches.delete(q);
            if(Number.isFinite(ns)&&ns>=0)empiler("gpu",{t,ms:ns/1e6,phase:nom,contexte:no});
            return;
          }
          if(essai>=20){g.deleteQuery(q);taches.delete(q);stats.expirations++;return;}
          setTimeout(()=>retour(q,token,nom,t,essai+1),25);
        };
        for(const nom of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]){
          const originale=g[nom];
          if(typeof originale!=="function")continue;
          g[nom]=function(...parametres){
            if(phase&&!active&&taches.size<16&&!g.isContextLost()&&(typeof el.matches!=="function"||el.matches(".vue3d-canevas, [data-planche-vue] canvas"))){
              if(g.getQuery(ext.TIME_ELAPSED_EXT,g.CURRENT_QUERY))stats.conflits++;
              else {
                const query=g.createQuery();
                if(query){
                  const {token,nom:nomPhase}=phase,t=performance.now();
                  g.beginQuery(ext.TIME_ELAPSED_EXT,query);
                  active=query;taches.add(query);
                  queueMicrotask(()=>{
                    if(active!==query)return;
                    active=null;
                    if(!g.isContextLost())g.endQuery(ext.TIME_ELAPSED_EXT);
                    retour(query,token,nomPhase,t);
                  });
                }
              }
            }
            return Reflect.apply(originale,this,parametres);
          };
        }
      } else if(type==="webgpu" && stats.gpuContexte==="aucun"){stats.gpuContexte="webgpu";stats.gpu="non instrumenté";}
      return g;
    };
  }
  let dernierJeton=0;
  globalThis.fadiRecette16={
    debut(nom){ if(phase)throw new Error("mesure déjà ouverte");avant=null;phase={nom,t0:performance.now(),token:++dernierJeton};raf=requestAnimationFrame(boucle); },
    fin(){
      if(!phase)return null;const t1=performance.now(),p=phase;
      phase=null;cancelAnimationFrame(raf);
      return {nom:p.nom,t0:p.t0,t1,ms:t1-p.t0};
    },
    pending(){return taches.size;},
    relever(){
      const atelier=globalThis.fadiMesures3D;
      const heap=globalThis.performance.memory;
      return { ...structuredClone(buffers),stats:{...stats}, dpr:devicePixelRatio,
        atelier:atelier?{moteur:atelier.moteur,triangles:atelier.triangles,appels:atelier.appels,rendus:atelier.rendus.slice(-64)}:null,
        heapApproxChromium:heap?.usedJSHeapSize??null,
        contextesGl:gpu&&comptage?contextes.map(x=>{
          const gl=x.ref.deref();
          const etat=!gl?"collecté":gl.isContextLost()?"perdu":"vivant";
          return {no:x.no,etat,ressources:etat==="vivant"?{...x.compte}:null};
        }):null,navigation:performance.getEntriesByType("navigation").map(e=>({duration:e.duration,type:e.type})),
      };
    },
    effacer(){if(phase)throw new Error("mesure ouverte");for(const a of Object.values(buffers))a.length=0;},
  };
}
