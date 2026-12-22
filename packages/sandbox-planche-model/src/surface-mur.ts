/**
 * Surface d'un mur dans le métré : une seule face, prise au milieu de l'épaisseur, baies déduites. Pur : ni React, ni DOM.
 *
 * Elle vaut le volume net du mur divisé par son épaisseur, soit la moyenne de ses deux grandes faces : aux angles, la face
 * extérieure est plus longue que l'intérieure et aucun choix entre les deux n'est à deviner. Un mur en couches se mesure sur
 * toute son épaisseur, une seule fois.
 *
 * Mur dessiné : l'épaisseur et les baies viennent de sa fiche, tant que sa forme est celle qui a été posée. Mur reçu par
 * IFC : elles viennent de ce que l'import a constaté (`donnees.ifc.mur`), tant que ses faces sont celles de l'import.
 */
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import type { Mur } from "./annotations.js";
import { appliquer, composer, IDENTITE, positionsFace, videsNonPercesDe, type Contexte, type Definition, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { formeSignee, jonctionsDuMur } from "./murs.js";
import { empreinteFaces } from "./preuve-ouvrage.js";
import { jeuxProprietesDe } from "./proprietes-ifc.js";
import { signerGroupeMur } from "./provenance-mur.js";
import { longueursConservees } from "./qualification-baies-ifc.js";
import { facesDisjointes, type MotifSurface } from "./surface-definition.js";
import { type Vec3, add, cross, dot, sub, v3 } from "./vecteur.js";

/** Ce que l'import d'un mur a constaté sur sa forme : surface au milieu de l'épaisseur, aire de chaque baie percée, nombre de baies sans mesure sûre. */
export interface FicheMurIfc {
  /** Empreinte des faces posées par l'import : une forme retouchée ensuite n'a plus cette fiche. */
  readonly faces: string;
  /** Des corps du mur se recouvrent : son volume et ses faces compteraient deux fois la même matière. */
  readonly superposes?: true;
  /** Surface nette (m²) ; absente : le mur n'a pas deux grandes faces planes, verticales et parallèles. */
  readonly nette?: number;
  readonly baies: readonly number[];
  readonly sansMesure: number;
  /** `IsExternal` lu dans le fichier ; absent = non précisé. */
  readonly exterieur?: boolean;
}
export interface MesureMur {
  /** Surface au milieu de l'épaisseur, toutes baies déduites (m²). */
  readonly nette: number;
  readonly baies: readonly number[];
  readonly sansMesure: number;
  readonly exterieur: boolean | null;
}
export interface DetailMur {
  readonly deduites: { readonly n: number; readonly surface: number };
  readonly nonDeduites: { readonly n: number; readonly surface: number };
  /** Baies déduites sans mesure sûre : le seuil ne peut pas s'y appliquer. */
  readonly sansMesure: number;
  readonly exterieur: boolean | null;
}

export const estClasseMur = (classe: string | undefined): boolean => classe !== undefined && /^IfcWall/.test(classe);
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const positif = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const CLES = new Set(["faces", "nette", "baies", "sansMesure", "exterieur", "superposes"]);

/** Fiche reçue (document, delta, session) : jamais crue sur parole. */
export const estFicheMurIfc = (v: unknown): v is FicheMurIfc =>
  objet(v) && Object.keys(v).every((k) => CLES.has(k)) && typeof v["faces"] === "string" && /^\d+(?:-[0-9a-f]{1,8}){2}$/.test(v["faces"])
  && (v["nette"] === undefined || positif(v["nette"])) && Array.isArray(v["baies"]) && v["baies"].every(positif)
  && Number.isSafeInteger(v["sansMesure"]) && (v["sansMesure"] as number) >= 0
  && (v["superposes"] === undefined || v["superposes"] === true)
  && (v["exterieur"] === undefined || typeof v["exterieur"] === "boolean");

export const ficheMurIfc = (d: Definition | undefined): FicheMurIfc | null => {
  const f = d?.donnees?.[CLE_DONNEES_IFC]?.["mur"];
  return estFicheMurIfc(f) ? f : null;
};

/** Volume (m³) enfermé par les faces d'un objet et de ses pièces, sans échelle : somme signée, exacte pour des pièces jointives. */
export function volumeFaces(m: Modele, d: Definition): number {
  const signe = (c: Contexte, T: Matrice4): number => {
    let v = 0, origine: Vec3 | undefined;
    for (const f of Object.values(c.faces)) {
      const p = positionsFace(c, f);
      // Le contour tourne autour de la normale, les trous à l'envers, quel que soit l'ordre de leurs sommets.
      for (const [i, b] of [p.exterieur, ...p.trous].entries()) {
        const monde = b.map((q) => appliquer(T, q));
        origine ??= monde[0]!;
        v += (i ? -1 : 1) * Math.sign(aireBoucle(b, f.normale)) * cone(monde, origine);
      }
    }
    for (const x of Object.values(c.occurrences)) { const e = m.definitions[x.definition]; if (e) v += Math.abs(signe(e.contenu, composer(T, x.transformation))); }
    return v;
  };
  return Math.abs(signe(d.contenu, IDENTITE));
}
/** Volume signé entre un point et une boucle plane. */
function cone(b: readonly Vec3[], o: Vec3): number {
  let v = 0;
  const p = sub(b[0]!, o);
  for (let i = 1; i + 1 < b.length; i++) v += dot(p, cross(sub(b[i]!, o), sub(b[i + 1]!, o)));
  return v / 6;
}

const TOL_ANGLE = 1e-6, TOL_PLAN = 1e-5;
/**
 * Surface au milieu de l'épaisseur d'un mur d'après ses faces : ses deux plus grands plans verticaux, parallèles et opposés. `null` si une autre
 * face leur est parallèle (niche, ressaut, second pan) ou si leur moyenne n'est pas la surface au milieu (mur courbe) ; « corps-superposes » si les faces d'un de ces plans se recouvrent.
 */
export function surfaceDesFaces(c: Contexte, volume: number | null): number | "corps-superposes" | null {
  const plans: { n: Vec3; d: number; aire: number; faces: Contexte["faces"][Id][] }[] = [];
  let origine: Vec3 | undefined;
  for (const f of Object.values(c.faces)) {
    if (Math.abs(f.normale.z) > TOL_ANGLE) continue;
    const { exterieur, trous } = positionsFace(c, f);
    const o = (origine ??= exterieur[0]!);
    const n = f.normale;
    const aire = [exterieur, ...trous].reduce((s, b, i) => s + (i ? -1 : 1) * Math.abs(aireBoucle(b, n)), 0);
    const d = dot(n, sub(exterieur[0]!, o));
    const plan = plans.find((p) => dot(p.n, n) > 1 - TOL_ANGLE && Math.abs(p.d - d) <= TOL_PLAN);
    if (plan) { plan.aire += aire; plan.faces.push(f); }
    else plans.push({ n, d, aire, faces: [f] });
  }
  const a = plans.reduce<(typeof plans)[number] | null>((x, p) => (x && x.aire >= p.aire ? x : p), null);
  if (!a) return null;
  const paralleles = plans.filter((p) => p !== a && Math.abs(dot(p.n, a.n)) > 1 - TOL_ANGLE);
  const b = paralleles[0];
  if (!b || paralleles.length !== 1 || dot(a.n, b.n) > 0) return null;
  if (!facesDisjointes(c, a.faces, IDENTITE) || !facesDisjointes(c, b.faces, IDENTITE)) return "corps-superposes";
  if (!positif(volume)) return null;
  const e = a.d + b.d;
  const moyenne = (a.aire + b.aire) / 2;
  return e > TOL_PLAN && Math.abs(volume / e - moyenne) <= 0.01 * moyenne ? volume / e : null;
}
/** Aire signée d'une boucle plane, vue le long de `n`. */
function aireBoucle(b: readonly Vec3[], n: Vec3): number {
  const o = b[0]!;
  let s = v3(0, 0, 0);
  for (let i = 1; i + 1 < b.length; i++) s = add(s, cross(sub(b[i]!, o), sub(b[i + 1]!, o)));
  return dot(s, n) / 2;
}

/** `Pset_WallCommon.IsExternal` posé dans la Planche ou lu ; `null` = non précisé, jamais supposé. */
export function murExterieur(m: Modele, definition: Id): boolean | null {
  const v = jeuxProprietesDe(m, definition).find((j) => j.nom.toLowerCase() === "pset_wallcommon")
    ?.proprietes.find((p) => p.nom.toLowerCase() === "isexternal")?.valeur;
  return typeof v === "boolean" ? v : (ficheMurIfc(m.definitions[definition])?.exterieur ?? null);
}

/** Jeu écrit par nos exports sur un mur mesuré : sa surface, et de quoi vérifier que le corps lu est bien celui-là. */
export const JEU_MUR = "Fadi_Mur";
export interface MurDeclare { readonly surface: number; readonly volume: number; readonly baies: readonly number[]; readonly sansMesure: number }
/** Le corps lu est celui qui a été écrit : même volume, aux décimales du fichier près. */
export const memeVolume = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-5 * Math.max(a, b) + 1e-6;

/** Fin d'import d'un mur : ce que sa forme permet de dire. `retires` : volume ôté par chaque ouverture, `null` si inconnu. */
export function constaterMur(m: Modele, d: Definition, lu: { readonly retires: readonly (number | null)[]; readonly exterieur?: boolean; readonly declare?: MurDeclare }): FicheMurIfc {
  const base = { faces: empreinteFaces(d.contenu), ...(lu.exterieur === undefined ? {} : { exterieur: lu.exterieur }) };
  const volume = volumeFaces(m, d), arrondi = (x: number) => Math.round(x * 1e6) / 1e6;
  if (lu.declare && memeVolume(volume, lu.declare.volume)) return { ...base, nette: lu.declare.surface, baies: lu.declare.baies, sansMesure: lu.declare.sansMesure };
  const s = surfaceDesFaces(d.contenu, volume);
  if (s === "corps-superposes") return { ...base, superposes: true, baies: [], sansMesure: lu.retires.length };
  if (s === null) return { ...base, baies: [], sansMesure: lu.retires.length };
  const epaisseur = volume / s;
  const baies = lu.retires.flatMap((v) => (v !== null && v / epaisseur > 1e-4 ? [arrondi(v / epaisseur)] : []));
  // Un trou de la grande face qu'aucune ouverture n'explique est une baie sans mesure sûre.
  const trous = Math.max(0, ...Object.values(d.contenu.faces).filter((f) => Math.abs(f.normale.z) <= TOL_ANGLE).map((f) => f.trous.length));
  return { ...base, nette: Math.round(s * 1e9) / 1e9, baies, sansMesure: Math.max(lu.retires.length - baies.length, trous - baies.length) };
}

/** Lecteur des murs d'un modèle, dessinés ou reçus : leur mesure, ou le motif qui empêche de la donner. */
export function lecteurMurs(m: Modele): (o: Occurrence, W: Matrice4) => MesureMur | MotifSurface {
  let poses: Map<Id, { readonly mur: Mur; readonly occurrence: Occurrence }> | undefined;
  // Une copie partage la définition du mur posé sans sa fiche : elle a la même forme que lui.
  const lirePoses = () => {
    const parOccurrence = new Map(Object.values(m.annotations?.murs ?? {}).map((w) => [w.occurrence, w]));
    const r = new Map<Id, { readonly mur: Mur; readonly occurrence: Occurrence }>();
    if (parOccurrence.size) for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)])
      for (const x of Object.values(c.occurrences)) { const mur = parOccurrence.get(x.id); if (mur) r.set(x.definition, { mur, occurrence: x }); }
    return r;
  };
  // Forme et raccords d'un mur posé : jugés une fois, quel que soit son nombre de copies.
  const juges = new Map<Id, MotifSurface | null>();
  const juger = (mur: Mur, o: Occurrence, d: Definition): MotifSurface | null =>
    formeSignee(signerGroupeMur(m, o, d, 0)) !== formeSignee(mur.signature) ? "geometrie-modifiee"
      // Sans paire alignée, les murs d'un nœud se recouvrent : leur partie commune serait comptée plusieurs fois.
      : jonctionsDuMur(m, mur).nonResolues.some((l) => l.jonction === "noeud") ? "raccord-non-resolu" : null;
  return (o, W) => {
    const d = m.definitions[o.definition];
    if (!d) return "definition-absente";
    const pose = (poses ??= lirePoses()).get(o.definition);
    if (pose) {
      let motif = juges.get(o.definition);
      if (motif === undefined) juges.set(o.definition, motif = juger(pose.mur, pose.occurrence, d));
      if (motif) return motif;
      if (!longueursConservees(IDENTITE, W)) return "geometrie-modifiee";
      const { epaisseur, baies = [] } = pose.mur;
      return { nette: volumeFaces(m, d) / epaisseur, baies: baies.map((b) => b.largeur * b.hauteur), sansMesure: 0, exterieur: murExterieur(m, d.id) };
    }
    if (!estClasseMur(o.ifc?.classe)) return "definition-absente";
    const f = ficheMurIfc(d);
    if (!f || videsNonPercesDe(o, d)) return "vides-non-lus";
    if (f.faces !== empreinteFaces(d.contenu) || Object.keys(d.contenu.occurrences).length || !longueursConservees(IDENTITE, W)) return "geometrie-modifiee";
    if (f.superposes) return "corps-superposes";
    if (f.nette === undefined) return "mur-non-plan";
    return { nette: f.nette, baies: f.baies, sansMesure: f.sansMesure, exterieur: murExterieur(m, d.id) };
  };
}
/** Centimètre carré : l'écart entre une baie de 2 m² saisie et la même, mesurée dans un fichier reçu. */
const auCm2 = (x: number): number => Math.round(x * 1e4);
/** Surface retenue : une baie plus petite que le seuil n'est pas déduite ; sans seuil, toutes le sont. */
export function surfaceMur(f: MesureMur, seuil: number | null): { readonly surface: number; readonly detail: DetailMur } {
  const petites = seuil === null ? [] : f.baies.filter((b) => auCm2(b) < auCm2(seuil));
  const somme = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
  const nonDeduites = { n: petites.length, surface: somme(petites) };
  return {
    surface: f.nette + nonDeduites.surface,
    detail: {
      deduites: { n: f.baies.length - petites.length + f.sansMesure, surface: somme(f.baies) - nonDeduites.surface },
      nonDeduites, sansMesure: f.sansMesure, exterieur: f.exterieur,
    },
  };
}

export interface PartMurs { readonly n: number; readonly surface: number }
/** Ce que dit un groupe de murs : combien sont évalués, leurs baies, leur côté, et pourquoi les autres ne le sont pas. */
export interface BilanMurs {
  readonly evalues: number;
  readonly surface: number;
  readonly deduites: PartMurs;
  readonly nonDeduites: PartMurs;
  readonly sansMesure: number;
  readonly exterieurs: PartMurs;
  readonly interieurs: PartMurs;
  readonly nonPrecises: PartMurs;
  readonly nonEvalues: readonly { readonly motif: MotifSurface; readonly n: number }[];
}
/** Bilan des murs d'une liste de surfaces ; `null` s'il n'y en a aucun. */
export function bilanMurs(objets: readonly { readonly quantite: number | null; readonly motif?: string; readonly mur?: DetailMur | null }[]): BilanMurs | null {
  const murs = objets.filter((o) => o.mur !== undefined);
  if (!murs.length) return null;
  const evalues = murs.flatMap((o) => (o.mur && o.quantite !== null ? [{ surface: o.quantite, mur: o.mur }] : []));
  const part = (xs: readonly PartMurs[]): PartMurs => ({ n: xs.reduce((s, x) => s + x.n, 0), surface: xs.reduce((s, x) => s + x.surface, 0) });
  const cote = (v: boolean | null) => part(evalues.filter((x) => x.mur.exterieur === v).map((x) => ({ n: 1, surface: x.surface })));
  const motifs = new Map<MotifSurface, number>();
  for (const o of murs) {
    if (o.quantite !== null) continue;
    // Un mur sans surface porte toujours un motif de `lecteurMurs`.
    const motif = (o.motif ?? "definition-absente") as MotifSurface;
    motifs.set(motif, (motifs.get(motif) ?? 0) + 1);
  }
  return {
    evalues: evalues.length, surface: evalues.reduce((s, x) => s + x.surface, 0),
    deduites: part(evalues.map((x) => x.mur.deduites)), nonDeduites: part(evalues.map((x) => x.mur.nonDeduites)),
    sansMesure: evalues.reduce((s, x) => s + x.mur.sansMesure, 0),
    exterieurs: cote(true), interieurs: cote(false), nonPrecises: cote(null),
    nonEvalues: [...motifs].map(([motif, n]) => ({ motif, n })),
  };
}
