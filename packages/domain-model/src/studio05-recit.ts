/**
 * ASP-L13a · Récit de Studio 05, contrat et opérations pures.
 *
 * Deux règles portent le lot :
 * - le récit ne cite que ce qui est enregistré : une carte présentable porte une référence exacte vers un objet
 *   enregistré (révision publiée d'un diagramme GeoData, contour Situation d'une zone à sa révision, ou résultat et
 *   représentation d'étude), relue par l'interface à chaque affichage ;
 * - aucun texte généré : titre et légende sont saisis par l'auteur. Le modèle ne fabrique aucune phrase. Un titre
 *   peut rester vide (décision du coordinateur, 21.12.2026) : il reste vide en base et en publication, et
 *   l'interface affiche alors un libellé par défaut traduit, jamais enregistré.
 *
 * Les cartes du prototype (`{ titre, mode, vue }`, titre pris parmi les familles) restent lisibles comme cartes
 * importées, sans référence : elles ne sont ni présentées ni citées (`recitCitable`).
 * Aucune requête, aucun DOM. Le temps du récit (index de carte) est indépendant du temps physique d'un résultat.
 */
import { z } from "zod";
import { ReferenceDiagrammeEtudeSchema } from "./studio-etude.js";
import { familles, modes, vues } from "./studio05-choix.js";

export const FORMAT_CARTE_RECIT = "studio05-recit/2" as const;
export const MAX_CARTES_RECIT = 24;
export const MAX_TITRE_RECIT = 180;
export const MAX_LEGENDE_RECIT = 1200;

const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
// Révisions rangées en colonnes `integer` (PostgreSQL) : au-delà de 2 147 483 647, refus à la saisie.
const numero = z.int().positive().max(2147483647);
const parmi = (liste: readonly string[]) => z.string().refine(v => liste.includes(v));
/**
 * Révision d'étude citée par une carte, sous sa forme canonique : non vide, sans espace autour, jamais retouchée.
 * `RevisionEtudeSchema` applique `trim` : « 1 » et « 1 » suivi d'une espace y deviendraient la même révision après une
 * édition, mais deux révisions distinctes pour la lecture brute de la configuration. Le récit refuse donc la forme
 * non canonique à l'entrée, et toute lecture rend la référence identique jusqu'à la persistance.
 */
const canonique = z.string().min(1).refine(v => v.trim() === v, "espaces autour de la référence");
const revisionCitee = z.strictObject({ id: canonique, revision: canonique });

/** Ce qu'une carte cite. Jamais une vue de travail : seulement un objet enregistré, désigné par sa révision. */
export const ReferenceCarteRecitSchema = z.discriminatedUnion("genre", [
  z.strictObject({ genre: z.literal("diagramme"), diagramme: ReferenceDiagrammeEtudeSchema }),
  z.strictObject({ genre: z.literal("situation"), zone: z.strictObject({ id: identifiant, revision: numero }) }),
  z.strictObject({ genre: z.literal("resultat"), resultat: revisionCitee, representation: revisionCitee }),
]);
export type ReferenceCarteRecit = z.infer<typeof ReferenceCarteRecitSchema>;

/** Titre et légende sont le texte de l'auteur, vides permis ; la référence ne change plus après l'ajout. */
export const CarteRecitSchema = z.strictObject({
  format: z.literal(FORMAT_CARTE_RECIT),
  id: identifiant,
  titre: z.string().max(MAX_TITRE_RECIT).refine(v => v.trim() === v, "espaces autour du titre"),
  legende: z.string().max(MAX_LEGENDE_RECIT),
  mode: parmi(modes),
  vue: parmi(vues),
  reference: ReferenceCarteRecitSchema,
});
export type CarteRecit = z.infer<typeof CarteRecitSchema>;

/**
 * Carte historique du prototype, sans référence. Elle reste lisible et importable, y compris quand elle porte un
 * `id` (pas de refus à la reprise), mais elle n'est jamais présentée ni citée : `etatCitationCarte` la déclare
 * « non citable » avec son motif. Son `id` éventuel ne la rend pas citable.
 */
export const CarteImporteeSchema = z.strictObject({ id: identifiant.optional(), titre: parmi(familles), mode: parmi(modes), vue: parmi(vues) });
export type CarteImportee = z.infer<typeof CarteImporteeSchema>;

export type EntreeRecit = CarteRecit | CarteImportee;

export const estCarteCitable = (e: EntreeRecit): e is CarteRecit => "format" in e;

/** Motif d'une carte non citable : une carte historique n'a pas de référence vers un objet enregistré. */
export const MOTIF_CARTE_NON_CITABLE = "reference_absente" as const;
/** Motif d'une carte qui reprend la référence, le mode et la vue d'une carte placée avant elle (récit importé). */
export const MOTIF_CARTE_DOUBLON = "doublon" as const;
export type MotifCarteNonCitable = typeof MOTIF_CARTE_NON_CITABLE | typeof MOTIF_CARTE_DOUBLON;
export type EtatCitationCarte = { citable: true } | { citable: false; motif: MotifCarteNonCitable };
/** État d'une entrée prise seule ; dans un récit, `etatsCitationRecit` signale en plus les doublons. */
export const etatCitationCarte = (e: EntreeRecit): EtatCitationCarte =>
  estCarteCitable(e) ? { citable: true } : { citable: false, motif: MOTIF_CARTE_NON_CITABLE };

/** Valide un récit enregistré ; lève une erreur s'il est invalide (24 entrées au plus, identifiants uniques). */
export function lireRecit(valeur: unknown): EntreeRecit[] {
  if (!Array.isArray(valeur) || valeur.length > MAX_CARTES_RECIT) throw new Error("Récit invalide.");
  const lu = valeur.map((v): EntreeRecit => {
    const carte = CarteRecitSchema.safeParse(v);
    if (carte.success) return carte.data;
    const importee = CarteImporteeSchema.safeParse(v);
    if (importee.success) return importee.data;
    throw new Error("Récit invalide.");
  });
  const ids = lu.filter(estCarteCitable).map(c => c.id);
  if (new Set(ids).size !== ids.length) throw new Error("Récit invalide.");
  return lu;
}

/**
 * Ce que la publication (ASP-L14) peut citer : les cartes à référence, dans l'ordre de l'auteur, sans les cartes
 * importées ni les doublons. La publication relit encore chaque référence avant de la figer.
 */
export function recitCitable(configuration: { readonly recit: readonly unknown[] }): CarteRecit[] {
  return cartesPresentables(lireRecit(configuration.recit));
}

const serialise = (x: unknown): string => {
  if (Array.isArray(x)) return `[${x.map(serialise).join(",")}]`;
  if (x && typeof x === "object") {
    return `{${Object.keys(x).sort().map(k => `${JSON.stringify(k)}:${serialise((x as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(x) ?? "null";
};
/** Même objet enregistré : même genre et mêmes révisions, quel que soit l'ordre des clés. */
export const cleReferenceRecit = (r: ReferenceCarteRecit) => serialise(r);

export type MotifRefusRecit = "invalide" | "sans_reference" | "plein" | "doublon" | "identifiant_pris" | "introuvable" | "importee";
export type OperationRecit = { ok: true; recit: EntreeRecit[] } | { ok: false; motif: MotifRefusRecit };
const refus = (motif: MotifRefusRecit): OperationRecit => ({ ok: false, motif });
/** Même vue d'un même objet enregistré : même référence, même mode, même vue (l'identifiant et le texte n'y entrent pas). */
const cleVueRecit = (c: CarteRecit) => serialise([c.mode, c.vue, c.reference]);
const memeVue = (a: CarteRecit, b: CarteRecit) => cleVueRecit(a) === cleVueRecit(b);

/**
 * État de citation de chaque entrée, dans l'ordre du récit. L'ajout refuse déjà le doublon, mais un récit importé ou
 * enregistré avant ce contrôle peut répéter la même vue sous deux identifiants : il reste lisible (aucun refus à la
 * reprise), seule la première carte est citable, les suivantes sont « non citables » avec le motif `doublon`.
 */
export function etatsCitationRecit(recit: readonly EntreeRecit[]): EtatCitationCarte[] {
  const vues = new Set<string>();
  return recit.map((e): EtatCitationCarte => {
    if (!estCarteCitable(e)) return { citable: false, motif: MOTIF_CARTE_NON_CITABLE };
    const cle = cleVueRecit(e);
    if (vues.has(cle)) return { citable: false, motif: MOTIF_CARTE_DOUBLON };
    vues.add(cle);
    return { citable: true };
  });
}

function lireNouvelle(saisie: unknown, recit: readonly EntreeRecit[]): CarteRecit | MotifRefusRecit {
  // Vue de travail non enregistrée : rien à citer.
  if (saisie && typeof saisie === "object" && (saisie as { reference?: unknown }).reference == null) return "sans_reference";
  const lu = CarteRecitSchema.safeParse(saisie);
  if (!lu.success) return "invalide";
  if (recit.some(e => estCarteCitable(e) && e.id === lu.data.id)) return "identifiant_pris";
  if (recit.some(e => estCarteCitable(e) && memeVue(e, lu.data))) return "doublon";
  return lu.data;
}

/** Ajoute en fin de récit la vue courante, si elle cite un objet enregistré. */
export function ajouterCarteRecit(recit: readonly EntreeRecit[], saisie: unknown): OperationRecit {
  if (recit.length >= MAX_CARTES_RECIT) return refus("plein");
  const carte = lireNouvelle(saisie, recit);
  return typeof carte === "string" ? refus(carte) : { ok: true, recit: [...recit, carte] };
}

/** Remplace une carte importée par une carte à référence, à la même place (choix de l'auteur, D2). */
export function rattacherCarteRecit(recit: readonly EntreeRecit[], index: number, saisie: unknown): OperationRecit {
  const actuelle = recit[index];
  if (!actuelle) return refus("introuvable");
  if (estCarteCitable(actuelle)) return refus("invalide");
  const carte = lireNouvelle(saisie, recit);
  return typeof carte === "string" ? refus(carte) : { ok: true, recit: recit.map((e, i) => i === index ? carte : e) };
}

/** Seul le texte de l'auteur change ; la référence, le mode et la vue restent ceux de l'ajout. */
export function modifierCarteRecit(recit: readonly EntreeRecit[], id: string,
  texte: { readonly titre: string; readonly legende: string }): OperationRecit {
  const index = recit.findIndex(e => estCarteCitable(e) && e.id === id);
  if (index < 0) return refus("introuvable");
  const lu = CarteRecitSchema.safeParse({ ...recit[index], titre: texte.titre, legende: texte.legende });
  return lu.success ? { ok: true, recit: recit.map((e, i) => i === index ? lu.data : e) } : refus("invalide");
}

export function deplacerCarteRecit(recit: readonly EntreeRecit[], index: number, sens: -1 | 1): OperationRecit {
  const cible = index + sens;
  if (!recit[index] || !recit[cible]) return refus("introuvable");
  const copie = [...recit];
  [copie[index], copie[cible]] = [copie[cible]!, copie[index]!];
  return { ok: true, recit: copie };
}

export function retirerCarteRecit(recit: readonly EntreeRecit[], index: number): OperationRecit {
  return recit[index] ? { ok: true, recit: recit.filter((_, i) => i !== index) } : refus("introuvable");
}

/** Cartes que le lecteur présente : les cartes à référence seulement, dans l'ordre, chaque vue une seule fois. */
export function cartesPresentables(recit: readonly EntreeRecit[]): CarteRecit[] {
  const etats = etatsCitationRecit(recit);
  return recit.filter((e, i): e is CarteRecit => estCarteCitable(e) && etats[i]!.citable);
}

/** Index borné du lecteur ; un récit vide n'a pas de carte courante (-1). */
export function borneIndexRecit(index: number, nombre: number): number {
  if (nombre <= 0) return -1;
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(nombre - 1, Math.trunc(index)));
}
