/**
 * Suppression d'un compte — intégration contre PostgreSQL : le travail du compte est effacé dans la transaction qui le
 * ferme ; ce qui appartient au projet d'une autre personne reste, sans nom ; un compte dont la suppression a été programmée
 * sans l'annonce, ou déjà fermé, garde le traitement précédent ; une coupure n'efface rien et la reprise efface tout.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { anonymiseAccount } from "../lib/account-jobs.js";
import { PLANCHE_EFFACEE, releverComptesFermes } from "../lib/donnees-compte/effacement.js";
import { EFFACEMENT_COMPTE } from "../lib/donnees-compte/effacement-registre.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users", "sandbox_emissions", "sandbox_textures"]); });
afterAll(async () => { await pool.end(); });

const MOT = "correct-horse-battery";
const POLYGONE = { type: "Polygon", coordinates: [[[-7.61, 33.5], [-7.6, 33.5], [-7.6, 33.51], [-7.61, 33.5]]] };
const GEOM = `ST_SetSRID(ST_GeomFromGeoJSON('${JSON.stringify(POLYGONE)}'), 4326)`;
const h = (c: string) => c.repeat(64);

async function compte(nom: string) {
  const client = request.agent(app);
  const email = `${nom}-${randomUUID()}@example.com`;
  const r = await inscrire(client, email, MOT);
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string, email };
}
type Compte = Awaited<ReturnType<typeof compte>>;
const projet = async (c: Compte, code: string, nom: string) => {
  const r = await c.client.post("/projects").send({ code, name: nom });
  expect(r.status).toBe(201);
  return r.body.id as string;
};
const un = async (sql: string, valeurs: unknown[] = []) => (await pool.query(sql, valeurs)).rows[0];

/** Étude enregistrée avec une source, rattachée ou non, publiée ou non : version et source entrent dans la même instruction. */
async function etude05(c: Compte, version: string, marque: string, dans: string | null, publiee: boolean): Promise<string> {
  const { id } = await un("INSERT INTO studio05_etudes (utilisateur_id, revision, creation_id, projet_id) VALUES ($1, 1, gen_random_uuid(), $2) RETURNING id", [c.id, dans]);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources) VALUES ($1, 1, gen_random_uuid(), $2, 1)",
      [id, JSON.stringify({ cadre: { nom: marque }, references: [{ id: version, empreinte: h("a") }] })]);
    await client.query("INSERT INTO studio05_etudes_sources (etude_id, revision, position, version_id, empreinte) VALUES ($1, 1, 1, $2, $3)", [id, version, h("a")]);
    await client.query("COMMIT");
  } finally { client.release(); }
  if (publiee) {
    await pool.query("INSERT INTO studio05_publications (etude_id, revision, projet_id, requete_id, empreinte, rapport) VALUES ($1::bigint, 1, $2::text, gen_random_uuid(), $3, jsonb_build_object('format', 'studio05.rapport-site/1', 'etude', $1::text, 'etudeRevision', '1', 'projet', $2::text, 'nom', $4::text, 'statuts', jsonb_build_object('examen', 'non-examine', 'diffusion', 'non-diffuse')))", [id, dans, h("b"), marque]);
    await pool.query("INSERT INTO studio05_decisions_k5 (publication_id, projet_id, requete_id, demandeur_id, etudes, conclusions) SELECT id, projet_id, gen_random_uuid(), $2, '[{}]', '[]' FROM studio05_publications WHERE etude_id = $1", [id, c.id]);
  }
  return String(id);
}

/** Source privée et sa version, avec une couche et un objet. */
async function versionPrivee(c: Compte, espace: string, marque: string): Promise<string> {
  const [source, version, couche] = [randomUUID(), randomUUID(), randomUUID()];
  await pool.query("INSERT INTO geodata_sources (id, cle, espace_id, titre, producteur, theme, couverture) VALUES ($1, $1, $2, $3, 'x', 'x', 'x')", [source, espace, marque]);
  await pool.query("INSERT INTO geodata_versions (id, source_id, espace_id, libelle, empreinte, licence, attribution, droits, crs_source, preparee_par, etat) VALUES ($1, $2, $3, $4, $5, 'x', 'x', '{}', 'EPSG:4326', $6, 'preparation')", [version, source, espace, marque, h("a"), c.id]);
  await pool.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie) VALUES ($1, $2, $3, 'polygone')", [couche, version, marque]);
  await pool.query(`INSERT INTO geodata_objets (couche_id, code, nom, geom) VALUES ($1, 'o', $2, ${GEOM})`, [couche, marque]);
  return version;
}

/** Une ligne au moins dans chaque module. `EFFACE` marque ce qui doit partir, `RESTE` ce qui appartient au projet d'une autre personne. */
async function semer(a: Compte, b: Compte) {
  const solo = await projet(a, "SOLO", "EFFACE projet");
  const autrui = await projet(b, "AUTRUI", "Projet de B");
  const zone = await a.client.post("/geodata/api/zones").send({ nature: "zone", nom: "EFFACE zone", geometrie: POLYGONE });
  expect(zone.status).toBe(201);
  const espace = (await un("SELECT id FROM geodata_espaces WHERE proprietaire_id = $1", [a.id])).id as string;
  const version = await versionPrivee(a, espace, "EFFACE version");
  const citee = await versionPrivee(a, espace, "RESTE version");
  const [couche] = (await pool.query("SELECT id FROM geodata_couches WHERE version_id = $1", [version])).rows;
  await pool.query(`INSERT INTO geodata_analyses (id, espace_id, auteur_id, zone_id, zone_revision, geom_entree, couche_id, version_id, methode, version_methode, parametres, resultat) VALUES ($1, $2, $3, $4, 1, ${GEOM}, $5, $6, 'x', '1', '{}', '{"m":"EFFACE"}')`, [randomUUID(), espace, a.id, zone.body.id, couche.id, version]);
  await pool.query(`INSERT INTO geodata_sites (espace_id, auteur_id, nom, origine, geom, perimetres) VALUES ($1, $2, 'EFFACE site', 'kml', ${GEOM}, '[]')`, [espace, a.id]);
  await pool.query("INSERT INTO geodata_emplacements (id, espace_id, auteur_id, lieu, latitude, longitude) VALUES ($1, $2, $3, 'EFFACE lieu', 33.5, -7.6)", [randomUUID(), espace, a.id]);
  const [collection, carte] = [randomUUID(), randomUUID()];
  await pool.query("INSERT INTO geodata_collections (id, espace_id, nom, proprietaire_id) VALUES ($1, $2, 'EFFACE collection', $3)", [collection, espace, a.id]);
  await pool.query("INSERT INTO geodata_cartes (id, espace_id, proprietaire_id, nom, composition, collection_id) VALUES ($1, $2, $3, 'EFFACE carte', '{}', $4)", [carte, espace, a.id, collection]);
  await pool.query("INSERT INTO geodata_decoupages (espace_id, auteur_id, id, revision, reference, resultat) VALUES ($1, $2, $3, 1, jsonb_build_object('id', $3::text, 'version', '1'), '{\"m\":\"EFFACE\"}')", [espace, a.id, h("d")]);
  await pool.query("INSERT INTO geodata_diagrammes (espace_id, auteur_id, id, revision, zone_id, nom, etat, definition, traces) VALUES ($1, $2, $3::text, 1, $4::text, 'EFFACE diagramme', 'brouillon', jsonb_build_object('id', $3::text, 'revision', '1', 'format', 'geospatial-diagram/1', 'demande', jsonb_build_object('zone', jsonb_build_object('zoneId', $4::text))), '[{},{}]')", [espace, a.id, `diag-${randomUUID()}`, zone.body.id]);

  // Études : seule, rattachée sans publication, publiée dans le projet de B.
  await etude05(a, version, "EFFACE étude", null, false);
  await etude05(a, citee, "EFFACE étude rattachée", autrui, false);
  const gardee = await etude05(a, citee, "RESTE étude", autrui, true);
  await pool.query("INSERT INTO studio06_etudes (utilisateur_id, revision, creation_id) VALUES ($1, 1, gen_random_uuid())", [a.id]);

  const site = `site${randomUUID()}`;
  await pool.query(`INSERT INTO sites_projet (id, proprietaire_id, nom, lieu, zone, zone_provenance) VALUES ($1, $2, 'EFFACE site', 'EFFACE', ${GEOM}, 'dessin')`, [site, a.id]);
  await pool.query("INSERT INTO sites_fichiers (id, site_id, nom, type, taille, contenu) VALUES ($1, $2, 'EFFACE.pdf', 'x', 3, 'abc')", [randomUUID(), site]);

  // Deux Planches : l'une émise à une organisation, l'autre non.
  const incarnations: Record<string, string> = {};
  for (const p of ["seule", "emise"]) {
    incarnations[p] = (await un("INSERT INTO sandbox_planches (proprietaire_id, id, nom, modele, version, taille, incarnation) VALUES ($1, $2, 'EFFACE Planche', '{\"m\":\"EFFACE\"}', 1, 10, gen_random_uuid()) RETURNING incarnation", [a.id, p])).incarnation;
    await pool.query("INSERT INTO sandbox_planches_jalons (proprietaire_id, planche_id, jalon_id, empreinte, contenu, taille) VALUES ($1, $2, 'j', $3, 'EFFACE', 5)", [a.id, p, h("a")]);
  }
  const organisation = (await un("INSERT INTO organizations (id, name, created_by) VALUES ($1, 'Bureau de B', $2) RETURNING id", [`org${randomUUID()}`, b.id])).id as string;
  const feuille = (planche: string, id: string, organisationId: string | null, nom: string) => pool.query(
    "INSERT INTO sandbox_feuille_editions (proprietaire_id, planche_id, feuille_id, indice, tentative, version_planche, organisation_id, jeton, jeton_courant, nom, sha256, pdf, instantane) VALUES ($1, $2, $3, 'A', 't', 1, $4, $5, $6, $7, $8, 'abc', '{}')",
    [a.id, planche, id, organisationId, randomBytes(24).toString("base64url"), randomBytes(24).toString("base64url"), nom, h("a")]);
  await feuille("emise", "f1", organisation, "RESTE feuille");
  await feuille("emise", "f2", null, "EFFACE feuille");
  await feuille("seule", "f1", null, "EFFACE feuille");
  for (const [p, nom] of [[autrui, "RESTE émission"], [solo, "EFFACE émission"]] as const) {
    const emission = randomUUID();
    await pool.query("INSERT INTO sandbox_emissions (id, projet_id, proprietaire_id, planche_id, incarnation, jalon_id, nom, indice, contenu_sha, manifeste_sha, archive_sha, archive, partage_le) VALUES ($1, $2, $3, 'seule', $4, 'j', $5, 'A', $6, $6, $6, 'abc', now())", [emission, p, a.id, incarnations["seule"], nom, h("a")]);
    await pool.query("INSERT INTO sandbox_emissions_decisions (emission, etape, accord, auteur, decide_le) VALUES ($1, $2, true, $3, now())", [emission, (await un("SELECT coalesce((regexp_match(pg_get_constraintdef(oid), '''([^'']+)'''))[1], 'x') AS e FROM pg_constraint WHERE conrelid = 'sandbox_emissions_decisions'::regclass AND contype = 'c' LIMIT 1"))?.e ?? "x", a.id]);
  }
  await pool.query("INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure) VALUES ($1, $2, 'EFFACE lien', '{}', false)", [randomBytes(24).toString("base64url"), a.id]);
  await pool.query("INSERT INTO sandbox_presentations (jeton, proprietaire_id, nom, scene_complete, scene_allegee, reglages, taille) VALUES ($1, $2, 'EFFACE présentation', 'a', 'a', '{}', 2)", [randomBytes(24).toString("base64url"), a.id]);
  await pool.query("INSERT INTO sandbox_references_fichiers (id, proprietaire_id, nom, format, taille, empreinte, contenu) VALUES ($1, $2, 'EFFACE.kml', 'kml', 3, $3, 'abc')", [randomUUID(), a.id, h("a")]);
  await pool.query("INSERT INTO sandbox_fonds_originaux (id, proprietaire_id, nom, type, taille, empreinte, contenu) VALUES ($1, $2, 'EFFACE.png', 'image/png', 3, $3, 'abc')", [randomUUID(), a.id, h("b")]);
  await pool.query("INSERT INTO sandbox_textures (id, nom, mime, size, largeur_px, hauteur_px, content, depose_par) VALUES ($1, 'RESTE texture', 'image/png', 3, 1, 1, 'abc', $2)", [randomBytes(32).toString("hex"), a.id]);
  await pool.query("INSERT INTO sandbox_agents_jetons (id, proprietaire_id, nom, empreinte, expire_le) VALUES ($1, $2, 'EFFACE agent', $3, now() + interval '1 day')", [randomUUID(), a.id, randomBytes(32).toString("hex")]);
  await pool.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ($1, $2, $3, 'planche', 'seule')", [randomUUID(), autrui, a.id]);
  await pool.query("INSERT INTO project_comments (id, project_id, author_id, author_email, body) VALUES ($1, $2, $3, $4, 'RESTE commentaire')", [randomUUID(), autrui, a.id, a.email]);
  await pool.query("INSERT INTO studio_tool_preferences (user_id) VALUES ($1)", [a.id]);

  // Le travail de B, au même endroit, ne bouge pas.
  expect((await b.client.post("/geodata/api/zones").send({ nature: "zone", nom: "Zone de B", geometrie: POLYGONE })).status).toBe(201);
  await pool.query("INSERT INTO sandbox_planches (proprietaire_id, id, nom, modele, version, taille, incarnation) VALUES ($1, 'seule', 'Planche de B', '{}', 1, 2, gen_random_uuid())", [b.id]);
  await pool.query("INSERT INTO studio05_etudes (utilisateur_id, revision, creation_id) VALUES ($1, 1, gen_random_uuid())", [b.id]);
  return { espace, gardee, citee };
}

/** Tables dont une ligne contient le texte cherché, avec leur nombre de lignes. */
async function contenant(texte: string): Promise<Record<string, number>> {
  const trouve: Record<string, number> = {};
  for (const table of Object.keys(EFFACEMENT_COMPTE)) {
    // Suivi des migrations : l'application n'a pas le droit de le lire.
    if (!(await un("SELECT has_table_privilege($1, 'SELECT') AS lisible", [table])).lisible) continue;
    const n = Number((await un(`SELECT count(*) AS n FROM ${table} t WHERE strpos(t::text, $1) > 0`, [texte])).n);
    if (n) trouve[table.replace("public.", "")] = n;
  }
  return trouve;
}
const programmer = async (c: Compte, corps: object = { effacement: "complet" }) => {
  expect((await c.client.delete("/auth/me").send({ password: MOT, confirm: "SUPPRIMER", ...corps })).status).toBe(202);
};

describe("suppression d'un compte", () => {
  it("efface le travail du compte, garde sans nom ce qui appartient au projet d'une autre personne, et ne touche à rien d'autre", async () => {
    const [a, b] = [await compte("eff-a"), await compte("eff-b")];
    const { espace, gardee, citee } = await semer(a, b);
    const deB = await contenant(b.id);
    await programmer(a);
    const avant = await releverComptesFermes();
    expect(avant).toMatchObject({ comptesFermes: 0, suppressionsEnAttente: 1, tablesNonLues: 0 });
    expect(await anonymiseAccount(a.id)).toBe(true);

    expect(await contenant("EFFACE")).toEqual({});
    expect(await contenant(a.email)).toEqual({});
    expect(await contenant("RESTE")).toEqual({
      geodata_couches: 1, geodata_objets: 1, geodata_sources: 1, geodata_versions: 1,
      project_comments: 1, sandbox_emissions: 1, sandbox_feuille_editions: 1, sandbox_textures: 1,
      studio05_etudes_versions: 1, studio05_publications: 1,
    });
    // L'étude publiée garde sa source et sa décision ; la Planche émise n'est plus qu'une ligne vide.
    expect((await pool.query("SELECT id::text FROM studio05_etudes WHERE utilisateur_id = $1", [a.id])).rows).toEqual([{ id: gardee }]);
    expect(await un("SELECT version_id FROM studio05_etudes_sources WHERE etude_id = $1", [gardee])).toEqual({ version_id: citee });
    expect(await un("SELECT count(*)::int AS n FROM studio05_decisions_k5 WHERE demandeur_id = $1", [a.id])).toEqual({ n: 1 });
    expect((await pool.query("SELECT id, nom, modele, operations, taille FROM sandbox_planches WHERE proprietaire_id = $1", [a.id])).rows)
      .toEqual([{ id: "emise", nom: PLANCHE_EFFACEE, modele: {}, operations: [], taille: 0 }]);
    expect(await un("SELECT nom, (SELECT count(*)::int FROM geodata_zones WHERE espace_id = e.id) AS zones FROM geodata_espaces e WHERE id = $1", [espace])).toEqual({ nom: null, zones: 0 });
    expect(await un("SELECT display_name, status FROM users WHERE id = $1", [a.id])).toEqual({ display_name: "Compte supprimé", status: "closed" });

    const reste = await contenant(b.id);
    delete deB["admin.audit_log"]; delete reste["admin.audit_log"];
    expect(reste).toEqual(deB);

    // Le relevé ne trouve plus rien à effacer, et compte ce qui reste.
    const apres = await releverComptesFermes();
    expect(apres.aEffacer).toEqual({ planches: 0, sites: 0, geodata: 0, etudes: 0, liens: 0, preferences: 0 });
    expect(apres).toMatchObject({ comptesFermes: 1, suppressionsEnAttente: 0, tablesNonLues: 0, garde: { etudes: 3 } });
    expect(apres.garde.contributions).toBeGreaterThanOrEqual(3);
    expect(await un("SELECT metadata->>'effacementComplet' AS complet FROM admin.audit_log WHERE action = 'account.anonymized' AND target_id = $1", [a.id])).toEqual({ complet: "true" });
  });

  it("garde le traitement précédent pour une suppression programmée sans l'annonce, et compte ce qu'il laisse", async () => {
    const [a, b] = [await compte("eff-c"), await compte("eff-d")];
    await semer(a, b);
    await programmer(a, {});
    expect(await un("SELECT effacement_annonce_le FROM users WHERE id = $1", [a.id])).toEqual({ effacement_annonce_le: null });
    const avant = await contenant("EFFACE");
    expect(await anonymiseAccount(a.id)).toBe(true);
    const apres = await contenant("EFFACE");
    delete avant["projects"];
    expect(apres).toEqual(avant);
    const releve = await releverComptesFermes();
    for (const theme of ["planches", "sites", "geodata", "etudes", "liens", "preferences"] as const) expect(releve.aEffacer[theme], theme).toBeGreaterThan(0);
    // La base elle-même refuse d'effacer ce compte fermé.
    await pool.query(`DO $$ BEGIN
      DELETE FROM studio05_etudes WHERE utilisateur_id IN (SELECT id FROM users WHERE status = 'closed') AND projet_id IS NULL;
      RAISE EXCEPTION 'effacement admis';
    EXCEPTION WHEN check_violation THEN
      IF SQLERRM <> 'studio05_etude_a_archiver' THEN RAISE; END IF;
    END $$`);
  });

  it("annuler la suppression retire l'annonce ; une annonce plus ancienne que la demande ne vaut pas", async () => {
    const a = await compte("eff-e");
    await programmer(a);
    expect((await un("SELECT effacement_annonce_le = deletion_requested_at AS ok FROM users WHERE id = $1", [a.id])).ok).toBe(true);
    await pool.query("UPDATE users SET effacement_annonce_le = deletion_requested_at - interval '1 day' WHERE id = $1", [a.id]);
    await pool.query("INSERT INTO studio_tool_preferences (user_id) VALUES ($1)", [a.id]);
    expect(await anonymiseAccount(a.id)).toBe(true);
    expect(await un("SELECT count(*)::int AS n FROM studio_tool_preferences WHERE user_id = $1", [a.id])).toEqual({ n: 1 });
  });

  it("une coupure pendant l'effacement n'efface rien ; la reprise efface tout", async () => {
    const [a, b] = [await compte("eff-f"), await compte("eff-g")];
    await semer(a, b);
    await programmer(a);
    const avant = await contenant("EFFACE");
    // La dernière table effacée est retenue par une autre connexion : l'effacement attend, presque terminé, puis sa session est coupée.
    const garde = await pool.connect();
    let coupe: Promise<string> | undefined;
    try {
      await garde.query("BEGIN");
      const { rows: [moi] } = await garde.query("SELECT pg_backend_pid() AS pid");
      await garde.query("SELECT 1 FROM studio_tool_preferences WHERE user_id = $1 FOR UPDATE", [a.id]);
      coupe = anonymiseAccount(a.id).then(() => "terminé", () => "coupé");
      const fin = Date.now() + 10_000;
      let coupees = 0;
      while (!coupees && Date.now() < fin) coupees = Number((await un(
        "SELECT count(pg_terminate_backend(pid)) AS n FROM pg_stat_activity WHERE datname = current_database() AND $1::integer = ANY(pg_blocking_pids(pid))", [moi.pid])).n);
      expect(coupees).toBe(1);
      expect(await coupe).toBe("coupé");
    } finally {
      await garde.query("ROLLBACK");
      garde.release();
      await coupe;
    }
    expect(await contenant("EFFACE")).toEqual(avant);
    expect(await un("SELECT status, email FROM users WHERE id = $1", [a.id])).toEqual({ status: "active", email: a.email });
    expect(await anonymiseAccount(a.id)).toBe(true);
    expect(await contenant("EFFACE")).toEqual({});
  });

  it("les colonnes qui citent un compte et les suppressions en cascade déclarées sont celles de la base", async () => {
    const { rows: cites } = await pool.query<{ t: string; c: string }>(`
      SELECT n.nspname || '.' || r.relname AS t, a.attname AS c FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid JOIN pg_namespace n ON n.oid = r.relnamespace
        JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
       WHERE k.contype = 'f' AND k.confrelid = 'public.users'::regclass`);
    expect(cites.length).toBeGreaterThan(100);
    const oubliees = cites.filter(({ t, c }) => {
      const s = EFFACEMENT_COMPTE[t];
      return !s || s.sort === "sans" || (s.sort === "garde" && !s.garde.colonnes.includes(c));
    });
    expect(oubliees.map(({ t, c }) => `${t}.${c}`), "Colonne qui cite un compte, absente de effacement-registre.ts : la déclarer dans garde(...) ou effacer la table.").toEqual([]);
    const { rows: cascades } = await pool.query<{ lien: string }>(`
      SELECT k.conrelid::regclass::text || ' > ' || k.confrelid::regclass::text AS lien FROM pg_constraint k WHERE k.contype = 'f' AND k.confdeltype = 'c'`);
    const connues = new Set(cascades.map((c) => c.lien));
    const absentes = Object.entries(EFFACEMENT_COMPTE).flatMap(([t, s]) => (s.sort === "avec" ? [`${t} > ${s.parent}`.replaceAll("public.", "")] : [])).filter((l) => !connues.has(l));
    expect(absentes, "Déclarée(s) « avec » sans ON DELETE CASCADE dans la base.").toEqual([]);
  });
});

describe("/admin/trash/closed", () => {
  it("rend des nombres à un administrateur et n'existe pas pour les autres", async () => {
    const drapeau = process.env["FADI_ADMIN_ENABLED"];
    process.env["FADI_ADMIN_ENABLED"] = "true";
    try {
      const a = await compte("eff-h");
      expect((await a.client.get("/admin/trash/closed")).status).toBe(404);
      expect((await request(app).get("/admin/trash/closed")).status).toBe(404);
      await pool.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = $1", [a.id]);
      await pool.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [a.id]);
      const r = await a.client.get("/admin/trash/closed");
      expect(r.status).toBe(200);
      expect(r.body.tablesNonLues).toBe(0);
      expect(Object.keys(r.body).sort()).toEqual(["aEffacer", "comptesFermes", "garde", "releveLe", "suppressionsEnAttente", "tablesNonLues"]);
      expect(JSON.stringify(r.body)).not.toContain(a.email);
      expect((await a.client.get("/admin/trash")).body.closedAccounts).toBe(r.body.comptesFermes);
    } finally {
      if (drapeau === undefined) delete process.env["FADI_ADMIN_ENABLED"];
      else process.env["FADI_ADMIN_ENABLED"] = drapeau;
    }
  });
});
