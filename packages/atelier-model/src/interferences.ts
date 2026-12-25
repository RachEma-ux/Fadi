/**
 * Contrôle d'interférence (D-124, DA-03-12) : deux corps qui occupent le même volume. Un corps est un prisme vertical
 * (empreinte en plan, trous compris, et étendue en altitude) : solide fermé (ou chemin épaissi, une boîte par
 * segment), poteau, mur (hauteur renseignée), dalle. Paires contrôlées : un solide contre tout corps, un poteau contre
 * un poteau — les rencontres voulues par construction (murs entre eux et avec les dalles, poteau noyé dans un mur)
 * ne sont pas signalées. Volume commun = aire commune en plan × hauteur commune ; au-dessous de 1 dm³ il est ignoré.
 * Un objet en pente n'est pas évalué : `objetsEnPenteNonEvalues` le nomme.
 * Un corps dont la hauteur n'est pas renseignée n'est pas évalué (jamais une hauteur supposée). Rien n'est corrigé.
 * Contrôle à la demande (bouton « Contrôler les interférences ») : des corps génériques se recouvrent souvent à dessein
 * (rampes en gradins, garde-corps posés), ce ne sont donc pas des collisions d'architecture permanentes.
 */
import { altitudesSommets } from "./altitudes-sommets.js";
import { anneauRetombee, etendueDalle } from "./dalles.js";
import { aireSignee, cross, normalise, perp, polygoneMur, polygoneMurCourbe, sub, type Vec } from "./geometrie.js";
import type { ModeleAtelier, OccurrenceQuelconque } from "./modele.js";
import { etendueMur, maillageObjet, trianguler } from "./projection/maillage.js";
import { CLASSES } from "./ontologie.js";
import { contoursArchitecture } from "./blocs-places.js";
import { empriseMaillage, positionsPosees3 } from "./ontologies/mechanical/geometrie.js";
import { empriseXY, maillagePoutre } from "./ontologies/structure/geometrie.js";
import { delaunay } from "./geometrie-3d.js";

export interface Corps {
  objetId: string;
  classe: OccurrenceQuelconque["classe"];
  niveauId: string | null;
  contour: Vec[];
  trous: Vec[][];
  z0: number;
  z1: number;
}

export interface Interference {
  objets: [string, string];
  niveauId: string | null;
  volume: number;
}

const VOLUME_MIN = 0.001;

function altitude(etat: ModeleAtelier, niveauId: string | null): number {
  return niveauId ? (etat.niveaux[niveauId]?.elevation ?? 0) : 0;
}

/** Étendue d'un solide dont les altitudes par sommet sont toutes égales (un palier) : c'est un prisme droit ; `null` sinon. */
function etenduePlate(o: Extract<OccurrenceQuelconque, { classe: "solide" }>): { bas: number; haut: number } | null {
  const a = altitudesSommets(o);
  if (a === null || a === "non-evaluees") return null;
  const plat = (zs: readonly number[]) => Math.max(...zs) - Math.min(...zs) < 1e-6;
  return plat(a.bas) && plat(a.haut) ? { bas: a.bas[0]!, haut: a.haut[0]! } : null;
}

/** Objet en pente (faces ou base inclinées) : aucun prisme vertical ne le représente, le contrôle ne l'évalue donc pas. */
function enPente(o: OccurrenceQuelconque): boolean {
  switch (o.classe) {
    case "solide": {
      const p = o.params;
      return !!p.hauteur?.value && ((altitudesSommets(o) !== null && !etenduePlate(o)) || (p.ferme && !!(p.depouille || p.inclinaison || p.profilVertical))); // PL2-014, D-148
    }
    case "dalle":
      return !!o.params.pente; // D-140
    case "poutre":
      return Math.abs(o.params.za - o.params.zb) > 1e-9; // P2-3
    case "toiture":
      return !!o.params.pente?.value;
    default:
      return false;
  }
}

/** Objets en pente que le contrôle laisse de côté, triés : à dire avec le résultat, une liste courte ne vaut pas « tout va bien ». */
export function objetsEnPenteNonEvalues(etat: ModeleAtelier): string[] {
  return (Object.values(etat.objets) as OccurrenceQuelconque[]).filter(enPente).map((o) => o.id).sort();
}

/** Corps prismatiques d'un objet (vide si l'objet n'a pas de volume évaluable). */
export function corpsDe(etat: ModeleAtelier, o: OccurrenceQuelconque): Corps[] {
  const z = altitude(etat, o.niveauId);
  if (enPente(o)) return [];
  const c = (contour: Vec[], trous: Vec[][], z0: number, z1: number): Corps => ({ objetId: o.id, classe: o.classe, niveauId: o.niveauId, contour, trous, z0, z1 });
  switch (o.classe) {
    case "solide": {
      const h = o.params.hauteur?.value;
      if (!h) return [];
      const plat = etenduePlate(o);
      if (plat) return [c(o.params.contour, [], z + plat.bas, z + plat.haut)];
      const z0 = z + o.params.decalageBase.value;
      if (o.params.ferme) return [c(o.params.contour, o.params.trous, z0, z0 + h)];
      const ep = o.params.epaisseur?.value;
      if (!ep) return [];
      const out: Corps[] = [];
      for (let k = 0; k + 1 < o.params.contour.length; k++) {
        const a = o.params.contour[k]!;
        const b = o.params.contour[k + 1]!;
        const u = normalise(sub(b, a));
        const n = perp(u);
        const q = (p: Vec, s: number) => ({ x: p.x + n.x * s, y: p.y + n.y * s });
        out.push(c([q(a, -ep / 2), q(b, -ep / 2), q(b, ep / 2), q(a, ep / 2)], [], z0, z0 + h));
      }
      return out;
    }
    case "poteau": {
      const h = o.params.hauteur?.value;
      if (!h) return [];
      // Section selon la forme (D-139).
      const s = contoursArchitecture("poteau", o.params as unknown as Record<string, unknown>);
      return s ? [c(s.contour, [], z, z + h)] : [];
    }
    case "mur": {
      const e = etendueMur(etat, o);
      if (!e) return [];
      const poly = o.params.renflement ? polygoneMurCourbe(o.params.a, o.params.b, o.params.epaisseur.value, o.params.alignement, o.params.renflement) : polygoneMur(o.params.a, o.params.b, o.params.epaisseur.value, o.params.alignement);
      return [c(poly, [], e[0], e[1])];
    }
    case "dalle": {
      // Sens de l'épaisseur et retombée de rive (D-144).
      const e = etendueDalle(o.params);
      const r = anneauRetombee(o.params);
      return [c(o.params.contour, o.params.trous, z + e.bas, z + e.haut), ...(r && o.params.retombee ? [c(r.contour, [r.interieur], z + e.bas - o.params.retombee.hauteur.value, z + e.bas)] : [])];
    }
    case "piece-mecanique": {
      // Pièce mécanique (P2-2) : prisme de son emprise convexe entre les z extrêmes du maillage posé (déclaré : enveloppe,
      // pas la forme exacte) ; contrôlée contre tout corps du bâtiment.
      if (o.params.emprise.length < 3) return [];
      const asm = o.params.assemblageId ? etat.objets[o.params.assemblageId] : undefined;
      const repere = asm && asm.classe === "assemblage" ? { position: asm.params.position, angleDeg: asm.params.angle.value, z: asm.params.z } : null;
      const e = empriseMaillage(positionsPosees3(o.params.maillage, o.params.pose, repere));
      return [c(o.params.emprise, [], z + e.z0, z + e.z1)];
    }
    case "plaque":
      return [c(o.params.contour, o.params.trous, z + o.params.z, z + o.params.z + o.params.epaisseur.value)];
    case "poutre": {
      // Élément horizontal (P2-3) : boîte de son emprise en plan entre ses z extrêmes.
      const m = maillagePoutre(o.params);
      if (!m.indices.length) return [];
      let z0 = Infinity, z1 = -Infinity;
      for (let i = 2; i < m.positions.length; i += 3) { z0 = Math.min(z0, m.positions[i]!); z1 = Math.max(z1, m.positions[i]!); }
      return [c(empriseXY(m), [], z + z0, z + z1)];
    }
    // Coordination entre ontologies (P2-6, cahier P2 §4) : tout objet d'une ontologie activable ou du bâtiment P2 qui a
    // un maillage devient un corps par son emprise convexe entre ses z extrêmes (déclaré : enveloppe, pas la forme).
    case "segment-reseau":
    case "raccord-reseau":
    case "vanne":
    case "equipement-reseau":
    case "element-bois":
    case "panneau-clt":
    case "tole":
    case "plafond":
    case "coque":
    case "rampe":
    case "echelle":
    case "mur-rideau":
    case "installation-chantier":
    case "surface-libre":
    case "support-reseau":
    case "assemblage-structurel":
    case "armature":
    case "assemblage-bois": {
      // Toute classe maillée des ontologies activables ou du bâtiment P2 (relecture Codex #99) ; une surface libre ouverte
      // n'a pas d'épaisseur : aucun corps (dit par z1 − z0).
      const m = maillageObjet(etat, o);
      if (!m || !m.indices.length) return [];
      const e = empriseMaillage(m.positions);
      return e.emprise.length >= 3 && e.z1 - e.z0 > 1e-9 ? [c(e.emprise, [], e.z0, e.z1)] : [];
    }
    case "terrain": {
      // Un terrain d'épaisseur nulle est une surface : aucun corps. Épais, il est la couche sous sa surface : un prisme par
      // triangle du semis (z haut du triangle → z bas − épaisseur), jamais l'enveloppe entre ses z extrêmes (un terrain en
      // pente ne « contient » pas ce qui est au-dessus de sa surface).
      const ep = o.params.epaisseur.value;
      if (!(ep > 1e-9) || o.params.points.length < 3) return [];
      const pts = o.params.points;
      return delaunay(pts).map(([i, j, k]) => {
        const zs = [pts[i]!.z, pts[j]!.z, pts[k]!.z];
        return c([{ x: pts[i]!.x, y: pts[i]!.y }, { x: pts[j]!.x, y: pts[j]!.y }, { x: pts[k]!.x, y: pts[k]!.y }], [], z + Math.min(...zs) - ep, z + Math.max(...zs));
      });
    }
    default:
      return [];
  }
}

/** Ontologie d'une classe de corps (socle architecture et structure réduite confondus en « bâtiment »). */
export function familleCorps(classe: OccurrenceQuelconque["classe"]): string {
  const o = CLASSES[classe].ontologie;
  return o === "building.architecture" || o === "building.structure" || o === "drawing" ? "batiment" : o;
}

/** Les deux corps sont-ils d'ontologies différentes (coordination P2-6) ? Le bâtiment face à un réseau, une structure, du bois… */
export const ontologiesDifferentes = (a: Corps, b: Corps): boolean => familleCorps(a.classe) !== familleCorps(b.classe);

/** Découpe d'un polygone par un triangle (fenêtre convexe), Sutherland–Hodgman. */
function couperTriangle(poly: readonly Vec[], tri: readonly [Vec, Vec, Vec]): Vec[] {
  const sens = Math.sign(cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]))) || 1;
  let out: Vec[] = [...poly];
  for (let k = 0; k < 3 && out.length; k++) {
    const a = tri[k]!;
    const b = tri[(k + 1) % 3]!;
    const f = (p: Vec) => sens * cross(sub(b, a), sub(p, a));
    const entree = out;
    out = [];
    for (let i = 0; i < entree.length; i++) {
      const p = entree[i]!;
      const q = entree[(i + 1) % entree.length]!;
      const fp = f(p);
      const fq = f(q);
      if (fp >= 0) out.push(p);
      if ((fp >= 0) !== (fq >= 0)) {
        const t = fp / (fp - fq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return out;
}

/** Aire commune de deux polygones simples (le second découpé en triangles). */
export function aireCommune(p: readonly Vec[], q: readonly Vec[]): number {
  if (p.length < 3 || q.length < 3) return 0;
  const idx = trianguler(q);
  let a = 0;
  for (let k = 0; k + 2 < idx.length; k += 3) {
    const tri: [Vec, Vec, Vec] = [q[idx[k]!]!, q[idx[k + 1]!]!, q[idx[k + 2]!]!];
    const r = couperTriangle(p, tri);
    if (r.length >= 3) a += Math.abs(aireSignee(r));
  }
  return a;
}

/** Aire commune de deux empreintes à trous (inclusion-exclusion, trous intérieurs et disjoints). */
function aireCommuneTrous(a: Corps, b: Corps): number {
  let s = aireCommune(a.contour, b.contour);
  for (const h of a.trous) s -= aireCommune(h, b.contour);
  for (const h of b.trous) s -= aireCommune(a.contour, h);
  for (const h of a.trous) for (const g of b.trous) s += aireCommune(h, g);
  return Math.max(0, s);
}

const boite = (c: Corps) => {
  const xs = c.contour.map((p) => p.x);
  const ys = c.contour.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

/** Interférences du modèle, triées (paires d'identifiants dans l'ordre alphabétique). */
export function interferences(etat: ModeleAtelier, options: { niveauId?: string | null } = {}): Interference[] {
  const corps = (Object.values(etat.objets) as OccurrenceQuelconque[]).filter((o) => !options.niveauId || o.niveauId === options.niveauId).flatMap((o) => corpsDe(etat, o));
  const boites = corps.map(boite);
  const parPaire = new Map<string, Interference>();
  for (let i = 0; i < corps.length; i++) {
    for (let j = i + 1; j < corps.length; j++) {
      const a = corps[i]!;
      const b = corps[j]!;
      if (a.objetId === b.objetId) continue;
      const controlee = a.classe === "solide" || b.classe === "solide" || (a.classe === "poteau" && b.classe === "poteau") || a.classe === "piece-mecanique" || b.classe === "piece-mecanique" || ontologiesDifferentes(a, b);
      if (!controlee) continue;
      const dz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
      if (dz <= 1e-6) continue;
      const ba = boites[i]!;
      const bb = boites[j]!;
      if (ba.x1 <= bb.x0 || bb.x1 <= ba.x0 || ba.y1 <= bb.y0 || bb.y1 <= ba.y0) continue;
      const v = aireCommuneTrous(a, b) * dz;
      if (v <= 0) continue;
      const [u, w] = a.objetId < b.objetId ? [a, b] : [b, a];
      const cle = `${u.objetId}|${w.objetId}`;
      const prec = parPaire.get(cle);
      parPaire.set(cle, { objets: [u.objetId, w.objetId], niveauId: u.niveauId ?? w.niveauId, volume: (prec?.volume ?? 0) + v });
    }
  }
  return [...parPaire.values()].filter((x) => x.volume >= VOLUME_MIN).sort((x, y) => (x.objets[0] < y.objets[0] ? -1 : x.objets[0] > y.objets[0] ? 1 : x.objets[1] < y.objets[1] ? -1 : 1));
}
