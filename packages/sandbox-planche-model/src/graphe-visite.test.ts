import { describe, expect, it } from "vitest";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { poserDalle } from "./dalles.js";
import { poserEscalier } from "./escaliers.js";
import { ajouterRectangle, deplacer, effacerEntites, modeleVide, type Modele } from "./geometrie-libre.js";
import { construireGrapheVisite } from "./graphe-visite.js";
import { creerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserRampe } from "./rampes.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(resultat: T): Extract<T, { ok: true }> {
  if (!resultat.ok) throw new Error(JSON.stringify(resultat));
  return resultat as Extract<T, { ok: true }>;
}

function niveau(m: Modele, nom: string, z: number, solFini = 0) {
  const r = ok(ajouterNiveau(m, { nom, altitude: z, hauteur: 3 }));
  return { id: r.id, modele: ok(modifierSolFini(r.modele, r.id, solFini)).modele };
}

function rectangle(m: Modele, x: number, y: number, z: number, largeur: number, profondeur: number) {
  return ajouterRectangle(m, v3(x, y, z), v3(largeur, 0, 0), v3(0, profondeur, 0)).modele;
}

function local(m: Modele, numero: string, x: number, y: number, z: number, largeur: number, profondeur: number, hauteur?: number) {
  const sol = rectangle(m, x, y, z, largeur, profondeur);
  const face = Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id]);
  if (!face) throw new Error("Face de sol absente de la fixture");
  return { ...ok(creerLocal(sol, face, { numero, nom: numero, ...(hauteur === undefined ? {} : { hauteur }) })), face };
}

function planDeuxLocaux(solFini = 0) {
  const n = niveau(modeleVide(), "Niveau de la recette", 0, solFini);
  const a = local(n.modele, "A", 0, 0, 0, 4, 4, 3);
  const b = local(a.modele, "B", 4.2, 0, 0, 4, 4, 3);
  const mur = ok(poserMurs(b.modele, [[v3(4.1, 0, 0), v3(4.1, 4, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
  const hote = mur.ids[0]!;
  const porte: SaisieBaie = { genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };
  return { a, b, hote, sansPorte: mur.modele, porte: ok(poserBaie(mur.modele, hote, porte)) };
}

describe("A12 · dérivation du graphe de visite", () => {
  it("raccorde les deux locaux à la baie native sans modifier le modèle", () => {
    const { a, b, porte } = planDeuxLocaux();
    const avant = JSON.stringify(porte.modele);
    const g = construireGrapheVisite(porte.modele);
    expect(g.locaux.map((l) => l.id)).toEqual([a.id, b.id]);
    expect(g.indisponibilites).toEqual([]);
    expect(g.liaisons).toHaveLength(1);
    const l = g.liaisons[0]!;
    expect(l.source).toBe(porte.id);
    expect(l.hauteur).toBe(2.1);
    expect(new Set([l.de, l.vers])).toEqual(new Set([a.id, b.id]));
    expect(g.segmentPraticable([a.id, l.id, b.id], v3(3, 1.5, 0), v3(5, 1.5, 0))).toBe(true);
    expect(g.segmentPraticable([a.id, l.id, b.id], v3(3, 2.5, 0), v3(5, 2.5, 0))).toBe(false);
    expect(g.obstacle(v3(3, 1.5, 1.5), v3(5, 1.5, 1.5))).toBeNull();
    expect(g.obstacle(v3(3, 2.5, 1.5), v3(5, 2.5, 1.5))).not.toBeNull();
    expect(JSON.stringify(porte.modele)).toBe(avant);
  });

  it("raccorde la porte au sol fini des locaux quand le niveau a une épaisseur de sol fini (revue Codex #839)", () => {
    const { a, b, porte } = planDeuxLocaux(0.1);
    const g = construireGrapheVisite(porte.modele);
    expect(g.locaux.map((l) => l.id)).toEqual([a.id, b.id]);
    expect(g.indisponibilites).toEqual([]);
    expect(g.liaisons).toHaveLength(1);
    const l = g.liaisons[0]!;
    expect(new Set([l.de, l.vers])).toEqual(new Set([a.id, b.id]));
    expect(l.chemin.every((p) => Math.abs(p.z - 0.1) < 1e-9)).toBe(true);
    expect(l.hauteur).toBeCloseTo(2, 9);
    expect(g.segmentPraticable([a.id, l.id, b.id], v3(3, 1.5, 0.1), v3(5, 1.5, 0.1))).toBe(true);
    expect(g.segmentPraticable([a.id, l.id, b.id], v3(3, 2.5, 0.1), v3(5, 2.5, 0.1))).toBe(false);
  });

  it("refuse une porte dont le dégagement au-dessus du sol fini est nul", () => {
    const { hote, sansPorte } = planDeuxLocaux(0.1);
    const basse = ok(poserBaie(sansPorte, hote, { genre: "porte", distance: 1, largeur: 1, hauteur: 0.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" }));
    const g = construireGrapheVisite(basse.modele);
    expect(g.liaisons).toEqual([]);
    expect(g.indisponibilites).toContainEqual({ source: basse.id, genre: "baie", motif: "raccord-indisponible" });
  });

  it("ne déduit aucun passage d'une fenêtre ni d'un mur retouché", () => {
    const { hote, sansPorte, porte } = planDeuxLocaux();
    const fenetre = ok(poserBaie(sansPorte, hote, { genre: "fenetre", distance: 1, largeur: 1, hauteur: 1, allege: 1, vantaux: 1, main: "gauche", cote: "gauche" }));
    const g = construireGrapheVisite(fenetre.modele);
    expect(g.liaisons).toEqual([]);
    expect(g.indisponibilites).toContainEqual({ source: fenetre.id, genre: "baie", motif: "baie-non-traversable" });

    const occurrence = porte.modele.annotations!.murs![hote]!.occurrence;
    const deplace = deplacer(porte.modele, [occurrence], v3(0.4, 0, 0)).modele;
    const d = construireGrapheVisite(deplace);
    expect(d.liaisons).toEqual([]);
    expect(d.indisponibilites).toContainEqual({ source: porte.id, genre: "baie", motif: "geometrie-indisponible" });
  });

  it("signale le contour effacé, le niveau manquant et la hauteur inconnue séparément", () => {
    const z = niveau(modeleVide(), "Niveau de la recette", 0);
    const sansHauteur = local(z.modele, "A", 0, 0, 0, 3, 4);
    const sansNiveau = local(sansHauteur.modele, "B", 10, 0, 6, 3, 4, 3);
    const faceSupprimee = local(sansNiveau.modele, "C", 20, 0, 0, 3, 4, 3);
    const m = effacerEntites(faceSupprimee.modele, [faceSupprimee.face]).modele;
    const g = construireGrapheVisite(m);
    expect(g.locaux).toEqual([]);
    expect(g.indisponibilites).toEqual([
      { source: sansHauteur.id, genre: "local", motif: "hauteur-absente" },
      { source: sansNiveau.id, genre: "local", motif: "niveau-absent" },
      { source: faceSupprimee.id, genre: "local", motif: "contour-indisponible" },
    ]);
  });

  it("refuse la trajectoire directe à travers un trou mais relie ses deux bords par le sol", () => {
    const z = niveau(modeleVide(), "Niveau de la recette", 0);
    const rectangleExterieur = rectangle(z.modele, 0, 0, 0, 8, 6);
    const m = rectangle(rectangleExterieur, 3, 2, 0, 2, 2);
    const face = Object.values(m.racine.faces).find((f) => f.trous.length === 1);
    if (!face) throw new Error("La fixture ne comprend pas de sol percé");
    const l = ok(creerLocal(m, face.id, { numero: "A", nom: "A", hauteur: 3 }));
    const g = construireGrapheVisite(l.modele);
    const a = v3(1, 3, 0), b = v3(7, 3, 0);
    expect(g.contient(l.id, v3(4, 3, 0))).toBe(false);
    expect(g.segmentPraticable([l.id], a, b)).toBe(false);
    const chemin = g.trajetLocal(l.id, a, b)!;
    expect(chemin.length).toBeGreaterThan(2);
    expect(chemin[0]).toEqual(a);
    expect(chemin.at(-1)).toEqual(b);
    for (let i = 1; i < chemin.length; i++) expect(g.segmentPraticable([l.id], chemin[i - 1]!, chemin[i]!)).toBe(true);
  });

  it("reprend les marches attestées entre deux niveaux déclarés, puis refuse l'arrivée devenue non évaluée", () => {
    const bas = niveau(modeleVide(), "Départ", 0);
    const haut = niveau(bas.modele, "Arrivée", 3);
    const a = local(haut.modele, "A", -4, -2, 0, 4, 4, 3);
    const b = local(a.modele, "B", 4, -2, 3, 4, 4, 3);
    const e = ok(poserEscalier(b.modele, v3(0, 0, 0), v3(4, 0, 0),
      { depart: bas.id, arrivee: haut.id, largeur: 1, contremarches: 15, paillasse: 0.2 }));
    const g = construireGrapheVisite(e.modele);
    expect(g.liaisons).toHaveLength(1);
    const l = g.liaisons[0]!;
    expect(l.genre).toBe("escalier");
    expect([l.de, l.vers]).toEqual([a.id, b.id]);
    expect(l.chemin[0]).toEqual(v3(0, 0, 0));
    expect(l.chemin.at(-1)).toEqual(v3(4, 0, 3));
    expect(l.chemin.length).toBeGreaterThan(2);
    const h = construireGrapheVisite(ok(modifierSolFini(e.modele, haut.id, null)).modele);
    expect(h.liaisons).toEqual([]);
    expect(h.indisponibilites).toContainEqual({ source: e.id, genre: "escalier", motif: "raccord-indisponible" });
  });

  it("reprend les extrémités et les tronçons de la rampe posée entre ses niveaux", () => {
    const bas = niveau(modeleVide(), "Départ", 0);
    const haut = niveau(bas.modele, "Arrivée", 1);
    const a = local(haut.modele, "A", -4, -2, 0, 4, 4, 3);
    const b = local(a.modele, "B", 10, -2, 1, 4, 4, 3);
    const r = ok(poserRampe(b.modele, [v3(0, 0, 0), v3(10, 0, 0)], {
      depart: bas.id, arrivee: haut.id, largeur: 1, pente: 0.1, palier: 1, epaisseur: 0.2,
    }));
    const g = construireGrapheVisite(r.modele);
    expect(g.liaisons).toHaveLength(1);
    expect(g.liaisons[0]).toMatchObject({ genre: "rampe", de: a.id, vers: b.id, chemin: [v3(0, 0, 0), v3(10, 0, 1)] });
  });

  it("relie deux locaux voisins sans mur et part d'un point libre quand le centre est occupé", () => {
    const n = niveau(modeleVide(), "Niveau de la recette", 0);
    const a = local(n.modele, "A", 0, 0, 0, 4, 4, 3);
    const b = local(a.modele, "B", 4, 0, 0, 4, 4, 3);
    const poteau = ok(poserMurs(b.modele, [[v3(1.8, 2, 0), v3(2.2, 2, 0)]], { epaisseur: 0.4, hauteur: 3, reference: "axe" }));
    const g = construireGrapheVisite(poteau.modele);
    expect(g.liaisons.map((l) => l.genre)).toEqual(["libre"]);
    expect(new Set([g.liaisons[0]!.de, g.liaisons[0]!.vers])).toEqual(new Set([a.id, b.id]));
    const centre = g.locaux.find((l) => l.id === a.id)!.centre;
    expect(Math.hypot(centre.x - 2, centre.y - 2)).toBeGreaterThan(0.2);
    expect(g.contient(a.id, centre)).toBe(true);
  });

  it("rend praticable la porte dont un côté n'est qu'une dalle, sans nommer ce sol", () => {
    const n = niveau(modeleVide(), "Niveau de la recette", 0);
    const a = local(n.modele, "A", 0, 0, 0, 4, 4, 3);
    const mur = ok(poserMurs(a.modele, [[v3(4.1, 0, 0), v3(4.1, 4, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
    const porte = ok(poserBaie(mur.modele, mur.ids[0]!, { genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" }));
    const sansDalle = construireGrapheVisite(porte.modele);
    expect(sansDalle.degagements).toEqual([]);
    expect(sansDalle.indisponibilites).toContainEqual({ source: porte.id, genre: "baie", motif: "raccord-indisponible" });
    const niveauLu = porte.modele.annotations!.niveaux![n.id]!;
    const contour = [v3(0, 0, 0), v3(9, 0, 0), v3(9, 4, 0), v3(0, 4, 0)];
    const dalle = ok(poserDalle(porte.modele, contour, [], { epaisseur: 0.2, usage: null, decalage: 0 }, niveauLu));
    const c = local(dalle.modele, "C", 7, 0, 0, 2, 4, 3);
    const g = construireGrapheVisite(c.modele);
    expect(g.indisponibilites).toEqual([]);
    expect(g.degagements).toHaveLength(1);
    expect(g.degagements[0]!.niveau).toBe(n.id);
    expect(g.liaisons.filter((l) => l.genre === "libre")).toHaveLength(2);
  });

  it.each([0, 0.1, 0.38, 0.9])("ne traverse jamais une fenêtre, même d'allège %s m, entre une pièce et une dalle", (allege) => {
    const n = niveau(modeleVide(), "Niveau de la recette", 0);
    const a = local(n.modele, "A", 0, 0, 0, 4, 4, 3);
    const mur = ok(poserMurs(a.modele, [[v3(4.1, 0, 0), v3(4.1, 4, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
    const fenetre = ok(poserBaie(mur.modele, mur.ids[0]!, { genre: "fenetre", distance: 1, largeur: 1, hauteur: 2, allege, vantaux: 1, main: "gauche", cote: "gauche" }));
    const contour = [v3(0, 0, 0), v3(9, 0, 0), v3(9, 4, 0), v3(0, 4, 0)];
    const dalle = ok(poserDalle(fenetre.modele, contour, [], { epaisseur: 0.2, usage: null, decalage: 0 }, fenetre.modele.annotations!.niveaux![n.id]!));
    const c = local(dalle.modele, "C", 7, 0, 0, 2, 4, 3);
    const g = construireGrapheVisite(c.modele);
    expect(g.indisponibilites).toContainEqual({ source: fenetre.id, genre: "baie", motif: "baie-non-traversable" });
    expect(g.liaisons.filter((l) => l.de === a.id || l.vers === a.id)).toEqual([]);
  });
});
