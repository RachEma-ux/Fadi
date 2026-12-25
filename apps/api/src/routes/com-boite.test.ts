/**
 * Boîte personnelle et accès groupés (BD-4.4b, CPT-266, CPT-274, CPT-438) — suite DB-3. Le nombre de requêtes de la boîte ne
 * dépend ni du nombre de projets ni du nombre de conversations, et la lecture groupée des accès n'ouvre rien de plus.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../db/client.js";
import { loadProjectAccess, loadProjectAccessMany } from "../lib/owned-project.js";
import { requeteDeProjet } from "../lib/requete-projet.js";
import { countTestOperations, resetTestDatabase } from "../testing/guarded-test-pool.js";
import { boiteDe } from "./com.js";

beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const compte = (id: string) => pool.query("INSERT INTO users (id, email, password_hash) VALUES ($1, $1 || '@example.com', 'x')", [id]);
const projet = (id: string, proprietaire: string) => pool.query("INSERT INTO projects (id, owner_id, code, name) VALUES ($1, $2, 'C-' || $1, 'Projet ' || $1)", [id, proprietaire]);
/** Participation de `moi` : rôle de portée projet ou étroite, statut, début et export. */
async function participation(id: string, projectId: string, role: string, plus: { statut?: string; debut?: string; echue?: boolean; exporte?: boolean; etude?: string } = {}) {
  await pool.query("INSERT INTO people (id, user_id) VALUES ('p-moi', 'moi') ON CONFLICT DO NOTHING");
  await pool.query("INSERT INTO project_participations (id, project_id, person_id, status, starts_on, can_export, access_expires_at) VALUES ($1, $2, 'p-moi', $3, $4, $5, $6)",
    [id, projectId, plus.statut ?? "active", plus.debut ?? null, plus.exporte ?? false, plus.echue ? "2020-01-01" : null]);
  await pool.query("INSERT INTO project_role_assignments (id, participation_id, role, scope_type, scope_id) VALUES ($1, $1, $2, $3, $4)", [id, role, plus.etude ? "etude" : "projet", plus.etude ?? null]);
}
async function conversation(id: string, projectId: string, audience: string, auteur: string) {
  await pool.query("INSERT INTO com_conversations (id, project_id, mode, title, audience, steward_id, created_by) VALUES ($1, $2, $3, 'Fil ' || $1, $4, $5, $5)", [id, projectId, audience === "participants" ? "direct" : "contexte", audience, auteur]);
}
const message = (id: string, conv: string, auteur: string, le: string, plus: { accuse?: boolean; mention?: boolean; retire?: boolean } = {}) =>
  pool.query("INSERT INTO com_messages (id, conversation_id, author_id, body, mentions, ack_required, withdrawn_at, created_at) VALUES ($1, $2, $3, 'texte ' || $1, $4, $5, $6, $7)", [id, conv, auteur, plus.mention ? ["moi"] : [], plus.accuse ?? false, plus.retire ? le : null, le]);
const participant = (conv: string, user: string, plus: { depuis?: string; retire?: string } = {}) =>
  pool.query("INSERT INTO com_participants (conversation_id, user_id, added_by, history_from, removed_at) VALUES ($1, $2, $2, $3, $4)", [conv, user, plus.depuis ?? null, plus.retire ?? null]);
const demande = (id: string, projectId: string, de: string, a: string, statut: string, audience = "projet") =>
  pool.query("INSERT INTO collab_demandes (id, project_id, question, requester_id, responder_id, statut, audience) VALUES ($1, $2, 'question ' || $1, $3, $4, $5, $6)", [id, projectId, de, a, statut, audience]);

/** Un projet partagé avec `moi`, deux conversations lisibles, une demande à répondre. */
async function projetActif(n: number) {
  const id = `a${n}`;
  await projet(id, "alice");
  await participation(`pp-${id}`, id, n % 2 ? "concepteur" : "lecteur");
  await conversation(`${id}-d`, id, "participants", "alice");
  await participant(`${id}-d`, "moi");
  await conversation(`${id}-p`, id, "projet", "alice");
  await message(`${id}-m1`, `${id}-d`, "alice", "2026-01-02T10:00:00Z");
  await message(`${id}-m2`, `${id}-p`, "alice", "2026-01-02T11:00:00Z", { mention: true });
  await demande(`${id}-q`, id, "alice", "moi", "ouverte");
}

describe("boîte du compte", () => {
  it("garde le même nombre de requêtes pour 2 et pour 14 projets", async () => {
    await compte("alice"); await compte("moi");
    const mesurer = async () => {
      const avant = countTestOperations(pool), boite = await boiteDe("moi");
      return { requetes: countTestOperations(pool) - avant, elements: boite.length };
    };
    for (let n = 0; n < 2; n++) await projetActif(n);
    const petite = await mesurer();
    for (let n = 2; n < 14; n++) await projetActif(n);
    const grande = await mesurer();
    expect(petite.elements).toBe(6);
    expect(grande.elements).toBe(42);
    expect(grande.requetes).toBe(petite.requetes);
    expect(petite.requetes).toBeLessThan(12);
  });

  it("ne montre que ce que le rôle, l'audience et l'historique laissent lire", async () => {
    await compte("alice"); await compte("moi");
    await projet("lu", "alice"); await participation("pp-lu", "lu", "lecteur");
    await projet("ferme", "alice"); await participation("pp-ferme", "ferme", "concepteur", { statut: "suspendue" });
    for (const p of ["lu", "ferme"]) {
      await conversation(`${p}-projet`, p, "projet", "alice"); await message(`${p}-vu`, `${p}-projet`, "alice", "2026-01-05T10:00:00Z", { mention: true });
      await conversation(`${p}-equipe`, p, "equipe", "alice"); await message(`${p}-equipe-m`, `${p}-equipe`, "alice", "2026-01-05T10:00:00Z", { mention: true });
      await demande(`${p}-q`, p, "alice", "moi", "ouverte"); await demande(`${p}-qe`, p, "alice", "moi", "ouverte", "equipe"); await demande(`${p}-r`, p, "moi", "alice", "repondue");
    }
    await message("retire", "lu-projet", "alice", "2026-01-05T12:00:00Z", { mention: true, retire: true });
    await message("accuse", "lu-projet", "alice", "2026-01-05T09:00:00Z", { accuse: true });
    await message("accuse-rendu", "lu-projet", "alice", "2026-01-05T09:00:00Z", { accuse: true });
    await pool.query("INSERT INTO com_receipts (message_id, user_id, acknowledged_at) VALUES ('accuse-rendu', 'moi', now())");
    await conversation("direct", "lu", "participants", "alice"); await participant("direct", "moi", { depuis: "2026-01-03T00:00:00Z" });
    await message("ancien", "direct", "alice", "2026-01-02T10:00:00Z", { accuse: true }); await message("recent", "direct", "alice", "2026-01-04T10:00:00Z");
    await conversation("quitte", "lu", "participants", "alice"); await participant("quitte", "moi", { retire: "2026-01-03T00:00:00Z" });
    await message("apres-depart", "quitte", "alice", "2026-01-04T10:00:00Z");
    expect((await boiteDe("moi")).map((e) => e.id).sort()).toEqual(["accuse:accuse", "demande:lu-q", "mention:lu-vu", "message:direct", "repondue:lu-r"]);
  });
});

describe("accès de plusieurs projets en une lecture", () => {
  it("rend pour chaque projet le verdict de la lecture un par un", async () => {
    await compte("alice"); await compte("moi");
    await projet("a-moi", "moi");
    const cas: [string, string, Parameters<typeof participation>[3]][] = [
      ["editeur", "concepteur", {}], ["lecteur", "lecteur", {}], ["lecteur-export", "lecteur", { exporte: true }], ["approbateur", "approbateur", {}], ["diffuseur", "diffuseur", {}],
      ["suspendu", "concepteur", { statut: "suspendue" }], ["futur", "concepteur", { debut: "2999-01-01" }], ["echu", "concepteur", { echue: true }], ["etude-seule", "concepteur", { etude: "e1" }],
    ];
    for (const [id, role, plus] of cas) { await projet(id, "alice"); await participation(`pp-${id}`, id, role, plus); }
    await projet("etranger", "alice"); await projet("support", "alice"); await projet("support-echu", "alice");
    await pool.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = 'moi'");
    await pool.query("INSERT INTO project_support_grants (id, project_id, admin_id, granted_by, purpose, granted_at, expires_at) VALUES ('g1', 'support', 'moi', 'alice', 'essai', now(), now() + interval '1 hour'), ('g2', 'support-echu', 'moi', 'alice', 'essai', now() - interval '2 hours', now() - interval '1 hour')");
    const ids = ["etranger", "support", "a-moi", ...cas.map(([id]) => id), "support-echu", "absent"];
    const droits = (a: { role: string; canExport: boolean; canApprove: boolean; canPublish: boolean }) => [a.role, a.canExport, a.canApprove, a.canPublish];
    const attendu = {
      support: ["support", false, false, false], "a-moi": ["proprietaire", true, true, true], editeur: ["editeur", true, false, false], lecteur: ["lecteur", false, false, false],
      "lecteur-export": ["lecteur", true, false, false], approbateur: ["lecteur", false, true, false], diffuseur: ["lecteur", false, false, true],
    };
    const avant = countTestOperations(pool), lus = await loadProjectAccessMany(ids, "moi");
    expect(countTestOperations(pool) - avant).toBe(2);
    expect(Object.fromEntries([...lus].map(([id, a]) => [id, droits(a)]))).toEqual(attendu);
    expect([...lus.keys()]).toEqual(Object.keys(attendu));
    for (const id of ids) expect(await loadProjectAccess(id, "moi")).toEqual(lus.get(id) ?? null);
    // Depuis la requête d'un projet, le contenu d'un autre demande toujours l'export ; son existence, non.
    const depuis = (usage: "contenu" | "existence") => requeteDeProjet.run({ projet: "lecteur", compte: "moi" }, async () => [...(await loadProjectAccessMany(ids, "moi", undefined, usage)).keys()]);
    expect(await depuis("contenu")).toEqual(["a-moi", "editeur", "lecteur", "lecteur-export"]);
    expect(await depuis("existence")).toEqual(Object.keys(attendu));
  });
});
