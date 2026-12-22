import { accord } from "@parcours/core-geometry/accord";
import "dotenv/config";
import { copieSansPosition, MAILLES_MIN, reliefsPossibles } from "@parcours/sandbox-planche-model";
import { Pool } from "pg";

/**
 * Contrôle des Planches déjà montrées aux membres d'un projet, à lancer avant de rouvrir les invitations : combien ont une
 * forme de relief dans la copie que ces membres liraient. Un compte, sans rien modifier : la connexion est en lecture
 * seule, chaque Planche est lue une à une, et ni nom ni contenu n'est écrit.
 *
 *   npm run contenus:controle -w apps/api        (serveur : node apps/api/dist/contenus-montres-controle.js)
 *
 * Code de sortie : 0 si aucune Planche n'est à relire, 1 si une l'est, 2 si une n'a pas pu être lue.
 */
export type Constat = "sans-relief" | "a-relire" | "deja-refusee" | "illisible";

/** `modele` : texte JSON tel que rangé. */
export function constater(modele: string, nom: string): Constat {
  try {
    const copie = copieSansPosition(JSON.parse(modele), nom);
    if (!copie.ok) return copie.motif === "illisible" ? "illisible" : "deja-refusee";
    return reliefsPossibles(copie.modele) ? "a-relire" : "sans-relief";
  } catch {
    return "illisible";
  }
}

const MONTREES = `SELECT DISTINCT c.auteur_id AS auteur, c.cible, count(*) OVER (PARTITION BY c.auteur_id, c.cible)::int AS projets
  FROM projets_contenus c JOIN project_effective_access a ON a.project_id = c.projet_id AND a.user_id = c.auteur_id
 WHERE c.genre = 'planche' AND c.montre_le IS NOT NULL AND c.detache_le IS NULL ORDER BY 1, 2`;

async function main(): Promise<void> {
  const connectionString = process.env["DATABASE_MIGRATION_URL"] || process.env["DATABASE_URL"];
  if (!connectionString) throw new Error("DATABASE_MIGRATION_URL (ou DATABASE_URL) is not set.");
  const pool = new Pool({ connectionString, max: 1, application_name: "fadi-contenus-montres", options: "-c default_transaction_read_only=on" });
  try {
    const n: Record<Constat, number> = { "sans-relief": 0, "a-relire": 0, "deja-refusee": 0, illisible: 0 };
    const { rows } = await pool.query<{ auteur: string; cible: string; projets: number }>(MONTREES);
    for (const { auteur, cible, projets } of rows) {
      const { rows: [p] } = await pool.query<{ nom: string; modele: string }>("SELECT nom, modele::text AS modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [auteur, cible]);
      if (!p) continue;
      const constat = constater(p.modele, p.nom);
      n[constat] += 1;
      // eslint-disable-next-line no-console
      if (constat === "a-relire" || constat === "illisible") console.log(`${constat === "a-relire" ? "À RELIRE" : "ILLISIBLE"} Planche ${cible}, montrée dans ${accord(projets, "projet")}`);
    }
    const lues = n["sans-relief"] + n["a-relire"] + n["deja-refusee"] + n.illisible;
    // eslint-disable-next-line no-console
    console.log(`Planches montrées : ${lues}, dont ${n["a-relire"]} à relire, ${n["deja-refusee"]} déjà refusées aux membres, ${n.illisible} illisibles. Rien n'a été modifié.`);
    if (rows.length > lues) console.log(`${accord(rows.length - lues, "autre Planche rattachée n'existe", "autres Planches rattachées n'existent")} plus.`); // eslint-disable-line no-console
    // eslint-disable-next-line no-console
    console.log(`Ce compte signale des formes, il ne prouve rien : un terrain plat ou de moins de ${MAILLES_MIN} mailles inclinées lui échappe.`);
    process.exitCode = n.illisible ? 2 : n["a-relire"] ? 1 : 0;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error((err as Error).message);
    process.exit(2);
  });
}
