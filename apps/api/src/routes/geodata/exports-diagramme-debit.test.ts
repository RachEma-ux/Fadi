/**
 * GDE-L05-R3 : débit des exports du diagramme limité par compte, sur la demande et sur la remise. Les appels portent
 * une demande refusée avant toute lecture (format inconnu, identifiant d'export invalide) : aucune base n'est lue.
 */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Aucune base : toute lecture échouerait. Les appels ci-dessous sont refusés avant (validation).
vi.mock("../../db/client.js", () => ({ pool: { query: vi.fn(), connect: vi.fn() }, db: {} }));

let base = "";
let fermer = () => {};

beforeAll(async () => {
  vi.stubEnv("GEODATA_EXPORT_DIAGRAMME_RATE_LIMIT", "3");
  vi.stubEnv("GEODATA_EXPORT_DIAGRAMME_FICHIER_RATE_LIMIT", "2");
  vi.resetModules();
  const { exportsDiagrammeRouter } = await import("./exports-diagramme.js");
  const serveur = express().use(express.json()).use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: req.get("X-Compte") ?? "a" };
    next();
  }).use(exportsDiagrammeRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  fermer = () => serveur.close();
});
afterAll(() => { fermer(); vi.unstubAllEnvs(); });

const demander = (compte: string) => fetch(`${base}/diagrammes/d1/1/exports`, {
  method: "POST", headers: { "Content-Type": "application/json", "X-Compte": compte }, body: JSON.stringify({ format: "png" }),
});
const remettre = (compte: string) => fetch(`${base}/diagrammes/exports/${encodeURIComponent("pas valide")}/fichier`, { headers: { "X-Compte": compte } });

describe("GDE-L05-R3 : débit des exports par compte", () => {
  it("demande : au-delà de la limite, 429 motivé pour ce compte seulement", async () => {
    for (let i = 0; i < 3; i++) expect((await demander("a")).status).toBe(400);
    const r = await demander("a");
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "trop_de_demandes", message: "Trop d'exports demandés : réessayez dans une minute." });
    expect((await demander("b")).status).toBe(400);
  });

  it("remise : limite propre, par compte", async () => {
    for (let i = 0; i < 2; i++) expect((await remettre("a")).status).toBe(404);
    expect((await remettre("a")).status).toBe(429);
    expect((await remettre("b")).status).toBe(404);
  });
});
