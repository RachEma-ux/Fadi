/**
 * LOD-4c : sous-sections des tableaux rendues sur les feuilles.
 * Témoin : une feuille dont aucun tableau n'a de sous-section garde ses sorties PDF et SVG octet pour octet,
 * et son empreinte, telles qu'avant LOD-4c (empreintes SHA-256 relevées sur main 2ebbed33).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande, type Enveloppe } from "../commandes/index.js";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import type { ModeleAtelier } from "../modele.js";
import { empreinteDe } from "./empreinte.js";
import { composerFeuilleDefinition, empreinteFeuille, type ParamsFeuille } from "./feuilles.js";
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
    expect(f.tableaux[0]!.empreinte).toBe(empreinteAvecSousSections(t));
    expect(f.tableaux[0]!.empreinte).not.toBe(t.empreinte);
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
    expect(bas.avertissements).toContain(`« Synthèse des quantités par niveau · Trous de dalle » : ${ss.omises} ligne(s) ne tiennent pas sur la feuille (tableau complet au catalogue).`);
  });

  it("aucune ligne ne tient : sous-section non dessinée, omission signalée", () => {
    const tout = composerFeuilleDefinition(feuille(P118, [{ type: "synthese", x: 30, y: 70 }]), "fq", 7, projet)!;
    expect(tout.tableaux[0]!.sousSections![0]!.omises).toBe(t.sousSections![0]!.lignes.length);
    expect(tout.primitives.some((p) => p.type === "texte" && (p as { texte: string }).texte === "Trous de dalle")).toBe(false);
  });

  it("CSV inchangé : la sous-section n'y entre pas", () => {
    expect(csvTableau(t)).not.toContain("Trous de dalle");
    expect(csvTableau(t).split("\r\n").length - 3).toBe(t.lignes.length);
  });
});

const TEMOIN_SANS_TROUS = {
  svg: "5553c3baeabc5afd7925b6c668d6efc309d33d7a994709403f4f696775fffae2",
  pdf: "25c1d29d2db5b09fdd381475abb339846b1ab537ff7968e1b8b9fa0252010a9f",
  empreinte: "b37b7f71f89d0b46",
};
const TEMOIN_PORTES = {
  svg: "9d5f8d58ef15826458e0faf4a2051a9cdf23c9194cd52edc884703481687c25f",
  pdf: "a42acc20d96a40a2f0032d396aa6155008865adb4b4b712f3f79f5e9f4d3d362",
  empreinte: "a5c2aa53c0e15b37",
};
const TEMOIN_RAPPORT = "a360e8777dc18574ce80a9af73ab17c9506dc31b9b470de32775636e025df459";
