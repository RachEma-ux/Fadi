/**
 * Publication de la présentation 3D (cas 4, lot C2, volet P, étape 5 « Publier » ; maquette
 * `familles/C2-Presentation/maquettes/p5/`). Pur : ni DOM ni Three.js.
 *
 * Une publication est une copie figée de ce que lit le lecteur : les deux scènes préparées (.glb, complète et allégée),
 * les interrupteurs d'ambiance et les sons par plan de l'étape 4, le soleil de la scène. Rien n'est recalculé à
 * l'ouverture. Deux sorties : un lien en lecture seule qui ne s'ouvre que pour un compte Fadi connecté (jamais public),
 * ou un fichier .html unique, lisible sans réseau, à remettre en main propre. Le même contrôle sert au client et au
 * serveur : une publication n'est jamais crue sur parole.
 */
import type { CreditAbord } from "./abords-presentation.js";
import { INTERRUPTEURS_AMBIANCE, type InterrupteurAmbiance, type SonPlan, controlerSon } from "./presentation.js";

export const FORMAT_PUBLICATION = "fadi-presentation-publiee/1";
/** Plafond d'une publication (scènes et sons, en octets décodés). */
export const LIMITE_PUBLICATION = 40 * 1024 * 1024;
/** Publications actives au plus par compte. */
export const PUBLICATIONS_ACTIVES_MAX = 50;
export const NOM_PUBLICATION_MAX = 120;

/** Direction vers le soleil, repère de la Planche (Z vers le haut) ; `null` = ciel neutre (aucun soleil inventé). */
export interface SoleilPublie {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PublicationPresentation {
  readonly format: typeof FORMAT_PUBLICATION;
  readonly nom: string;
  /** Scènes préparées, en base64 (sans préfixe data:). */
  readonly scenes: { readonly complete: string; readonly allegee: string };
  /** Interrupteurs : tous présents, `true` = allumé. */
  readonly ambiance: Readonly<Record<InterrupteurAmbiance, boolean>>;
  /** Sons par clé de plan (voir `cleDuPlan`). */
  readonly sons: Readonly<Record<string, SonPlan>>;
  readonly soleil: SoleilPublie | null;
  /**
   * X-360 : abords (terrain, voisins). `sans` : les deux scènes sans abords ni objet situé, composées à la publication ;
   * `null` quand la scène n'a aucun contenu situé
   * (`aucunSitue`). `credits` : crédits des abords retenus. Absent : publication d'avant X-360.
   */
  readonly abords?: PublicationAbords;
}

export interface PublicationAbords {
  readonly aucunSitue: boolean;
  readonly sans: { readonly complete: string; readonly allegee: string } | null;
  readonly credits: readonly CreditAbord[];
  /** Accord du propriétaire demandé à la publication (« Montrer le site autour du bâtiment sur le lien »). */
  readonly accord: boolean;
}

/**
 * Audience d'un lien publié (lot A17, « privé par défaut ») : `moi` = le propriétaire seul ; `organisations` = aussi les
 * membres actifs connectés des organisations actives dont le propriétaire est membre actif. Jamais public.
 */
export type AudiencePublication = "moi" | "organisations";
export const AUDIENCES_PUBLICATION: readonly AudiencePublication[] = ["moi", "organisations"];
export const AUDIENCE_PAR_DEFAUT: AudiencePublication = "moi";
export const audienceValide = (v: unknown): v is AudiencePublication => v === "moi" || v === "organisations";

export type MotifPublication = "format" | "nom" | "scenes" | "ambiance" | "sons" | "soleil" | "abords" | "taille";

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Octets décodés d'une chaîne base64 (sans la décoder). */
export function octetsBase64(b64: string): number {
  const remplissage = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - remplissage);
}

/** Taille d'une publication en octets décodés (scènes et sons). */
export function taillePublication(p: Pick<PublicationPresentation, "scenes" | "sons" | "abords">): number {
  const sans = p.abords?.sans;
  return octetsBase64(p.scenes.complete) + octetsBase64(p.scenes.allegee) + (sans ? octetsBase64(sans.complete) + octetsBase64(sans.allegee) : 0) + Object.values(p.sons).reduce((s, x) => s + x.taille, 0);
}

/** Contrôle d'une publication reçue ; `null` = acceptée. */
export function controlerPublication(v: unknown): MotifPublication | null {
  if (typeof v !== "object" || v === null) return "format";
  const o = v as Record<string, unknown>;
  if (o["format"] !== FORMAT_PUBLICATION) return "format";
  const nom = o["nom"];
  if (typeof nom !== "string" || nom.trim() === "" || nom.length > NOM_PUBLICATION_MAX) return "nom";
  const sc = o["scenes"] as Record<string, unknown> | null | undefined;
  if (typeof sc !== "object" || sc === null) return "scenes";
  for (const k of ["complete", "allegee"]) {
    const s = sc[k];
    if (typeof s !== "string" || s.length === 0 || s.length % 4 !== 0 || !BASE64.test(s)) return "scenes";
  }
  const a = o["ambiance"] as Record<string, unknown> | null | undefined;
  if (typeof a !== "object" || a === null) return "ambiance";
  if (Object.keys(a).length !== INTERRUPTEURS_AMBIANCE.length || !INTERRUPTEURS_AMBIANCE.every((k) => typeof a[k] === "boolean")) return "ambiance";
  const sons = o["sons"] as Record<string, unknown> | null | undefined;
  if (typeof sons !== "object" || sons === null) return "sons";
  for (const s of Object.values(sons)) {
    if (typeof s !== "object" || s === null) return "sons";
    const q = s as Record<string, unknown>;
    if (typeof q["nom"] !== "string" || typeof q["type"] !== "string" || typeof q["donnees"] !== "string" || typeof q["taille"] !== "number") return "sons";
    if (q["origine"] !== "fichiers" && q["origine"] !== "bibliotheque") return "sons";
    if (controlerSon(s as SonPlan) !== null) return "sons";
  }
  const so = o["soleil"];
  if (so !== null) {
    if (typeof so !== "object" || so === undefined) return "soleil";
    const d = so as Record<string, unknown>;
    if (Object.keys(d).length !== 3 || !["x", "y", "z"].every((k) => Number.isFinite(d[k]))) return "soleil";
  }
  if (o["abords"] !== undefined && !abordsValides(o["abords"])) return "abords";
  if (taillePublication(o as unknown as PublicationPresentation) > LIMITE_PUBLICATION) return "taille";
  return null;
}

const texteOuNul = (v: unknown) => v === null || (typeof v === "string" && v.length <= 500);
const scenesB64 = (v: unknown) => {
  if (typeof v !== "object" || v === null) return false;
  const sc = v as Record<string, unknown>;
  return ["complete", "allegee"].every((k) => { const s = sc[k]; return typeof s === "string" && s.length > 0 && s.length % 4 === 0 && BASE64.test(s); });
};
/** X-360 : forme des abords ; une scène situable sans version « sans abords » est refusée (jamais servie sans eux). */
function abordsValides(v: unknown): boolean {
  if (typeof v !== "object" || v === null) return false;
  const a = v as Record<string, unknown>;
  if (typeof a["aucunSitue"] !== "boolean" || typeof a["accord"] !== "boolean" || !Array.isArray(a["credits"]) || a["credits"].length > 20) return false;
  if (a["aucunSitue"] ? a["sans"] !== null : !scenesB64(a["sans"])) return false;
  return (a["credits"] as unknown[]).every((c) => {
    if (typeof c !== "object" || c === null) return false;
    const x = c as Record<string, unknown>;
    return (x["role"] === "terrain" || x["role"] === "bati") && texteOuNul(x["titre"]) && texteOuNul(x["licence"]) && texteOuNul(x["attribution"]);
  });
}

export const estPublicationPresentation = (v: unknown): v is PublicationPresentation => controlerPublication(v) === null;

/** Interrupteurs complets (absents = allumés) pour la publication. */
export function ambiancePubliee(a: Readonly<Partial<Record<InterrupteurAmbiance, boolean>>> | undefined): Record<InterrupteurAmbiance, boolean> {
  return Object.fromEntries(INTERRUPTEURS_AMBIANCE.map((k) => [k, a?.[k] !== false])) as Record<InterrupteurAmbiance, boolean>;
}

/**
 * Taille estimée du fichier hors ligne : lecteur, puis scènes et sons en base64 (4 octets pour 3) dans le .html.
 * `lecteur` = octets du script du lecteur embarqué.
 */
export function tailleHorsLigne(p: Pick<PublicationPresentation, "scenes" | "sons">, lecteur: number): number {
  return lecteur + Math.ceil((taillePublication(p) * 4) / 3) + 4096;
}

/** Résumé du panneau Publier : plans (dont scènes de « Mes scènes », A16a), sautés, interrupteurs allumés, sons et leur poids. */
export function resumePublication(o: { readonly plans: number; readonly scenes?: number; readonly sautes: number; readonly ambiance: Readonly<Record<InterrupteurAmbiance, boolean>>; readonly sons: Readonly<Record<string, SonPlan>> }): {
  readonly plans: number;
  readonly scenes: number;
  readonly sautes: number;
  readonly allumes: number;
  readonly interrupteurs: number;
  readonly sons: number;
  readonly octetsSons: number;
} {
  const sons = Object.values(o.sons);
  return {
    plans: o.plans,
    scenes: o.scenes ?? 0,
    sautes: o.sautes,
    allumes: INTERRUPTEURS_AMBIANCE.filter((k) => o.ambiance[k]).length,
    interrupteurs: INTERRUPTEURS_AMBIANCE.length,
    sons: sons.length,
    octetsSons: sons.reduce((s, x) => s + x.taille, 0),
  };
}

/** Échéance « AAAA-MM-JJ » réelle, ou `null` (aucune). */
export function echeanceValide(v: string | null): boolean {
  if (v === null) return true;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === v;
}

const echapperHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Fichier .html hors ligne : une page sans aucune ressource extérieure, qui porte le lecteur (script et feuille construits
 * à part), la publication figée en JSON et la racine du lecteur. Les textes embarqués ne peuvent pas fermer leur balise.
 */
export function htmlPresentationHorsLigne(o: { readonly publication: PublicationPresentation; readonly script: string; readonly feuille: string; readonly langue: string }): string {
  const donnees = JSON.stringify(o.publication).replace(/</g, "\\u003c");
  const script = o.script.replace(/<\/(script)/gi, "<\\/$1");
  const feuille = o.feuille.replace(/<\/(style)/gi, "<\\/$1");
  return [
    "<!doctype html>",
    `<html lang="${echapperHtml(o.langue)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`,
    `<meta name="robots" content="noindex"><title>${echapperHtml(o.publication.nom)}</title>`,
    `<style>html,body{margin:0;height:100%;background:#2c2c2c}${feuille}</style></head>`,
    `<body><div class="sandbox-planche"><div id="fadi-racine"></div></div>`,
    `<script type="application/json" id="fadi-publication">${donnees}</script>`,
    `<script>${script}</script></body></html>`,
  ].join("\n");
}
