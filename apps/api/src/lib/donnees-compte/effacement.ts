/**
 * Effacement du travail d'un compte supprimé, et relevé en nombres de ce qui reste des comptes fermés.
 *
 * `effacerCompte` s'exécute dans la transaction qui ferme le compte, après la fermeture, ou à la date promise si un
 * administrateur l'a fermé plus tôt : les gardes de la base (migration
 * 0134) n'admettent ces suppressions que pour un compte fermé dont l'effacement a été annoncé. Une erreur ou une coupure
 * annule tout, fermeture comprise ; la tâche horaire reprend le compte entier au passage suivant.
 * Les fichiers d'export terrain n'ont plus de ligne : le nettoyage du volume (`reconcilierExports`) les retire.
 */
import { db } from "../../db/client.js";
import type { Tx } from "../admin-eligibility.js";
import { executeurDeTransaction } from "../executeur-transaction.js";
import { conditionEffacement, EFFACEMENT_COMPTE, ORDRE_EFFACEMENT, type ThemeEfface, type ThemeGarde } from "./effacement-registre.js";

/** Nom d'une Planche vidée, gardée seulement parce qu'une feuille émise à une organisation la cite. */
export const PLANCHE_EFFACEE = "Planche effacée";

export async function effacerCompte(tx: Pick<Tx, "execute">, compte: string): Promise<number> {
  const ex = executeurDeTransaction(tx);
  let lignes = 0;
  // Un import privé peut compter des millions d'objets : au-delà du délai ordinaire, le compte échouerait à chaque passage.
  await ex.query("SET LOCAL statement_timeout = '30min'");
  // Tables et conditions viennent du registre, écrit dans le code ; le compte est un paramètre lié.
  for (const table of ORDRE_EFFACEMENT) {
    const r = await ex.query(`DELETE FROM ${table} t WHERE ${conditionEffacement(table, "t", "$1")}`, [compte]);
    lignes += r.rowCount ?? 0;
  }
  await ex.query("UPDATE sandbox_planches SET nom = $2, modele = '{}', operations = '[]', taille = 0 WHERE proprietaire_id = $1", [compte, PLANCHE_EFFACEE]);
  await ex.query("UPDATE geodata_espaces SET nom = NULL WHERE proprietaire_id = $1 AND type = 'personnel'", [compte]);
  // Fait une fois : les gardes de la base se referment sur ce compte.
  await ex.query("UPDATE users SET effacement_fait_le = now() WHERE id = $1", [compte]);
  return lignes;
}

export interface ReleveComptesFermes {
  readonly comptesFermes: number;
  readonly suppressionsEnAttente: number;
  /** Comptes déjà fermés dont le travail sera effacé à la date promise à la personne. */
  readonly effacementsProgrammes: number;
  readonly aEffacer: Readonly<Record<ThemeEfface, number>>;
  readonly garde: Readonly<Record<ThemeGarde, number>>;
  /** Tables qui n'ont pas pu être lues (délai, droit) : leurs lignes ne sont comptées nulle part. */
  readonly tablesNonLues: number;
  readonly releveLe: string;
}

/** Au-delà, les tables restantes sont dites « non lues » : l'écran n'attend pas une base trop chargée. */
const DELAI_RELEVE_MS = 60_000;

/** Des nombres seulement, en lecture seule : ni identifiant, ni adresse, ni nom, ni contenu. */
export async function releverComptesFermes(): Promise<ReleveComptesFermes> {
  const fin = Date.now() + DELAI_RELEVE_MS;
  return db.transaction(async (tx) => {
    const ex = executeurDeTransaction(tx);
    await ex.query("SET LOCAL statement_timeout = '10s'");
    const { rows: [comptes] } = await ex.query<{ fermes: number; attente: number; programmes: number }>(
      "SELECT count(*) FILTER (WHERE status = 'closed')::int AS fermes, count(*) FILTER (WHERE status <> 'closed' AND deletion_requested_at IS NOT NULL)::int AS attente, count(*) FILTER (WHERE status = 'closed' AND effacement_fait_le IS NULL AND effacement_annonce_le >= deletion_requested_at)::int AS programmes FROM users");
    const aEffacer: Record<ThemeEfface, number> = { planches: 0, sites: 0, geodata: 0, etudes: 0, liens: 0, preferences: 0 };
    const garde: Record<ThemeGarde, number> = { etudes: 0, contributions: 0, journaux: 0 };
    let tablesNonLues = 0;
    for (const [table, s] of Object.entries(EFFACEMENT_COMPTE)) {
      const effacee = conditionEffacement(table, "t", "c.id");
      const colonnes = "garde" in s ? s.garde?.colonnes : undefined;
      if (!effacee && !colonnes) continue;
      if (Date.now() > fin) { tablesNonLues++; continue; }
      try {
        // Un point de reprise par table : une table illisible n'emporte pas le relevé.
        await tx.transaction(async (point) => {
          const lecture = executeurDeTransaction(point);
          const n = async (condition: string): Promise<number> => {
            const r = await lecture.query(`SELECT count(*)::float8 AS n FROM ${table} t WHERE EXISTS (SELECT 1 FROM users c WHERE c.status = 'closed' AND ${condition})`);
            return (r.rows[0] as { n: number }).n;
          };
          const a = effacee ? await n(effacee) : 0;
          const g = colonnes ? await n(`c.id IN (${colonnes.map((k) => `t.${k}`).join(", ")})${effacee ? ` AND NOT (${effacee})` : ""}`) : 0;
          if (effacee) aEffacer[themeEfface(table)] += a;
          if ("garde" in s && s.garde) garde[s.garde.theme] += g;
        });
      } catch {
        tablesNonLues++;
      }
    }
    return { comptesFermes: comptes!.fermes, suppressionsEnAttente: comptes!.attente, effacementsProgrammes: comptes!.programmes, aEffacer, garde, tablesNonLues, releveLe: new Date().toISOString() };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

/** Thème d'une table effacée : le sien, ou celui de la table qui l'emporte. */
function themeEfface(table: string): ThemeEfface {
  const s = EFFACEMENT_COMPTE[table]!;
  if (s.sort === "efface") return s.theme;
  if (s.sort === "avec") return themeEfface(s.parent);
  throw new Error(`table sans thème : ${table}`);
}
