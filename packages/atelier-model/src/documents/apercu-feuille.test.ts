/**
 * Contre-revue D de LOD-4c : dans l'aperçu inséré à l'écran, les cellules nommées par l'auteur (niveau, dalle, rang et
 * empreinte du contour) portent translate="no" et ne sont donc ni traduites ni reformatées. Le fichier SVG produit,
 * lui, reste octet pour octet celui d'avant.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande, type Enveloppe } from "../commandes/index.js";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import { composerFeuilleDefinition } from "./feuilles.js";
import { svgFeuille } from "./rendu-svg.js";
import { genererTableau } from "./tableaux.js";

const lot = (commands: Commande[], requestId: string): Enveloppe => ({ requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "test", commands });
const JEU = JSON.parse(readFileSync(new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const P118 = importerModeleNatif(JEU).modele;
const projet = { nom: "Escalier B", code: "P.118" };
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

describe("LOD-4c · aperçu de feuille : données de l'auteur jamais traduites", () => {
  let e = appliquerLot(P118, lot([{ type: "feuille.creer", params: { id: "fq", titre: "Quantités", numero: "A-901", format: "A1", orientation: "paysage" } }], "c")).etat;
  e = appliquerLot(e, lot([{ type: "feuille.placerTableau", params: { id: "fq", type: "synthese", x: 30, y: 560 } }], "t")).etat;
  const f = composerFeuilleDefinition(e, "fq", 7, projet)!;
  const fichier = svgFeuille(f);
  const apercu = svgFeuille(f, { apercu: true });
  const marques = [...apercu.matchAll(/<text [^>]*translate="no"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);

  it("le fichier produit ne porte aucune marque et l'aperçu n'en diffère que par elles", () => {
    expect(f.tableaux[0]!.sousSections?.[0]?.lignes).toBeGreaterThan(0);
    expect(fichier).not.toContain("translate=");
    expect(apercu.replaceAll(' translate="no"', "")).toBe(fichier);
  });

  it("seules les cellules de niveau, de dalle et de contour sont marquées, jamais les en-têtes ni les textes d'interface", () => {
    const section = genererTableau(e, "synthese").sousSections!.find((s) => s.titre === "Trous de dalle")!;
    // Mêmes colonnes que la lecture de Tableaux à l'écran (niveau, dalle, contour).
    const colonnes = [0, 1, 2];
    const valeurs = new Set(section.lignes.flatMap((l) => colonnes.map((i) => l[i])).filter((v): v is string => typeof v === "string" && v !== "").map(xml));
    expect(marques.length).toBeGreaterThan(0);
    // Une cellule tronquée se termine par « … » : son début reste une valeur de l'auteur.
    for (const m of marques) expect([...valeurs].some((v) => v === m || (m.endsWith("…") && v.startsWith(m.slice(0, -1)))), m).toBe(true);
    for (const entete of ["Niveau", "Dalle", "Contour à cette révision", "Trous de dalle", "Fonction"]) expect(marques).not.toContain(entete);
    expect(marques.some((m) => m.includes(" · "))).toBe(true);
  });
});
