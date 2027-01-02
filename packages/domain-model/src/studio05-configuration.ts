import { familles, modes, vues } from "./studio05-choix.js";
import { ReferenceDiagrammeEtudeSchema, SiteContextSchema, type ContexteSiteStudio05, type ReferenceDiagrammeEtude } from "./studio-etude.js";
import { LimiteEmpriseSchema, type LimiteEmprise } from "./studio05-limite-emprise.js";
import { OmbresEtudeSchema, type OmbresEtude } from "./studio05-ombres.js";
import { lireRecit, type EntreeRecit } from "./studio05-recit.js";
import { z } from "zod";

/**
 * T12-5b · référence d'un jeu de contexte GeoData retenue par l'étude : identifiant, révision, couches importées et date,
 * jamais une copie des objets, ni géométrie, centre ou emprise (objets stricts : tout autre champ est refusé). L'étude
 * relit le jeu dans GeoData à chaque retour.
 */
export const FORMAT_CONTEXTE_GEODATA_STUDIO05 = "studio05.contexte-geodata/1";
export const CONTEXTES_GEODATA_MAX_STUDIO05 = 10;
const identifiantGeoData = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
export const ContexteGeoDataStudio05Schema = z.strictObject({
  format: z.literal(FORMAT_CONTEXTE_GEODATA_STUDIO05),
  jeuId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
  revision: z.int().positive().max(2147483647),
  /** Nom du jeu à l'import, privé à son propriétaire : absent d'un export, retiré par le serveur pour un autre lecteur. */
  nom: z.string().trim().min(1).max(120).optional(),
  couches: z.array(z.strictObject({ coucheId: identifiantGeoData, versionId: identifiantGeoData, objets: z.int().min(0).max(1_000_000) }))
    .min(1).max(50).refine((c) => new Set(c.map((x) => x.coucheId)).size === c.length),
  importeLe: z.iso.datetime(),
  /**
   * GEO-479 : le jeu est borné par une zone d'étude de son auteur. Ni le nom ni le contour de la zone ; absent pour un
   * carré, pour que l'empreinte des études déjà scellées ne change pas.
   */
  bornage: z.literal("zone").optional(),
});
export type ContexteGeoDataStudio05 = z.infer<typeof ContexteGeoDataStudio05Schema>;

/**
 * Configuration avec ses jeux retenus : sans jeu, le champ est absent (jamais une liste vide), pour que l'empreinte
 * d'une étude scellée ou comparée sans jeu ne change pas.
 */
export function avecContextesGeoData<T extends { contextesGeoData?: ContexteGeoDataStudio05[] }>(configuration: T, jeux: readonly ContexteGeoDataStudio05[]): T {
  const { contextesGeoData: _avant, ...reste } = configuration;
  return (jeux.length ? { ...reste, contextesGeoData: [...jeux] } : reste) as T;
}
export const ContextesGeoDataStudio05Schema = z.array(ContexteGeoDataStudio05Schema).max(CONTEXTES_GEODATA_MAX_STUDIO05)
  .refine((l) => new Set(l.map((x) => x.jeuId)).size === l.length);

/** E44 (STU-151) : rôle qu'une référence tient dans l'étude, donné par la personne ; absent tant qu'elle ne l'a pas dit. */
export const ROLES_REFERENCE_STUDIO05 = ["geodata", "terrain", "bim", "climat", "mobilite", "reglements"] as const;
export type RoleReferenceStudio05 = (typeof ROLES_REFERENCE_STUDIO05)[number];
/** E44 (STU-163) : sections que l'auteur peut retirer du dossier ; les limites n'en font pas partie. */
export const SECTIONS_DOSSIER_STUDIO05 = ["contexte", "sources", "recit"] as const;
export type SectionDossierStudio05 = (typeof SECTIONS_DOSSIER_STUDIO05)[number];

interface ReferenceBrouillonStudio05 {
  id: string;
  titre: string;
  empreinte: string;
  role?: RoleReferenceStudio05;
}

interface CadreBrouillonStudio05 {
  nom: string;
  question: string;
  territoire: string;
  phase: string;
  scenario: string;
}

interface EtatGlobeStudio05 {
  camera: { lon: number; lat: number; zoom: number };
  code: string;
  marqueur: string;
  /** Absente tant que la personne n'a rien filtré : aucune source ne déclare sa catégorie d'office. */
  categorie?: "bld" | "geo" | "env";
  pays: string;
  notice: string;
  catalogue: { id: string; revision: string } | null;
}

/** Présentation et saisie d'un brouillon historique. Les droits et la révision serveur relèvent du contrat d'étude. */
export interface ConfigurationStudio05 {
  schema: "studio05-brouillon/1" | "studio05-brouillon/2";
  contexteSite?: ContexteSiteStudio05;
  cadre: CadreBrouillonStudio05;
  revision: number;
  references: ReferenceBrouillonStudio05[];
  poids: number[];
  contraintes: boolean;
  mode: string;
  vue: string;
  couleurs: Record<"Bâti" | "Végétation" | "Eau" | "Voirie", string>;
  /** Cartes du prototype (sans référence) et cartes `studio05-recit/2` à référence enregistrée (ASP-L13a). */
  recit: EntreeRecit[];
  globe?: EtatGlobeStudio05;
  /**
   * Diagramme GeoData publié choisi dans Présenter › Vues (GDE-L12b). Facultatif et absent sans choix :
   * une étude sans diagramme garde sa configuration à l'identique. Relu par GeoData à chaque affichage.
   */
  diagramme?: ReferenceDiagrammeEtude;
  famille?: number;
  formulaire?: CadreBrouillonStudio05;
  onglet?: string;
  /** T12-5b : jeux de contexte GeoData retenus (références seulement). */
  contextesGeoData?: ContexteGeoDataStudio05[];
  /** X-229 : limite d'emprise au sol déclarée, écrite par le serveur seulement (nom et empreinte du document). */
  limiteEmprise?: LimiteEmprise;
  /** E44 : sections retirées du dossier ; absent quand il est complet, pour que l'empreinte d'une étude ne change pas. */
  sectionsRetirees?: SectionDossierStudio05[];
  /** Point récepteur et obstacles saisis dans Analyser ; absent sans saisie. */
  ombres?: OmbresEtude;
}

const objet = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max;
const contient = (liste: readonly string[], v: unknown) =>
  typeof v === "string" && liste.includes(v);
const dansIntervalle = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

function estCadre(raw: unknown): raw is CadreBrouillonStudio05 {
  return objet(raw) &&
    texte(raw.nom, 150) &&
    texte(raw.territoire, 150) &&
    texte(raw.question, 1500) &&
    contient(["Opportunité", "Faisabilité", "Conception", "Évaluation"], raw.phase) &&
    contient(["A", "B", "C"], raw.scenario);
}

function estGlobe(raw: unknown): raw is EtatGlobeStudio05 {
  return objet(raw) &&
    objet(raw.camera) &&
    dansIntervalle(raw.camera.lon, -180, 180) &&
    dansIntervalle(raw.camera.lat, -85, 85) &&
    dansIntervalle(raw.camera.zoom, 0.72, 5) &&
    [raw.pays, raw.notice, raw.code, raw.marqueur].every((v) => texte(v, 200)) &&
    (raw.categorie === undefined || contient(["bld", "geo", "env"], raw.categorie)) &&
    (raw.catalogue === null ||
      (objet(raw.catalogue) &&
        texte(raw.catalogue.id, 200) &&
        raw.catalogue.id.length > 0 &&
        texte(raw.catalogue.revision, 200) &&
        raw.catalogue.revision.length > 0));
}

function verifierAbsenceProjet(document: object): void {
  const reste: unknown[] = [document];
  const vus = new WeakSet<object>();
  while (reste.length) {
    const valeur = reste.pop();
    if (valeur === null || typeof valeur !== "object" || vus.has(valeur)) continue;
    vus.add(valeur);
    if (Object.hasOwn(valeur, "projectId")) {
      throw new Error("Clé réservée : projectId.");
    }
    for (const enfant of Object.values(valeur)) reste.push(enfant);
  }
}

export function lireConfigurationStudio05(raw: unknown): ConfigurationStudio05 {
  if (!objet(raw) || (raw.schema !== "studio05-brouillon/1" && raw.schema !== "studio05-brouillon/2")) {
    throw new Error("Format de configuration inconnu.");
  }
  verifierAbsenceProjet(raw);
  if (raw.schema === "studio05-brouillon/2") {
    const contexte = SiteContextSchema.safeParse(raw.contexteSite);
    if (!contexte.success ||
        new Set(contexte.data.perimetres.map(perimetre => perimetre.role)).size !== contexte.data.perimetres.length) {
      throw new Error("Contexte de site invalide.");
    }
  }
  if (!estCadre(raw.cadre) || !Number.isSafeInteger(raw.revision) || Number(raw.revision) < 0) {
    throw new Error("Cadrage invalide.");
  }
  if (
    !Array.isArray(raw.references) ||
    raw.references.length > 10000 ||
    !raw.references.every((r) => objet(r) && texte(r.id, 120) && r.id && texte(r.titre, 2000) && texte(r.empreinte, 256) &&
      (r.role === undefined || contient(ROLES_REFERENCE_STUDIO05, r.role))) ||
    new Set(raw.references.map((r) => r.id)).size !== raw.references.length
  ) {
    throw new Error("Références invalides.");
  }
  if (
    !Array.isArray(raw.poids) ||
    raw.poids.length !== 4 ||
    !raw.poids.every((n) => Number.isInteger(n) && n >= 0 && n <= 100) ||
    typeof raw.contraintes !== "boolean"
  ) {
    throw new Error("Critères invalides.");
  }
  const couleurs = raw.couleurs;
  if (
    !objet(couleurs) ||
    Object.keys(couleurs).length !== 4 ||
    !["Bâti", "Végétation", "Eau", "Voirie"].every(
      (k) => typeof couleurs[k] === "string" && /^#[0-9a-f]{6}$/i.test(couleurs[k] as string),
    ) ||
    !contient(modes, raw.mode) ||
    !contient(vues, raw.vue)
  ) {
    throw new Error("Présentation invalide.");
  }
  // Le format de brouillon (/1 sans contexte, /2 avec contexte) ne change pas : chaque carte porte son propre format.
  lireRecit(raw.recit);
  if (raw.globe !== undefined && !estGlobe(raw.globe)) {
    throw new Error("Globe invalide.");
  }
  if (raw.diagramme !== undefined && !ReferenceDiagrammeEtudeSchema.safeParse(raw.diagramme).success) {
    throw new Error("Diagramme invalide.");
  }
  if (
    raw.famille !== undefined &&
    (!Number.isInteger(raw.famille) || !dansIntervalle(raw.famille, 0, familles.length - 1))
  ) {
    throw new Error("Famille invalide.");
  }
  if (raw.formulaire !== undefined && !estCadre(raw.formulaire)) {
    throw new Error("Formulaire invalide.");
  }
  if (
    raw.onglet !== undefined &&
    !contient(["globe-map", "cadrer", "donnees", "analyser", "comparer", "presenter", "livrer"], raw.onglet)
  ) {
    throw new Error("Onglet invalide.");
  }
  if (raw.contextesGeoData !== undefined && !ContextesGeoDataStudio05Schema.safeParse(raw.contextesGeoData).success) {
    throw new Error("Contextes GeoData invalides.");
  }
  if (raw.limiteEmprise !== undefined && !LimiteEmpriseSchema.safeParse(raw.limiteEmprise).success) {
    throw new Error("Limite d'emprise invalide.");
  }
  const retirees = raw.sectionsRetirees;
  if (retirees !== undefined && (!Array.isArray(retirees) || new Set(retirees).size !== retirees.length
      || !retirees.every((s) => contient(SECTIONS_DOSSIER_STUDIO05, s)))) {
    throw new Error("Sections du dossier invalides.");
  }
  if (raw.ombres !== undefined && !OmbresEtudeSchema.safeParse(raw.ombres).success) {
    throw new Error("Obstacles invalides.");
  }
  return raw as unknown as ConfigurationStudio05;
}
