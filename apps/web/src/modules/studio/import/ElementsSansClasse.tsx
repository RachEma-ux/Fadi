/** Case « Copier aussi N éléments sans classe » : leur nombre, leur origine possible et leurs noms (import et reprise d'un import). */
import { NOMBRES } from "../../../lib/i18n";
import { libelleCopierAussi, libelleOrigine, nomsAVerifier, type ElementsAVerifier } from "./planche-client";

export function ElementsSansClasse({ v }: { v: Pick<ElementsAVerifier, "nombre" | "volumes" | "noms"> }) {
  const { noms, autres } = nomsAVerifier(v);
  return <span><b>{libelleCopierAussi(v)}</b><small>{libelleOrigine(v.nombre)}</small>
    {noms && <small className="studio-import-verifier-noms"><span translate="no">{noms}</span>{autres > 0 && <> <span>{autres > 1 ? `et ${autres.toLocaleString(NOMBRES)} autres` : "et 1 autre"}</span></>}</small>}</span>;
}
