/**
 * Lecteur de présentation (cas 4, lot C2, volet P, étape 3 ; maquettes `familles/C2-Presentation/maquettes/p3/`, point 59
 * validé le 29.11.2026). Pur : ni DOM ni Three.js. Le lecteur ne lit que la scène préparée (étape 2) : il retrouve le plan
 * de vol dans `scenes[0].extras.fadi`, rejoue la progression unique (même courbe que l'aperçu de l'étape 1), dit le plan
 * courant, la coupe d'un passage d'étage, les chiffres de la page d'arrivée, la navigation au clavier et la version
 * (complète ou allégée) à charger.
 */
import { destinationC2 } from "./navigation-c2.js";
import { FORMAT_SCENE_PRESENTATION, type EtiquetteScene, type PlanScene } from "./scene-presentation.js";
import type { ObjetEtiquete } from "./etiquettes-objets.js";
import { type PlanDeVol, cameraALaProgression, instantsDesStations, planALaProgression, progressionVoisine } from "./plan-de-vol.js";
import { CADRAGE_NEUTRE, type CadrageLecteur } from "./cadrage-lecteur.js";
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
  /** Porte d'entrée et baies vitrées étiquetées ; vide pour une scène préparée avant elles. */
  readonly objets: readonly ObjetEtiquete[];
  readonly animationCalquesC2?: AnimationCalquesC2;
}

/** Lit la scène préparée ; `null` si ce n'est pas une scène de présentation. */
export function lireSceneLecteur(json: Json): SceneLecteur | null {
  const f = json["scenes"]?.[0]?.["extras"]?.["fadi"];
  if (!f || f["format"] !== FORMAT_SCENE_PRESENTATION) return null;
  const plans = (f["plans"] ?? []) as PlanScene[];
  const etiquettes = ((json["nodes"] ?? []) as Json[]).map((n) => n["extras"]?.["fadi"]?.["etiquette"] as EtiquetteScene | undefined).filter((e): e is EtiquetteScene => !!e);
  const objets = ((json["nodes"] ?? []) as Json[]).map((n) => n["extras"]?.["fadi"]?.["objet"] as ObjetEtiquete | undefined).filter((o): o is ObjetEtiquete => !!o);
  const animation = lireAnimationCalquesC2(f["animationCalquesC2"]);
  return {
    ...(animation ? { animationCalquesC2: animation } : {}),
    nom: typeof f["nom"] === "string" ? f["nom"] : "",
    version: f["version"] === "allegee" ? "allegee" : "complete",
    plans,
    vol: { champDeVision: typeof f["champDeVision"] === "number" ? f["champDeVision"] : CHAMP_DEFAUT, plans: plans.map((p) => ({ nature: p.nature, position: p.position, cible: p.cible, duree: p.duree, ...(p.texte ? { texte: p.texte } : {}), ...(p.verticales === true ? { verticales: true as const } : {}) })) },
    etiquettes,
    objets,
  };
}

/** Objet étiqueté au plan courant : la porte d'entrée à l'arrivée et à son approche, les baies du local visité. */
export function objetDuPlan(p: PlanScene | undefined, o: ObjetEtiquete): boolean {
  if (!p) return false;
  return o.nature === "entree" ? p.nature === "arrivee" || p.nature === "entree" : p.nature === "local" && o.local === p.ref;
}

/** Caméra et plan courant à la progression `t` ; `null` sans plan. */
export function cameraLecteur(s: SceneLecteur, t: number): ReturnType<typeof cameraALaProgression> {
  return cameraALaProgression(s.vol, t);
}

/** Format d'écran pour lequel les plans vus de l'extérieur sont cadrés (bureau, 16 × 10). */
export const FORMAT_REFERENCE_LECTEUR = 16 / 10;
const PLANS_EXTERIEURS: ReadonlySet<string> = new Set(["arrivee", "ensemble"]);
const planExterieur = (p: PlanScene | undefined): boolean => p !== undefined && PLANS_EXTERIEURS.has(p.nature);
const adoucirRecul = (u: number): number => u * u * (3 - 2 * u);

/**
 * Recul de la caméra sur un écran plus étroit que la référence (téléphone) : les plans vus de l'extérieur (arrivée, vue
 * d'ensemble) gardent la largeur de champ du bureau, la caméra s'éloigne de sa visée d'autant. Les plans intérieurs ne
 * reculent jamais (la caméra sortirait des murs). Le facteur suit la progression, sans saut entre deux plans ; le plan de
 * vol enregistré n'est pas changé.
 */
export const reculEcranLecteur = (s: SceneLecteur, t: number, format: number): number => cadrageLecteur(s, t, format, null).facteur;

/** Valeur donnée par plan, menée sans saut d'une station à la suivante. */
function entreStations(s: SceneLecteur, t: number, valeur: (plan: number) => number): number {
  if (s.plans.length === 1) return valeur(0);
  const { plan, part } = etapeLecteur(s, t);
  const a = valeur(plan);
  return a + (valeur(plan + 1) - a) * adoucirRecul(part);
}

/**
 * Cadrage à la progression : celui de l'arrivée (`arrivee`) à son plan, ailleurs le seul recul de l'écran étroit. `ensemble` :
 * distance propre à une vue d'ensemble sur un écran en hauteur, sinon `null`. `leve` : cadrage d'un plan extérieur dont un
 * calque animé s'écarte, sinon `null`.
 */
export function cadrageLecteur(s: SceneLecteur, t: number, format: number, arrivee: CadrageLecteur | null, ensemble?: (plan: PlanScene) => number | null, leve?: (plan: PlanScene) => CadrageLecteur | null): CadrageLecteur {
  if (!s.plans.length) return CADRAGE_NEUTRE;
  const etroit = format > 0 && format < FORMAT_REFERENCE_LECTEUR ? FORMAT_REFERENCE_LECTEUR / format : 1;
  const recul = (p: PlanScene | undefined): number => (!p || !planExterieur(p) ? 1 : (p.nature === "ensemble" ? ensemble?.(p) : null) ?? etroit);
  const de = (j: number): CadrageLecteur => (arrivee && j === 0 && s.plans[0]!.nature === "arrivee" ? arrivee : (s.plans[j] && planExterieur(s.plans[j]) ? leve?.(s.plans[j]!) : null) ?? { ...CADRAGE_NEUTRE, facteur: recul(s.plans[j]) });
  return { facteur: entreStations(s, t, (j) => de(j).facteur), dx: entreStations(s, t, (j) => de(j).dx), dy: entreStations(s, t, (j) => de(j).dy) };
}

/** Caméra éloignée de sa visée du facteur donné (même direction, même visée). */
export function reculerCamera<C extends { readonly position: Vec3; readonly cible: Vec3 }>(c: C, facteur: number): C {
  if (facteur === 1) return c;
  const { position: p, cible: q } = c;
  return { ...c, position: { x: q.x + (p.x - q.x) * facteur, y: q.y + (p.y - q.y) * facteur, z: q.z + (p.z - q.z) * facteur } };
}

/** En mouvement réduit, chaque plan utilise sa station fixe, sans survol interpolé entre les stations. */
export function cameraLecteurSansTransition(s: SceneLecteur, t: number): ReturnType<typeof cameraLecteur> {
  const i = planCourantLecteur(s, t);
  const p = s.plans[i];
  return p ? { position: p.position, cible: p.cible, plan: i, ...(p.verticales === true ? { verticales: 1 } : {}) } : null;
}

export function planCourantLecteur(s: SceneLecteur, t: number): number {
  return s.plans.length === 0 ? -1 : planALaProgression(s.vol, Math.min(1, Math.max(0, t)));
}

/** Progression où se pose le plan `i` (point cliqué, bouton). */
export function progressionDuPlan(s: SceneLecteur, i: number): number {
  return instantsDesStations(s.vol)[i] ?? 0;
}

/**
 * Touche du clavier → nouvelle visée de la progression ; `null` si la touche n'est pas celle du lecteur. Flèches droite /
 * bas, Page bas et Espace = plan suivant ; flèches gauche / haut, Page haut = précédent ; Début = 0 ; Fin = 1.
 */
export function toucheLecteur(s: SceneLecteur, t: number, cle: string): number | null {
  return destinationC2(cle, 0, 1, (sens) => s.plans.length === 0 ? null : progressionVoisine(s.vol, t, sens));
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

/** Station en cours et part du chemin jusqu'à la suivante (0 à 1). */
export function etapeLecteur(s: SceneLecteur, t: number): { readonly plan: number; readonly part: number } {
  const k = instantsDesStations(s.vol), n = s.plans.length, u = Math.min(1, Math.max(0, t));
  let i = 0;
  while (i < n - 2 && u > k[i + 1]!) i++;
  const larg = n > 1 ? k[i + 1]! - k[i]! : 0;
  return { plan: i, part: larg > 1e-12 ? Math.min(1, Math.max(0, (u - k[i]!) / larg)) : 0 };
}

/** Repère de la Planche (Z vers le haut) → repère glTF de la scène (Y vers le haut), comme le nœud racine de l'export. */
export function versRepereGltf(v: Vec3): readonly [number, number, number] {
  return [v.x, v.z, -v.y];
}

/** Hauteur du soleil (degrés) à partir de laquelle le lecteur passe du ciel du soir au ciel de jour (P.118 bis). */
export const HAUTEUR_SOLEIL_JOUR = 12;

export type MomentLecteur = "neutre" | "nuit" | "crepuscule" | "jour" | "uniforme";

/** Éclairage de la scène du lecteur : couleurs `0xRRGGBB` de la scène 3D, intensités Three.js. */
export interface EclairageLecteur {
  readonly moment: MomentLecteur;
  /** Dégradé du ciel, du haut vers l'horizon (positions 0 à 1) ; `null` = fond uni de la visionneuse. */
  readonly ciel: readonly { readonly position: number; readonly couleur: string }[] | null;
  readonly brume: { readonly couleur: number; readonly proche: number; readonly lointain: number } | null;
  readonly hemisphere: { readonly ciel: number; readonly sol: number; readonly intensite: number };
  readonly soleil: { readonly couleur: number; readonly intensite: number };
  readonly exposition: number;
  /** Lumières chaudes posées dans les locaux (au plus `max`, intensité de chacune). */
  readonly lampes: { readonly max: number; readonly intensite: number };
  /**
   * Halo des baies éclairées : force, seuil de clarté à partir duquel une surface rayonne, et lueur donnée aux vitrages.
   * `null` de jour : aucune baie n'est éclairée, et un sol clair au soleil voilerait toute l'image.
   */
  readonly halo: { readonly force: number; readonly seuil: number; readonly vitres: number } | null;
}
const HALO_SOIR = { force: 0.55, seuil: 0.82, vitres: 1.4 };

/**
 * Éclairage de la copie montrée sans la position du terrain, quand elle porte sa lumière calculée : un ciel de la même clarté
 * partout, sans soleil, sans ombre portée ni lampe. Rien n'y dit l'heure, la saison ou le nord.
 */
export const eclairageUniforme = (environnement: boolean): EclairageLecteur => ({
  moment: "uniforme",
  ciel: environnement ? [{ position: 0, couleur: "#dbe3ea" }, { position: 1, couleur: "#dbe3ea" }] : null,
  brume: null,
  hemisphere: { ciel: 0xffffff, sol: 0xffffff, intensite: 0 },
  soleil: { couleur: 0xffffff, intensite: 0 },
  exposition: 1,
  lampes: { max: 0, intensite: 0 },
  halo: null,
});

/** Direction vers le soleil du lecteur, dans le repère de la scène ; sans soleil de la vue, une direction fixe du dehors. */
export function directionSoleilLecteur(environnement: boolean, soleil: Vec3 | null): readonly [number, number, number] {
  return environnement && soleil && soleil.z > 0 ? versRepereGltf(soleil) : [-20, 30, 26];
}

/**
 * Éclairage du lecteur selon l'ambiance (P.118 bis, constat b). Avant : avec l'environnement, le ciel, la brume, la
 * lumière d'ambiance et la couleur du soleil étaient ceux du soir quelle que soit la hauteur du soleil de la vue ; un
 * soleil réglé à 11 h donnait un crépuscule et des intérieurs très sombres. Désormais la hauteur du soleil décide :
 * nuit (aucun soleil, ou sous l'horizon), crépuscule (sous `HAUTEUR_SOLEIL_JOUR`, l'ambiance des maquettes p3a à p3c),
 * jour (au-dessus : ciel clair, soleil blanc, lumière d'ambiance qui éclaire aussi les locaux). Sans environnement :
 * l'éclairage neutre de la visionneuse, inchangé.
 */
export function eclairageLecteur(environnement: boolean, soleil: Vec3 | null): EclairageLecteur {
  if (!environnement)
    return { moment: "neutre", ciel: null, brume: null, hemisphere: { ciel: 0xffffff, sol: 0x55524c, intensite: 1.5 }, soleil: { couleur: 0xffffff, intensite: 1.6 }, exposition: 1, lampes: { max: 0, intensite: 0 }, halo: HALO_SOIR };
  const n = soleil ? Math.hypot(soleil.x, soleil.y, soleil.z) : 0;
  const hauteur = soleil && n > 0 ? (Math.asin(Math.max(-1, Math.min(1, soleil.z / n))) * 180) / Math.PI : -90;
  const soir = [{ position: 0, couleur: "#1b2336" }, { position: 0.55, couleur: "#5a5470" }, { position: 0.8, couleur: "#c98a68" }, { position: 1, couleur: "#e8b588" }];
  if (hauteur >= HAUTEUR_SOLEIL_JOUR)
    return {
      moment: "jour",
      ciel: [{ position: 0, couleur: "#5d8fc9" }, { position: 0.6, couleur: "#a9c8e6" }, { position: 1, couleur: "#e4eef5" }],
      brume: { couleur: 0xd6e2ec, proche: 60, lointain: 260 },
      hemisphere: { ciel: 0xe6eef8, sol: 0x6b6257, intensite: 1.8 },
      soleil: { couleur: 0xfff4e2, intensite: 2.6 },
      exposition: 1,
      lampes: { max: 0, intensite: 0 },
      halo: null,
    };
  if (hauteur > 0)
    return { moment: "crepuscule", ciel: soir, brume: { couleur: 0x6a5f72, proche: 30, lointain: 160 }, hemisphere: { ciel: 0x8a90b8, sol: 0x3a3028, intensite: 0.9 }, soleil: { couleur: 0xffb27a, intensite: 2.0 }, exposition: 1.05, lampes: { max: 12, intensite: 4 }, halo: HALO_SOIR };
  return { moment: "nuit", ciel: soir, brume: { couleur: 0x6a5f72, proche: 30, lointain: 160 }, hemisphere: { ciel: 0x8a90b8, sol: 0x3a3028, intensite: 0.9 }, soleil: { couleur: 0xffb27a, intensite: 0.6 }, exposition: 1.05, lampes: { max: 12, intensite: 4 }, halo: HALO_SOIR };
}
