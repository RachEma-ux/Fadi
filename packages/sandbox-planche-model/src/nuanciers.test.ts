import { describe, expect, it } from "vitest";
import { exporterPalette, importerPalette, lirePalette, textePalette } from "./bibliotheque-matieres.js";
import { modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import {
  associerReference,
  chercherTeintes,
  creerMatiereDepuisTeinte,
  csvTeintesDuModele,
  deltaE2000,
  labDe,
  lireFichierNuancier,
  lireReferenceNuancier,
  lireTeinteNuancier,
  nuanciersDe,
  teintesDuNuancier,
  palierDeltaE,
  remplacerParTeintes,
  retirerReference,
  teintesAJour,
  teintesDuModele,
  teintesProches,
  type TeinteNuancier,
} from "./nuanciers.js";

// Nuancier d'essai : valeurs inventées pour le test (aucun nuancier réel).
const ENTETE = "nuancier;code;nom;couleur;source;version";
const FICHIER = [ENTETE, "Essai;NE 101;Blanc craie;#EFEADF;fichier d'essai;", "Essai;NE 140;Terre cuite;#b4623f;fichier d'essai;1", "Essai;NE 151;Rouge brique;#9e4634;fichier d'essai;", "Essai;NE 501;Brun bois;#7a5638;fichier d'essai;"].join("\n");
const teintes = (): readonly TeinteNuancier[] => {
  const l = lireFichierNuancier(FICHIER);
  if (!l.ok) throw new Error(l.detail);
  return l.teintes;
};
const avec = (mat: Record<string, { nom: string; couleur: string }>): Modele =>
  modifierAnnotations(modeleVide(), (a) => {
    for (const [id, x] of Object.entries(mat)) a.materiaux[id] = { id, ...x };
  }).modele;

describe("F12 lot 3 — fichier de nuancier", () => {
  it("lit les colonnes, normalise la couleur, version 1 par défaut, refuse avec motif", () => {
    const l = lireFichierNuancier([ENTETE, "Essai;NE 1;Blanc;#FFFFFF;src;", "Essai;NE 2;Gris;gris;src;", "Essai;;Sans code;#000000;src;", "Essai;NE 3;Sans source;#000000;;", "Essai;NE 1;Blanc;#fefefe;src;", "Essai;NE 1;Blanc v2;#fdfdfd;src;2"].join("\n"));
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    expect(l.teintes).toEqual([
      { nuancier: "Essai", code: "NE 1", version: 1, nom: "Blanc", couleur: "#ffffff", source: "src" },
      { nuancier: "Essai", code: "NE 1", version: 2, nom: "Blanc v2", couleur: "#fdfdfd", source: "src" },
    ]);
    expect(l.refus).toEqual([{ ligne: 3, motif: "couleur" }, { ligne: 4, motif: "code" }, { ligne: 5, motif: "source" }, { ligne: 6, motif: "doublon" }]);
    expect(teintesAJour(l.teintes).map((t) => t.version)).toEqual([2]);
  });

  it("refuse un fichier vide ou un en-tête incomplet ; colonnes en ordre libre, virgule", () => {
    expect(lireFichierNuancier("")).toMatchObject({ ok: false, erreur: "vide" });
    expect(lireFichierNuancier("nuancier;code;nom")).toMatchObject({ ok: false, erreur: "en-tete" });
    const l = lireFichierNuancier("Couleur,Code,Nom,Source,Nuancier\n#112233,A 1,Bleu,src,Autre");
    expect(l.ok && l.teintes[0]).toEqual({ nuancier: "Autre", code: "A 1", version: 1, nom: "Bleu", couleur: "#112233", source: "src" });
  });

  it("relit une teinte et une référence rendues par l'API ; liste et cherche les nuanciers", () => {
    expect(lireTeinteNuancier({ nuancier: "Essai", code: "NE 1", version: 1, nom: "Blanc", couleur: "#FFFFFF", source: "s" })).toMatchObject({ couleur: "#ffffff" });
    expect(lireTeinteNuancier({ nuancier: "Essai", code: "NE 1", version: 0, nom: "Blanc", couleur: "#ffffff", source: "s" })).toBeNull();
    expect(lireTeinteNuancier({ nuancier: "Essai", code: "NE 1", version: 1, nom: "Blanc", couleur: "#ffffff", source: "s", autre: 1 })).toBeNull();
    expect(lireReferenceNuancier({ nuancier: "Essai", code: "NE 1", nom: "Blanc", source: "s" })).toEqual({ nuancier: "Essai", code: "NE 1", nom: "Blanc", source: "s" });
    expect(lireReferenceNuancier({ nuancier: "Essai", code: "", nom: "Blanc", source: "s" })).toBeNull();
    expect(nuanciersDe(teintes())).toEqual([{ nom: "Essai", n: 4 }]);
    expect(chercherTeintes(teintes(), "essai", "terre").map((t) => t.code)).toEqual(["NE 140"]);
    expect(chercherTeintes(teintes(), "Essai", "ne 1").map((t) => t.code)).toEqual(["NE 101", "NE 140", "NE 151"]);
  });

  it("identifie un nuancier sans casse, comme à l'import : liste, teintes du nuancier, teintes du modèle", () => {
    const melange = teintes().map((t, i) => (i % 2 ? { ...t, nuancier: "essai" } : t));
    expect(nuanciersDe(melange)).toEqual([{ nom: "Essai", n: 4 }]);
    expect(teintesDuNuancier(melange, "ESSAI")).toHaveLength(4);
    const m = creerMatiereDepuisTeinte(modeleVide(), melange[1]!);
    if (m.deja) throw new Error("création attendue");
    const [l] = teintesDuModele(m.modele, teintesDuNuancier(melange, "Essai"));
    expect(l).toMatchObject({ exacte: true, deltaE: 0 });
  });
});

describe("F12 lot 3 — écart de teinte ΔE 2000", () => {
  it("rend les valeurs de contrôle publiées (Sharma, Wu, Dalal 2005)", () => {
    const paires: [number[], number[], number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 0, 0], [50, -1, 2], 2.3669],
      [[50, 2.5, 0], [73, 25, -18], 27.1492],
      [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
      [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
      [[50, 2.5, 0], [50, 0, -2.5], 4.3065],
    ];
    for (const [p, q, d] of paires) {
      expect(deltaE2000(p as [number, number, number], q as [number, number, number])).toBeCloseTo(d, 4);
      expect(deltaE2000(q as [number, number, number], p as [number, number, number])).toBeCloseTo(d, 4);
    }
  });

  it("convertit sRGB en L*a*b* et range les paliers d'affichage", () => {
    const [L, a, b] = labDe("#ffffff");
    expect([L, a, b].map((x) => Math.round(x * 100) / 100 + 0)).toEqual([100, 0, 0]);
    expect(labDe("#ff0000").map((x) => Math.round(x * 10) / 10)).toEqual([53.2, 80.1, 67.2]);
    expect([palierDeltaE(1.99), palierDeltaE(2), palierDeltaE(5), palierDeltaE(5.01)]).toEqual(["tres-proche", "proche", "proche", "visible"]);
    expect(teintesProches(teintes(), "#b5654a", 2).map((x) => x.teinte.code)).toEqual(["NE 140", "NE 151"]);
  });
});

describe("F12 lot 3 — matières et teintes du modèle", () => {
  it("crée une matière depuis une teinte, avec sa référence, une seule fois ; un nom pris reçoit « (2) »", () => {
    const t = teintes()[1]!;
    const r = creerMatiereDepuisTeinte(avec({ a: { nom: "Terre cuite (NE 140)", couleur: "#000000" } }), t);
    if (r.deja) throw new Error();
    expect(r.modele.annotations!.materiaux[r.id]).toEqual({ id: r.id, nom: "Terre cuite (NE 140) (2)", couleur: "#b4623f", nuancier: { nuancier: "Essai", code: "NE 140", nom: "Terre cuite", source: "fichier d'essai" } });
    expect(creerMatiereDepuisTeinte(r.modele, t)).toEqual({ deja: true, id: r.id });
  });

  it("associer garde la couleur ; associer et prendre la teinte la change ; retirer garde la couleur", () => {
    const m = avec({ a: { nom: "Brique rouge", couleur: "#b5654a" } });
    const t = teintes()[1]!;
    const garde = associerReference(m, "a", t, false)!;
    expect(garde.annotations!.materiaux["a"]).toMatchObject({ couleur: "#b5654a", nuancier: { code: "NE 140" } });
    expect(associerReference(m, "a", t, true)!.annotations!.materiaux["a"]!.couleur).toBe("#b4623f");
    expect(associerReference(m, "x", t, true)).toBeNull();
    expect(retirerReference(garde, "a")!.annotations!.materiaux["a"]).toEqual({ id: "a", nom: "Brique rouge", couleur: "#b5654a" });
    expect(retirerReference(m, "a")).toBeNull();
  });

  it("tableau des teintes du modèle, remplacement en un pas, CSV sans faces ni objets", () => {
    const m = avec({ a: { nom: "Brique rouge", couleur: "#b5654a" }, b: { nom: "Enduit; blanc", couleur: "#ece5d3" } });
    const lignes = teintesDuModele(m, teintes());
    expect(lignes.map((l) => [l.nom, l.teinte.code, l.palier, l.exacte])).toEqual([
      ["Brique rouge", "NE 140", "proche", false],
      ["Enduit; blanc", "NE 101", "proche", false],
    ]);
    expect(teintesDuModele(m, [])).toEqual([]);
    const r = remplacerParTeintes(m, lignes)!;
    expect(r.annotations!.materiaux["a"]).toMatchObject({ couleur: "#b4623f", nuancier: { code: "NE 140" } });
    expect(teintesDuModele(r, teintes()).every((l) => l.exacte && l.deltaE === 0)).toBe(true);
    expect(remplacerParTeintes(r, teintesDuModele(r, teintes()))).toBeNull();
    const csv = csvTeintesDuModele(lignes).split("\n");
    expect(csv[0]).toBe("matiere;couleur;nuancier;code;nom;delta_e_2000;faces;objets;source");
    expect(csv[2]).toMatch(/^"Enduit; blanc";#ece5d3;Essai;NE 101;Blanc craie;\d+,\d;0;0;fichier d'essai$/);
  });

  it("la palette transporte la référence de nuancier", () => {
    const m = associerReference(avec({ a: { nom: "Brique rouge", couleur: "#b5654a" } }), "a", teintes()[1]!, false)!;
    const p = exporterPalette(m);
    expect(p.matieres[0]!.nuancier).toEqual({ nuancier: "Essai", code: "NE 140", nom: "Terre cuite", source: "fichier d'essai" });
    const lu = lirePalette(textePalette(p));
    expect(lu).toEqual({ ok: true, palette: p });
    const r = importerPalette(modeleVide(), p)!;
    expect(Object.values(r.modele.annotations!.materiaux)[0]!.nuancier?.code).toBe("NE 140");
    expect(lirePalette(JSON.stringify({ format: "fadi-palette", version: 1, matieres: [{ nom: "x", couleur: "#000000", nuancier: { code: "1" } }] }))).toMatchObject({ ok: false, erreur: "matiere" });
  });
});
