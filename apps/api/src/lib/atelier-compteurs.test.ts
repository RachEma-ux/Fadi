/** Compteurs de l'Atelier dans les journaux (ATE-098) : ce qui est compté, ce qui est tu, ce qui n'est jamais écrit. */
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompteursAtelier, RAPPEL_FILE_MS, compterRefusAtelier, demarrerCompteursAtelier } from "./atelier-compteurs.js";

const VIDE = { enAttente: 0, enEchec: 0, plusAncienS: null };
const base = (rows: Record<string, unknown>[]) => ({ query: vi.fn(async () => ({ rows })) }) as never;

describe("relevé des compteurs", () => {
  it("compte lots, commandes, conflits par motif et verrous, puis repart de zéro", () => {
    const c = new CompteursAtelier();
    c.lotTraite(3); c.lotTraite(2);
    c.refus(409, { erreur: "conflit", motif: "revision" }); c.refus(409, { erreur: "conflit", motif: "revision" });
    c.refus(409, { erreur: "chemin_ecriture" }); c.refus(423, { erreur: "verrou", message: "Verrouillé par a@b.c" });
    c.refus(400, { erreur: "invalide" }); c.refus(200, {});
    expect(c.relever({ enAttente: 1, enEchec: 0, plusAncienS: 12 }, 1000)).toEqual({
      level: "info", message: "atelier_compteurs", lots: 2, commandes: 5, conflits: 3, conflitsParMotif: { chemin_ecriture: 1, revision: 2 }, verrous: 1,
      enAttente: 1, enEchec: 0, plusAncienS: 12,
    });
    expect(c.relever({ enAttente: 1, enEchec: 0, plusAncienS: 312 }, 2000)).toBeNull();
  });

  it("n'écrit ni phrase, ni adresse, ni chemin venus de la réponse", () => {
    const c = new CompteursAtelier();
    c.refus(409, { motif: "Verrouillé par a@b.c", erreur: "commands[0].params" }); c.refus(409, undefined);
    expect(c.relever(VIDE, 0)).toMatchObject({ conflits: 2, conflitsParMotif: { autre: 2 } });
  });

  it("dit la file qui change et rappelle chaque heure celle qui reste", () => {
    const c = new CompteursAtelier(), t = RAPPEL_FILE_MS * 10, file = { enAttente: 2, enEchec: 1, plusAncienS: 60 };
    expect(c.relever(VIDE, t)).toBeNull();
    expect(c.relever(file, t)).toMatchObject({ level: "warn", lots: 0, enAttente: 2, enEchec: 1 });
    expect(c.relever(file, t + RAPPEL_FILE_MS - 1)).toBeNull();
    expect(c.relever(file, t + RAPPEL_FILE_MS)).toMatchObject({ enAttente: 2 });
    expect(c.relever(VIDE, t + RAPPEL_FILE_MS + 1)).toMatchObject({ level: "info", enAttente: 0 });
  });

  it("une file non lue est notée absente, jamais zéro", () => {
    const c = new CompteursAtelier();
    c.lotTraite(1);
    expect(c.relever(null, 0)).toMatchObject({ lots: 1, enAttente: null, enEchec: null, plusAncienS: null });
  });
});

describe("routes et ligne périodique", () => {
  afterEach(() => vi.useRealTimers());

  it("compte les écritures refusées sans toucher à la réponse, et ignore les lectures", async () => {
    const c = new CompteursAtelier(), corps = { erreur: "conflit", motif: "precondition", conflits: [] };
    const app = express().use(compterRefusAtelier(c)).all("/x", (_q, r) => void r.status(409).json(corps));
    const r = await request(app).post("/x");
    expect([r.status, r.body]).toEqual([409, corps]);
    await request(app).get("/x");
    expect(c.relever(VIDE, 0)).toMatchObject({ conflits: 1, conflitsParMotif: { precondition: 1 } });
  });

  it("écrit une ligne par période active, et la garde si la base ne répond pas", async () => {
    vi.useFakeTimers();
    const c = new CompteursAtelier(), lignes: string[] = [];
    const arreter = demarrerCompteursAtelier(base([{ en_attente: 0, en_echec: 0, plus_ancien_s: null }]), (l) => lignes.push(l), c, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(lignes).toEqual([]);
    c.lotTraite(4);
    await vi.advanceTimersByTimeAsync(1000);
    expect(JSON.parse(lignes[0]!)).toMatchObject({ message: "atelier_compteurs", lots: 1, commandes: 4, enAttente: 0 });
    arreter();
    c.lotTraite(1);
    const enPanne = { query: vi.fn(async () => { throw new Error("base indisponible"); }) } as never;
    const arreter2 = demarrerCompteursAtelier(enPanne, (l) => lignes.push(l), c, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    arreter2();
    expect(JSON.parse(lignes[1]!)).toMatchObject({ lots: 1, enAttente: null });
    expect(lignes).toHaveLength(2);
  });
});
