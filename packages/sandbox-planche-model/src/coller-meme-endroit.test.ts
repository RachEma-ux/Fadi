import { describe, expect, it } from "vitest";
import { collerAuMemeEndroit } from "./coller-meme-endroit.js";
import { contexteDuChemin } from "./cotes.js";
import {
  type Id, type Modele, ajouterRectangle, ajouterSegment, appliquer, copier, effacerEntites, grouper, mettreAEchelle, modeleVide, tourner,
} from "./geometrie-libre.js";
import { creerVariante } from "./variantes.js";
import { varianteActive } from "./variantes-vue.js";
import { type Vec3, dist, v3 } from "./vecteur.js";

const rect = (m: Modele, x: number, y: number, z = 0) => ajouterRectangle(m, v3(x, y, z), v3(2, 0, 0), v3(0, 1, 0)).modele;
const libres = (m: Modele): Id[] => [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)];
/** Le groupe visé, tourné de 30° et étiré, puis deux objets à la racine (groupe `a`, composant `b`). */
function scene() {
  let m = rect(modeleVide(), 20, 5);
  const g = grouper(m, libres(m)), cible = g.occurrence;
  m = tourner(g.modele, [cible], v3(20, 5, 0), v3(0, 0, 1), Math.PI / 6).modele;
  m = mettreAEchelle(m, [cible], v3(20, 5, 0), v3(2, 0.5, 3)).modele;
  m = rect(m, 0.123456, 0, 1.5);
  const a = grouper(m, libres(m));
  m = rect(a.modele, 5, 5);
  const b = grouper(m, libres(m), { genre: "composant", nom: "Pièce" });
  return { m: b.modele, cible, a: a.occurrence, b: b.occurrence };
}
/** Sommets du dessin d'une entité posée au bout de `chemin`. */
function points(m: Modele, chemin: readonly Id[], ids: readonly Id[]): Vec3[] {
  const { contexte, M } = contexteDuChemin(m, chemin)!, dehors = (p: Vec3) => (M ? appliquer(M, p) : p);
  return ids.flatMap((id) => {
    const o = contexte.occurrences[id];
    if (o) return Object.values(m.definitions[o.definition]!.contenu.sommets).map((s) => dehors(appliquer(o.transformation, s.position)));
    const f = contexte.faces[id];
    return f ? f.exterieur.map((s) => dehors(contexte.sommets[s]!.position)) : [];
  });
}
const ecartMax = (a: readonly Vec3[], b: readonly Vec3[]) => Math.max(...a.map((p) => Math.min(...b.map((q) => dist(p, q)))));

describe("coller au même endroit (PL1-212)", () => {
  it.each(["a", "b"] as const)("l'objet %s copié à la racine puis coupé retombe au même endroit, à la racine et dans un groupe tourné et étiré", (cle) => {
    const s = scene(), id = s[cle], attendu = points(s.m, [], [id]);
    const vide = effacerEntites(s.m, [id]).modele, copie = { source: s.m, ids: [id], chemin: [] };
    for (const chemin of [[], [s.cible]]) {
      const r = collerAuMemeEndroit(vide, copie, chemin), vus = points(r.modele, chemin, r.selection);
      expect(r.issue).toBe("pose");
      expect(r.selection).toHaveLength(1);
      expect(vus).toHaveLength(attendu.length);
      expect(Math.max(ecartMax(attendu, vus), ecartMax(vus, attendu))).toBeLessThan(1e-7);
      expect(vide).toEqual(effacerEntites(s.m, [id]).modele);
    }
  });

  it("d'un groupe tourné vers la racine, faces et arêtes comprises", () => {
    const s = scene(), dedans = contexteDuChemin(s.m, [s.cible])!.contexte, ids = [...Object.keys(dedans.faces), ...Object.keys(dedans.aretes)];
    const r = collerAuMemeEndroit(s.m, { source: s.m, ids, chemin: [s.cible] }), attendu = points(s.m, [s.cible], Object.keys(dedans.faces));
    expect(r.issue).toBe("pose");
    expect(ecartMax(attendu, points(r.modele, [], r.selection))).toBeLessThan(1e-7);
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(1);
  });

  it("un original caché par la variante active n'est pas annoncé comme encore là", () => {
    const s = scene(), cree = creerVariante(s.m, "Option A");
    if (!cree.ok) throw new Error("variante refusée");
    const v = cree.modele, active = varianteActive(v)!;
    const cache: Modele = { ...v, annotations: { ...v.annotations!, variantes: { ...v.annotations!.variantes, [active.id]: { ...active, masques: [s.a] } } } };
    expect(collerAuMemeEndroit(v, { source: s.m, ids: [s.a], chemin: [] }).issue).toBe("par-dessus");
    expect(collerAuMemeEndroit(cache, { source: s.m, ids: [s.a], chemin: [] }).issue).toBe("pose");
  });

  it("l'original encore là : un objet se pose par-dessus, des traits ne sont pas doublés", () => {
    const s = scene(), r = collerAuMemeEndroit(s.m, { source: s.m, ids: [s.a], chemin: [] });
    expect(r.issue).toBe("par-dessus");
    expect(r.modele.racine.occurrences[r.selection[0]!]!.transformation).toEqual(s.m.racine.occurrences[s.a]!.transformation);
    const m = rect(modeleVide(), 0, 0), deja = collerAuMemeEndroit(m, { source: m, ids: libres(m), chemin: [] });
    expect(deja).toEqual({ modele: m, selection: [], issue: "deja-la" });
  });

  it("des traits coupés reviennent à leur place exacte, collés aux faces voisines", () => {
    const m = ajouterSegment(rect(modeleVide(), 0, 0), v3(1, 0, 0), v3(1, 1, 0)).modele, f = Object.keys(m.racine.faces)[0]!;
    const vide = effacerEntites(m, [f]).modele, r = collerAuMemeEndroit(vide, { source: m, ids: [f], chemin: [] });
    expect(r.issue).toBe("pose");
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(2);
    expect(Object.keys(r.modele.racine.sommets)).toHaveLength(Object.keys(m.racine.sommets).length);
  });

  it("un groupe copié devient unique, l'autre copie ne change pas ; un composant reste partagé", () => {
    const s = scene(), m = copier(s.m, [s.cible], v3(0, 30, 0)).modele, avant = m.racine.occurrences;
    const autre = Object.keys(avant).find((id) => id !== s.cible && avant[id]!.definition === avant[s.cible]!.definition)!;
    const r = collerAuMemeEndroit(m, { source: m, ids: [s.a], chemin: [] }, [s.cible]);
    expect(r.issue).toBe("pose");
    expect(points(r.modele, [], [autre])).toEqual(points(m, [], [autre]));
    expect(Object.keys(contexteDuChemin(r.modele, [autre])!.contexte.occurrences)).toHaveLength(0);
    const c = collerAuMemeEndroit(m, { source: m, ids: [s.a], chemin: [] }, [s.b]);
    expect(c.issue).toBe("pose");
    expect(Object.keys(contexteDuChemin(c.modele, [s.b])!.contexte.occurrences)).toHaveLength(1);
  });

  it("un objet ne se colle pas dans lui-même, et un groupe disparu est dit", () => {
    const s = scene();
    expect(collerAuMemeEndroit(s.m, { source: s.m, ids: [s.b], chemin: [] }, [s.b])).toEqual({ modele: s.m, selection: [], issue: "dans-lui-meme" });
    expect(collerAuMemeEndroit(s.m, { source: s.m, ids: [s.a], chemin: [] }, ["o999"]).issue).toBe("absent");
  });

  it("une copie déplacée depuis garde les coordonnées du moment de la copie", () => {
    const s = scene(), tourne = tourner(s.m, [s.cible], v3(0, 0, 0), v3(0, 0, 1), 1).modele;
    const dedans = contexteDuChemin(s.m, [s.cible])!.contexte, ids = Object.keys(dedans.faces);
    const r = collerAuMemeEndroit(tourne, { source: s.m, ids, chemin: [s.cible] }, [s.cible]);
    expect(r.issue).toBe("pose");
    expect(ecartMax(points(s.m, [s.cible], ids), points(r.modele, [s.cible], r.selection))).toBeLessThan(1e-7);
  });
});
