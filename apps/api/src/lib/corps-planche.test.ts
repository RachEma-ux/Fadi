import http from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ATTENTE_PAR_COMPTE, CORPS_LEGER, corpsPlanche, OCTETS_ENSEMBLE, OCTETS_ENVOIS } from "./corps-planche.js";
import { DessinOccupe, jusquAuBout } from "./dessin-a-part.js";

const LIMITE = CORPS_LEGER + 1024 * 1024;
let serveur: http.Server, adresse = "", ensemble = 0, plusHaut = 0, commencees = 0;
const finir: (() => void)[] = [];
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
  for (const contenu of ["fichier", "objet"] as const) app.post(`/${contenu}`, corpsPlanche(() => LIMITE, { contenu }), (req, res) => {
    const attendre = Number(req.header("x-attendre") ?? 0);
    setTimeout(() => res.json(Buffer.isBuffer(req.body) ? { octets: req.body.length } : { cles: Object.keys(req.body as object) }), attendre);
  });
  // Travail qui continue après le départ du client : la réponse attend `finir`.
  app.post("/long", corpsPlanche(() => LIMITE), jusquAuBout(async (_req, res) => {
    plusHaut = Math.max(plusHaut, ++ensemble);
    commencees++;
    await new Promise<void>((f) => finir.push(f));
    ensemble--;
    if (!res.destroyed) res.json({});
  }));
  app.use((err: { type?: string }, _q: express.Request, res: express.Response, _n: express.NextFunction) => void res.status(err instanceof DessinOccupe ? 503 : err.type === "entity.too.large" ? 413 : err.type === "entity.parse.failed" ? 400 : err.type === "encoding.unsupported" ? 415 : 500).end());
  serveur = app.listen(0);
  await new Promise((f) => serveur.once("listening", f));
  adresse = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/`;
});
afterAll(() => new Promise((f) => serveur.close(f)));

const corps = (n: number) => JSON.stringify({ modele: "é".repeat(n / 2) });
const envoyer = (body: string | Buffer, tetes: Record<string, string> = {}) => fetch(adresse, { method: "POST", headers: { "Content-Type": "application/json", ...tetes }, body: body as string });

/** Demande lourde annoncée puis laissée muette : ce que le serveur répond sans avoir rien reçu. */
const annoncer = (compte: string, octets: number | "inconnu", tetes: Record<string, string> = {}, chemin = "") => {
  const req = http.request(`${adresse}${chemin}`, { method: "POST", headers: { "Content-Type": "application/json", "x-compte": compte, ...tetes, ...(octets === "inconnu" ? { "Transfer-Encoding": "chunked" } : { "Content-Length": octets }) } });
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
  });
  it("codages : gzip et identity sans égard à la casse ; un autre est refusé en 415", async () => {
    const statut = async (codage: string, corpsEnvoye: string | Buffer) => {
      const req = http.request(adresse, { method: "POST", headers: { "Content-Type": "application/json", "Content-Encoding": codage, "Content-Length": Buffer.byteLength(corpsEnvoye) } });
      const r = new Promise<number>((f) => req.once("response", (x) => { x.resume(); f(x.statusCode!); }));
      req.end(corpsEnvoye);
      return r;
    };
    for (const c of ["GZIP", "x-gzip"]) expect([c, await statut(c, gzipSync(corps(1000)))]).toEqual([c, 200]);
    for (const c of ["identity", "Identity"]) expect([c, await statut(c, corps(1000)), await statut(c, corps(LIMITE - 100))]).toEqual([c, 200, 200]);
    for (const c of ["br", "deflate", "gzip, gzip"]) expect([c, await statut(c, corps(1000))]).toEqual([c, 415]);
  });
  it("un fichier lourd reste en octets quel que soit son type ; un objet lourd est lu avant la route", async () => {
    const fichier = (body: string | Buffer, tetes: Record<string, string> = {}) => fetch(`${adresse}fichier`, { method: "POST", headers: { "Content-Type": "model/stl", ...tetes }, body: body as string });
    expect(await (await fichier("abc")).json()).toEqual({ octets: 3 });
    expect(await (await fichier(Buffer.alloc(LIMITE))).json()).toEqual({ octets: LIMITE });
    expect((await fichier(Buffer.alloc(LIMITE + 1))).status).toBe(413);
    expect(await (await fichier(gzipSync(Buffer.alloc(LIMITE)), { "Content-Encoding": "gzip" })).json()).toEqual({ octets: LIMITE });
    expect((await fichier(gzipSync(Buffer.alloc(LIMITE + 1)), { "Content-Encoding": "gzip" })).status).toBe(413);
    expect((await fichier(gzipSync("a"), { "Content-Encoding": "br" })).status).toBe(415);
    const objet = (body: string) => fetch(`${adresse}objet`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    expect(await (await objet(corps(1000))).json()).toEqual({ cles: ["modele"] });
    expect(await (await objet(corps(LIMITE - 100))).json()).toEqual({ cles: ["modele"] });
    expect((await objet(`${corps(LIMITE - 100)}x`)).status).toBe(400);
  });

  it("de longs envois de fichiers, sur tous les comptes, laissent leur part aux dessins", async () => {
    const places = Math.floor(OCTETS_ENVOIS / LIMITE), longs = Array.from({ length: places }, (_, i) => annoncer(`long${i}`, LIMITE, {}, "fichier"));
    await pause(100);
    const deTrop = annoncer("long-de-trop", LIMITE, {}, "fichier");
    expect(await deTrop.statut).toBe(503);
    expect((await envoyer(corps(LIMITE - 100), { "x-compte": "dessinateur" })).status).toBe(200);
    for (const l of longs) l.fermer();
    await pause(100);
    expect((await fetch(`${adresse}fichier`, { method: "POST", headers: { "Content-Type": "model/stl", "x-compte": "apres" }, body: Buffer.alloc(LIMITE) as unknown as string })).status).toBe(200);
  });

  it("un fichier JSON lourd qui porte une marque d'ordre des octets est lu comme un léger", async () => {
    const marque = Buffer.from([0xef, 0xbb, 0xbf]);
    for (const n of [1000, LIMITE - 100]) {
      const r = await fetch(`${adresse}objet`, { method: "POST", headers: { "Content-Type": "application/json", "x-compte": "marque" }, body: Buffer.concat([marque, Buffer.from(corps(n))]) as unknown as string });
      expect(await r.json()).toEqual({ cles: ["modele"] });
    }
  });

  it("envois lourds : une place par compte et deux en attente, à part de celles des dessins", async () => {
    const envoyerFichier = () => fetch(`${adresse}fichier`, { method: "POST", headers: { "Content-Type": "model/stl", "x-compte": "envois", "x-attendre": "200" }, body: Buffer.alloc(CORPS_LEGER + 1) as unknown as string });
    const envois = Array.from({ length: 5 }, envoyerFichier);
    await pause(100);
    expect((await envoyer(corps(LIMITE - 100), { "x-compte": "envois" })).status).toBe(200);
    expect((await Promise.all(envois)).map((r) => r.status).sort()).toEqual([200, 200, 200, 429, 429]);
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
  it("un client qui part ne rend ses places qu'à la fin réelle du travail", async () => {
    plusHaut = commencees = 0;
    const long = (compte: string) => {
      const texte = corps(LIMITE - 100);
      const req = http.request(`${adresse}long`, { method: "POST", headers: { "Content-Type": "application/json", "x-compte": compte, "Content-Length": Buffer.byteLength(texte) } });
      req.on("error", () => undefined);
      const statut = new Promise<number>((f) => req.once("response", (r) => { r.resume(); f(r.statusCode!); }));
      req.end(texte);
      return { statut, fermer: () => req.destroy() };
    };
    const coupe = long("k");
    await vi.waitFor(() => expect(commencees).toBe(1));
    coupe.fermer();
    const suivant = long("k"), autre = long("l");
    await pause(150);
    // Le travail de la demande coupée continue : ni le même compte, ni un autre ne passe encore.
    expect([commencees, plusHaut]).toEqual([1, 1]);
    // Sa place de compte n'est pas rendue non plus : deux demandes attendent, la suivante est refusée.
    const seconde = annoncer("k", LIMITE);
    await pause(30);
    expect(await annoncer("k", LIMITE).statut).toBe(429);
    seconde.fermer();
    for (let n = 1; n <= 3; n++) { finir.shift()!(); if (n < 3) await vi.waitFor(() => expect(commencees).toBe(n + 1)); }
    expect(await Promise.all([suivant.statut, autre.statut])).toEqual([200, 200]);
    expect(plusHaut).toBe(1);
  });
  it("un corps compressé prend la place de son contenu, pas seulement de ce qu'il pèse", async () => {
    // Il reste moins que le contenu : refusé pour un moment, jamais « trop lourd ».
    const places = Math.floor(OCTETS_ENSEMBLE / LIMITE), muettes = Array.from({ length: places }, (_, i) => annoncer(`p${i}`, i ? LIMITE : LIMITE - 500_000));
    await pause(60);
    const petit = gzipSync(corps(LIMITE - 100));
    expect((await envoyer(petit, { "Content-Encoding": "gzip", "x-compte": "q" })).status).toBe(503);
    for (const m of muettes.slice(0, 2)) m.fermer();
    await pause(60);
    expect((await envoyer(petit, { "Content-Encoding": "gzip", "x-compte": "q" })).status).toBe(200);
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
