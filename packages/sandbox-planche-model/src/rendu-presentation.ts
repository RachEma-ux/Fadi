/**
 * Rendus lourds de la présentation par Blender (cas 4, lot C2, volet P, étape 7 ; maquette
 * `familles/C2-Presentation/maquettes/p7/`, point 63 validé le 30.11.2026). Pur : ni DOM ni Three.js.
 *
 * La Planche compose une commande de rendu (caméras des plans, images de la vidéo réparties selon les durées, soleil,
 * interrupteurs, sons) envoyée au pont Blender local (F23, lot 3 bis), avec la scène préparée de l'étape 2 à part.
 * Blender rend ce qu'on lui envoie, sans rien ajouter. La durée n'est jamais estimée d'avance : elle est mesurée sur
 * les premières images. Un rendu revient avec sa provenance, toujours non contractuelle.
 */
import { type Modele } from "./geometrie-libre.js";
import { type PlanDeVol, cameraALaProgression, plagesDuPlan, planDeVolPresente } from "./plan-de-vol.js";
import { INTERRUPTEURS_AMBIANCE, type InterrupteurAmbiance, cleDuPlan, interrupteurAmbiance, reglagesPresentationDe } from "./presentation.js";
import { type SoleilPublie } from "./publication-presentation.js";
import { type Vec3 } from "./vecteur.js";

export const FORMAT_COMMANDE_RENDU = "fadi-rendu-blender/1";
export type MoteurRendu = "cycles" | "eevee";
export const MOTEURS_RENDU: readonly MoteurRendu[] = ["cycles", "eevee"];
export const COTE_RENDU_MIN = 320;
export const COTE_RENDU_MAX = 7680;
export const ECHANTILLONS_MAX = 4096;
export const DUREE_VIDEO_MAX = 600;
export const IMAGES_PAR_SECONDE = 30;

/** Réglages du panneau Rendus (réglages, sans raccourci). */
export interface ReglagesRendu {
  readonly images: boolean;
  readonly video: boolean;
  readonly moteur: MoteurRendu;
  readonly echantillons: number;
  /** Taille des images par plan (pixels). */
  readonly image: { readonly largeur: number; readonly hauteur: number };
  /** Taille de la vidéo (pixels). */
  readonly cadreVideo: { readonly largeur: number; readonly hauteur: number };
  /** Durée de la vidéo (s), répartie selon les durées relatives des plans. */
  readonly dureeVideo: number;
}

export const REGLAGES_RENDU_DEFAUT: ReglagesRendu = {
  images: true,
  video: false,
  moteur: "cycles",
  echantillons: 256,
  image: { largeur: 3840, hauteur: 2160 },
  cadreVideo: { largeur: 1920, hauteur: 1080 },
  dureeVideo: 60,
};

export type MotifRendu = "plan-absent" | "sortie" | "moteur" | "echantillons" | "image" | "video-cadre" | "video-duree";

const coteValide = (n: unknown) => Number.isInteger(n) && (n as number) >= COTE_RENDU_MIN && (n as number) <= COTE_RENDU_MAX;
const cadreValide = (c: unknown) => typeof c === "object" && c !== null && coteValide((c as Record<string, unknown>)["largeur"]) && coteValide((c as Record<string, unknown>)["hauteur"]);

/** Contrôle des réglages contre le modèle (plan de vol accepté requis) ; vide = rendu possible. */
export function controlerReglagesRendu(m: Modele, r: ReglagesRendu): MotifRendu[] {
  const motifs: MotifRendu[] = [];
  if ((planDeVolPresente(m)?.plans.length ?? 0) === 0) motifs.push("plan-absent");
  if (!r.images && !r.video) motifs.push("sortie");
  if (!MOTEURS_RENDU.includes(r.moteur)) motifs.push("moteur");
  if (!Number.isInteger(r.echantillons) || r.echantillons < 1 || r.echantillons > ECHANTILLONS_MAX) motifs.push("echantillons");
  if (r.images && !cadreValide(r.image)) motifs.push("image");
  if (r.video && !cadreValide(r.cadreVideo)) motifs.push("video-cadre");
  if (r.video && !(Number.isFinite(r.dureeVideo) && r.dureeVideo >= 1 && r.dureeVideo <= DUREE_VIDEO_MAX)) motifs.push("video-duree");
  return motifs;
}

export interface CameraRendu {
  /** Index du plan dans le plan de vol accepté. */
  readonly plan: number;
  readonly cle: string;
  readonly position: Vec3;
  readonly cible: Vec3;
}

export interface CommandeRendu {
  readonly format: typeof FORMAT_COMMANDE_RENDU;
  readonly moteur: MoteurRendu;
  readonly echantillons: number;
  /** Champ de vision vertical (degrés), celui du plan de vol. */
  readonly champDeVision: number;
  /** Repère : celui de la Planche (Z vers le haut, mètres) ; la scène .glb envoyée à part suit le même. */
  readonly repere: "planche-z-haut";
  readonly images: { readonly largeur: number; readonly hauteur: number; readonly cameras: readonly CameraRendu[] } | null;
  readonly video: {
    readonly largeur: number;
    readonly hauteur: number;
    readonly imagesParSeconde: number;
    /** Une caméra par image de la vidéo, sur la trajectoire lissée de l'étape 1. */
    readonly cameras: readonly { readonly position: Vec3; readonly cible: Vec3 }[];
    /** Début (s) de chaque plan dans la vidéo, et son son s'il en a un (clé du plan, l'ambiance « son » allumée). */
    readonly plans: readonly { readonly plan: number; readonly debut: number; readonly son: string | null }[];
  } | null;
  readonly ambiance: Readonly<Record<InterrupteurAmbiance, boolean>>;
  /** Direction vers le soleil (repère de la Planche) ; `null` = ciel neutre, aucun soleil inventé. */
  readonly soleil: SoleilPublie | null;
}

/** Images de la vidéo : au moins deux, `dureeVideo × IMAGES_PAR_SECONDE` arrondi. */
export const imagesDeLaVideo = (dureeVideo: number): number => Math.max(2, Math.round(dureeVideo * IMAGES_PAR_SECONDE));

/**
 * Commande de rendu tirée du modèle : `null` si les réglages sont refusés (voir `controlerReglagesRendu`). Le soleil
 * vient de la vue (date et heure de la scène), passé par l'appelant ; rien n'est inventé.
 */
export function commandeRendu(m: Modele, r: ReglagesRendu, soleil: SoleilPublie | null): CommandeRendu | null {
  if (controlerReglagesRendu(m, r).length > 0) return null;
  const pv = planDeVolPresente(m) as PlanDeVol;
  const reglages = reglagesPresentationDe(m);
  const ambiance = Object.fromEntries(INTERRUPTEURS_AMBIANCE.map((k) => [k, interrupteurAmbiance(reglages, k)])) as Record<InterrupteurAmbiance, boolean>;
  const cameras = pv.plans.map((p, i): CameraRendu => ({ plan: i, cle: cleDuPlan(p), position: p.position, cible: p.cible }));
  let video: CommandeRendu["video"] = null;
  if (r.video) {
    const n = imagesDeLaVideo(r.dureeVideo);
    const images = Array.from({ length: n }, (_, k) => {
      const c = cameraALaProgression(pv, k / (n - 1))!;
      return { position: c.position, cible: c.cible };
    });
    const avecSon = ambiance.son;
    const plans = plagesDuPlan(pv).map((x, i) => {
      const cle = cleDuPlan(pv.plans[i]!);
      return { plan: i, debut: Math.round(x.debut * r.dureeVideo * 1000) / 1000, son: avecSon && reglages.sons?.[cle] ? cle : null };
    });
    video = { largeur: r.cadreVideo.largeur, hauteur: r.cadreVideo.hauteur, imagesParSeconde: IMAGES_PAR_SECONDE, cameras: images, plans };
  }
  return {
    format: FORMAT_COMMANDE_RENDU,
    moteur: r.moteur,
    echantillons: r.echantillons,
    champDeVision: pv.champDeVision,
    repere: "planche-z-haut",
    images: r.images ? { largeur: r.image.largeur, hauteur: r.image.hauteur, cameras } : null,
    video,
    ambiance,
    soleil,
  };
}

/**
 * Temps restant (s) d'après les durées mesurées des images déjà rendues ; `null` = non évalué (aucune mesure). Jamais
 * d'estimation a priori.
 */
export function tempsRestant(mesures: readonly number[], restantes: number): number | null {
  const m = mesures.filter((x) => Number.isFinite(x) && x > 0);
  if (m.length === 0 || restantes < 0) return null;
  return (m.reduce((s, x) => s + x, 0) / m.length) * restantes;
}

/** Provenance d'un rendu revenu de Blender (affichée et gardée avec l'image) ; toujours non contractuel. */
export interface ProvenanceRendu {
  readonly source: "blender";
  /** Version de Blender annoncée par le pont. */
  readonly version: string;
  readonly moteur: MoteurRendu;
  readonly echantillons: number;
  readonly largeur: number;
  readonly hauteur: number;
  /** Durée du rendu (s), mesurée par Blender. */
  readonly duree: number;
  /** Plan rendu (index et clé) ; `null` pour la vidéo. */
  readonly plan: { readonly index: number; readonly cle: string } | null;
  /** Date ISO de la scène préparée envoyée. */
  readonly scene: string;
  readonly rendLe: string;
  readonly nonContractuel: true;
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Contrôle d'une provenance reçue du pont (le pont n'est jamais cru sur parole). */
export function estProvenanceRendu(v: unknown): v is ProvenanceRendu {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (o["source"] !== "blender" || o["nonContractuel"] !== true) return false;
  if (typeof o["version"] !== "string" || o["version"].trim() === "" || o["version"].length > 40) return false;
  if (!MOTEURS_RENDU.includes(o["moteur"] as MoteurRendu)) return false;
  if (!Number.isInteger(o["echantillons"]) || (o["echantillons"] as number) < 1 || (o["echantillons"] as number) > ECHANTILLONS_MAX) return false;
  if (!coteValide(o["largeur"]) || !coteValide(o["hauteur"])) return false;
  if (!(typeof o["duree"] === "number" && Number.isFinite(o["duree"]) && o["duree"] >= 0)) return false;
  const p = o["plan"];
  if (p !== null && !(typeof p === "object" && p !== undefined && Number.isInteger((p as Record<string, unknown>)["index"]) && typeof (p as Record<string, unknown>)["cle"] === "string")) return false;
  return typeof o["scene"] === "string" && ISO.test(o["scene"]) && typeof o["rendLe"] === "string" && ISO.test(o["rendLe"]);
}

/** Bilan d'avancement du panneau : images faites, en cours, en attente, temps restant mesuré. */
export function avancementRendu(o: { readonly total: number; readonly faites: readonly number[] }): { readonly faites: number; readonly restantes: number; readonly part: number; readonly reste: number | null } {
  const faites = Math.min(o.total, o.faites.length);
  const restantes = Math.max(0, o.total - faites);
  return { faites, restantes, part: o.total > 0 ? faites / o.total : 0, reste: tempsRestant(o.faites, restantes) };
}
