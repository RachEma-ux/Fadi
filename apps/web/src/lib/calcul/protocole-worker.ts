/**
 * Côté Worker : branche une table de traitements sur une portée (`self` du Worker, ou une portée simulée par le banc
 * d'essai qui exécute ce même code dans le processus de test). Chaque demande `{ id, nature, charge }` reçoit des
 * progressions éventuelles puis une seule réponse, valeur ou erreur. Ni React ni DOM.
 */
import { ANNONCE_PRET, type AnnonceWorker, type DemandeWorker, type Progression, type ReponseWorker } from "./hote-worker";
import { posterAvecTransfert } from "./transferts";

export interface Traitement {
  executer: (charge: never, progresser: (p: Progression) => void) => unknown;
  /** Objets de la valeur à transférer plutôt que copier (tampons d'un PDF, par exemple). */
  transfert?: (valeur: never) => Transferable[];
}
export type Traitements = Record<string, Traitement>;

/** Ce que le protocole utilise d'une portée de Worker. */
export interface PorteeWorker {
  onmessage: ((e: MessageEvent<DemandeWorker>) => unknown) | null;
  postMessage(message: ReponseWorker, transfert?: Transferable[]): void;
}

export function brancher(portee: PorteeWorker, traitements: Traitements): void {
  portee.onmessage = async (e) => {
    const { id, nature, charge } = e.data;
    const t = Object.hasOwn(traitements, nature) ? traitements[nature] : undefined;
    if (!t) { portee.postMessage({ id, erreur: `Traitement inconnu : ${nature}` }); return; }
    try {
      const valeur = await t.executer(charge as never, (progression) => portee.postMessage({ id, progression }));
      // D.3-01 : propriété des tampons affirmée avant le transfert ; la valeur n'est plus lue ici ensuite.
      posterAvecTransfert((m: ReponseWorker, tr) => portee.postMessage(m, tr), { id, valeur }, t.transfert?.(valeur as never) ?? []);
    } catch (err) {
      portee.postMessage({ id, erreur: err instanceof Error ? err.message : String(err) });
    }
  };
}

/** Annonce que le script du Worker est chargé : à appeler une fois branché, pour un hôte qui surveille le démarrage. */
export function annoncerPret(portee: { postMessage(message: AnnonceWorker): void }): void {
  portee.postMessage(ANNONCE_PRET);
}

/** Exécution directe (sans Worker) de la même table : même code, mêmes résultats. */
export function executerDirectement(traitements: Traitements) {
  return (nature: string, charge: unknown, progresser: (p: Progression) => void): unknown => {
    const t = Object.hasOwn(traitements, nature) ? traitements[nature] : undefined;
    if (!t) throw new Error(`Traitement inconnu : ${nature}`);
    return t.executer(charge as never, progresser);
  };
}
