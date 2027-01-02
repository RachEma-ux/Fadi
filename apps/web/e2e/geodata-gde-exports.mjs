// T07 (GDE-L05). Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium OUT=/tmp/gde-l05 node e2e/geodata-gde-exports.mjs
// Zone de l'exemple du dépôt et deux couches de test, sans compte ni base réelle. Le serveur simulé rend les fichiers
// produits par le vrai module pur (ssrLoadModule) : le SVG est relu par DOMParser, le PDF et le DXF par leur en-tête.
// Le verdict réel (droits, révision, remise) est testé sur PostGIS par la suite DB-3 geodata-diagrammes-exports.test.ts (T04).
import { deplierSection } from "./lib-gde-sections.mjs";
import { chromium } from "playwright";
import { createServer } from "vite";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const exemple = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-parcel.json", import.meta.url), "utf8"));
const points = exemple.vertexOrder.map(id => {
  const {lon, lat} = exemple.bornesWgs84FromSource.find(b => b.id === id).wgs84;
  return [lon,lat];
});
const anneau = [...points,points[0]];
const zone = { id: "zone-test", revision: 3, nature: "zone", nom: exemple.commune, provenance: "import",
  provenanceDetail: exemple.sourceBlock, geometrie: {type:"Polygon",coordinates:[anneau]} };
const couches = ["alpha","beta"].map((coucheId,i) => ({ coucheId, versionId: coucheId + "-v1",
  opacite: 1, visible: true, filtre: null, style:{mode:"simple", couleur: i ? "#666699" : "#cc7711"} }));
const titres = { alpha: "Cours d'eau (synthétique)", beta: "Chemins (synthétique)" };
const serveur = await createServer({ appType: "custom", root:fileURLToPath(new URL("../",import.meta.url)), configFile:false,
  esbuild:{jsx:"automatic"}, server:{host:"127.0.0.1",port:0,hmr:false}, optimizeDeps:{force:true,entries:["e2e/geodata-gde-exports-hote.tsx"]} });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const { composerPlanDiagramme, encoderExportDiagramme, MENTION_FOND } =
  await serveur.ssrLoadModule(fileURLToPath(new URL("../../../packages/geodata-model/src/export-diagramme.ts", import.meta.url)));
const navigateur = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]});

/** Fichier réel du module pur pour une demande d'export simulée. */
function fichier(exportId, revision, format, calque) {
  const plan = composerPlanDiagramme({
    diagramme: { id: "essai", revision, nom: "Témoin L05" }, zone: { id: zone.id, revision: zone.revision, geometrie: zone.geometrie },
    cadre: "rectangle", traces: [{ type: "sommets", visible: true, opacite: 1 }, { type: "contour", visible: true, opacite: 0.75 }],
    calques: couches.map((k, i) => ({ coucheId: k.coucheId, versionId: k.versionId, titre: titres[k.coucheId], opacite: 1,
      objets: [i ? { code: "c1", couleur: k.style.couleur, geometrie: { type: "LineString", coordinates: [points[0], points[2]] } }
        : { code: "e1", couleur: k.style.couleur, geometrie: { type: "Point", coordinates: points[1] } }],
      legende: [{ libelle: titres[k.coucheId], couleur: k.style.couleur }], attribution: "Jeu témoin", licence: "Licence essai" })),
    decisionExportId: exportId, calqueSeul: calque,
  });
  assert.ok(plan.ok, JSON.stringify(plan));
  return encoderExportDiagramme(plan.plan, format);
}

try {
  for (const [lang,width] of [["fr",1280],["en",390]]) {
    const page = await navigateur.newPage({viewport:{width,height:width===390 ? 844 : 900}, acceptDownloads:true});
    page.setDefaultTimeout(12000);
    await page.clock.install({time: new Date()});
    const erreurs = [], demandes = [], inconnus = [], telechargements = [];
    page.on("pageerror",e => erreurs.push(e.message));
    page.on("download",e => telechargements.push(e.suggestedFilename()));
    const fr = lang === "fr", t = (a,b) => fr ? a : b;
    const motifFeuille = "La légende ne tient pas sur la feuille : changez l’orientation ou la place de la légende, ou masquez des couches.";
    const versions = [], exports = new Map(), remises = new Map();
    let mode = "autorise", numeroRecu = 0, refusRemise, prochaineEcheance;
    await page.route(origine+"l05",r=>r.fulfill({contentType:"text/html",body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-gde-exports-hote.tsx"></script></body></html>`}));
    await page.route("**/geodata/api/**",r=>{
      const chemin = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
      const methode = r.request().method();
      if (chemin === "zones") return r.fulfill({json:{zones:[zone]}});
      if (chemin === "cartes/temoin") return r.fulfill({json:{composition:{couches}}});
      if (chemin.startsWith("tuiles/")) return r.fulfill({status:204});
      const k = couches.find(c=>chemin==="couches/"+c.coucheId);
      if (k) return r.fulfill({json:{id:k.coucheId,titre:titres[k.coucheId],raster:null,version:{
        id:k.versionId,libelle:exemple.sourceVersion,etat:"publiee",source:{titre:"Source test"},attribution:"Jeu témoin",licence:"Licence essai",
        droits:{consultation:"autorise",tuiles:"autorise",export:"autorise"}}}});
      if (chemin === "diagrammes" && methode === "GET") return r.fulfill({json:{revisions:versions}});
      if (chemin === "diagrammes" && methode === "POST") {
        versions.push({...r.request().postDataJSON(),id:"essai",revision:versions.length+1,etat:"brouillon",creeLe:new Date().toISOString()});
        return r.fulfill({json:versions.at(-1)});
      }
      const exp = /^diagrammes\/essai\/(\d+)\/exports$/.exec(chemin);
      if (exp && methode === "POST") {
        const corps = r.request().postDataJSON(), revision = Number(exp[1]), calque = corps.calque ?? null;
        demandes.push({revision, ...corps});
        if (mode === "indisponible") return r.fulfill({status:409,json:{error:"indisponible",actualisationVolontaire:true,
          message:"Diagramme indisponible : une source ou la zone a changé de révision. Actualisez le diagramme avant d'exporter."}});
        const id = "gdxd-" + (++numeroRecu);
        const expireLe = new Date(prochaineEcheance ?? Date.now() + 30 * 24 * 60 * 60_000).toISOString();
        prochaineEcheance = undefined;
        if (mode === "refuse" || mode === "feuille") return r.fulfill({status:201,json:{id,etat:"refuse",format:corps.format,calque,diagrammeId:"essai",revision,
          refus:mode === "feuille" ? [{coucheId:null,titre:"Témoin L05",motif:motifFeuille}] :
            [{coucheId:"beta",titre:titres.beta,motif:"Calque matriciel : il ne s'exporte pas en vectoriel. Masquez-le pour exporter le reste, ce qui crée une nouvelle révision."},
            {coucheId:"alpha",titre:titres.alpha,motif:"Export de composition : refusé par les conditions de la source"}],
          attributions:["Jeu témoin"],sources:[],fichier:null,nomFichier:null,expireLe}});
        const f = fichier(id, revision, corps.format, calque);
        exports.set(id, f);
        const nomFichier = `diagramme-essai-r${revision}${calque ? "-" + calque : ""}.${f.extension}`;
        return r.fulfill({status:201,json:{id,etat:"autorise",format:corps.format,calque,diagrammeId:"essai",revision,refus:[],
          attributions:["Jeu témoin"],sources:couches.filter(c=>!calque||c.coucheId===calque).map(c=>({coucheId:c.coucheId,titre:titres[c.coucheId],licence:"Licence essai",attribution:"Jeu témoin"})),
          fichier:`/geodata/api/diagrammes/exports/${id}/fichier`,nomFichier,expireLe}});
      }
      const rem = /^diagrammes\/exports\/([^/]+)\/fichier$/.exec(chemin);
      if (rem && methode === "GET") {
        const [, id] = rem;
        remises.set(id, (remises.get(id) ?? 0) + 1);
        const f = exports.get(id);
        if (!f) return r.fulfill({status:404,json:{error:"not_found",message:"Ressource introuvable."}});
        if (refusRemise?.id === id) {
          const {statut, error, message} = refusRemise;
          return r.fulfill({status:statut,json:{error,message}});
        }
        return r.fulfill({status:200,contentType:f.mediaType,body:Buffer.from(f.octets)});
      }
      if (chemin.startsWith("diagrammes/essai/")) return r.fulfill({json:versions[Number(chemin.split("/")[2])-1]});
      inconnus.push(methode + " " + chemin);
      return r.fulfill({status:404,json:{}});
    });
    await page.goto(origine+"l05");
    const ouvrir = page.locator("[data-gd-diagramme]");
    await ouvrir.waitFor();

    // Aide « ? » : la commande est listée, avec sa touche, lue dans la table unique.
    await page.keyboard.press("?");
    const ligneAide = page.locator('[data-gd-aide-ligne="exporter-diagramme"]');
    await ligneAide.waitFor();
    assert.equal((await ligneAide.innerText()).replace(/\s+/g," ").trim(), t("Exporter le diagramme Alt+N","Export the diagram Alt+N"));
    await page.locator("[data-gd-aide-fermer]").click();

    await ouvrir.click();
    const d = page.getByRole("dialog");
    const btn = (fr2,en2) => d.getByRole("button",{name:t(fr2,en2),exact:true});
    const exporter = d.locator("[data-gd-exporter-diagramme]");
    await deplierSection(d, "legende");
    await d.locator("[data-gd-legende-couche]").first().waitFor();
    // Aucun export d'un diagramme jamais enregistré : bouton inactif, Alt+N sans effet.
    assert.equal(await exporter.isDisabled(), true);
    assert.equal(await exporter.getAttribute("aria-keyshortcuts"), "Alt+N");
    await page.keyboard.press("Alt+n");
    assert.equal(await d.locator("[data-gd-export-diagramme]").count(), 0);
    await btn("Enregistrer le brouillon","Save draft").click();
    await d.getByText(t("Brouillon enregistré","Draft saved"),{exact:true}).waitFor();
    // La révision enregistrée arrive avec la relecture qui suit l'avis : attendre l'état observable du bouton.
    await d.locator("[data-gd-exporter-diagramme]:not([disabled])").waitFor({timeout:10_000});
    assert.equal(await exporter.isDisabled(), false);

    // Alt+N ouvre le panneau à la place de la colonne Couches ; verdict SVG du diagramme entier.
    await d.locator("section h3").first().click();
    await page.keyboard.press("Alt+n");
    const panneau = d.locator("[data-gd-export-diagramme]");
    await panneau.waitFor();
    const verdict = panneau.locator("[data-gd-export-verdict]");
    const telecharger = panneau.locator("[data-gd-export-telecharger]");
    const demandeCalqueBeta = {revision:1, format:"svg", calque:"beta", ...(lang === "en" ? {langue:"en"} : {})};
    const estDemandeCalqueBeta = r => {
      if (r.request().method() !== "POST" ||
          new URL(r.url()).pathname !== "/geodata/api/diagrammes/essai/1/exports") return false;
      const corps = r.request().postDataJSON();
      return corps.format === demandeCalqueBeta.format && corps.calque === demandeCalqueBeta.calque;
    };
    await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
    assert.deepEqual(demandes.at(-1), {revision:1, format:"svg", ...(lang === "en" ? {langue:"en"} : {})});
    assert.equal(await d.locator(".gd-edition").count(), 0);
    assert.match(await verdict.innerText(), new RegExp(t("Export autorisé par le serveur","Export authorised by the server")));
    assert.match(await verdict.innerText(), /Cours d'eau \(synthétique\) \/ Licence essai \/ Jeu témoin/);
    assert.match(await panneau.innerText(), new RegExp(t("fond non inclus","basemap not included")));
    if (process.env.OUT) {
      mkdirSync(process.env.OUT,{recursive:true});
      await page.screenshot({path:`${process.env.OUT}/gde-l05-${lang}${width}-autorise.png`});
    }
    const lire = async () => {
      const [dl] = await Promise.all([page.waitForEvent("download"), telecharger.click()]);
      const chemin = await dl.path();
      return { nom: dl.suggestedFilename(), octets: readFileSync(chemin) };
    };
    const svg = await lire();
    assert.equal(svg.nom, "diagramme-essai-r1.svg");
    await panneau.locator("[data-gd-export-remise]").waitFor();
    const lu = await page.evaluate(texte => {
      const doc = new DOMParser().parseFromString(texte, "image/svg+xml");
      return { erreur: doc.getElementsByTagName("parsererror").length, groupes: [...doc.querySelectorAll("g[data-couche]")].map(g => g.getAttribute("data-couche")),
        images: doc.querySelectorAll("image, foreignObject").length, texte: doc.documentElement.textContent };
    }, svg.octets.toString("utf8"));
    assert.equal(lu.erreur, 0);
    assert.deepEqual(lu.groupes, ["alpha","beta"]);
    assert.equal(lu.images, 0);
    assert.ok(lu.texte.includes(`${MENTION_FOND.fr} · ${MENTION_FOND.en}`) && lu.texte.includes("Jeu témoin"));

    // PDF puis DXF : un nouveau verdict à chaque format, fichiers du module pur.
    await panneau.locator('[data-gd-export-format="pdf"] input').check();
    await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
    assert.equal(demandes.at(-1).format, "pdf");
    assert.equal(await telecharger.innerText().then(s=>s.trim()), t("Télécharger le PDF","Download the PDF"));
    const pdf = await lire();
    assert.equal(pdf.octets.subarray(0,8).toString("latin1"), "%PDF-1.4");
    await panneau.locator('[data-gd-export-format="dxf"] input').check();
    await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
    const dxf = (await lire()).octets.toString("latin1");
    assert.ok(dxf.includes("\nLAYER\n2\nCALQUE_ALPHA") && dxf.includes("\nLAYER\n2\nCALQUE_BETA") && dxf.trimEnd().endsWith("EOF"));

    // Un calque seul : la demande nomme le calque, le SVG n'a que ce groupe.
    await panneau.locator('[data-gd-export-format="svg"] input').check();
    // Le calque beta peut être le premier proposé. Dans ce cas la portée déclenche déjà le POST.
    const [reponseCalque] = await Promise.all([
      page.waitForResponse(estDemandeCalqueBeta),
      (async () => {
        await panneau.locator('[data-gd-export-portee="calque"] input').check();
        const choix = panneau.locator("[data-gd-export-calque]");
        if (await choix.inputValue() !== "beta") await choix.selectOption("beta");
      })(),
    ]);
    assert.equal(reponseCalque.status(), 201);
    let recu = await reponseCalque.json();
    await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
    assert.deepEqual(demandes.at(-1), demandeCalqueBeta);
    const seul = await lire();
    assert.equal(seul.nom, "diagramme-essai-r1-beta.svg");
    assert.equal(remises.get(recu.id), 1);
    assert.deepEqual(await page.evaluate(texte => [...new DOMParser().parseFromString(texte,"image/svg+xml").querySelectorAll("g[data-couche]")].map(g=>g.getAttribute("data-couche")),
      seul.octets.toString("utf8")), ["beta"]);

    const perime = panneau.locator('[data-gd-export-verdict="perime"]');
    const verification = perime.getByRole("button",{name:t("Vérifier à nouveau","Check again"),exact:true});
    const texteAutorise = t("Export autorisé par le serveur","Export authorised by the server");
    const texteExpire = t("Export expiré : relancez l'export.","Export expired: run the export again.");
    const recusPerimes = new Map();
    async function verifierRecuPerime(motif) {
      await perime.locator("[data-gd-export-remise]").filter({hasText:motif}).waitFor();
      assert.equal(await panneau.getByText(texteAutorise,{exact:true}).count(), 0);
      assert.equal(await telecharger.isDisabled(), true);
      assert.equal(await verification.locator("svg[data-tabler]").count(), 1);
      // L'activation d'un bouton désactivé ne peut pas redemander le reçu.
      await telecharger.evaluate(bouton => bouton.click());
    }
    async function verifierANouveau(ancien) {
      const nombreDemandes = demandes.length;
      const [reponse] = await Promise.all([page.waitForResponse(estDemandeCalqueBeta), verification.click()]);
      assert.equal(reponse.status(), 201);
      const nouveau = await reponse.json();
      assert.notEqual(nouveau.id, ancien.id);
      assert.equal(nouveau.etat, "autorise");
      await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
      assert.equal(await telecharger.isDisabled(), false);
      assert.deepEqual(demandes.slice(nombreDemandes), [demandeCalqueBeta]);
      assert.equal(remises.get(ancien.id) ?? 0, recusPerimes.get(ancien.id));
      return nouveau;
    }

    // Droits retirés, échéance rejetée par le serveur, puis reçu purgé.
    for (const refus of [
      {statut:409,error:"relancer",message:"Le diagramme ou ses sources ont changé depuis le verdict. Relancez l'export.",
        en:"The diagram or its sources changed after the verdict. Run the export again."},
      {statut:410,error:"export_expire",message:"Export expiré : relancez l'export.",en:texteExpire},
      {statut:404,error:"not_found",message:"Export indisponible.",en:"Export unavailable."},
    ]) {
      if (refus.statut === 404) assert.equal(exports.delete(recu.id), true);
      else refusRemise = {...refus, id:recu.id};
      const avant = remises.get(recu.id) ?? 0;
      const fichiersAvant = telechargements.length;
      const [reponse] = await Promise.all([
        page.waitForResponse(r => r.request().method() === "GET" &&
          new URL(r.url()).pathname === `/geodata/api/diagrammes/exports/${recu.id}/fichier`),
        telecharger.click(),
      ]);
      assert.equal(reponse.status(), refus.statut);
      recusPerimes.set(recu.id, avant + 1);
      await verifierRecuPerime(t(refus.message,refus.en));
      if (process.env.OUT && refus.statut === 409) await page.screenshot({path:`${process.env.OUT}/gde-l05-${lang}${width}-perime.png`});
      assert.equal(telechargements.length, fichiersAvant);
      if (refus.statut === 404) prochaineEcheance = await page.evaluate(() => Date.now() + 60_000);
      recu = await verifierANouveau(recu);
    }

    // À l'échéance affichée, l'interface invalide le reçu sans solliciter la remise.
    const tempsRestant = Date.parse(recu.expireLe) - await page.evaluate(() => Date.now());
    assert.ok(tempsRestant > 0 && tempsRestant <= 60_000);
    const remisesAvantEcheance = new Map(remises);
    const fichiersAvantEcheance = telechargements.length;
    recusPerimes.set(recu.id, 0);
    await page.clock.fastForward(tempsRestant + 1);
    await verifierRecuPerime(texteExpire);
    assert.deepEqual(remises, remisesAvantEcheance);
    assert.equal(telechargements.length, fichiersAvantEcheance);
    recu = await verifierANouveau(recu);
    assert.equal((await lire()).nom, "diagramme-essai-r1-beta.svg");
    assert.equal(remises.get(recu.id), 1);
    for (const [id,nombre] of recusPerimes) assert.equal(remises.get(id) ?? 0, nombre, `Remise répétée du reçu ${id}`);

    // Refus motivé par calque : rien n'est omis, Télécharger inactif.
    mode = "refuse";
    await panneau.locator('[data-gd-export-portee="diagramme"] input').check();
    await panneau.locator('[data-gd-export-verdict="refuse"]').waitFor();
    assert.equal(await panneau.locator("[data-gd-export-refus]").count(), 2);
    assert.match(await verdict.innerText(), new RegExp(t("Export refusé\\.","Export refused\\.")));
    assert.match(await verdict.innerText(), new RegExp(t("Calque matriciel","Raster layer")));
    assert.equal(await telecharger.isDisabled(), true);
    if (process.env.OUT) await page.screenshot({path:`${process.env.OUT}/gde-l05-${lang}${width}-refus.png`});

    // Un refus à l'échelle de la feuille est traduit, le titre du diagramme reste inchangé.
    mode = "feuille";
    await panneau.locator('[data-gd-export-format="dxf"] input').check();
    const feuille = panneau.locator('[data-gd-export-refus="diagramme"]');
    await feuille.filter({hasText:t(motifFeuille,
      "The legend does not fit on the sheet: change the orientation or the legend position, or hide some layers.")}).waitFor();
    assert.match(await feuille.innerText(), /Témoin L05/);
    assert.equal(await telecharger.isDisabled(), true);

    // Révision périmée : 409 indisponible, actualisation volontaire seulement.
    mode = "indisponible";
    await panneau.locator('[data-gd-export-format="pdf"] input').check();
    await panneau.locator('[data-gd-export-verdict="indisponible"]').waitFor();
    assert.equal(await telecharger.isDisabled(), true);
    assert.equal(versions.length, 1);
    await panneau.getByRole("button",{name:t("Actualiser le diagramme","Refresh the diagram"),exact:true}).click();
    await d.locator(".gd-revisions").waitFor();
    assert.equal(versions.length, 1, "aucune révision créée en silence");

    // Brouillon modifié : export inactif, avis affiché.
    mode = "autorise";
    await btn("Calques","Layers").click();
    await d.locator("section select").first().selectOption("cercle");
    assert.equal(await exporter.isDisabled(), true);
    await d.locator("[data-gd-export-avis]").filter({hasText:t("Enregistrez le diagramme avant de l'exporter.","Save the diagram before exporting it.")}).waitFor();
    assert.equal(await d.evaluate(el=>el.scrollWidth<=el.clientWidth), true);
    assert.deepEqual(inconnus, []);
    assert.deepEqual(erreurs, []);
    console.log("T07", lang, width, "OK");
    await page.close();
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
