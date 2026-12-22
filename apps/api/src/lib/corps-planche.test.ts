import http from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ATTENTE_PAR_COMPTE, CORPS_LEGER, corpsPlanche, OCTETS_ENSEMBLE } from "./corps-planche.js";
import { DessinOccupe } from "./dessin-a-part.js";

const LIMITE = CORPS_LEGER + 1024 * 1024;
let serveur: http.Server, adresse = "", ensemble = 0, plusHaut = 0;
beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => { req.user = { id: req.header("x-compte") ?? "a" } as never; next(); });
  app.post("/", corpsPlanche(() => LIMITE), async (req, res) => {
    // Un corps lourd reste en octets : la route le confie au lecteur à part.
    const lourd = Buffer.isBuffer(req.body);
    const recu = (lourd ? JSON.parse(req.body.toString("utf8")) : req.body) as { modele: string };
    if (lourd) plusHaut = Math.max(plusHaut, ++ensemble);
    await new Promise((f) => setTimeout(f, 40));
    if (lourd) ensemble--;
    res.json({ octets: recu.modele.length, lourd });
  });
  app.use((err: { type?: string }, _q: express.Request, res: express.Response, _n: express.NextFunction) => void res.status(err instanceof DessinOccupe ? 503 : err.type === "entity.too.large" ? 413 : err.type === "entity.parse.failed" ? 400 : err.type === "encoding.unsupported" ? 415 : 500).end());
  serveur = app.listen(0);
  await new Promise((f) => serveur.once("listening", f));
  adresse = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/`;
});
afterAll(() => new Promise((f) => serveur.close(f)));

const corps = (n: number) => JSON.stringify({ modele: "é".repeat(n / 2) });
const envoyer = (body: string | Buffer, tetes: Record<string, string> = {}) => fetch(adresse, { method: "POST", headers: { "Content-Type": "application/json", ...tetes }, body: body as string });

/** Demande lourde annoncée puis laissée muette : ce que le serveur répond sans avoir rien reçu. */
const annoncer = (compte: string, octets: number | "inconnu", tetes: Record<string, string> = {}) => {
  const req = http.request(adresse, { method: "POST", headers: { "Content-Type": "application/json", "x-compte": compte, ...tetes, ...(octets === "inconnu" ? { "Transfer-Encoding": "chunked" } : { "Content-Length": octets }) } });
  req.on("error", () => undefined);
  const statut = new Promise<number>((f) => req.once("response", (r) => { r.resume(); f(r.statusCode!); }));
  req.flushHeaders();
  return { statut, fermer: () => req.destroy() };
};
const pause = (ms: number) => new Promise((f) => setTimeout(f, ms));

describe("corps d'une demande qui porte un dessin", () => {
  it("léger ou lourd, reçu entier ; au-delà de la limite, refusé", async () => {
    expect(await (await envoyer(corps(1000))).json()).toEqual({ octets: 500, lourd: false });
    expect(await (await envoyer(corps(LIMITE - 100))).json()).toEqual({ octets: LIMITE / 2 - 50, lourd: true });
    expect((await envoyer(corps(LIMITE + 100))).status).toBe(413);
  });
  it("compressé : même contenu ; la limite porte sur le contenu décompressé", async () => {
    const gz = { "Content-Encoding": "gzip" };
    expect(await (await envoyer(gzipSync(corps(LIMITE - 100)), gz)).json()).toEqual({ octets: LIMITE / 2 - 50, lourd: true });
    expect(await (await envoyer(gzipSync(corps(1000)), gz)).json()).toEqual({ octets: 500, lourd: false });
    expect((await envoyer(gzipSync(corps(20 * LIMITE)), gz)).status).toBe(413);
    expect((await envoyer(gzipSync("{"), gz)).status).toBe(400);
    expect((await envoyer(gzipSync("3"), gz)).status).toBe(400);
    expect((await envoyer("pas du gzip", gz)).status).toBe(400);
    expect((await envoyer(corps(10), { "Content-Encoding": "br" })).status).toBe(415);
  });
  it("les dessins lourds de plusieurs comptes se traitent un à la fois, un léger n'attend pas", async () => {
    plusHaut = 0;
    const tous = Array.from({ length: 4 }, (_, i) => envoyer(corps(LIMITE - 100), { "x-compte": `c${i}` }));
    expect((await envoyer(corps(10))).status).toBe(200);
    expect((await Promise.all(tous)).map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(plusHaut).toBe(1);
  });
  it("un compte : une demande lourde à la fois, deux en attente, la suivante refusée sans être reçue", async () => {
    const muettes = [annoncer("b", LIMITE)];
    await pause(30);
    for (let i = 0; i < ATTENTE_PAR_COMPTE; i++) muettes.push(annoncer("b", LIMITE));
    await pause(30);
    expect(await annoncer("b", LIMITE).statut).toBe(429);
    // Les autres comptes, et les demandes légères du même, ne sont pas concernés.
    expect((await envoyer(corps(LIMITE - 100), { "x-compte": "autre" })).status).toBe(200);
    expect((await envoyer(corps(10), { "x-compte": "b" })).status).toBe(200);
    for (const m of muettes) m.fermer();
    await pause(50);
    expect((await envoyer(corps(LIMITE - 100), { "x-compte": "b" })).status).toBe(200);
  });
  it("un envoi compressé en attente compte pour ce qu'il pèse, pas pour la limite", async () => {
    const muettes = Array.from({ length: 2 * Math.floor(OCTETS_ENSEMBLE / LIMITE) }, (_, i) => annoncer(`z${i}`, 1_000_000, { "Content-Encoding": "gzip" }));
    await pause(60);
    expect((await envoyer(corps(LIMITE - 100), { "x-compte": "z" })).status).toBe(200);
    for (const m of muettes) m.fermer();
    await pause(60);
  });
  it("l'ensemble des corps attendus est borné ; une taille inconnue compte pour la plus grande", async () => {
    const places = Math.floor(OCTETS_ENSEMBLE / LIMITE);
    const muettes = Array.from({ length: places }, (_, i) => annoncer(`m${i}`, i % 2 ? LIMITE : "inconnu"));
    await pause(60);
    expect(await annoncer("de trop", LIMITE).statut).toBe(503);
    for (const m of muettes) m.fermer();
    await pause(60);
    expect((await envoyer(corps(LIMITE - 100), { "x-compte": "de trop" })).status).toBe(200);
  });
  it("un envoi coupé rend la place au suivant", async () => {
    const coupe = annoncer("a", LIMITE);
    await pause(30);
    const suivant = envoyer(corps(LIMITE - 100));
    await pause(30);
    coupe.fermer();
    expect((await suivant).status).toBe(200);
  });
});
