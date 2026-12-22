import http from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPS_LEGER, corpsPlanche } from "./corps-planche.js";

const LIMITE = CORPS_LEGER + 1024 * 1024;
let serveur: http.Server, adresse = "", ensemble = 0, plusHaut = 0;
beforeAll(async () => {
  const app = express();
  app.post("/", corpsPlanche(() => LIMITE), async (req, res) => {
    const lourd = typeof req.body.modele === "string" && req.body.modele.length > CORPS_LEGER;
    if (lourd) plusHaut = Math.max(plusHaut, ++ensemble);
    await new Promise((f) => setTimeout(f, 40));
    if (lourd) ensemble--;
    res.json({ octets: req.body.modele.length });
  });
  app.use((err: { type?: string }, _q: express.Request, res: express.Response, _n: express.NextFunction) => void res.status(err.type === "entity.too.large" ? 413 : err.type === "entity.parse.failed" ? 400 : 500).end());
  serveur = app.listen(0);
  await new Promise((f) => serveur.once("listening", f));
  adresse = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/`;
});
afterAll(() => new Promise((f) => serveur.close(f)));

const corps = (n: number) => JSON.stringify({ modele: "é".repeat(n / 2) });
const envoyer = (body: string | Buffer, tetes: Record<string, string> = {}) => fetch(adresse, { method: "POST", headers: { "Content-Type": "application/json", ...tetes }, body: body as string });

describe("corps d'une demande qui porte un dessin", () => {
  it("léger ou lourd, lu entier ; au-delà de la limite, refusé", async () => {
    expect(await (await envoyer(corps(1000))).json()).toEqual({ octets: 500 });
    expect(await (await envoyer(corps(LIMITE - 100))).json()).toEqual({ octets: LIMITE / 2 - 50 });
    expect((await envoyer(corps(LIMITE + 100))).status).toBe(413);
  });
  it("compressé : même contenu ; la limite porte sur le contenu décompressé", async () => {
    const gz = { "Content-Encoding": "gzip" };
    expect(await (await envoyer(gzipSync(corps(LIMITE - 100)), gz)).json()).toEqual({ octets: LIMITE / 2 - 50 });
    expect(await (await envoyer(gzipSync(corps(1000)), gz)).json()).toEqual({ octets: 500 });
    expect((await envoyer(gzipSync(corps(20 * LIMITE)), gz)).status).toBe(413);
  });
  it("illisible : 400, et la place est rendue", async () => {
    expect((await envoyer("{".repeat(CORPS_LEGER + 10))).status).toBe(400);
    expect((await envoyer(`"${"x".repeat(CORPS_LEGER + 10)}"`)).status).toBe(400);
    expect((await envoyer(gzipSync("{"), { "Content-Encoding": "gzip" })).status).toBe(400);
    expect((await envoyer(corps(LIMITE - 100))).status).toBe(200);
  });
  it("des dessins lourds se traitent un à la fois, un léger n'attend pas", async () => {
    plusHaut = 0;
    const tous = Array.from({ length: 4 }, () => envoyer(JSON.stringify({ modele: "x".repeat(CORPS_LEGER + 10) })));
    expect((await envoyer(corps(10))).status).toBe(200);
    expect((await Promise.all(tous)).map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(plusHaut).toBe(1);
  });
  it("un envoi coupé rend la place au suivant", async () => {
    const texte = corps(LIMITE - 100);
    const coupe = new AbortController();
    const premier = fetch(adresse, { method: "POST", headers: { "Content-Type": "application/json" }, body: texte, signal: coupe.signal }).catch(() => null);
    setTimeout(() => coupe.abort(), 15);
    await premier;
    expect((await envoyer(texte)).status).toBe(200);
  });
});
