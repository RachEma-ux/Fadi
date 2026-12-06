import { useEffect, useState } from "react";
import { lireFuseauSolaireServeur } from "../preferences/client";
import type { TableFuseauSolaire } from "./fuseau-solaire-serveur";

type Etat = { zone: string; annee: number; table: TableFuseauSolaire | null };

/** Le résultat reste attaché au couple zone–année capturé ; un changement d'Emplacement invalide le retour en vol. */
export function useFuseauSolaire(zone: string | null, annee: number): TableFuseauSolaire | null {
  const [etat, setEtat] = useState<Etat | null>(null);
  useEffect(() => {
    if (!zone) return;
    const abort = new AbortController();
    void lireFuseauSolaireServeur(zone, annee, abort.signal).then((table) => {
      if (!abort.signal.aborted) setEtat({zone, annee, table});
    });
    return () => abort.abort();
  }, [zone, annee]);
  return etat?.zone === zone && etat.annee === annee ? etat.table : null;
}
