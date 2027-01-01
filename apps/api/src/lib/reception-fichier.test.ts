/** Réception d'un fichier : taille refusée avant l'envoi, envoi qui n'avance plus arrêté, départ du client signalé. */
import express from "express";
import { request as httpRequest, type ClientRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LecturesOccupees } from "./lecture-a-part.js";
import { recevoirFichier, signalDepart } from "./reception-fichier.js";

let serveur: Server, port = 0;
const recus: (number | null)[] = [], departs: boolean[] = [];
let comptesApres = 0;
beforeAll(async () => {
  const app = express();
  app.post("/", async (req, res) => {
    const depart = signalDepart(res);
    const place = Number(req.get("X-Place") ?? Infinity);
    let pris = 0, fini = false;
    const compter = (n: number) => { if (fini) comptesApres += n; return (pris += n) <= place; };
    const octets = await recevoirFichier(req, res, Number(req.get("X-Limite") ?? (req.get("X-Avance") === undefined ? 1000 : 1_000_000)), { periode: 200, compter, ...(req.get("X-Duree") ? { dureeMax: Number(req.get("X-Duree")) } : {}), ...(req.get("X-Type") ? { type: ["application/octet-stream"] } : {}) }).catch((err: unknown) => {
      if (!(err instanceof LecturesOccupees)) throw err;
      res.status(429).end();
      return null;
    });
    fini = true;
    recus.push(octets?.length ?? null);
    await new Promise((r) => setTimeout(r, 50));
    departs.push(depart.aborted);
    if (octets && !depart.aborted) res.json({ octets: octets.length });
  });
  await new Promise<void>((r) => { serveur = app.listen(0, "127.0.0.1", () => r()); });
  port = (serveur.address() as AddressInfo).port;
});
afterAll(() => { serveur.closeAllConnections(); serveur.close(); });

/** Envoie des en-têtes puis ce que `ecrire` décide ; rend le statut, ou `null` si la connexion est tombée. */
const envoyer = (taille: number | null, ecrire: (r: ClientRequest) => void, entetes: Record<string, string> = {}) => new Promise<{ statut: number | null; corps: string }>((resolve) => {
  const r = httpRequest({ port, host: "127.0.0.1", method: "POST", path: "/", headers: { "Content-Type": "application/octet-stream", ...(taille === null ? {} : { "Content-Length": taille }), ...entetes } }, (rep) => {
    let corps = "";
    rep.on("data", (d) => { corps += String(d); });
    rep.on("close", () => resolve({ statut: rep.statusCode ?? null, corps }));
  });
  r.on("error", () => resolve({ statut: null, corps: "" }));
  ecrire(r);
});

describe("réception d'un fichier", () => {
  it("un fichier admis arrive en entier", async () => {
    expect(await envoyer(1000, (r) => r.end(Buffer.alloc(1000)))).toEqual({ statut: 200, corps: '{"octets":1000}' });
  });
  it("taille annoncée trop grande : refus avant le premier octet", async () => {
    const debut = performance.now();
    expect((await envoyer(1001, (r) => r.flushHeaders())).statut).toBe(413);
    expect(performance.now() - debut).toBeLessThan(150);
  });
  it("taille non annoncée : refus dès que la limite est passée", async () => {
    expect((await envoyer(null, (r) => { r.write(Buffer.alloc(900)); r.write(Buffer.alloc(900)); })).statut).toBe(413);
  });
  it("type refusé : la réponse part tout de suite, et la suite de l'envoi ne se compte plus", async () => {
    comptesApres = 0;
    const r = await envoyer(900_000, (q) => { q.write(Buffer.alloc(100_000)); setTimeout(() => q.end(Buffer.alloc(800_000)), 30); }, { "X-Avance": "1", "X-Type": "1", "Content-Type": "text/plain" });
    expect([r.corps, comptesApres]).toEqual(['{"octets":0}', 0]);
  });
  it("envoi qui avance mais dépasse la durée admise : arrêté avec une phrase", async () => {
    let goutte: NodeJS.Timeout | undefined;
    const r = await envoyer(900_000, (q) => { goutte = setInterval(() => q.write(Buffer.alloc(5000)), 20); }, { "X-Avance": "1", "X-Duree": "500" });
    clearInterval(goutte);
    expect([r.statut, JSON.parse(r.corps).message]).toEqual([408, expect.stringMatching(/dépassé une heure/)]);
  });
  it.each<[string, number, number, Record<string, string>]>([
    ["mémoire commune pleine", 429, 60_000_000, { "X-Limite": "64000000", "X-Place": "20000000" }],
    ["fichier trop gros", 413, 20_000_000, {}],
  ])("%s en plein envoi : le client lit la réponse, la connexion n'est pas coupée avant", async (_cas, statut, taille, entetes) => {
    for (let i = 0; i < 4; i++) expect((await envoyer(taille, (q) => { q.write(Buffer.alloc(taille)); setTimeout(() => q.end(), 1); }, entetes)).statut).toBe(statut);
  });
  it("envoi qui n'avance plus : arrêté avec une phrase", async () => {
    const r = await envoyer(1000, (q) => { q.write(Buffer.alloc(10)); });
    expect([r.statut, JSON.parse(r.corps).message]).toEqual([408, expect.stringMatching(/arrêté en route/)]);
  });
  it("un envoi au goutte à goutte est arrêté ; un envoi lent mais régulier arrive, quelle que soit sa durée", async () => {
    const debut = performance.now();
    let goutte!: NodeJS.Timeout;
    expect((await envoyer(900_000, (q) => { goutte = setInterval(() => q.write("1"), 20); }, { "X-Avance": "1" })).statut).toBe(408);
    clearInterval(goutte);
    expect(performance.now() - debut).toBeLessThan(1000);
    const lent = performance.now();
    expect((await envoyer(60_000, (q) => { let n = 0; goutte = setInterval(() => { q.write(Buffer.alloc(1000)); if (++n === 60) { clearInterval(goutte); q.end(); } }, 20); }, { "X-Avance": "1" })).statut).toBe(200);
    expect(performance.now() - lent).toBeGreaterThan(1000);
  });
  it("mémoire des envois occupée : l'envoi s'arrête en cours de route, un envoi compressé dès le début", async () => {
    expect((await envoyer(1000, (q) => { q.write(Buffer.alloc(900)); }, { "X-Place": "500" })).statut).toBe(429);
    expect((await envoyer(20, (q) => { q.flushHeaders(); }, { "X-Place": "500", "Content-Encoding": "gzip" })).statut).toBe(429);
  });
  it("client parti pendant l'envoi : rien n'est reçu, le départ est signalé", async () => {
    await new Promise((r) => setTimeout(r, 100)); // l'essai précédent se termine
    recus.length = departs.length = 0;
    await envoyer(1000, (r) => { r.write(Buffer.alloc(10)); setTimeout(() => r.destroy(), 30); });
    await new Promise((r) => setTimeout(r, 200));
    expect([recus, departs]).toEqual([[null], [true]]);
  });
});
