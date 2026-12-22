/**
 * LOD-4c : sous-sections des tableaux rendues sur les feuilles.
 * Témoin : une feuille dont aucun tableau n'a de sous-section garde ses sorties PDF et SVG octet pour octet,
 * et son empreinte, telles qu'avant LOD-4c (empreintes SHA-256 relevées sur main 2ebbed33, relevées à nouveau après le
 * recalage des dalles P.118 sur l'emprise de 671,908 m², DALLES-P118). Il en va de même quand
 * aucune ligne de sous-section ne tient (omission complète, y compris au-dessus du cartouche).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande, type Enveloppe } from "../commandes/index.js";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import type { ModeleAtelier } from "../modele.js";
import { empreinteDe } from "./empreinte.js";
import { CARTOUCHE, composerFeuille, composerFeuilleDefinition, empreinteFeuille, zoneUtile, type FeuilleComposee, type ParamsFeuille } from "./feuilles.js";
import { pdfFeuille } from "./rendu-pdf.js";
import { svgFeuille } from "./rendu-svg.js";
import { csvTableau, empreinteAvecSousSections, genererTableau, rapportQuantitesHtml } from "./tableaux.js";

const lot = (commands: Commande[], requestId = "req"): Enveloppe => ({ requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "test", commands });
const JEU = JSON.parse(readFileSync(new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const P118 = importerModeleNatif(JEU).modele;
const projet = { nom: "Escalier B", code: "P.118" };
const sha = (x: string | Uint8Array) => createHash("sha256").update(x).digest("hex");

/** P.118 sans aucun trou de dalle : la synthèse n'a alors pas de sous-section. */
function sansTrous(e: ModeleAtelier): ModeleAtelier {
  const copie = structuredClone(e);
  for (const o of Object.values(copie.objets)) if (o.classe === "dalle") (o.params as { trous: unknown[] }).trous = [];
  return copie;
}

function feuille(e: ModeleAtelier, tableaux: { type: string; x: number; y: number }[]): ModeleAtelier {
  let r = appliquerLot(e, lot([{ type: "feuille.creer", params: { id: "fq", titre: "Quantités", numero: "A-901", format: "A1", orientation: "paysage" } }], "c")).etat;
  for (const [i, t] of tableaux.entries()) r = appliquerLot(r, lot([{ type: "feuille.placerTableau", params: { id: "fq", ...t } }], `t${i}`)).etat;
  return r;
}

const sorties = (e: ModeleAtelier) => {
  const f = composerFeuilleDefinition(e, "fq", 7, projet)!;
  return { f, svg: sha(svgFeuille(f)), pdf: sha(pdfFeuille(f)), empreinte: f.empreinte };
};

describe("LOD-4c · témoin : sans sous-section, sorties identiques à main", () => {
  it("synthèse sans trou de dalle et tableau des pièces en partie omis", () => {
    const e = feuille(sansTrous(P118), [{ type: "synthese", x: 30, y: 560 }, { type: "pieces", x: 400, y: 200 }]);
    expect(genererTableau(e, "synthese").sousSections).toBeUndefined();
    const s = sorties(e);
    expect(s.f.tableaux[1]!.omises).toBeGreaterThan(0);
    expect(s.f.tableaux.every((t) => !("sousSections" in t))).toBe(true);
    expect({ svg: s.svg, pdf: s.pdf, empreinte: s.empreinte }).toEqual(TEMOIN_SANS_TROUS);
  });
  it("modèle avec trous, feuille sans tableau à sous-section (portes)", () => {
    const s = sorties(feuille(P118, [{ type: "portes", x: 30, y: 560 }]));
    expect({ svg: s.svg, pdf: s.pdf, empreinte: s.empreinte }).toEqual(TEMOIN_PORTES);
  });
  it("rapport HTML des quantités inchangé (même calcul des preuves)", () => {
    expect(sha(rapportQuantitesHtml(P118, projet, 3))).toBe(TEMOIN_RAPPORT);
  });
});

describe("LOD-4c · sous-section dessinée sous le tableau placé", () => {
  const e = feuille(P118, [{ type: "synthese", x: 30, y: 560 }]);
  const t = genererTableau(e, "synthese");
  const f = composerFeuilleDefinition(e, "fq", 7, projet)!;

  it("titre, en-têtes avec unités et toutes les lignes de la sous-section", () => {
    expect(t.sousSections?.map((s) => s.titre)).toEqual(["Trous de dalle"]);
    const textes = f.primitives.filter((p) => p.type === "texte").map((p) => p as { texte: string; hauteurMm: number });
    expect(textes.find((x) => x.texte === "Trous de dalle")?.hauteurMm).toBe(3);
    expect(textes.some((x) => x.texte === "Aire du trou (m²)")).toBe(true);
    expect(f.tableaux[0]!.sousSections).toEqual([{ titre: "Trous de dalle", lignes: t.sousSections![0]!.lignes.length, omises: 0 }]);
    expect(svgFeuille(f)).toContain("Trous de dalle");
  });

  it("le cadre du tableau englobe la sous-section", () => {
    const sans = composerFeuilleDefinition(feuille(sansTrous(P118), [{ type: "synthese", x: 30, y: 560 }]), "fq", 7, projet)!;
    expect(f.tableaux[0]!.cadre.y1).toBe(sans.tableaux[0]!.cadre.y1);
    expect(f.tableaux[0]!.cadre.y0).toBeLessThan(sans.tableaux[0]!.cadre.y0 - 3 - 6 - 5 * t.sousSections![0]!.lignes.length);
  });

  it("nouvelle empreinte, seulement parce que la sous-section est rendue", () => {
    // Rendu total : le tableau, la sous-section et ses 25 lignes dessinées.
    expect(f.tableaux[0]!.empreinte).toBe(empreinteDe({ tableau: t.empreinte, sousSections: [{ section: t.sousSections![0], lignesDessinees: t.sousSections![0]!.lignes.length }] }));
    expect(f.tableaux[0]!.empreinte).not.toBe(t.empreinte);
    // L'écran et le rapport lisent la sous-section entière, sans placement.
    expect(empreinteAvecSousSections(t)).not.toBe(t.empreinte);
    const params = e.definitions["fq"]!.params as unknown as ParamsFeuille;
    expect(f.empreinte).toBe(empreinteFeuille(e, params, projet));
    expect(f.empreinte).not.toBe(empreinteDe({ params, vues: [], projet, tableaux: [["synthese", t.empreinte]] }));
    const sans = sansTrous(e);
    expect(empreinteFeuille(sans, params, projet)).toBe(empreinteDe({ params, vues: [], projet, tableaux: [["synthese", genererTableau(sans, "synthese").empreinte]] }));
  });

  it("placée trop bas : lignes omises signalées, rien d'inventé", () => {
    const bas = composerFeuilleDefinition(feuille(P118, [{ type: "synthese", x: 30, y: 120 }]), "fq", 7, projet)!;
    const ss = bas.tableaux[0]!.sousSections![0]!;
    expect(ss.omises).toBeGreaterThan(0);
    expect(bas.avertissements).toContain(`« Synthèse des quantités par niveau », sous-section « Trous de dalle » : ${ss.omises} ligne(s) ne tiennent pas sur la feuille (tableau complet au catalogue).`);
  });

  it("aucune ligne ne tient : sous-section non dessinée, omission signalée", () => {
    const tout = composerFeuilleDefinition(feuille(P118, [{ type: "synthese", x: 30, y: 70 }]), "fq", 7, projet)!;
    expect(tout.tableaux[0]!.sousSections![0]!.omises).toBe(t.sousSections![0]!.lignes.length);
    expect(tout.primitives.some((p) => p.type === "texte" && (p as { texte: string }).texte === "Trous de dalle")).toBe(false);
  });

  it("aucune ligne ne tient : sorties et empreintes identiques à main, omission seulement signalée", () => {
    const e70 = feuille(P118, [{ type: "synthese", x: 30, y: 70 }]);
    const s = sorties(e70);
    expect({ svg: s.svg, pdf: s.pdf, empreinte: s.empreinte, tableau: s.f.tableaux[0]!.empreinte }).toEqual(TEMOIN_OMISE);
    expect(s.f.tableaux[0]!.empreinte).toBe(t.empreinte);
    expect(s.empreinte).toBe(empreinteFeuille(e70, e70.definitions["fq"]!.params as unknown as ParamsFeuille, projet));
    expect(s.f.avertissements).toContain(`« Synthèse des quantités par niveau », sous-section « Trous de dalle » : ${t.sousSections![0]!.lignes.length} ligne(s) ne tiennent pas sur la feuille (tableau complet au catalogue).`);
  });

  it("CSV inchangé : la sous-section n'y entre pas", () => {
    expect(csvTableau(t)).not.toContain("Trous de dalle");
    expect(csvTableau(t).split("\r\n").length - 3).toBe(t.lignes.length);
  });
});

describe("LOD-4c · la sous-section ne recouvre jamais le cartouche", () => {
  const t = genererTableau(P118, "synthese");
  const n = t.sousSections![0]!.lignes.length;
  /**
   * Primitives de la sous-section : composées après la grille du tableau et avant le cartouche. La grille du tableau
   * seul compte autant de primitives dans tous les cas ci-dessous (ses lignes tiennent toutes).
   */
  const cartoucheDe = (f: FeuilleComposee, params: ParamsFeuille) => {
    const z = zoneUtile(params);
    return f.primitives.findIndex((p) => p.type === "poly" && p.trait === "coupe" && p.points[0]!.x === z.x1 - CARTOUCHE.largeur && p.points[0]!.y === z.y0);
  };
  // Fin de la grille du tableau, relevée sur un témoin propre (même placement x 552, y 107 : sous-section omise, rien
  // entre la grille et le cartouche) : chaque test se lance seul, sans dépendre de l'ordre (P3 de la contre-revue D).
  const finGrille = (() => {
    const e = feuille(P118, [{ type: "synthese", x: 552, y: 107 }]);
    const params = e.definitions["fq"]!.params as unknown as ParamsFeuille;
    return cartoucheDe(composerFeuille(e, params, 7, projet, "fq"), params);
  })();
  const sousLeTableau = (f: FeuilleComposee, params: ParamsFeuille) => f.primitives.slice(finGrille, cartoucheDe(f, params));
  const cas = (y: number, historique: ParamsFeuille["historique"] = []) => {
    const e = feuille(P118, [{ type: "synthese", x: 552, y }]);
    const lu = e.definitions["fq"]!.params as unknown as ParamsFeuille;
    const params = historique.length ? { ...lu, historique } : lu;
    const f = composerFeuille(e, params, 7, projet, "fq");
    const z = zoneUtile(params);
    const haut = z.y0 + CARTOUCHE.hauteur + (historique.length ? (historique.length + 1) * 5 : 0);
    return { e, params, f, haut };
  };

  it("placement de la revue (x 552, y 107 mm) : sous-section omise, sorties identiques à main", () => {
    const { e, params, f, haut } = cas(107);
    expect(haut).toBe(58);
    expect(f.primitives.filter((p) => p.type === "texte" && p.texte === "Trous de dalle")).toEqual([]);
    expect(f.tableaux[0]!.cadre).toEqual({ x0: 552, y0: 61, x1: 826.156, y1: 107 });
    expect({ svg: sha(svgFeuille(f)), pdf: sha(pdfFeuille(f)), empreinte: f.empreinte }).toEqual(TEMOIN_CARTOUCHE);
    expect(f.empreinte).toBe(empreinteFeuille(e, params, projet));
    expect(f.avertissements).toContain(`« Synthèse des quantités par niveau », sous-section « Trous de dalle » : ${n} ligne(s) ne tiennent pas sur la feuille (tableau complet au catalogue).`);
  });

  it.each([[[]], [[{ indice: "A", date: "2026-12-21", objet: "Première diffusion" }, { indice: "B", date: null, objet: "Trous de dalle" }]]] as const)(
    "rendu partiel au-dessus du cartouche, pied compris (historique de %j)", (historique) => {
      const { e, params, f, haut } = cas(200, [...historique]);
      const dessin = sousLeTableau(f, params);
      expect(dessin.some((p) => p.type === "texte" && p.texte === "Trous de dalle")).toBe(true);
      const ss = f.tableaux[0]!.sousSections![0]!;
      expect(ss.omises).toBeGreaterThan(0);
      expect(ss.omises).toBeLessThan(n);
      expect(dessin.some((p) => p.type === "texte" && p.texte === `… ${ss.omises} ligne(s) de plus : voir le tableau complet.`)).toBe(true);
      const ysBas = dessin.flatMap((p) => p.type === "ligne" ? [p.a.y, p.b.y] : p.type === "poly" ? p.points.map((q) => q.y) : p.type === "texte" ? [p.position.y] : []);
      expect(Math.min(...ysBas)).toBeGreaterThanOrEqual(haut);
      expect(f.tableaux[0]!.cadre.y0).toBeGreaterThanOrEqual(haut);
      // Une ligne de plus ne tiendrait pas : l'espace disponible est bien celui au-dessus du cartouche.
      expect(f.tableaux[0]!.cadre.y0 - 5).toBeLessThan(haut + 6);
      const dessinees = n - ss.omises;
      expect(f.tableaux[0]!.empreinte).toBe(empreinteDe({ tableau: t.empreinte, sousSections: [{ section: t.sousSections![0], lignesDessinees: dessinees }] }));
      expect(f.empreinte).toBe(empreinteFeuille(e, params, projet));
      expect(f.avertissements).toContain(`« Synthèse des quantités par niveau », sous-section « Trous de dalle » : ${ss.omises} ligne(s) ne tiennent pas sur la feuille (tableau complet au catalogue).`);
    });

  it("hors de l'aplomb du cartouche : la sous-section descend jusqu'à la marge basse", () => {
    const e = feuille(P118, [{ type: "synthese", x: 30, y: 200 }]);
    const f = composerFeuilleDefinition(e, "fq", 7, projet)!;
    const z = zoneUtile(e.definitions["fq"]!.params as unknown as ParamsFeuille);
    expect(f.tableaux[0]!.cadre.y0).toBeLessThan(z.y0 + CARTOUCHE.hauteur);
    expect(f.tableaux[0]!.cadre.y0).toBeGreaterThanOrEqual(z.y0);
  });
});

const TEMOIN_OMISE = {
  svg: "59db94d9ecc80c45c1aa20e512668553c41498da3ae0e66a2d0028fc72a40e29",
  pdf: "82309521131bda7ca7c937bc40b6c2e60199b90bffe0fb54593cbb0a9c9eeef4",
  empreinte: "62ae0644319f620f",
  tableau: "74e04954831176d8",
};
const TEMOIN_CARTOUCHE = {
  svg: "95a6c1090904dcecc09b90e74252c1fc81ea0a814d2f03ca054d4c3d3abeeac0",
  pdf: "d89c6d34c326b27e5dd27dca8a4149fc765f793a71ad7cda8a9ab96896fc1c35",
  empreinte: "2a6e8d2e9800b4fe",
};
const TEMOIN_SANS_TROUS = {
  svg: "8850188a30b6f5b01ccf3d6b578d7d78fcdd88862052ce41fe1b806ac1703da5",
  pdf: "774e0969a166ac9a798bb36239e9fb67102a46a1f82f82bc13a1e2aa348e53c9",
  empreinte: "01d3c49ad3269b78",
};
const TEMOIN_PORTES = {
  svg: "9d5f8d58ef15826458e0faf4a2051a9cdf23c9194cd52edc884703481687c25f",
  pdf: "a42acc20d96a40a2f0032d396aa6155008865adb4b4b712f3f79f5e9f4d3d362",
  empreinte: "a5c2aa53c0e15b37",
};
const TEMOIN_RAPPORT = "51d03e5b80bbd6d2370549820214897859f6b250757a606a3cb4bcfbf374723a";
