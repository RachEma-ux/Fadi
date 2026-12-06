/**
 * Mission Dot 09 · contrôle dans Chromium du décalage légal réel (tzdata du navigateur) autour du retour définitif du
 * Maroc à GMT le 20 septembre 2026 (communiqué du gouvernement marocain, tzdata IANA 2026c).
 * Le code réel de l'application (`fuseaux.ts`, `soleil-l5.ts`) est empaqueté tel quel et exécuté dans la page :
 * - avant le 20.09 (19.09, 11:00 UTC) : +60 min ; le 21.09 à 12:00 UTC et le 21.12 à 12:00 UTC : 0 min ;
 * - le calcul solaire garde l'instant UTC : la position à l'instant est celle de l'entrée civile au décalage réel, et
 *   elle diffère de celle qu'un décalage figé à +60 donnerait le 21.09 à midi.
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
      const l = new Date(instant + decalage * 60000);
      const locale = { annee: l.getUTCFullYear(), mois: l.getUTCMonth() + 1, jour: l.getUTCDate(), heure: l.getUTCHours() + l.getUTCMinutes() / 60 };
      const position = positionSoleil({ ...date, ...zone, decalageMinutes: 0 });
      const civile = positionSoleil({ ...locale, ...zone, decalageMinutes: decalage });
      const fige = positionSoleil({ ...locale, ...zone, decalageMinutes: 60 });
      return { iso, decalage, locale, position, civile, fige };
    };
    return [lire("2026-09-19T11:00:00.000Z"), lire("2026-09-21T12:00:00.000Z"), lire("2026-12-21T12:00:00.000Z")];
  });
  const [avant, retour, apres] = r;
  assert.equal(avant.decalage, 60, "19.09.2026 : Casablanca à +60 min");
  assert.equal(retour.decalage, 0, "21.09.2026 à midi : Casablanca revenu à GMT (0 min)");
  assert.equal(apres.decalage, 0, "21.12.2026 : Casablanca à GMT (0 min)");
  for (const x of r) {
    assert.equal(x.locale.heure, 12, `${x.iso} : midi local`);
    assert.ok(Math.abs(x.position.hauteur - x.civile.hauteur) < 1e-9 && Math.abs(x.position.azimut - x.civile.azimut) < 1e-9, `${x.iso} : instant UTC = entrée civile au décalage réel`);
  }
  assert.ok(Math.abs(retour.position.azimut - retour.fige.azimut) > 1, "21.09 : un décalage figé à +60 donnerait un autre soleil");
  assert.deepEqual(erreurs, []);
  const sortie = {
    chromium: navigateur.version(), node: process.versions.node, tzNode: process.versions.tz ?? "non communiquée",
    mesures: r.map((x) => ({ instant: x.iso, decalage: x.decalage, hauteur: x.position.hauteur, azimut: x.position.azimut })),
  };
  writeFileSync(`${OUT}/mesures.json`, JSON.stringify(sortie, null, 2));
  console.log(JSON.stringify(sortie));
  console.log("Mission Dot 09 : décalage réel de Chromium (+60 le 19.09, 0 le 21.09 et le 21.12), instant UTC conservé.");
} finally {
  await navigateur.close();
}
