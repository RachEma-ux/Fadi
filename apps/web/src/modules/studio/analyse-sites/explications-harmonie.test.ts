import { describe, expect, it } from "vitest";
import { ComparaisonEvalueeSchema, type ComparaisonEvaluee } from "@parcours/domain-model";
import dico from "../../../lib/i18n/en.json";
import { expliquerComparaison } from "./explications-harmonie";
import { MComparaison } from "./messages";

const ref = (id: string) => ({ id, revision: "1" });
const [a, b, c] = ["a", "b", "c"].map(ref) as [ReturnType<typeof ref>, ReturnType<typeof ref>, ReturnType<typeof ref>];
type Paire = Extract<ComparaisonEvaluee["sensibilite"], { etat: "evaluee" }>["paires"][number];
const signe = (n: number) => Math.sign(n) as -1 | 0 | 1;
const paire = (changement: Paire["changement"], ecarts: Record<string, number>): Paire =>
  ({ scenarios: [a, b], ordreInitial: signe(1), ordreVarie: signe(changement === "bascule" ? -1 : 1), changement,
    contributions: Object.entries(ecarts).map(([critereId, ecartInitial]) => ({ critereId, ecartInitial, ecartVarie: 0 })) });
function evaluation(changements: Partial<ComparaisonEvaluee> = {}, scores: [number, number] = [0.72, 0.4]): ComparaisonEvaluee {
  const profil = (id: string) => ({ id, etat: "evaluee" as const, total: 1,
    scores: [a, b].map((scenario, i) => ({ scenario, etat: "evaluee" as const, score: scores[i]!, contributions: [] })),
    classement: scores[0] === scores[1] ? [{ rang: 1, scenarios: [a, b] }] : [{ rang: 1, scenarios: [a] }, { rang: 2, scenarios: [b] }] });
  return {
    variantes: [a, b].map(scenario => ({ scenario, definition: scenario, titre: scenario.id, criteres: [], contraintes: [], etat: "admissible" as const })),
    profils: [profil("p1"), profil("p2")],
    sensibilite: { etat: "evaluee", profils: ["p1", "p2"], paires: [paire("bascule", { bati: -0.3, vert: 0.1 })] },
    ...changements,
  };
}

describe("STU-218 · Harmonie explique une comparaison", () => {
  it("reprend le rang, le critère qui sépare le plus et l'effet du second jeu, chacun avec sa source", () => {
    expect(ComparaisonEvalueeSchema.safeParse(evaluation()).error?.issues ?? []).toEqual([]);
    expect(expliquerComparaison(evaluation(), "p1")).toEqual([
      { genre: "rang", scenarios: [a], rang: 1, score: 0.72, source: "scores" },
      { genre: "critere", scenarios: [a, b], critereId: "bati", ecart: 0.3, source: "sensibilite" },
      { genre: "sensibilite", scenarios: [a, b], changement: "bascule", source: "sensibilite" },
    ]);
  });

  it("égalité au rang 1 : les deux variantes, sans score ; aucun critère dominant : aucun n'est choisi", () => {
    const lu = expliquerComparaison(evaluation({ sensibilite: { etat: "evaluee", profils: ["p1", "p2"], paires: [paire("stable", { bati: 0.2, vert: -0.2 }), paire("stable", { bati: 0 })] } }, [0.5, 0.5]), "p1");
    expect(lu[0]).toEqual({ genre: "rang", scenarios: [a, b], rang: 1, score: null, source: "scores" });
    expect(lu.some(e => e.genre === "critere")).toBe(false);
  });

  it("une variante écartée renvoie aux contraintes, une variante non évaluée à son motif", () => {
    const base = evaluation({ sensibilite: { etat: "non_evaluee", motif: "profils_insuffisants" } });
    const [premiere] = base.variantes;
    const lu = expliquerComparaison({ ...base, variantes: [premiere!, { scenario: b, definition: b, criteres: [], contraintes: [], etat: "ecartee", motif: "contrainte_echouee" },
      { scenario: c, definition: c, criteres: [], contraintes: [], etat: "non_evaluee", motif: "droit_indisponible" }] }, "p1");
    expect(lu.map(e => [e.genre, e.source])).toEqual([["rang", "scores"], ["ecartee", "contraintes"], ["non-classee", "preuves"]]);
  });

  it("sans résultat, rien n'est expliqué", () => {
    expect(expliquerComparaison(undefined, "p1")).toEqual([]);
    expect(expliquerComparaison({ variantes: [], profils: [], sensibilite: { etat: "non_evaluee", motif: "classement_indisponible" } }, "p1")).toEqual([]);
  });

  it("chaque texte a sa traduction", () => {
    const textes = (v: unknown): string[] => typeof v === "string" ? [v] : Object.values(v as object).flatMap(textes);
    for (const cle of textes(MComparaison.harmonie)) expect((dico as Record<string, string>)[cle], cle).toBeTruthy();
  });
});
