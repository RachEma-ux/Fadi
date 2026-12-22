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
import { anonymiseAccount as anonymiser, runDeletionJob } from "../lib/account-jobs.js";
import { PLANCHE_EFFACEE, releverComptesFermes } from "../lib/donnees-compte/effacement.js";
import { conditionEffacement, EFFACEMENT_COMPTE } from "../lib/donnees-compte/effacement-registre.js";
import { resetMailRuntime } from "../lib/mailer/index.js";
import { processMailOutbox } from "../lib/mailer/outbox.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partagerEnBase } from "../test-helpers/partage.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users", "sandbox_emissions", "sandbox_textures"]); });
afterAll(async () => { await pool.end(); });

const JOUR = 24 * 3_600_000;
/** À l'échéance des 30 jours. */
const anonymiseAccount = (id: string) => anonymiser(id, new Date(Date.now() + 30 * JOUR + 60_000));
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
  // Contour copié dans l'étude gardée : il part avec la zone, l'étude reste.
  await pool.query("INSERT INTO studio05_contours (etude_id, zone_id, revision, geom) SELECT $1, id, 1, geom FROM geodata_zones WHERE id = $2", [gardee, zone.body.id]);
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

/** Publication diffusée d'une étude Studio, avec sa variante et sa révision. */
async function publicationDiffusee(c: Compte, dans: string) {
  const [etude, variante, revision] = [randomUUID(), randomUUID(), randomUUID()];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO studio_studies (id, project_id, name, initial_variant_id) VALUES ($1, $2, 'Étude', $3)", [etude, dans, variante]);
    await client.query("INSERT INTO studio_variants (id, study_id, name, head_revision_id) VALUES ($1, $2, 'Variante', $3)", [variante, etude, revision]);
    await client.query("INSERT INTO studio_revisions (id, variant_id, document, request_id, payload_hash, source, author_id, response) VALUES ($1, $2, '{\"schemaVersion\":\"studio-document/1\",\"units\":\"m\",\"frame\":\"local-2d\",\"objects\":[]}', 'r', $3, 'study-initialization', $4, '{}')", [revision, variante, h("a"), c.id]);
    await client.query("INSERT INTO studio_publications (id, project_id, study_id, variant_id, revision_id, document_hash, title, status, created_by) VALUES ($1, $2, $3, $4, $5, $6, 'Remise', 'diffuse', $7)", [randomUUID(), dans, etude, variante, revision, h("a"), c.id]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally { client.release(); }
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

async function comptesMeles() {
  const [a, b] = [await compte("eff-m"), await compte("eff-n")];
  await semer(a, b);
  const autrui = (await un("SELECT id FROM projects WHERE owner_id = $1", [b.id])).id as string;
  const organisation = (await un("SELECT id FROM organizations WHERE created_by = $1", [b.id])).id as string;
  await partagerEnBase(autrui, a.id, "editeur");
  for (const c of [a, b]) await pool.query("INSERT INTO organization_memberships (id, organization_id, person_id, role, status, created_by) SELECT $1, $2, id, 'membre', 'active', $3 FROM people WHERE user_id = $4", [`adh${randomUUID()}`, organisation, b.id, c.id]);

  // Session de dessin ouverte par A dans le projet de B : chacun y dessine, chacun y réserve.
  const session = `sess${randomUUID()}`;
  await pool.query("INSERT INTO sandbox_sessions_dessin (id, projet_id, planche_id, nom, hote_id, modele_base, request_id) VALUES ($1, $2, 'seule', 'Session commune', $3, '{}', 'r1')", [session, autrui, a.id]);
  for (const c of [a, b]) await pool.query("INSERT INTO sandbox_sessions_dessin_participants (session_id, user_id, droit) VALUES ($1, $2, 'dessine')", [session, c.id]);
  for (const [seq, c] of [[1, a], [2, b]] as const) {
    await pool.query("INSERT INTO sandbox_sessions_dessin_operations (session_id, seq, auteur_id, libelle, delta, request_id) VALUES ($1, $2, $3, $4, '{}', $5)", [session, seq, c.id, `Trait ${seq}`, `op${seq}`]);
    await pool.query("INSERT INTO sandbox_sessions_dessin_reservations (session_id, genre, cible, auteur_id) VALUES ($1, 'objet', $2, $3)", [session, `o${seq}`, c.id]);
  }
  await pool.query("UPDATE sandbox_sessions_dessin SET seq = 2 WHERE id = $1", [session]);
  // Espace collectif de A où B n'est plus membre mais a laissé une zone.
  const collectif = randomUUID();
  await pool.query("INSERT INTO geodata_espaces (id, type, proprietaire_id, nom) VALUES ($1, 'collectif', $2, 'Espace commun')", [collectif, a.id]);
  await pool.query(`INSERT INTO geodata_zones (id, espace_id, auteur_id, nature, nom, provenance, geom) VALUES ($1, $2, $3, 'zone', 'Zone de B', 'dessin', ${GEOM})`, [randomUUID(), collectif, b.id]);
  // Visa de B sur la feuille émise par A.
  const { jeton } = await un("SELECT jeton FROM sandbox_feuille_editions WHERE organisation_id = $1", [organisation]);
  expect((await b.client.post(`/sandbox/planches/editions/${jeton}/visas`).send({ decision: "vise", note: "Vu par B" })).status).toBe(201);

  const vues = [`/projects/${autrui}`, `/projects/${autrui}/collaboration/comments`, `/projects/${autrui}/sessions-dessin/${session}`, `/projects/${autrui}/sessions-dessin/${session}?depuis=0`, `/sandbox/planches/editions/${jeton}/fiche`, `/sandbox/planches/editions/${jeton}/visas`, "/geodata/api/zones", "/sandbox/planches", "/studio05/api/studies"];
  const voir = async () => {
    const r: Record<string, unknown> = {};
    for (const v of vues) { const x = await b.client.get(v); r[v] = { statut: x.status, corps: x.body }; }
    return r;
  };
  // Toutes les lignes de la base qui citent B, son projet, son organisation, la session ou l'espace commun.
  const communs = [b.id, autrui, organisation, session, collectif, jeton];
  const lignes = async () => {
    const r: Record<string, string[]> = {};
    for (const table of Object.keys(EFFACEMENT_COMPTE)) {
      if (!(await un("SELECT has_table_privilege($1, 'SELECT') AS lisible", [table])).lisible) continue;
      const { rows } = await pool.query<{ l: string }>(`SELECT to_jsonb(t)::text AS l FROM ${table} t WHERE EXISTS (SELECT 1 FROM unnest($1::text[]) c WHERE strpos(t::text, c) > 0) ORDER BY 1`, [communs]);
      if (rows.length) r[table.replace("public.", "")] = rows.map((x) => x.l);
    }
    return r;
  };
  await programmer(a);
  const [vueAvant, avant] = [await voir(), await lignes()];
  expect(Object.entries(vueAvant).filter(([, v]) => (v as { statut: number }).statut !== 200)).toEqual([]);
  expect(await anonymiseAccount(a.id)).toBe(true);

  const sansNom = (v: unknown) => JSON.parse(JSON.stringify(v).replaceAll(a.email, "Compte supprimé"));
  const vueApres = await voir();
  for (const v of vues) {
    const [x, y] = [sansNom(vueAvant[v]), sansNom(vueApres[v])];
    // La réservation de A est levée : personne d'autre ne pourrait le faire.
    if (v.includes("sessions-dessin")) for (const k of [x, y]) delete k.corps.reservations;
    // La session est désormais sans hôte : A, et A seul, y est « parti ».
    if (v.includes("/sessions-dessin/")) for (const p of x.corps.participants) if (p.userId === a.id) p.parti = true;
    expect(y, v).toEqual(x);
  }
  const detail = JSON.stringify(vueApres[vues[2]!]);
  expect(detail).toContain("Compte supprimé");
  expect(detail).not.toContain(a.email);
  expect((await pool.query("SELECT auteur_id FROM sandbox_sessions_dessin_reservations WHERE session_id = $1", [session])).rows).toEqual([{ auteur_id: b.id }]);

  // Rien d'autre ne change que l'accès de A et ce qu'il montrait lui-même.
  const apres = await lignes();
  const changees = [...new Set([...Object.keys(avant), ...Object.keys(apres)])].filter((t) => JSON.stringify(avant[t]) !== JSON.stringify(apres[t])).sort();
  expect(changees).toEqual([
    "project_comments", // adresse de A remplacée
    "project_participations", // celle de A, terminée
    "projets_contenus", // ce que A montrait
    "sandbox_sessions_dessin_reservations", // celle de A
    "studio05_etudes", // celle de A, rattachée mais jamais publiée : personne d'autre ne la voyait
  ]);
}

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
    expect(await un("SELECT count(*)::int AS n FROM studio05_contours WHERE etude_id = $1", [gardee])).toEqual({ n: 0 });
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

  it("deux comptes mêlés partout : tout ce que l'autre a fait ou voyait de commun est inchangé", async () => {
    const drapeau = process.env["FADI_TEMPS_REEL"];
    process.env["FADI_TEMPS_REEL"] = "1";
    try { await comptesMeles(); } finally { if (drapeau === undefined) delete process.env["FADI_TEMPS_REEL"]; else process.env["FADI_TEMPS_REEL"] = drapeau; }
  });

  it("un projet dont une revue ou une publication est entre d'autres mains reste, et un projet partagé après la demande bloque", async () => {
    const [a, b] = [await compte("eff-p"), await compte("eff-q")];
    const [remis, seul] = [await projet(a, "REMIS", "Projet remis"), await projet(a, "SEUL", "Projet seul")];
    await publicationDiffusee(a, remis);
    await programmer(a);
    await partagerEnBase(seul, b.id, "lecteur");
    expect(await anonymiseAccount(a.id)).toBe(false);
    expect((await un("SELECT status FROM users WHERE id = $1", [a.id])).status).toBe("active");
    await pool.query("UPDATE projects SET owner_id = $1 WHERE id = $2", [b.id, seul]);
    expect(await anonymiseAccount(a.id)).toBe(true);
    expect((await pool.query("SELECT code FROM projects WHERE id = ANY($1) ORDER BY code", [[remis, seul]])).rows).toEqual([{ code: "REMIS" }, { code: "SEUL" }]);
    expect(await un("SELECT status FROM studio_publications WHERE project_id = $1", [remis])).toEqual({ status: "diffuse" });
  });

  it("programmée par un administrateur, n'efface que si le courriel est parti, 30 jours après lui", async () => {
    const env = { admin: process.env["FADI_ADMIN_ENABLED"], transport: process.env["MAIL_TRANSPORT"], reserves: process.env["MAIL_ALLOW_RESERVED_DOMAINS"] };
    process.env["FADI_ADMIN_ENABLED"] = "true";
    const journal = console.log;
    const courriels: string[] = [];
    try {
      const [admin, a, b, c, d, e] = [await compte("eff-r"), await compte("eff-s"), await compte("eff-t"), await compte("eff-u"), await compte("eff-v"), await compte("eff-w")];
      await pool.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = $1", [admin.id]);
      await pool.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [admin.id]);
      for (const x of [a, b, c, d, e]) await pool.query("INSERT INTO studio_tool_preferences (user_id) VALUES ($1)", [x.id]);
      const reste = async (x: Compte) => (await un("SELECT count(*)::int AS n FROM studio_tool_preferences WHERE user_id = $1", [x.id])).n;
      const corbeille = async (x: Compte) => (await admin.client.get("/admin/trash")).body.items.find((i: { id: string }) => i.id === x.id);

      // Aucun transport : l'avis ne peut pas partir, l'ancien traitement s'applique et l'écran le sait.
      const sans = await admin.client.delete(`/admin/users/${b.id}`).send({ effacement: "complet" });
      expect([sans.status, sans.body.effacementComplet, typeof sans.body.mail.link]).toEqual([202, false, "string"]);
      expect(await corbeille(b)).toMatchObject({ effacementComplet: false, avisEnAttente: false });

      process.env["MAIL_TRANSPORT"] = "console";
      process.env["MAIL_ALLOW_RESERVED_DOMAINS"] = "true";
      resetMailRuntime();
      for (const x of [a, c]) expect((await admin.client.delete(`/admin/users/${x.id}`).send({ effacement: "complet", locale: "fr" })).body.effacementComplet).toBe(true);
      expect(await corbeille(a)).toMatchObject({ effacementComplet: false, avisEnAttente: true });
      console.log = (l: string) => { courriels.push(l); };
      await processMailOutbox();
      console.log = journal;
      const avis = courriels.map((l) => JSON.parse(l)).find((m) => m.to === a.email && m.subject.includes("Suppression"));
      expect(avis.text).toContain("Un administrateur de Fadi a programmé la suppression de votre compte");
      expect(avis.text).toContain("- sites de projet, zones, cartes et sources importées\u00a0;");
      expect(avis.text).toMatch(/Annuler la suppression\u00a0: http/);
      expect(await corbeille(a)).toMatchObject({ effacementComplet: true, avisEnAttente: false });

      // Un avis parti deux jours après la demande reporte l'échéance d'autant.
      await pool.query("UPDATE users SET deletion_requested_at = now() - interval '30 days', effacement_annonce_le = now() - interval '28 days' WHERE id = $1", [a.id]);
      expect(await runDeletionJob()).toEqual({ anonymised: 0, blocked: 0 });
      expect(await anonymiser(a.id)).toBe(false);
      // « Anonymiser maintenant » : l'ancien traitement, même pour une personne prévenue.
      expect((await admin.client.post(`/admin/users/${c.id}/anonymize`).send({ confirmEmail: c.email })).status).toBe(200);
      expect(await reste(c)).toBe(1);
      // Demandée par la personne elle-même : l'effacement promis garde sa date, sur le travail resté en base.
      await programmer(d);
      await programmer(e, {});
      expect([await corbeille(d), await corbeille(e), await corbeille(a)].map((i) => i.effacementMaintenu)).toEqual([true, false, false]);
      for (const x of [d, e]) expect((await admin.client.post(`/admin/users/${x.id}/anonymize`).send({ confirmEmail: x.email })).status).toBe(200);
      expect([await reste(d), await reste(e)]).toEqual([1, 1]);
      expect(await un("SELECT status, display_name FROM users WHERE id = $1", [d.id])).toEqual({ status: "closed", display_name: "Compte supprimé" });
      expect((await releverComptesFermes()).effacementsProgrammes).toBe(1);
      expect(await runDeletionJob(new Date(Date.now() + 29 * JOUR))).toEqual({ anonymised: 1, blocked: 0 });
      expect(await reste(d)).toBe(1);
      expect(await runDeletionJob(new Date(Date.now() + 31 * JOUR))).toEqual({ anonymised: 1, blocked: 0, erased: 1 });
      expect(await runDeletionJob(new Date(Date.now() + 62 * JOUR))).toEqual({ anonymised: 0, blocked: 0 });
      expect([await reste(a), await reste(b), await reste(c), await reste(d), await reste(e)]).toEqual([0, 1, 1, 0, 1]);
      expect(await un("SELECT count(*)::int AS n FROM admin.audit_log WHERE action = 'account.work_erased' AND target_id = $1", [d.id])).toEqual({ n: 1 });
      // Effacement fait, ou jamais dû : les gardes de la base sont refermées pour tous.
      expect(await un("SELECT count(*)::int AS n FROM users WHERE compte_a_effacer(id)")).toEqual({ n: 0 });
      // Un avis qui partirait après la fermeture ne rouvre rien.
      expect((await pool.query("SELECT effacement_annonce_le, effacement_avis_id FROM users WHERE id = $1", [c.id])).rows).toEqual([{ effacement_annonce_le: null, effacement_avis_id: null }]);
    } finally {
      console.log = journal;
      for (const [nom, v] of [["FADI_ADMIN_ENABLED", env.admin], ["MAIL_TRANSPORT", env.transport], ["MAIL_ALLOW_RESERVED_DOMAINS", env.reserves]] as const) { if (v === undefined) delete process.env[nom]; else process.env[nom] = v; }
      resetMailRuntime();
    }
  });

  /** Un administrateur, et des courriels qui partent dans `courriels` au lieu du journal. */
  async function avecAdministration(f: (admin: Compte, courriels: string[]) => Promise<void>) {
    const noms = ["FADI_ADMIN_ENABLED", "MAIL_TRANSPORT", "MAIL_ALLOW_RESERVED_DOMAINS"] as const;
    const avant = noms.map((n) => process.env[n]);
    const journal = console.log;
    const courriels: string[] = [];
    try {
      const admin = await compte("eff-admin");
      await pool.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = $1", [admin.id]);
      await pool.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [admin.id]);
      process.env["FADI_ADMIN_ENABLED"] = "true"; process.env["MAIL_TRANSPORT"] = "console"; process.env["MAIL_ALLOW_RESERVED_DOMAINS"] = "true";
      resetMailRuntime();
      console.log = (l: string) => { courriels.push(l); };
      await f(admin, courriels);
    } finally {
      console.log = journal;
      noms.forEach((n, i) => { if (avant[i] === undefined) delete process.env[n]; else process.env[n] = avant[i]; });
      resetMailRuntime();
    }
  }

  it("fermé plus tôt par un administrateur, efface à J+31 aussi les tables gardées par la base, et rien d'autre", () => avecAdministration(async (admin) => {
    const [a, b] = [await compte("eff-j"), await compte("eff-k")];
    await semer(a, b);
    await programmer(a);
    expect((await admin.client.post(`/admin/users/${a.id}/anonymize`).send({ confirmEmail: a.email })).status).toBe(200);
    // Le compte est fermé, son travail est entier : études, découpages et diagrammes compris.
    const ferme = await contenant("EFFACE");
    for (const table of ["studio05_etudes_versions", "geodata_decoupages", "geodata_diagrammes", "geodata_zones", "sandbox_planches", "sandbox_feuille_editions", "sites_projet"]) expect(ferme[table], table).toBeGreaterThan(0);
    const [garde, deB] = [await contenant("RESTE"), await contenant(b.id)];
    expect(await runDeletionJob(new Date(Date.now() + 29 * JOUR))).toEqual({ anonymised: 0, blocked: 0 });
    expect(await contenant("EFFACE")).toEqual(ferme);
    expect(await runDeletionJob(new Date(Date.now() + 31 * JOUR))).toEqual({ anonymised: 0, blocked: 0, erased: 1 });
    expect(await contenant("EFFACE")).toEqual({});
    expect(await contenant("RESTE")).toEqual(garde);
    expect(await contenant(b.id)).toEqual(deB);
    expect(await un("SELECT compte_a_effacer($1) AS ouverte", [a.id])).toEqual({ ouverte: false });
  }));

  it("un compte fermé ne reçoit plus l'avis en attente, et un avis déjà en route ne lui promet rien", () => avecAdministration(async (admin, courriels) => {
    const a = await compte("eff-l");
    expect((await admin.client.delete(`/admin/users/${a.id}`).send({ effacement: "complet", locale: "fr" })).body.effacementComplet).toBe(true);
    const avis = (await un("SELECT effacement_avis_id AS id FROM users WHERE id = $1", [a.id])).id as string;
    expect((await admin.client.post(`/admin/users/${a.id}/anonymize`).send({ confirmEmail: a.email })).status).toBe(200);
    await processMailOutbox();
    const suppressions = () => courriels.filter((l) => l.includes("a programmé la suppression de votre compte"));
    expect(suppressions()).toEqual([]);
    expect(await un("SELECT status, payload FROM admin.mail_outbox WHERE id = $1", [avis])).toEqual({ status: "skipped", payload: {} });
    // L'envoi avait commencé avant la fermeture : le lien et l'attente sont remis comme il les aurait laissés.
    await pool.query("UPDATE admin.mail_outbox SET status = 'pending', next_attempt_at = now(), payload = '{}' WHERE id = $1", [avis]);
    await pool.query("UPDATE users SET effacement_avis_id = $1 WHERE id = $2", [avis, a.id]);
    await processMailOutbox();
    expect((await un("SELECT status FROM admin.mail_outbox WHERE id = $1", [avis])).status).toBe("sent");
    expect((await un("SELECT effacement_annonce_le AS le FROM users WHERE id = $1", [a.id])).le).toBeNull();
    expect(await runDeletionJob(new Date(Date.now() + 62 * JOUR))).toEqual({ anonymised: 0, blocked: 0 });
  }));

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
      SELECT DISTINCT n.nspname || '.' || r.relname AS t, a.attname AS c FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid JOIN pg_namespace n ON n.oid = r.relnamespace
        CROSS JOIN LATERAL unnest(k.conkey) AS colonne(n) JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = colonne.n
       WHERE k.contype = 'f' AND k.confrelid = 'public.users'::regclass`);
    expect(cites.length).toBeGreaterThan(100);
    // Une colonne d'une table effacée est celle qui désigne les lignes à effacer, ou elle est gardée et dite.
    const oubliees = cites.filter(({ t, c }) => {
      const s = EFFACEMENT_COMPTE[t];
      if (!s || s.sort === "sans") return true;
      if (s.sort === "fermeture") return false;
      return !("garde" in s && s.garde?.colonnes.includes(c)) && !(conditionEffacement(t, "t", "$1") ?? "").includes(`t.${c} = $1`);
    });
    expect(oubliees.map(({ t, c }) => `${t}.${c}`), "Colonne qui cite un compte, absente de effacement-registre.ts : la déclarer dans garde(...) ou effacer la table.").toEqual([]);
    const { rows: cascades } = await pool.query<{ lien: string }>(`
      SELECT k.conrelid::regclass::text || ' > ' || k.confrelid::regclass::text AS lien FROM pg_constraint k WHERE k.contype = 'f' AND k.confdeltype = 'c'`);
    const connues = new Set(cascades.map((c) => c.lien));
    const absentes = Object.entries(EFFACEMENT_COMPTE).flatMap(([t, s]) => (s.sort === "avec" ? [`${t} > ${s.parent}`.replaceAll("public.", "")] : [])).filter((l) => !connues.has(l));
    expect(absentes, "Déclarée(s) « avec » sans ON DELETE CASCADE dans la base.").toEqual([]);
    // Une table effacée n'emporte en silence aucune table déclarée gardée ou sans compte. Celles-ci ne citent que des
    // versions du catalogue commun, jamais une version privée ; un espace qui porte un plan d'acquisition n'est pas effacé.
    const effacee = (t: string) => ["efface", "avec"].includes(EFFACEMENT_COMPTE[t.includes(".") ? t : `public.${t}`]?.sort ?? "");
    const emportees = [...connues].filter((l) => { const [enfant, parent] = l.split(" > ") as [string, string]; return effacee(parent) && !effacee(enfant); }).sort();
    expect(emportees, "Table emportée par l'effacement d'une autre : déclarer son sort.").toEqual([
      "geodata_acquisitions_plans > geodata_espaces", "geodata_categories_sources > geodata_sources", "geodata_concepts > geodata_versions", "geodata_douars > geodata_versions",
      "geodata_prix_agregats_publies > geodata_versions", "geodata_tableaux_bord > geodata_versions", "geodata_territoires > geodata_versions",
    ]);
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
      expect(Object.keys(r.body).sort()).toEqual(["aEffacer", "comptesFermes", "effacementsProgrammes", "garde", "releveLe", "suppressionsEnAttente", "tablesNonLues"]);
      expect(JSON.stringify(r.body)).not.toContain(a.email);
      expect((await a.client.get("/admin/trash")).body.closedAccounts).toBe(r.body.comptesFermes);
    } finally {
      if (drapeau === undefined) delete process.env["FADI_ADMIN_ENABLED"];
      else process.env["FADI_ADMIN_ENABLED"] = drapeau;
    }
  });
});
