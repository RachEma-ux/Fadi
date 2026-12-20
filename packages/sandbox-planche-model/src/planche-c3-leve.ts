import type { Modele } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";
import { controlerReferences, poserTerrainSite, terrainSiteDe, trianglesDuTerrain } from "./terrain-site.js";
import type { Vec3 } from "./vecteur.js";

/** X et Y du dessin en mètres, altitude absolue dans le système déclaré. */
export interface PointLeve { readonly x: number; readonly y: number; readonly altitude: number }
export interface LeveSite {
  readonly repere: "local";
  readonly source: string;
  readonly systemeVertical: string;
  readonly contour: readonly PointLeve[];
  readonly interieurs: readonly PointLeve[];
}

type Triangle = readonly [Vec3, Vec3, Vec3];
const det = (a: Vec3, b: Vec3, p: Vec3) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const eps = 1e-10;
const aretes = (t: Triangle) => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]] as const;
const dedans = (t: Triangle, p: Vec3) => aretes(t).every(([a, b]) => det(a, b, p) >= -eps);

function simple(c: Vec3[]) {
  for (const [i, a] of c.entries()) {
    const b = c[(i + 1) % c.length]!;
    for (let j = i + 1; j < c.length; j++) {
      if (j === i + 1 || (i === 0 && j === c.length - 1)) continue;
      const u = c[j]!, v = c[(j + 1) % c.length]!;
      if (Math.max(a.x,b.x) < Math.min(u.x,v.x) || Math.max(u.x,v.x) < Math.min(a.x,b.x)
        || Math.max(a.y,b.y) < Math.min(u.y,v.y) || Math.max(u.y,v.y) < Math.min(a.y,b.y)) continue;
      if (det(a,b,u) * det(a,b,v) <= 0 && det(u,v,a) * det(u,v,b) <= 0) return false;
    }
  }
  return true;
}

/** Coupe un polygone convexe par la droite orientée AB. Les intersections
 * gardent l'altitude du plan public, y compris le long du raccord. */
function couper(poly: readonly Vec3[], a: Vec3, b: Vec3) {
  const gauche: Vec3[] = [], droite: Vec3[] = [];
  for (const [i, p] of poly.entries()) {
    const q = poly[(i + 1) % poly.length]!;
    const d = det(a,b,p), e = det(a,b,q);
    if (d >= 0) gauche.push(p);
    if (d <= 0) droite.push(p);
    if (d * e < 0) {
      const k = d / (d - e);
      const v = { x: p.x + k*(q.x-p.x), y: p.y + k*(q.y-p.y), z: p.z + k*(q.z-p.z) };
      gauche.push(v);
      droite.push(v);
    }
  }
  return { gauche, droite };
}

/** Soustraction en XY, sans filtrage par le seul centre du triangle. */
function retirer(t: Triangle, masque: Triangle): Triangle[] {
  if (aretes(masque).some(([a,b]) => t.every(p => det(a,b,p) <= 0))
    || aretes(t).some(([a,b]) => masque.every(p => det(a,b,p) <= 0))) return [t];
  const dehors: Triangle[] = [];
  let reste: readonly Vec3[] = t;
  for (const [a,b] of aretes(masque)) {
    const { gauche, droite } = couper(reste,a,b);
    for (let i = 2; i < droite.length; i++) {
      const morceau: Triangle = [droite[0]!, droite[i-1]!, droite[i]!];
      if (det(...morceau) > eps) dehors.push(morceau);
    }
    reste = gauche;
  }
  return dehors;
}

function cote(publics: Triangle[], p: Vec3) {
  const t = publics.find(t => dedans(t,p));
  if (!t) return null;
  const [a,b,c] = t;
  return (det(b,c,p)*a.z + det(c,a,p)*b.z + det(a,b,p)*c.z) / det(a,b,c);
}

export function fusionnerLeve(m: Modele, leve: LeveSite, nom: string) {
  const site = terrainSiteDe(m);
  if (!site) return { ok: false, erreur: "terrain" } as const;
  const { info } = site;
  if (info.leve) return { ok: false, erreur: "deja-fusionne" } as const;
  if (typeof leve.source !== "string" || !leve.source.trim() || !info.sources?.length || leve.repere !== "local") return { ok: false, erreur: "source" } as const;
  if (!Number.isFinite(info.zero)) return { ok: false, erreur: "zero" } as const;
  if (typeof leve.systemeVertical !== "string") return { ok: false, erreur: "vertical-absent" } as const;
  const erreur = controlerReferences(info.sources, leve.systemeVertical) ?? controlerReferences(info.sources, info.systemeVertical);
  if (erreur) return { ok: false, erreur } as const;
  // Valider avant la soustraction : null et une chaîne vide deviendraient zéro.
  if (!Array.isArray(leve.contour) || !Array.isArray(leve.interieurs)
    || [...leve.contour, ...leve.interieurs].some(p => !Number.isFinite(p?.altitude))) {
    return { ok: false, erreur: "point" } as const;
  }
  const local = (p: PointLeve) => ({ x: p.x, y: p.y, z: p.altitude - info.zero });
  const contour = leve.contour.map(local);
  const points = [...contour, ...leve.interieurs.map(local)];
  const vus = new Set<string>();
  for (const p of points) {
    const cle = p.x + "/" + p.y;
    if (![p.x,p.y,p.z].every(Number.isFinite) || vus.has(cle)) return { ok: false, erreur: "point" } as const;
    vus.add(cle);
  }
  if (contour.length < 3 || !simple(contour)) return { ok: false, erreur: "contour" } as const;
  const indices = triangulerFace(contour, [], { x:0, y:0, z:1 }, { strict:true });
  const masque: Triangle[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const t: Triangle = [contour[indices[i]!]!, contour[indices[i+1]!]!, contour[indices[i+2]!]!];
    if (det(...t) > eps) masque.push(t);
  }
  if (masque.length !== contour.length - 2) return { ok: false, erreur: "contour" } as const;
  let mesures = [...masque];
  for (const p of points.slice(contour.length)) {
    // Un point sur une diagonale interne partage les deux triangles voisins.
    const voisins = mesures.filter(t => dedans(t,p));
    if (!voisins.length || (voisins.length === 1 && aretes(voisins[0]!).some(([a,b]) => det(a,b,p) <= eps)))
      return { ok: false, erreur: "hors-contour" } as const;
    mesures = mesures.filter(t => !voisins.includes(t));
    for (const t of voisins) for (const [a,b] of aretes(t)) if (det(a,b,p) > eps) mesures.push([a,b,p]);
  }
  const publics = trianglesDuTerrain(m, site.occurrence).map(([a,b,c]): Triangle => det(a,b,c) < 0 ? [a,c,b] : [a,b,c]).filter(t => det(...t) > eps);
  const ecarts = points.map(p => {
    const z = cote(publics,p);
    return { altitudePublique: z === null ? null : z + info.zero, ecart: z === null ? null : p.z - z };
  });
  let dehors = publics;
  for (const t of masque) dehors = dehors.flatMap(f => retirer(f,t));
  // Le lecteur d'altitude parcourt les faces dans l'ordre : le levé gagne au bord.
  const faces = [...mesures, ...dehors].map(t => [[...t]]);
  const { cotes, pasCotes, ...chargement } = info;
  const pose = poserTerrainSite(m, faces, { ...chargement, leve, trianglesLeve: mesures.length, triangles: faces.length }, nom);
  // Une soudure peut supprimer une face et décaler les indices de provenance.
  // Ne jamais publier le préfixe du levé sur une triangulation différente.
  const posees=trianglesDuTerrain(pose.modele,pose.occurrence);
  // Les chutes de découpe du terrain public sont après ce préfixe. Leur
  // disparition à la soudure ne déplace donc aucune face du levé.
  const alteree=mesures.some((triangle,i)=>triangle.some((p,j)=>{
    const q=posees[i]?.[j];
    return !q || q.x!==p.x || q.y!==p.y || q.z!==p.z;
  }));
  if (alteree) return {ok:false,erreur:"triangulation"} as const;
  return { ok: true, ...pose, ecarts } as const;
}
