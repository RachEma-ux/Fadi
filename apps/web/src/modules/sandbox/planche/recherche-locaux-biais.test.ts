/** X-388 : recherche des locaux entre des murs en biais, avec l'union plane réelle de manifold-3d. */
import { activerVariante, ajouterNiveau, creerVariante, masquerEntites, modeleVide, mursDuModele, poserBaie, poserMurs, rattacherAuNiveau, rechercherLocaux, suivreVariante, type AdaptateurPlans, type Modele, type RechercheLocaux } from "@parcours/sandbox-planche-model";
import { beforeAll, describe, expect, it } from "vitest";
import { chargerBooleens } from "./booleens-manifold";

type Point = readonly [number, number];
let plans: AdaptateurPlans;
beforeAll(async () => { plans = (await chargerBooleens()).plans!; });

const ANGLES = [0, 0.1, 0.4, 0.7, 1.1, 2.3];
const ORIGINES: readonly Point[] = [[0, 0], [2600, 1200], [2_600_000, 1_200_000]];
const RECTANGLE: Point[] = [[0, 0], [5, 0], [5, 4], [0, 4], [0, 0]];
const tourner = (angle: number, [ox, oy]: Point) => ([x, y]: Point): Point => [ox + x * Math.cos(angle) - y * Math.sin(angle), oy + x * Math.sin(angle) + y * Math.cos(angle)];

function chercher(traces: readonly (readonly Point[])[], angle: number, origine: Point = [0, 0], porte = false): RechercheLocaux {
  const n = ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 });
  if (!n.ok) throw new Error("niveau");
  const p = poserMurs(n.modele, traces.map((t) => t.map(tourner(angle, origine)).map(([x, y]) => ({ x, y, z: 0 }))), { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!p.ok) throw new Error(p.erreur);
  const relie = rattacherAuNiveau(p.modele, mursDuModele(p.modele).map((w) => w.occurrence), n.id);
  if ("erreur" in relie) throw new Error(relie.erreur);
  let m = relie.modele;
  if (porte) {
    const b = poserBaie(m, p.ids[p.ids.length - 1]!, { genre: "porte", distance: 1.5, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" });
    if (!b.ok) throw new Error(b.erreur);
    m = b.modele;
  }
  const r = rechercherLocaux(m, n.id, plans);
  if (!r.ok) throw new Error(r.motif);
  return r.recherche;
}
const surfaces = (r: RechercheLocaux) => r.candidats.map((c) => c.surface).sort((a, b) => a - b);
function attendre(r: RechercheLocaux, attendues: readonly number[], chiffres = 6) {
  expect(surfaces(r)).toHaveLength(attendues.length);
  surfaces(r).forEach((s, i) => expect(s).toBeCloseTo(attendues[i]!, chiffres));
}

describe("recherche des locaux entre des murs en biais (X-388)", () => {
  it.each(ANGLES)("cloison en T à %s rad, près et loin de l'origine : deux pièces", (angle) => {
    for (const o of ORIGINES) {
      const r = chercher([RECTANGLE, [[2, 0], [2, 4]]], angle, o);
      attendre(r, [6.84, 10.64], o[0] > 1e6 ? 4 : 6);
      expect(r.douteux).toEqual([]);
      expect(r.ouvertures).toEqual([]);
    }
  });

  it.each(ANGLES)("porte ouverte dans la cloison à %s rad : toujours deux pièces", (angle) => {
    attendre(chercher([RECTANGLE, [[2, 0], [2, 4]]], angle, [0, 0], true), [6.84, 10.64]);
  });

  it.each(ANGLES)("une vraie pièce unique à %s rad reste unique, même avec un bout de mur", (angle) => {
    attendre(chercher([RECTANGLE], angle), [18.24]);
    const r = chercher([RECTANGLE, [[2, 0], [2, 2]]], angle);
    attendre(r, [18.24 - 0.2 * 1.9]);
    expect(r.douteux).toEqual([]);
    expect(r.ouvertures).toHaveLength(1);
  });

  it.each(ANGLES)("vrai écart de 1 cm à %s rad : une seule pièce et son extrémité ouverte, comme avant", (angle) => {
    const r = chercher([RECTANGLE, [[2, 0], [2, 3.89]]], angle);
    attendre(r, [18.24 - 0.2 * 3.79]);
    expect(r.douteux).toEqual([]);
    expect(r.ouvertures).toHaveLength(1);
    const dehors = chercher([[[0, 0], [5, 0], [5, 4], [0, 4], [0, 0.11]]], angle);
    expect(dehors.candidats).toEqual([]);
    expect(dehors.douteux).toEqual([]);
  });

  it("fente de 0,05 mm : aucune surface, un avis à l'endroit de la fente", () => {
    for (const angle of ANGLES.slice(1)) for (const o of ORIGINES.slice(0, 2)) {
      const r = chercher([RECTANGLE, [[2, 0], [2, 3.89995]]], angle, o);
      expect(r.candidats).toEqual([]);
      expect(r.douteux.length).toBeGreaterThan(0);
      const [x, y] = tourner(angle, o)([2, 3.9]);
      for (const p of r.douteux) expect(Math.hypot(p[0] - x, p[1] - y)).toBeLessThan(0.11);
    }
  });

  it("fente de 0,05 mm vers l'extérieur : avis, pas de surface", () => {
    const r = chercher([[[0, 0], [5, 0], [5, 4], [0, 4], [0, 0.10005]]], 0.4);
    expect(r.candidats).toEqual([]);
    const [x, y] = tourner(0.4, [0, 0])([0, 0.1]);
    expect(r.douteux.length).toBeGreaterThan(0);
    for (const p of r.douteux) expect(Math.hypot(p[0] - x, p[1] - y)).toBeLessThan(0.11);
  });

  it("un doute ne retient que les pièces touchées", () => {
    const r = chercher([RECTANGLE, [[2, 0], [2, 3.89995]], [[10, 0], [15, 0], [15, 4], [10, 4], [10, 0]]], 0.4);
    attendre(r, [18.24]);
    expect(r.douteux.length).toBeGreaterThan(0);
  });

  it.each([0, 0.4])("à %s rad, une cloison que l'écran ne montre pas ne partage pas la pièce", (angle) => {
    const lire = (source: Modele, niveau: string) => {
      const r = rechercherLocaux(source, niveau, plans);
      if (!r.ok) throw new Error(r.motif);
      return r.recherche;
    };
    const m = chercher([RECTANGLE, [[2, 0], [2, 4]]], angle);
    attendre(lire(masquerEntites(m.source, [mursDuModele(m.source)[1]!.occurrence]).modele, m.niveau), [18.24]);
    const seul = chercher([RECTANGLE], angle), v = creerVariante(seul.source, "A");
    if (!v.ok) throw new Error(v.erreur);
    const a = activerVariante(v.modele, v.id);
    if (!a.ok) throw new Error(a.erreur);
    const p = poserMurs(a.modele, [([[2, 0], [2, 4]] as Point[]).map(tourner(angle, [0, 0])).map(([x, y]) => ({ x, y, z: 0 }))], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    if (!p.ok) throw new Error(p.erreur);
    const relie = rattacherAuNiveau(p.modele, [mursDuModele(p.modele)[1]!.occurrence], seul.niveau);
    if ("erreur" in relie) throw new Error(relie.erreur);
    const enA = suivreVariante(a.modele, relie.modele);
    attendre(lire(enA, seul.niveau), [6.84, 10.64]);
    const base = activerVariante(enA, null);
    if (!base.ok) throw new Error(base.erreur);
    attendre(lire(base.modele, seul.niveau), [18.24]);
  });

  it("murs droits : même résultat que l'union simple, sans second calcul", () => {
    let appels = 0;
    const vrais = plans;
    plans = { ...vrais, union: (p) => (appels++, vrais.union(p)) };
    try { attendre(chercher([RECTANGLE, [[2, 0], [2, 4]]], 0), [6.84, 10.64]); } finally { plans = vrais; }
    expect(appels).toBe(1);
  });
});
