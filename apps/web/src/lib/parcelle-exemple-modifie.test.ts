/** Outil Parcelle (X-268) : un exemple modifié n'est pas perdu sans avertissement ; des bornes posées par l'agent le quittent. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/parcelle/index.html"), "utf8");
interface Donnees { name: string; crs: string; display: object; points: { id: string; x: number | string; y: number | string }[] }
interface Fichiers {
  init(): Promise<void>; open(id: string): Promise<unknown>; newFile(d: Donnees, o?: { exemplePris?: boolean }): Promise<unknown>; changed(): void; flush(): Promise<void>;
  ouvrirExemple(d: Donnees): Promise<unknown>; fermerExemple(): Promise<unknown>; quitterExemple(): void; exempleOuvert(): boolean; isDirty(): boolean; currentId(): string;
}
const donnees = (name: string, x: number | string): Donnees => ({ name, crs: "EPSG:26191", display: {}, points: [{ id: "1", x, y: x }] });

describe("exemple modifié de l'outil Parcelle", () => {
  let ecran: Donnees, ecrits: { id: string; data: Donnees }[], confirmer: ReturnType<typeof vi.fn<() => boolean>>, f: Fichiers;
  beforeEach(async () => {
    ecran = donnees("", ""); ecrits = []; confirmer = vi.fn(() => false);
    const monde = { crypto: globalThis.crypto, setTimeout, clearTimeout, AbortController, TextEncoder, structuredClone } as { ParcelFiles?: { create(o: object): Fichiers } };
    runInNewContext(/<script data-source="project-files\.js">([\s\S]*?)<\/script>/.exec(html)![1]!, monde);
    f = monde.ParcelFiles!.create({
      capture: () => structuredClone(ecran), onLoad: (d: Donnees) => { ecran = structuredClone(d); }, emptyData: () => donnees("", ""),
      onStatus() {}, onList() {}, onBusy() {}, confirmerPerte: () => confirmer(),
      fetch: async (chemin: string, init: { method?: string; body?: string }) => {
        const id = decodeURIComponent(chemin.split("/")[3] ?? "");
        if (init.method === "PUT") { ecrits.push({ id, data: (JSON.parse(init.body!) as { data: Donnees }).data }); return Response.json({ file: { id, revision: 1 } }); }
        return Response.json(id ? { file: { id, revision: 1, data: donnees("Autre", 5) } } : { files: [] });
      },
    });
    await f.init();
    await f.ouvrirExemple(donnees("Exemple", 1));
  });

  it("intact, il se ferme sans question", async () => {
    expect(f.isDirty()).toBe(false);
    await f.fermerExemple();
    expect(f.exempleOuvert()).toBe(false);
    expect(confirmer).not.toHaveBeenCalled();
  });

  it("modifié, chaque geste qui le remplace demande d'abord ; un refus garde la saisie", async () => {
    ecran.points[0]!.x = 2; f.changed();
    expect(f.isDirty()).toBe(true);
    await f.fermerExemple(); await f.open("a"); await f.ouvrirExemple(donnees("Exemple", 1));
    expect(await f.newFile(donnees("Neuve", 9))).toBeNull();
    expect(confirmer).toHaveBeenCalledTimes(4);
    expect([f.exempleOuvert(), ecran.points[0]!.x, ecrits.length]).toEqual([true, 2, 0]);
    confirmer.mockReturnValue(true);
    await f.open("a");
    expect([f.exempleOuvert(), ecran.name, f.currentId()]).toEqual([false, "Autre", "a"]);
  });

  it("« Enregistrer dans le projet » prend l'exemple modifié sans question", async () => {
    ecran.points[0]!.x = 2; f.changed();
    expect(await f.newFile(ecran, { exemplePris: true })).toMatchObject({ revision: 1 });
    expect(confirmer).not.toHaveBeenCalled();
    expect(ecrits.map((e) => e.data.points[0]!.x)).toEqual([2]);
  });

  it("des bornes posées par l'agent quittent l'exemple et s'enregistrent comme une saisie", async () => {
    ecran = donnees("Posée", 7);
    f.quitterExemple(); f.changed();
    expect(f.exempleOuvert()).toBe(false);
    await f.flush();
    expect(ecrits.map((e) => e.data.name)).toEqual(["Posée"]);
    // L'outil de l'agent passe par ce chemin, une fois les bornes validées.
    expect(html).toMatch(/restoreFile\(snapshot\);fileManager\?\.quitterExemple\(\);fileManager\?\.changed\(\);/);
  });
});
