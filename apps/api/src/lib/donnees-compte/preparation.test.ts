/** Préparation et remise de l'export : places, billet, client qui ne lit pas, restes d'un arrêt. Sans base. */
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

const pilote = vi.hoisted(() => ({ panne: null as Error | null, taille: 1000, attendre: null as Promise<void> | null, arrivees: 0, avancer: {} as Record<string, () => void> }));
vi.mock("./export.js", async () => {
  const { writeFile } = await import("node:fs/promises");
  return {
    ecrireExportCompte: vi.fn(async (compte: string, chemin: string, _date: Date, abandon: () => boolean, reserver: (taille: number) => Promise<void>) => {
      await reserver(pilote.taille);
      await writeFile(chemin, Buffer.alloc(pilote.taille, 7));
      pilote.arrivees++;
      // Un lot lu de plus : la préparation demande si elle doit s'arrêter.
      pilote.avancer[compte] = () => { abandon(); };
      await pilote.attendre;
      if (pilote.panne) throw pilote.panne;
      if (abandon()) throw new Error("abandon");
      return { taille: pilote.taille, bilan: { extraits: [], projets: [] } };
    }),
  };
});
import {
  ATTENTE_MS, BILLET_MS, EN_ATTENTE_MAX, EN_ATTENTE_PAR_ADRESSE, envoyerExport, GARANTIE_MS, type LimitesDisque, menageExports, oublierExport, PREPARATION_MS, PREPARATIONS_LONGUES_MAX, PRISE_MS,
  preparerExport, prendreExport, reseau,
} from "./preparation.js";

const RACINE = join(tmpdir(), "fadi-exports");
const siens = () => (existsSync(RACINE) ? readdirSync(RACINE).filter((n) => n.startsWith(`${process.pid}-`)) : []);
// Le disque de la machine d'essai ne décide de rien.
const LARGE: LimitesDisque = { total: 1e9, archive: 1e8, bloc: 1, libre: 0 };
// Une adresse par compte, sauf quand l'essai en dit une.
const preparer = async (compte: string, session = "s", adresse = compte, disque = LARGE) => {
  const r = await preparerExport(compte, session, adresse, new Date(), () => false, undefined, disque);
  if ("refus" in r) throw new Error(r.refus);
  return r.billet;
};
// Sans attente : la réponse dit si la place est libre maintenant.
const refus = (compte: string, adresse = compte, disque = LARGE) => preparerExport(compte, "s", adresse, new Date(), () => false, 0, disque);
/** Commence un envoi dont le client ne lit rien ; `fin` dit comment il finit. */
const envoiBloque = async (compte: string) => {
  const archive = prendreExport(compte, "s", await preparer(compte))!;
  return { fin: envoyerExport(compte, archive, new PassThrough(), rien, { periodeMs: 3_600_000, octetsParPeriode: 1, totalMs: 3_600_000 }).then(() => "envoyé", (e: Error) => e.constructor.name) };
};
const rien = async () => undefined;

afterEach(async () => {
  vi.useRealTimers();
  pilote.panne = null;
  pilote.taille = 1000;
  pilote.attendre = null;
  for (const c of ["a", "b", ...Array.from({ length: 12 }, (_, i) => `c${i}`)]) await oublierExport(c);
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
      envois.push(envoyerExport(c, archive, new PassThrough(), rien, { periodeMs: 200, octetsParPeriode: 1, totalMs: 60_000 }).then(() => "envoyé", (e: Error) => e.constructor.name));
    }
    expect(await preparer("a")).toBeTruthy();
    expect(await Promise.all(envois)).toEqual(lents.map(() => "EnvoiInterrompu"));
    expect(await preparer("c0")).toBeTruthy();
  });

  it("coupe un client qui lit au compte-gouttes, bien avant la durée totale", async () => {
    pilote.taille = 5_000_000;
    const archive = prendreExport("a", "s", await preparer("a"))!;
    const goutte = new Writable({ highWaterMark: 1, write(_b, _e, fin) { setTimeout(fin, 40); } });
    await expect(envoyerExport("a", archive, goutte, rien, { periodeMs: 200, octetsParPeriode: 1_000_000, totalMs: 60_000 })).rejects.toThrow();
    expect(await preparer("a")).toBeTruthy();
  });

  it("coupe tout envoi au bout de la durée totale", async () => {
    pilote.taille = 5_000_000;
    const archive = prendreExport("a", "s", await preparer("a"))!;
    const goutte = new Writable({ highWaterMark: 1, write(_b, _e, fin) { setTimeout(fin, 40); } });
    await expect(envoyerExport("a", archive, goutte, rien, { periodeMs: 10_000, octetsParPeriode: 1, totalMs: 300 })).rejects.toThrow();
    expect(goutte.destroyed).toBe(true);
  });

  it("borne les préparations simultanées, jamais les archives prêtes ou en cours d'envoi", async () => {
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const deux = [preparer("c0"), preparer("c1")];
    expect(await refus("c0")).toEqual({ refus: "compte" });
    expect(await refus("a")).toEqual({ refus: "serveur" });
    const suite = preparer("a");
    finir();
    expect(await Promise.all([...deux, suite])).toHaveLength(3);
    // Douze clients d'une même adresse qui ne lisent pas ne retiennent personne.
    pilote.taille = 2_000_000;
    const envois = [];
    for (let i = 0; i < 12; i++) {
      const archive = prendreExport(`c${i}`, "s", await preparer(`c${i}`, "s", "x"))!;
      envois.push(envoyerExport(`c${i}`, archive, new PassThrough(), rien, { periodeMs: 60_000, octetsParPeriode: 1, totalMs: 300 }).catch((e: Error) => e.constructor.name));
    }
    expect(await refus("a", "x")).toHaveProperty("billet");
    expect(await refus("b")).toHaveProperty("billet");
    expect(await Promise.all(envois)).toEqual(envois.map(() => "EnvoiInterrompu"));
  });

  it("le disque est borné : l'archive non prise s'efface, puis l'envoi le plus lent est coupé passé le temps assuré", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    pilote.taille = 2_000_000;
    const juste = { ...LARGE, total: 4_000_000 };
    const billet = await preparer("c0");
    const lent = (await envoiBloque("c1")).fin;
    expect(await refus("a", "a", juste)).toEqual({ refus: "disque" });
    vi.advanceTimersByTime(PRISE_MS);
    expect(await preparer("a", "s", "a", juste)).toBeTruthy();
    expect(prendreExport("c0", "s", billet)).toBeNull();
    // L'archive de « a » vient d'être faite et l'envoi a encore son temps : la demande attend, puis passe.
    const attente = preparer("b", "s", "b", juste);
    vi.advanceTimersByTime(GARANTIE_MS);
    expect(await attente).toBeTruthy();
    expect(prendreExport("c1", "s", "x")).toBeNull();
    const troisieme = preparer("c2", "s", "c2", { ...LARGE, total: 2_000_000 });
    vi.advanceTimersByTime(PRISE_MS);
    expect(await lent).toBe("EnvoiInterrompu");
    expect(await troisieme).toBeTruthy();
  });

  it("refuse une archive trop grosse, et garde du disque libre au serveur", async () => {
    pilote.taille = 2_000_000;
    expect(await refus("a", "a", { ...LARGE, archive: 1_999_999 })).toEqual({ refus: "taille" });
    expect(await refus("a", "a", { ...LARGE, libre: Number.MAX_SAFE_INTEGER })).toEqual({ refus: "disque" });
    expect(siens()).toEqual([]);
    expect(await preparer("a")).toBeTruthy();
  });

  it("une demande retenue par sa seule adresse ne bloque pas la suivante, et ses demandes en attente sont bornées", async () => {
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const avant = pilote.arrivees;
    const premier = preparer("c0", "s", "x");
    await vi.waitFor(() => expect(pilote.arrivees).toBe(avant + 1));
    let parti = false;
    const file = Array.from({ length: EN_ATTENTE_PAR_ADRESSE }, (_, i) => preparerExport(`f${i}`, "s", "x", new Date(), () => parti));
    expect(await refus("f0", "x")).toEqual({ refus: "compte" });
    expect(await refus("f9", "x")).toEqual({ refus: "serveur" });
    pilote.attendre = null;
    expect(await preparer("a")).toBeTruthy();
    // Navigateur fermé pendant l'attente : la demande quitte la file.
    parti = true;
    expect(await Promise.all(file)).toEqual(file.map(() => ({ refus: "serveur" })));
    finir();
    expect(await premier).toBeTruthy();
  });

  it("des préparations longues ne ferment pas l'export aux autres, et finissent à leur durée totale", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const longues = ["c0", "c1"].map((c) => preparer(c).then(() => "prête", (e: Error) => e.message));
    expect(await refus("a")).toEqual({ refus: "serveur" });
    vi.advanceTimersByTime(GARANTIE_MS);
    const troisieme = preparer("a");
    vi.advanceTimersByTime(PREPARATION_MS - GARANTIE_MS + 1);
    finir();
    expect(await Promise.all(longues)).toEqual(["abandon", "abandon"]);
    expect(await troisieme).toBeTruthy();
  });

  it("une adresse n'a qu'une préparation, même longue : elle ne prend pas toutes les places", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const lourdes = [preparer("c0", "s", "x")];
    for (let i = 1; i < PREPARATIONS_LONGUES_MAX; i++) {
      vi.advanceTimersByTime(GARANTIE_MS);
      expect(await refus(`c${i}`, "x")).toEqual({ refus: "serveur" });
    }
    // D'autres adresses gardent les autres places, jusqu'au nombre total.
    for (let i = 1; i < PREPARATIONS_LONGUES_MAX; i++) {
      vi.advanceTimersByTime(GARANTIE_MS);
      lourdes.push(preparer(`c${i}`));
    }
    vi.advanceTimersByTime(GARANTIE_MS);
    expect(await refus("a")).toEqual({ refus: "serveur" });
    finir();
    expect(await Promise.all(lourdes)).toHaveLength(PREPARATIONS_LONGUES_MAX);
    expect(await preparer("a")).toBeTruthy();
  });

  it("derrière un export de la même connexion, l'attente se dit et dure tant qu'il avance ; ailleurs, seules les places comptent", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const avant = pilote.arrivees;
    const lourdes = [preparer("c0", "s", "x"), preparer("c1", "s", "y")];
    await vi.waitFor(() => expect(pilote.arrivees).toBe(avant + 2));
    const vus: Record<string, string[]> = { a: [], b: [], f: [] };
    const demande = (compte: string, adresse: string) => preparerExport(compte, "s", adresse, new Date(), () => false, undefined, LARGE, (suivi) => vus[compte]!.push(suivi));
    const collegue = demande("a", "x");
    const suivant = demande("b", "x");
    // « f » vient d'une autre adresse : elle n'attend qu'une place, rendue quand les deux premières deviennent longues.
    const autre = demande("f", "z");
    expect(vus).toEqual({ a: ["connexion"], b: ["connexion"], f: ["serveur"] });
    // Dix minutes d'un export lourd qui avance : les deux collègues gardent leur tour.
    for (let i = 0; i < 10; i++) { vi.advanceTimersByTime(60_000); pilote.avancer["c0"]!(); }
    expect(vus["a"]).toEqual(["connexion"]);
    pilote.attendre = null;
    finir();
    expect(await Promise.all(lourdes)).toHaveLength(2);
    expect([await collegue, await suivant, await autre].every((r) => "billet" in r)).toBe(true);
    expect(vus).toEqual({ a: ["connexion", "preparation"], b: ["connexion", "preparation"], f: ["serveur", "preparation"] });
    await oublierExport("f");
  });

  it("un export arrêté ne retient ses voisins que le temps d'une attente, puis plus personne passé sa durée totale", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const avant = pilote.arrivees;
    const bloquee = preparer("c0", "s", "x").then(() => "prête", (e: Error) => e.message);
    await vi.waitFor(() => expect(pilote.arrivees).toBe(avant + 1));
    vi.advanceTimersByTime(60_000);
    pilote.avancer["c0"]!();
    let recu: unknown = null;
    void preparerExport("a", "s", "x", new Date(), () => false, undefined, LARGE).then((r) => { recu = r; });
    vi.advanceTimersByTime(ATTENTE_MS - 1000);
    await Promise.resolve();
    expect(recu).toBeNull();
    vi.advanceTimersByTime(1000);
    await vi.waitFor(() => expect(recu).toEqual({ refus: "serveur" }));
    // Jamais revenue de sa lecture : sa durée totale passée, l'adresse retrouve l'export.
    pilote.attendre = null;
    vi.advanceTimersByTime(PREPARATION_MS);
    expect(await preparer("a", "s", "x")).toBeTruthy();
    finir();
    expect(await bloquee).toBe("abandon");
  });

  it("la file d'attente est bornée", async () => {
    let finir = () => {};
    pilote.attendre = new Promise((r) => { finir = r; });
    const deux = [preparer("c0"), preparer("c1")];
    let parti = false;
    const attente = Array.from({ length: EN_ATTENTE_MAX }, (_, i) => preparerExport(`f${i}`, "s", `f${i}`, new Date(), () => parti));
    let repondu = false;
    void preparerExport("a", "s", "a", new Date(), () => false).then((r) => { repondu = "refus" in r; });
    await vi.waitFor(() => expect(repondu).toBe(true));
    parti = true;
    expect(await Promise.all(attente)).toEqual(attente.map(() => ({ refus: "serveur" })));
    finir();
    expect(await Promise.all(deux)).toHaveLength(2);
  });

  it("un disque plein malgré la réserve se dit, une autre panne remonte ; la place est rendue", async () => {
    pilote.panne = Object.assign(new Error("write"), { code: "ENOSPC" });
    expect(await refus("a")).toEqual({ refus: "disque" });
    pilote.panne = Object.assign(new Error("fichier perdu"), { code: "ENOENT" });
    await expect(refus("a")).rejects.toThrow("fichier perdu");
    expect(siens()).toEqual([]);
    pilote.panne = null;
    expect(await preparer("a")).toBeTruthy();
  });

  it("coupe un client qui retient les derniers octets d'un fichier déjà lu", async () => {
    const archive = prendreExport("a", "s", await preparer("a"))!;
    const retient = new Writable({ write() { /* jamais confirmé */ } });
    await expect(envoyerExport("a", archive, retient, rien, { periodeMs: 60_000, octetsParPeriode: 1, totalMs: 200 })).rejects.toThrow();
    expect(retient.destroyed).toBe(true);
    expect(await preparer("a")).toBeTruthy();
  });

  it("referme son dossier s'il est resté ouvert à d'autres utilisateurs", async () => {
    await preparer("a");
    chmodSync(RACINE, 0o755);
    expect(await preparer("a")).toBeTruthy();
    expect(statSync(RACINE).mode & 0o777).toBe(0o700);
  });

  it("compte un réseau IPv6 entier comme une adresse", () => {
    expect([reseau("192.0.2.7"), reseau("::ffff:192.0.2.7"), reseau(null)]).toEqual(["192.0.2.7", "192.0.2.7", ""]);
    expect(new Set(["2001:db8:0:1::5", "2001:0db8::1:a:b:c:d", "2001:DB8:0:1:ffff:0:0:1"].map(reseau))).toEqual(new Set(["2001:db8:0:1"]));
    expect(reseau("2001:db8:0:2::5")).not.toBe(reseau("2001:db8:0:1::5"));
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
      mkdirSync(reste(pid), { recursive: true, mode: 0o700 });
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
