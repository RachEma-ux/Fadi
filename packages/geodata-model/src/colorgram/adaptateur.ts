/**
 * Colorgram CG-E2 — contrat commun des adaptateurs de rendu et présentation figée pour Studio (#692, contrat §7 et §8).
 *
 * Pur (ni moteur 3D, ni MapLibre, ni DOM). Les adaptateurs 2D et 3D lisent le **même** résolveur (`resolvePalette`) :
 * - `resultat2D` exprime le rendu de la carte 2D (CG-E1) au format commun `GeoStyleResultV1` ;
 * - `renduColorgram3D` traduit le style appliqué en matériaux de présentation pour les groupes de rendu qu'une scène
 *   **déclare** pour chaque rôle (aucune correspondance devinée sur un nom de calque) ; un rôle sans groupe est
 *   « NO_GEOMETRY » (la scène n'en a pas) ou « UNSUPPORTED » (la scène ne sait pas le rendre), jamais inventé ;
 * - `creerGardeRevision` : une réponse tardive ne remplace jamais une révision demandée plus récemment ;
 * - `presentationStudio` : instantané de la **carte enregistrée** (jamais le brouillon, ni verrous, favoris ou
 *   historique) ; `actualiserPresentation` est la commande explicite « Actualiser le style depuis GeoData ».
 * La palette n'entre dans aucun calcul : elle ne touche ni géométrie, ni terrain, ni résultat d'analyse.
 */
import { originalColorgramPalette, validatePalette } from "./palette.js";
import { COLORGRAM_DEFAULT_PROFILE, resolvePalette } from "./resolveur.js";
import { estPaletteOrigine, renduColorgram2D } from "./rendu.js";
import { COLORGRAM_ROLES, type Hex, type PaletteV1, type Role, type StyleApplique } from "./types.js";

export type MotifIgnore = "NO_GEOMETRY" | "PROTECTED" | "UNSUPPORTED";

/** Résultat commun d'un adaptateur : rôles appliqués et rôles ignorés avec leur motif, pour une révision de style. */
export interface GeoStyleResultV1 {
  readonly styleRevision: string;
  readonly appliedRoles: readonly Role[];
  readonly skipped: readonly { readonly role: Role; readonly reason: MotifIgnore }[];
}

/** Carte 2D (CG-E1) au format commun : un fond image protège les couleurs, un rôle sans calque n'est pas pris en charge. */
export function resultat2D(applique: PaletteV1, fond: "neutre" | "image"): GeoStyleResultV1 {
  const r = renduColorgram2D(applique, fond);
  const peints = new Set(r.peintures.map((p) => p.calque));
  const ignores = new Map(r.nonRendus.map((n) => [n.role, n.motif === "fond-image" ? "PROTECTED" as const : "UNSUPPORTED" as const]));
  const appliedRoles = COLORGRAM_ROLES.filter((role) => !ignores.has(role) && applique.bindings[role] !== null && peintureDe(role, peints));
  return { styleRevision: resolvePalette(applique).styleRevision, appliedRoles, skipped: COLORGRAM_ROLES.flatMap((role) => (ignores.has(role) ? [{ role, reason: ignores.get(role)! }] : [])) };
}

const CALQUES_ROLE_2D: Readonly<Record<Role, readonly string[]>> = {
  ground: ["gd-fond-neutre"], vegetation: [], roads: [], buildings: [],
  studyBoundary: ["gd-zones-remplissage", "gd-zones-contour", "gd-zones-points"],
};
const peintureDe = (role: Role, peints: ReadonlySet<string>) => CALQUES_ROLE_2D[role].some((c) => peints.has(c));

/**
 * Scène 3D telle que son moteur la déclare : pour chaque rôle, les groupes de rendu **déjà présents** qu'il peut
 * colorer (matériau sol, volumes de contexte, voirie, végétation, ligne projetée de la zone d'étude).
 * - rôle absent de `groupes` : la scène ne sait pas le rendre (« UNSUPPORTED ») ;
 * - liste vide : la scène le sait mais n'a aucune géométrie chargée (« NO_GEOMETRY ») ;
 * - `proteges` : rôles dont les couleurs appartiennent à un fournisseur (texture, tuiles 3D) : jamais recolorés.
 */
export interface Scene3D {
  readonly groupes: Partial<Readonly<Record<Role, readonly string[]>>>;
  readonly proteges?: readonly Role[];
}

export interface MateriauPresentation { readonly role: Role; readonly groupe: string; readonly couleur: Hex }
export interface RenduColorgram3D { readonly materiaux: readonly MateriauPresentation[]; readonly resultat: GeoStyleResultV1 }

/**
 * Matériaux de présentation pour une scène 3D. Seuls les rôles affectés sont appliqués (un rôle libre garde le matériau
 * natif de la scène) ; la palette d'origine n'applique rien. Les éclairages et ombres du moteur font varier l'apparence,
 * pas les HEX rendus ici. Les matériaux BIM, de sélection ou de signalétique ne sont jamais des groupes de cette scène.
 */
export function renduColorgram3D(applique: PaletteV1, scene: Scene3D): RenduColorgram3D {
  const style = resolvePalette(applique);
  if (estPaletteOrigine(applique)) return { materiaux: [], resultat: { styleRevision: style.styleRevision, appliedRoles: [], skipped: [] } };
  const proteges = new Set(scene.proteges ?? []);
  const materiaux: MateriauPresentation[] = [];
  const appliedRoles: Role[] = [];
  const skipped: { role: Role; reason: MotifIgnore }[] = [];
  for (const role of COLORGRAM_ROLES) {
    if (applique.bindings[role] === null) continue;
    const groupes = scene.groupes[role];
    if (proteges.has(role)) { skipped.push({ role, reason: "PROTECTED" }); continue; }
    if (groupes === undefined) { skipped.push({ role, reason: "UNSUPPORTED" }); continue; }
    if (!groupes.length) { skipped.push({ role, reason: "NO_GEOMETRY" }); continue; }
    for (const groupe of [...new Set(groupes)]) materiaux.push({ role, groupe, couleur: style.roles[role] });
    appliedRoles.push(role);
  }
  return { materiaux, resultat: { styleRevision: style.styleRevision, appliedRoles, skipped } };
}

/**
 * Garde de révision : chaque demande reçoit un jeton croissant ; seule la réponse au dernier jeton est appliquée
 * (une réponse tardive d'une demande plus ancienne est écartée). `rejouer` donne la dernière demande, à réappliquer
 * quand une géométrie compatible apparaît après chargement.
 */
export interface GardeRevision<T> {
  demander(valeur: T): number;
  estActuelle(jeton: number): boolean;
  derniere(): T | undefined;
}
export function creerGardeRevision<T>(): GardeRevision<T> {
  let jeton = 0;
  let valeur: T | undefined;
  return {
    demander(v) { jeton += 1; valeur = v; return jeton; },
    estActuelle(j) { return j === jeton; },
    derniere() { return valeur; },
  };
}

/**
 * Présentation GeoData reçue par Studio (« Analyse du Site de Projet ») : instantané de la carte **enregistrée**, à sa
 * révision ; `palette: null` = couleurs natives (ancienne carte ou style retiré). Les références de sources, l'emprise
 * et les droits passent par les contrats GeoData / Studio existants, pas par ce modèle.
 */
export interface PresentationGeoStudioV1 {
  readonly schemaVersion: 1;
  readonly sourceMapId: string;
  readonly sourceMapRevision: string;
  readonly palette: PaletteV1 | null;
  readonly style: StyleApplique;
}

/** Carte enregistrée telle que l'API la renvoie (`GET /geodata/api/cartes/:id`) : seuls ces champs sont lus. */
export interface CarteEnregistreeColorgram {
  readonly id: string;
  readonly revision: number | string;
  readonly colorgram: { readonly palette: unknown } | null;
}

export function presentationStudio(carte: CarteEnregistreeColorgram): PresentationGeoStudioV1 {
  const lue = carte.colorgram ? validatePalette(carte.colorgram.palette) : null;
  // Les verrous sont propres à l'édition : Studio ne les reçoit pas.
  const palette = lue && lue.ok ? { ...lue.value, colors: lue.value.colors.map((c) => ({ ...c, locked: false })) } : null;
  return {
    schemaVersion: 1, sourceMapId: carte.id, sourceMapRevision: String(carte.revision),
    palette, style: resolvePalette(palette ?? originalColorgramPalette(), COLORGRAM_DEFAULT_PROFILE),
  };
}

/**
 * « Actualiser le style depuis GeoData » : seule voie de changement d'une présentation figée. Une carte d'une autre
 * source est refusée ; un style identique ne crée pas de nouvelle révision (aucun calcul Studio n'est relancé de toute
 * façon : la présentation n'en est pas une entrée).
 */
export function actualiserPresentation(figee: PresentationGeoStudioV1, carte: CarteEnregistreeColorgram):
  { readonly ok: true; readonly presentation: PresentationGeoStudioV1; readonly change: boolean } | { readonly ok: false; readonly motif: "autre-carte" } {
  if (carte.id !== figee.sourceMapId) return { ok: false, motif: "autre-carte" };
  const nouvelle = presentationStudio(carte);
  // Comparaison de l'état de rendu effectif (rôles affectés ou libres, couleurs, couleurs natives), pas des seuls HEX
  // résolus : un rôle désaffecté dont la couleur égale le défaut natif garde la même révision de style.
  const change = etatRendu(nouvelle.palette) !== etatRendu(figee.palette);
  return { ok: true, presentation: change ? nouvelle : figee, change };
}

/** Relecture d'une présentation rangée par Studio : reconstruite depuis la palette (un style écrit à la main est ignoré). */
export function lirePresentationStudio(x: unknown): PresentationGeoStudioV1 | null {
  if (typeof x !== "object" || x === null) return null;
  const v = x as Record<string, unknown>;
  if (v["schemaVersion"] !== 1 || typeof v["sourceMapId"] !== "string" || !v["sourceMapId"] || typeof v["sourceMapRevision"] !== "string") return null;
  if (v["palette"] !== null && validatePalette(v["palette"]).ok !== true) return null;
  const p = presentationStudio({ id: v["sourceMapId"], revision: v["sourceMapRevision"], colorgram: v["palette"] === null ? null : { palette: v["palette"] } });
  const style = v["style"] as Record<string, unknown> | undefined;
  return style && style["styleRevision"] === p.style.styleRevision ? p : null;
}

/** Clé canonique de ce qu'un adaptateur rend : « natif » pour une palette absente ou d'origine. */
function etatRendu(p: PaletteV1 | null): string {
  if (!p || estPaletteOrigine(p)) return "natif";
  const hex = new Map(p.colors.map((c) => [c.id, c.hex.toUpperCase()]));
  return JSON.stringify(COLORGRAM_ROLES.map((r) => { const id = p.bindings[r]; return id === null ? null : hex.get(id) ?? null; }));
}
