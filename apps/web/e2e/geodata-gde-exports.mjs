// T07 (GDE-L05). Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium OUT=/tmp/gde-l05 node e2e/geodata-gde-exports.mjs
// Zone de l'exemple du dépôt et deux couches de test, sans compte ni base réelle. Le serveur simulé rend les fichiers
// produits par le vrai module pur (ssrLoadModule) : le SVG est relu par DOMParser, le PDF et le DXF par leur en-tête.
// Le verdict réel (droits, révision, remise) est testé sur PostGIS par la suite DB-3 geodata-diagrammes-exports.test.ts (T04).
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
const serveur = await createServer({ root:fileURLToPath(new URL("../",import.meta.url)), configFile:false,
  esbuild:{jsx:"automatic"}, server:{host:"127.0.0.1",port:0,hmr:false}, optimizeDeps:{entries:["e2e/geodata-gde-exports-hote.tsx"]} });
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
    const erreurs = [], demandes = [], inconnus = [];
    page.on("pageerror",e => erreurs.push(e.message));
    const fr = lang === "fr", t = (a,b) => fr ? a : b;
    const versions = [], exports = new Map();
    let mode = "autorise", remise = "ok";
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
        const id = "gdxd-" + (exports.size + 1), expireLe = new Date(Date.UTC(2027,0,20)).toISOString();
        if (mode === "refuse") return r.fulfill({status:201,json:{id,etat:"refuse",format:corps.format,calque,diagrammeId:"essai",revision,
          refus:[{coucheId:"beta",titre:titres.beta,motif:"Calque matriciel : il ne s'exporte pas en vectoriel. Masquez-le pour exporter le reste, ce qui crée une nouvelle révision."},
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
      if (rem && exports.has(rem[1])) {
        if (remise === "retire") return r.fulfill({status:409,json:{error:"relancer",
          message:"Le diagramme ou ses sources ont changé depuis le verdict. Relancez l'export."}});
        const f = exports.get(rem[1]);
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
    await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
    assert.deepEqual(demandes.at(-1), {revision:1, format:"svg"});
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
    await panneau.locator('[data-gd-export-portee="calque"] input').check();
    await panneau.locator("[data-gd-export-calque]").selectOption("beta");
    await page.waitForFunction(() => document.querySelector("[data-gd-export-verdict]")?.getAttribute("data-gd-export-verdict") === "autorise");
    assert.deepEqual(demandes.at(-1), {revision:1, format:"svg", calque:"beta"});
    const seul = await lire();
    assert.equal(seul.nom, "diagramme-essai-r1-beta.svg");
    assert.deepEqual(await page.evaluate(texte => [...new DOMParser().parseFromString(texte,"image/svg+xml").querySelectorAll("g[data-couche]")].map(g=>g.getAttribute("data-couche")),
      seul.octets.toString("utf8")), ["beta"]);

    // Source retirée depuis le verdict : la remise répond 409 « relancer », aucun fichier.
    remise = "retire";
    await telecharger.click();
    await panneau.locator("[data-gd-export-remise]").filter({hasText:t("Le diagramme ou ses sources ont changé depuis le verdict. Relancez l'export.",
      "The diagram or its sources changed after the verdict. Run the export again.")}).waitFor();
    remise = "ok";

    // Refus motivé par calque : rien n'est omis, Télécharger inactif.
    mode = "refuse";
    await panneau.locator('[data-gd-export-portee="diagramme"] input').check();
    await panneau.locator('[data-gd-export-verdict="refuse"]').waitFor();
    assert.equal(await panneau.locator("[data-gd-export-refus]").count(), 2);
    assert.match(await verdict.innerText(), new RegExp(t("Export refusé\\.","Export refused\\.")));
    assert.match(await verdict.innerText(), new RegExp(t("Calque matriciel","Raster layer")));
    assert.equal(await telecharger.isDisabled(), true);
    if (process.env.OUT) await page.screenshot({path:`${process.env.OUT}/gde-l05-${lang}${width}-refus.png`});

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
