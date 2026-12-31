import { estFuseauLieu } from "@parcours/sandbox-planche-model";
import { useCallback, useEffect, useState } from "react";
import type { CleMessage } from "../messages";
import { lireFuseauSolaireServeur } from "../preferences/client";
import { instantsSolairesCivils, motifHeureCivile, type TableFuseauSolaire } from "./fuseau-solaire-serveur";

/** `copie` : table relue sur l'appareil faute de réseau, à relire au serveur. */
type Lecture = { table: TableFuseauSolaire | null; copie: boolean };
type Etat = Lecture & { zone: string; annee: number };
/** Tables reçues du serveur, gardées le temps de la page ; ni un échec ni une copie de l'appareil n'y entrent. */
const lues = new Map<string, TableFuseauSolaire>();
const TABLES_MAX = 24;
/** Au-delà, une lecture sans réponse est dite manquée : la personne peut réessayer. */
const DELAI_LECTURE = 20_000;

export async function lireTable(zone: string, annee: number, signal?: AbortSignal): Promise<Lecture> {
  const cle = `${zone}:${annee}`;
  const connue = lues.get(cle);
  if (connue) return { table: connue, copie: false };
  let copie = false;
  const table = await lireFuseauSolaireServeur(zone, annee, AbortSignal.any([AbortSignal.timeout(DELAI_LECTURE), ...(signal ? [signal] : [])]), () => (copie = true));
  if (table && !copie) {
    if (lues.size >= TABLES_MAX) lues.delete(lues.keys().next().value!);
    lues.set(cle, table);
  }
  return { table, copie };
}

/** Pourquoi une heure légale n'a pas de décalage : fuseau à préciser, table non lue, heure sautée, heure répétée. */
export type MotifDecalage = "ambigu" | "non-lue" | "sautee" | "repetee";
/** Texte du refus d'une image d'ombres à cette heure. */
export const texteMotifDecalage = (motif: MotifDecalage): CleMessage =>
  motif === "ambigu" || motif === "non-lue" ? `planche.f17.fuseau.${motif}` : `planche.f17.ombre.refus.heure-${motif}`;

/** Décalage (minutes) d'une heure légale d'après le serveur, ou le motif. Un fuseau ambigu n'est pas demandé au serveur. */
export async function decalageServeur(zone: string, annee: number, mois: number, jour: number, heure: number): Promise<number | MotifDecalage> {
  if (!estFuseauLieu(zone)) return "ambigu";
  const { table } = await lireTable(zone, annee);
  const instants = table && instantsSolairesCivils(table, annee, mois, jour, heure);
  return instants ? (motifHeureCivile(instants) ?? instants[0]!.minutes) : "non-lue";
}

/**
 * État après une lecture. Même table relue : le même objet reste, les calculs déjà faits aussi. Relecture sans réponse
 * utilisable (serveur encore en panne au retour du réseau) : la copie déjà affichée reste, toujours à relire.
 */
export function apresLecture(e: Etat | null, zone: string, annee: number, lu: Lecture): Etat {
  const avant = e?.zone === zone && e.annee === annee ? e : null;
  if (!lu.table && avant?.table && avant.copie) return avant;
  return { zone, annee, copie: lu.copie, table: avant?.table && lu.table && JSON.stringify(avant.table) === JSON.stringify(lu.table) ? avant.table : lu.table };
}

/** `lecture` : pas encore de réponse ; `echec` : lecture manquée, à refaire ; `lue` : table disponible, ou aucun fuseau à lire. */
export type LectureFuseau = "lecture" | "echec" | "lue";
export interface FuseauSolaireLu {
  readonly table: TableFuseauSolaire | null;
  readonly lecture: LectureFuseau;
  /** Une lecture manquée est en train d'être refaite. */
  readonly relecture: boolean;
  readonly reessayer: () => void;
}

/**
 * Le résultat reste attaché au couple zone et année demandé ; un changement d'Emplacement invalide le retour en vol. Une
 * lecture manquée, ou servie par la copie de l'appareil, est refaite au retour du réseau, à chaque ouverture du panneau qui montre l'heure (`ouvert`), et à la demande.
 */
export function useFuseauSolaire(zone: string | null, annee: number, ouvert: boolean): FuseauSolaireLu {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [essai, setEssai] = useState(0);
  const [repondu, setRepondu] = useState(-1);
  useEffect(() => {
    if (!zone) return;
    const abort = new AbortController();
    void lireTable(zone, annee, abort.signal).then((lu) => {
      if (abort.signal.aborted) return;
      setEtat((e) => apresLecture(e, zone, annee, lu));
      setRepondu(essai);
    });
    return () => abort.abort();
  }, [zone, annee, essai]);
  const reessayer = useCallback(() => setEssai((n) => n + 1), []);
  const courant = etat?.zone === zone && etat?.annee === annee ? etat : null;
  const table = courant?.table ?? (zone ? (lues.get(`${zone}:${annee}`) ?? null) : null);
  const manquee = !!courant && !table;
  const aRelire = manquee || !!courant?.copie;
  useEffect(() => {
    if (!aRelire) return;
    window.addEventListener("online", reessayer);
    return () => window.removeEventListener("online", reessayer);
  }, [aRelire, reessayer]);
  // Seule l'ouverture relance : `aRelire` hors des dépendances, sinon chaque échec en appellerait un autre.
  useEffect(() => {
    if (ouvert && aRelire) reessayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert]);
  return { table, lecture: !zone || table ? "lue" : manquee ? "echec" : "lecture", relecture: manquee && repondu !== essai, reessayer };
}
