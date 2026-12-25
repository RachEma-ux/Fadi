import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { audit } from "./audit.js";
import { loadProjectAccess, projectAccessRefusal } from "./owned-project.js";
import { lockProject } from "./step-rows.js";
import type { PorteeAssistant, ProjetAssistant, ReglagesAssistant } from "./sandbox-assistant.js";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Execution = Pick<Tx, "execute">;
type Ligne = {
  revision: string; service: string; plafondCentimes: number; devise: string; retentionMinutes: number;
};
export type ConsentementAssistant = {
  compte: string; planche: string; projet: string; identite: string; session: string; engagement: string; expireLe: Date;
};
export interface SituationAssistant {
  readonly reglages: ReglagesAssistant | null;
  readonly projet: ProjetAssistant;
}
export async function lireReglagesAssistant(c: Execution = db, verrou = false): Promise<ReglagesAssistant | null> {
  const r = await c.execute<Ligne>(sql`
    SELECT revision::text, service_id AS service, plafond_centimes AS "plafondCentimes", devise, retention_minutes AS "retentionMinutes"
    FROM sandbox_assistant_reglages WHERE singleton = true ${verrou ? sql`FOR SHARE` : sql``}`);
  return r.rows[0] ?? null;
}
/** Auteur d'un geste tracé au journal d'audit (suivi de #877, P2-1). */
export type AuteurAssistant = { readonly compte: string; readonly ip: string | null };
const sansRevision = (r: ReglagesAssistant | null) => r && { service: r.service, plafondCentimes: r.plafondCentimes, devise: r.devise, retentionMinutes: r.retentionMinutes };

/** Réglages de la plateforme, écrits et tracés (avant, après) dans la même transaction. */
export async function sauverReglagesAssistant(p: Omit<ReglagesAssistant, "revision"> | null, auteur: AuteurAssistant) {
  await db.transaction(async tx => {
    const avant = await lireReglagesAssistant(tx, true);
    if (!p) await tx.execute(sql`DELETE FROM sandbox_assistant_reglages WHERE singleton=true`);
    else await tx.execute(sql`INSERT INTO sandbox_assistant_reglages (singleton,revision,service_id,plafond_centimes,devise,retention_minutes)
     VALUES (true,${randomUUID()}::uuid,${p.service},${p.plafondCentimes},${p.devise},${p.retentionMinutes}) ON CONFLICT (singleton) DO UPDATE SET revision=EXCLUDED.revision,
     service_id=EXCLUDED.service_id,plafond_centimes=EXCLUDED.plafond_centimes,devise=EXCLUDED.devise,retention_minutes=EXCLUDED.retention_minutes`);
    const apres = p && { service: p.service, plafondCentimes: p.plafondCentimes, devise: p.devise, retentionMinutes: p.retentionMinutes };
    await audit(tx, { actorId: auteur.compte, action: "sandbox.assistant.settings_changed", target: { type: "sandbox_assistant_reglages", id: "plateforme" },
      ip: auteur.ip, metadata: { avant: sansRevision(avant), apres } });
  });
}
export async function lirePolitiqueProjetAssistant(projet: string, c: Execution = db) {
  const r = await c.execute<{ interdit: boolean; revision: string }>(sql`SELECT interdit, revision::text FROM sandbox_assistant_projets WHERE projet_id=${projet}`);
  return r.rows[0] ?? { interdit: false, revision: null };
}
export async function fixerPolitiqueProjetAssistant(projet: string, compte: string, interdit: boolean, ip: string | null = null) {
  return db.transaction(async tx => {
    await lockProject(tx, projet);
    const refus = projectAccessRefusal(await loadProjectAccess(projet, compte, tx), compte, "owner");
    if (refus) return refus;
    const avant = (await lirePolitiqueProjetAssistant(projet, tx)).interdit;
    await audit(tx, { actorId: compte, action: "sandbox.assistant.project_policy_changed", target: { type: "project", id: projet },
      ip, metadata: { avant: { interdit: avant }, apres: { interdit } } });
    await tx.execute(sql`INSERT INTO sandbox_assistant_projets (projet_id, revision, interdit) VALUES (${projet}, ${randomUUID()}::uuid, ${interdit})
      ON CONFLICT (projet_id) DO UPDATE SET revision=EXCLUDED.revision,interdit=EXCLUDED.interdit`);
    return null;
  });
}

export interface BancAssistant {
  readonly lire: typeof lireReglagesAssistant;
  readonly sauver: typeof sauverReglagesAssistant;
  readonly preparer: (compte: string, projet: string, portee: PorteeAssistant) => Promise<SituationAssistant | null>;
  readonly inscrire: (v: ConsentementAssistant) => Promise<void>;
  readonly retirer: (identite: string, compte: string, session: string) => Promise<void>;
  /** Uniquement si encore valide. La consommation est validée AVANT toute génération et n'est jamais restaurée. */
  readonly prendre: (identite: string, compte: string, session: string) => Promise<string | null>;
  /**
   * Relire projet, droits, révision et réglages sous verrou et décider. `fn` doit rester bref : aucun appel externe
   * n'est fait dans cette transaction (suivi de #877, P1-1) ; le port est appelé après la validation. `fn` écrit par `tx` :
   * prendre une seconde connexion pendant que celle-ci est tenue viderait le pool sous des demandes simultanées.
   */
  readonly verifier: <T>(compte: string, projet: string, portee: PorteeAssistant, fn: (s: SituationAssistant, tx: Tx) => Promise<T>) => Promise<T | null>;
}

async function situation(c: typeof db | Tx, compte: string, projet: string, p: PorteeAssistant, verrou: boolean): Promise<SituationAssistant | null> {
  const acc = await loadProjectAccess(projet, compte, c);
  // Préparer une génération est réservé à l'équipe qui a déjà le droit d'écrire et d'exporter. Aucun droit de projet
  // ne donne la Planche d'autrui ; la Planche reste indépendante. Joindre uniquement l'identité de version, pas le modèle.
  if (!acc || projectAccessRefusal(acc, compte, "modify") || projectAccessRefusal(acc, compte, "export")) return null;
  const r = await c.execute<{ autorise: number }>(sql`
     SELECT 1 AS autorise FROM sandbox_planches p JOIN users u ON u.id=p.proprietaire_id
     WHERE p.proprietaire_id=${compte} AND p.id=${p.planche} AND p.version=${p.version} AND p.incarnation=${p.incarnation}::uuid
       AND u.status='active'
     ${verrou ? sql`FOR SHARE OF p,u` : sql``}`);
  if (!r.rows.length) return null;
  return { reglages: await lireReglagesAssistant(c, verrou), projet: { id: acc.id, nom: acc.name, exportable: true, ...await lirePolitiqueProjetAssistant(projet, c) } };
}

export const bancAssistant: BancAssistant = {
  lire: lireReglagesAssistant,
  sauver: sauverReglagesAssistant,
  preparer: (compte, projet, p) => situation(db, compte, projet, p, false),
  inscrire: async v => {
    await db.transaction(async tx => {
      await tx.execute(sql`DELETE FROM sandbox_assistant_consentements WHERE expire_le <= now()`);
      await tx.execute(sql`INSERT INTO sandbox_assistant_consentements
        (proprietaire_id,planche_id,projet_id,identite,session_id,engagement,expire_le)
        VALUES (${v.compte},${v.planche},${v.projet},${v.identite},${v.session},${v.engagement},${v.expireLe.toISOString()}::timestamptz)
        ON CONFLICT (proprietaire_id,planche_id) DO UPDATE SET projet_id=EXCLUDED.projet_id,identite=EXCLUDED.identite,
          session_id=EXCLUDED.session_id,engagement=EXCLUDED.engagement,expire_le=EXCLUDED.expire_le`);
    });
  },
  retirer: async (identite, compte, session) => {
    await pool.query("DELETE FROM sandbox_assistant_consentements WHERE identite=$1 AND proprietaire_id=$2 AND session_id=$3", [identite, compte, session]);
  },
  prendre: async (identite, compte, session) => {
    const r = await pool.query<{ engagement: string }>(`
      DELETE FROM sandbox_assistant_consentements
      WHERE identite=$1 AND proprietaire_id=$2 AND session_id=$3 AND expire_le>now()
      RETURNING engagement`, [identite, compte, session]);
    return r.rows[0]?.engagement ?? null;
  },
  verifier: (compte, projet, p, fn) => db.transaction(async tx => {
    await lockProject(tx, projet);
    const s = await situation(tx, compte, projet, p, true);
    return s ? fn(s, tx) : null;
  }),
};
