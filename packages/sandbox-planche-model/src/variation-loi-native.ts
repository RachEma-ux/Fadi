import {
  appliquer, appliquerVariationOccurrences, contexte, echelle, modifierAnnotations, positionsFace,
  pousserTirerFaces, rotation, transformer, translation, type Modele,
} from "./geometrie-libre.js";
import { peutVarierDansVariante, preparerOccurrencesPourVariation } from "./variation-localisee.js";
import { varierParLoi, type LoiImage, type LoiVariation } from "./variation.js";
import { estOriginalFond, type OriginalFond } from "./fonds.js";
import type { Vec3 } from "./vecteur.js";

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const Z = v(0, 0, 1);
const zero = v(0, 0, 0);
const projeter = (p: Vec3, axe: Vec3) => p.x * axe.x + p.y * axe.y + p.z * axe.z;
const positionMoyenne = (ps: readonly Vec3[]) => v(
  ps.reduce((s, p) => s + p.x, 0) / ps.length,
  ps.reduce((s, p) => s + p.y, 0) / ps.length,
  ps.reduce((s, p) => s + p.z, 0) / ps.length,
);
export type EffetLoi = "echelle" | "rotation" | "dx" | "dy" | "dz" | "pousser";
export type SourceLoi = Exclude<LoiVariation, LoiImage> | {
  readonly loi: LoiImage;
  readonly u: Vec3;
  readonly haut: Vec3;
};
export type RefusLoi = "selection" | "bornes" | "variante" | "loi" | "geometrie";
type Marque = { readonly position: Vec3 };
const decalage = (effet: EffetLoi, mesure: number) => effet === "dx" ? v(mesure, 0, 0) : effet === "dy" ? v(0, mesure, 0) : effet === "dz" ? v(0, 0, mesure) : zero;
const erreur = (raison: RefusLoi, detail?: string) => ({ ok: false, raison, detail } as const);

/** Prépare sans modifier le modèle courant ; l'hôte n'enregistre que le candidat confirmé. */
export function proposerLoiNative(modele: Modele, ids: readonly string[], source: SourceLoi, effet: EffetLoi, min: number, max: number, dans?: string) {
  const c = contexte(modele, dans);
  const tous = [...new Set(ids)].sort();
  const faces = tous.every((id) => !!c.faces[id] && !c.faces[id]!.masquee);
  const objets = tous.every((id) => {
    const o = c.occurrences[id];
    return o && !o.masquee && !o.verrouille && !o.copieDe;
  });
  if (!tous.length || tous.length > 2000 || tous.length !== ids.length || (!faces && !objets) || (effet === "pousser" && !faces)) return erreur("selection");
  if (![min, max].every(Number.isFinite) || min > max || (effet === "echelle" && min <= 0)) return erreur("bornes");
  if (faces && !peutVarierDansVariante(modele, tous, "varier", dans)) return erreur("variante");
  const positions = tous.map((id) => faces ? positionMoyenne(positionsFace(c, c.faces[id]!).exterieur) : appliquer(c.occurrences[id]!.transformation, zero));
  // Deux transformations différentes d'un même sommet ne peuvent pas se superposer.
  if (faces) {
    const vus = new Set<string>();
    for (const id of tous) {
      const f = c.faces[id]!;
      for (const sommet of new Set([...f.exterieur, ...f.trous.flat()])) {
        if (vus.has(sommet)) return erreur("geometrie");
        vus.add(sommet);
      }
    }
  }
  if (positions.some((p) => ![p.x, p.y, p.z].every(Number.isFinite))) return erreur("geometrie");
  let valeurs: number[];
  try {
    valeurs = "loi" in source
      ? varierParLoi(source.loi, positions.map((p) => v(projeter(p, source.u), projeter(p, source.haut), 0)), min, max)
      : varierParLoi(source, positions, min, max);
  } catch (e) {
    return erreur("loi", e instanceof Error ? e.message : undefined);
  }
  if (!valeurs.every(Number.isFinite)) return erreur("bornes");
  const change = (mesure: number) => effet === "echelle" ? mesure !== 1 : mesure !== 0;
  const changes = tous.flatMap((id, i) => change(valeurs[i]!) ? [{ id, pivot: positions[i]!, mesure: valeurs[i]! }] : []);
  const options = dans ? { dans } : {};
  try {
    const marques: Marque[] = [];
    if (faces) {
      let apres = modele;
      for (const { id, pivot, mesure } of changes) {
        const f = contexte(apres, dans).faces[id];
        if (!f) return erreur("geometrie");
        let d = decalage(effet, mesure);
        if (effet === "pousser") {
          apres = pousserTirerFaces(apres, [id], mesure, options).modele;
          d = v(f.normale.x * mesure, f.normale.y * mesure, f.normale.z * mesure);
        } else {
          const M = effet === "echelle" ? echelle(pivot, v(mesure, mesure, mesure))
            : effet === "rotation" ? rotation(pivot, Z, mesure * Math.PI / 180) : translation(d);
          apres = transformer(apres, [id], M, options).modele;
        }
        marques.push({ position: v(pivot.x + d.x, pivot.y + d.y, pivot.z + d.z) });
      }
      return { ok: true, apres, marques, valeurs, selection: tous.filter((id) => !!contexte(apres, dans).faces[id]) } as const;
    }
    if (!changes.length) return { ok: true, apres: modele, marques, valeurs, selection: tous } as const;
    const base = preparerOccurrencesPourVariation(modele, changes.map((e) => e.id), dans);
    if (!base) return erreur("variante");
    const apres = appliquerVariationOccurrences(base.modele, changes.map(({ id, mesure }) => ({
      id: base.associer(id), translation: decalage(effet, mesure),
      angle: effet === "rotation" ? mesure : 0, echelle: effet === "echelle" ? mesure : 1,
    })), [], options).modele;
    const nouveau = contexte(apres, dans);
    return { ok: true, apres, valeurs, selection: tous.map(base.associer), marques: changes.map(({ id }) => ({ position: appliquer(nouveau.occurrences[base.associer(id)]!.transformation, zero) })) } as const;
  } catch (e) {
    return erreur("geometrie", e instanceof Error ? e.message : undefined);
  }
}

/** Lie au document un original privé, sans ajouter de géométrie ou de copie des pixels. */
export function joindreImageVariation(m: Modele, original: OriginalFond): Modele {
  if (!estOriginalFond(original)) throw new RangeError("Original de variation invalide.");
  if (m.annotations?.imagesVariation?.[original.id]?.empreinte === original.empreinte) return m;
  return modifierAnnotations(m, (a) => { a.imagesVariation[original.id] = original; }).modele;
}

export interface PlanImageVariation {
  readonly origine: Vec3;
  readonly u: Vec3;
  readonly haut: Vec3;
  readonly normale: Vec3;
}
const moins = (a: Vec3, b: Vec3) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const produit = (a: Vec3, b: Vec3) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const unitaire = (n: Vec3): Vec3 => {
  const l = Math.hypot(n.x, n.y, n.z);
  return l ? v(n.x / l, n.y / l, n.z / l) : zero;
};
/** Plan d’une face coplanaire, ou des points d’insertion coplanaires. Le plan XY local est explicite si les points ne déterminent pas un plan. */
export function planLoiNative(modele: Modele, ids: readonly string[], dans?: string): PlanImageVariation | null {
  const c = contexte(modele, dans);
  const ordre = [...new Set(ids)].sort();
  if (!ordre.length) return null;
  if (ordre.every((id) => !!c.faces[id])) {
    const f = c.faces[ordre[0]!]!;
    const pts = positionsFace(c, f).exterieur;
    const origine = pts[0];
    if (!origine) return null;
    const n = unitaire(f.normale);
    const u = pts.slice(1).map((p) => unitaire(moins(p, origine))).find((p) => Math.hypot(p.x, p.y, p.z) > 0);
    if (!u || !Math.hypot(n.x, n.y, n.z) || ordre.some((id) =>
      positionsFace(c, c.faces[id]!).exterieur.some((p) => Math.abs(projeter(moins(p, origine), n)) > 1e-6),
    )) return null;
    return { origine, u, haut: unitaire(produit(n, u)), normale: n };
  }
  if (!ordre.every((id) => !!c.occurrences[id])) return null;
  const [origine, ...autres] = ordre.map((id) => appliquer(c.occurrences[id]!.transformation, zero));
  if (!origine) return null;
  const rayons = autres.map((p) => moins(p, origine));
  const norme = (p: Vec3) => Math.hypot(p.x, p.y, p.z);
  const premier = rayons.find((p) => norme(p) > 1e-6);
  const brut = premier && rayons.map((p) => produit(premier, p)).find((p) => norme(p) > 1e-6 * norme(premier));
  if (!premier || !brut) return { origine, u: v(1, 0, 0), haut: v(0, 1, 0), normale: Z };
  const normale = unitaire(brut);
  if (rayons.some((p) => Math.abs(projeter(p, normale)) > 1e-6)) return null;
  const u = unitaire(premier);
  return { origine, u, haut: unitaire(produit(normale, u)), normale };
}

export function projectionLoiImage(plan: PlanImageVariation, pixels: Pick<LoiImage, "largeur" | "hauteur" | "gris">, taille: readonly [number, number]) {
  const { origine: o, u, haut } = plan;
  const coin = v(projeter(o, u), projeter(o, haut), 0);
  const pt = (a: number, b: number) => v(o.x + a*u.x + b*haut.x, o.y + a*u.y + b*haut.y, o.z + a*u.z + b*haut.z);
  const [l, h] = taille;
  return { source: { loi: { genre: "image", ...pixels, coin, taille }, u, haut } satisfies SourceLoi,
    contour: [pt(0, 0), pt(l, 0), pt(l, h), pt(0, h), pt(0, 0)] };
}

/** Géométrie témoin du candidat, en coordonnées locales ; budget d'affichage, pas une limite du calcul. */
export function tracerApercuLoi(modele: Modele, ids: readonly string[], dans?: string): readonly (readonly Vec3[])[] {
  const c = contexte(modele, dans);
  const lignes: Vec3[][] = [];
  for (const id of ids) {
    const f = c.faces[id];
    if (f) {
      const { exterieur, trous } = positionsFace(c, f);
      for (const b of [exterieur, ...trous]) if (b[0]) lignes.push([...b, b[0]]);
    } else {
      const o = c.occurrences[id];
      const def = o && modele.definitions[o.definition];
      if (!o || !def) continue;
      const ctx = def.contenu;
      for (const a of Object.values(ctx.aretes)) {
        const A = ctx.sommets[a.a], B = ctx.sommets[a.b];
        if (A && B) lignes.push([appliquer(o.transformation, A.position), appliquer(o.transformation, B.position)]);
        if (lignes.length >= 4000) return lignes;
      }
    }
    if (lignes.length >= 4000) return lignes;
  }
  return lignes;
}
