/**
 * Lecteur de présentation (cas 4, lot C2, volet P, étape 3 ; maquettes `familles/C2-Presentation/maquettes/p3/`, point 59
 * validé le 29.11.2026). Pur : ni DOM ni Three.js. Le lecteur ne lit que la scène préparée (étape 2) : il retrouve le plan
 * de vol dans `scenes[0].extras.fadi`, rejoue la progression unique (même courbe que l'aperçu de l'étape 1), dit le plan
 * courant, la coupe d'un passage d'étage, les chiffres de la page d'arrivée, la navigation au clavier et la version
 * (complète ou allégée) à charger.
 */
import { FORMAT_SCENE_PRESENTATION, type EtiquetteScene, type PlanScene } from "./scene-presentation.js";
import { type PlanDeVol, amortir, cameraALaProgression, instantsDesStations, planALaProgression, progressionVoisine } from "./plan-de-vol.js";
import { lireAnimationCalquesC2, type AnimationCalquesC2 } from "./presentation-calques.js";
import type { Vec3 } from "./vecteur.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

/** Champ de vision par défaut quand la scène n'en porte pas (aucun plan de vol). */
const CHAMP_DEFAUT = 50;

export interface SceneLecteur {
  readonly nom: string;
  readonly version: "complete" | "allegee";
  readonly plans: readonly PlanScene[];
  /** Plan de vol reconstitué (stations, visées, durées) pour `cameraALaProgression`. */
  readonly vol: PlanDeVol;
  readonly etiquettes: readonly EtiquetteScene[];
  readonly animationCalquesC2?: AnimationCalquesC2;
}

/** Lit la scène préparée ; `null` si ce n'est pas une scène de présentation. */
export function lireSceneLecteur(json: Json): SceneLecteur | null {
  const f = json["scenes"]?.[0]?.["extras"]?.["fadi"];
  if (!f || f["format"] !== FORMAT_SCENE_PRESENTATION) return null;
  const plans = (f["plans"] ?? []) as PlanScene[];
  const etiquettes = ((json["nodes"] ?? []) as Json[]).map((n) => n["extras"]?.["fadi"]?.["etiquette"] as EtiquetteScene | undefined).filter((e): e is EtiquetteScene => !!e);
  const animation = lireAnimationCalquesC2(f["animationCalquesC2"]);
  return {
    ...(animation ? { animationCalquesC2: animation } : {}),
    nom: typeof f["nom"] === "string" ? f["nom"] : "",
    version: f["version"] === "allegee" ? "allegee" : "complete",
    plans,
    vol: { champDeVision: typeof f["champDeVision"] === "number" ? f["champDeVision"] : CHAMP_DEFAUT, plans: plans.map((p) => ({ nature: p.nature, position: p.position, cible: p.cible, duree: p.duree, ...(p.texte ? { texte: p.texte } : {}) })) },
    etiquettes,
  };
}

/** Caméra et plan courant à la progression `t` ; `null` sans plan. */
export function cameraLecteur(s: SceneLecteur, t: number): { readonly position: Vec3; readonly cible: Vec3; readonly plan: number } | null {
  return cameraALaProgression(s.vol, t);
}

/** En mouvement réduit, chaque plan utilise sa station fixe, sans survol interpolé entre les stations. */
export function cameraLecteurSansTransition(s: SceneLecteur, t: number): ReturnType<typeof cameraLecteur> {
  const i = planCourantLecteur(s, t);
  const p = s.plans[i];
  return p ? { position: p.position, cible: p.cible, plan: i } : null;
}

export function planCourantLecteur(s: SceneLecteur, t: number): number {
  return s.plans.length === 0 ? -1 : planALaProgression(s.vol, Math.min(1, Math.max(0, t)));
}

/** Progression où se pose le plan `i` (point cliqué, bouton). */
export function progressionDuPlan(s: SceneLecteur, i: number): number {
  return instantsDesStations(s.vol)[i] ?? 0;
}

/** Cadence du lecteur natif. En mouvement réduit, l'image est une station du plan courant, jamais un trajet. */
export function progressionAfficheeLecteur(s: SceneLecteur, courante: number, visee: number, dt: number, mouvementReduit: boolean): number {
  if (mouvementReduit) {
    const plan = planCourantLecteur(s, visee);
    return plan < 0 ? 0 : progressionDuPlan(s, plan);
  }
  return courante < 0 ? visee : amortir(courante, visee, dt);
}

/**
 * Touche du clavier → nouvelle visée de la progression ; `null` si la touche n'est pas celle du lecteur. Flèches droite /
 * bas, Page bas et Espace = plan suivant ; flèches gauche / haut, Page haut = précédent ; Début = 0 ; Fin = 1.
 */
export function toucheLecteur(s: SceneLecteur, t: number, cle: string): number | null {
  if (cle === "Home") return 0;
  if (cle === "End") return 1;
  if (s.plans.length === 0) return null;
  if (cle === "ArrowRight" || cle === "ArrowDown" || cle === "PageDown" || cle === " ") return progressionVoisine(s.vol, t, 1);
  if (cle === "ArrowLeft" || cle === "ArrowUp" || cle === "PageUp") return progressionVoisine(s.vol, t, -1);
  return null;
}

/** Molette ou doigt : déplacement de la visée (pixels → progression), borné à [0, 1]. */
export function defilerLecteur(t: number, pixels: number, parPixel: number): number {
  return Math.min(1, Math.max(0, t + pixels * parPixel));
}

/** Coupe active (altitude, repère de la Planche) : celle du plan « niveau » courant ; `null` sinon. */
export function coupeLecteur(s: SceneLecteur, t: number): number | null {
  const p = s.plans[planCourantLecteur(s, t)];
  return p && p.nature === "niveau" && typeof p.coupe === "number" ? p.coupe : null;
}

/**
 * Chiffres de la page d'arrivée, tirés des étiquettes : niveaux distincts, locaux, surface totale. La surface est `null`
 * (non évaluée) dès qu'un local n'a pas la sienne : jamais une somme partielle présentée comme un total.
 */
export function chiffresLecteur(s: SceneLecteur): { readonly niveaux: number; readonly locaux: number; readonly surface: number | null } {
  const niveaux = new Set(s.etiquettes.map((e) => e.niveau).filter((n): n is string => n !== null)).size;
  const surface = s.etiquettes.length > 0 && s.etiquettes.every((e) => e.surface !== null) ? s.etiquettes.reduce((x, e) => x + (e.surface ?? 0), 0) : null;
  return { niveaux, locaux: s.etiquettes.length, surface };
}

/** Version à charger : allégée sur téléphone (écran étroit ou pointeur tactile) ou si la fluidité mesurée tombe sous 30 i/s. */
export const LARGEUR_TELEPHONE = 760;
export const IMAGES_PAR_SECONDE_MIN = 30;
export function versionLecteur(o: { readonly largeur: number; readonly tactile: boolean; readonly imagesParSeconde?: number }): "complete" | "allegee" {
  if (o.largeur < LARGEUR_TELEPHONE || o.tactile) return "allegee";
  if (o.imagesParSeconde !== undefined && o.imagesParSeconde < IMAGES_PAR_SECONDE_MIN) return "allegee";
  return "complete";
}

/** Repère de la Planche (Z vers le haut) → repère glTF de la scène (Y vers le haut), comme le nœud racine de l'export. */
export function versRepereGltf(v: Vec3): readonly [number, number, number] {
  return [v.x, v.z, -v.y];
}
