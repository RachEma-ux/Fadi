/** E79 : une lecture à une position lit le corps d'un POST ; rien de la position ne passe par l'adresse ni par les paramètres. */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const query = vi.fn(async (_sql: string, _valeurs?: unknown[]) => ({ rows: [] }));
vi.mock("../../db/client.js", () => ({ pool: { query, connect: vi.fn() }, db: {} }));
const { lectureAPosition, parametresLecture } = await import("../../lib/geodata/nombre-demande.js");
const { territoiresRouter } = await import("./territoires.js");

let base = "";
let fermer = () => {};
beforeAll(async () => {
  const routeur = express.Router();
  lectureAPosition(routeur, "/essai", (req, res) => void res.json(parametresLecture(req)));
  const serveur = express().use(express.json(), routeur, territoiresRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  fermer = () => serveur.close();
});
afterAll(() => fermer());
beforeEach(() => void query.mockClear());
const envoyer = (chemin: string, corps: unknown) => fetch(base + chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

it("POST : le corps seul est lu, une forme inattendue y est absente ; GET reste servi", async () => {
  expect(await (await envoyer("/essai?lon=1", { lon: 7.5, lat: "46", autre: null, liste: [1], objet: {} })).json()).toEqual({ lon: "7.5", lat: "46" });
  expect(await (await envoyer("/essai?lon=1", [7, 46])).json()).toEqual({});
  expect(await (await fetch(base + "/essai?lon=1")).json()).toEqual({ lon: "1" });
});

it("territoire au point : la position du corps arrive à la base ; sans position, refus avant toute lecture", async () => {
  expect((await envoyer("/territoires/point?lon=7&lat=46", {})).status).toBe(400);
  expect((await envoyer("/territoires/point", { lon: 181, lat: 46 })).status).toBe(400);
  expect(query).not.toHaveBeenCalled();
  expect((await envoyer("/territoires/point", { lon: 7.123, lat: 46.456 })).status).toBeLessThan(500);
  expect(JSON.stringify(query.mock.calls)).toContain("7.123");
});
