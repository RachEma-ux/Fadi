/** IFC 3/4-d · BASE_URL=… node apps/web/e2e/planche-ifc-globalid.mjs */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, readFile } from "node:fs/promises";
import { cycleDeclare, cycleRadial, M } from "./planche-escaliers-documents.mjs";
import { relire } from "./planche-escaliers-persistance.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
const { ajouterNiveau, guidIfc, modeleVide, modifierSolFini, poserEscalier, v3 } = M;


const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
function ok(r) {
  assert.equal(r.ok, true, r.erreur);
  return r;
}
const bas = ok(ajouterNiveau(modeleVide(), { nom: "A", altitude: 0, hauteur: 3 }));
const haut = ok(ajouterNiveau(bas.modele, { nom: "B", altitude: 3, hauteur: 3 }));
const m = ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0)).modele, haut.id, 0)).modele;
const pose = ok(poserEscalier(m, v3(0,0,0), v3(4,0,0), {
  depart: bas.id, arrivee: haut.id, largeur: 1, contremarches: 16, paillasse: .18,
}));
const occurrence = pose.modele.annotations.escaliers[pose.id].occurrence;
const globalId = guidIfc("niveau|" + bas.id);
const out = process.env.OUT;
if (out) await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const erreurs = [], fichiers = [];
  page.on("pageerror", e => erreurs.push(e.message));
  page.on("download", d => fichiers.push(d.suggestedFilename()));
  await inscrireDansLaPage(page, `ifc-doublon-${Date.now()}@example.com`, "planche-ifc-temoin-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const document = await cycleDeclare(page, base, pose);
  await cycleRadial(page, base, pose);
  await page.goto(base+"/sandbox");
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.locator("[data-planche-vue] canvas").waitFor();
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator("[data-planche-ouvrir-compte='lod-escaliers']").click();
  const verifierRevision = async () => {
    await page.waitForFunction(id => !!window.fadiPlanche?.modele().annotations?.escaliers?.[id], pose.id);
    const modele = await page.evaluate(() => JSON.parse(JSON.stringify(window.fadiPlanche.modele())));
    assert.deepEqual(modele, document.modele);
    assert.deepEqual(await relire(page, base + "/sandbox/planches/lod-escaliers"), document);
  };
  await verifierRevision();
  // E-16 (#890, e2e p2 du 22.12) : le témoin de doublon pose un GlobalId directement dans le modèle vivant. Une écriture
  // serveur différée (après rechargement) qui tombe dans cette fenêtre enregistre fidèlement ce modèle modifié : la
  // révision avance alors sans que l'export refusé y soit pour rien. On n'ouvre la fenêtre qu'une fois la synchronisation
  // au repos et sans envoi depuis 1,5 s, et on vérifie qu'aucune écriture n'a eu lieu pendant la fenêtre.
  // Premier rechargement : le compte n'a encore ni informations ni jalons, ils partent 0,4 s après l'état « enregistre »
  // (`versions-compte.ts`) et on attend cette réponse. Aux suivants, rien n'a changé : seule leur lecture est attendue et
  // aucune écriture ne doit partir.
  let premier = true;
  const envois = [];
  page.on("request", (r) => { if (r.method() === "PUT" && r.url().includes("/sandbox/planches/")) envois.push({ date: Date.now(), chemin: new URL(r.url()).pathname }); });
  const synchroCalme = async () => {
    await attendreSynchroAuRepos(page);
    for (;;) {
      const reste = 1500 - (Date.now() - (envois.at(-1)?.date ?? 0));
      if (reste <= 0) break;
      await page.waitForTimeout(reste);
    }
    await attendreSynchroAuRepos(page);
  };
  for (const langue of ["fr","en"]) for (const width of [1280, 390]) {
    await page.evaluate(l => localStorage.setItem("fadi.langue",l), langue);
    await page.setViewportSize({ width, height: 900 });
    const informations = page.waitForResponse((r) => r.request().method() === (premier ? "PUT" : "GET") && r.url().endsWith("/sandbox/planches/lod-escaliers/versions"));
    const avant = envois.length;
    await page.reload();
    await page.locator("[data-planche-vue] canvas").first().waitFor();
    await verifierRevision();
    assert.equal((await informations).status(), 200);
    if (!premier) { await synchroCalme(); assert.deepEqual(envois.slice(avant), [], "Ouverture sans changement : rien n'est envoyé."); }
    premier = false;
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.locator("[data-planche-deux-temps]").waitFor();
    await page.keyboard.press("u");
    const panneau = page.locator("[data-planche-ifc]");
    const nom = langue === "fr" ? "Exporter en IFC structuré" : "Export as structured IFC";
    const lancer = () => panneau.getByRole("button", { name: nom }).click();
    for (const [schema, format] of [["IFC4","ifc"],["IFC2X3","ifczip"]]) {
      await panneau.locator(`[data-planche-ifc-schema="${schema}"]`).check();
      await panneau.locator(`[data-planche-ifc-format="${format}"]`).check();
      const [fichier] = await Promise.all([page.waitForEvent("download"),lancer()]);
      assert.ok(fichier.suggestedFilename().endsWith("."+format));
      await panneau.locator("[data-planche-ifc-note]").waitFor();
      assert.equal(await panneau.locator("[data-planche-ifc-erreur]").count(),0);
      const octets = await readFile(await fichier.path());
      const brut = format === "ifc" ? octets : M.lireZip(await M.deplierZip(octets))[0].donnees;
      const lu = M.lireIfcStructure(brut);
      assert.equal(lu.schema, schema);
      // Le panneau global exporte l'escalier droit d'un seul tenant, et le L déclaré avec ses volées et son palier,
      // comme l'export dédié (revue de A sur #890).
      const [angle] = Object.values(document.modele.annotations.escaliersV2);
      const objetsDroit = lu.objets.filter(o => o.globalId === guidIfc("objet|" + occurrence));
      assert.equal(objetsDroit.length, 1);
      const boite = M.boiteOccurrence(document.modele, occurrence);
      for (const [i, axe] of ["x","y","z"].entries()) {
        const valeurs = objetsDroit[0].positions.filter((_, k) => k % 3 === i);
        assert.ok(Math.abs(Math.min(...valeurs) - boite.min[axe]) < 1e-6);
        assert.ok(Math.abs(Math.max(...valeurs) - boite.max[axe]) < 1e-6);
      }
      assert.equal(objetsDroit[0].classe, "IfcStair");
      const texte = new TextDecoder().decode(brut);
      assert.ok(texte.includes(`IFCSTAIR('${guidIfc("objet|" + angle.occurrence)}'`));
      assert.equal(lu.objets.filter(o => o.globalId === guidIfc("objet|" + angle.occurrence) && o.classe !== "IfcStair").length, 0);
      assert.equal(lu.objets.filter(o => o.classe === "IfcStairFlight").length, 2);
      // Contre-revue de A : les supports déclarés restent écrits (IfcMember agrégés), aucun triangle perdu.
      assert.equal(lu.objets.filter(o => o.classe === "IfcMember").length, angle.liaison.pieces.length);
      const noteDecomposes = langue === "fr"
        ? "Escaliers natifs écrits avec leurs volées, paliers et supports déclarés : 1 (2 volées)."
        : "Native stairs written with their flights, landings and declared supports: 1 (2 flights).";
      assert.equal((await panneau.locator("[data-planche-ifc-escaliers-decomposes]").textContent())?.trim(), noteDecomposes);
      // Aucun escalier natif V2 n'est plus écrit d'un seul tenant ici : la note « sans volées » n'apparaît pas.
      assert.equal(await panneau.locator("[data-planche-ifc-escaliers-note]").count(), 0);
      const avant = fichiers.length;
      await synchroCalme();
      const envoisAvant = envois.length;
      await page.evaluate(({ occurrence, globalId }) => {
        window.fadiPlanche.modele().racine.occurrences[occurrence].ifc = { classe: "IfcStair", globalId };
      }, { occurrence, globalId });
      await lancer();
      const attendu = langue === "fr" ? `Export IFC refusé. Le GlobalId ${globalId} est utilisé plusieurs fois.`
        : `IFC export refused. GlobalId ${globalId} is used more than once.`;
      await panneau.getByText(attendu,{ exact: true }).waitFor({ timeout: 5000 });
      assert.equal(await panneau.locator("[data-planche-ifc-note]").count(),0);
      if (out && schema === "IFC4") await page.screenshot({ path: `${out}/refus-${langue}-${width}.png` });
      assert.deepEqual(erreurs,[]);
      assert.equal(fichiers.length,avant);
      await page.evaluate(id => { delete window.fadiPlanche.modele().racine.occurrences[id].ifc; }, occurrence);
      // L'export refusé n'écrit rien sur le serveur : aucun envoi pendant la fenêtre du témoin.
      assert.deepEqual(envois.slice(envoisAvant).map((e) => e.chemin), [], "aucune écriture serveur pendant l'export refusé");
      await verifierRevision();
      console.log("✓",langue,width,schema,format,attendu);
    }
  }
  await page.close();
} finally { await browser.close(); }
