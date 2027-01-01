import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DemandeCourante, refusDeLEtude } from "./demande-courante";

/** Promesse résolue à la main : la réponse arrive quand le test le décide. */
function differee<T>() {
  let resoudre!: (v: T) => void, rejeter!: (e: unknown) => void;
  const promesse = new Promise<T>((ok, ko) => { resoudre = ok; rejeter = ko; });
  return { promesse, resoudre, rejeter };
}

describe("L16-5 · réponse tardive ignorée", () => {
  it("une réponse d'une ancienne demande ne remplace jamais la nouvelle", async () => {
    const course = new DemandeCourante();
    const ancienne = differee<string>(), nouvelle = differee<string>();
    const a = course.lancer(() => ancienne.promesse);
    const b = course.lancer(() => nouvelle.promesse);
    nouvelle.resoudre("nouvelle");
    ancienne.resoudre("ancienne");
    expect(await b).toEqual({ retenue: true, ok: true, valeur: "nouvelle" });
    expect(await a).toEqual({ retenue: false });
  });

  it("l'ancienne demande est interrompue au lancement de la nouvelle", () => {
    const course = new DemandeCourante();
    let signal: AbortSignal | undefined;
    void course.lancer(s => { signal = s; return new Promise(() => {}); });
    void course.lancer(() => new Promise(() => {}));
    expect(signal?.aborted).toBe(true);
  });

  it("une erreur tardive d'une ancienne demande est ignorée aussi", async () => {
    const course = new DemandeCourante();
    const ancienne = differee<string>();
    const a = course.lancer(() => ancienne.promesse);
    const b = course.lancer(async () => "nouvelle");
    ancienne.rejeter(new Error("tard"));
    expect(await a).toEqual({ retenue: false });
    expect(await b).toEqual({ retenue: true, ok: true, valeur: "nouvelle" });
  });

  it("annuler : la demande s'interrompt, sa réponse est ignorée et l'état dit « annulée »", async () => {
    const course = new DemandeCourante();
    const d = differee<number>();
    let signal: AbortSignal | undefined;
    const a = course.lancer(s => { signal = s; return d.promesse; });
    expect(course.enCours).toBe(true);
    expect(course.annuler()).toBe(true);
    expect(signal?.aborted).toBe(true);
    expect(course.enCours).toBe(false);
    expect(course.annulee).toBe(true);
    d.resoudre(3);
    expect(await a).toEqual({ retenue: false });
    expect(course.annuler()).toBe(false);
  });

  it("oublier (paramètres changés) interrompt sans état d'annulation ; relancer efface l'annulation", async () => {
    const course = new DemandeCourante();
    void course.lancer(() => new Promise(() => {}));
    course.annuler();
    expect(course.annulee).toBe(true);
    const r = course.lancer(async () => 1);
    expect(course.annulee).toBe(false);
    expect(await r).toEqual({ retenue: true, ok: true, valeur: 1 });
    void course.lancer(() => new Promise(() => {}));
    course.oublier();
    expect(course.enCours).toBe(false);
    expect(course.annulee).toBe(false);
  });

  it("mesures de variantes : un refus rendu pour une autre étude n'est jamais montré sur l'étude courante", () => {
    const refus = [{ code: "variant_outside_study", motif: "dehors" }] as never[];
    expect(refusDeLEtude({ etude: "A", refus }, "A")).toBe(refus);
    expect(refusDeLEtude({ etude: "A", refus }, "B")).toEqual([]);
    expect(refusDeLEtude({ etude: "A", refus }, undefined)).toEqual([]);
    expect(refusDeLEtude(null, "A")).toEqual([]);
  });

  it("ratios, mobilité, profil et contraintes passent par la même course, avec l'annulation", () => {
    for (const f of ["RatiosSpatiaux.tsx", "MobiliteServices.tsx", "ProfilTerrain.tsx", "ContraintesSite.tsx"]) {
      const source = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
      expect(source, f).toMatch(/new DemandeCourante\(\)/);
      expect(source, f).toMatch(/\.annuler\(\)/);
      expect(source, f).toMatch(/<CalculAnnule/);
    }
  });

  it("mobilité : un autre site ou un autre usage interrompt la demande en cours et retire le résultat", () => {
    const source = readFileSync(new URL("./MobiliteServices.tsx", import.meta.url), "utf8");
    expect(source).toMatch(/useLayoutEffect\(\(\) => \{\s*effacer\(\);\s*\}, \[site\?\.id, site\?\.revision, offreSeule\]\)/);
    expect(source).toMatch(/function effacer\(\) \{ course\.current\.oublier\(\);/);
  });

  it("mesures de variantes : les refus portent l'étude qui les a rendus", () => {
    const persistance = readFileSync(new URL("./PersistanceEtude.tsx", import.meta.url), "utf8");
    const analyse = readFileSync(new URL("./AnalyseSites.tsx", import.meta.url), "utf8");
    expect(persistance).toMatch(/signalerRefus\(\{ etude: cible\.id, refus \}\)/);
    expect(analyse).toMatch(/refusDeLEtude\(/);
  });
});
