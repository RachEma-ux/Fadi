/**
 * Client des tables de classification (famille F16, lot 4, point 83 validé le 30.11.2026). Seul appelant de
 * `/sandbox/classifications` : les tables sont des données de la base, cherchées ici et relues avec les règles du modèle
 * de la Planche ; la Planche n'en code aucune.
 */
import { lireClassificationObjet, type ClassificationObjet } from "@parcours/sandbox-planche-model";

export const ADRESSE_CLASSIFICATIONS = "/sandbox/classifications";

export type CodeTrouve = ClassificationObjet & { readonly niveau: number };
export interface RechercheClassification {
  /** Tables rangées en base (0 : aucune table, à importer par la page d'administration). */
  readonly tables: number;
  readonly resultats: readonly CodeTrouve[];
}

/** Cherche un code (début) ou un libellé (contient) ; `null` si la lecture a échoué (compte, réseau, serveur). */
export async function chercherClassification(texte: string): Promise<RechercheClassification | null> {
  try {
    const r = await fetch(`${ADRESSE_CLASSIFICATIONS}?q=${encodeURIComponent(texte.slice(0, 100))}`, { credentials: "include" });
    if (!r.ok) return null;
    const corps = (await r.json()) as { tables?: unknown; resultats?: unknown };
    if (typeof corps.tables !== "number" || !Array.isArray(corps.resultats)) return null;
    const resultats: CodeTrouve[] = [];
    for (const brut of corps.resultats) {
      const c = lireClassificationObjet(brut);
      const niveau = (brut as { niveau?: unknown } | null)?.niveau;
      if (c) resultats.push({ ...c, niveau: typeof niveau === "number" && Number.isInteger(niveau) && niveau >= 1 ? niveau : 1 });
    }
    return { tables: corps.tables, resultats };
  } catch {
    return null;
  }
}
