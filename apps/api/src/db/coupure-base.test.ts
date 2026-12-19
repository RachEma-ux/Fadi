import { EventEmitter } from "node:events";
import { Pool, type PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { connexionPerdue, optionsPoolTravailleur, surveillerPool } from "./pool-options.js";
import { avecConnexion, boucleTravailleur } from "../lib/boucle-travailleur.js";

/**
 * Coupure de PostgreSQL (essais B0e du 6.12.2026). Quand le serveur coupe une connexion, `pg` fait échouer la requête en
 * cours puis émet « error » sur le `Client`. Le client factice ci-dessous reproduit cet événement dans un vrai `Pool` de
 * `pg-pool`, sans base : c'est le chemin qui arrêtait l'API et le travailleur terrain.
 */
class ClientCoupe extends EventEmitter {
  _queryable = true;
  _ending = false;
  connect(cb?: (err?: Error) => void) { if (cb) { cb(); return undefined; } return Promise.resolve(); }
  query() { return Promise.resolve({ rows: [] }); }
  end(cb?: () => void) { this._ending = true; if (cb) cb(); return Promise.resolve(); }
  couper() {
    this._queryable = false;
    this.emit("error", Object.assign(new Error("terminating connection due to administrator command"), { code: "57P01" }));
  }
}
const poolFactice = () => new Pool({ Client: ClientCoupe as never, max: 2 });

describe("coupure de la base : connexions surveillées (B0e)", () => {
  it("reproduction du défaut : sans surveillance, l'« error » d'une connexion prise n'est écouté par personne", async () => {
    const pool = poolFactice();
    const client = (await pool.connect()) as unknown as ClientCoupe;
    // Node lève une erreur non écoutée : dans le processus, c'est l'arrêt (« Unhandled 'error' event »).
    expect(() => client.couper()).toThrow(/administrator command/);
    (client as unknown as PoolClient).release(new Error("coupée"));
    await pool.end();
  });

  it("surveillé : la coupure d'une connexion prise est journalisée, le processus continue, la connexion est écartée", async () => {
    const lignes: string[] = [];
    const pool = surveillerPool(poolFactice(), "fadi-essai", (l) => lignes.push(l));
    const client = (await pool.connect()) as unknown as ClientCoupe;
    expect(() => client.couper()).not.toThrow();
    expect(JSON.parse(lignes[0]!)).toMatchObject({ level: "error", message: "Connexion à la base perdue.", pool: "fadi-essai", code: "57P01" });
    (client as unknown as PoolClient).release(new Error("coupée"));
    expect(pool.totalCount).toBe(0);
    await pool.end();
  });

  it("surveillé : la coupure d'une connexion inactive est journalisée, sans arrêt", async () => {
    const lignes: string[] = [];
    const pool = surveillerPool(poolFactice(), "fadi-essai", (l) => lignes.push(l));
    const client = (await pool.connect()) as unknown as ClientCoupe;
    (client as unknown as PoolClient).release();
    expect(() => client.couper()).not.toThrow();
    expect(lignes.some((l) => JSON.parse(l).message === "Connexion inactive à la base perdue.")).toBe(true);
    await pool.end();
  });

  it("perte de connexion reconnue par code ou message ; une erreur de requête n'en est pas une", () => {
    for (const code of ["57P01", "57P03", "08006", "08007", "ECONNREFUSED", "ECONNRESET"]) expect(connexionPerdue({ code, message: "" })).toBe(true);
    expect(connexionPerdue(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(connexionPerdue(new Error("timeout exceeded when trying to connect"))).toBe(true);
    expect(connexionPerdue({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(connexionPerdue(new Error("gdal_translate: échec"))).toBe(false);
    expect(connexionPerdue(null)).toBe(false);
  });

  it("pool du travailleur : nommé, attente bornée, sans délai d'instruction ni de transaction", () => {
    const o = optionsPoolTravailleur("postgres://h/db", "fadi-terrain");
    expect(o).toMatchObject({ application_name: "fadi-terrain", connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000, keepAlive: true });
    expect(o.statement_timeout).toBeUndefined();
    expect(o.idle_in_transaction_session_timeout).toBeUndefined();
  });
});

describe("boucle du travailleur : reprise après perte de la base (B0e)", () => {
  const coupure = () => Object.assign(new Error("Connection terminated unexpectedly"), {});
  const sansAttente = () => Promise.resolve();

  it("continu : un tour coupé par la perte de la base est repris au tour suivant", async () => {
    const journal: string[] = [];
    let tours = 0;
    const arret = new Error("fin de l'essai");
    await expect(boucleTravailleur({
      continu: true, pauseMs: 5000, journal: (l) => journal.push(l), attendre: sansAttente,
      tour: async () => { tours++; if (tours === 1) throw coupure(); if (tours === 3) throw arret; },
    })).rejects.toBe(arret);
    expect(tours).toBe(3);
    expect(journal).toEqual(["Base injoignable (Connection terminated unexpectedly) : nouveau tour dans 5 s."]);
  });

  it("continu : une autre erreur arrête le travailleur, comme avant", async () => {
    const e = new Error("disque plein");
    await expect(boucleTravailleur({ continu: true, pauseMs: 5000, attendre: sansAttente, tour: async () => { throw e; } })).rejects.toBe(e);
  });

  it("ponctuel : la perte de la base remonte (commande en échec)", async () => {
    const e = coupure();
    await expect(boucleTravailleur({ continu: false, pauseMs: 0, attendre: sansAttente, tour: async () => { throw e; } })).rejects.toBe(e);
  });

  it("une connexion par tour : rendue après le tour, avec l'erreur s'il échoue (connexion détruite)", async () => {
    const release = vi.fn();
    const pool = { connect: async () => ({ release }) as unknown as PoolClient };
    await avecConnexion(pool, async () => "ok");
    expect(release).toHaveBeenLastCalledWith(undefined);
    const e = coupure();
    await expect(avecConnexion(pool, async () => { throw e; })).rejects.toBe(e);
    expect(release).toHaveBeenLastCalledWith(e);
  });
});
