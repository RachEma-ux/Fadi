/**
 * Recette « émission et diffusion d'un paquet » sur l'API réelle (cas 4, C5) : trois comptes, une base jetable, aucune
 * réponse simulée. L'écran est vérifié par planche-c3-c5-emission.mjs et planche-c3-c5-diffusion.mjs.
 *
 * Jalon enregistré, paquet déposé et relu à l'octet, trois signatures dans l'ordre, diffusion à une personne, archive
 * téléchargée par elle seule, révocation, puis départ du projet et retour.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log DATABASE_URL=… NODE_OPTIONS=--import=tsx node apps/web/e2e/planche-c3-c5-serveur.mjs
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { request } from "playwright";
import pg from "pg";
import { creerFeuille, modeleVide, poserJalon, poserRevision, preparerEmissionC5, registreCompte, registreVide } from "@parcours/sandbox-planche-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { partagerEnBase } from "./lib-partage-sql.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const URL_BASE = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://parcours:parcours@localhost:5432/parcours";
if (!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(new URL(URL_BASE).hostname)) throw new Error("planche-c3-c5-serveur : base jetable locale exigée");
const sql = new pg.Client({ connectionString: URL_BASE });
await sql.connect();
const T = Date.now();
const contextes = [];

async function compte(nom) {
  const contexte = await request.newContext();
  contextes.push(contexte);
  const r = await inscrireAvecContexte(contexte, BASE, { email: `emission-${nom}-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: nom });
  assert.equal(r.status, 201, JSON.stringify(r));
  const appel = async (methode, chemin, data, headers = {}) => {
    const x = await contexte.fetch(BASE + chemin, { method: methode, headers: { origin: BASE, ...headers }, ...(data === undefined ? {} : { data }) });
    const octets = await x.body();
    let body = null;
    try { body = JSON.parse(octets.toString()); } catch { /* archive */ }
    return { status: x.status(), body, octets };
  };
  return { id: r.body.id, appel };
}
/** Réponse attendue : son statut, puis son motif s'il est donné. */
const attendre = async (promesse, status, motif) => {
  const r = await promesse;
  assert.equal(r.status, status, JSON.stringify(r.body));
  if (motif) assert.equal(r.body?.error, motif);
  return r;
};

try {
  const [auteur, destinataire, collegue] = [await compte("auteur"), await compte("destinataire"), await compte("collegue")];
  const projet = (await attendre(auteur.appel("POST", "/projects", { code: `P.C5-${T}`, name: "Émission" }), 201)).body.id;
  for (const p of [destinataire, collegue]) await partagerEnBase(sql, projet, p.id, "editeur", auteur.id);

  // --- Jalon : le dessin a déjà changé quand le paquet part ---------------------------------------------------------------
  const feuille = creerFeuille(modeleVide(), { numero: "A101", nom: "Plan initial" });
  assert.ok(feuille.ok);
  const modele = poserRevision(feuille.modele, { indice: "A", statut: "Partagé" }).modele;
  const date = "2026-12-20T09:10:00.000Z";
  const j = poserJalon(registreVide(), modele, { id: "j1", nom: "Premier", date });
  await attendre(auteur.appel("PUT", "/sandbox/planches/p1", { nom: "Plan", modele: poserRevision(modele, { indice: "B", statut: "Brouillon" }).modele, versionBase: 0, operations: [] }), 200);
  await attendre(auteur.appel("PUT", "/sandbox/planches/p1/versions", { infos: { altitudeRef: null }, registre: registreCompte(j.registre) }), 200);
  await attendre(auteur.appel("PUT", "/sandbox/planches/p1/jalons/j1", { contenu: j.contenu }), 201);

  // --- Dépôt : mêmes octets que ceux que le serveur refait ----------------------------------------------------------------
  const options = { date, sorties: ["pdf", "dxf"], jeu: "Jeu", destinataire: "", schema: "IFC4", georef: false };
  const lot = preparerEmissionC5(j.jalon, modele, options);
  assert.ok(lot.ok);
  const preuves = { manifeste: lot.lot.empreinteManifeste, sha256: lot.sha256 };
  const archive = Buffer.from(lot.lot.octets);
  const demande = { ...options, ...preuves, planche: "p1", jalon: "j1", indice: "A", empreinte: j.jalon.empreinte };
  const url = `/sandbox/planches/emissions/projets/${projet}`;
  const deposer = (infos, octets = archive) => auteur.appel("POST", url, octets, { "Content-Type": "application/zip", "X-Fadi-Emission": encodeURIComponent(JSON.stringify(infos)) });
  const abime = Buffer.from(archive);
  abime[abime.length >> 1] ^= 1;
  await attendre(deposer(demande, abime), 409, "empreinte");
  await attendre(deposer({ ...demande, sha256: createHash("sha256").update(abime).digest("hex") }, abime), 409, "empreinte");
  const piece = `${url}/${(await attendre(deposer(demande), 200)).body.id}`;
  console.log("✓ paquet déposé ; un octet changé est refusé");

  // --- Trois signatures, dans l'ordre -------------------------------------------------------------------------------------
  const signer = (qui, etape) => qui.appel("POST", `${piece}/decisions`, { ...preuves, etape, accord: true });
  await attendre(signer(auteur, "publier"), 409, "decision");
  await attendre(signer(destinataire, "verifier"), 403, "droits");
  const diffusion = (qui, operation) => qui.appel("POST", `${piece}/diffusion`, { ...preuves, operation });
  await attendre(signer(auteur, "verifier"), 200);
  await attendre(signer(auteur, "approuver"), 200);
  await attendre(diffusion(auteur, { action: "diffuser", comptes: [destinataire.id] }), 403);
  await attendre(signer(auteur, "publier"), 200);
  const lue = (await attendre(auteur.appel("GET", url), 200)).body.pieces[0];
  assert.deepEqual(lue.valides, { verifier: true, approuver: true, publier: true });
  assert.ok(lue.decisions.every((d) => d.deposant && d.auteur === auteur.id));
  console.log("✓ vérifié, approuvé, publié ; rien ne se diffuse avant");

  // --- Diffusion à une personne ---------------------------------------------------------------------------------------------
  const lire = (qui) => qui.appel("GET", `${piece}/archive`);
  await attendre(lire(destinataire), 403, "diffusion");
  await attendre(diffusion(auteur, { action: "diffuser", comptes: [destinataire.id] }), 200);
  assert.ok((await attendre(lire(destinataire), 200)).octets.equals(archive));
  await attendre(lire(collegue), 403, "diffusion");
  const suivi = (await attendre(diffusion(destinataire, { action: "suivi" }), 200)).body.acces;
  assert.equal(suivi.length, 1);
  assert.equal(suivi[0].lectures, 1);
  await attendre(diffusion(destinataire, { action: "revoquer", acces: suivi[0].id }), 403);
  await attendre(diffusion(auteur, { action: "revoquer", acces: suivi[0].id }), 200);
  await attendre(lire(destinataire), 410, "revoquee");
  console.log("✓ archive lue à l'identique par son destinataire seul, puis révoquée");

  // --- Départ du projet, puis retour : l'ancienne diffusion ne revient pas -----------------------------------------------
  await attendre(diffusion(auteur, { action: "diffuser", comptes: [destinataire.id] }), 200);
  await attendre(auteur.appel("DELETE", `/projects/${projet}/members/${destinataire.id}`), 204);
  await attendre(lire(destinataire), 404);
  await partagerEnBase(sql, projet, destinataire.id, "editeur", auteur.id);
  await attendre(lire(destinataire), 410, "revoquee");
  console.log("✓ membre parti puis revenu : l'ancienne diffusion reste fermée");
  console.log("Recette de l'émission sur l'API réelle : tout est vert.");
} finally {
  for (const c of contextes) await c.dispose();
  await sql.end();
}
