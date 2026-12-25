/**
 * Lignes chiffrables du métré classé (F11.4), calculées hors de la boucle d'événements de l'API. Le modèle complet d'un
 * bâtiment demande plus que la garde des agents : le calcul a la garde de l'écran, dans un processus neuf, avec le
 * délai, la mémoire et la file des lectures de fichiers (`lecture-a-part.ts`). La sortie est validée ; une panne, un
 * délai ou une file pleine est un refus motivé, jamais une liste partielle ni un zéro.
 */
import { z } from "zod";
import { MOTIFS_CONTRACTUELS, type LigneChiffrable } from "@parcours/sandbox-planche-model";
import { avecPlaceDeLecture, DELAI_LECTURE_A_PART_MS, executerAPart } from "./lecture-a-part.js";

export type MotifMetreClasse = "portee_indisponible" | "chiffrage_occupe" | "chiffrage_delai" | "chiffrage_indisponible";
export type IssueMetreClasse = { readonly ok: true; readonly lignes: readonly LigneChiffrable[]; readonly seuilBaies: number | null } | { readonly ok: false; readonly motif: MotifMetreClasse };

const sortie = z.object({
  lignes: z.array(z.object({
    id: z.string().regex(/^classe:[0-9]{1,3}$/), origine: z.literal("metre-classe"), libelle: z.string(),
    grandeurs: z.array(z.object({ unite: z.string(), quantite: z.string().regex(/^[0-9]+(?:\.[0-9]+)?$/).nullable() }).strict()).length(1),
    chemins: z.array(z.array(z.string()).min(1)).min(1),
    motifsQuantite: z.array(z.enum(MOTIFS_CONTRACTUELS)).optional(),
    mursRecouverts: z.object({ nombre: z.number().int().positive(), surface: z.string().regex(/^[0-9]+(?:\.[0-9]+)?$/), hors: z.literal(true).optional() }).strict().optional(),
    mursCoins: z.object({ nombre: z.number().int().positive(), surface: z.string().regex(/^[0-9]+(?:\.[0-9]+)?$/) }).strict().optional(),
    mursSansTrace: z.number().int().positive().optional(),
    classement: z.object({ categorie: z.string(), lot: z.string(), code: z.string(), horsQuantite: z.boolean() }).strict(),
  }).strict()).max(300).nullable(),
  seuilBaies: z.number().positive().nullable(),
}).strict();

/** `modele` : le texte JSON lu en base, relu et contrôlé par le processus. Ne lève jamais. */
export async function lignesMetreClasseHorsFil(compte: string, modele: string, o: { readonly signal?: AbortSignal; readonly delaiMs?: number; readonly cible?: URL } = {}): Promise<IssueMetreClasse> {
  const issue = await avecPlaceDeLecture(compte, (tour) => tour(() => executerAPart<unknown>({
    developpement: o.cible ?? new URL("./metre-classe.worker-dev.mjs", import.meta.url),
    production: o.cible ?? new URL("./metre-classe.worker.js", import.meta.url),
    octets: Buffer.from(modele),
    delai: o.delaiMs ?? DELAI_LECTURE_A_PART_MS,
    signal: o.signal,
  })));
  if (!issue) return { ok: false, motif: "chiffrage_occupe" };
  if (issue.etat === "indisponible") return { ok: false, motif: "chiffrage_indisponible" };
  if (issue.etat === "interrompue") return { ok: false, motif: "chiffrage_delai" };
  const lue = sortie.safeParse(issue.reponse);
  if (!lue.success) return { ok: false, motif: "chiffrage_indisponible" };
  return lue.data.lignes ? { ok: true, lignes: lue.data.lignes as readonly LigneChiffrable[], seuilBaies: lue.data.seuilBaies } : { ok: false, motif: "portee_indisponible" };
}
