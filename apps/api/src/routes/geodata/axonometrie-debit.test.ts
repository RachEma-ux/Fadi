/**
 * R1-059 : lecture 3D d'un diagramme limitée par compte. Un usage normal passe : la vue 3D n'est lue qu'à l'ouverture, tourner
 * et zoomer n'appellent rien (recette gde-reperes-3d.mjs). Les appels portent un numéro de révision invalide, refusé sans base.
 */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ query: vi.fn(async () => ({ rows: [{ id: "espace" }] })), release: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: { query: client.query, connect: async () => client }, db: {} }));

let base = "";
let fermer = () => {};
beforeAll(async () => {
  const { diagrammesRouter } = await import("./diagrammes.js");
  const serveur = express().use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: req.get("X-Compte") ?? "a" };
    next();
  }).use(diagrammesRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  fermer = () => serveur.close();
});
afterAll(() => fermer());

const ouvrir = (compte: string) => fetch(`${base}/diagrammes/d1/0/axonometrie`, { headers: { "X-Compte": compte } });

it("laisse passer soixante ouvertures par minute, refuse la suivante avec son motif, pour ce compte seulement", async () => {
  for (let i = 0; i < 60; i++) expect((await ouvrir("a")).status).not.toBe(429);
  const r = await ouvrir("a");
  expect(r.status).toBe(429);
  expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(await r.json()).toEqual({ error: "trop_de_demandes", message: "Trop d'ouvertures de la vue 3D : réessayez dans une minute." });
  expect((await ouvrir("b")).status).not.toBe(429);
});

it("garde soixante quand le réglage est vide, nul ou illisible : la limite ne disparaît jamais", async () => {
  const { limiteReglee } = await import("../../lib/geodata/debit-compte.js");
  for (const valeur of [undefined, "", "  ", "0", "-3", "2.5", "soixante", "Infinity"]) expect(limiteReglee(valeur, 60), String(valeur)).toBe(60);
  expect(limiteReglee("90", 60)).toBe(90);
});
