/** F08.3/4. Sources de recette uniques et contrôles API/Chromium. Exécuter exclusivement sur une base jetable. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

mkdirSync(process.env.OUT ?? "atelier-captures/planche-caissons-bois", { recursive:true });
const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const loopback = url => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
if (!process.env.DATABASE_URL || !loopback(base) || !loopback(process.env.DATABASE_URL) || process.env.FADI_BOIS_BASE_JETABLE !== "1") {
  throw new Error("Base et application jetables sur loopback exigées (FADI_BOIS_BASE_JETABLE=1).");
}
const id = `recette-bois-${randomUUID().slice(0,12)}`;
const nom = `${id}.csv`;
const email = `${id}@example.com`;
const sql = new pg.Client({ connectionString:process.env.DATABASE_URL });
const entete = "identifiant;version;nom;source;genre;reference;epaisseur";
const ref = `${id};2;Panneau de recette;Fiche synthétique;matiere-panneau;ESSAI-01;0,019`;
let navigateur;
try {
  await sql.connect();
  navigateur = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH || undefined });
  console.log("Chromium", navigateur.version());
  const ctx = await navigateur.newContext({ locale:"fr-CH", viewport:{ width:1540, height:960 } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror",e=>erreurs.push(e.message));
  page.setDefaultTimeout(25000);
  await inscrireDansLaPage(page,email,randomUUID(),base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const importer = (genre, text, essai) => ctx.request.post(`${base}/admin/addons/bibliotheque/bois/${genre}${essai ? "?essai=1" : ""}`, {
    data:{ nom, contenu:Buffer.from(text).toString("base64") },
  });
  const doc = [entete,ref].join("\n");
  assert.ok([401,403,404].includes((await importer("catalogue",doc,true)).status()), "l'aperçu est réservé à l’administration");
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1",[email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)",[email]);
  const nombre = async () => Number((await sql.query("SELECT count(*) AS n FROM sandbox_catalogue_bois WHERE id = $1",[id])).rows[0].n);
  const essai = await importer("catalogue",doc,true);
  assert.equal(essai.status(),200);
  assert.equal((await essai.json()).aAjouter,1);
  assert.equal(await nombre(),0);
  const mauvais = await importer("catalogue",doc+"\n"+ref.replace(id,id+"-bad").replace("Fiche synthétique",""),false);
  assert.equal(mauvais.status(),400);
  assert.equal(await nombre(),0);
  await page.goto(`${base}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const admin = page.locator("[data-admin-catalogue-bois]");
  await admin.locator("[data-admin-bois-fichier]").setInputFiles({ name:nom, mimeType:"text/csv", buffer:Buffer.from(doc) });
  await admin.locator("[data-admin-bois-apercu] tr").waitFor();
  assert.equal(await nombre(),0);
  await admin.locator("[data-admin-bois-confirmer]").click();
  await admin.locator("[data-admin-bois-importe]").waitFor();
  assert.equal(await nombre(),1);
  assert.equal((await importer("catalogue",doc.replace("0,019","0,025"),false)).status(),409);
  const varEntete = "identifiant;version;nom;source;matiere-panneau";
  assert.equal((await importer("variantes",varEntete+`\n${id};1;Variante de recette;Fiche synthétique;${id}@1`,false)).status(),400);
  assert.equal((await importer("variantes",varEntete+`\n${id};1;Variante de recette;Fiche synthétique;${id}@2`,false)).status(),201);

  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout:60000 });
  await page.waitForFunction(()=>!!window.fadiPlanche);
  const vue = page.locator("[data-planche-vue]");
  await page.locator("[data-planche-panneau-icone='materiaux']").click();
  const matieres = page.locator("[data-planche-panneau='materiaux']");
  await matieres.locator("[data-planche-materiau-nom]").fill("Matière de recette caissons");
  await matieres.locator("[data-planche-materiau-creer]").click();
  const matId = await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).find(x=>x.nom === "Matière de recette caissons")?.id);
  const m = await matId.jsonValue();
  await page.locator("[data-planche-panneau-icone='materiaux']").click();
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  for (const cmd of ["caisson","boite-en-caisson"]) await page.locator(`[data-planche-deux-temps-commande='outil:${cmd}']`).waitFor();
  await page.keyboard.press("3");
  await page.waitForFunction(()=>window.fadiPlanche.outil() === "caisson");
  const barre = page.locator("[data-planche-caisson-barre]");
  const champ = n => barre.locator(`[data-planche-caisson-champ="${n}"]`);
  const confirmer = barre.locator("[data-planche-caisson-confirmer]");
  assert.equal(await confirmer.isEnabled(),false);
  for (const [k,v] of Object.entries({ largeur:"1 m", hauteur:"80 cm", profondeur:"60 cm", epaisseur:"19 mm", colonnes:"2", rangees:"2" })) await champ(k).fill(v);
  await barre.locator("[data-planche-caisson-matiere]").selectOption(m);
  await barre.locator(`[data-planche-caisson-catalogue] option[value="${id}@2"]`).waitFor({ state:"attached" });
  await barre.locator("[data-planche-caisson-catalogue]").selectOption(`${id}@2`);
  await barre.locator("[data-planche-caisson-fond]").selectOption("rapporte");
  await champ("fondEpaisseur").fill("6 mm");
  await page.waitForFunction(()=>document.querySelector("[data-planche-caisson-confirmer]")?.disabled === false);
  const pas = await page.evaluate(()=>window.fadiPlanche.pas());
  const point = await pointVisiblePlanche(page, {x:0,y:0,z:0});
  assert.ok(point);
  await page.mouse.click(point.x,point.y);
  await page.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.origine);
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),pas);
  await confirmer.click();
  await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().definitions).some(d=>d.donnees?.bois?.format === "caisson/1"));
  const resultat = await page.evaluate(()=>{
    const d = Object.values(window.fadiPlanche.modele().definitions).find(x=>x.donnees?.bois?.format === "caisson/1");
    return { pieces:Object.values(d.contenu.occurrences).length, matiere:d.donnees.bois.matiere, pas:window.fadiPlanche.pas() };
  });
  assert.equal(resultat.pieces,8);
  assert.equal(resultat.matiere.catalogueId,id);
  assert.equal(resultat.matiere.version,2);
  assert.equal(resultat.pas,pas+1);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator("[data-planche-deux-temps-commande='bibliotheque']").waitFor();
  await page.keyboard.press("l");
  const bibliotheque = page.locator("[data-planche-bibliotheque-bois]");
  await bibliotheque.locator("summary").click();
  await bibliotheque.locator(`[data-planche-bois-reference="${id}@2"]`).waitFor();
  await bibliotheque.locator("[data-planche-bois-variantes]").waitFor();
  assert.match(await bibliotheque.innerText(), /ESSAI-01/);

  // Skrine, M2 : armoire en colonnes. Même outil, un aménagement par colonne, champs vides bloquants, un pas.
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.keyboard.press("3");
  await page.waitForFunction(()=>window.fadiPlanche.outil() === "caisson");
  for (const [k,v] of Object.entries({ largeur:"2,4 m", hauteur:"2,3 m", profondeur:"60 cm", epaisseur:"19 mm", colonnes:"3" })) await champ(k).fill(v);
  await barre.locator("[data-planche-caisson-armoire]").check();
  const armoire = page.locator("[data-planche-armoire]");
  await armoire.waitFor();
  const poser = armoire.locator("[data-planche-armoire-poser]");
  assert.equal(await poser.isEnabled(),false);
  assert.equal(await armoire.locator("[data-planche-armoire-motif]").getAttribute("data-planche-armoire-motif"),"planche.armoire.motif.genre");
  const colonne = async (i, genre, champs) => {
    await armoire.locator(`[data-planche-armoire-colonne="${i}"]`).click();
    await armoire.locator("[data-planche-armoire-genre]").selectOption(genre);
    for (const [k,v] of Object.entries(champs)) await armoire.locator(`[data-planche-armoire-champ="${k}"]`).fill(v);
  };
  await colonne(0,"etageres",{ cases:"5" });
  // Choisir une colonne ne laisse aucun contour de focus : le croquis est en mètres, un contour en pixels le couvrirait.
  const contour = () => page.evaluate(()=>{ const e = document.activeElement; return { colonne:e?.getAttribute("data-planche-armoire-colonne"), contour:getComputedStyle(e).outlineStyle }; });
  await armoire.locator('[data-planche-armoire-colonne="1"]').click();
  assert.deepEqual(await contour(),{ colonne:"1", contour:"none" });
  await page.keyboard.press("Tab");
  assert.deepEqual(await contour(),{ colonne:"2", contour:"none" });
  await armoire.locator('[data-planche-armoire-colonne="0"]').click();
  await armoire.locator("[data-planche-armoire-plus]").click();
  await colonne(1,"penderie",{ penderie:"1,7" });
  await colonne(2,"tiroirs",{ tiroirs:"0,2", jeu:"2 mm", jeuCoulisse:"12,5 mm", profondeurTiroir:"45 cm" });
  // « + » ajoute un tiroir sans hauteur : la pose attend sa saisie.
  await armoire.locator("[data-planche-armoire-tiroir-plus]").click();
  assert.equal(await armoire.locator("[data-planche-armoire-tiroirs]").getAttribute("data-planche-armoire-tiroirs"),"2");
  assert.equal(await armoire.locator("[data-planche-armoire-motif]").getAttribute("data-planche-armoire-motif"),"planche.armoire.motif.tiroirs");
  await armoire.locator('[data-planche-armoire-champ="tiroirs"]').fill("0,2; 0,2");
  await armoire.locator("[data-planche-armoire-apercu]").filter({ hasText:"tringles 1, paires de coulisses 2" }).waitFor();
  const pasArmoire = await page.evaluate(()=>window.fadiPlanche.pas());
  const origine = await pointVisiblePlanche(page, {x:3,y:0,z:0});
  assert.ok(origine);
  await page.mouse.click(origine.x,origine.y);
  await page.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.origine);
  await poser.click();
  await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().definitions).some(d=>d.nom === "Armoire" && d.donnees?.bois?.cotes?.amenagements?.length === 3));
  const posee = await page.evaluate(()=>{
    const defs = Object.values(window.fadiPlanche.modele().definitions);
    return { reservations:defs.filter(d=>d.donnees?.bois?.format === "reservation-bois/1").map(d=>d.donnees.bois.genre).sort(), pas:window.fadiPlanche.pas() };
  });
  assert.deepEqual(posee.reservations,["coulisses","coulisses","tringle"]);
  assert.equal(posee.pas,pasArmoire+1);
  await page.screenshot({ path:`${process.env.OUT ?? "atelier-captures/planche-caissons-bois"}/armoire-bureau.png` });
  // Téléphone 390 px : croquis pleine largeur, boutons de 44 px.
  await page.setViewportSize({ width:390, height:844 });
  const hPlus = await armoire.locator("[data-planche-armoire-suivante]").evaluate(b=>b.getBoundingClientRect().height);
  assert.ok(hPlus >= 44, `bouton ▸ de ${hPlus} px`);
  await page.screenshot({ path:`${process.env.OUT ?? "atelier-captures/planche-caissons-bois"}/armoire-telephone.png` });

  // Au doigt, 390 px : la même Planche rouverte sur un téléphone, deux touchers rouvrent le caisson puis l'armoire.
  const plancheId = `${id}-doigt`;
  const envoi = await ctx.request.put(`${base}/sandbox/planches/${plancheId}`,{ data:{ nom:"Armoire au doigt", modele:await page.evaluate(()=>window.fadiPlanche.modele()), versionBase:0, operations:[] } });
  assert.ok(envoi.ok(),`${envoi.status()} ${await envoi.text()}`);
  const telephone = await navigateur.newContext({ locale:"fr-CH", viewport:{ width:390, height:844 }, hasTouch:true, isMobile:true, storageState:await ctx.storageState() });
  const tel = await telephone.newPage();
  tel.on("pageerror",e=>erreurs.push(e.message));
  tel.setDefaultTimeout(25000);
  const rouvrir = async (nomDefinition) => {
    await tel.goto(`${base}/sandbox`);
    await tel.waitForFunction(()=>!!window.fadiPlanche);
    await tel.locator("[data-planche-menu-ouvrir]").tap();
    await tel.locator("[data-planche-menu-item='ouvrir']").tap();
    await tel.locator(`[data-planche-ouvrir-compte='${plancheId}']`).or(tel.locator(`[data-planche-ouvrir='${plancheId}']`)).first().tap();
    // Origine de l'objet, lue dans le modèle : un point du chant avant de sa joue gauche.
    const place = await tel.waitForFunction((n)=>{
      const m = window.fadiPlanche.modele();
      const o = Object.values(m.racine.occurrences).find(x=>m.definitions[x.definition]?.nom === n);
      return o && [o.transformation[3], o.transformation[7], o.transformation[11]];
    },nomDefinition);
    // Le menu se replie juste après la lecture du modèle : viser avant, c'est viser le menu.
    await tel.locator("[data-planche-menu-item='ouvrir']").waitFor({ state:"hidden" });
    const [x,y,z] = await place.jsonValue();
    const cible = await pointVisiblePlanche(tel,{ x:x+0.0095, y, z:z+0.4 });
    await tel.touchscreen.tap(cible.x,cible.y);
    await tel.touchscreen.tap(cible.x,cible.y);
    await tel.waitForFunction(()=>window.fadiPlanche.outil() === "caisson");
  };
  await rouvrir("Caisson");
  const barreTel = tel.locator("[data-planche-caisson-barre]");
  assert.equal(await barreTel.locator("[data-planche-caisson-armoire]").isChecked(),false);
  assert.equal(await barreTel.locator('[data-planche-caisson-champ="rangees"]').inputValue(),"2");
  await rouvrir("Armoire");
  const armoireTel = tel.locator("[data-planche-armoire]");
  await armoireTel.locator('[data-planche-armoire-section-colonne="2"]').filter({ hasText:"tiroirs : 2" }).waitFor();
  await armoireTel.locator('[data-planche-armoire-colonne="2"]').tap();
  assert.equal(await armoireTel.locator('[data-planche-armoire-champ="tiroirs"]').inputValue(),"0,2; 0,2");
  const petits = await armoireTel.evaluate(d=>[...d.querySelectorAll("button,select,summary,input:not([type=checkbox])")].filter(e=>e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e=>`${e.tagName} ${e.getBoundingClientRect().height}`));
  assert.deepEqual(petits,[]);
  await tel.screenshot({ path:`${process.env.OUT ?? "atelier-captures/planche-caissons-bois"}/armoire-doigt.png` });
  await telephone.close();
  assert.deepEqual(erreurs,[]);
  console.log("F08 : aperçu sans écriture, import atomique et versionné, outils référencés, caisson natif posé en un seul pas ; M2 : armoire en colonnes, réservations hors débit, 390 px, réouverture au doigt.");
} finally {
  if (navigateur) await navigateur.close();
  // Versions de catalogue immuables (déclencheurs de 0061) : rien à retirer, l'identifiant de recette est unique.
  await sql.end();
}
