/**
 * Sonde de vie du terrain-worker `--continu` : battement écrit par la boucle, verdict de la sonde selon son âge. Fichiers
 * dans un répertoire temporaire du test ; aucune base, aucun réseau.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cheminBattement, ecrireBattement, MARGE_PAUSE_S, TOUR_MAX_S_DEFAUT, tourMaxS, travailleurContinuPresent, verdictBattement } from "./battement-travailleur.js";

let dossier = "";
beforeEach(() => { dossier = mkdtempSync(join(tmpdir(), "battement-")); });
afterEach(() => { rmSync(dossier, { recursive: true, force: true }); });

const T0 = new Date("2026-12-21T23:00:00.000Z");
const plus = (s: number) => new Date(T0.getTime() + s * 1000);
const battement = (etape: "tour" | "pause", pauseMs = 300_000) => JSON.stringify({ version: 1, pid: 7, etape, le: T0.toISOString(), pauseMs });

describe("battement du travailleur", () => {
  it("écriture atomique : le fichier contient un battement complet, sans fichier temporaire laissé", () => {
    const chemin = join(dossier, "terrain.battement");
    ecrireBattement(chemin, "pause", 300_000, T0);
    expect(JSON.parse(readFileSync(chemin, "utf8"))).toEqual({ version: 1, pid: process.pid, etape: "pause", le: T0.toISOString(), pauseMs: 300_000 });
    ecrireBattement(chemin, "tour", 300_000, plus(300));
    expect(JSON.parse(readFileSync(chemin, "utf8"))).toMatchObject({ etape: "tour", le: plus(300).toISOString() });
    expect(readdirSync(dossier)).toEqual(["terrain.battement"]);
  });

  it("chemin : variable d'environnement, sinon le répertoire temporaire du conteneur", () => {
    expect(cheminBattement({ GEODATA_TERRAIN_BATTEMENT: "/run/x.battement" })).toBe("/run/x.battement");
    expect(cheminBattement({})).toBe(join(tmpdir(), "fadi-terrain-worker.battement"));
  });

  it("durée maximale d'un tour : 60 à 86400 s, sinon 7200 s", () => {
    expect(tourMaxS({})).toBe(TOUR_MAX_S_DEFAUT);
    expect(tourMaxS({ GEODATA_TERRAIN_TOUR_MAX_S: "600" })).toBe(600);
    for (const v of ["59", "86401", "abc", "120.5", ""]) expect(tourMaxS({ GEODATA_TERRAIN_TOUR_MAX_S: v }), v).toBe(TOUR_MAX_S_DEFAUT);
  });
});

describe("verdict de la sonde", () => {
  it("travailleur ponctuel : vivant, aucun battement attendu", () => {
    expect(verdictBattement(null, { continu: false, maintenant: T0 })).toMatchObject({ vivant: true, message: expect.stringMatching(/ponctuel/) });
  });

  it("continu sans battement ou battement illisible : mort", () => {
    expect(verdictBattement(null, { continu: true, maintenant: T0 }).vivant).toBe(false);
    for (const c of ["", "{", "null", "[]", "3", JSON.stringify({ version: 2, etape: "pause", le: T0.toISOString(), pauseMs: 1 }),
      JSON.stringify({ version: 1, etape: "attente", le: T0.toISOString(), pauseMs: 1 }), JSON.stringify({ version: 1, etape: "pause", le: "hier", pauseMs: 1 }),
      JSON.stringify({ version: 1, etape: "pause", le: T0.toISOString(), pauseMs: -1 })]) {
      expect(verdictBattement(c, { continu: true, maintenant: T0 }), c).toEqual({ vivant: false, message: "Battement illisible." });
    }
  });

  it("en pause : vivant jusqu'à la pause plus la marge, figé au-delà", () => {
    const limite = 300 + MARGE_PAUSE_S;
    expect(verdictBattement(battement("pause"), { continu: true, maintenant: plus(limite) })).toEqual({ vivant: true, message: `En pause depuis ${limite} s (limite ${limite} s).` });
    expect(verdictBattement(battement("pause"), { continu: true, maintenant: plus(limite + 1) })).toMatchObject({ vivant: false, message: expect.stringMatching(/^Battement figé/) });
  });

  it("en tour : un long traitement reste vivant jusqu'à la durée maximale, bloqué au-delà", () => {
    expect(verdictBattement(battement("tour"), { continu: true, maintenant: plus(TOUR_MAX_S_DEFAUT) }).vivant).toBe(true);
    expect(verdictBattement(battement("tour"), { continu: true, maintenant: plus(TOUR_MAX_S_DEFAUT + 1) })).toMatchObject({ vivant: false, message: expect.stringMatching(/^Tour bloqué/) });
    expect(verdictBattement(battement("tour"), { continu: true, maintenant: plus(601), tourMaxS: 600 }).vivant).toBe(false);
  });

  it("une horloge en arrière ne rend pas un âge négatif", () => {
    expect(verdictBattement(battement("pause"), { continu: true, maintenant: plus(-30) })).toMatchObject({ vivant: true, message: expect.stringMatching(/depuis 0 s/) });
  });
});

describe("présence du travailleur continu (/proc)", () => {
  const processus = (pid: string, args: string[]) => { mkdirSync(join(dossier, pid)); writeFileSync(join(dossier, pid, "cmdline"), `${args.join("\0")}\0`); };

  it("reconnaît l'argument exact --continu, pas --continu-acquisitions ni un autre processus", () => {
    processus("1", ["node", "apps/api/dist/terrain-sonde-vie.js"]);
    processus("12", ["node", "apps/api/dist/geodata-acquisitions.js", "--continu-acquisitions"]);
    mkdirSync(join(dossier, "self"));
    expect(travailleurContinuPresent(dossier)).toBe(false);
    processus("40", ["node", "apps/api/dist/geodata-terrain.js", "--exports", "--continu"]);
    expect(travailleurContinuPresent(dossier)).toBe(true);
  });

  it("un /proc illisible ou un processus disparu ne fait pas échouer la sonde", () => {
    expect(travailleurContinuPresent(join(dossier, "absent"))).toBe(false);
    mkdirSync(join(dossier, "99"));
    expect(travailleurContinuPresent(dossier)).toBe(false);
  });
});
