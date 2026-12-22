/** Préparation et remise de l'export : places, billet, client qui ne lit pas, restes d'un arrêt. Sans base. */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

const pilote = vi.hoisted(() => ({ taille: 1000, attendre: null as Promise<void> | null }));
vi.mock("./export.js", async () => {
  const { writeFile } = await import("node:fs/promises");
  return {
    ecrireExportCompte: vi.fn(async (_compte: string, chemin: string) => {
      await writeFile(chemin, Buffer.alloc(pilote.taille, 7));
      await pilote.attendre;
      return { taille: pilote.taille, bilan: { extraits: [], projets: [] } };
    }),
  };
});
import { ARCHIVES_MAX, BILLET_MS, envoyerExport, menageExports, oublierExport, preparerExport, prendreExport } from "./preparation.js";

const RACINE = join(tmpdir(), "fadi-exports");
const siens = () => (existsSync(RACINE) ? readdirSync(RACINE).filter((n) => n.startsWith(`${process.pid}-`)) : []);
const preparer = async (compte: string, session = "s") => {
  const r = await preparerExport(compte, session, new Date(), () => false);
  if ("refus" in r) throw new Error(r.refus);
  return r.billet;
};
const refus = (compte: string) => preparerExport(compte, "s", new Date(), () => false);
const rien = async () => undefined;

afterEach(async () => {
  vi.useRealTimers();
  pilote.taille = 1000;
  pilote.attendre = null;
  for (let i = 0; i < ARCHIVES_MAX; i++) await oublierExport(`c${i}`);
  await oublierExport("a");
});

describe("préparation de l'export personnel", () => {
  it("l'archive prête n'est plus sur le disque, et son billet ne sert qu'une fois, à sa session", async () => {
    const billet = await preparer("a");
    expect(siens()).toEqual([]);
    expect(prendreExport("a", "autre", billet)).toBeNull();
    expect(prendreExport("b", "s", billet)).toBeNull();
    expect(prendreExport("a", "s", "faux")).toBeNull();
    const archive = prendreExport("a", "s", billet)!;
    expect(prendreExport("a", "s", billet)).toBeNull();
    // Le compte garde sa place jusqu'à la fin de l'envoi.
    expect(await refus("a")).toEqual({ refus: "compte" });
    const recu: Buffer[] = [];
    await envoyerExport("a", archive, new Writable({ write(b, _e, fin) { recu.push(b); fin(); } }), rien);
    expect(Buffer.concat(recu).equals(Buffer.alloc(1000, 7))).toBe(true);
    expect(await preparer("a")).toBeTruthy();
  });

  it("coupe un client qui ne lit pas, sans bloquer les autres comptes pendant ce temps", async () => {
    pilote.taille = 2_000_000;
    const lents = ["c0", "c1", "c2"];
    const envois = [];
    for (const c of lents) {
      const archive = prendreExport(c, "s", await preparer(c))!;
      // Un flux que personne ne lit : sa mémoire tampon se remplit, puis plus rien n'avance.
      envois.push(envoyerExport(c, archive, new PassThrough(), rien, { sansProgresMs: 200, totalMs: 60_000 }).then(() => "envoyé", (e: Error) => e.constructor.name));
    }
    expect(await preparer("a")).toBeTruthy();
    expect(await Promise.all(envois)).toEqual(lents.map(() => "EnvoiInterrompu"));
    expect(await preparer("c0")).toBeTruthy();
  });

  it("coupe aussi un client qui lit au compte-gouttes, au bout de la durée totale", async () => {
    pilote.taille = 5_000_000;
    const archive = prendreExport("a", "s", await preparer("a"))!;
    const goutte = new Writable({ highWaterMark: 1, write(_b, _e, fin) { setTimeout(fin, 40); } });
    await expect(envoyerExport("a", archive, goutte, rien, { sansProgresMs: 10_000, totalMs: 300 })).rejects.toThrow();
    expect(goutte.destroyed).toBe(true);
  });

  it("borne les préparations simultanées et les archives gardées", async () => {
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const deux = [preparer("c0"), preparer("c1")];
    expect(await refus("c0")).toEqual({ refus: "compte" });
    expect(await refus("a")).toEqual({ refus: "serveur" });
    finir();
    await Promise.all(deux);
    for (let i = 2; i < ARCHIVES_MAX; i++) await preparer(`c${i}`);
    expect(await refus("a")).toEqual({ refus: "serveur" });
    await oublierExport("c0");
    expect(await preparer("a")).toBeTruthy();
  });

  it("une archive que personne ne prend est oubliée à l'échéance du billet", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const billet = await preparer("a");
    vi.advanceTimersByTime(BILLET_MS + 1);
    expect(prendreExport("a", "s", billet)).toBeNull();
  });

  it("une panne avant l'envoi rend la place", async () => {
    const archive = prendreExport("a", "s", await preparer("a"))!;
    await expect(envoyerExport("a", archive, new PassThrough(), async () => { throw new Error("journal"); })).rejects.toThrow("journal");
    expect(await preparer("a")).toBeTruthy();
  });

  it("au démarrage, efface les restes d'un processus arrêté, jamais ceux d'un processus vivant", async () => {
    const mort = spawnSync(process.execPath, ["-e", ""]).pid;
    const reste = (pid: number) => join(RACINE, `${pid}-essai`);
    for (const pid of [mort, process.pid, process.ppid]) {
      mkdirSync(reste(pid), { recursive: true });
      writeFileSync(join(reste(pid), "export.zip"), "x");
    }
    try {
      expect(await menageExports()).toBeGreaterThanOrEqual(2);
      expect([mort, process.pid, process.ppid].map((p) => existsSync(reste(p)))).toEqual([false, false, true]);
    } finally {
      rmSync(reste(process.ppid), { recursive: true, force: true });
    }
  });
});
