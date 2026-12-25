/**
 * Message d'un champ à saisie gardée (`saisie-gardee.ts`) : toujours sous sa case, jamais en bas de l'écran. Il est relié au
 * champ pour un lecteur d'écran (`aria-invalid`, `aria-describedby`) et la case prend un contour d'erreur (`style.css`).
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ApiError } from "./api";
import { EcartServeur, type EtatSaisie } from "./saisie-gardee";

export const ECHEC_ENREGISTREMENT = "La saisie n’a pas pu être enregistrée.";

/** Attributs à poser sur la case ; aucun quand il n'y a rien à dire. */
export const lienAvis = (id: string, avis: ReactNode) => (avis ? { "aria-invalid": true, "aria-describedby": id, "data-avis-saisie": "" } as const : {});

/** Le message sous la case. À placer hors du `<label>`, sinon il entrerait dans le nom du champ. */
export const AvisChamp = ({ id, avis, attribut }: { id: string; avis: ReactNode; /** Attribut `data-*` de repérage, facultatif. */ attribut?: Record<`data-${string}`, string> }) =>
  avis ? <small id={id} className="avis-champ" role="alert" {...attribut}>{avis}</small> : null;

/**
 * Motif du dernier refus d'un champ. `suivre` enveloppe la fonction d'envoi ; `motif` reste tant que la saisie n'est pas
 * enregistrée (`etat.echec`), même quand l'écran a été quitté puis rouvert. Un écart avec le serveur n'est pas un refus.
 */
export function useMotifRefus<T>(etat: EtatSaisie<T>): { motif: string | null; suivre: (envoi: (lue: T) => Promise<T>) => (lue: T) => Promise<T> } {
  const [dernier, setDernier] = useState<string | null>(null);
  const suivre = (envoi: (lue: T) => Promise<T>) => async (lue: T) => {
    try {
      return await envoi(lue);
    } catch (err) {
      if (!(err instanceof EcartServeur)) setDernier(err instanceof ApiError ? err.serverMessage : null);
      throw err;
    }
  };
  return { motif: etat.echec ? dernier ?? ECHEC_ENREGISTREMENT : null, suivre };
}

/** Signale à la section qu'un de ses champs porte un avis (refus, saisie hors limite, valeur changée ailleurs). */
export type SignalerChamp = (champ: string, enAvis: boolean) => void;

/** Champs d'une section qui portent un avis : son résumé plié les nomme, dans l'ordre où ils sont apparus. */
export function useChampsEnAvis(): [ReadonlySet<string>, SignalerChamp] {
  const [champs, setChamps] = useState<ReadonlySet<string>>(new Set());
  const signaler = useCallback<SignalerChamp>((champ, enAvis) => {
    setChamps((s) => {
      if (s.has(champ) === enAvis) return s;
      const n = new Set(s);
      if (enAvis) n.add(champ); else n.delete(champ);
      return n;
    });
  }, []);
  return [champs, signaler];
}

/** À appeler dans le champ : son avis est signalé à la section, et retiré quand le champ disparaît. */
export function useSignalerAvis(champ: string, avis: ReactNode, signaler: SignalerChamp) {
  const enAvis = Boolean(avis);
  useEffect(() => {
    signaler(champ, enAvis);
    return () => signaler(champ, false);
  }, [champ, enAvis, signaler]);
}
