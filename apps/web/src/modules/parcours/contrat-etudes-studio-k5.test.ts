import { describe, expect, it } from "vitest";
import { FORMAT_K5, lireContratK5, type ContratK5, type DecisionK5 } from "./contrat-etudes-studio-k5";

const dossier = "dossier", projetStudio = "projet";
const porte = { dossier, projetStudio };
const a = { projet: projetStudio, etude: "site", variante: "v1", revision: "r1" };
const b = { projet: projetStudio, etude: "economie", variante: "v2", revision: "r4" };
const etudes = [{ ref: a, empreinte: "b".repeat(64) }, { ref: b, empreinte: "c".repeat(64) }];
const conclusions = [{ id: "cx", source: a, texte: "Limite de l’étude consignée", empreinte: "d".repeat(64) }];
const d: DecisionK5 = { id: "approbation", ...porte, etat: "approuvee", etudes, conclusions };
const c: ContratK5 = { format: FORMAT_K5, decision: d.id, ...porte, etudes, conclusions };

describe("K5 : validation indépendante des études et conclusions Studio", () => {
  it("aller-retour exact ; ordre des études sans effet, références conservées", () => {
    const importee = { ...c, etudes: [etudes[1]!, etudes[0]!] };
    expect(lireContratK5(JSON.parse(JSON.stringify(importee)), porte, d)).toEqual({ ok: true, contrat: importee });
  });
  it("refuse autre dossier, version future, décision retirée ou inexistante", () => {
    expect(lireContratK5(c, { ...porte, dossier: "autre" }, d)).toMatchObject({ erreur: "portee-interdite" });
    expect(lireContratK5({ ...c, format: "studio-vers-parcours/2" }, porte, d)).toMatchObject({ erreur: "format-inconnu" });
    expect(lireContratK5(c, porte, { ...d, etat: "retiree" })).toMatchObject({ erreur: "decision-non-valide" });
    expect(lireContratK5(c, porte, null)).toMatchObject({ erreur: "decision-non-valide" });
  });
  it("refuse une conclusion changée, retirée de l’enveloppe, dupliquée ou rattachée à une autre révision", () => {
    expect(lireContratK5({ ...c, conclusions: [{ ...conclusions[0], texte: "Synthèse modifiée" }] }, porte, d)).toMatchObject({ erreur: "decision-divergente" });
    expect(lireContratK5({ ...c, conclusions: [] }, porte, d)).toMatchObject({ erreur: "decision-divergente" });
    expect(lireContratK5({ ...c, conclusions: [...conclusions, ...conclusions] }, porte, d)).toMatchObject({ erreur: "contenu-invalide" });
    expect(lireContratK5({ ...c, conclusions: [{ ...conclusions[0], source: { ...a, revision: "autre" } }] }, porte, d)).toMatchObject({ erreur: "contenu-invalide" });
  });
});
