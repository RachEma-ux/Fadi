/**
 * Studio 05, Livrer : remises d'une publication à une Planche (00), à un dessin (01) ou à un dossier (04) du projet. Lecture de la réponse du
 * serveur et état à afficher ; pur, sans React ni DOM. Une réponse mal formée donne `null` : l'écran le dit.
 */
export const PRODUCTEURS_REMISE = ["00", "01", "04"] as const;
export type ProducteurRemise = typeof PRODUCTEURS_REMISE[number];
export interface Destinataire { readonly id: string; readonly nom: string; readonly etude: string | null; readonly etudeNom: string | null }
export interface Remise {
  readonly id: string; readonly revision: number; readonly producteur: ProducteurRemise; readonly destination: Destinataire;
  readonly envoyeeLe: string; readonly retireeLe: string | null;
  /** Révisions de l'étude que ce destinataire a encore : un retrait les ferme toutes. */
  readonly revisionsRemises: number;
}
export interface RemisesLues {
  readonly remises: readonly Remise[];
  /** Dernière remise vivante d'une publication plus ancienne, par destinataire. */
  readonly anterieures: readonly Remise[];
  readonly destinations: Readonly<Record<ProducteurRemise, readonly Destinataire[]>>;
  readonly export: boolean;
  readonly motif: string | null;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v !== "";
const texteOuNul = (v: unknown): v is string | null => v === null || typeof v === "string";
const date = (v: unknown): v is string => texte(v) && !Number.isNaN(Date.parse(v));

function lireDestinataire(v: unknown): Destinataire | null {
  return objet(v) && texte(v.id) && typeof v.nom === "string" && texteOuNul(v.etude) && texteOuNul(v.etudeNom)
    ? { id: v.id, nom: v.nom, etude: v.etude, etudeNom: v.etudeNom } : null;
}

function lireRemise(v: unknown): Remise | null {
  if (!objet(v) || !texte(v.id) || !Number.isSafeInteger(v.revision) || !PRODUCTEURS_REMISE.includes(v.producteur as ProducteurRemise)
    || !date(v.envoyeeLe) || !(v.retireeLe === null || date(v.retireeLe)) || !Number.isSafeInteger(v.revisionsRemises)) return null;
  const destination = lireDestinataire(v.destination);
  return destination && { id: v.id, revision: v.revision as number, producteur: v.producteur as ProducteurRemise, destination, envoyeeLe: v.envoyeeLe, retireeLe: v.retireeLe,
    revisionsRemises: v.revisionsRemises as number };
}

function tous<T>(v: unknown, lire: (x: unknown) => T | null): readonly T[] | null {
  if (!Array.isArray(v)) return null;
  const lus = v.map(lire);
  return lus.every((x) => x !== null) ? lus as T[] : null;
}

export function lireRemises(v: unknown): RemisesLues | null {
  if (!objet(v) || !objet(v.destinations) || typeof v.export !== "boolean" || !(v.motif === null || texte(v.motif))) return null;
  const remises = tous(v.remises, lireRemise), anterieures = tous(v.anterieures, lireRemise);
  const planches = tous(v.destinations["00"], lireDestinataire), dessins = tous(v.destinations["01"], lireDestinataire), dossiers = tous(v.destinations["04"], lireDestinataire);
  return remises && anterieures && planches && dessins && dossiers
    ? { remises, anterieures, destinations: { "00": planches, "01": dessins, "04": dossiers }, export: v.export, motif: v.motif } : null;
}

export type EtatRemise = "non-envoyee" | "recue" | "nouvelle-revision" | "retiree" | "suspendue" | "refuse" | "sans-destinataire";
export interface SituationRemise {
  readonly etat: EtatRemise;
  /** Reçus à montrer, le plus récent d'abord. */
  readonly recus: readonly Remise[];
  /** Destinataires qui n'ont pas cette publication, celui de la dernière remise d'abord. */
  readonly restantes: readonly Destinataire[];
}

export function situationRemise(r: RemisesLues, producteur: ProducteurRemise): SituationRemise {
  const siennes = r.remises.filter((x) => x.producteur === producteur);
  const vivantes = siennes.filter((x) => x.retireeLe === null);
  const recues = new Set(vivantes.map((x) => x.destination.id));
  const anterieures = r.anterieures.filter((x) => x.producteur === producteur && !recues.has(x.destination.id));
  const recus = [...siennes, ...anterieures];
  const connues = new Set(anterieures.map((x) => x.destination.id));
  const libres = r.destinations[producteur].filter((d) => !recues.has(d.id));
  const restantes = [...libres.filter((d) => connues.has(d.id)), ...libres.filter((d) => !connues.has(d.id))];
  const vivant = vivantes.length > 0 || anterieures.length > 0;
  const etat: EtatRemise = r.motif !== null ? (vivant ? "suspendue" : "refuse")
    : vivantes.length > 0 ? "recue" : !r.export ? "refuse" : restantes.length === 0 ? "sans-destinataire"
    : anterieures.length > 0 ? "nouvelle-revision" : siennes.length > 0 ? "retiree" : "non-envoyee";
  return { etat, recus, restantes };
}

/** « Étude · Variante » pour un dessin, « Étude · Dossier » pour un dossier, le nom seul pour une Planche. */
export const nomDestinataire = (d: Destinataire) => d.etudeNom === null ? d.nom : `${d.etudeNom} · ${d.nom}`;
