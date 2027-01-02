import { z } from "zod";
import { MOTIFS_UNITE_PARCELLE } from "./site-projet.js";

const texte = z.string().trim().min(1);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const RevisionEtudeSchema = z.strictObject({ id: texte, revision: texte });
export type RevisionEtude = z.infer<typeof RevisionEtudeSchema>;
const revision = RevisionEtudeSchema;
const repere = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("geographic"), crs: z.literal("OGC:CRS84") }),
  z.strictObject({ type: z.literal("cadastral"), crs: texte, unite: texte }),
  z.strictObject({ type: z.literal("local"), origine: revision, unite: texte }),
]);
const surface = z.strictObject({ m2: z.number().nonnegative(), source: revision });
export const SiteContextSchema = z.strictObject({
  format: z.literal("fadi.site-context/1"), site: revision,
  qualificationParcelle: z.strictObject({
    etat: z.literal("non évaluée"),
    motif: z.enum(MOTIFS_UNITE_PARCELLE),
    uniteRecue: z.string().nullable(),
  }).optional(),
  perimetres: z.array(z.strictObject({
    role: z.enum(["parcelle-juridique", "zone-etude", "contexte", "comparaison"]),
    geometrie: revision, repere, surfaceDeclaree: surface.nullable(), surfaceMesuree: surface.nullable(),
    /**
     * Périmètre tiré du contour indicatif du site (zone WGS 84, KML / KMZ importé ou tracé), jamais d'une zone GeoData
     * choisie ni d'une parcelle cadastrale : géométrie et surface sont des estimations (arbitrage du 21 décembre 2026).
     */
    estimee: z.literal(true).optional(),
    /**
     * Revue G2 (21 décembre 2026) : site privé GeoData d'où vient ce contour estimé (KML, tracé ou sélection), avec son
     * identifiant et sa révision en consultation et en stockage ; à l'export, la nature seule.
     */
    origine: z.strictObject({ genre: z.enum(["kml", "dessin", "selection"]), geometrie: revision.optional() }).optional(),
  })),
  transformations: z.array(z.strictObject({ depuis: repere, vers: repere, methode: revision })),
});
export type ContexteSiteStudio05 = z.infer<typeof SiteContextSchema>;

export const SelectionContexteStudio05Schema = z.strictObject({
  site: revision,
  zones: z.array(z.strictObject({
    role: z.enum(["zone-etude", "contexte", "comparaison"]),
    zone: revision,
  })).max(3).refine(zones => new Set(zones.map(zone => zone.role)).size === zones.length),
  /** Demande de la personne : une estimation déjà retirée ne revient jamais d'elle-même (STU-671). */
  reprendreEstimation: z.literal(true).optional(),
});
export type SelectionContexteStudio05 = z.infer<typeof SelectionContexteStudio05Schema>;

export function selectionDuContexteStudio05(contexte: ContexteSiteStudio05): SelectionContexteStudio05 {
  return {
    site: contexte.site,
    // Ni la parcelle ni le contour estimé du site ne sont des zones GeoData choisies : le serveur les relit du site.
    zones: contexte.perimetres.flatMap(perimetre => perimetre.role === "parcelle-juridique" || perimetre.estimee
      ? []
      : [{ role: perimetre.role, zone: perimetre.geometrie }]),
  };
}

/** Donnée réelle qui remplace le contour estimé du site : une zone GeoData choisie, ou une parcelle dont la surface est connue. */
export function aDonneeReelle({ perimetres }: Pick<ContexteSiteStudio05, "perimetres">): boolean {
  return perimetres.some(p => !p.estimee && (p.role === "zone-etude"
    || (p.role === "parcelle-juridique" && (p.surfaceDeclaree !== null || p.surfaceMesuree !== null))));
}

/** STU-671 : l'estimation se retire dès que la donnée réelle est là ; les deux surfaces ne se lisent jamais ensemble. */
export function sansEstimationRemplacee<T extends Pick<ContexteSiteStudio05, "perimetres">>(contexte: T): T {
  return contexte.perimetres.some(p => p.estimee) && aDonneeReelle(contexte)
    ? { ...contexte, perimetres: contexte.perimetres.filter(p => !p.estimee) } : contexte;
}

/** Ce que l'écran dit de la zone d'étude estimée d'une révision (STU-671), pour son seul propriétaire. */
export const EstimationEtudeSchema = z.discriminatedUnion("etat", [
  /** Remplacée par la donnée réelle ; `revision` : la dernière qui la portait seule, si l'étude en a une. */
  z.strictObject({ etat: z.literal("retiree"), revision: z.int().positive().nullable(), enregistreeLe: z.iso.datetime().nullable() }),
  /** La donnée réelle n'est plus là : la personne peut reprendre l'estimation. */
  z.strictObject({ etat: z.literal("a_reprendre") }),
  /** Révision passée dont le site a changé depuis : l'estimation qu'elle avait retenue. */
  z.strictObject({ etat: z.literal("conservee"), m2: z.number().nonnegative().nullable(), enregistreeLe: z.iso.datetime(), nomSite: z.string().nullable() }),
]);
export type EstimationEtude = z.infer<typeof EstimationEtudeSchema>;

export const DefinitionEtudeSchema = z.strictObject({
  format: z.literal("studio.study-definition/1"), etude: revision, espaceId: texte, proprietaireId: texte,
  question: texte, site: revision, sources: z.array(revision), scenarios: z.array(revision),
  methode: revision, parametres: z.record(texte, z.json()), unites: z.array(texte),
  reperes: z.array(repere), hypotheses: z.array(texte),
});
export const ResultatEtudeSchema = z.strictObject({
  format: z.literal("studio.analysis-result/1"), resultat: revision, definition: revision,
  executionId: texte, empreinteEntrees: hash, methode: revision, sources: z.array(revision),
  valeurs: z.array(z.strictObject({ grandeur: texte, valeur: z.number(), unite: texte })),
  geometries: z.array(z.strictObject({ geometrie: revision, repere })),
  couverture: z.number().min(0).max(1).nullable(), qualite: texte, limites: z.array(texte),
});
/**
 * GDE-L12b-0 : une révision **publiée** d'un diagramme GeoData, désignée sans copie.
 * L'empreinte est le SHA-256 de la définition `geospatial-diagram/1` sous forme canonique.
 * La référence n'autorise rien : GeoData relit la révision, l'empreinte et les droits à chaque ouverture.
 */
const identifiantDiagramme = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
// Colonnes `integer` de PostgreSQL (0076) : une révision au-delà de 2 147 483 647 est refusée à la saisie, jamais en 500.
const numero = z.int().positive().max(2147483647);
export const ReferenceDiagrammeEtudeSchema = z.strictObject({
  format: z.literal("geospatial-diagram/1"), id: identifiantDiagramme, revision: numero,
  zone: z.strictObject({ id: identifiantDiagramme, revision: numero }), empreinte: hash,
});
export type ReferenceDiagrammeEtude = z.infer<typeof ReferenceDiagrammeEtudeSchema>;

/** Page d'où l'on ouvre un diagramme dans GeoData, pour y revenir (GDE-L12d). */
export type RetourDiagrammeGeoData = "etude" | "portfolio";

/**
 * GDE-L12d-r1 : état de navigation posé par le lien vers GeoData (`state` du routeur, lu dans `history.state.usr`). GeoData
 * ne revient par l'historique que s'il le trouve : un onglet neuf ou une arrivée depuis un autre site va à l'adresse
 * par défaut. Même clé que `CLE_ETAT_RETOUR_DIAGRAMME` de geodata-model (GeoData n'importe pas ce module ; test).
 */
export const etatNavigationDiagramme = (retour: RetourDiagrammeGeoData) => ({ diagrammeGeoData: retour }) as const;

/**
 * Adresse directe d'un diagramme publié dans GeoData (GDE-L12d) : zone, diagramme, révision et révision de zone, rien
 * d'autre. Aucune position ni cadrage : GeoData relit la révision avec les droits du lecteur à l'ouverture. Forme lue par
 * `lireAdresseVue` (geodata-model, paramètres `z`, `d` et `retour`).
 */
export function adresseDiagrammeGeoData(
  ref: Pick<ReferenceDiagrammeEtude, "id" | "revision" | "zone">, retour: RetourDiagrammeGeoData,
): string {
  const p = new URLSearchParams({ z: ref.zone.id, d: [ref.id, ref.revision, ref.zone.revision].join("~"), retour });
  return "/geodata#" + p.toString();
}

export const RepresentationEtudeSchema = z.strictObject({
  format: z.literal("studio.representation/1"), representation: revision, resultats: z.array(revision),
  vue: texte, mode: texte.optional(), camera: z.record(texte, z.json()), style: revision.nullable(),
  legendes: z.array(texte), annotations: z.array(texte), narration: revision.nullable(),
  diagramme: ReferenceDiagrammeEtudeSchema.optional(),
});
export const TransfertPriveSchema = z.strictObject({
  format: z.literal("fadi.private-transfer/1"), requeteId: texte, ressource: revision,
  espaceSource: texte, destinataireId: texte, usage: z.enum(["consultation", "calcul", "stockage", "partage", "telechargement", "export"]),
});
export const HandoffEtudeSchema = z.strictObject({
  format: z.literal("studio.parcours-handoff/1"), publication: revision, transfert: TransfertPriveSchema,
  preuves: z.array(revision), artefacts: z.array(z.strictObject({ fichier: revision, sha256: hash })),
  permissions: z.array(revision), recu: revision.nullable(),
});
export type DefinitionEtude = z.infer<typeof DefinitionEtudeSchema>;
export type ResultatEtude = z.infer<typeof ResultatEtudeSchema>;
export type RepresentationEtude = z.infer<typeof RepresentationEtudeSchema>;
export type TransfertPrive = z.infer<typeof TransfertPriveSchema>;
export type HandoffEtude = z.infer<typeof HandoffEtudeSchema>;

/** Le serveur injecte la session et les décisions actuelles pour la ressource et le destinataire. */
export interface AutoriteTransfert {
  autoriser(transfert: Readonly<TransfertPrive>): Promise<boolean>;
  ouvrir(transfert: Readonly<TransfertPrive>): Promise<RevisionEtude>;
}
export async function ouvrirTransfertPrive(entree: unknown, autorite: AutoriteTransfert) {
  const transfert = TransfertPriveSchema.parse(entree);
  if (!await autorite.autoriser(transfert)) throw new Error("Transfert privé refusé.");
  return RevisionEtudeSchema.parse(await autorite.ouvrir(transfert));
}
