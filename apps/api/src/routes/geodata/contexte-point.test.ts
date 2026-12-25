import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const query = vi.fn(async () => ({ rows: [] }));
vi.mock("../../db/client.js", () => ({ pool: { query, connect: vi.fn() }, db: {} }));
const { contextePointRouter } = await import("./contexte-point.js");

let base = "";
let fermer = () => {};
beforeAll(async () => {
  const serveur = express().use(express.json(), contextePointRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/contexte-point`;
  fermer = () => serveur.close();
});
afterAll(() => fermer());
const envoyer = (corps: unknown) => fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

it("B3 : refuse un point invalide avant toute lecture, sans le répéter", async () => {
  for (const corps of [{}, { lon: 181, lat: 0 }, { lon: 0, lat: -91 }, { lon: "7.123", lat: 0 }, { lon: 7.123, lat: 46, autre: 1 }]) {
    const r = await envoyer(corps);
    expect(r.status).toBe(400);
    expect(await r.text()).not.toContain("7.123");
  }
  expect(query).not.toHaveBeenCalled();
});

it("B3 : base vide, tout est « non évalué » ; la position n'est lisible que dans le corps de la demande", async () => {
  const r = await envoyer({ lon: 7.123, lat: 46.456 });
  expect(r.status).toBe(200);
  const texte = await r.text();
  expect(Object.values(JSON.parse(texte) as Record<string, { etat: string }>).map((l) => l.etat)).toEqual(Array(6).fill("non-evaluee"));
  expect(texte + JSON.stringify(query.mock.calls)).not.toMatch(/7\.123|46\.456/);
  // Aucune forme lisible par l'adresse : une position en paramètre finirait dans les journaux d'accès.
  expect((await fetch(`${base}?lon=7&lat=46`)).status).toBe(404);
});
