/**
 * Voie B, lot B5-b : file des courriels sous bail avec jeton sur la base jetable attestée de la CI (DB-3) — tentatives
 * comptées à la prise, abandon après `MAX_ATTEMPTS` prises interrompues (charge effacée), issue écrite par le seul
 * détenteur du jeton, `SKIP LOCKED`.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, like, sql } from "drizzle-orm";
import { db, pool } from "../../db/client.js";
import { mailOutbox } from "../../db/schema.js";
import { MAX_ATTEMPTS, operationsFileBase, traiterFile } from "./outbox.js";

const PREFIXE = "b5b-courriel-";
// Base jetable : la file est vidée avant chaque essai (un message laissé par une autre suite serait pris en premier).
beforeEach(async () => { await db.delete(mailOutbox); });
afterEach(async () => { await db.delete(mailOutbox).where(like(mailOutbox.id, `${PREFIXE}%`)); });
afterAll(async () => { await pool.end(); });

const envoyes: string[] = [];
const echouer = new Set<string>();
const mailer = { send: async (m: { to: string }) => { if (echouer.has(m.to)) throw new Error("smtp injoignable"); envoyes.push(m.to); } };
const ligne = async (id: string) => (await db.select().from(mailOutbox).where(eq(mailOutbox.id, id)))[0]!;
const message = (id: string, attempts = 0) => ({
  id: `${PREFIXE}${id}`, toAddress: `${id}@b5b.example`, template: "password-reset", payload: { lien: "https://exemple/jeton" }, attempts,
  nextAttemptAt: sql`now() - interval '1 second'` as unknown as Date,
});

describe("B5-b — file des courriels sous bail sur base réelle", () => {
  it("prise : tentative comptée, jeton posé, échéance repoussée ; issue écrite puis jeton rendu", async () => {
    envoyes.length = 0;
    await db.insert(mailOutbox).values(message("ok"));
    const ops = operationsFileBase(mailer);
    const pris = await ops.reclamer();
    expect(pris).toMatchObject({ id: `${PREFIXE}ok`, attempts: 1, bailJeton: expect.any(String) });
    const enBase = await ligne(`${PREFIXE}ok`);
    expect(enBase).toMatchObject({ status: "pending", attempts: 1, bailJeton: pris!.bailJeton });
    expect(enBase.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 60_000);
    // Pris sous bail : un second passage ne le voit pas.
    expect(await ops.reclamer()).toBeNull();
    await ops.envoyer(pris!);
    await ops.marquerEnvoye(pris!);
    expect(await ligne(`${PREFIXE}ok`)).toMatchObject({ status: "sent", attempts: 1, bailJeton: null, payload: {} });
    expect(envoyes).toEqual(["ok@b5b.example"]);
  });

  it("détenteur dont le bail a été repris ailleurs : son issue n'est pas écrite", async () => {
    await db.insert(mailOutbox).values(message("tardif"));
    const ops = operationsFileBase(mailer);
    const premier = (await ops.reclamer())!;
    // Bail échu (processus lent) : le message est repris par une autre instance, nouveau jeton.
    await db.update(mailOutbox).set({ nextAttemptAt: sql`now() - interval '1 second'` as unknown as Date }).where(eq(mailOutbox.id, premier.id));
    const second = (await ops.reclamer())!;
    expect(second).toMatchObject({ id: premier.id, attempts: 2 });
    expect(second.bailJeton).not.toBe(premier.bailJeton);
    await ops.marquerEnvoye(premier);
    await ops.marquerEchec(premier, new Error("trop tard"));
    expect(await ligne(premier.id)).toMatchObject({ status: "pending", attempts: 2, bailJeton: second.bailJeton, lastError: null });
    await ops.marquerEnvoye(second);
    expect(await ligne(premier.id)).toMatchObject({ status: "sent", bailJeton: null });
  });

  it(`échecs d'envoi : attente croissante puis abandon à ${MAX_ATTEMPTS} tentatives, charge effacée`, async () => {
    echouer.add("ko@b5b.example");
    await db.insert(mailOutbox).values(message("ko"));
    const ops = operationsFileBase(mailer);
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      await db.update(mailOutbox).set({ nextAttemptAt: sql`now() - interval '1 second'` as unknown as Date }).where(eq(mailOutbox.id, `${PREFIXE}ko`));
      expect(await traiterFile(ops, 1)).toBe(1);
      expect(await ligne(`${PREFIXE}ko`)).toMatchObject({ attempts: i, status: i < MAX_ATTEMPTS ? "pending" : "failed", lastError: "smtp injoignable", bailJeton: null });
    }
    expect((await ligne(`${PREFIXE}ko`)).payload).toEqual({});
    echouer.clear();
  });

  it(`prises interrompues : au-delà de ${MAX_ATTEMPTS} prises sans issue, le message est abandonné (« interrompu »), le suivant est pris`, async () => {
    await db.insert(mailOutbox).values([message("coupe", MAX_ATTEMPTS), { ...message("suivant"), nextAttemptAt: sql`now()` as unknown as Date }]);
    await db.update(mailOutbox).set({ bailJeton: "jeton-du-mort" }).where(eq(mailOutbox.id, `${PREFIXE}coupe`));
    const pris = await operationsFileBase(mailer).reclamer();
    expect(pris).toMatchObject({ id: `${PREFIXE}suivant`, attempts: 1 });
    expect(await ligne(`${PREFIXE}coupe`)).toMatchObject({ status: "failed", payload: {}, bailJeton: null, attempts: MAX_ATTEMPTS, lastError: expect.stringMatching(/^interrompu/) });
  });

  it("SKIP LOCKED : une ligne tenue par une autre transaction est sautée", async () => {
    await db.insert(mailOutbox).values([message("tenu"), { ...message("libre"), nextAttemptAt: sql`now()` as unknown as Date }]);
    const detenteur = await pool.connect();
    try {
      await detenteur.query("BEGIN");
      await detenteur.query(`SELECT id FROM admin.mail_outbox WHERE id = '${PREFIXE}tenu' FOR UPDATE`);
      expect(await operationsFileBase(mailer).reclamer()).toMatchObject({ id: `${PREFIXE}libre` });
    } finally {
      await detenteur.query("ROLLBACK").finally(() => detenteur.release());
    }
    expect(await ligne(`${PREFIXE}tenu`)).toMatchObject({ attempts: 0, bailJeton: null });
  });
});
