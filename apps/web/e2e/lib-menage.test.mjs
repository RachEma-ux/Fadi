import test from "node:test";
import assert from "node:assert/strict";
import { adresseReservee, retirerProjetsDuPassage } from "./lib-menage.mjs";

const DEBUT = Date.parse("2026-12-25T13:00:00Z");
const PENDANT = "2026-12-25T13:00:05Z", AVANT = "2026-12-25T12:59:59Z";

/** Faux serveur : deux comptes, un projet chacun ; note chaque suppression demandée. */
function serveur({ profil = {}, projets, details = {}, suppression = 204, connexion = 200 } = {}) {
  const demandes = [], lignes = [];
  const siens = projets ?? [{ id: "a1", createdAt: PENDANT }, { id: "a2", createdAt: PENDANT }];
  const proprietaire = { a1: "moi", a2: "moi", autre: "quelqu-un", ...details };
  const appel = async (method, path) => {
    if (path === "/auth/login") return { status: connexion, body: null };
    if (path === "/auth/me/export") return { status: 200, body: { profile: { id: "moi", email: "essai-1@example.com", createdAt: PENDANT, ...profil }, projectsOwned: siens } };
    const id = path.replace("/projects/", "");
    if (method === "GET") return { status: 200, body: { id, ownerId: proprietaire[id] } };
    demandes.push(id);
    if (suppression instanceof Error) throw suppression;
    return { status: suppression, body: null };
  };
  const lancer = (plus = {}) => retirerProjetsDuPassage({ base: "http://essai", email: "essai-1@example.com", password: "x", debut: DEBUT, appel, dire: (l) => lignes.push(l), ...plus });
  return { lancer, demandes, lignes };
}

test("les projets du compte de ce passage sont supprimés", async () => {
  const s = serveur();
  assert.deepEqual(await s.lancer(), { supprimes: 2, restants: 0, raison: null });
  assert.deepEqual(s.demandes, ["a1", "a2"]);
});

test("un projet d'un autre compte n'est jamais touché, même s'il figure dans la liste", async () => {
  const s = serveur({ projets: [{ id: "a1", createdAt: PENDANT }, { id: "autre", createdAt: PENDANT }] });
  const r = await s.lancer();
  assert.deepEqual(s.demandes, ["a1"]);
  assert.equal(r.restants, 1);
  assert.match(s.lignes[0], /^⚠ ménage : .*propriétaire non confirmé/);
});

for (const [nom, options, plus, motif] of [
  ["adresse réelle", {}, { email: "personne@fadi.ma" }, /hors domaine réservé/],
  ["début inconnu", {}, { debut: undefined }, /début du passage inconnu/],
  ["compte d'un passage plus ancien", { profil: { createdAt: AVANT } }, {}, /antérieur à ce passage/],
  ["date du compte illisible", { profil: { createdAt: null } }, {}, /antérieur à ce passage/],
  ["session d'un autre compte", { profil: { email: "essai-2@example.com" } }, {}, /différent du compte d'essai/],
  ["connexion refusée", { connexion: 401 }, {}, /non ouvert \(401\)/],
]) test(`${nom} : rien n'est supprimé, et c'est dit`, async () => {
  const s = serveur(options), r = await s.lancer(plus);
  assert.deepEqual(s.demandes, []);
  assert.equal(r.supprimes, 0);
  assert.match(s.lignes[0], /^⚠ ménage : .*rien n'est supprimé$/);
  assert.match(r.raison, motif);
});

test("projet plus ancien que le passage : gardé et dit", async () => {
  const s = serveur({ projets: [{ id: "a1", createdAt: AVANT }] });
  assert.equal((await s.lancer()).restants, 1);
  assert.deepEqual(s.demandes, []);
});

test("suppression refusée ou serveur injoignable : signalé, sans erreur levée", async () => {
  assert.match((await serveur({ suppression: 409 }).lancer()).raison, /2 projet\(s\) non supprimé\(s\) sur 2 : suppression refusée \(409\)/);
  assert.match((await serveur({ suppression: new Error("coupé") }).lancer()).raison, /interrompu après 0 suppression\(s\) : coupé/);
});

test("adresses réservées : domaines et sous-domaines, jamais un domaine qui leur ressemble", () => {
  for (const oui of ["a@example.com", "a@b.example.org", "a@x.test", "a@invalid", "A@EXAMPLE.NET"]) assert.ok(adresseReservee(oui), oui);
  for (const non of ["a@example.com.ma", "a@monexample.com", "a@test.ma", "a@protest", "a@example.co", "@example.com", "", undefined, "a@fadi.ma"]) assert.ok(!adresseReservee(non), String(non));
});
