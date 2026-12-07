import { espacePersonnel, requete, type Executeur } from "./acces.js";

interface SelectionStockee {
  readonly revision: number;
  readonly selection: readonly unknown[];
}

/** Lecture sans création de ligne. La première écriture explicite part de la révision 0. */
export async function lireRetenuesSource(utilisateurId: string, ex?: Executeur): Promise<SelectionStockee> {
  const espace = await espacePersonnel(utilisateurId, ex);
  const [selection] = await requete<SelectionStockee>(
    "SELECT revision, selection FROM geodata_source_retenues WHERE espace_id = $1",
    [espace.id],
    ex,
  );
  return selection ?? { revision: 0, selection: [] };
}

/** Écrit les références validées par le service Source. `null` signifie qu'une autre écriture a avancé la révision. */
export async function ecrireRetenuesSource(
  utilisateurId: string,
  revisionAttendue: number,
  selection: readonly unknown[],
  ex?: Executeur,
): Promise<SelectionStockee | null> {
  const espace = await espacePersonnel(utilisateurId, ex);
  const valeur = JSON.stringify(selection);
  const [ecrite] = revisionAttendue === 0
    ? await requete<SelectionStockee>(
      `INSERT INTO geodata_source_retenues (espace_id, selection) VALUES ($1, $2)
       ON CONFLICT (espace_id) DO NOTHING RETURNING revision, selection`,
      [espace.id, valeur],
      ex,
    )
    : await requete<SelectionStockee>(
      `UPDATE geodata_source_retenues SET selection = $3, revision = revision + 1, modifie_le = now()
       WHERE espace_id = $1 AND revision = $2 RETURNING revision, selection`,
      [espace.id, revisionAttendue, valeur],
      ex,
    );
  return ecrite ?? null;
}
