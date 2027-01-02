/**
 * Lectures calculées de GeoData (GWS-299) : profil, visibilité, comparaison, comptes, synthèse… passent par
 * l'ordonnanceur de Studio (`lib/calcul/ordonnanceur.ts`), sur une seule file pour la page.
 *
 * - Une nouvelle demande de la même clé remplace la précédente : la requête en vol est arrêtée et sa place rendue.
 * - Une demande annulée ou remplacée vaut `ecartee` : l'appelant n'affiche rien, même si sa réponse arrive ensuite.
 * - Une lecture ne modifie rien au serveur : elle peut toujours être arrêtée. Un enregistrement ne passe jamais ici.
 */
import { Ordonnanceur, type ClasseTache, type PoigneeTache } from "../../lib/calcul/ordonnanceur";
import { ErreurGeoData } from "./client";

export type IssueCalcul<R> = { readonly etat: "ok"; readonly valeur: R } | { readonly etat: "erreur"; readonly erreur: unknown } | { readonly etat: "ecartee" };
export interface Calcul<R> { readonly issue: Promise<IssueCalcul<R>>; annuler(): void }

type Lecture = (signal: AbortSignal) => Promise<unknown>;
/** Réponse du serveur ou refus, gardé tel quel : l'ordonnanceur ne retient d'une erreur que son message. */
type Recue = { ok: true; valeur: unknown } | { ok: false; erreur: unknown };
interface Options { classe?: ClasseTache; delaiMs?: number }

/** Délai de garde d'une lecture : au-delà de la limite d'une requête au serveur (120 s). */
const DELAI_MS = 130_000;

export function creerCalculs() {
  const file = new Ordonnanceur({
    delaiMs: DELAI_MS, concurrence: 4, concurrenceFond: 3, reprisesMax: 0,
    executer: ({ charge, signal }) => (charge as Lecture)(signal).then<Recue, Recue>((valeur) => ({ ok: true, valeur }), (erreur: unknown) => ({ ok: false, erreur })),
  });
  const enCours = new Map<string, PoigneeTache<Recue>>();
  let demande = 0;

  function lancer<R>(cle: string, lire: (signal: AbortSignal) => Promise<R>, o: Options = {}): Calcul<R> {
    // Annulation ferme de la précédente : un simple remplacement garderait la place jusqu'à la fin de la requête.
    enCours.get(cle)?.annuler();
    const poignee = file.soumettre<Lecture, Recue>({
      cle, classe: o.classe ?? "interactive", nature: "geodata.lecture", charge: lire, empreinte: { revision: String(++demande), parametres: "" },
      ...(o.delaiMs ? { delaiMs: o.delaiMs } : {}),
    });
    enCours.set(cle, poignee);
    const issue = poignee.issue.then((i): IssueCalcul<R> => {
      if (enCours.get(cle) === poignee) enCours.delete(cle);
      if (i.etat === "done") return i.valeur.ok ? { etat: "ok", valeur: i.valeur.valeur as R } : { etat: "erreur", erreur: i.valeur.erreur };
      if (i.etat === "timed-out") return { etat: "erreur", erreur: new ErreurGeoData(0, "delai", "Délai de calcul dépassé.") };
      if (i.etat === "failed") return { etat: "erreur", erreur: new Error(i.message) };
      return { etat: "ecartee" };
    });
    return { issue, annuler: () => poignee.annuler() };
  }

  return {
    lancer,
    /** Arrête la demande en cours d'une clé, s'il y en a une. */
    annuler: (cle: string) => enCours.get(cle)?.annuler(),
    /** Places prises et demandes en attente. */
    etat: () => ({ enCours: file.enCours, enFile: file.enFile }),
  };
}

export const calculs = creerCalculs();
