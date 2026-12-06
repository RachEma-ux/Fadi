/**
 * Mission Dot 09 · contrôle dans Chromium du décalage légal (tzdata du navigateur) autour du retour définitif du
 * Maroc à GMT le 20 septembre 2026 (décret n° 2.26.530, tzdata IANA 2026c et suivantes).
 * Le code réel de l'application (`fuseaux.ts`, `soleil-l5.ts`) est empaqueté tel quel et exécuté dans la page :
 * - l'application suit le tzdata du navigateur : son décalage est, à chaque instant, celui que donne `Intl` pour
 *   Africa/Casablanca ; la recette n'affirme aucune date de changement (un Chromium antérieur à 2026c garde +60) ;
 * - le 19.09.2026 (avant le changement, quelle que soit la version) : +60 min ;
 * - le calcul solaire garde l'instant UTC : la position à l'instant est celle de l'entrée civile au décalage réel ; si
 *   le tzdata du navigateur connaît le retour à GMT, elle diffère de celle d'un décalage figé à +60 le 21.09 à midi.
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
    contents: `export { decalageA } from "./apps/web/src/modules/sandbox/planche/fuseaux.ts";
export { positionSoleil } from "./packages/sandbox-planche-model/src/soleil-l5.ts";`,
    resolveDir: racine, loader: "ts",
  },
  bundle: true, format: "iife", globalName: "temoinSoleil", write: false, platform: "browser",
});

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const page = await navigateur.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  await page.setContent("<!doctype html><title>Témoin solaire</title>");
  await page.addScriptTag({ content: paquet.outputFiles[0].text });
  const r = await page.evaluate(() => {
    const { decalageA, positionSoleil } = window.temoinSoleil;
    const zone = { latitude: 33.6, longitude: -7.6 };
    const lire = (iso) => {
      const instant = Date.parse(iso);
      const d = new Date(instant);
      const date = { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate(), heure: d.getUTCHours() + d.getUTCMinutes() / 60 };
      const decalage = decalageA("Africa/Casablanca", instant);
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
    return [lire("2026-09-19T11:00:00.000Z"), lire("2026-09-21T12:00:00.000Z"), lire("2026-12-21T12:00:00.000Z")];
  });
  const [avant, retour, apres] = r;
  for (const x of r) {
    assert.notEqual(x.reference, null, `${x.iso} : décalage du navigateur lisible`);
    assert.equal(x.decalage, x.reference, `${x.iso} : l'application suit le tzdata du navigateur`);
    assert.equal(x.locale.heure, (new Date(x.iso).getUTCHours() + x.decalage / 60 + 24) % 24, `${x.iso} : heure locale = UTC + décalage`);
    assert.ok(Math.abs(x.position.hauteur - x.civile.hauteur) < 1e-9 && Math.abs(x.position.azimut - x.civile.azimut) < 1e-9, `${x.iso} : instant UTC = entrée civile au décalage réel`);
  }
  assert.equal(avant.decalage, 60, "19.09.2026 : Casablanca à +60 min");
  const retourGmtConnu = retour.reference === 0;
  if (retourGmtConnu) assert.ok(Math.abs(retour.position.azimut - retour.fige.azimut) > 1, "21.09 : un décalage figé à +60 donnerait un autre soleil");
  assert.deepEqual(erreurs, []);
  const sortie = {
    chromium: navigateur.version(), node: process.versions.node, tzNode: process.versions.tz ?? "non communiquée",
    retourGmtConnuDuNavigateur: retourGmtConnu,
    mesures: r.map((x) => ({ instant: x.iso, decalage: x.decalage, reference: x.reference, hauteur: x.position.hauteur, azimut: x.position.azimut })),
  };
  writeFileSync(`${OUT}/mesures.json`, JSON.stringify(sortie, null, 2));
  console.log(JSON.stringify(sortie));
  console.log(`Mission Dot 09 : l'application suit le tzdata de Chromium (+60 le 19.09 ; 21.09 : ${retour.decalage} ; 21.12 : ${apres.decalage} ; retour à GMT ${retourGmtConnu ? "connu" : "inconnu de ce navigateur"}), instant UTC conservé.`);
} finally {
  await navigateur.close();
}
