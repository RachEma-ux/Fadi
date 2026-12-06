/** F10.4 : échantillonne une grille régulière dans le repère d'une face native, jamais dans un trou. */
import { CLE_GRILLE_NIVEAUX_FACES, appliquer, baseDuPlan, ecrireRacineEtAnnotations, transformerNormale, type Id, type Modele, type Occurrence } from "./geometrie-libre.js";
import { sourceFacesCoupe } from "./reference-faces-coupe.js";
import { dot, len, normalize, sub, v3, type Vec3 } from "./vecteur.js";

export const PLAFOND_GRILLE_NIVEAUX_FACE = 4000;
type Point2 = { readonly u: number; readonly w: number };
export interface FacePourGrilleNiveaux {
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
  readonly normale: Vec3;
}
export type GrilleNiveauxFace =
  | { readonly ok: false; readonly erreur: "pas" | "face" | "limite" | "vide" }
  | { readonly ok: true; readonly points: readonly Vec3[] };

function contient(p: Point2, b: readonly Point2[]): boolean {
  let dedans = false;
  for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
    const a = b[i]!, z = b[j]!;
    if ((a.w > p.w) !== (z.w > p.w) && p.u < ((z.u - a.u) * (p.w - a.w)) / (z.w - a.w) + a.u) dedans = !dedans;
  }
  return dedans;
}
const fini = (p: Vec3) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
export function grilleNiveauxSurFace(f: FacePourGrilleNiveaux, pas: number): GrilleNiveauxFace {
  if (!Number.isFinite(pas) || pas < 0.001) return { ok: false, erreur: "pas" };
  const boucles = [f.exterieur, ...f.trous];
  if (!fini(f.normale) || !Number.isFinite(len(f.normale)) || len(f.normale) < 1e-9 ||
      boucles.some((b) => b.length < 3 || b.some((p) => !fini(p)))) return { ok: false, erreur: "face" };
  const n = normalize(f.normale);
  const { u, w } = baseDuPlan(n);
  const o = f.exterieur[0]!;
  if (boucles.some((b) => b.some((p) => Math.abs(dot(sub(p, o), n)) > 1e-6))) return { ok: false, erreur: "face" };
  const en2 = (p: Vec3): Point2 => { const q = sub(p, o); return { u: dot(q, u), w: dot(q, w) }; };
  const [contour, ...trous] = boucles.map((b) => b.map(en2));
  let u0 = Infinity, w0 = Infinity, u1 = -Infinity, w1 = -Infinity;
  for (const p of contour!) { u0 = Math.min(u0, p.u); w0 = Math.min(w0, p.w); u1 = Math.max(u1, p.u); w1 = Math.max(w1, p.w); }
  if (!(u1 > u0 && w1 > w0)) return { ok: false, erreur: "face" };
  // Chaque point est au centre d'une cellule ; une grille trop fine est refusée avant d’allouer.
  const nu = Math.max(0, Math.ceil((u1 - u0) / pas - 0.5));
  const nw = Math.max(0, Math.ceil((w1 - w0) / pas - 0.5));
  if (!Number.isSafeInteger(nu * nw) || nu * nw > PLAFOND_GRILLE_NIVEAUX_FACE) return { ok: false, erreur: "limite" };
  const points: Vec3[] = [];
  for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) {
    const p = { u: u0 + pas * (i + 0.5), w: w0 + pas * (j + 0.5) };
    if (!contient(p, contour!) || trous.some((t) => contient(p, t))) continue;
    points.push(v3(o.x + p.u * u.x + p.w * w.x, o.y + p.u * u.y + p.w * w.y, o.z + p.u * u.z + p.w * w.z));
  }
  return points.length ? { ok: true, points } : { ok: false, erreur: "vide" };
}

const CLE_GRILLE_NIVEAUX = CLE_GRILLE_NIVEAUX_FACES;
interface GrilleLiee {
  readonly format: "grille-niveaux/1";
  readonly pas: number;
  readonly cotes: readonly { readonly cote: Id; readonly face: Id }[];
}
export function lireGrilleLiee(occurrence: Occurrence | undefined): GrilleLiee | null {
  const v = occurrence?.donnees?.[CLE_GRILLE_NIVEAUX] as Partial<GrilleLiee> | undefined;
  if (!v || v.format !== "grille-niveaux/1" || typeof v.pas !== "number" || !Number.isFinite(v.pas) || v.pas < 0.001 ||
      !Array.isArray(v.cotes) || v.cotes.length > PLAFOND_GRILLE_NIVEAUX_FACE ||
      !v.cotes.every((x) => x && typeof x.cote === "string" && x.cote.startsWith("c") && typeof x.face === "string" && x.face.startsWith("f"))) return null;
  return { format: v.format, pas: v.pas, cotes: v.cotes };
}
export type ResultatGrilleNiveauxCoupe =
  | { readonly ok: false; readonly erreur: "pas" | "face" | "limite" | "vide" | "liaison"; readonly modele: Modele }
  | { readonly ok: true; readonly modele: Modele; readonly cotes: number };

/** Remplace uniquement les cotes précédemment engendrées par cette grille ; aucun effacement hors du groupe. */
export function poserGrilleNiveauxFacesCoupe(m: Modele, occurrenceId: Id, pas: number): ResultatGrilleNiveauxCoupe {
  const o = m.racine.occurrences[occurrenceId];
  const l = o && sourceFacesCoupe(o);
  const d = o && m.definitions[o.definition]?.contenu;
  const non = (erreur: "pas" | "face" | "limite" | "vide" | "liaison"): ResultatGrilleNiveauxCoupe => ({ ok: false, erreur, modele: m });
  if (!o || !l || !d || !m.annotations?.plansDeCoupe[l.planId]) return non("liaison");
  if (!Number.isFinite(pas) || pas < 0.001) return non("pas");
  const ancienne = lireGrilleLiee(o);
  const cotees: { face: Id; point: Vec3 }[] = [];
  for (const f of Object.values(d.faces)) {
    const enMonde = (ids: readonly Id[]): Vec3[] | null => {
      const r: Vec3[] = [];
      for (const id of ids) {
        const p = d.sommets[id]?.position;
        if (!p) return null;
        r.push(appliquer(o.transformation, p));
      }
      return r;
    };
    const exterieur = enMonde(f.exterieur);
    const trous = f.trous.map(enMonde);
    if (!exterieur || trous.some((x) => !x)) return non("face");
    const g = grilleNiveauxSurFace({ exterieur, trous: trous.filter((x): x is Vec3[] => !!x), normale: transformerNormale(o.transformation, f.normale) }, pas);
    if (!g.ok) {
      if (g.erreur === "vide") continue;
      return non(g.erreur);
    }
    if (cotees.length + g.points.length > PLAFOND_GRILLE_NIVEAUX_FACE) return non("limite");
    for (const point of g.points) cotees.push({ face: f.id, point });
  }
  if (!cotees.length) return non("vide");
  const r = ecrireRacineEtAnnotations(m, (occurrences, annotations, id) => {
    for (const ancienneCote of ancienne?.cotes ?? []) {
      if (annotations.cotes[ancienneCote.cote]?.genre === "niveau") delete annotations.cotes[ancienneCote.cote];
    }
    const cotes = cotees.map(({ face, point }) => {
      const cote = id("c");
      annotations.cotes[cote] = { id: cote, genre: "niveau", reference: "projet", point,
        position: v3(point.x + pas * 0.15, point.y + pas * 0.15, point.z) };
      return { cote, face };
    });
    const g: GrilleLiee = { format: "grille-niveaux/1", pas, cotes };
    occurrences.set(o.id, { ...o, donnees: { ...o.donnees, [CLE_GRILLE_NIVEAUX]: { ...g } } });
  });
  return { ok: true, modele: r.modele, cotes: cotees.length };
}
