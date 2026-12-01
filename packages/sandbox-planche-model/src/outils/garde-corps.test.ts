/** Outil Garde-corps (famille F07, lots 0 et 1) : rives suivies, rive d'escalier, tracé, refus nommés. */
import { describe, expect, it } from "vitest";
import { poserDalle } from "../dalles.js";
import { poserEscalier } from "../escaliers.js";
import { gardeCorpsDuModele } from "../garde-corps.js";
import { modeleVide, type Modele } from "../geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "../niveaux.js";
import { v3 } from "../vecteur.js";
import { ERREUR_GARDE_CORPS_PARAMETRES, machineGardeCorps, type EtatGardeCorps, type ParametresOutilGardeCorps } from "./garde-corps.js";
import { clic, partie, touche } from "./essais-formes.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (x: number, y: number, l: number, p: number, z = 0) => [v3(x, y, z), v3(x + l, y, z), v3(x + l, y + p, z), v3(x, y + p, z)];
const VALEURS = { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 };

function maison(): { m: Modele; rez: string; etage: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.8 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Étage", altitude: 2.8, hauteur: 2.8 }));
  let m = ok(modifierSolFini(b.modele, a.id, 0)).modele;
  m = ok(modifierSolFini(m, b.id, 0)).modele;
  const d = ok(poserDalle(m, rect(-3, -3, 8, 10, 2.8), [rect(0, 0, 1.2, 3.6, 2.8)], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, m.annotations!.niveaux![b.id]!));
  const e = ok(poserEscalier(d.modele, v3(0.6, 3.6, 0), v3(0.6, 0, 0), { depart: a.id, arrivee: b.id, largeur: 1.2, contremarches: 15, paillasse: 0.18 }));
  return { m: e.modele, rez: a.id, etage: b.id };
}
const avec = (m: Modele, p: Partial<ParametresOutilGardeCorps> | null) => {
  const q = partie<EtatGardeCorps>(machineGardeCorps, m);
  const base = q.ctx;
  q.ctx = () => ({ ...base(), ...(p ? { parametresGardeCorps: { valeurs: VALEURS, suivre: "rive", niveau: null, ...p } } : {}) });
  return q;
};

describe("outil Garde-corps", () => {
  it("rive de dalle : trois rives de la trémie, Entrée ; un pas, rattaché au niveau de la dalle (pas au niveau de travail)", () => {
    const { m, rez, etage } = maison();
    const p = avec(m, { niveau: rez }).jouer(clic(-0.03, 1.8), clic(0.6, 3.63), clic(1.23, 1.8), touche("Entree"));
    expect(p.operations).toEqual(["Garde-corps"]);
    const [g] = gardeCorpsDuModele(p.modele);
    expect(g!.chemin.genre).toBe("rive");
    expect(p.modele.racine.occurrences[g!.occurrence]!.niveau).toBe(etage);
  });

  it("sans valeurs valables : refus nommé, rien de posé", () => {
    const { m } = maison();
    const p = avec(m, null).jouer(clic(-0.03, 1.8));
    expect(p.operations).toEqual([]);
    expect(p.etat.erreur).toBe(ERREUR_GARDE_CORPS_PARAMETRES);
  });
});
