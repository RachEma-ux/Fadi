/**
 * Une grande Planche se convertit hors du serveur principal : les autres comptes n'attendent pas. Même mécanisme et même
 * file que les fichiers IFC et STEP (`lecture-a-part.ts`). Une petite se calcule sur place, en quelques millisecondes.
 */
import { avecPlaceDeLecture, executerAPart } from "./lecture-a-part.js";
import { calculer, type DemandePlanche, type ResultatsPlanche } from "./planche-calculs.js";

/** Au-delà de ce poids (caractères de JSON), le calcul part dans un autre processus. */
export const PLANCHE_SUR_PLACE = 64_000;
export const DELAI_PLANCHE_MS = 30_000;
/** `occupe` : trop de fichiers attendent, ou le calcul n'a pas pu se faire ; la demande est à refaire. */
export type IssuePlanche<G extends DemandePlanche["genre"]> = ResultatsPlanche[G] | { statut: "occupe" } | { statut: "refuse"; motif: "limites" };

/** Demandes d'un compte gardées en mémoire, celle qui se calcule comprise ; au-delà, « occupe » sans attendre. */
export const DEMANDES_PAR_COMPTE = 3;
const enCours = new Map<string, number>();
/**
 * Demandes d'un même compte, l'une après l'autre : changer de Planche dans la liste ne donne pas de refus. Un compte ne
 * tient qu'une place dans la file, fichier ou Planche : pendant qu'il lit un IFC, sa Planche est « occupe ».
 */
const parCompte = new Map<string, Promise<unknown>>();
const OCCUPE = { statut: "occupe" } as const;

export async function calculerPlanche<G extends DemandePlanche["genre"]>(demande: Extract<DemandePlanche, { genre: G }>, compte: string, signal?: AbortSignal, o: { delai?: number } = {}): Promise<IssuePlanche<G>> {
  if (demande.modele.length <= PLANCHE_SUR_PLACE && (demande.genre !== "fusionner" || JSON.stringify(demande).length <= PLANCHE_SUR_PLACE)) return calculer(demande);
  const places = enCours.get(compte) ?? 0;
  if (places >= DEMANDES_PAR_COMPTE || signal?.aborted) return OCCUPE;
  enCours.set(compte, places + 1);
  // Le tampon se fabrique à son tour ; une demande abandonnée rend la sienne aussitôt, sans attendre ce tour.
  let gardee: DemandePlanche | null = demande;
  const lire = async (): Promise<IssuePlanche<G>> => {
    if (!gardee) return OCCUPE;
    const octets = Buffer.from(JSON.stringify(gardee));
    gardee = null;
    const issue = await avecPlaceDeLecture(compte, (tour, compter) => (compter(octets.length)
      ? tour(() => executerAPart<ResultatsPlanche[G]>({
        developpement: new URL("./planche-a-part.worker-dev.mjs", import.meta.url),
        production: new URL("./planche-a-part.worker.js", import.meta.url),
        octets, signal, delai: o.delai ?? DELAI_PLANCHE_MS,
      }))
      : Promise.resolve(null)));
    if (issue?.etat === "lue") return issue.reponse;
    return issue?.etat === "interrompue" ? { statut: "refuse", motif: "limites" } : OCCUPE;
  };
  const mienne = (parCompte.get(compte) ?? Promise.resolve()).then(lire, lire);
  parCompte.set(compte, mienne);
  const finir = () => { if (parCompte.get(compte) === mienne) parCompte.delete(compte); };
  void mienne.then(finir, finir);
  let abandonner = () => {};
  const abandon = new Promise<IssuePlanche<G>>((ok) => { abandonner = () => { gardee = null; ok(OCCUPE); }; });
  signal?.addEventListener("abort", abandonner, { once: true });
  try { return await Promise.race([mienne, abandon]); } finally {
    signal?.removeEventListener("abort", abandonner);
    const n = (enCours.get(compte) ?? 1) - 1;
    if (n > 0) enCours.set(compte, n); else enCours.delete(compte);
  }
}
