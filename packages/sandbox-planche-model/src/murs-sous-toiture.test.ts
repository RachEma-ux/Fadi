import { describe, expect, it } from "vitest";
import type { Modele } from "./geometrie-libre.js";
import { contexte, deplacer, estSolide, modeleVide, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { scinderMur } from "./murs-scinder.js";
import { ajouterNiveau } from "./niveaux.js";
import { modifierBaie, poserBaie, type SaisieBaie } from "./baies.js";
import { ajusterMursSousToiture, detacherMursSousToiture, murIntact, mursLiesToiture, poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const params = { reference: "axe" as const, epaisseur: 0.2, hauteur: 2.5 };
const couches = [{ nom: "Parement", epaisseur: 0.08 }, { nom: "Bloc", epaisseur: 0.12 }];
const fenetre: SaisieBaie = { genre: "fenetre", distance: 1.2, largeur: 1.6, hauteur: 0.8, allege: 1, vantaux: 2, main: "gauche", cote: "gauche" };
const porte: SaisieBaie = { genre: "porte", distance: 0.35, largeur: 0.75, hauteur: 2.05, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };

const mur = (m: Modele, id: string) => m.annotations!.murs![id]!;
const occ = (m: Modele, id: string) => mur(m, id).occurrence;
const sousFace = (faitage = 3.5, egout = 2.5, niveau: string | null = null) => ({ niveau, pans: [
  [v3(-1, -1, egout - (faitage - egout) / 2), v3(2, -1, faitage), v3(2, 1, faitage), v3(-1, 1, egout - (faitage - egout) / 2)],
  [v3(2, -1, faitage), v3(5, -1, egout - (faitage - egout) / 2), v3(5, 1, egout - (faitage - egout) / 2), v3(2, 1, faitage)],
] });

function fixture(stratifie: boolean) {
  const { modele, ids: [id] } = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], stratifie ? { ...params, couches } : params));
  return { modele, id: id! };
}
function volumeMur(m: Modele, id: string): number | null {
  const o = occ(m, id);
  const enfants = Object.values(contexte(m, o).occurrences);
  return enfants.length ? enfants.reduce((s, e) => s + volume(m, e.id)!, 0) : volume(m, o);
}

describe("F07.8a : murs sous la vraie sous-face", () => {
  it("pignon vraiment fermé, faîtage traversé, occurrence et définition conservées lors de la nouvelle pente", () => {
    const { modele, id } = fixture(false);
    const o = occ(modele, id), d = modele.racine.occurrences[o]!.definition;
    const r = ok(ajusterMursSousToiture(modele, "t100", [id], sousFace()));
    expect(mursLiesToiture(r.modele, "t100")).toEqual([id]);
    expect(r.modele.racine.occurrences[o]!.definition).toBe(d);
    expect(occ(r.modele, id)).toBe(o);
    expect(estSolide(r.modele, o)).toBe(true);
    expect(volumeMur(r.modele, id)).toBeCloseTo(4 * 0.2 * 3, 7);
    const z = Object.values(contexte(r.modele, o).sommets).map((s) => s.position.z);
    expect(Math.max(...z)).toBeCloseTo(3.5, 9);
    const pente = ok(ajusterMursSousToiture(r.modele, "t100", [id], sousFace(4.5))).modele;
    expect(occ(pente, id)).toBe(o);
    expect(volumeMur(pente, id)).toBeCloseTo(4 * 0.2 * 3.5, 7);
    expect(volumeMur(modele, id)).toBeCloseTo(2, 7);
    expect(murIntact(pente, mur(pente, id))).toBe(true);
    expect(scinderMur(pente, id, 1)).toEqual({ ok: false, erreur: "modifie" });
  });

  it("fenêtre à cheval sur le faîtage et porte au pied subsistent dans des couches natives", () => {
    const { modele, id } = fixture(true);
    let m = ok(poserBaie(modele, id, fenetre)).modele;
    m = ok(poserBaie(m, id, porte)).modele;
    const o = occ(m, id), baies = mur(m, id).baies;
    const r = ok(ajusterMursSousToiture(m, "t100", [id], sousFace()));
    expect(occ(r.modele, id)).toBe(o);
    expect(mur(r.modele, id).couches).toEqual(couches);
    expect(mur(r.modele, id).baies).toEqual(baies);
    for (const e of Object.values(contexte(r.modele, o).occurrences)) expect(estSolide(r.modele, e.id)).toBe(true);
    expect(volumeMur(r.modele, id)).toBeCloseTo((4 * 3 - 1.6 * 0.8 - 0.75 * 2.05) * 0.2, 7);
    const p = ok(modifierBaie(r.modele, id, baies![0]!.id, { hauteur: 0.9 })).modele;
    expect(occ(p, id)).toBe(o);
    expect(volumeMur(p, id)).toBeCloseTo((4 * 3 - 1.6 * 0.9 - 0.75 * 2.05) * 0.2, 7);
    const canonique = JSON.parse(JSON.stringify(p));
    expect(lireModelePlanche(canonique)).toEqual(canonique);
    const delta = differencePlanche(m, p);
    if (!delta) throw new Error("Le pignon modifié doit produire un delta.");
    const rejoue = appliquerDeltaPlanche(m, delta);
    expect(rejoue.racine).toEqual(p.racine);
    expect(rejoue.definitions).toEqual(p.definitions);
    expect(mur(rejoue, id)).toEqual(mur(p, id));
  });

  it("conserve la cour intérieure d’un anneau de murs et ne dépasse pas l’emprise du toit", () => {
    const x = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0), v3(0, 0, 0)]], params));
    const id = x.ids[0]!;
    const toit = { niveau: null, pans: [[v3(-1, -1, 3), v3(5, -1, 3), v3(5, 4, 3), v3(-1, 4, 3)]] };
    const r = ok(ajusterMursSousToiture(x.modele, "t100", [id], toit));
    expect(estSolide(r.modele, occ(r.modele, id))).toBe(true);
    expect(volumeMur(r.modele, id)).toBeCloseTo((4.2 * 3.2 - 3.8 * 2.8) * 3, 7);
    expect(ajusterMursSousToiture(x.modele, "t100", [id], sousFace())).toEqual({ ok: false, erreur: "mur-sous-toiture" });
  });

  it("restaure nominal et porte sans changer le groupe lorsqu’on retire explicitement la liaison", () => {
    const { modele, id } = fixture(true);
    const b = ok(poserBaie(modele, id, porte)).modele;
    const lie = ok(ajusterMursSousToiture(b, "t100", [id], sousFace())).modele;
    const detache = ok(detacherMursSousToiture(lie, "t100")).modele;
    expect(occ(detache, id)).toBe(occ(b, id));
    expect(mursLiesToiture(detache, "t100")).toEqual([]);
    expect(mur(detache, id).baies).toEqual(mur(b, id).baies);
    expect(volumeMur(detache, id)).toBeCloseTo(volumeMur(b, id)!, 9);
  });

  it("ne ferme pas une baie trop haute et refuse les autres niveaux ou le mur édité", () => {
    const { modele, id } = fixture(false);
    const b = ok(poserBaie(modele, id, fenetre)).modele;
    expect(ajusterMursSousToiture(b, "t100", [id], sousFace(1.9, 1.4))).toEqual({ ok: false, erreur: "mur-baie" });
    expect(ajusterMursSousToiture(b, "t100", [id, "w404"], sousFace())).toEqual({ ok: false, erreur: "mur-absent" });
    const n = ok(ajouterNiveau(b, { nom: "A", altitude: 0, hauteur: 2.8 }));
    const n2 = ok(ajouterNiveau(n.modele, { nom: "B", altitude: 0, hauteur: 2.8 }));
    const m = rattacherOccurrencesNiveau(n2.modele, [occ(n2.modele, id)], n.id).modele;
    expect(ajusterMursSousToiture(m, "t100", [id], sousFace(3.5, 2.5, n2.id))).toEqual({ ok: false, erreur: "mur-niveau" });
    const bouge = deplacer(m, [occ(m, id)], v3(0.4, 0, 0)).modele;
    expect(ajusterMursSousToiture(bouge, "t100", [id], sousFace(3.5, 2.5, n.id))).toEqual({ ok: false, erreur: "mur-modifie" });
  });
});
