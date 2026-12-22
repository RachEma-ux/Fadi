/** CE-01 : contrat de références versionnées du pilote GeoData. Aucun stockage, exécuteur ou rendu ici. */
import { validerComposition, type Composition, type CoucheComposee } from "./composition.js";
import { FORMAT_PLAN_ZONE, lireDefinitionPlanZone, type DefinitionPlanZone } from "./diagramme-zone.js";
import { lireDroits, verifierUsage, type EtatDroit, type Usage } from "./droits.js";

export type RefCoucheDiagramme = Readonly<Pick<CoucheComposee, "coucheId" | "versionId">>;
export type RefZoneDiagramme = Readonly<Pick<DefinitionPlanZone, "zoneId" | "revision" | "crsSource">>;
export interface RefCompositionDiagramme { readonly carteId: string; readonly revision: number }
export type UsageDiagramme = Extract<Usage, "calcul" | "export" | "consultation">;
export interface MethodeDiagramme {
  readonly id: string;
  /** Version opaque, sans fallback sur la méthode courante. */
  readonly version: string;
}
export const FORMAT_DEMANDE_DIAGRAMME = "geospatial-diagram-reference/1" as const;
export interface DemandeDiagrammeCE01 {
  readonly format: typeof FORMAT_DEMANDE_DIAGRAMME;
  readonly zone: RefZoneDiagramme;
  readonly composition: RefCompositionDiagramme;
  readonly methode: MethodeDiagramme;
}
export interface PorteeDiagramme {
  /** Identifiant autorisé par l'hôte GeoData (jamais celui déclaré par la définition sauvegardée). */
  readonly espaceId: string;
  /** Cloison de droits du demandeur établie par l'hôte ; distingue politiques/audiences. Pas un secret de session. */
  readonly cloisonId: string;
}
export interface CoucheResolueCE01 extends RefCoucheDiagramme {
  readonly attribution: string;
  readonly licence: string;
  readonly droits: unknown;
}
export interface PortesDiagrammeCE01 {
  /** Revérifie l'accès courant pour cet usage. Un refus ne se transforme pas en zone « absente » à publier. */
  readonly peutLire: (portee: PorteeDiagramme, usage: UsageDiagramme) => Promise<boolean>;
  readonly methode: (ref: MethodeDiagramme, usage: UsageDiagramme) => boolean;
  readonly zone: (portee: PorteeDiagramme, ref: RefZoneDiagramme) => Promise<RefZoneDiagramme | null>;
  readonly composition: (portee: PorteeDiagramme, ref: RefCompositionDiagramme) => Promise<
    { readonly ref: RefCompositionDiagramme; readonly contenu: unknown } | null
  >;
  readonly couche: (portee: PorteeDiagramme, ref: RefCoucheDiagramme, usage: UsageDiagramme) => Promise<CoucheResolueCE01 | null>;
}
export type ResolutionDiagrammeCE01 =
  | { readonly genre: "indisponible"; readonly entree: "acces" | "zone" | "composition" | "couche" | "methode" }
  | { readonly genre: "usage-refuse"; readonly etat: Exclude<EtatDroit, "autorise">; readonly usage: UsageDiagramme }
  | { readonly genre: "pret"; readonly composition: Composition; readonly provenance: {
      readonly zone: RefZoneDiagramme; readonly composition: RefCompositionDiagramme; readonly methode: MethodeDiagramme;
      readonly couches: readonly (RefCoucheDiagramme & { readonly attribution: string; readonly licence: string })[];
    }; readonly cleCalcul: string | null };

const id = /^[A-Za-z0-9_.-]{1,64}$/;
const objet = (v: unknown): v is Readonly<Record<string, unknown>> => v !== null && typeof v === "object" && !Array.isArray(v);
function versionNumerique(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
}
export function lireDemandeDiagrammeCE01(v: unknown): DemandeDiagrammeCE01 | null {
  if (!objet(v) || v["format"] !== FORMAT_DEMANDE_DIAGRAMME) return null;
  const z = v["zone"], c = v["composition"], m = v["methode"];
  if (!objet(z) || !objet(c) || !objet(m)) return null;
  const zone = lireDefinitionPlanZone({ format: FORMAT_PLAN_ZONE, projection: "mercator",
    zoneId: z["zoneId"], revision: z["revision"], crsSource: z["crsSource"] });
  const carteId = c["carteId"], revision = c["revision"], methode = m["id"], version = m["version"];
  if (!zone || typeof carteId !== "string" || !id.test(carteId) || !versionNumerique(revision) ||
      typeof methode !== "string" || !id.test(methode) || typeof version !== "string" || !id.test(version)) return null;
  // Ne copie pas les extensions inconnues : ni URL, données, paramètres de droits ni géométries ne sont portés par la définition.
  return { format: FORMAT_DEMANDE_DIAGRAMME, zone: { zoneId: zone.zoneId, revision: zone.revision, crsSource: zone.crsSource },
    composition: { carteId, revision }, methode: { id: methode, version } };
}

/** Identité du calcul pilote, non d'une exportation ni d'un dessin. Ne remplace jamais le contrôle d'accès courant.
 * La méthode travaille sur les versions des couches visibles entières : ordre, styles, caméra et filtres cartographiques n'entrent pas dans ce calcul.
 */
function clePilote(d: DemandeDiagrammeCE01, p: PorteeDiagramme, couches: readonly RefCoucheDiagramme[]): string {
  const sources = couches.map(({ coucheId, versionId }) => [coucheId, versionId] as const)
    .sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return JSON.stringify(["ce01-calcul/1", p.espaceId, p.cloisonId, d.zone.zoneId, d.zone.revision, d.zone.crsSource, d.methode.id, d.methode.version, sources]);
}

/** Ordonnancement et engagement de résultats tardifs restent chez l'hôte ; cette résolution ne lance aucun calcul. */
export async function resoudreDiagrammeCE01(
  demande: unknown, portee: PorteeDiagramme, usage: UsageDiagramme, portes: PortesDiagrammeCE01,
): Promise<ResolutionDiagrammeCE01> {
  const non = (entree: "acces" | "zone" | "composition" | "couche" | "methode") => ({ genre: "indisponible", entree }) as const;
  if (usage !== "calcul" && usage !== "export" && usage !== "consultation") return non("acces");
  const partage = { espaceId: portee?.espaceId, cloisonId: portee?.cloisonId };
  if (typeof partage.espaceId !== "string" || !id.test(partage.espaceId) ||
      typeof partage.cloisonId !== "string" || !id.test(partage.cloisonId)) return non("acces");
  try {
    if (!await portes.peutLire(partage, usage)) return non("acces");
    const d = lireDemandeDiagrammeCE01(demande);
    if (!d) return non("composition");
    if (!portes.methode(d.methode, usage)) return non("methode");
    const zone = await portes.zone(partage, d.zone);
    if (!zone || zone.zoneId !== d.zone.zoneId || zone.revision !== d.zone.revision || zone.crsSource !== d.zone.crsSource) return non("zone");
    const carte = await portes.composition(partage, d.composition);
    if (!carte || carte.ref.carteId !== d.composition.carteId || carte.ref.revision !== d.composition.revision) return non("composition");
    const analyse = validerComposition(carte.contenu);
    if (!analyse.ok) return non("composition");
    const couches: (RefCoucheDiagramme & { attribution: string; licence: string })[] = [];
    for (const c of analyse.composition.couches.filter((c) => c.visible)) {
      const ref = { coucheId: c.coucheId, versionId: c.versionId };
      const r = await portes.couche(partage, ref, usage);
      if (!r || r.coucheId !== ref.coucheId || r.versionId !== ref.versionId) return non("couche");
      const droits = lireDroits(r.droits);
      for (const u of usage === "consultation" ? [usage] : ["consultation", usage] as const) {
        const verdict = verifierUsage(droits, u);
        if (!verdict.ok) return { genre: "usage-refuse", etat: verdict.etat, usage: u };
      }
      if (typeof r.attribution !== "string" || !r.attribution.trim() || typeof r.licence !== "string" || !r.licence.trim()) return non("couche");
      couches.push({ ...ref, attribution: r.attribution, licence: r.licence });
    }
    if (!await portes.peutLire(partage, usage)) return non("acces");
    return { genre: "pret", composition: { ...analyse.composition, couches: analyse.composition.couches.filter((c) => c.visible) }, provenance: { zone: d.zone, composition: d.composition, methode: d.methode, couches },
      cleCalcul: usage === "calcul" ? clePilote(d, partage, couches) : null };
  } catch {
    // Ne retourne ni les erreurs de stockage, ni une provenance incomplète.
    return non("acces");
  }
}
