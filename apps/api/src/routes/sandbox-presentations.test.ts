/**
 * Présentations 3D publiées (cas 4, lot C2, étape 5, point 61) — intégration contre PostgreSQL : publication relue,
 * lecture réservée au propriétaire et aux membres actifs de ses organisations (jamais sans compte), révocation,
 * échéance, plafond des actives.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { FORMAT_PUBLICATION, ajouterRectangle, ambiancePubliee, decomposerGlb, glbDeScene, modeleVide, preparerScenePresentation, sceneSansSitues, taillePublication, v3, type Modele } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { montreLeLieu, scenesAvecTerrain } from "../test-helpers/scene-presentation.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  const id = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]!.id;
  return { client, id };
}
const b64 = (n: number, v = 7) => Buffer.alloc(n, v).toString("base64");
const enB64 = (o: Uint8Array) => Buffer.from(o).toString("base64");
/** Scène réelle : un mur, et un terrain dont chaque sommet porte la marque 77.125. */
const TERRAIN = 77.125;
const SCENES = (() => {
  const carre = (d: number) => ajouterRectangle(modeleVide(), v3(d, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele.racine;
  const occ = (id: string, definition: string, plus = {}) => ({ id, definition, transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], ...plus });
  const m = {
    ...modeleVide(),
    racine: { ...modeleVide().racine, occurrences: { m: occ("m", "dm", { nom: "Mur" }), t: occ("t", "dt", { nom: "Relief", donnees: { "terrain-geodata": {} } }) } },
    definitions: { dm: { id: "dm", nom: "Mur", genre: "groupe", contenu: carre(1) }, dt: { id: "dt", nom: "Relief", genre: "groupe", contenu: carre(TERRAIN) } },
  } as unknown as Modele;
  const x = preparerScenePresentation(m, { nom: "Maison exemple" });
  const sans = (s: typeof x.complete) => { const r = sceneSansSitues(glbDeScene(s)); if (!r.ok) throw new Error(r.motif); return enB64(glbDeScene(r.scene)); };
  return { complete: enB64(glbDeScene(x.complete)), allegee: enB64(glbDeScene(x.allegee)), sans: { complete: sans(x.complete), allegee: sans(x.allegee) } };
})();
/** X-360 : version sans abords rangée à côté ; aucun crédit par défaut. */
const ABORDS = { aucunSitue: false, sans: SCENES.sans, credits: [], accord: false };
const flottants = (scene: string) => { const { bin } = decomposerGlb(Buffer.from(scene, "base64")); return [...new Float32Array(new Uint8Array(bin).buffer)]; };
const publication = (o: Record<string, unknown> = {}) => ({
  format: FORMAT_PUBLICATION,
  nom: " Maison exemple ",
  scenes: { complete: SCENES.complete, allegee: SCENES.allegee },
  abords: ABORDS,
  ambiance: ambiancePubliee({ halo: false }),
  sons: { arrivee: { nom: "vent.wav", type: "audio/wav", donnees: `data:audio/wav;base64,${b64(30)}`, taille: 30, origine: "fichiers" } },
  soleil: { x: 0.3, y: -0.5, z: 0.8 },
  ...o,
});

/** Copie du propriétaire : telle que publiée, sans la version sans abords (servie seulement hors du compte). */
const attendue = () => { const { abords: _, ...p } = publication(); return { ...p, nom: "Maison exemple" }; };

/** Rend `id` membre actif de l'organisation `org` (sans passer par l'invitation). */
async function adherer(org: string, id: string) {
  await pool.query("INSERT INTO people (id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [`per_${id}`, id]);
  const personne = (await pool.query<{ id: string }>("SELECT id FROM people WHERE user_id = $1", [id])).rows[0]!.id;
  await pool.query("INSERT INTO organization_memberships (id, organization_id, person_id, role, status) VALUES ($1, $2, $3, 'membre', 'active')", [`orm_${id}`, org, personne]);
}

describe("Présentations publiées — /sandbox/presentations et /presentation/api", () => {
  it("publie une copie figée, réservée aux organisations du propriétaire, puis la révoque", async () => {
    const a = await compte("pres-a@example.com");
    const b = await compte("pres-b@example.com");
    const c = await compte("pres-c@example.com");
    expect((await a.client.get("/sandbox/presentations")).body).toEqual({ presentations: [], organisations: 0 });
    const p = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null });
    expect(p.status).toBe(201);
    const jeton = p.body.presentation.jeton as string;
    expect(jeton).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(p.body.presentation).toMatchObject({ nom: "Maison exemple", echeance: null, revoqueLe: null, taille: taillePublication(publication() as never), audience: "moi", audienceReprise: false });
    // Sans compte : jamais lisible, et rien n'est dit du lien.
    const anonyme = await request(app).get(`/presentation/api/${jeton}`);
    expect(anonyme.status).toBe(401);
    expect(anonyme.body.error).toBe("connexion");
    expect(JSON.stringify(anonyme.body)).not.toContain("Maison");
    // Le propriétaire la lit, telle que publiée.
    const lu = await a.client.get(`/presentation/api/${jeton}`);
    expect(lu.status).toBe(200);
    expect(lu.headers["cache-control"]).toContain("no-store");
    expect(lu.body.publication).toEqual(attendue());
    // Un compte connecté hors de ses organisations : indisponible.
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    const situee = (await a.client.post("/sandbox/presentations").send({ publication: publication({ scenes: scenesAvecTerrain(), sons: {} }), echeance: null })).body.presentation.jeton as string;
    // Organisation commune : b la lit, sans le lieu ; c, membre d'une autre organisation, non.
    const org = (await a.client.post("/organizations").send({ name: "Atelier A" })).body.organization.id as string;
    const autre = (await c.client.post("/organizations").send({ name: "Atelier C" })).body.organization.id as string;
    await adherer(org, b.id);
    expect((await a.client.get("/sandbox/presentations")).body.organisations).toBe(1);
    // Lot A17 : privée par défaut (« moi ») ; le membre de l'organisation ne la lit qu'une fois l'audience ouverte.
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    for (const x of [jeton, situee]) expect((await a.client.post(`/sandbox/presentations/${x}/audience`).send({ audience: "organisations" })).body.presentation.audience).toBe("organisations");
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(200);
    const deB = await b.client.get(`/presentation/api/${situee}`);
    expect([deB.status, montreLeLieu(deB.body.publication)]).toEqual([200, false]);
    expect(montreLeLieu((await a.client.get(`/presentation/api/${situee}`)).body.publication)).toBe(true);
    expect((await c.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    expect(autre).not.toBe(org);
    // Adhésion suspendue, puis organisation close : indisponible.
    await pool.query("UPDATE organization_memberships SET status = 'suspendue' WHERE id = $1", [`orm_${b.id}`]);
    expect((await b.client.get(`/presentation/api/${situee}`)).status).toBe(404);
    await pool.query("UPDATE organization_memberships SET status = 'active' WHERE id = $1", [`orm_${b.id}`]);
    await pool.query("UPDATE organizations SET status = 'suspendue' WHERE id = $1", [org]);
    expect((await b.client.get(`/presentation/api/${situee}`)).status).toBe(404);
    await pool.query("UPDATE organizations SET status = 'active' WHERE id = $1", [org]);
    // Elle suit l'état du compte qui l'a publiée : même réponse qu'une adresse inconnue, puis de nouveau lisible.
    const inconnue = await b.client.get(`/presentation/api/${"x".repeat(32)}`);
    expect(inconnue.status).toBe(404);
    for (const [ferme, ouvre] of [["deletion_requested_at = now()", "deletion_requested_at = NULL"], ["status = 'suspended'", "status = 'active'"]]) {
      await pool.query(`UPDATE users SET ${ferme} WHERE id = $1`, [a.id]);
      const lue = await b.client.get(`/presentation/api/${situee}`);
      expect([lue.status, lue.body], ferme).toEqual([404, inconnue.body]);
      await pool.query(`UPDATE users SET ${ouvre} WHERE id = $1`, [a.id]);
      expect((await b.client.get(`/presentation/api/${situee}`)).status, ouvre).toBe(200);
    }
    // Révoquée : indisponible pour tous, sans dire pourquoi ; un autre compte ne peut pas la révoquer.
    expect((await b.client.post(`/sandbox/presentations/${jeton}/revoquer`).send({})).status).toBe(404);
    const r = await a.client.post(`/sandbox/presentations/${jeton}/revoquer`).send({});
    expect(r.body.presentation.revoqueLe).not.toBeNull();
    const q = await b.client.get(`/presentation/api/${jeton}`);
    expect(q.status).toBe(404);
    expect(q.body.error).toBe("indisponible");
    expect((await a.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
  });

  it("audience (A17) : privée par défaut, ouverte ou restreinte sans révoquer, jamais promise à vide", async () => {
    const a = await compte("pres-e@example.com");
    const b = await compte("pres-f@example.com");
    // Sans organisation : « organisations » refusé à la publication comme au changement ; audience fautive nommée.
    const refus = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, audience: "organisations" });
    expect(refus.status).toBe(409);
    expect(refus.body.error).toBe("sans_organisation");
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), audience: "public" })).body.champs).toEqual(["audience"]);
    const p = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null });
    const jeton = p.body.presentation.jeton as string;
    expect(p.body.presentation.audience).toBe("moi");
    expect((await a.client.post(`/sandbox/presentations/${jeton}/audience`).send({ audience: "organisations" })).body.error).toBe("sans_organisation");
    expect((await a.client.post(`/sandbox/presentations/${jeton}/audience`).send({ audience: "tous" })).body.champs).toEqual(["audience"]);
    // Organisation commune : publiée d'emblée pour les organisations, b la lit ; restreinte, b ne la lit plus, a oui.
    const org = (await a.client.post("/organizations").send({ name: "Atelier E" })).body.organization.id as string;
    await adherer(org, b.id);
    const q = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, audience: "organisations" });
    expect(q.status).toBe(201);
    const ouverte = q.body.presentation.jeton as string;
    expect((await b.client.get(`/presentation/api/${ouverte}`)).status).toBe(200);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    // Un autre compte ne change pas l'audience ; restreindre est effectif à l'appel suivant.
    expect((await b.client.post(`/sandbox/presentations/${ouverte}/audience`).send({ audience: "moi" })).status).toBe(404);
    // Ordre des refus : une présentation d'autrui reste introuvable (404) avant tout contrôle d'organisation (409).
    expect((await b.client.post(`/sandbox/presentations/${ouverte}/audience`).send({ audience: "organisations" })).status).toBe(404);
    expect((await a.client.post(`/sandbox/presentations/${ouverte}/audience`).send({ audience: "moi" })).body.presentation.audience).toBe("moi");
    const r = await b.client.get(`/presentation/api/${ouverte}`);
    expect(r.status).toBe(404);
    expect(r.body.error).toBe("indisponible");
    expect((await a.client.get(`/presentation/api/${ouverte}`)).status).toBe(200);
    // La liste porte l'audience ; révoquée, l'audience ne change plus.
    const liste = (await a.client.get("/sandbox/presentations")).body.presentations as { jeton: string; audience: string }[];
    expect(liste.map((x) => x.audience).sort()).toEqual(["moi", "moi"]);
    // Publication antérieure à A17 (audience écrite par la migration, jamais choisie) : signalée comme reprise.
    await pool.query("UPDATE sandbox_presentations SET audience = 'organisations', audience_choisie_le = NULL WHERE jeton = $1", [jeton]);
    expect((await a.client.get("/sandbox/presentations")).body.presentations.find((x: { jeton: string }) => x.jeton === jeton)).toMatchObject({ audience: "organisations", audienceReprise: true });
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(200);
    expect((await a.client.post(`/sandbox/presentations/${jeton}/audience`).send({ audience: "moi" })).body.presentation).toMatchObject({ audience: "moi", audienceReprise: false });
    await a.client.post(`/sandbox/presentations/${ouverte}/revoquer`).send({});
    expect((await a.client.post(`/sandbox/presentations/${ouverte}/audience`).send({ audience: "organisations" })).status).toBe(404);
    expect((await b.client.get(`/presentation/api/${ouverte}`)).status).toBe(404);
  });

  it("une publication antérieure au choix n'ouvre que pour son auteur, qui la rouvre en un geste, au même lien", async () => {
    const a = await compte("pres-q@example.com");
    const b = await compte("pres-r@example.com");
    const org = (await a.client.post("/organizations").send({ name: "Atelier Q" })).body.organization.id as string;
    await adherer(org, b.id);
    const jeton = (await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, audience: "organisations" })).body.presentation.jeton as string;
    // État laissé par la migration : les défauts de la table, sans choix écrit.
    await pool.query("UPDATE sandbox_presentations SET audience = DEFAULT, audience_choisie_le = DEFAULT WHERE jeton = $1", [jeton]);
    expect((await a.client.get("/sandbox/presentations")).body.presentations).toMatchObject([{ jeton, audience: "moi", audienceReprise: true, revoqueLe: null }]);
    expect((await a.client.get(`/presentation/api/${jeton}`)).status).toBe(200);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    expect((await a.client.post(`/sandbox/presentations/${jeton}/audience`).send({ audience: "organisations" })).body.presentation).toMatchObject({ jeton, audience: "organisations", audienceReprise: false });
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(200);
  });

  it("dit qu'une présentation est montrée dans un projet, tant qu'elle l'est, quelle que soit son audience", async () => {
    const a = await compte("pres-p@example.com");
    const jeton = (await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null })).body.presentation.jeton as string;
    const contenus = `/projects/${(await a.client.post("/projects").send({ code: "PR.1", name: "Présentation" })).body.id}/contenus`;
    const dansProjet = async () => (await a.client.get("/sandbox/presentations")).body.presentations[0].dansProjet as boolean;
    expect(await dansProjet()).toBe(false);
    // Rattachée sans être montrée : encore privée.
    expect((await a.client.post(contenus).send({ genre: "presentation", cible: jeton })).status).toBe(204);
    expect(await dansProjet()).toBe(false);
    const lien = (await a.client.get(contenus)).body.contenus[0].id as string;
    expect((await a.client.put(`${contenus}/${lien}/montre`).send({ montre: true })).status).toBe(204);
    expect(await dansProjet()).toBe(true);
    expect((await a.client.post(`/sandbox/presentations/${jeton}/audience`).send({ audience: "moi" })).body.presentation).toMatchObject({ audience: "moi", dansProjet: true });
    expect((await a.client.put(`${contenus}/${lien}/montre`).send({ montre: false })).status).toBe(204);
    expect(await dansProjet()).toBe(false);
  });

  it("un membre lit la copie sans position, le propriétaire la sienne ; une copie impossible n'est ni ouverte ni lue", async () => {
    const a = await compte("pres-g@example.com");
    const b = await compte("pres-h@example.com");
    const org = (await a.client.post("/organizations").send({ name: "Atelier G" })).body.organization.id as string;
    await adherer(org, b.id);
    const envoyer = (o: Record<string, unknown>, audience: string) => a.client.post("/sandbox/presentations").send({ publication: publication(o), echeance: null, audience });
    const jeton = (await envoyer({}, "organisations")).body.presentation.jeton as string;
    const lue = async (c: typeof a) => (await c.client.get(`/presentation/api/${jeton}`)).body.publication as ReturnType<typeof publication>;
    const [sienne, montree] = [await lue(a), await lue(b)];
    expect(sienne).toEqual(attendue());
    expect(flottants(sienne.scenes.complete)).toContain(TERRAIN);
    // Ni emplacement (terrain), ni nord (direction du soleil) ; le bâtiment reste.
    expect(montree.soleil).toBeNull();
    expect(montree.nom).toBe("Maison exemple");
    for (const scene of [montree.scenes.complete, montree.scenes.allegee]) {
      expect(decomposerGlb(Buffer.from(scene, "base64")).json["meshes"]).toHaveLength(1);
      expect(flottants(scene)).not.toContain(TERRAIN);
    }
    // Copie impossible : refusée à la publication pour les organisations comme à l'ouverture, publiable pour soi.
    const illisible = { scenes: { complete: b64(120, 1), allegee: b64(60, 2) }, abords: undefined };
    const refus = await envoyer(illisible, "organisations");
    expect([refus.status, refus.body.error]).toEqual([409, "non_montrable"]);
    const pourSoi = (await envoyer(illisible, "moi")).body.presentation.jeton as string;
    const ouverture = await a.client.post(`/sandbox/presentations/${pourSoi}/audience`).send({ audience: "organisations" });
    expect([ouverture.status, ouverture.body.error]).toEqual([409, "non_montrable"]);
    // Audience reprise d'avant A17 : un membre n'en reçoit rien, le propriétaire la lit toujours.
    await pool.query("UPDATE sandbox_presentations SET audience = 'organisations', audience_choisie_le = NULL WHERE jeton = $1", [pourSoi]);
    const reprise = await b.client.get(`/presentation/api/${pourSoi}`);
    expect([reprise.status, reprise.body.error, reprise.body.publication]).toEqual([409, "non_montrable", undefined]);
    expect((await a.client.get(`/presentation/api/${pourSoi}`)).status).toBe(200);
  });

  it("X-360 : sans accord, le fichier servi hors du compte n'a ni terrain ni crédits ; l'accord se retire d'un lien envoyé", async () => {
    const a = await compte("pres-x@example.com");
    const b = await compte("pres-y@example.com");
    const org = (await a.client.post("/organizations").send({ name: "Atelier X" })).body.organization.id as string;
    await adherer(org, b.id);
    const credits = [{ role: "terrain", titre: "MNT d'essai", licence: null, attribution: null }];
    const envoyer = (abords: unknown) => a.client.post("/sandbox/presentations").send({ publication: publication({ abords }), echeance: null, audience: "organisations" });
    const p = await envoyer({ ...ABORDS, credits });
    expect(p.status).toBe(201);
    const jeton = p.body.presentation.jeton as string;
    expect(p.body.presentation.abords).toEqual({ accord: false });
    // Propriétaire : version avec abords et crédits tels que déclarés (absent = null).
    const sienne = (await a.client.get(`/presentation/api/${jeton}`)).body.publication;
    expect(flottants(sienne.scenes.complete)).toContain(TERRAIN);
    expect(sienne.abords.credits).toEqual(credits);
    const lireMembre = async () => {
      const r = await b.client.get(`/presentation/api/${jeton}`);
      expect(r.status).toBe(200);
      for (const scene of [r.body.publication.scenes.complete, r.body.publication.scenes.allegee]) expect(flottants(scene)).not.toContain(TERRAIN);
      expect(JSON.stringify(r.body)).not.toContain("MNT d'essai");
      expect(r.body.publication.abords).toBeUndefined();
    };
    await lireMembre();
    // Accord donné puis retiré sur le lien déjà envoyé : aucun droit sur la position relevé, le membre lit toujours sans.
    expect((await b.client.post(`/sandbox/presentations/${jeton}/abords`).send({ accord: true })).status).toBe(404);
    expect((await a.client.post(`/sandbox/presentations/${jeton}/abords`).send({ accord: "oui" })).status).toBe(400);
    expect((await a.client.post(`/sandbox/presentations/${jeton}/abords`).send({ accord: true })).body.presentation.abords).toEqual({ accord: true });
    await lireMembre();
    expect((await a.client.post(`/sandbox/presentations/${jeton}/abords`).send({ accord: false })).body.presentation.abords).toEqual({ accord: false });
    await lireMembre();
    // Seconde sûreté : « aucun contenu situé » faux, ou version sans abords qui en garde, refusés.
    expect((await envoyer({ ...ABORDS, aucunSitue: true, sans: null })).body.champs).toEqual(["publication.abords"]);
    expect((await envoyer({ ...ABORDS, sans: { complete: SCENES.complete, allegee: SCENES.allegee } })).body.champs).toEqual(["publication.abords"]);
    // Publication sans abords (comme avant X-360) : toujours lue hors du compte par le filtre sans position.
    const ancienne = (await envoyer(undefined)).body.presentation.jeton as string;
    expect((await a.client.get(`/presentation/api/${ancienne}`)).status).toBe(200);
    const lue = await b.client.get(`/presentation/api/${ancienne}`);
    expect(lue.status).toBe(200);
    for (const scene of [lue.body.publication.scenes.complete, lue.body.publication.scenes.allegee]) expect(flottants(scene)).not.toContain(TERRAIN);
    // Sans champ « abords », une scène qui porte une racine d'abords est refusée.
    const marquee = decomposerGlb(Buffer.from(SCENES.complete, "base64"));
    (marquee.json["nodes"] as { extras?: object }[])[0]!.extras = { fadi: { abords: true } };
    const refusee = await a.client.post("/sandbox/presentations").send({ publication: publication({ abords: undefined, scenes: { complete: enB64(glbDeScene(marquee as never)), allegee: SCENES.allegee } }), echeance: null });
    expect(refusee.body.champs).toEqual(["publication.abords"]);
  });

  it("champ fautif nommé, échéance, plafond des publications actives", async () => {
    const a = await compte("pres-d@example.com");
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication({ nom: "" }) })).body.champs).toEqual(["publication.nom"]);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication({ scenes: { complete: "%%", allegee: b64(3) } }) })).body.champs).toEqual(["publication.scenes"]);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2026-02-31" })).body.champs).toEqual(["echeance"]);
    const passe = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2020-01-01" });
    expect((await a.client.get(`/presentation/api/${passe.body.presentation.jeton}`)).status).toBe(404);
    const futur = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2099-12-31" });
    expect((await a.client.get(`/presentation/api/${futur.body.presentation.jeton}`)).status).toBe(200);
    // 50 actives au plus (une active déjà : 49 de plus, puis refus).
    for (let i = 0; i < 49; i++) expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null })).status).toBe(201);
    const refus = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null });
    expect(refus.status).toBe(409);
    expect(refus.body.error).toBe("limite");
    // Les révoquées et échues restent listées.
    const liste = (await a.client.get("/sandbox/presentations")).body.presentations as { jeton: string }[];
    expect(liste).toHaveLength(51);
  });
});
