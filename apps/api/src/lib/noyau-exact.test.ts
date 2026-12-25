import { ErreurExacte, MoteurExact } from "@parcours/geometry-exact";
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { CalculTropLourd, noyauExact, NoyauExactIndisponible, TROP_LOURD } from "./noyau-exact.js";
import { avecPlaceDeCalcul, occupationCalcul, PLACES_CALCUL } from "./places-calcul.js";
import { surveillanceStudio } from "./studio-surveillance.js";

const carre = (x: number, c = 2) => [{ x, y: 0 }, { x: x + c, y: 0 }, { x: x + c, y: c }, { x, y: c }];
const boite = (x: number) => ({ extrusion: { profil: carre(x), z0: 0, hauteur: 2 } });
const union = { type: "booleen", op: "union", a: boite(0), b: boite(1) };
/** Colonne à très nombreuses faces : un calcul bien plus long que l'arrivée d'une autre demande. */
const roue = (n: number, r: number) => Array.from({ length: n }, (_, i) => ({ x: (i % 2 ? r : r * 0.97) * Math.cos((2 * Math.PI * i) / n), y: (i % 2 ? r : r * 0.97) * Math.sin((2 * Math.PI * i) / n) }));
const lourd = { type: "booleen", op: "soustraction", a: { extrusion: { profil: roue(1200, 5), z0: 0, hauteur: 3 } }, b: { extrusion: { profil: roue(1100, 4.95), z0: -1, hauteur: 5 } } };
const exact = () => surveillanceStudio.observer().noyaux.find((n) => n.noyau === "exact")!;

describe("noyau exact dans son propre processus", () => {
  it("mêmes résultats que dans l'API : solide, STEP d'un solide, STEP de pièces", async () => {
    const ici = await MoteurExact.charger();
    const attendu = ici.executer(union);
    const rendu = await noyauExact.executer(union);
    expect(rendu).toEqual(attendu);
    const pose = { x: 1, y: 2, angleDeg: 30 };
    const sansDate = (s: string) => s.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/g, "");
    expect(sansDate(await noyauExact.exporterStep(rendu.brep, pose))).toBe(sansDate(ici.exporterStep(attendu.brep, pose)));
    const pieces = [{ nom: "Bloc", solides: [boite(0)] }], options = { horodatage: "2026-12-25T00:00:00", nomFichier: "essai.step" };
    expect(await noyauExact.exporterStepPieces(pieces, options)).toBe(ici.exporterStepPieces(pieces, options));
    // Chargé une fois pour ces trois calculs ; sa mémoire est celle du noyau, pas celle de l'API.
    expect(exact()).toMatchObject({ chargements: 1, echecsChargement: 0 });
    expect(exact().memoireApresChargement!.rss).toBeGreaterThan(exact().memoireAvantChargement!.rss);
  }, 60_000);

  it("une opération mal décrite garde son chemin et son message", async () => {
    const mauvais = { ...union, a: { extrusion: { profil: [], z0: 0, hauteur: 2 } } };
    const ici = await MoteurExact.charger();
    const attendue = (() => { try { ici.executer(mauvais); } catch (e) { return e as ErreurExacte; } throw new Error("refus attendu"); })();
    const e = await noyauExact.executer(mauvais).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErreurExacte);
    expect({ chemin: (e as ErreurExacte).chemin, message: (e as ErreurExacte).message }).toEqual({ chemin: attendue.chemin, message: attendue.message });
  }, 60_000);

  it("un calcul trop long est arrêté ; l'API répond pendant ce temps, et le calcul suivant aboutit", async () => {
    let pire = 0, dernier = performance.now();
    const battement = setInterval(() => { const t = performance.now(); pire = Math.max(pire, t - dernier); dernier = t; }, 5);
    const debut = performance.now();
    await expect(noyauExact.executer(lourd, { delai: 300 })).rejects.toThrow(TROP_LOURD);
    const duree = performance.now() - debut;
    clearInterval(battement);
    expect(duree).toBeGreaterThanOrEqual(300);
    expect(pire).toBeLessThan(duree / 2);
    expect((await noyauExact.executer(union)).volume).toBeCloseTo(12, 9);
    expect(exact().chargements).toBe(2);
  }, 60_000);

  it("pendant un enregistrement, le calcul n'attend pas de place ; un export attend la sienne ; toutes sont rendues", async () => {
    const step = (await noyauExact.executer(union)).brep;
    let finir!: () => void;
    const fin = new Promise<void>((r) => { finir = r; });
    const pleins = Array.from({ length: PLACES_CALCUL }, () => avecPlaceDeCalcul(() => fin));
    let exporte = false;
    const envoi = noyauExact.exporterStep(step).then((s) => { exporte = true; return s; });
    let essaye = false;
    const essai = noyauExact.executer(union, { enEcriture: false }).then(() => { essaye = true; });
    expect((await noyauExact.executer(union)).solides).toBe(1);
    expect([exporte, essaye]).toEqual([false, false]);
    finir();
    expect(await envoi).toContain("ISO-10303-21");
    await Promise.all([...pleins, essai]);
    expect(occupationCalcul()).toEqual({ enCours: 0, enAttente: 0 });
  }, 60_000);

  it("noyau arrêté du dehors : la demande est à refaire, le solide n'est pas dit trop lourd ; un export trop lourd porte sa raison", async () => {
    await noyauExact.executer(union);
    const calcul = noyauExact.executer(lourd).catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 200));
    expect(spawnSync("pkill", ["-KILL", "-P", String(process.pid), "-f", "noyau-exact"]).status).toBe(0);
    expect(await calcul).toBeInstanceOf(NoyauExactIndisponible);
    expect(await noyauExact.executer(lourd, { delai: 300 }).catch((e: unknown) => e)).toBeInstanceOf(CalculTropLourd);
  }, 60_000);

  it("trop de demandes ensemble : les dernières sont à refaire, sans rien dire du solide", async () => {
    const issues = await Promise.allSettled(Array.from({ length: 24 }, () => noyauExact.executer(union)));
    const refusees = issues.filter((i) => i.status === "rejected");
    expect(refusees).toHaveLength(19);
    for (const r of refusees) expect((r as PromiseRejectedResult).reason).toBeInstanceOf(NoyauExactIndisponible);
    expect(occupationCalcul()).toEqual({ enCours: 0, enAttente: 0 });
  }, 60_000);
});
