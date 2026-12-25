import express from "express";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sha256Hex } from "../lib/security/tokens.js";
import { EN_TETE_COMPTE, refuserEnvoiAutreCompte } from "./compte-des-envois.js";

/** Le compte de la session, tel que `attachUser` l'a lu ; aucun essai ici n'ouvre de base. */
let session: string | null = "b";
let ecritures = 0;
const app = express();
app.use((req, _res, next) => { if (session) req.user = { id: session } as NonNullable<typeof req.user>; next(); });
app.use(refuserEnvoiAutreCompte);
app.use((_req, res) => { ecritures += 1; res.json({ ok: true }); });
const serveur = createServer(app);
let base = "";
beforeAll(async () => { await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`; });
afterAll(() => new Promise<void>((r) => serveur.close(() => r())));

async function envoyer(methode: string, chemin: string, entetes: Record<string, string> = {}) {
  ecritures = 0;
  // `Sec-Fetch-Site` : posé par tout navigateur ; un autre client ne l'envoie pas (`page: "non"`).
  const { page, ...reste } = entetes;
  const { request } = await import("node:http");
  return new Promise<{ status: number; error: string | undefined; autre: string | undefined; ecritures: number }>((ok, ko) => {
    const r = request(base + chemin, { method: methode, headers: { ...(page === "non" ? {} : { "Sec-Fetch-Site": "same-origin" }), ...reste } }, (rep) => {
      let t = "";
      rep.on("data", (d) => { t += String(d); });
      rep.on("end", () => ok({ status: rep.statusCode!, error: t ? (JSON.parse(t) as { error?: string }).error : undefined, autre: rep.headers["x-fadi-compte"] as string | undefined, ecritures }));
    });
    r.on("error", ko);
    r.end();
  });
}

describe("Une écriture commencée sous un compte n'est jamais faite sous un autre", () => {
  it.each(["/sandbox/planches/p", "/projects/p/atelier/commandes", "/studio05/api/studies", "/geodata/api/zones", "/com/messages", "/auth/me", "/auth/me/sessions", "/AUTH/me/password"])("%s : autre compte ou « aucun », refusé avant d'écrire", async (chemin) => {
    session = "b";
    for (const dit of [sha256Hex("a"), "aucun", ""])
      for (const m of ["POST", "PUT", "PATCH", "DELETE"])
        expect(await envoyer(m, chemin, { [EN_TETE_COMPTE]: dit })).toEqual({ status: 409, error: "compte_change", autre: "autre", ecritures: 0 });
    expect(await envoyer("PUT", chemin, { [EN_TETE_COMPTE]: sha256Hex("b") })).toMatchObject({ status: 200, ecritures: 1 });
  });

  it("page ancienne, qui ne dit pas son compte : refusée partout avant d'écrire, sans passer pour un conflit hors de la Planche", async () => {
    session = "b";
    for (const chemin of ["/sandbox/planches/p", "/sandbox/planches", "/Sandbox/Planches/p", "/sandbox/planches/p/versions"])
      expect(await envoyer("PUT", chemin)).toMatchObject({ status: 409, error: "page_ancienne", ecritures: 0 });
    for (const chemin of ["/projects/p", "/projects/p/atelier/commandes", "/projects/p/parcels/x", "/geodata/api/zones", "/com/messages", "/auth/me"])
      for (const m of ["POST", "PUT", "PATCH", "DELETE"])
        expect(await envoyer(m, chemin)).toMatchObject({ status: 428, error: "page_ancienne", autre: undefined, ecritures: 0 });
    // Page à jour qui n'affiche pas encore de compte : acceptée, sauf pour la Planche.
    expect(await envoyer("POST", "/projects/p", { [EN_TETE_COMPTE]: "inconnu" })).toMatchObject({ status: 200, ecritures: 1 });
    expect(await envoyer("PUT", "/sandbox/planches/p", { [EN_TETE_COMPTE]: "inconnu" })).toMatchObject({ status: 409, error: "page_ancienne", ecritures: 0 });
    // Un autre client qu'une page (script, agent) n'a pas d'onglet à confondre.
    expect(await envoyer("PUT", "/projects/p", { page: "non" })).toMatchObject({ status: 200 });
    // Ni lecture ni connexion.
    expect(await envoyer("GET", "/projects/p")).toMatchObject({ status: 200 });
    expect(await envoyer("POST", "/auth/login")).toMatchObject({ status: 200 });
    expect(await envoyer("PUT", "/sandbox/planches/p", { page: "non" })).toMatchObject({ status: 200 });
  });

  it("lecture, connexion et requête sans session : rien ne change", async () => {
    session = "b";
    expect((await envoyer("GET", "/sandbox/planches/p", { [EN_TETE_COMPTE]: sha256Hex("a") })).status).toBe(200);
    expect((await envoyer("POST", "/auth/login", { [EN_TETE_COMPTE]: sha256Hex("a") })).status).toBe(200);
    session = null;
    // Sans session de navigateur : agents (jeton), lien de consultation, inscription, invitation reçue.
    for (const chemin of ["/mcp/planche", "/mcp/studio", "/sandbox/planches/p", "/auth/register"])
      expect(await envoyer("POST", chemin, { page: "non", Authorization: "Bearer jeton" })).toMatchObject({ status: 200, ecritures: 1 });
    expect((await envoyer("PUT", "/sandbox/planches/p", { [EN_TETE_COMPTE]: sha256Hex("a") })).status).toBe(200);
  });
});
