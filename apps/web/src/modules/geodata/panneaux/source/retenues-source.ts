/**
 * Données retenues de Source (SRC-5b) : projection des retenues lues par l'API vers le bloc 3 et le bloc 4. Les valeurs
 * affichées viennent de la base ; l'interface ne donne que les libellés des motifs (français source, anglais dans en.json).
 */
import { LIBELLES_USAGES, USAGES } from "@parcours/geodata-model";
import type { DroitsVersion, EtatDroit } from "@parcours/geodata-model";
import type { CoucheRecue, MotifRetenueSource, ReferenceRetenueSource, RetenueSourceRecue } from "../../client";
import type { LigneRetenue } from "./BlocRetenues";
import type { ReferenceCoucheRetenue } from "./presentation-retenues";

export const MOTIFS_RETENUE: Readonly<Record<MotifRetenueSource, string>> = {
  source_documentaire: "Source documentaire : aucune version publiée n’est consultable.",
  source_retiree: "La source a quitté le registre.",
  reference_introuvable: "La donnée n’est plus accessible dans votre espace.",
  version_retiree: "La version retenue a été retirée.",
  consultation_refusee: "La consultation de cette version n’est plus autorisée.",
  version_plus_recente: "Une version plus récente est publiée. La version retenue est conservée.",
};

const etatDroit = (e: string | undefined) => (e === "autorise" ? "autorisé" : e === "refuse" ? "refusé" : "non qualifié");

export const cleReferenceSource = (r: ReferenceRetenueSource) =>
  r.type === "source" ? JSON.stringify(["source", r.sourceId]) : JSON.stringify(["couche", r.coucheId, r.versionId]);

export function ligneRetenue(r: RetenueSourceRecue): LigneRetenue {
  return {
    id: r.cle,
    titre: r.titre,
    etat: r.etat,
    motif: r.motif ? MOTIFS_RETENUE[r.motif] : null,
    precision: r.motifRetrait,
    ficheAccessible: r.etat !== "indisponible" || r.motif === "version_retiree",
    fournisseur: r.fournisseur,
    version: r.version,
    territoire: r.territoire,
    periode: r.periode,
    droits: r.droits ? USAGES.map((u) => `${LIBELLES_USAGES[u]} : ${etatDroit(r.droits?.[u])}`).join(" · ") : null,
    limites: r.limites,
  };
}

/** Références de couches retenues que les modes Carte et Tableau peuvent relire (consultables ou obsolètes). */
export function couchesRetenuesLisibles(retenues: readonly RetenueSourceRecue[]): ReferenceCoucheRetenue[] {
  return retenues.flatMap((r) => r.reference.type === "couche" && (r.etat === "consultable" || r.etat === "obsolete")
    ? [{ coucheId: r.reference.coucheId, versionId: r.reference.versionId }] : []);
}

export function sourcesRetenues(retenues: readonly RetenueSourceRecue[]): ReadonlySet<string> {
  return new Set(retenues.flatMap((r) => (r.reference.type === "source" ? [r.reference.sourceId] : [])));
}

export function versionsRetenues(retenues: readonly RetenueSourceRecue[]): ReadonlySet<string> {
  return new Set(retenues.flatMap((r) => (r.reference.type === "couche" ? [JSON.stringify([r.reference.coucheId, r.reference.versionId])] : [])));
}

export const ajouterReference = (retenues: readonly RetenueSourceRecue[], ref: ReferenceRetenueSource): ReferenceRetenueSource[] => {
  const cle = cleReferenceSource(ref);
  const refs = retenues.map((r) => r.reference);
  return refs.some((r) => cleReferenceSource(r) === cle) ? refs : [...refs, ref];
};

export const retirerReference = (retenues: readonly RetenueSourceRecue[], cle: string): ReferenceRetenueSource[] =>
  retenues.filter((r) => r.cle !== cle).map((r) => r.reference);

const plusStrict = (a: EtatDroit, b: EtatDroit | undefined): EtatDroit =>
  a === "refuse" || b === "refuse" ? "refuse" : a === "inconnu" || b === undefined || b === "inconnu" ? "inconnu" : "autorise";

/**
 * Versions relues croisées avec les droits courants de la sélection (dernière révision lue) : pour chaque usage, le
 * refus l'emporte, puis l'inconnu. Une couche relue sans retenue courante correspondante n'est pas présentée.
 */
export function croiserDroitsRetenues(relues: readonly CoucheRecue[], retenues: readonly RetenueSourceRecue[]): CoucheRecue[] {
  const courants = new Map(retenues.flatMap((r) => r.reference.type === "couche" ? [[JSON.stringify([r.reference.coucheId, r.reference.versionId]), r.droits] as const] : []));
  return relues.flatMap((c) => {
    const cle = JSON.stringify([c.id, c.version.id]);
    if (!courants.has(cle)) return [];
    const d = courants.get(cle);
    const droits = Object.fromEntries(USAGES.map((u) => [u, plusStrict(c.version.droits[u], d?.[u])])) as unknown as DroitsVersion;
    return [{ ...c, version: { ...c.version, droits } }];
  });
}
