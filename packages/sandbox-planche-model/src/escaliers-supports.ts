/** Géométrie déclarée dans le repère local de l'escalier. Aucun calcul de section. */
import { ajouterFaceContour, contexte, grouperVide, pousserTirer, volume, type Id, type Modele } from "./geometrie-libre.js";
import { dot, len, normalize, sub, cross, TOL, type Vec3 } from "./vecteur.js";
import { releverEscaliersP118 } from "./escaliers-p118.js";
import type { ResultatGeometrieEscalierV2 } from "./escaliers-geometrie-v2.js";
import type { ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";

type Geometrie = Extract<ResultatGeometrieEscalierV2, { ok: true }>;
export interface SourceEscalier {
  readonly document: string;
  readonly version: string;
  readonly groupe: string;
  readonly depart: string;
  readonly arrivee: string;
  readonly volees: readonly { readonly id: string; readonly revision: string; readonly contremarches: number }[];
}
export interface SupportEscalier {
  readonly id: Id;
  readonly role: "appui" | "limon";
  readonly cible: { readonly volee: Id } | { readonly palier: number };
  /** Contour fermé implicitement, puis extrusion orthogonale orientée. */
  readonly profilM: readonly Vec3[];
  readonly extrusionM: Vec3;
}
export interface DeclarationEscalier {
  readonly source: SourceEscalier;
  readonly repere: "local-escalier-m";
  /** Identifiants stables. Les rangs sont ceux du calcul natif, paliers compris. */
  readonly volees: readonly { readonly id: Id; readonly source: string; readonly rangs: readonly number[] }[];
  readonly supports: readonly SupportEscalier[];
}
export interface LiaisonNativeEscalier {
  readonly declaration: DeclarationEscalier;
  readonly surfaces: Geometrie["surfaces"];
  readonly pieces: readonly { readonly id: Id; readonly occurrence: Id }[];
}
type Refus = { readonly ok: false; readonly erreur: "non-evaluee"; readonly motif: string };
const refus = (motif: string): Refus => ({ ok: false, erreur: "non-evaluee", motif });

/** L'appelant désigne la liaison complète. Ni la pose ni les profils ne sont issus du relevé. */
export function sourceEscalierP118(document: unknown, groupe: string, depart: string, arrivee: string):
  Refus | { readonly ok: true; readonly source: SourceEscalier } {
  const r = releverEscaliersP118(document);
  const { nativeId, version } = r.source;
  const liens = r.liaisons.filter(l => l.groupe === groupe && l.depart === depart && l.arrivee === arrivee);
  if (!nativeId || !version || liens.length !== 1) return refus("liaison source absente ou non documentée");
  const volees: SourceEscalier["volees"][number][] = [];
  for (const id of liens[0]!.volees) {
    const v = r.entrees.find(e => e.id === id && e.statut === "documentée");
    if (!v?.revision || !v.contremarches) return refus("volée source incomplète");
    volees.push({ id, revision: v.revision, contremarches: v.contremarches });
  }
  return { ok: true, source: { document: nativeId, version, groupe, depart, arrivee, volees } };
}

const champs = (x: unknown, cles: string[]): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === cles.length &&
  cles.every(k => Object.hasOwn(x, k));
const identifiant = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 128;
const entier = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const vecteur = (v: unknown): v is Vec3 => champs(v, ["x", "y", "z"]) && [v.x, v.y, v.z].every(Number.isFinite);
// Array.every ignore les trous, alors que les opérations géométriques les parcourent.
const tableau = (x: unknown): x is unknown[] => Array.isArray(x) && Object.keys(x).length === x.length &&
  Array.from(x).every(v => v !== undefined);
const unique = (ids: readonly string[]) => new Set(ids).size === ids.length;

function estSupport(s: unknown): s is SupportEscalier {
  if (!champs(s, ["id", "role", "cible", "profilM", "extrusionM"]) || !identifiant(s.id) ||
    (s.role !== "appui" && s.role !== "limon") ||
    !(champs(s.cible, ["volee"]) && identifiant(s.cible.volee) || champs(s.cible, ["palier"]) && entier(s.cible.palier)) ||
    !tableau(s.profilM) || s.profilM.length < 3 || !s.profilM.every(vecteur) ||
    !vecteur(s.extrusionM) || !Number.isFinite(len(s.extrusionM)) || len(s.extrusionM) <= TOL) return false;
  const n = normalize(s.extrusionM), origine = s.profilM[0]!;
  return s.profilM.every((p, i, points) => Math.abs(dot(n, sub(p, origine))) <= TOL &&
    len(sub(p, points[(i + 1) % points.length]!)) > TOL);
}

function estDeclaration(d: unknown): d is DeclarationEscalier {
  if (!champs(d, ["source", "repere", "volees", "supports"]) || d.repere !== "local-escalier-m" ||
    !tableau(d.volees) || !d.volees.length || !tableau(d.supports) || !d.supports.length) return false;
  const s = d.source;
  return champs(s, ["document", "version", "groupe", "depart", "arrivee", "volees"]) &&
    [s.document, s.version, s.groupe, s.depart, s.arrivee].every(identifiant) && s.depart !== s.arrivee &&
    tableau(s.volees) && s.volees.length === d.volees.length &&
    s.volees.every(v => champs(v, ["id", "revision", "contremarches"]) && identifiant(v.id) &&
      identifiant(v.revision) && entier(v.contremarches)) &&
    d.volees.every(v => champs(v, ["id", "source", "rangs"]) && identifiant(v.id) && identifiant(v.source) &&
      tableau(v.rangs) && v.rangs.length > 0 && v.rangs.every(entier)) && d.supports.every(estSupport);
}

function incoherence(d: DeclarationEscalier, surfaces: Geometrie["surfaces"], n: number): string | null {
  const sources = new Map(d.source.volees.map(v => [v.id, v]));
  if (sources.size !== d.volees.length || !unique(d.volees.map(v => v.source)) ||
      !unique([...d.volees, ...d.supports].map(v => v.id))) return "identifiant dupliqué";
  if (d.source.volees.reduce((s, v) => s + v.contremarches, 0) !== n) return "nombre de contremarches incompatible";
  const restants = new Set(surfaces.map(s => s.rang));
  if (restants.size !== surfaces.length) return "rangs ambigus";
  for (const v of d.volees) {
    const source = sources.get(v.source);
    if (!source) return "volée source absente";
    for (const rang of v.rangs) if (!restants.delete(rang)) return "rang absent ou déjà lié";
    const rangs = [...v.rangs].sort((a, b) => a - b);
    if (rangs.some((r, i) => r !== rangs[0]! + i)) return "volée discontinue";
    // Le sol fini d'arrivée ne donne pas une surface de marche supplémentaire.
    if (v.rangs.length + (v.rangs.includes(n - 1) ? 1 : 0) !== source.contremarches) return "répartition incompatible";
  }
  if (restants.size) return "surface sans volée";
  for (const { cible } of d.supports) {
    if ("volee" in cible ? !d.volees.some(v => v.id === cible.volee)
      : !surfaces.some(s => s.role === "palier" && s.rang === cible.palier)) return "cible de support absente";
  }
  return null;
}

export function estLiaisonNative(x: unknown, p: ParametresTypologieEscalierV2): x is LiaisonNativeEscalier {
  if (!champs(x, ["declaration", "surfaces", "pieces"]) || !estDeclaration(x.declaration) ||
      !Array.isArray(x.surfaces) || !Array.isArray(x.pieces)) return false;
  const d = x.declaration;
  return x.surfaces.length === p.contremarches - 1 &&
    x.surfaces.every(s => champs(s, ["occurrence", "rang", "role", "volee"]) && identifiant(s.occurrence) &&
      entier(s.rang) && s.rang < p.contremarches && s.volee === "principale" && (s.role === "marche" || s.role === "palier")) &&
    !incoherence(d, x.surfaces, p.contremarches) &&
    x.pieces.length === d.supports.length && x.pieces.every(s => champs(s, ["id", "occurrence"]) &&
      identifiant(s.occurrence) && d.supports.some(a => a.id === s.id)) &&
    unique(x.pieces.map(s => s.id)) && unique([...x.surfaces, ...x.pieces].map(s => s.occurrence));
}

export function construireSupports(geo: Geometrie, declaration: DeclarationEscalier, n: number):
  Refus | { readonly ok: true; readonly modele: Modele; readonly liaison: LiaisonNativeEscalier } {
  if (!estDeclaration(declaration)) return refus("source, repère, profil, position ou étendue absent ou invalide");
  const motif = incoherence(declaration, geo.surfaces, n);
  if (motif) return refus(motif);
  let modele = geo.modele;
  const pieces: LiaisonNativeEscalier["pieces"][number][] = [];
  try {
    for (const s of declaration.supports) {
      const g = grouperVide(modele, { dans: geo.occurrence, nom: s.role === "appui" ? "Appui" : "Limon" });
      const dans = g.occurrence;
      const n = normalize(s.extrusionM);
      const dessin = ajouterFaceContour(g.modele, s.profilM, n, { dans }).modele;
      const ctx = contexte(dessin, dans);
      const faces = Object.values(ctx.faces);
      if (faces.length !== 1 || Object.keys(ctx.sommets).length !== s.profilM.length ||
        Object.keys(ctx.aretes).length !== s.profilM.length) return refus("profil non simple");
      const face = faces[0]!;
      modele = pousserTirer(dessin, face.id, dot(face.normale, s.extrusionM), { dans }).modele;
      const origine = s.profilM[0]!;
      const attendu = Math.abs(s.profilM.reduce((a, p, i, pts) =>
        a + dot(cross(sub(p, origine), sub(pts[(i + 1) % pts.length]!, origine)), s.extrusionM) / 2, 0));
      const mesure = volume(modele, dans);
      if (mesure === null || !Number.isFinite(mesure) || !Number.isFinite(attendu) || attendu <= TOL ** 3 ||
          Math.abs(Math.abs(mesure) - attendu) > Math.max(TOL ** 3, attendu * TOL)) return refus("solide non vérifiable");
      pieces.push({ id: s.id, occurrence: dans });
    }
    return { ok: true, modele, liaison: { declaration: structuredClone(declaration), surfaces: geo.surfaces, pieces } };
  } catch {
    return refus("construction du support impossible");
  }
}
