import { describe, expect, it } from "vitest";
import { machineParId, sansVisee, suiteEnCours } from "./index.js";
import { modeleVide } from "../geometrie-libre.js";
import { v3 } from "../vecteur.js";
import type { ContexteOutil } from "./machine.js";

const ctx: ContexteOutil = { modele: modeleVide(), selection: [], separateurDecimal: ",", parametresMur: { epaisseur: 0.2, hauteur: 2.5 } } as never;
const P = [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0)];

describe("tracé en cours quand on change d'outil", () => {
  it("rien n'est en cours au départ, pour aucun outil", () => {
    for (const id of ["mur", "garde-corps", "rampe", "dalle", "toiture", "escalier", "ligne", "arc", "arc-2-points", "arc-3-points", "rectangle", "cercle", "profile", "panneau", "courbe-bezier", "courbe-points", "tracer-cables", "cotation", "selection"]) {
      const m = machineParId(id);
      expect(m, id).toBeDefined();
      expect(suiteEnCours(id, m!.initial()), id).toBeNull();
    }
    expect(suiteEnCours("orbite", null)).toBeNull();
  });

  it("mur, garde-corps et rampe se terminent dès deux points, dalle et toiture dès trois", () => {
    for (const [id, minimum] of [["mur", 2], ["garde-corps", 2], ["rampe", 2], ["dalle", 3], ["toiture", 3]] as const) {
      const etat = (n: number) => ({ ...machineParId(id)!.initial(), points: P.slice(0, n) });
      expect(suiteEnCours(id, etat(minimum - 1)), id).toEqual({ points: minimum - 1, terminable: false });
      expect(suiteEnCours(id, etat(minimum)), id).toEqual({ points: minimum, terminable: true });
    }
    const pente = { ...machineParId("toiture")!.initial(), contour: P };
    expect(suiteEnCours("toiture", pente)).toEqual({ points: 3, terminable: false });
  });

  it("ligne, arcs, profilé et escalier commencés sont reconnus, sans fin possible par Entrée", () => {
    for (const id of ["ligne", "arc", "arc-2-points", "arc-3-points", "rectangle", "profile"]) expect(suiteEnCours(id, { ...machineParId(id)!.initial(), etape: 2 }), id).toEqual({ points: 1, terminable: false });
    expect(suiteEnCours("escalier", { ...machineParId("escalier")!.initial(), pied: P[0] })).toEqual({ points: 1, terminable: false });
  });

  it("mur gardé pendant un outil de vue : points intacts, visée oubliée, dessiné, puis posé comme par Entrée", () => {
    const m = machineParId("mur")!;
    const etat = { ...m.initial(), points: P, inference: { point: v3(9, 9, 0) }, rayon: { rayon: { origine: v3(0, 0, 9), direction: v3(0, 0, -1) }, tolerance: 0.1 } };
    const garde = sansVisee(etat);
    expect(garde).toMatchObject({ points: P, inference: null, rayon: null });
    expect(m.vue(garde, ctx).references).toEqual(P);
    const tr = m.traiter(garde, { genre: "touche", touche: "Entree", etat: "enfoncee" }, ctx);
    expect(tr.operation).toBe("Mur");
    expect(Object.keys(tr.modele!.annotations!.murs!)).toHaveLength(1);
  });
});
