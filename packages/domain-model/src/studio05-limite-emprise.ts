/**
 * X-229 · limite d'emprise au sol d'une étude de site (modèle pur) : une surface maximale, reprise d'un document du projet
 * et citée par sa page ou son article. Aucune valeur n'est proposée ni calculée.
 *
 * - Déclarée : l'auteur l'a écrite dans son étude, avec son document reconnu par l'empreinte de son contenu.
 * - Attestée : une publication qui la porte est approuvée pour le Parcours par un compte qui peut lire la limite et son
 *   document ; la base garde alors l'empreinte du document, posée avec l'approbation seulement.
 * - Tombée : la limite de l'étude, le document du projet ou l'approbation a changé depuis.
 *
 * Pour un projet compte la dernière approbation qui atteste une limite : une publication plus récente sans limite, ou
 * dont la limite n'est pas attestée, ne l'efface pas.
 */
import { z } from "zod";

export const FORMAT_LIMITE_EMPRISE = "studio05.limite-emprise/1" as const;
export const LIMITE_EMPRISE_MAX_M2 = 1_000_000_000;
export const LIMITE_REFERENCE_MAX = 120;

/** Texte d'une ligne, sans caractère de contrôle ni signe qui retourne le texte. */
const ligne = (max: number) => z.string().trim().min(1).max(max).refine((t) => !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(t) && /[\p{L}\p{N}]/u.test(t));
const surface = z.number().positive().max(LIMITE_EMPRISE_MAX_M2);
const date = z.iso.date();

/** Ce que l'auteur saisit : le document est un fichier du projet de l'étude, désigné par son identifiant. */
export const SaisieLimiteEmpriseSchema = z.strictObject({
  valeurM2: surface, fichier: z.string().regex(/^[A-Za-z0-9-]{1,64}$/), reference: ligne(LIMITE_REFERENCE_MAX), dateDocument: date.nullable(),
});
export type SaisieLimiteEmprise = z.infer<typeof SaisieLimiteEmpriseSchema>;

/** Limite enregistrée dans l'étude et figée dans sa publication ; nom et empreinte du document sont posés par le serveur. */
export const LimiteEmpriseSchema = z.strictObject({
  format: z.literal(FORMAT_LIMITE_EMPRISE), valeurM2: surface,
  document: z.strictObject({ nom: z.string().min(1).max(255), empreinte: z.string().regex(/^[a-f0-9]{64}$/) }),
  reference: ligne(LIMITE_REFERENCE_MAX), dateDocument: date.nullable(),
});
export type LimiteEmprise = z.infer<typeof LimiteEmpriseSchema>;

/** Configuration avec sa limite ; sans limite, le champ est absent : l'empreinte d'une étude ancienne ne change pas. */
export function avecLimiteEmprise<T extends { limiteEmprise?: LimiteEmprise }>(configuration: T, limite: LimiteEmprise | null): T {
  const { limiteEmprise: _avant, ...reste } = configuration;
  return (limite ? { ...reste, limiteEmprise: limite } : reste) as T;
}

/** Même limite et même document (reconnu par son contenu) : le nom du fichier peut avoir changé. */
export const memeLimiteEmprise = (a: LimiteEmprise, b: LimiteEmprise): boolean =>
  a.valeurM2 === b.valeurM2 && a.document.empreinte === b.document.empreinte && a.reference === b.reference && a.dateDocument === b.dateDocument;

/** Demande de transmission d'une publication qui porte une limite, dans l'ordre des demandes. */
export interface DecisionLimite {
  readonly etat: "non-validee" | "approuvee" | "retiree";
  readonly limite: LimiteEmprise;
  /** Empreinte du document que l'approbateur pouvait lire ; `null` : l'approbation n'atteste pas la limite. */
  readonly documentLu: string | null;
  /** L'étude de cette publication est archivée. */
  readonly archivee?: boolean;
}
const atteste = (d: DecisionLimite) => d.documentLu !== null && d.documentLu === d.limite.document.empreinte;

export type EtatLimiteEtude =
  | { readonly etat: "vide" }
  | { readonly etat: "declaree"; readonly motif: "document" | null }
  | { readonly etat: "attestee" }
  | { readonly etat: "tombee"; readonly motif: "document" | "limite" | "approbation" };

/**
 * État de la limite d'une étude pour son auteur. `decisions` : celles de ses publications, de la plus ancienne à la plus
 * récente ; `documentPresent` : un fichier du projet a encore le contenu cité.
 */
export function etatLimiteEtude(limite: LimiteEmprise | null, decisions: readonly DecisionLimite[], documentPresent: boolean): EtatLimiteEtude {
  if (!limite) return { etat: "vide" };
  const attestees = decisions.filter(atteste);
  const memes = attestees.filter((d) => memeLimiteEmprise(d.limite, limite));
  if (memes.some((d) => d.etat === "approuvee")) return documentPresent ? { etat: "attestee" } : { etat: "tombee", motif: "document" };
  if (memes.length > 0) return { etat: "tombee", motif: "approbation" };
  if (attestees.some((d) => d.etat === "approuvee")) return { etat: "tombee", motif: "limite" };
  return { etat: "declaree", motif: documentPresent ? null : "document" };
}

export type EtatLimiteProjet = "aucune" | "declaree" | "retiree" | "archivee" | "modifiee" | "attestee";
export interface LimiteDuProjet<D extends DecisionLimite> {
  readonly etat: EtatLimiteProjet;
  /** Décision retenue ; `null` hors « attestee » et « modifiee ». */
  readonly retenue: D | null;
  /** Dernière limite retenue avant celle qui ne l'est plus : nommée, jamais reprise sans une nouvelle approbation. */
  readonly precedente: D | null;
}

/**
 * Limite d'un projet pour ses membres. `decisions` : dans l'ordre où leur limite a été attestée. Seule la dernière compte :
 * si son approbation est retirée ou son étude archivée, celle qu'elle avait remplacée ne revient pas d'elle-même.
 * `documentPresent` porte sur la décision retenue. Une limite que personne n'a encore proposée n'est pas connue du projet.
 */
export function limiteDuProjet<D extends DecisionLimite & { readonly actuelle: LimiteEmprise | null }>(
  decisions: readonly D[], documentPresent: (d: D) => boolean,
): LimiteDuProjet<D> {
  const valable = (d: D) => d.etat === "approuvee" && d.archivee !== true;
  const attestees = decisions.filter(atteste);
  const derniere = attestees.at(-1);
  if (derniere && valable(derniere)) {
    const tient = documentPresent(derniere) && derniere.actuelle !== null && memeLimiteEmprise(derniere.actuelle, derniere.limite);
    return { etat: tient ? "attestee" : "modifiee", retenue: derniere, precedente: null };
  }
  const precedente = attestees.filter(valable).at(-1) ?? null;
  const enAttente = decisions.some((d) => d.archivee !== true && (d.etat === "non-validee" || (d.etat === "approuvee" && !atteste(d))));
  // Une limite précédente reste nommée tant qu'aucune approbation ne la remplace, même si une demande attend.
  if (derniere && (precedente || !enAttente)) return { etat: derniere.etat === "retiree" ? "retiree" : "archivee", retenue: null, precedente };
  return { etat: enAttente ? "declaree" : "aucune", retenue: null, precedente: null };
}
