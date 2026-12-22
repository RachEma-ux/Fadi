/**
 * ECO-L02 : sources de l'étude et données retenues dans GeoData. Pur : ni React ni DOM.
 *
 * Une source de l'étude est une version du registre GeoData nommée par son identifiant et son empreinte.
 * Ses droits et sa disponibilité viennent du serveur, qui les relit à chaque enregistrement et à chaque
 * ouverture ; rien n'est déduit ici. Une valeur absente reste absente (affichée « Non renseigné »).
 */
import type { SourceEconomique } from "@parcours/domain-model";
import { MESSAGES_DONNEES as M } from "./messages";

export type EtatDroit = "autorise" | "refuse" | "inconnu";
/** Usages affichés dans l'étude, dans l'ordre de la maquette visée. */
export const USAGES_AFFICHES = ["consultation", "stockage", "calcul", "export"] as const;
export type UsageAffiche = (typeof USAGES_AFFICHES)[number];

export interface SourceVue {
  readonly id: string;
  readonly revision: string;
  readonly titre: string | null;
  readonly fournisseur: string | null;
  readonly version: string | null;
  readonly periode: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly droits: Readonly<Partial<Record<string, EtatDroit>>> | null;
  readonly disponible: boolean;
  readonly motif: string | null;
  readonly usage: string | null;
}

export interface DonneeRetenueVue {
  readonly cle: string;
  readonly titre: string | null;
  readonly fournisseur: string | null;
  readonly version: string | null;
  readonly periode: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly droits: Readonly<Partial<Record<string, EtatDroit>>> | null;
  readonly etat: string;
  readonly motif: string | null;
  readonly source: { readonly id: string; readonly revision: string } | null;
}

const objet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texte = (x: unknown) => (typeof x === "string" && x.trim() ? x : null);
const ETATS_DROIT = new Set(["autorise", "refuse", "inconnu"]);

function droits(x: unknown): SourceVue["droits"] {
  if (!objet(x)) return null;
  return Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v === "string" && ETATS_DROIT.has(v))) as SourceVue["droits"];
}

/** Lecture tolérante des sources renvoyées à l'ouverture : une entrée illisible est écartée. */
export function lireSourcesVues(x: unknown): SourceVue[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((s): SourceVue[] => {
    if (!objet(s) || !texte(s["id"]) || !texte(s["revision"])) return [];
    return [{
      id: String(s["id"]), revision: String(s["revision"]), titre: texte(s["titre"]), fournisseur: texte(s["fournisseur"]),
      version: texte(s["version"]), periode: texte(s["periode"]), licence: texte(s["licence"]), attribution: texte(s["attribution"]),
      droits: droits(s["droits"]), disponible: s["disponible"] === true, motif: texte(s["motif"]), usage: texte(s["usage"]),
    }];
  });
}

export function lireDonneesRetenues(x: unknown): DonneeRetenueVue[] {
  const liste = objet(x) && Array.isArray(x["donnees"]) ? x["donnees"] : [];
  return liste.flatMap((d): DonneeRetenueVue[] => {
    if (!objet(d) || !texte(d["cle"]) || !texte(d["etat"])) return [];
    const s = d["source"];
    return [{
      cle: String(d["cle"]), titre: texte(d["titre"]), fournisseur: texte(d["fournisseur"]), version: texte(d["version"]),
      periode: texte(d["periode"]), licence: texte(d["licence"]), attribution: texte(d["attribution"]), droits: droits(d["droits"]),
      etat: String(d["etat"]), motif: texte(d["motif"]),
      source: objet(s) && texte(s["id"]) && texte(s["revision"]) ? { id: String(s["id"]), revision: String(s["revision"]) } : null,
    }];
  });
}

/** Source ajoutée depuis une donnée retenue : disponible jusqu'à la relecture du serveur à l'enregistrement. */
export function sourceDeDonnee(d: DonneeRetenueVue): SourceVue | null {
  if (!d.source) return null;
  return {
    id: d.source.id, revision: d.source.revision, titre: d.titre, fournisseur: d.fournisseur, version: d.version, periode: d.periode,
    licence: d.licence, attribution: d.attribution, droits: d.droits, disponible: true, motif: null, usage: null,
  };
}

/** Références à écrire dans le document de l'étude, dans l'ordre affiché. */
export function sourcesDuDocument(sources: readonly SourceVue[]): SourceEconomique[] {
  return sources.map((s) => (s.titre ? { id: s.id, revision: s.revision, titre: s.titre } : { id: s.id, revision: s.revision }));
}

/** Marque indisponibles les sources refusées par le serveur à l'enregistrement. */
export function appliquerRefus(sources: readonly SourceVue[], refus: unknown): SourceVue[] {
  const liste = objet(refus) && Array.isArray(refus["sources"]) ? refus["sources"] : [];
  const parId = new Map(liste.flatMap((r) => (objet(r) && texte(r["id"]) ? [[String(r["id"]), r] as const] : [])));
  return sources.map((s) => {
    const r = parId.get(s.id);
    return r ? { ...s, disponible: false, motif: texte(r["motif"]), usage: texte(r["usage"]) } : s;
  });
}

/** Raison affichée d'une source indisponible. */
export function motifSource(s: Pick<SourceVue, "motif" | "usage">): string {
  switch (s.motif) {
    case "introuvable": return M.motifIntrouvable;
    case "version_retiree": return M.motifRetiree;
    case "empreinte_differente": return M.motifEmpreinte;
    case "consultation_refusee": return M.motifConsultation;
    default: return s.usage === "stockage" ? M.motifStockage : M.motifUsage;
  }
}

/** Note sous une donnée retenue (état non consultable, source documentaire, version plus récente), sinon null. */
export function noteRetenue(d: DonneeRetenueVue): string | null {
  switch (d.motif) {
    case "version_retiree": return M.retenueRetiree;
    case "consultation_refusee": return M.retenueRefusee;
    case "reference_introuvable": return M.retenueIntrouvable;
    case "source_retiree": return M.retenueSourceRetiree;
    case "source_documentaire": return M.retenueDocumentaire;
    case "version_plus_recente": return M.retenuePlusRecente;
    default: return null;
  }
}

const LIBELLES_USAGES: Record<UsageAffiche, string> = {
  consultation: M.consultation, stockage: M.stockage, calcul: M.calcul, export: M.export,
};

/** Pastilles de droits : un droit absent de la version est « non qualifié », jamais supposé autorisé. */
export function droitsAffiches(d: SourceVue["droits"]): { usage: UsageAffiche; etat: EtatDroit; libelle: string }[] {
  return USAGES_AFFICHES.map((usage) => {
    const etat = d?.[usage] ?? "inconnu";
    const gabarit = etat === "autorise" ? M.droitAutorise : etat === "refuse" ? M.droitRefuse : M.droitInconnu;
    return { usage, etat, libelle: gabarit.replace("{0}", LIBELLES_USAGES[usage]) };
  });
}
