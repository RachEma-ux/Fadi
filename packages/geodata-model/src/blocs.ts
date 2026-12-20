/** D-GD-60. L’identité garde le code exact et la source qui l’a attesté. */
import type { EtatQualification } from "./qualification.js";

export interface IdentiteObjetSource {
  readonly sourceId: string;
  readonly code: string;
}

/** Référence à un objet de couche et à sa version. Sa géométrie reste dans GeoData. */
export interface ReferenceObjetBloc {
  readonly coucheId: string;
  readonly code: string;
  readonly versionId: string;
}

export interface RevisionBloc {
  readonly identite: IdentiteObjetSource;
  readonly nom: string;
  readonly type: string;
  readonly quartierParent: ReferenceObjetBloc;
  readonly objet: ReferenceObjetBloc;
  readonly provenance: string;
  readonly precision: string | null;
  readonly statut: "publiee" | "retiree";
}

export interface CandidatQuartierParentBloc {
  readonly objet: ReferenceObjetBloc;
  readonly qualification: EtatQualification | null;
  readonly etatVersion: "preparation" | "publiee" | "retiree";
  readonly publique: boolean;
  readonly niveau: string | null;
  readonly preuveDecoupage: string | null;
}

/** Le quartier parent est désigné par la source et vérifié sur sa version publiée. */
export function verifierQuartierParentBloc(parent: CandidatQuartierParentBloc | null):
  | { readonly ok: true; readonly quartierParent: ReferenceObjetBloc }
  | { readonly ok: false; readonly motif: "quartier_parent_absent" | "quartier_parent_non_qualifie" } {
  if (parent === null) return { ok: false, motif: "quartier_parent_absent" };
  const { coucheId, code, versionId } = parent.objet;
  if (!parent.publique || parent.qualification !== "qualifiee" || parent.etatVersion !== "publiee" ||
      parent.niveau !== "quartier" || !parent.preuveDecoupage?.trim() ||
      !coucheId.trim() || !code.trim() || !versionId.trim()) {
    return { ok: false, motif: "quartier_parent_non_qualifie" };
  }
  return { ok: true, quartierParent: parent.objet };
}

interface IdentiteVersionnee {
  readonly identite: IdentiteObjetSource;
  readonly versionId: string;
}

/** Un lien est attesté par une référence de source. La géométrie n’établit aucun lien à elle seule. */
export interface AppartenanceParcelleBloc {
  readonly bloc: IdentiteVersionnee;
  readonly parcelle: IdentiteVersionnee | null;
  readonly preuve: string | null;
}

export type CompteParcellesBlocs =
  | { readonly etat: "evalue"; readonly parcelles: number }
  | {
    readonly etat: "non_evalue";
    readonly parcelles: null;
    readonly motif: "appartenance_non_attestee" | "identite_ambigue" | "revisions_incompatibles";
  };

function inscrireVersion(versions: Map<string, string>, objet: IdentiteVersionnee): boolean {
  const cle = JSON.stringify([objet.identite.sourceId, objet.identite.code]);
  const precedente = versions.get(cle);
  if (precedente === undefined) versions.set(cle, objet.versionId);
  return precedente === undefined || precedente === objet.versionId;
}

function referenceIdentifiee(objet: IdentiteVersionnee | null): objet is IdentiteVersionnee {
  return objet !== null && !!(objet.identite.sourceId.trim() && objet.identite.code.trim() && objet.versionId.trim());
}

/** Compte les parcelles dans l’ensemble des liens attestés. Un même objet à la même révision compte une fois. */
export function compterParcellesDesBlocs(appartenances: readonly AppartenanceParcelleBloc[]): CompteParcellesBlocs {
  if (appartenances.length === 0) {
    return { etat: "non_evalue", parcelles: null, motif: "appartenance_non_attestee" };
  }
  const versionsBlocs = new Map<string, string>();
  const versionsParcelles = new Map<string, string>();
  for (const { bloc, parcelle, preuve } of appartenances) {
    if (!preuve?.trim()) return { etat: "non_evalue", parcelles: null, motif: "appartenance_non_attestee" };
    if (!referenceIdentifiee(parcelle) || !referenceIdentifiee(bloc)) {
      return { etat: "non_evalue", parcelles: null, motif: "identite_ambigue" };
    }
    if (!inscrireVersion(versionsBlocs, bloc) || !inscrireVersion(versionsParcelles, parcelle)) {
      return { etat: "non_evalue", parcelles: null, motif: "revisions_incompatibles" };
    }
  }
  return { etat: "evalue", parcelles: versionsParcelles.size };
}
