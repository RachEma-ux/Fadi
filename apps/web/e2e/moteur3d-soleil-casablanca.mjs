/**
 * Mission Dot 09 · décalage légal de Casablanca et soleil, dans Chromium, autour du Ramadan 2026 et du retour définitif du
 * Maroc à GMT le 20 septembre 2026 (décret n° 2.26.530, tzdata IANA 2026c et suivantes).
 * Le code réel de l'application est empaqueté tel quel : la table du serveur (`fuseau-solaire.ts`), son lecteur
 * (`fuseau-solaire-utc.ts`) et le calcul du soleil (`soleil-l5.ts`) ; les deux derniers s'exécutent dans la page.
 * - le décalage est celui de la loi à chaque instant : +60, 0 pendant le Ramadan, +60, puis 0 pour toujours ;
 * - référence indépendante : `Intl` du navigateur donne le même décalage tant que sa base le connaît. Un Chromium antérieur
 *   à 2026c garde +60 après le 20.09 : l'application ne le suit pas, son décalage vient du serveur (F17) ;
 * - le calcul solaire garde l'instant UTC : la position à l'instant est celle de l'entrée civile au décalage réel, et
 *   diffère de celle d'un décalage figé à +60 le 21.09 à midi.
 * Témoin synthétique (zone fictive, latitude 33,6, longitude -7,6) : aucune donnée de compte ni de P.118.
 * La version de Chromium (qui fixe sa base tzdata ICU) et celle de Node sont consignées dans la sortie.
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const OUT = process.env.OUT ?? "atelier-captures/moteur3d-soleil-casablanca";
mkdirSync(OUT, { recursive: true });
const require = createRequire(new URL("../../../apps/api/package.json", import.meta.url));
const { build } = require("esbuild");
const racine = fileURLToPath(new URL("../../../", import.meta.url));
const paquet = await build({
  stdin: {
    contents: `export { decalageSolaireUtc, lireTableFuseauSolaire } from "./packages/sandbox-planche-model/src/fuseau-solaire-utc.ts";
export { positionSoleil } from "./packages/sandbox-planche-model/src/soleil-l5.ts";`,
    resolveDir: racine, loader: "ts",
  },
  bundle: true, format: "iife", globalName: "temoinSoleil", write: false, platform: "browser",
});
const serveur = await build({ entryPoints: [`${racine}apps/api/src/lib/fuseau-solaire.ts`], bundle: true, format: "esm", write: false, platform: "node" });
const { tableFuseauSolaire } = await import(`data:text/javascript;base64,${Buffer.from(serveur.outputFiles[0].text).toString("base64")}`);
const table = tableFuseauSolaire("Africa/Casablanca", 2026);
assert.equal(table.etat, "qualifie", `table du serveur qualifiée : ${JSON.stringify(table)}`);

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const page = await navigateur.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  await page.setContent("<!doctype html><title>Témoin solaire</title>");
  await page.addScriptTag({ content: paquet.outputFiles[0].text });
  const r = await page.evaluate((recue) => {
    const { decalageSolaireUtc, lireTableFuseauSolaire, positionSoleil } = window.temoinSoleil;
    const lue = lireTableFuseauSolaire(recue, "Africa/Casablanca");
    if (!lue) throw new Error("table du serveur refusée par son lecteur");
    const zone = { latitude: 33.6, longitude: -7.6 };
    const lire = (iso) => {
      const instant = Date.parse(iso);
      const d = new Date(instant);
      const date = { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate(), heure: d.getUTCHours() + d.getUTCMinutes() / 60 };
      const decalage = decalageSolaireUtc(lue, instant);
      // Référence indépendante de l'application : le tzdata du navigateur lu par Intl (« GMT », « GMT+01:00 »…).
      const nom = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Casablanca", timeZoneName: "longOffset" })
        .formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "";
      const m = /^GMT(?:([+-])(\d{2}):(\d{2}))?$/.exec(nom);
      const reference = m ? (m[1] ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0) : null;
      const l = new Date(instant + decalage * 60000);
      const locale = { annee: l.getUTCFullYear(), mois: l.getUTCMonth() + 1, jour: l.getUTCDate(), heure: l.getUTCHours() + l.getUTCMinutes() / 60 };
      const position = positionSoleil({ ...date, ...zone, decalageMinutes: 0 });
      const civile = positionSoleil({ ...locale, ...zone, decalageMinutes: decalage });
      const fige = positionSoleil({ ...locale, ...zone, decalageMinutes: 60 });
      return { iso, decalage, reference, locale, position, civile, fige };
    };
    return ["2026-02-14T11", "2026-02-16T12", "2026-03-23T11", "2026-09-19T11", "2026-09-21T12", "2026-12-21T12"].map((s) => lire(`${s}:00:00.000Z`));
  }, table);
  const [, , , avant, retour, apres] = r;
  const retourGmtConnu = retour.reference === 0;
  assert.deepEqual(r.map((x) => x.decalage), [60, 0, 60, 60, 0, 0], "Ramadan, puis retour à GMT : décalage de la loi");
  for (const x of r) {
    assert.notEqual(x.reference, null, `${x.iso} : décalage du navigateur lisible`);
    if (retourGmtConnu || x.iso < "2026-09-20") assert.equal(x.decalage, x.reference, `${x.iso} : même décalage que la base du navigateur`);
    assert.equal(x.locale.heure, (new Date(x.iso).getUTCHours() + x.decalage / 60 + 24) % 24, `${x.iso} : heure locale = UTC + décalage`);
    assert.ok(Math.abs(x.position.hauteur - x.civile.hauteur) < 1e-9 && Math.abs(x.position.azimut - x.civile.azimut) < 1e-9, `${x.iso} : instant UTC = entrée civile au décalage réel`);
  }
  assert.equal(avant.decalage, 60, "19.09.2026 : Casablanca à +60 min");
  assert.ok(Math.abs(retour.position.azimut - retour.fige.azimut) > 1, "21.09 : un décalage figé à +60 donnerait un autre soleil");
  assert.deepEqual(erreurs, []);
  const sortie = {
    chromium: navigateur.version(), node: process.versions.node, tzNode: process.versions.tz ?? "non communiquée", tzdataServeur: table.tzdata,
    retourGmtConnuDuNavigateur: retourGmtConnu,
    mesures: r.map((x) => ({ instant: x.iso, decalage: x.decalage, reference: x.reference, hauteur: x.position.hauteur, azimut: x.position.azimut })),
  };
  writeFileSync(`${OUT}/mesures.json`, JSON.stringify(sortie, null, 2));
  console.log(JSON.stringify(sortie));
  console.log(`Mission Dot 09 : décalage du serveur, tzdata ${table.tzdata} (Ramadan à 0 ; +60 le 19.09 ; 21.09 : ${retour.decalage} ; 21.12 : ${apres.decalage} ; retour à GMT ${retourGmtConnu ? "connu" : "inconnu de ce navigateur"}), instant UTC conservé.`);
} finally {
  await navigateur.close();
}
