/** F10 lot 3 : matérialiser la section fermée d'un plan de coupe, sans modifier son poché ni son dessin source. */
import {
  creerGroupeDepuisFaces, ecrireRacineEtAnnotations, type Id, type Modele, type Occurrence,
} from "./geometrie-libre.js";
import { CLE_FACES_COUPE, sourceFacesCoupe, type CleGroupe } from "./reference-faces-coupe.js";
export { sourceFacesCoupe } from "./reference-faces-coupe.js";
import { lireGrilleLiee, poserGrilleNiveauxFacesCoupe } from "./grille-niveaux-faces.js";
import { sectionsDeCoupe } from "./plan-vectoriel.js";
import { cross, dot, len, normalize, sub, v3, type Vec3 } from "./vecteur.js";

type Erreur = "plan" | "deja-cree" | "sans-groupe" | "section-vide" | "section-ouverte" | "topologie" | "limite" | "grille";
export type ResultatFacesCoupe =
  | { readonly ok: false; readonly erreur: Erreur; readonly modele: Modele }
  | { readonly ok: true; readonly modele: Modele; readonly occurrence: Id; readonly faces: number };
type P = { x: number; y: number };
type Boucle = { monde: Vec3[]; pts: P[]; aire: number; materiau: Id | null; parent: number; profondeur: number };
const TOL = 1e-7;
const LIMITE_BOUCLES = 256;
const LIMITE_SOMMETS = 4096;

export function groupesFacesCoupe(m: Modele, planId: Id): readonly Occurrence[] {
  return Object.values(m.racine.occurrences).filter((o) => sourceFacesCoupe(o)?.planId === planId);
}

function aire(p: readonly P[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const x = p[i]!, y = p[(i + 1) % p.length]!;
    a += x.x * y.y - x.y * y.x;
  }
  return a / 2;
}
function dans(p: P, boucle: readonly P[]): boolean {
  let r = false;
  for (let i = 0, j = boucle.length - 1; i < boucle.length; j = i++) {
    const a = boucle[i]!, b = boucle[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}
function contact(a: P, b: P, c: P, d: P): boolean {
  if (Math.min(a.x, b.x) > Math.max(c.x, d.x) + TOL || Math.min(c.x, d.x) > Math.max(a.x, b.x) + TOL ||
      Math.min(a.y, b.y) > Math.max(c.y, d.y) + TOL || Math.min(c.y, d.y) > Math.max(a.y, b.y) + TOL) return false;
  const orientation = (p: P, q: P, r: P) => {
    const valeur = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    return Math.abs(valeur) <= TOL * Math.hypot(q.x - p.x, q.y - p.y) ? 0 : Math.sign(valeur);
  };
  return orientation(a, b, c) * orientation(a, b, d) <= 0 && orientation(c, d, a) * orientation(c, d, b) <= 0;
}

function bouclesCompatibles(l: readonly Boucle[]): boolean {
  for (let i = 0; i < l.length; i++) {
    const x = l[i]!.pts;
    for (let j = i; j < l.length; j++) {
      const y = l[j]!.pts;
      for (let a = 0; a < x.length; a++) for (let b = i === j ? a + 1 : 0; b < y.length; b++) {
        if (i === j && (b === a + 1 || (a === 0 && b === x.length - 1))) continue;
        if (contact(x[a]!, x[(a + 1) % x.length]!, y[b]!, y[(b + 1) % y.length]!)) return false;
      }
    }
  }
  return true;
}

export function materialiserFacesCoupe(m: Modele, planId: Id, action: "creer" | "actualiser"): ResultatFacesCoupe {
  const non = (erreur: Erreur): ResultatFacesCoupe => ({ ok: false, erreur, modele: m });
  const plan = m.annotations?.plansDeCoupe[planId];
  if (!plan || !Number.isFinite(len(plan.normale)) || len(plan.normale) < TOL) return non("plan");
  const groupes = groupesFacesCoupe(m, planId);
  if (groupes.length > 1) return non("topologie");
  const ancien = groupes[0];
  if (action === "creer" && ancien) return non("deja-cree");
  if (action === "actualiser" && !ancien) return non("sans-groupe");
  const ouvertes: Vec3[][] = [];
  const sections = sectionsDeCoupe(m, plan, undefined, undefined, ouvertes);
  if (ouvertes.length) return non("section-ouverte");
  const compte = sections.reduce((n, x) => n + x.boucles.length, 0);
  if (!compte) return non("section-vide");
  if (compte > LIMITE_BOUCLES || sections.reduce((n, x) => n + x.boucles.reduce((s, b) => s + b.length, 0), 0) > LIMITE_SOMMETS)
    return non("limite");

  const n = normalize(plan.normale);
  const u = normalize(cross(Math.abs(n.z) > 0.9 ? v3(0, 1, 0) : v3(0, 0, 1), n));
  const v = cross(n, u);
  const convert = (p: Vec3): P => {
    const q = sub(p, plan.origine);
    return { x: dot(q, u), y: dot(q, v) };
  };
  const ordonnees: Boucle[] = sections.flatMap((x) => x.boucles.map((monde) => {
    const pts = monde.map(convert);
    return { monde, pts, aire: aire(pts), materiau: x.materiau, parent: -1, profondeur: 0 };
  })).sort((a, b) => Math.abs(b.aire) - Math.abs(a.aire));
  if (ordonnees.some((b) => b.pts.length < 3 || !Number.isFinite(b.aire) || Math.abs(b.aire) < TOL * TOL) ||
      !bouclesCompatibles(ordonnees)) return non("topologie");

  for (const [i, b] of ordonnees.entries()) {
    for (let j = i - 1; j >= 0; j--) {
      const parent = ordonnees[j]!;
      if (dans(b.pts[0]!, parent.pts)) {
        b.parent = j; b.profondeur = parent.profondeur + 1; break;
      }
    }
  }
  const orienter = (b: Boucle, ext: boolean) => (b.aire > 0) === ext ? b.monde : [...b.monde].reverse();
  const perimetres = ordonnees.flatMap((b, i) => b.profondeur % 2 === 0
    ? [{ contours: [orienter(b, true), ...ordonnees.filter((z) => z.parent === i).map((z) => orienter(z, false))], materiau: b.materiau }]
    : []);
  const g = creerGroupeDepuisFaces(m, perimetres.map((x) => x.contours),
    { nom: "Faces de coupe", tolerance: TOL, materiauxFaces: perimetres.map((x) => x.materiau ?? undefined) });
  const meta: CleGroupe = { planId, format: "faces-coupe/1" };
  const identite = ancien?.id ?? g.occurrence;
  const modele = ecrireRacineEtAnnotations(g.modele, (occurrences) => {
    const neuf = occurrences.get(g.occurrence)!;
    if (ancien) occurrences.delete(g.occurrence);
    occurrences.set(identite, { ...neuf, id: identite, verrouille: true, horsAccrochage: true,
      ...(ancien?.nom ? { nom: ancien.nom } : {}), ...(ancien?.masquee ? { masquee: true } : {}),
      donnees: { ...ancien?.donnees, [CLE_FACES_COUPE]: { ...meta } } });
  }).modele;
  const grilleOrigine = lireGrilleLiee(ancien);
  if (grilleOrigine) {
    const r = poserGrilleNiveauxFacesCoupe(modele, identite, grilleOrigine.pas);
    if (!r.ok) return non("grille");
    return { ok: true, modele: r.modele, occurrence: identite, faces: perimetres.length };
  }
  return { ok: true, modele, occurrence: identite, faces: perimetres.length };
}
