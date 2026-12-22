import { useEffect, useState } from "react";
import { lireFuseauSolaireServeur } from "../preferences/client";
import { instantsSolairesCivils, motifHeureCivile, type TableFuseauSolaire } from "./fuseau-solaire-serveur";

type Etat = { zone: string; annee: number; table: TableFuseauSolaire | null };
/** Tables déjà lues, gardées le temps de la page ; un échec n'est jamais gardé. */
const lues = new Map<string, TableFuseauSolaire>();
const TABLES_MAX = 24;

async function lireTable(zone: string, annee: number, signal?: AbortSignal): Promise<TableFuseauSolaire | null> {
  const cle = `${zone}:${annee}`;
  const connue = lues.get(cle);
  if (connue) return connue;
  const table = await lireFuseauSolaireServeur(zone, annee, signal);
  if (table) {
    if (lues.size >= TABLES_MAX) lues.delete(lues.keys().next().value!);
    lues.set(cle, table);
  }
  return table;
}

/** Décalage (minutes) d'une heure légale d'après le serveur, ou le motif : table absente, heure sautée, heure répétée. */
export async function decalageServeur(zone: string, annee: number, mois: number, jour: number, heure: number): Promise<number | "non-evalue" | "sautee" | "repetee"> {
  const table = await lireTable(zone, annee);
  const instants = table && instantsSolairesCivils(table, annee, mois, jour, heure);
  return instants ? (motifHeureCivile(instants) ?? instants[0]!.minutes) : "non-evalue";
}

/** Le résultat reste attaché au couple zone et année demandé ; un changement d'Emplacement invalide le retour en vol. */
export function useFuseauSolaire(zone: string | null, annee: number): TableFuseauSolaire | null {
  const [etat, setEtat] = useState<Etat | null>(null);
  useEffect(() => {
    if (!zone) return;
    const abort = new AbortController();
    void lireTable(zone, annee, abort.signal).then((table) => {
      if (!abort.signal.aborted) setEtat({ zone, annee, table });
    });
    return () => abort.abort();
  }, [zone, annee]);
  return etat?.zone === zone && etat.annee === annee ? etat.table : zone ? (lues.get(`${zone}:${annee}`) ?? null) : null;
}
