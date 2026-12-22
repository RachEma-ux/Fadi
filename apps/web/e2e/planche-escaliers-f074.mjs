/** F07.4 : sous-recette des vrais onglets Escaliers et de la scène native sur les niveaux de la recette historique. */
import { rouvrirEscalierSelectionne } from "./planche-escaliers-v2-etude.mjs";
import assert from "node:assert/strict";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
export async function verifierFormesEscalierNatif({page, traceFixture}) {
  const carte=page.frameLocator("iframe[data-planche-panneau-cadre]");
  const dialogue=page.locator("[data-planche-saisie-extension]");
  const vue=page.locator("[data-planche-vue]");
  const attendreTitre=async (nom,type)=>{
    try{await dialogue.getByRole("heading",{name:nom}).waitFor();}
    catch(cause){
      const lire=selecteur=>carte.locator(selecteur).textContent({timeout:1000}).catch(()=>null);
      throw new Error("La carte n’a pas ouvert "+nom+" ("+type+") : "+JSON.stringify({
        erreur:await lire("#erreur"), retour:await lire("#etat-etudes-natives"),
      }),{cause});
    }
  };
  const instantane=()=>page.evaluate(()=>{
    const h=window.fadiPlanche,m=h.modele();
    return {pas:h.pas(),niveaux:Object.values(m.annotations?.niveaux??{}),escaliers:Object.values(m.annotations?.escaliersV2??{}),
      dalles:Object.values(m.annotations?.dalles??{}),occurrences:m.racine.occurrences};
  });
  const champs=async(values)=>{
    for(const [k,v] of Object.entries(values)){
      const champ=carte.locator("#champ-"+k);
      await champ.waitFor({state:"attached"});
      const groupe=champ.locator("xpath=ancestor::details[1]");
      if(await groupe.count() && !(await groupe.evaluate(e=>e.open))) await groupe.locator("summary").click();
      if(await champ.evaluate(e=>e.tagName)==="SELECT")await champ.selectOption(v);
      else await champ.fill(v);
    }
  };
  const avant=await instantane();
  await carte.getByRole("tab",{name:"Générer"}).click();
  const rdc=avant.niveaux.find(n=>n.nom==="RDC"), r1=avant.niveaux.find(n=>n.nom==="R+1");
  assert(rdc&&r1);
  const barreDisponible = carte.locator('#barre:not([aria-busy="true"])');
  const previsualiser = async () => {
    // Le dessin de la simulation déplace la barre. Attendre le calcul de la
    // saisie courante et le retour de la pose précédente avant le clic.
    await carte.locator('#simulation[aria-busy="false"]').waitFor();
    await barreDisponible.locator("[data-poser-forme-native]:enabled").click();
  };
  const annuler=async()=>{await dialogue.locator("[data-planche-saisie-annuler]").click();await dialogue.waitFor({state:"hidden"});};
  const confirmer=async()=>{
    await dialogue.locator("[data-saisie-champ=confirme]").check();
    await dialogue.locator("[data-planche-saisie-valider]").click();
    await dialogue.waitFor({state:"hidden"});
  };
  const essayer = async (type) => {
    await barreDisponible.waitFor();
    await carte.locator("[data-typologie="+type+"]").click();
    await carte.locator('[data-typologie="'+type+'"][aria-pressed="true"]').waitFor();
    await champs({depart:rdc.id,arrivee:r1.id,nombre:"14",giron:"0,22",largeur:"0,80",epaisseurMarche:"0,10",sens:"gauche",materiau:"beton",exposition:"interieur",
      implantationX:"0,60",implantationY:"0,60",implantationAngle:"0",
      ...(type==="helicoidal"?{rayon:"0,5",foulee:"0,4",echappeeCible:"1,80"}:{rangPalier:"6",profondeurPalier:"1",videCentral:"0,2"})});
    const v=await instantane();
    await previsualiser();
    await attendreTitre("Confirmer l’escalier natif",type);
    await page.waitForFunction(()=>window.fadiPlanche.apercuEscalier()>0);
    assert.deepEqual(await instantane(),v);
    if(type==="palier"){
      await annuler();
      assert.deepEqual(await instantane(),v,"Échap/Annuler n’ajoute pas d’occurrence ni de trémie");
      await previsualiser();
      await attendreTitre("Confirmer l’escalier natif",type);
    }
    await confirmer();
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n+1,v.pas);
    const cree=await instantane();
    const e=cree.escaliers.find(x=>!v.escaliers.some(y=>y.id===x.id));
    assert(e&&e.version===2&&e.parametres.type===type&&cree.occurrences[e.occurrence]);
    assert.deepEqual(cree.dalles,v.dalles,"pas de percement implicite");
    if(type==="l"){
      await rouvrirEscalierSelectionne(page, carte, e.occurrence);
      await carte.locator("[data-modifier-forme-native]").click();
      await dialogue.locator("[data-saisie-champ=largeur]").fill("0,92");
      await dialogue.locator("[data-planche-saisie-valider]").click();
      await dialogue.getByRole("heading",{name:"Confirmer la réédition native"}).waitFor();
      assert.deepEqual(await instantane(),cree);
      await confirmer();
      // E-16 : même relecture de la preuve avant l’engagement ; attendre le pas observable.
      await page.waitForFunction(n=>window.fadiPlanche.pas()===n+1,cree.pas);
      const lu=await instantane();
      assert.equal(lu.escaliers.find(x=>x.id===e.id).parametres.largeurM,.92);
      assert.deepEqual(lu.occurrences[e.occurrence],cree.occurrences[e.occurrence]);
      assert.equal(lu.pas,cree.pas+1);
      const bim=page.locator(`[data-carte-escalier-bim-natif="${e.occurrence}"]`);
      await bim.locator("[data-commande-bim=tremies]:enabled").click().catch(async cause=>{
        const titres=await page.locator("[data-carte-escalier-bim-natif]").evaluateAll(els=>els.map(el=>({
          id:el.getAttribute("data-carte-escalier-bim-natif"), commandes:[...el.querySelectorAll("button[data-commande-bim]")].map(x=>({
            cle:x.getAttribute("data-commande-bim"), inactif:x.disabled, titre:x.getAttribute("title"), description:x.nextElementSibling?.textContent
          })),
        }))).catch(()=>null);
        const selection=await page.evaluate(()=>window.fadiPlanche.selection()).catch(()=>null);
        throw new Error("Trémie L après réédition : "+JSON.stringify({titres,selection,attendu:e.occurrence}),{cause});
      });
      await bim.locator("[data-escalier-bim-percer]").click();
      await dialogue.getByRole("heading",{name:"Confirmer le percement de la trémie"}).waitFor();
      assert.deepEqual((await instantane()).dalles,lu.dalles,"aucune ouverture sans accord");
      await confirmer();
      // La preuve officielle du paquet est relue après fermeture du dialogue, puis l’opération s’engage.
      await page.waitForFunction(({id, n, pas})=>{
        const h=window.fadiPlanche;
        return h.pas()===pas+1&&h.modele().annotations?.dalles?.[id]?.tremies.length===n+1;
      },{id:lu.dalles[0].id,n:lu.dalles[0].tremies.length,pas:lu.pas}).catch(async cause=>{
        const statut=await bim.locator("[role=status]").allTextContents().catch(()=>[]);
        throw new Error("Percement non confirmé : "+JSON.stringify(statut),{cause});
      });
      const percement=await instantane();
      assert.equal(percement.dalles[0].tremies.length,lu.dalles[0].tremies.length+1);
      assert(percement.dalles[0].tremies.at(-1).length>4,"la trémie en L ne se réduit pas à sa boîte rectangulaire");
      for(let i=0;i<2;i++){
        await vue.focus();await page.keyboard.press("Control+z");
        await page.waitForFunction(n=>window.fadiPlanche.pas()===n,percement.pas-i-1);
      }
      await carte.getByRole("tab",{name:"Générer"}).click();
    }
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n,v.pas);
    assert.deepEqual(await instantane(),v);
    console.log("✓ F07.4 natif : "+type+" — prévisualisation sans mutation, confirmation en un pas et Undo.");
    return e;
  };
  for(const type of ["palier","u","balance","helicoidal"]) await essayer(type);
  await barreDisponible.waitFor();
  await carte.locator("[data-typologie=courbe]").click();
  await carte.locator('[data-typologie="courbe"][aria-pressed="true"]').waitFor();
  await barreDisponible.getByRole("button",{name:"Prévisualiser depuis la courbe sélectionnée"}).waitFor();
  await champs({depart:rdc.id,arrivee:r1.id,nombre:"14",largeur:"0,80",epaisseurMarche:"0,10",foulee:"0,38",sens:"gauche",materiau:"beton",exposition:"interieur"});
  await previsualiser();
  await carte.locator("#erreur:not([hidden])").filter({hasText:/courbe libre ouverte/}).waitFor();
  await carte.locator("[data-poser-forme-native]:enabled").waitFor();
  assert.deepEqual(await instantane(),avant,"absence de tracé : refus sans repli sur un arc");
  if(!traceFixture){
    // Projeter à l’écran ne fixe pas l’altitude du clic. Le plan de travail suit
    // le niveau brut. Accrocher la première ancre à un sommet du sol fini.
    const z = rdc.altitude + rdc.solFini;
    const debut = await pointVisiblePlanche(page,{x:.55,y:1.25,z});
    await vue.focus();
    await page.keyboard.press("l");
    await page.mouse.move(debut.x,debut.y);
    for (const x of [0,.55]) {
      await page.keyboard.type(`[${x};1.25;${z}]`);
      await page.keyboard.press("Enter");
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(z=>Object.values(window.fadiPlanche.modele().racine.sommets).some(({position:p})=>
      Math.hypot(p.x-.55,p.y-1.25,p.z-z)<1e-6),z);
    await vue.focus(); await page.keyboard.press("Control+Shift+Space"); await page.keyboard.press("Shift+Q"); await page.keyboard.press("b");
    await page.waitForFunction(()=>window.fadiPlanche.outil()==="courbe-bezier");
    for(const [x,y] of [[.55,1.25],[2.4,1.4],[3.5,2.2]]){
      const p=await pointVisiblePlanche(page,{x,y,z:rdc.altitude+rdc.solFini});
      await page.mouse.click(p.x,p.y);
    }
    await vue.focus();await page.keyboard.press("Enter");
    await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().racine.courbes).some(k=>k.genre==="libre"&&k.controle));
  }
  const trace=await page.evaluate(()=>Object.values(window.fadiPlanche.modele().racine.courbes).find(k=>k.genre==="libre"&&k.controle));
  const solFini = rdc.altitude + rdc.solFini;
  assert(trace.controle.ancres.every(a=>Math.abs(a.point.z-solFini)<1e-6),
    "Ancrage de la Bézier sur le sol fini : "+JSON.stringify(trace.controle.ancres));
  await page.evaluate(ids=>window.fadiPlanche.choisir(ids),trace.aretes);
  const avantCourbe=await instantane();
  await previsualiser();
  await attendreTitre("Confirmer l’escalier natif","courbe");
  await page.waitForFunction(()=>window.fadiPlanche.apercuEscalier()>0);
  assert.deepEqual(await instantane(),avantCourbe);
  await confirmer();
  // E-16 (revue B #890) : l’hôte relit la preuve officielle du paquet après la fermeture du dialogue, puis engage
  // l’opération ; on attend l’état observable (un pas de plus, l’escalier rattaché à la courbe), jamais un délai.
  await page.waitForFunction(({id,pas})=>{
    const h=window.fadiPlanche;
    return h.pas()===pas+1&&Object.values(h.modele().annotations?.escaliersV2??{}).some(x=>x.sourceCourbe===id);
  },{id:trace.id,pas:avantCourbe.pas});
  const courbe=(await instantane()).escaliers.find(x=>x.sourceCourbe===trace.id);
  assert(courbe?.parametres.trajetM?.length>3);
  assert(courbe.parametres.gironM>0);
  assert.deepEqual(await page.evaluate(id=>window.fadiPlanche.modele().racine.courbes[id],trace.id),trace);
  await vue.focus();await page.keyboard.press("Control+z");
  await page.waitForFunction(n=>window.fadiPlanche.pas()===n,avantCourbe.pas);
  if(!traceFixture){
    // Retirer successivement le tracé et son segment d’accrochage.
    assert.equal(avantCourbe.pas,avant.pas+2);
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n,avant.pas+1);
    await page.keyboard.press("Control+z");
  }
  await page.waitForFunction(n=>window.fadiPlanche.pas()===n,avant.pas);
  console.log("✓ F07.4 courbe : absence refusée, tracé sélectionné conservé, foulée réellement calculée et Undo.");
  return essayer("l");
}
