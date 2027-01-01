/**
 * Quantités d'une Planche calculées hors de la boucle d'événements de l'API : lignes d'un chiffrage, comparaison de ses
 * variantes, quantités et emprises demandées par un agent. Le modèle complet d'un bâtiment demande plus que la garde
 * tenue dans l'API : le calcul a celle de l'écran, dans un processus neuf, avec le délai, la mémoire et la file des
 * lectures de fichiers (`lecture-a-part.ts`). La sortie est validée ; une panne, un délai ou une file pleine est un
 * refus motivé, jamais une liste partielle ni un zéro.
 */
import { z } from "zod";
import {
  LIMITE_LIGNES_CHIFFRAGE, MOTIFS_CONTRACTUELS, type ColonneComparaison, type EmprisesAgent, type LigneChiffrable, type PorteeChiffrage,
  type QuantitesAgent, type ReferenceComparaison,
} from "@parcours/sandbox-planche-model";
import { avecPlaceDeLecture, compteEnLecture, DELAI_LECTURE_A_PART_MS, executerAPart } from "./lecture-a-part.js";

export type DemandeQuantites =
  | { readonly tache: "lignes"; readonly portee: PorteeChiffrage }
  | { readonly tache: "comparer"; readonly reference: ReferenceComparaison }
  | { readonly tache: "quantites" }
  | { readonly tache: "emprises"; readonly objets?: readonly string[] | undefined };

type MotifAPart = "chiffrage_deja_en_cours" | "chiffrage_occupe" | "chiffrage_delai" | "chiffrage_indisponible";
type IssueQuantites<T> = { readonly ok: true; readonly resultat: T | null } | { readonly ok: false; readonly motif: MotifAPart };
type Options = { readonly signal?: AbortSignal; readonly delaiMs?: number; readonly cible?: URL };

const ligne = z.object({
  id: z.string().regex(/^(?:bois|panneaux|locaux|metres|classe):[0-9]{1,3}$/), origine: z.enum(["bois", "panneaux", "locaux", "metres", "metre-classe"]), libelle: z.string(),
  grandeurs: z.array(z.object({ unite: z.string(), quantite: z.string().regex(/^[0-9]+(?:\.[0-9]+)?$/).nullable() }).strict()).min(1).max(4),
  chemins: z.array(z.array(z.string()).min(1)).min(1),
  motifsQuantite: z.array(z.enum(MOTIFS_CONTRACTUELS)).optional(),
  classement: z.object({ categorie: z.string(), lot: z.string(), code: z.string(), horsQuantite: z.boolean() }).strict().optional(),
}).strict();
const mesure = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), lignes: z.array(ligne).max(LIMITE_LIGNES_CHIFFRAGE) }).strict(),
  z.object({ ok: z.literal(false), motif: z.enum(["mesure", "lignes"]), nombre: z.number().int().positive().optional(), limite: z.number().int().positive().optional() }).strict(),
]);
const colonnes = z.array(z.object({ variante: z.string().nullable(), montant: z.string().regex(/^[0-9]+(?:\.[0-9]+)?$/).nullable(), motif: z.enum(["couverture", "calcul"]).nullable() }).strict()).max(24);
const pourAgent = z.discriminatedUnion("etat", [z.object({ etat: z.literal("evalue") }).passthrough(), z.object({ etat: z.literal("non_evalue"), motif: z.string() }).passthrough()]);

/** `modele` : le texte JSON lu en base, relu et contrôlé par le processus. `resultat` nul : modèle illisible. Ne lève jamais. */
async function executer<T>(compte: string, modele: string, demande: DemandeQuantites, forme: z.ZodType, o: Options): Promise<IssueQuantites<T>> {
  // Même compte, autre onglet ou import en cours : la cause n'est pas la charge du serveur, elle se dit autrement.
  if (compteEnLecture(compte)) return { ok: false, motif: "chiffrage_deja_en_cours" };
  const issue = await avecPlaceDeLecture(compte, (tour) => tour(() => executerAPart<unknown>({
    developpement: o.cible ?? new URL("./quantites-a-part.worker-dev.mjs", import.meta.url),
    production: o.cible ?? new URL("./quantites-a-part.worker.js", import.meta.url),
    octets: Buffer.from(`{"modele":${modele},"demande":${JSON.stringify(demande)}}`),
    delai: o.delaiMs ?? DELAI_LECTURE_A_PART_MS,
    signal: o.signal,
  })));
  if (!issue) return { ok: false, motif: "chiffrage_occupe" };
  if (issue.etat === "indisponible") return { ok: false, motif: "chiffrage_indisponible" };
  if (issue.etat === "interrompue") return { ok: false, motif: "chiffrage_delai" };
  const lue = z.object({ resultat: forme.nullable() }).strict().safeParse(issue.reponse);
  return lue.success ? { ok: true, resultat: lue.data.resultat as T | null } : { ok: false, motif: "chiffrage_indisponible" };
}

export type RefusChiffrageAPart = { readonly ok: false; readonly motif: MotifAPart | "portee_indisponible" } | { readonly ok: false; readonly motif: "trop_de_lignes"; readonly nombre: number; readonly limite: number };
export type IssueLignes = { readonly ok: true; readonly lignes: readonly LigneChiffrable[] } | RefusChiffrageAPart;

export async function lignesChiffrablesAPart(compte: string, modele: string, portee: PorteeChiffrage, o: Options = {}): Promise<IssueLignes> {
  const r = await executer<z.infer<typeof mesure>>(compte, modele, { tache: "lignes", portee }, mesure, o);
  if (!r.ok) return r;
  if (r.resultat?.ok) return { ok: true, lignes: r.resultat.lignes as readonly LigneChiffrable[] };
  if (r.resultat?.motif === "lignes" && r.resultat.nombre && r.resultat.limite) return { ok: false, motif: "trop_de_lignes", nombre: r.resultat.nombre, limite: r.resultat.limite };
  return { ok: false, motif: "portee_indisponible" };
}

export async function comparerEstimatifAPart(compte: string, modele: string, reference: ReferenceComparaison, o: Options = {}): Promise<{ readonly ok: true; readonly colonnes: readonly ColonneComparaison[] } | RefusChiffrageAPart> {
  const r = await executer<readonly ColonneComparaison[]>(compte, modele, { tache: "comparer", reference }, colonnes, o);
  if (!r.ok) return r;
  return r.resultat ? { ok: true, colonnes: r.resultat } : { ok: false, motif: "portee_indisponible" };
}

/** Pour un agent, la cause se dit en motif de « non évalué ». Sa file est à part de celle de la personne : il ne bloque pas son chiffrage. */
const MOTIFS_AGENT = { chiffrage_deja_en_cours: "calcul_deja_en_cours", chiffrage_occupe: "serveur_occupe", chiffrage_delai: "calcul_trop_long", chiffrage_indisponible: "calcul_interrompu" } as const;
type RefusAgent = { readonly etat: "non_evalue"; readonly motif: typeof MOTIFS_AGENT[MotifAPart] | "modele_non_lisible" };

export async function pourAgentAPart(compte: string, modele: unknown, demande: { readonly tache: "quantites" }): Promise<QuantitesAgent | RefusAgent>;
export async function pourAgentAPart(compte: string, modele: unknown, demande: { readonly tache: "emprises"; readonly objets?: readonly string[] | undefined }): Promise<EmprisesAgent | RefusAgent>;
export async function pourAgentAPart(compte: string, modele: unknown, demande: Extract<DemandeQuantites, { tache: "quantites" | "emprises" }>): Promise<QuantitesAgent | EmprisesAgent | RefusAgent> {
  const r = await executer<QuantitesAgent | EmprisesAgent>(`agent:${compte}`, JSON.stringify(modele), demande, pourAgent, {});
  if (!r.ok) return { etat: "non_evalue", motif: MOTIFS_AGENT[r.motif] };
  return r.resultat ?? { etat: "non_evalue", motif: "modele_non_lisible" };
}
