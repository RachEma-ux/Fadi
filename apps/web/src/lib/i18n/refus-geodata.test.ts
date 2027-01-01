/**
 * Refus de GeoData affichés à l'écran (anglais, FB-011, FB-068) : import, lecture et adresses de l'API. Le serveur
 * garde son texte français ; la traduction se fait à l'affichage (`en.json`). Une erreur nouvelle sans anglais fait
 * échouer l'essai. Les noms de champs et de colonnes restent tels qu'ils s'écrivent dans le fichier.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

const PAQUETS = join(__dirname, "..", "..", "..", "..", "..", "packages");
const t = new Traducteur(dico);

/** Textes des erreurs levées (`new Erreur…("texte")` ou `new Erreur…("chemin", "texte")`), `${…}` remplacé par 3. */
export function textesErreurs(source: string): string[] {
  const out: string[] = [];
  for (const ligne of source.split("\n")) {
    const debut = ligne.search(/new \w*(?:Erreur|Refuse)\w*\(|\brefuse\(|\berreur\(res, |throw new Error\(/);
    if (debut < 0) continue;
    for (const m of ligne.slice(debut).matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      // `${test ? "a" : "b"}` compte pour sa première branche ; `${nom} invalide.` est contrôlé en phrases entières.
      if ((m[2] ?? "") === "${nom} invalide.") continue;
      const lit = (m[1] ?? m[2])!.replace(/\$\{[^{}"?]*(?:"[^"]*")?[^{}"?]*\? "([^"]*)" : "[^"]*"\}/g, "$1").replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, "3");
      // Reste d'un gabarit imbriqué : du code, pas un texte. La phrase entière est contrôlée plus bas.
      if (/^\)\.|^\}|\$\{|^ : \(/.test(lit)) continue;
      if (/[a-zà-ÿ]{3}/i.test(lit) && /\s/.test(lit.trim())) out.push(lit);
    }
  }
  return out;
}

describe("refus de GeoData traduits à l'affichage", () => {
  it.each([
    ["../apps/api/src/lib/geodata/prix/pipeline.ts", 20],
    ["../apps/api/src/lib/geodata/terrain/distant.ts", 15],
    ["../apps/api/src/lib/geodata/geopackage.ts", 5],
    ["../apps/api/src/lib/geodata/terrain/services.ts", 5],
    ["../apps/api/src/lib/geodata/terrain/traitement.ts", 5],
    ["../apps/api/src/lib/geodata/terrain/stockage.ts", 5],
    ["../apps/api/src/routes/geodata/prix.ts", 5],
    ["../apps/api/src/routes/geodata/jeux-contexte.ts", 5],
    ["../apps/api/src/routes/geodata/terrain.ts", 5],
    ["../apps/api/src/routes/geodata/colorgram.ts", 5],
    ["../apps/api/src/routes/geodata/cartes.ts", 5],
  ])("%s : chaque erreur levée a sa traduction", (fichier, minimum) => {
    const textes = textesErreurs(readFileSync(join(PAQUETS, fichier), "utf8"));
    expect(textes.length).toBeGreaterThanOrEqual(minimum);
    expect(textes.filter((x) => t.traduire(x) === x)).toEqual([]);
  });

  it.each([
    ["Système EPSG:2056 non pris en charge : EPSG:4326 seulement, aucune reprojection n'est devinée.", "System EPSG:2056 not supported: convert the file to EPSG:4326; no reprojection is guessed."],
    ["Source distante injoignable (délai de 8000 ms dépassé).", "Remote source unreachable (time limit of 8000 ms exceeded). Try again later."],
    ["Source distante injoignable (fetch failed).", "Remote source unreachable (fetch failed)."],
    ["Usage « telechargement » refusé pour Relief 2019.", "Use “telechargement” refused for Relief 2019."],
    ["Usage « telechargement » non qualifié pour Relief 2019.", "Use “telechargement” not qualified for Relief 2019."],
    ...["ouest", "est", "sud", "nord", "lon", "lat", "pas", "min", "max", "équidistance"].map((n) => [`${n} invalide.`, expect.stringMatching(/^Invalid .+: enter /) as unknown as string]),
  ])("phrase entière : %s", (fr, en) => {
    expect(t.traduire(fr)).toEqual(en);
  });

  it("en.json : aucune clé en double, chaque clé suivie de son texte", () => {
    const cles = [...readFileSync(join(__dirname, "en.json"), "utf8").matchAll(/"(?:[^"\\]|\\.)*"/g)].map((m) => m[0]).filter((_, i) => i % 2 === 0);
    const vues = new Set<string>();
    const doubles = cles.filter((c) => vues.size === vues.add(c).size);
    expect(doubles).toEqual([]);
    expect(cles.length).toBe(Object.keys(dico).length);
  });
});
