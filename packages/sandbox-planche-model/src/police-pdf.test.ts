/**
 * Police incorporée et calques des PDF de feuilles (C2, volet D, D2a : D7-F11-077, D7-F11-175, D7-F11-010) : lecture
 * TrueType, sous-ensemble, PDF à police Identity-H avec ToUnicode, calques optionnels par balise, SVG par calques.
 * La police servie par l'interface (Liberation Sans, SIL OFL) est lue depuis `apps/web/public/polices/`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ajouterFenetre, composerFeuille, creerFeuille, pdfFeuilles, rapportPolicePdf, relirePdf, svgFeuille } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { caracteresManquants, lirePoliceTrueType, sousEnsembleTrueType } from "./police-pdf.js";
import { v3 } from "./vecteur.js";

const POLICES = new URL("../../../apps/web/public/polices/", import.meta.url);
const lire = (f: string) => lirePoliceTrueType(new Uint8Array(readFileSync(new URL(f, POLICES))))!;
const normale = lire("LiberationSans-Regular.ttf");
const grasse = lire("LiberationSans-Bold.ttf");
const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };
const latin1 = (o: Uint8Array) => new TextDecoder("latin1").decode(o);

function feuille(): { m: Modele; id: Id } {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f0 = Object.keys(sol.racine.faces)[0] as Id;
  let m = pousserTirer(sol, f0, sol.racine.faces[f0]!.normale.z > 0 ? 2 : -2).modele;
  // Balise « Murs » sur toutes les arêtes, cote cotée « ⌀ » forcée pour éprouver la substitution.
  m = modifierAnnotations(m, (a) => {
    a.balises["b1"] = { id: "b1", nom: "Murs", couleur: "#000000", visible: true };
    a.cotes["d1"] = { id: "d1", genre: "lineaire", a: v3(0, -0.5, 0.5), b: v3(4, -0.5, 0.5), position: v3(0, -0.8, 0.5), texteForce: "⌀ 4,00 ≈ ±" } as never;
  }).modele;
  m = { ...m, racine: { ...m.racine, aretes: Object.fromEntries(Object.entries(m.racine.aretes).map(([k, a]) => [k, { ...a, balise: "b1" }])) } } as Modele;
  const f = creerFeuille(m, { numero: "A101", nom: "Façade Éléphant" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: "aucune", x: 40, y: 30 });
  if (!w.ok) throw new Error("fenêtre");
  return { m: w.modele, id: f.id };
}

describe("Police TrueType", () => {
  it("Liberation Sans lue : chasse et glyphes ; ⌀ absent, Ø présent", () => {
    expect(normale.nom).toBe("LiberationSans");
    expect(grasse.nom).toBe("LiberationSans-Bold");
    expect(normale.unitesParEm).toBe(2048);
    expect(normale.chasse(normale.glyphe(0x41))).toBe(1366);
    expect(caracteresManquants(normale, ["é ± ≈ ² ³ ⁴ Œ ⌀ Ø"])).toEqual(["⌀"]);
    expect(lirePoliceTrueType(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("sous-ensemble : glyphes employés et composants gardés, autres vidés, même numérotation, relu", () => {
    const e = normale.glyphe(0xc9);
    const s = sousEnsembleTrueType(normale, [e]);
    expect(s.length).toBeLessThan(normale.octets.length / 5);
    const relu = lirePoliceTrueType(new Uint8Array([...s]));
    // Le sous-ensemble n'a pas de cmap : il ne se relit pas comme police complète, mais ses tables sont là.
    expect(relu).toBeNull();
    const tags = Array.from({ length: (s[4]! << 8) | s[5]! }, (_v, i) => String.fromCharCode(...s.subarray(12 + 16 * i, 16 + 16 * i)));
    expect(tags).toEqual(["cvt ", "fpgm", "glyf", "head", "hhea", "hmtx", "loca", "maxp", "prep"]);
  });
});

describe("PDF : police incorporée et calques", () => {
  it("textes en Identity-H avec ToUnicode ; ⌀ remplacé par Ø et signalé ; calques par balise", () => {
    const { m, id } = feuille();
    const c = composerFeuille(m, m.annotations!.feuilles![id]!, L);
    expect(c.calques!.map((k) => k.nom)).toEqual(["Murs", "Cotes", "Cadre, cartouche et titres"]);
    expect(c.primitives.filter((p) => p.genre === "trait" && p.classe === "vu").every((p) => p.calque === "balise:b1")).toBe(true);
    const octets = pdfFeuilles([c], "Essai", { polices: { normale, grasse } });
    const t = latin1(octets);
    expect(t).toContain("/Subtype /Type0 /BaseFont /FADIAA+LiberationSans /Encoding /Identity-H");
    expect(t).toContain("/BaseFont /FADIAB+LiberationSans-Bold");
    expect(t).toContain("/FontFile2");
    expect(t).toContain("/CIDToGIDMap /Identity");
    // ToUnicode : le glyphe de « É » renvoie U+00C9 ; « ⌀ » dessiné avec le glyphe de Ø mais relu U+2300.
    expect(t).toContain(`<${normale.glyphe(0xc9).toString(16).toUpperCase().padStart(4, "0")}> <00C9>`);
    expect(t).toContain(`<${normale.glyphe(0xd8).toString(16).toUpperCase().padStart(4, "0")}> <2300>`);
    expect(rapportPolicePdf([c], { normale, grasse })).toEqual({ remplaces: ["⌀"], absents: [] });
    expect(rapportPolicePdf([c])).toEqual({ remplaces: [], absents: ["⌀", "≈"] });
    // Calques optionnels : trois OCG nommés, déclarés au catalogue et à la page, contenu marqué.
    expect(t).toContain("/OCProperties << /OCGs [");
    expect((t.match(/\/Type \/OCG \/Name/g) ?? []).length).toBe(3);
    expect(t).toContain("/Properties << /oc1 ");
    expect(t).toContain("/OC /oc2 BDC");
    expect(relirePdf(octets)?.pages).toEqual([{ largeur: 420, hauteur: 297 }]);
    // Sans polices : Helvetica, comme avant.
    expect(latin1(pdfFeuilles([c], "Essai"))).toContain("/BaseFont /Helvetica /Encoding /WinAnsiEncoding");
  });

  it("SVG en millimètres : un groupe par suite de calque, nommé", () => {
    const { m, id } = feuille();
    const c = composerFeuille(m, m.annotations!.feuilles![id]!, L);
    const svg = svgFeuille(c, { calques: true });
    expect(svg).toContain('width="420mm" height="297mm"');
    expect(svg).toContain('<g id="calque-2" data-calque="balise:b1" inkscape:groupmode="layer" inkscape:label="Murs">');
    expect(svg).toContain('xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"');
    expect(svgFeuille(c)).not.toContain("data-calque");
  });
});
