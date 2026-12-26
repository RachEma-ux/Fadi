import { describe, expect, it } from "vitest";
import { LIMITES_IMPORT, champsImportPersonnel, validerGeoJSON } from "./geojson.js";

const profils = [LIMITES_IMPORT, { ...LIMITES_IMPORT, proprietes: 200, longueurTexte: 2000 }];
const nature = { studio05_nature: "clause" };
const autres = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => ["autre" + i, i]));
function lire(proprietes: Record<string, unknown>[], limites = LIMITES_IMPORT) {
  const anneau = () => [[0, 0], [1, 0], [1, 1], [0, 0]];
  const features = proprietes.map(properties => ({
    type: "Feature", properties, geometry: { type: "Polygon", coordinates: [anneau()] },
  }));
  const r = validerGeoJSON({ type: "FeatureCollection", features }, limites);
  if (!r.ok) throw new Error(JSON.stringify(r.rapport.diagnostics));
  return r;
}

describe.each(profils)("Profil documentaire, $proprietes attributs et $longueurTexte unités UTF-16", limites => {
  const plein = { ...nature, ...autres(limites.proprietes - 1) };
  const texte = "x".repeat(limites.longueurTexte);

  it("distingue une borne conservée, perdue, absente ou nulle", () => {
    const fin = "2024-10-01";
    const r = lire([
      { ...nature, ...autres(limites.proprietes - 2), fin_validite: fin },
      { ...plein, fin_validite: fin },
      plein, { ...nature, fin_validite: null }, { ...plein, fin_validite: null },
    ], limites);
    expect(r.objets.map(o => o.integriteDocumentaire)).toEqual(["intact", "champ_documentaire_perdu", "intact", "intact", "intact"]);
    expect(r.objets.map(o => o.proprietes["fin_validite"])).toEqual([fin, undefined, undefined, null, undefined]);
    expect(JSON.stringify(r.rapport.diagnostics)).not.toContain(fin);
  });

  it.each([
    { attributs: autres(limites.proprietes), etat: "intact" },
    { attributs: { ...autres(limites.proprietes - 1), document: "D" }, etat: "champ_documentaire_perdu" },
    { attributs: { ...autres(limites.proprietes - 1), non_compensable: null }, etat: "champ_documentaire_perdu" },
    { attributs: { ...autres(limites.proprietes - 1), fin_validite: null }, etat: "intact" },
  ])("conserve la nature tardive et qualifie la perte réelle dans le quota et le rapport ($etat)", ({ attributs, etat }) => {
    const r = lire([{ ...attributs, studio05_nature: "risque" }], limites);
    const o = r.objets[0]!;
    expect(o.integriteDocumentaire).toBe(etat);
    expect(o.proprietes["studio05_nature"]).toBe("risque");
    expect(Object.keys(o.proprietes)).toHaveLength(limites.proprietes);
    expect(r.rapport.proprietes).toEqual(Object.keys(o.proprietes).sort());
    expect(r.rapport.diagnostics).toMatchObject([{ objet: 0, code: "proprietes-ignorees", niveau: "avertissement" }]);
  });

  it("signale la coupure au-delà du seuil sans exposer la valeur ni le nom du champ", () => {
    const r = lire([
      { studio05_nature: "eau", scenario_source: texte },
      { studio05_nature: "eau", scenario_source: texte + "!" },
      { ...nature, constat: texte + " exception confidentielle" },
    ], limites);
    expect(r.objets.map(o => o.integriteDocumentaire)).toEqual(["intact", "texte_documentaire_tronque", "texte_documentaire_tronque"]);
    expect(r.objets[0]!.proprietes).toEqual(r.objets[1]!.proprietes);
    expect(r.rapport.diagnostics).toMatchObject([
      { objet: 1, code: "textes-tronques", niveau: "avertissement" },
      { objet: 2, code: "textes-tronques", niveau: "avertissement" },
    ]);
    expect(JSON.stringify(r.rapport.diagnostics)).not.toMatch(/scenario_source|constat|exception confidentielle|xxx/);
  });

  it("ne laisse aucune demi-paire UTF-16 à la limite", () => {
    const fin = "\u{1F30D}";
    const entier = texte.slice(2) + fin;
    const r = lire([{ ...nature, document: entier }, { ...nature, document: texte.slice(1) + fin }], limites);
    expect(r.objets.map(o => o.proprietes["document"])).toEqual([entier, texte.slice(1)]);
    expect(r.objets.map(o => o.integriteDocumentaire)).toEqual(["intact", "texte_documentaire_tronque"]);
  });

  it("isole les pertes documentaires par objet, y compris un faux explicite et un cumul de pertes", () => {
    const r = lire([
      { ...plein, non_compensable: false },
      { ...nature, annexe: { a: 1 }, note: texte + "!", ...autres(limites.proprietes) },
      { ...nature, constat: texte + "!", scenario_source: ["incompatible"] },
      { studio05_nature: "autre", constat: texte + "!", integriteDocumentaire: "intact" },
    ], limites);
    expect(r.objets.map(o => o.integriteDocumentaire)).toEqual(["champ_documentaire_perdu", "intact", "champ_documentaire_perdu", undefined]);
    expect(r.objets[3]).not.toHaveProperty("integriteDocumentaire");
  });
});

it.each(["document", "repere_document", "constat", "juridiction", "debut_validite", "fin_validite", "scenario_source", "non_compensable"])(
  "détecte la perte de la valeur non primitive de %s, même avant la nature",
  champ => {
    const r = lire([{ [champ]: { donnees: "confidentielles" }, ...nature }]);
    expect(r.objets[0]!.integriteDocumentaire).toBe("champ_documentaire_perdu");
    expect(r.objets[0]!.proprietes).toEqual(nature);
    expect(JSON.stringify(r.rapport.diagnostics)).not.toContain("confidentielles");
  },
);

it.each([
  { attributs: autres(199), etat: "intact" },
  { attributs: { ...autres(198), fin_validite: "2024-10-01" }, etat: "champ_documentaire_perdu" },
])("préserve le code de référence en 200e position quand la nature est en 201e ($etat)", ({ attributs, etat }) => {
  const properties = { ...attributs, cle: "001", studio05_nature: "clause" };
  const r = validerGeoJSON({ type: "Feature", properties, geometry: { type: "Point", coordinates: [0, 0] } }, profils[1], "cle");
  expect(r.ok && r.objets[0]).toMatchObject({
    proprietes: { cle: "001", studio05_nature: "clause" }, integriteDocumentaire: etat,
  });
});

it("garde le profil de la couche personnelle quand l'union triée dépasse cinquante noms", () => {
  const r = lire([autres(50), { ...nature, repere_document: "R", non_compensable: false }]);
  const publies = champsImportPersonnel(r.rapport.proprietes, r.objets);
  expect(publies).toHaveLength(50);
  expect(publies).toEqual(expect.arrayContaining(["studio05_nature", "repere_document", "non_compensable"]));
  expect(champsImportPersonnel(r.rapport.proprietes, [])).toEqual(r.rapport.proprietes.slice(0, 50));
});
