/** LOD-1 · Contrôle physique d'une paire d'occurrences, en mètres monde. */
import { dalleDeOccurrence, dalleIntacte } from "./dalles.js";
import { topologieIntacte } from "./escaliers-tremies.js";
import { geometrieMurIntacte, murDeOccurrence } from "./murs.js";
import { isolerEscalier } from "./escaliers-f10.js";
import { contexte, type Id, type Modele } from "./geometrie-libre.js";
import { collisionsEntreObjets, MAX_PAIRES_FACES } from "./intersections-extensions.js";
import { maillageDuSolide } from "./maillage.js";
import { scene } from "./outils/selection.js";
import { distancePointTriangle } from "./references.js";
import { add, cross, dot, len, normalize, scale, sub, TOL, v3, type Vec3 } from "./vecteur.js";

const refus = (motif: string) => ({ ok: false, erreur: "non-evaluee", motif } as const);
const xyz = (p: Vec3) => [p.x,p.y,p.z] as const;
function triangles(m: Modele, id: Id) {
  const t = maillageDuSolide(m,id);
  const point = (i: number) => {
    const k = 3*t.triangles[i]!;
    return v3(t.positions[k]!,t.positions[k+1]!,t.positions[k+2]!);
  };
  return Array.from({ length: t.triangles.length/3 }, (_,i) => {
    const a = point(3*i), b = point(3*i+1), c = point(3*i+2);
    const e = [sub(b,a),sub(c,b),sub(a,c)];
    return { a,b,c, e, n: normalize(cross(e[0]!,e[1]!)) };
  });
}
type Triangle = ReturnType<typeof triangles>[number];
const sur = (p: Vec3,t: Triangle) => distancePointTriangle(xyz(p),xyz(t.a),xyz(t.b),xyz(t.c)) <= TOL;

// Angle solide signé sur une enveloppe fermée, sans rayon passant par un sommet.
function position(p: Vec3, corps: Triangle[]) {
  let angle = 0;
  for (const t of corps) {
    if (sur(p,t)) return "bord";
    const a = normalize(sub(t.a,p)), b = normalize(sub(t.b,p)), c = normalize(sub(t.c,p));
    angle += 2*Math.atan2(dot(a,cross(b,c)), 1+dot(a,b)+dot(b,c)+dot(c,a));
  }
  return Math.round(Math.abs(angle)/(4*Math.PI)) ? "dedans" : "dehors";
}

// Axes séparateurs, y compris dans le plan commun pour les triangles coplanaires.
function rencontre(a: Triangle,b: Triangle) {
  const commun = len(cross(a.n,b.n)) <= Number.EPSILON*16;
  const axes = commun ? [a.n,...a.e.concat(b.e).map(e => cross(a.n,e))]
    : [a.n,b.n,...a.e.flatMap(e => b.e.map(f => cross(e,f)))];
  let aire = commun && dot(a.n,b.n)>0;
  for (const axe of axes) {
    if (!len(axe)) continue;
    const n = scale(axe,1/len(axe));
    const x = [a.a,a.b,a.c].map(p => dot(n,p)), y = [b.a,b.b,b.c].map(p => dot(n,p));
    const recouvrement = Math.min(Math.max(...x),Math.max(...y))-Math.max(Math.min(...x),Math.min(...y));
    if (recouvrement < -TOL) return "separes";
    if (axe !== a.n && recouvrement <= TOL) aire = false;
  }
  // Deux plages communes de normales sortantes identiques ont de la matière du même côté.
  return aire ? "collision" : "contact";
}

function relation(a: Triangle[], b: Triangle[]) {
  let contact = false;
  for (const [source,cible] of [[a,b],[b,a]] as const) {
    for (const t of source) {
      for (const p of [t.a,t.b,t.c,scale(add(add(t.a,t.b),t.c),1/3)]) {
        const r = position(p,cible);
        if (r === "dedans") return "collision";
        if (r === "bord") contact = true;
      }
    }
  }
  for (const t of a) for (const u of b) {
    const r = rencontre(t,u);
    if (r === "collision") return r;
    if (r === "contact") contact = true;
  }
  return contact ? "contact" : "separes";
}

/** Mesure locale contre le seul obstacle désigné, sans extrapolation à la volée. */
function echappee(p: Vec3 | undefined, pieds: Triangle[], obstacle: Triangle[]) {
  if (!p || !xyz(p).every(Number.isFinite)) return refus("point de mesure absent ou invalide");
  if (!pieds.some(t => t.n.z > 0 && sur(p,t))) return refus("point hors surface supérieure de l’escalier");
  const etat = position(p,obstacle);
  if (etat === "dedans") return refus("point dans l’obstacle");
  if (etat === "bord") return refus("point au contact de l’obstacle");
  let hauteurM = Infinity;
  for (const t of obstacle) {
    if (!t.n.z) continue;
    const h = dot(t.n,sub(t.a,p))/t.n.z;
    if (h>0 && h<hauteurM && sur(v3(p.x,p.y,p.z+h),t)) hauteurM = h;
  }
  return Number.isFinite(hauteurM) ? { ok: true, point: p, hauteurM } as const : refus("aucune face au-dessus du point");
}

export function controlerCollisionEscalier(m: Modele, escalier: Id, obstacle: Id, point?: Vec3) {
  try {
    const s = isolerEscalier(m,escalier);
    if (!s.ok) return s;
    const o = m.racine.occurrences[obstacle];
    if (!o || obstacle === escalier || o.masquee || (o.balise && m.annotations?.balises?.[o.balise]?.visible !== true))
      return refus("obstacle absent, masqué ou confondu avec l’escalier");
    const dalle = dalleDeOccurrence(m,obstacle), mur = murDeOccurrence(m,obstacle);
    if ((dalle && (!dalleIntacte(m,dalle) || !topologieIntacte(m,dalle))) ||
        (mur && !geometrieMurIntacte(m,mur))) return refus("obstacle natif modifié");
    const faces = scene(m).filter(f => f.genre === "face").filter(f =>
      (f.chemin[0] === obstacle || (f.chemin[0] === escalier && s.solides.includes(f.chemin.at(-1)!))));
    for (const id of [...s.solides,obstacle]) {
      if (faces.filter(f => f.chemin.at(-1) === id).length !== Object.keys(contexte(m,id).faces).length)
        return refus("géométrie partiellement visible");
    }
    const r = collisionsEntreObjets(faces,f => f.chemin[0] === escalier ? escalier : null,
      f => f.chemin[0] === obstacle ? obstacle : null);
    if (r.tronque) return refus("contrôle tronqué");
    const b = triangles(m,obstacle), pieces = s.solides.map(id => triangles(s.isole,id));
    const a = pieces.flat();
    if (a.length*b.length > MAX_PAIRES_FACES) return refus("contrôle tronqué");
    if ([...pieces,b].some(ts => !ts.length || ts.some(t => !(len(t.n)>0) ||
      ![t.a,t.b,t.c].every(p => xyz(p).every(Number.isFinite))))) return refus("triangulation incomplète");
    const etats = r.collisions.length ? ["collision"] : pieces.map(t => relation(t,b));
    const etat = etats.includes("collision") ? "collision" : etats.includes("contact") ? "contact" : "separes";
    return { ok: true, escalier, obstacle, etat, traversees: r.collisions, echappee: echappee(point,a,b) } as const;
  } catch {
    return refus("géométrie absente ou non exploitable");
  }
}
