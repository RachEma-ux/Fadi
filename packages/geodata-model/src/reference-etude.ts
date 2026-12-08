import { z } from "zod";
import { verifierEmpreinteReference, type ReferenceSiteGeoData } from "./reference-site.js";
import { validerGeometrieSite } from "./site-prive.js";

const texte = z.string().trim().min(1);
const revision = z.strictObject({ id: texte, revision: texte });
const lecture = z.custom<ReferenceSiteGeoData>(value => verifierEmpreinteReference(value).ok);
const paire = z.tuple([z.number(), z.number()]);
const polygone = z.array(z.array(paire));
const geometrie = z.discriminatedUnion("type", [
  z.strictObject({ repere: z.literal("geographic"), type: z.literal("Polygon"), coordinates: polygone }),
  z.strictObject({ repere: z.literal("geographic"), type: z.literal("MultiPolygon"), coordinates: z.array(polygone) }),
]).refine(value => validerGeometrieSite(value, "dessin").ok);
export const ReferenceSiteV2Schema = z.strictObject({
  format: z.literal("geodata.reference-site/2"), lecture,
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
  if (ref.format === "geodata.reference-site/1") return ref;
  if (ref.perimetres.length) throw new Error("Conversion impossible sans perdre les périmètres.");
  return ref.lecture;
}

export const ReferenceCatalogueGlobeSchema = z.strictObject({
  format: z.literal("studio.globe-catalogue-reference/1"), catalogue: revision,
  geometrieAffichage: revision, dateInstantane: z.iso.date(), attribution: texte,
});
const identifiantsUniques = (items: readonly { id: string }[]) => new Set(items.map(i => i.id)).size === items.length;
export const CatalogueGlobeSchema = z.strictObject({
  reference: ReferenceCatalogueGlobeSchema, sha256Archive: z.string().regex(/^[a-f0-9]{64}$/),
  pays: z.array(z.strictObject({ id: texte, nom: texte, marqueur: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).nullable() })).refine(identifiantsUniques),
  fournisseurs: z.array(z.strictObject({ id: texte, nom: texte })).refine(identifiantsUniques),
  notices: z.array(z.strictObject({
    id: texte, paysId: texte, fournisseurId: texte, categories: z.array(texte),
    lien: z.url({ protocol: /^https?$/ }).nullable(), anneeDeclaree: z.number().int().nullable(),
    derive: z.boolean(), licenceDeclaree: texte.nullable(),
  })).refine(identifiantsUniques),
}).superRefine((catalogue, ctx) => {
  const pays = new Set(catalogue.pays.map(p => p.id));
  const fournisseurs = new Set(catalogue.fournisseurs.map(f => f.id));
  catalogue.notices.forEach((notice, i) => {
    if (!pays.has(notice.paysId) || !fournisseurs.has(notice.fournisseurId)) {
      ctx.addIssue({ code: "custom", path: ["notices", i], message: "Pays ou fournisseur absent du catalogue." });
    }
  });
});
