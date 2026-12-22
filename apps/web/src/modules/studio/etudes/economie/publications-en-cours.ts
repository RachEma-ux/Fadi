import { useCallback, useState } from "react";
import { ApiError, apiRequest } from "../../../../lib/api";
import { demandePour, UnSeulEnvoi } from "../../../../lib/saisie-gardee";
import { API_ETUDES_ECONOMIQUES, type EtudeOuverte } from "./CadrerEtude";
import { MESSAGES_PUBLIER as M } from "./messages";
import type { corpsPublication } from "./publication";

export type AvisPublication = { ton: "info" | "erreur"; texte: string } | null;
export const messageErreur = (e: unknown, defaut: string) => (e instanceof ApiError && e.serverMessage ? e.serverMessage : defaut);

type Etude = Pick<EtudeOuverte, "id" | "revision">;

/** Publications envoyées depuis cette page, par étude : ce que le formulaire doit savoir quand il revient à l'écran. */
export interface PublicationsEnCours {
  readonly enCours: (etude: string) => boolean;
  /** Issue du dernier envoi de cette révision ; un échec reste dit si une autre révision a été enregistrée entre-temps. */
  readonly avis: (etude: Etude) => AvisPublication;
  readonly dire: (etude: Etude, avis: AvisPublication) => void;
  /** Nombre de publications reçues par le serveur : la liste se relit quand il change. */
  readonly recues: number;
  readonly publier: (etude: Etude, corps: NonNullable<ReturnType<typeof corpsPublication>>, reussie: () => void) => Promise<void>;
}

/**
 * Studio 06 · envoi d'une publication, tenu par la page et non par le formulaire : changer d'onglet pendant la réponse
 * ne rend pas le bouton actif, et la réponse n'est pas perdue. Une seule publication à la fois par étude.
 *
 * Réponse perdue après l'écriture : réessayer le même contenu renvoie la même demande (`requestId`), que le serveur ne
 * publie qu'une fois. Un contenu changé, ou une publication confirmée, ouvre une demande nouvelle.
 */
export function usePublicationsEnCours(): PublicationsEnCours {
  const [etudes, setEtudes] = useState<ReadonlySet<string>>(new Set());
  const [avis, setAvis] = useState<Readonly<Record<string, { revision: number; avis: AvisPublication }>>>({});
  const [recues, setRecues] = useState(0);
  const dire = useCallback((etude: Etude, a: AvisPublication) => setAvis((v) => ({ ...v, [etude.id]: { revision: etude.revision, avis: a } })), []);
  const [envois] = useState(() => new Map<string, UnSeulEnvoi>());
  const publier = useCallback<PublicationsEnCours["publier"]>(async (etude, corps, reussie) => {
    setEtudes((v) => new Set(v).add(etude.id));
    dire(etude, { ton: "info", texte: M.enCours });
    let envoi = envois.get(etude.id);
    if (!envoi) envois.set(etude.id, envoi = new UnSeulEnvoi(undefined, undefined, demandePour(`studio06.publier.${etude.id}`)));
    try {
      await envoi.lancer(corps, (requestId) => apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(etude.id)}/publications`, {
        method: "POST", body: JSON.stringify({ requestId, ...corps }), headers: { "Content-Type": "application/json" },
      }));
      dire(etude, { ton: "info", texte: M.publiee });
      reussie();
      setRecues((n) => n + 1);
    } catch (e) {
      dire(etude, { ton: "erreur", texte: messageErreur(e, M.echec) });
    } finally {
      setEtudes((v) => { const s = new Set(v); s.delete(etude.id); return s; });
    }
  }, [dire, envois]);
  const avisDe = (etude: Etude): AvisPublication => {
    const a = avis[etude.id];
    return a && (a.revision === etude.revision || a.avis?.ton === "erreur") ? a.avis : null;
  };
  return { enCours: (etude) => etudes.has(etude), avis: avisDe, dire, recues, publier };
}
