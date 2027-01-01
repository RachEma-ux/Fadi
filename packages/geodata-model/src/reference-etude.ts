import { z } from "zod";
import { USAGES } from "./droits.js";
import { QUALIFICATIONS } from "./qualification.js";
import { FORMAT_REFERENCE_SITE, verifierEmpreinteReference, type ReferenceSiteGeoData } from "./reference-site.js";
import { validerGeometrieSite } from "./site-prive.js";

/** Référence de site d’une étude Studio 05 : lecture v1 et périmètres. Distincte de l’enveloppe G25 (`contrats.ts`). */
export const FORMAT_REFERENCE_SITE_ETUDE = "geodata.reference-site/2" as const;

const texte = z.string().trim().min(1);
const revision = z.strictObject({ id: texte, revision: texte });
const identifiantLecture = z.string().refine(value => value.trim().length > 0);
const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);
const rubrique = z.enum(["unites", "indicateurs", "services", "prix", "grilles", "terrain"]);
const provenance = z.object({
  versionId: identifiantLecture,
  empreinte: identifiantLecture,
  libelle: z.string(),
  sourceId: z.string().nullable(),
  titre: z.string(),
  producteur: z.string().nullable(),
  periode: z.string().nullable(),
  publieeLe: z.string().nullable(),
  licence: z.string(),
  attribution: z.string(),
  urlSource: z.string().nullable(),
  couvertureDeclaree: z.string().nullable(),
  precisionDeclaree: z.string().nullable(),
  qualification: z.object({
    etat: z.enum(QUALIFICATIONS), motif: z.string().nullable(), decision: z.string().nullable(),
  }).nullable(),
  droits: z.record(z.enum(USAGES), z.enum(["autorise", "refuse", "inconnu"])).nullable(),
  privee: z.boolean(),
});
const entree = z.object({
  nature: z.enum(["point", "unite", "zone"]),
  repere: z.literal("geographic"),
  crs: z.literal("EPSG:4326"),
  point: z.object({ lon: longitude, lat: latitude }).optional(),
  unite: z.object({ coucheId: texte, code: texte }).optional(),
  zoneId: texte.optional(),
  rayonM: z.number().optional(),
  geometrie: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([longitude, latitude]),
  }).nullable(),
}).refine(({ point, geometrie }) => point === undefined
  ? geometrie === null
  : geometrie !== null && geometrie.coordinates[0] === point.lon && geometrie.coordinates[1] === point.lat);
const formeLecture = z.object({
  format: z.literal(FORMAT_REFERENCE_SITE),
  constitueeLe: z.iso.datetime(),
  entree,
  lectures: z.array(z.object({
    rubrique,
    versionId: identifiantLecture,
    empreinteVersion: identifiantLecture,
    methode: texte,
    parametres: z.record(z.string(), z.unknown()),
    provenance,
  }).refine(lue => lue.versionId === lue.provenance.versionId
    && lue.empreinteVersion === lue.provenance.empreinte)),
  exclusions: z.array(z.object({ rubrique, versionId: texte.nullable(), motif: texte })),
  empreinte: z.string().regex(/^[a-f0-9]{64}$/),
});
const lecture = z.custom<ReferenceSiteGeoData>(value =>
  formeLecture.safeParse(value).success && verifierEmpreinteReference(value).ok);

const paire = z.tuple([z.number(), z.number()]);
const polygone = z.array(z.array(paire));
const geometrie = z.discriminatedUnion("type", [
  z.strictObject({ repere: z.literal("geographic"), type: z.literal("Polygon"), coordinates: polygone }),
  z.strictObject({ repere: z.literal("geographic"), type: z.literal("MultiPolygon"), coordinates: z.array(polygone) }),
]).refine(value => validerGeometrieSite(value, "dessin").ok);
export const ReferenceSiteV2Schema = z.strictObject({
  format: z.literal(FORMAT_REFERENCE_SITE_ETUDE), lecture,
  perimetres: z.array(z.strictObject({
    id: texte, revision: texte, role: z.enum(["parcelle-juridique", "zone-etude", "contexte", "comparaison"]),
    geometrie, qualification: texte, source: revision,
  })).refine(items => new Set(items.map(item => item.id)).size === items.length),
});
export function lireReferenceSiteCompatible(value: unknown) {
  return z.union([lecture, ReferenceSiteV2Schema]).parse(value);
}
export function reduireReferenceSite(value: unknown): ReferenceSiteGeoData {
  const ref = lireReferenceSiteCompatible(value);
  if (ref.format === FORMAT_REFERENCE_SITE) return ref;
  if (ref.perimetres.length) throw new Error("Conversion impossible sans perdre les périmètres.");
  return ref.lecture;
}

export const ReferenceCatalogueGlobeSchema = z.strictObject({
  format: z.literal("studio.globe-catalogue-reference/1"), catalogue: revision,
  geometrieAffichage: revision.nullable(), dateInstantane: z.iso.date(), attribution: texte,
});
/** Attributs qu'une source du globe peut déclarer sur les bâtiments, les parcelles et la voirie. */
export const ATTRIBUTS_GLOBE = {
  batiments: ["usage", "etages", "annee-construction", "hauteur", "emprise", "logements", "cos", "ces"],
  parcelles: ["identifiant", "surface", "categorie-fonciere", "zonage", "valeur", "transactions"],
  voirie: ["surface-relevee", "largeur", "donnees-propres"],
} as const;
export type VoletGlobe = keyof typeof ATTRIBUTS_GLOBE;
/** « declare » : écrit par la source ; « derive » : calculé. Un attribut absent n'est pas déclaré, jamais nul ni déduit. */
const volet = <T extends readonly [string, ...string[]]>(noms: T) => z.partialRecord(z.enum(noms), z.enum(["declare", "derive"])).optional();
const identifiantsUniques = (items: readonly { id: string }[]) => new Set(items.map(i => i.id)).size === items.length;
/** Fichier de catalogue relu ; « null » se lit « non renseigné », une notice sans catégorie garde un tableau vide. */
const contenuCatalogueGlobe = z.strictObject({
  reference: ReferenceCatalogueGlobeSchema,
  pays: z.array(z.strictObject({ id: texte, nom: texte, marqueur: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).nullable() })).refine(identifiantsUniques),
  fournisseurs: z.array(z.strictObject({ id: texte, nom: texte })).refine(identifiantsUniques),
  notices: z.array(z.strictObject({
    id: texte, paysId: texte, fournisseurId: texte, categories: z.array(texte),
    titre: texte.optional(), theme: texte.optional(), periodeDeclaree: texte.nullable().optional(),
    lien: z.url({ protocol: /^https?$/ }).nullable(), anneeDeclaree: z.number().int().nullable(),
    derive: z.boolean().nullable(), licenceDeclaree: texte.nullable(),
    attributs: z.strictObject({
      batiments: volet(ATTRIBUTS_GLOBE.batiments), parcelles: volet(ATTRIBUTS_GLOBE.parcelles), voirie: volet(ATTRIBUTS_GLOBE.voirie),
    }).optional(),
  })).refine(identifiantsUniques),
});
function referencesPresentes(catalogue: z.infer<typeof contenuCatalogueGlobe>, ctx: z.RefinementCtx) {
  const pays = new Set(catalogue.pays.map(p => p.id));
  const fournisseurs = new Set(catalogue.fournisseurs.map(f => f.id));
  catalogue.notices.forEach((notice, i) => {
    if (!pays.has(notice.paysId) || !fournisseurs.has(notice.fournisseurId)) {
      ctx.addIssue({ code: "custom", path: ["notices", i], message: "Pays ou fournisseur absent du catalogue." });
    }
  });
}
export const ContenuCatalogueGlobeSchema = contenuCatalogueGlobe.superRefine(referencesPresentes);
export const CatalogueGlobeSchema = contenuCatalogueGlobe.extend({ sha256Archive: z.string().regex(/^[a-f0-9]{64}$/) }).superRefine(referencesPresentes);
export type CatalogueGlobe = z.infer<typeof CatalogueGlobeSchema>;
/** Version gardée du catalogue, telle que listée. */
export interface VersionCatalogueGlobe { readonly id: string; readonly revision: string; readonly instantaneDu: string; readonly sources: number }
