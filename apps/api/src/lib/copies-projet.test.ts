/** Copies de projet : une par compte, un nombre borné pour le serveur, aucune place perdue. */
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { COPIES_EN_ATTENTE, COPIES_ENSEMBLE, MESSAGE_COPIE_COMPTE, MESSAGE_COPIES_SERVEUR, copierAuTour, uneCopieParCompte } from "./copies-projet.js";

function banc() {
  let enCours = 0, sommet = 0;
  const fins: (() => void)[] = [];
  const copier = vi.fn(async () => {
    enCours += 1;
    sommet = Math.max(sommet, enCours);
    await new Promise<void>((fin) => fins.push(fin));
    enCours -= 1;
    return "copie";
  });
  const app = express();
  app.use((req, _res, next) => { (req as unknown as { user: { id: string } }).user = { id: String(req.query["compte"]) }; next(); });
  app.post("/copies", uneCopieParCompte, express.json({ limit: 100 }), async (req, res) => {
    if (req.query["panne"]) return void copierAuTour(req, res, () => Promise.reject(new Error("panne"))).catch(() => res.status(500).end());
    const faite = await copierAuTour(req, res, copier);
    if (faite) res.status(201).json({ copie: faite.copie });
  });
  app.use(((_err, _req, res, _next) => { res.status(400).end(); }) as express.ErrorRequestHandler);
  const serveur = app.listen(0);
  return {
    copier, sommet: () => sommet, fermer: () => serveur.close(),
    demander: (compte: string, suite = "") => request(serveur).post(`/copies?compte=${compte}${suite}`).then((r) => r),
    illisible: (compte: string) => request(serveur).post(`/copies?compte=${compte}`).set("Content-Type", "application/json").send("{").then((r) => r),
    finir: async () => { while (fins.length) { fins.shift()!(); await new Promise((r) => setTimeout(r, 5)); } },
    attendre: (n: number) => vi.waitFor(() => expect(copier).toHaveBeenCalledTimes(n)),
  };
}

describe("copies de projet", () => {
  it("refuse la deuxième copie d'un compte tout de suite, puis la permet une fois la première finie", async () => {
    const b = banc();
    try {
      const premiere = b.demander("a");
      await b.attendre(1);
      for (let i = 0; i < 9; i++) {
        const refus = await b.demander("a");
        expect(refus.status).toBe(429);
        expect(refus.body.message).toBe(MESSAGE_COPIE_COMPTE);
        expect(refus.headers["retry-after"]).toBe("5");
      }
      expect(b.copier).toHaveBeenCalledTimes(1);
      await b.finir();
      expect((await premiere).status).toBe(201);
      const suivante = b.demander("a");
      await b.attendre(2);
      await b.finir();
      expect((await suivante).status).toBe(201);
    } finally { b.fermer(); }
  });

  it("ne fait jamais plus de copies ensemble que prévu ; les autres comptes attendent, puis passent", async () => {
    const b = banc();
    try {
      const n = COPIES_ENSEMBLE + COPIES_EN_ATTENTE;
      const demandes = Array.from({ length: n }, (_, i) => b.demander(`c${i}`));
      await b.attendre(COPIES_ENSEMBLE);
      await new Promise((r) => setTimeout(r, 100));
      const deTrop = await b.demander("trop");
      expect(deTrop.status).toBe(429);
      expect(deTrop.body.message).toBe(MESSAGE_COPIES_SERVEUR);
      await b.finir();
      expect((await Promise.all(demandes)).map((r) => r.status)).toEqual(Array.from({ length: n }, () => 201));
      expect(b.sommet()).toBe(COPIES_ENSEMBLE);
    } finally { b.fermer(); }
  });

  it("rend la place après une panne et après un corps refusé", async () => {
    const b = banc();
    try {
      for (let i = 0; i < 2 * COPIES_ENSEMBLE; i++) expect((await b.demander("p", "&panne=1")).status).toBe(500);
      expect((await b.illisible("p")).status).toBe(400);
      const suite = b.demander("p");
      await b.attendre(1);
      await b.finir();
      expect((await suite).status).toBe(201);
    } finally { b.fermer(); }
  });
});
