/** LOD-1 · Contrôle physique d'une paire d'occurrences, en mètres monde. */
import { dalleDeOccurrence, dalleIntacte } from "./dalles.js";
import { topologieIntacte } from "./escaliers-tremies.js";
import { couchesValides, geometrieMurIntacte, murDeOccurrence } from "./murs.js";
import { isolerEscalier } from "./escaliers-f10.js";
import { lireFouleeEscalier, surLigneFoulee, type FouleeEscalier } from "./escaliers-foulee.js";
import { contexte, matriceChemin, type Face, type Id, type Modele } from "./geometrie-libre.js";
import { collisionsEntreObjets, MAX_PAIRES_FACES } from "./intersections-extensions.js";
import { maillageDuSolide } from "./maillage.js";
import { scene } from "./outils/selection.js";
import { distancePointTriangle } from "./references.js";
import { add, cross, dot, len, normalize, scale, sub, TOL, v3, type Vec3 } from "./vecteur.js";

const refus = (motif: string) => ({ ok: false, erreur: "non-evaluee", motif } as const);
const xyz = (p: Vec3) => [p.x,p.y,p.z] as const;
function triangles(m: Modele, racine: Id, id: Id) {
  // Une définition peut être partagée par plusieurs occurrences à des poses distinctes.
  const matrice = matriceChemin(m,racine === id ? [id] : [racine,id]);
  if (!matrice) throw new RangeError("chemin de solide absent");
  const t = maillageDuSolide(m,id,matrice);
  const faces = Object.values(contexte(m,id).faces);
  const point = (i: number) => {
    const k = 3*t.triangles[i]!;
    return v3(t.positions[k]!,t.positions[k+1]!,t.positions[k+2]!);
  };
  return Array.from({ length: t.triangles.length/3 }, (_,i) => {
    const a = point(3*i), b = point(3*i+1), c = point(3*i+2);
    const e = [sub(b,a),sub(c,b),sub(a,c)];
    const face = faces[t.facesParTriangle![i]!]!;
    return { face, a,b,c, e, n: normalize(cross(e[0]!,e[1]!)) };
  });
}
type Triangle = ReturnType<typeof triangles>[number];
const sur = (p: Vec3,t: Triangle) => distancePointTriangle(xyz(p),xyz(t.a),xyz(t.b),xyz(t.c)) <= TOL;

/** Sur un arc monde en double seulement, retrouver la connexité des faces
 * par les arêtes de l’import, indépendamment de leur sens et de leur position. */
function memeCoque(corps: Triangle[], depart: Face, cible: Face) {
  const premiere = new Map<string,Face>();
  const voisines = new Map<Face,Face[]>();
  for (const { face } of corps) {
    if (voisines.has(face)) continue;
    const liste: Face[] = [];
    voisines.set(face,liste);
    for (const boucle of [face.exterieur,...face.trous]) {
      for (const [i,a] of boucle.entries()) {
        const b = boucle[(i+1)%boucle.length]!;
        const cle = JSON.stringify(a < b ? [a,b] : [b,a]);
        const autre = premiere.get(cle);
        if (!autre) premiere.set(cle,face);
        else {
          liste.push(autre);
          voisines.get(autre)!.push(face);
        }
      }
    }
  }
  const vues = new Set([depart]);
  for (const face of vues) {
    if (face === cible) return true;
    for (const voisine of voisines.get(face)!) vues.add(voisine);
  }
  return false;
}

/** maillageDuSolide duplique les sommets par face. Dans une enveloppe
 * orientée chaque arête monde est parcourue une fois dans chaque sens. */
function motifRefusCoques(corps: Triangle[]): string | null {
  const orientation = "orientation incohérente de l’enveloppe";
  const contact = "contact ou intersection entre coques";
  const arcs = new Map<string,number>();
  const cles = corps.map(({ a,b,c }) => {
    const x = xyz(a).join(","), y = xyz(b).join(","), z = xyz(c).join(",");
    return [[x,y],[y,z],[z,x]] as const;
  });
  for (const [i,triangle] of cles.entries()) {
    for (const [x,y] of triangle) {
      const arc = x+"|"+y;
      if (x === y) return orientation;
      const precedent = arcs.get(arc);
      if (precedent !== undefined)
        return memeCoque(corps,corps[precedent]!.face,corps[i]!.face) ? orientation : contact;
      arcs.set(arc,i);
    }
  }
  // Le maillage est réorienté globalement par maillageDuSolide. Vérifier
  // chaque coque connexe indépendamment, avec une origine locale pour le volume.
  const coques: { faces: Triangle[]; positif: boolean; profondeur: number }[] = [];
  const vus = new Set<number>();
  for (const [debut,face] of corps.entries()) {
    if (vus.has(debut)) continue;
    const pile = [debut];
    vus.add(debut);
    const faces: Triangle[] = [];
    let sixVolume = 0;
    while (pile.length) {
      const i = pile.pop()!;
      faces.push(corps[i]!);
      const { a,b,c } = corps[i]!;
      sixVolume += dot(sub(a,face.a),cross(sub(b,face.a),sub(c,face.a)));
      for (const [x,y] of cles[i]!) {
        const voisin = arcs.get(y+"|"+x);
        if (voisin === undefined) return orientation;
        if (!vus.has(voisin)) {
          vus.add(voisin);
          pile.push(voisin);
        }
      }
    }
    if (!Number.isFinite(sixVolume) || sixVolume === 0) return orientation;
    coques.push({ faces, positif: sixVolume > 0, profondeur: 0 });
  }
  // Deux surfaces connexes fermées qui ne se rencontrent pas sont disjointes
  // ou strictement imbriquées. Un point de chacune suffit alors pour les situer.
  let paires = 0;
  for (const [i,a] of coques.entries()) {
    for (let j = 0; j < i; j++) {
      const b = coques[j]!;
      paires += a.faces.length*b.faces.length;
      if (paires > MAX_PAIRES_FACES) return "contrôle tronqué";
      for (const t of a.faces) for (const u of b.faces) {
        if (rencontre(t,u) !== "separes") return contact;
      }
      const ab = position(a.faces[0]!.a,b.faces);
      const ba = position(b.faces[0]!.a,a.faces);
      if (ab === "bord" || ba === "bord") return contact;
      if (ab === "dedans" && ba === "dedans") return orientation;
      if (ab === "dedans") a.profondeur++;
      if (ba === "dedans") b.profondeur++;
    }
  }
  // Le sens alterne à chaque frontière entre matière et vide.
  return coques.every(c => c.positif === (c.profondeur % 2 === 0)) ? null : orientation;
}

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

/** Mesure locale contre le seul obstacle désigné, depuis la foulée relue, sans extrapolation à la volée. */
function echappee(p: Vec3 | undefined, foulee: FouleeEscalier | { ok: false; erreur: "non-evaluee"; motif: string },
  pieds: Triangle[], corps: Triangle[][]) {
  if (!p || !xyz(p).every(Number.isFinite)) return refus("point de mesure absent ou invalide");
  if (!foulee.ok) return refus(foulee.motif);
  if (!surLigneFoulee(foulee,p)) return refus("point hors de la ligne de foulée");
  if (!pieds.some(t => t.n.z > 0 && sur(p,t))) return refus("point hors surface supérieure de l’escalier");
  const etats = corps.map(t => position(p,t));
  if (etats.includes("dedans")) return refus("point dans l’obstacle");
  if (etats.includes("bord")) return refus("point au contact de l’obstacle");
  let hauteurM = Infinity;
  for (const obstacle of corps) for (const t of obstacle) {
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
    let obstacles = [obstacle];
    if (mur?.couches?.length) {
      const groupe = contexte(m,obstacle);
      const couches = Object.values(groupe.occurrences);
      if (!couchesValides(mur.couches,mur.epaisseur) || couches.length !== mur.couches.length ||
          Object.keys(groupe.faces).length || couches.some(c => c.masquee ||
            (c.balise && m.annotations?.balises?.[c.balise]?.visible !== true)))
        return refus("couches du mur absentes, masquées ou incohérentes");
      obstacles = couches.map(c => c.id);
    }
    const faces = scene(m).filter(f => f.genre === "face").filter(f =>
      (f.chemin[0] === obstacle || (f.chemin[0] === escalier && s.solides.includes(f.chemin.at(-1)!))));
    for (const id of [...s.solides,...obstacles]) {
      if (faces.filter(f => f.chemin.at(-1) === id).length !== Object.keys(contexte(m,id).faces).length)
        return refus("géométrie partiellement visible");
    }
    const r = collisionsEntreObjets(faces,f => f.chemin[0] === escalier ? escalier : null,
      f => f.chemin[0] === obstacle ? obstacle : null);
    if (r.tronque) return refus("contrôle tronqué");
    const corps = obstacles.map(id => triangles(m,obstacle,id)), pieces = s.solides.map(id => triangles(s.isole,escalier,id));
    const a = pieces.flat();
    if (a.length*corps.reduce((n,t) => n+t.length,0) > MAX_PAIRES_FACES) return refus("contrôle tronqué");
    if ([...pieces,...corps].some(ts => !ts.length || ts.some(t => !(len(t.n)>0) ||
      ![t.a,t.b,t.c].every(p => xyz(p).every(Number.isFinite))))) return refus("triangulation incomplète");
    for (const solide of [...pieces,...corps]) {
      const motif = motifRefusCoques(solide);
      if (motif) return refus(motif);
    }
    // Les faces mitoyennes des couches ne forment pas une enveloppe unique.
    const etats = r.collisions.length ? ["collision"] : pieces.flatMap(t => corps.map(b => relation(t,b)));
    const etat = etats.includes("collision") ? "collision" : etats.includes("contact") ? "contact" : "separes";
    return { ok: true, escalier, obstacle, etat, traversees: r.collisions, echappee: echappee(point,lireFouleeEscalier(m,escalier),a,corps) } as const;
  } catch {
    return refus("géométrie absente ou non exploitable");
  }
}
