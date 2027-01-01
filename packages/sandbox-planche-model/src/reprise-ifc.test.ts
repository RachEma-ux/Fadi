import { describe, expect, it } from "vitest";
import type { LectureIfcStructure } from "./ifc-structure.js";
import { repriseIfc } from "./reprise-ifc.js";

const lecture = (l: Partial<LectureIfcStructure>) => ({ objets: [], ...l }) as unknown as LectureIfcStructure;
const vide = { nonRepris: [], enPartie: [] };

describe("Toitures et escaliers non repris d'un IFC", () => {
  it("rien n'est perdu : rien n'est dit, même pour un pan sans toiture ou un type non déclaré", () => {
    expect(repriseIfc(lecture({}))).toEqual({ toitures: vide, escaliers: vide });
    expect(repriseIfc(lecture({ pertesToitures: [
      { pan: "p", toit: null, motif: "agregation-absente" }, { pan: "q", toit: "t", motif: "type-roof-absent" }, { pan: null, toit: "t", motif: "type-toit-non-represente" },
    ] })).toitures).toEqual(vide);
  });
  it("une toiture ne fait qu'une ligne ; sa définition répétée est la cause dite, sans ligne par pan", () => {
    expect(repriseIfc(lecture({ pertesToitures: [
      { pan: null, toit: "t", motif: "agregation-non-attestee" }, { pan: null, toit: "t", motif: "definition-step-dupliquee" },
      { pan: "p", toit: null, motif: "definition-step-dupliquee" }, { pan: null, toit: "u", motif: "agregation-incomplete" },
    ], nomsToitures: new Map([["t", "Toiture sud"]]) })).toitures).toEqual({ nonRepris: [{ nom: "Toiture sud", motifs: ["repetee"] }, { nom: null, motifs: ["incomplet"] }], enPartie: [] });
  });
  it("après l'import, les pertes du résultat remplacent celles de la lecture ; un type déclaré mais inconnu est une reprise en partie", () => {
    const lien = { toit: "t", nom: "Toiture nord", type: "AUTRE", relation: "r", etage: "e", membres: "m" };
    const l = lecture({ pansToiture: [{ pan: "p", roof: true, lien, empreinte: "x" }], pertesToitures: [{ pan: null, toit: "t", motif: "type-toit-non-represente" }] });
    expect(repriseIfc(l).toitures).toEqual({ nonRepris: [], enPartie: [{ nom: "Toiture nord", motifs: ["type"] }] });
    expect(repriseIfc(l, { pertesToitures: [{ pan: null, toit: "t", motif: "type-toit-non-represente" }, { pan: "p", toit: "t", motif: "niveau-non-importe" }] }).toitures)
      .toEqual({ nonRepris: [{ nom: "Toiture nord", motifs: ["etage"] }], enPartie: [] });
  });
  it("un escalier garde son nom et réunit ses motifs, une pièce après l'autre", () => {
    const p = { escalier: "e", nomEscalier: "Escalier A", nomPiece: "Volée" };
    expect(repriseIfc(lecture({ pertesEscaliers: [{ ...p, piece: "v1", motif: "agregation-incomplete" }, { ...p, piece: "v2", motif: "piece-non-importee" }] })).escaliers)
      .toEqual({ nonRepris: [{ nom: "Escalier A", motifs: ["incomplet"] }], enPartie: [] });
  });
});
