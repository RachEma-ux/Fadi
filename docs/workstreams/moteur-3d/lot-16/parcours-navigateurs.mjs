/** Gestes au travers des interfaces natives, sans dépendance du produit vers le banc. */
export const corpusParDefaut = Object.freeze({
  atelier: "P.118 fixture du dépôt, /examples/p118-exemple-complet/import",
  planche: "Rectangle natif 4 × 3 m à l'origine, une face, aucune matière externe",
});

export async function creerCompte(page, base, inscrireDansLaPage, cle) {
  await inscrireDansLaPage(page,`ce16-${cle}@example.com`,"ce16-test-local-12345",base);
  await page.waitForURL(/\/(projets|accueil)/);
}

export async function importerAtelier(page) {
  const r = await page.request.post("/examples/p118-exemple-complet/import");
  if(!r.ok()) throw new Error(`import P.118 : ${r.status()}`);
  const {id}=await r.json();
  if(typeof id!=="string"||!id.startsWith("proj_"))throw new Error("fixture P.118 absente");
  return `/projets/${id}?module=atelier`;
}

export async function ouvrirAtelier(page,url) {
  await page.goto(url);
  await page.waitForSelector(".plan2d .plan-objets [data-objet]");
  await page.locator('.barre-mode button:has-text("3D")').click();
  await page.waitForFunction(()=>(window.fadiMesures3D?.triangles??0)>0);
}

export async function ouvrirPlanche(page) {
  await page.goto("/sandbox");
  await page.waitForSelector("[data-planche-vue] canvas");
  await page.waitForFunction(()=>Boolean(window.fadiPlanche));
}

async function projectionPlanche(page,p){
  const rect=await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const pt=await page.evaluate(p=>window.fadiPlanche.versEcran(p),p);
  if(!rect||!pt||pt.x<0||pt.y<0||pt.x>=rect.width||pt.y>=rect.height)throw new Error("cible Planche hors canevas");
  return {x:rect.x+pt.x,y:rect.y+pt.y};
}

export async function peuplerPlanche(page){
  const compte=()=>page.evaluate(()=>Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const avant=await compte();
  if(avant===1)return;
  if(avant!==0) throw new Error("la Planche du compte d'essai doit être vide");
  const vue=page.locator("[data-planche-vue]");
  await vue.focus();
  await page.keyboard.press("r");
  const a=await projectionPlanche(page,{x:0,y:0,z:0});
  const b=await projectionPlanche(page,{x:1,y:1,z:0});
  await page.mouse.click(a.x,a.y);
  await page.mouse.move(b.x,b.y,{steps:6});
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.waitForFunction(()=>Object.keys(window.fadiPlanche.modele().racine.faces).length===1);
}

export async function viserPlanche(page,profil) {
  const pt=await projectionPlanche(page,{x:2,y:1.5,z:0});
  if(profil==="mobile-emule")await page.touchscreen.tap(pt.x,pt.y);
  else await page.mouse.click(pt.x,pt.y);
  await page.waitForFunction(()=>window.fadiPlanche.selection().length>0);
}

export async function viserAtelier(page,profil) {
  const toile=page.locator(".vue3d canvas").first();
  const rect=await toile.boundingBox();
  if(!rect)throw new Error("canevas Atelier introuvable");
  const pt=await page.evaluate(({w,h})=>{
    const s=window.fadiMesures3D;
    for(const [u,v] of [[.5,.5],[.45,.55],[.55,.55],[.45,.45],[.55,.45],[.4,.5],[.6,.5],[.5,.4],[.5,.6]]){
      const x=w*u,y=h*v;
      const id=s.sonder(x,y);
      if(id)return{x,y};
    }
    return null;
  },{w:rect.width,h:rect.height});
  if(!pt)throw new Error("échantillonnage Atelier : aucun impact objet");
  if(profil==="mobile-emule")await page.touchscreen.tap(rect.x+pt.x,rect.y+pt.y);
  else await page.mouse.click(rect.x+pt.x,rect.y+pt.y);
}
