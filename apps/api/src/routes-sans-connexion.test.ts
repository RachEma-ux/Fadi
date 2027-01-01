/**
 * Relevé fermé des routes qui répondent sans compte connecté. Toutes les routes montées par `createApp` sont parcourues
 * et appelées sans session ; celles qui ne répondent pas 401 doivent figurer ici, avec leur raison. Une nouvelle route
 * sans connexion fait échouer cet essai : la protéger par `requireAuth`, ou l'inscrire ici. Si elle rend le contenu
 * d'un compte, elle suit l'état de ce compte, comme les liens de consultation.
 *
 * Base simulée (aucune requête n'aboutit) : seul le contrôle d'accès est observé, jamais le contenu des réponses.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Router } from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const requetes = vi.hoisted(() => [] as string[]);
vi.mock("./db/client.js", () => {
  const refuser = (sql?: unknown) => { if (typeof sql === "string") requetes.push(sql); return Promise.reject(new Error("aucune base dans ce test")); };
  const db: unknown = new Proxy(() => undefined, { get: () => db, apply: refuser });
  return { pool: { query: refuser, connect: refuser }, db };
});

/** Rend le contenu d'un compte à une personne sans compte : chaque lecture vérifie l'état du compte. */
const CONTENU_PARTAGE = [
  "GET /consultation/api/:jeton",
  "GET /consultation/api/:jeton/fuseau-solaire",
  "GET /consultation/api/:jeton/textures/:empreinte",
  "GET /consultation/api/:jeton/textures/:empreinte/derives/:fichier",
  "GET /consultation/api/:jeton/textures/:empreinte/original",
];
/** Condition que porte la première lecture de chacune. */
const COMPTE_ACTIF = "EXISTS (SELECT 1 FROM users u WHERE u.id = proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)";
/** Fiche d'une invitation, lue avec son jeton : suit l'état du compte qui invite (`inviterAccountActive`, app.test.ts). */
const INVITATION = ["POST /auth/invitations/lookup"];
/** Aucun contenu de compte. */
const SANS_CONTENU = [
  // État du service.
  "GET /health", "GET /version", "GET /version/donnees",
  // Entrée, activation et récupération d'un compte.
  "POST /auth/activate", "POST /auth/cancel-deletion", "POST /auth/forgot-password", "POST /auth/invitations/decline",
  "POST /auth/login", "POST /auth/login/mfa", "POST /auth/logout", "POST /auth/register",
  "POST /auth/reset-password", "POST /auth/verify-email/confirm",
  // Méthodes refusées (405) ; POST exige un jeton d'agent (401).
  "DELETE /mcp/planche", "DELETE /mcp/studio", "GET /mcp/planche", "GET /mcp/studio",
];
/** Réservé au rôle d'administration : même refus « introuvable » partout, avant toute lecture. */
const ADMINISTRATION = /^\/(?:admin|studio0[56]\/api\/decisions)(?:\/|$)/;
const ADMINISTRATION_REFUSEE = `404 ${JSON.stringify({ error: "not_found" })}`;
const VARIANTE = "/projects/:projectId/studio/studies/:studyId/variants/:variantId";
/** Montages sans routeur : `/admin` choisit lui-même le sien (parcouru à part) ; les autres ne font que préparer la requête. */
const MONTAGES_SANS_ROUTEUR = ["/admin", "/geodata/api/terrain", "/projects/:projectId", ...["comments", "illustrations", "modeles-externes", "observations"].map((n) => `${VARIANTE}/${n}`)];

interface Couche { route?: { path: string; methods: Record<string, boolean> } }
interface Montage { chemin: string; fonctions: unknown[] }
const estRouteur = (f: unknown): f is Router => typeof f === "function" && Array.isArray((f as { stack?: unknown }).stack);

let serveur: Server;
let racine = "";
const routes: { methode: string; chemin: string }[] = [];
const sansRouteur: string[] = [];
/** Limites de débit desserrées (toutes les routes sont appelées depuis la même adresse) et administration en service. */
const REGLAGES = { AUTH_RATE_LIMIT: "100000", API_RATE_LIMIT: "100000", FADI_ADMIN_ENABLED: "true" };
const precedents = Object.keys(REGLAGES).map((n) => [n, process.env[n]] as const);

beforeAll(async () => {
  Object.assign(process.env, REGLAGES);
  // Express 5 ne garde pas le chemin d'un montage : il est noté au moment de `use`.
  const montages = new WeakMap<object, Montage[]>();
  let prototype = express.Router() as unknown as { use: (...a: unknown[]) => unknown };
  while (!Object.hasOwn(prototype, "use")) prototype = Object.getPrototypeOf(prototype) as typeof prototype;
  const use = prototype.use;
  prototype.use = function (this: object, ...a: unknown[]) {
    const chemin = typeof a[0] === "string" ? a[0] : "";
    montages.set(this, [...(montages.get(this) ?? []), { chemin, fonctions: a.flat() }]);
    return use.apply(this, a);
  };
  try {
    const { createApp } = await import("./app.js");
    const { adminRouter } = await import("./routes/admin/index.js");
    const app = createApp();
    const parcourir = (r: Router, prefixe: string) => {
      for (const c of r.stack as unknown as Couche[])
        if (c.route) for (const m of Object.keys(c.route.methods)) routes.push({ methode: m.toUpperCase(), chemin: (prefixe + c.route.path).replace(/(.)\/$/, "$1") });
      // `app.use(chemin, a, b)` enregistre un montage par fonction : on regroupe par chemin.
      const chemins = new Set<string>(), avecRouteur = new Set<string>();
      for (const { chemin: brut, fonctions } of montages.get(r) ?? []) {
        const chemin = brut === "/" ? "" : brut;
        chemins.add(chemin);
        for (const f of fonctions.filter(estRouteur)) { avecRouteur.add(chemin); parcourir(f, prefixe + chemin); }
      }
      for (const chemin of chemins) if (chemin && !avecRouteur.has(chemin)) sansRouteur.push(prefixe + chemin);
    };
    parcourir(app.router as unknown as Router, "");
    parcourir(adminRouter, "/admin");
    serveur = createServer(app);
  } finally {
    prototype.use = use;
  }
  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  racine = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
}, 60_000);
afterAll(async () => {
  for (const [n, v] of precedents) if (v === undefined) delete process.env[n]; else process.env[n] = v;
  await new Promise<void>((ok) => { serveur.close(() => ok()); });
});

describe("Routes sans connexion", () => {
  it("le relevé des routes ouvertes correspond exactement au relevé déclaré", async () => {
    expect(routes.length).toBeGreaterThan(500);
    const ouvertes = new Set<string>();
    const administration = new Map<string, string[]>();
    for (const { methode, chemin } of routes) {
      // Un paramètre bien formé : un refus de forme ne doit pas passer pour un contrôle d'accès.
      const adresse = chemin.replace(/\{([^}]*)\}/g, "").replace(/[:*][A-Za-z_]+/g, "x".repeat(32));
      const r = await fetch(racine + adresse, { method: methode, headers: { "Content-Type": "application/json" }, ...(methode === "GET" || methode === "HEAD" ? {} : { body: "{}" }) });
      const corps = await r.text();
      expect(r.status, `${methode} ${chemin} : limite de débit atteinte, contrôle d'accès non observé`).not.toBe(429);
      if (ADMINISTRATION.test(chemin)) { const vu = `${r.status} ${corps}`; administration.set(vu, [...(administration.get(vu) ?? []), `${methode} ${chemin}`]); }
      else if (r.status !== 401) ouvertes.add(`${methode} ${chemin}`);
    }
    expect([...ouvertes].sort()).toEqual([...CONTENU_PARTAGE, ...INVITATION, ...SANS_CONTENU].sort());
    expect([...administration.keys()]).toEqual([ADMINISTRATION_REFUSEE]);
  }, 60_000);

  it.each(CONTENU_PARTAGE)("%s vérifie d'abord l'état du compte", async (route) => {
    const adresse = route.slice(4).replace(":jeton", "x".repeat(32)).replace(":empreinte", "a".repeat(64)).replace(":fichier", "1k.webp").replace(/fuseau-solaire$/, "$&?annee=2026");
    requetes.length = 0;
    await fetch(racine + adresse).then((r) => r.arrayBuffer());
    expect(requetes).toHaveLength(1);
    expect(requetes[0]).toContain(COMPTE_ACTIF);
  });

  it("aucun montage n'échappe au parcours", () => {
    expect([...new Set(sansRouteur)].sort()).toEqual(MONTAGES_SANS_ROUTEUR);
  });
});
