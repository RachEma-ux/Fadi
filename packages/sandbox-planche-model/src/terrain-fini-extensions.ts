/**
 * Site (F09.5) : projection en coordonnées du dessin et relèvement strictement vertical d'un terrain fini.
 * L'hôte garde la référence du modèle pendant l'aperçu. Aucune création de groupe, d'arête ou de face n'est autorisée.
 */
import { appliquer, deplacerSommets, inverserMatrice, type Id, type Modele } from "./geometrie-libre.js";
import { v3, type Vec3 } from "./vecteur.js";

const MAX_SOMMETS = 20_000;
const MAX_FACES = 20_000;
const LIMITE_METRES = 1_000_000;
type Point = readonly [number, number, number];
export type MotifPinceau = "contexte" | "absent" | "verrouille" | "invisible" | "indisponible" | "geometrie" | "trop" | "perime" | "positions" | "connectivite";
type Refus = { readonly motif: MotifPinceau };
type Terrain = { readonly id: Id; readonly sommets: readonly { readonly id: Id; readonly point: Point }[]; readonly faces: readonly (readonly (readonly Id[])[])[] };
const triplet = (p: Vec3): Point => [p.x, p.y, p.z];
const coordonneeValide = (x: number): boolean => Number.isFinite(x) && Math.abs(x) <= LIMITE_METRES;

/** Une seule occurrence non partagée, sur la racine, avec une véritable source naturelle identifiée. */
export function lireTerrainFiniPinceau(m: Modele, id: Id, dans: Id | undefined): Terrain | Refus {
  if (dans) return { motif: "contexte" };
  const o = m.racine.occurrences[id];
  if (!o) return { motif: "absent" };
  const baliseVerrouillee = (b: Id | undefined): boolean => !!b && m.annotations?.balises?.[b]?.verrouillee === true;
  // Un objet verrouillé, ou classé dans une balise verrouillée, n'est ni lu ni relevé (lecture et application).
  if (o.verrouille || baliseVerrouillee(o.balise)) return { motif: "verrouille" };
  if (o.masquee || (o.balise && m.annotations?.balises?.[o.balise]?.visible === false)) return { motif: "invisible" };
  const marque = o.donnees?.site?.["terrain-fini"];
  const source = typeof marque === "object" && marque !== null && "source" in marque ? marque.source : null;
  if (typeof source !== "string" || source === id || !m.racine.occurrences[source]?.donnees?.site?.["terrain"] || o.donnees?.site?.["terrain"]) return { motif: "absent" };
  const d = m.definitions[o.definition];
  if (!d || d.genre !== "groupe") return { motif: "absent" };
  // Éditer le contenu d'une définition partagée modifierait une autre occurrence : refus, sans copie implicite.
  if (Object.values(m.racine.occurrences).some((x) => x.id !== id && x.definition === d.id)
    || Object.values(m.definitions).some((x) => Object.values(x.contenu.occurrences).some((k) => k.definition === d.id))) return { motif: "indisponible" };
  const c = d.contenu;
  const faces = Object.values(c.faces);
  if (faces.some((f) => baliseVerrouillee(f.balise))) return { motif: "verrouille" };
  const sommets = Object.values(c.sommets);
  if (faces.length > MAX_FACES || sommets.length > MAX_SOMMETS) return { motif: "trop" };
  if (!faces.length || Object.keys(c.occurrences).length || Object.keys(c.courbes).length || !inverserMatrice(o.transformation)
    || faces.some((f) => f.masquee || f.exterieur.length < 3)) return { motif: "geometrie" };
  const ids = new Set(faces.flatMap((f) => [f.exterieur, ...f.trous].flat()));
  // Les sommets sans face et les arêtes indépendantes ne sont pas un terrain et ne sont jamais relevés.
  const monde = sommets.filter((s) => ids.has(s.id)).map((s) => ({ id: s.id, point: triplet(appliquer(o.transformation, s.position)) }));
  if (monde.length !== ids.size || monde.some(({ point }) => !point.every(coordonneeValide))) return { motif: "geometrie" };
  return { id, sommets: monde, faces: faces.map((f) => [f.exterieur, ...f.trous]) };
}

export function releverTerrainFiniPinceau(m: Modele, t: Terrain, valeurs: unknown) {
  if (!Array.isArray(valeurs) || !valeurs.length || valeurs.length > t.sommets.length) return { motif: "positions" } as const;
  const o = m.racine.occurrences[t.id]!;
  const d = m.definitions[o.definition]!;
  const inverse = inverserMatrice(o.transformation)!;
  const monde = new Map(t.sommets.map((s) => [s.id, s.point] as const));
  const positions = new Map<Id, Vec3>();
  for (const l of valeurs as unknown[]) {
    if (!Array.isArray(l) || l.length !== 2 || typeof l[0] !== "string" || typeof l[1] !== "number" || !coordonneeValide(l[1])) return { motif: "positions" } as const;
    const p = monde.get(l[0]);
    if (!p || positions.has(l[0])) return { motif: "positions" } as const;
    const nouveau = appliquer(inverse, v3(p[0], p[1], l[1]));
    if (!coordonneeValide(nouveau.x) || !coordonneeValide(nouveau.y) || !coordonneeValide(nouveau.z)) return { motif: "positions" } as const;
    positions.set(l[0], nouveau);
  }
  try {
    const r = deplacerSommets(m, positions, { dans: t.id });
    if (!r.extra.deplaces) return { motif: "positions" } as const;
    if (r.extra.pliees || r.rapport.crees.length || r.rapport.supprimes.length) return { motif: "connectivite" } as const;
    const apres = r.modele.definitions[d.id]?.contenu;
    if (!apres || Object.values(d.contenu.faces).some((f) => {
      const g = apres.faces[f.id];
      return !g || g.exterieur.join("\0") !== f.exterieur.join("\0") || JSON.stringify(g.trous) !== JSON.stringify(f.trous);
    }) || Object.values(d.contenu.aretes).some((a) => apres.aretes[a.id]?.a !== a.a || apres.aretes[a.id]?.b !== a.b)) return { motif: "connectivite" } as const;
    return { retour: r };
  } catch {
    return { motif: "connectivite" } as const;
  }
}
