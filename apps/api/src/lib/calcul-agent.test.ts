import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newStudioDocument, type StudioCommand } from "@parcours/atelier-model";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import type { IssueAPart, TravailAPart } from "./lecture-a-part.js";

/** Lecture à part réelle, sauf quand un essai doit tenir un calcul en cours. */
const { tenir } = vi.hoisted(() => ({ tenir: { faire: null as null | ((t: TravailAPart) => Promise<IssueAPart<unknown>>) } }));
vi.mock("./lecture-a-part.js", async (original) => {
  const vrai = await original<typeof import("./lecture-a-part.js")>();
  return { ...vrai, executerAPart: (t: TravailAPart) => (tenir.faire ?? vrai.executerAPart)(t) };
});
import { ATTENTE_COMPTE_MAX, CALCULS_SIMULTANES, calculerPourAgent } from "./calcul-agent.js";

const document = { ...newStudioDocument("d"), objects: [{ id: "l", type: "line" as const, start: { x: 0, y: 0 }, end: { x: 4, y: 0 } }] };
const emprises = { genre: "emprises-studio" as const, document };
/** Volume fermé de 60 faces, 15 360 triangles une fois subdivisé quatre fois. */
function volume(id: string, ox: number) {
  const n = 10, k = 3, sommets = [{ x: ox, y: 0, z: 1 }], faces: [number, number, number][] = [], v = (j: number, i: number) => 1 + (j - 1) * n + (i % n);
  for (let j = 1; j <= k; j++) for (let i = 0; i < n; i++) sommets.push({ x: ox + Math.sin((Math.PI * j) / (k + 1)) * Math.cos((2 * Math.PI * i) / n), y: Math.sin((Math.PI * j) / (k + 1)) * Math.sin((2 * Math.PI * i) / n), z: Math.cos((Math.PI * j) / (k + 1)) });
  sommets.push({ x: ox, y: 0, z: -1 });
  for (let i = 0; i < n; i++) {
    faces.push([0, v(1, i), v(1, i + 1)], [v(k, i), sommets.length - 1, v(k, i + 1)]);
    for (let j = 1; j < k; j++) faces.push([v(j, i), v(j + 1, i), v(j + 1, i + 1)], [v(j, i), v(j + 1, i + 1), v(j, i + 1)]);
  }
  return { id, type: "surface-subdivision" as const, sommets, faces, niveau: 4 };
}
const creer = (id: string, layerId?: string): StudioCommand => ({ toolId: "studio.dessin.ligne", params: { id, type: "line", start: { x: 0, y: 3 }, end: { x: 1, y: 3 }, ...(layerId ? { layerId } : {}) } });

afterEach(() => { tenir.faire = null; });

describe("calculs d'un agent hors du processus de l'API", () => {
  it("[+] emprises et aperçus sont rendus par le programme à part ; le bilan compte tous les éléments non dessinés", async () => {
    expect(await calculerPourAgent("a", emprises)).toMatchObject({ etat: "emprises", emprises: { objets: [{ id: "l", etat: "evalue" }], objetsOmis: 0 } });
    // 130 lignes créées sur un calque masqué : toutes changées, aucune dessinée.
    const layers = [{ id: "k", name: "Masqué", visible: false, locked: false }];
    const r = await calculerPourAgent("a", { genre: "apercu-studio", document: { ...document, layers }, commandes: Array.from({ length: 130 }, (_, i) => creer(`m${i}`, "k")) });
    expect(r).toMatchObject({ etat: "image", image: { nombres: { crees: 130, nonDessines: 130 } } });
    expect(r.etat === "image" && [r.image.crees.length, r.image.nonDessines.length, r.image.nonDessines[0]]).toEqual([100, 100, { id: "m0", motif: "calque masqué" }]);
    const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    expect(await calculerPourAgent("a", { genre: "apercu-planche", modele: m, version: 3, demande: { versionBase: 2 } })).toEqual({ etat: "non_evalue", motif: "invalide" });
  }, 30_000);

  it("[−] calcul arrêté à son délai : l'API répond pendant ce temps, et le calcul suivant se fait", async () => {
    const lourd = { ...newStudioDocument("d"), subdivisions: Array.from({ length: 30 }, (_, i) => volume(`b${i}`, i * 3)) };
    let tours = 0;
    const battement = setInterval(() => { tours += 1; }, 20);
    const r = await calculerPourAgent("a", { genre: "emprises-studio", document: lourd }, 300);
    clearInterval(battement);
    expect(r).toEqual({ etat: "trop_lourd" });
    expect(tours).toBeGreaterThan(5);
    expect(await calculerPourAgent("a", emprises)).toMatchObject({ etat: "emprises" });
  });

  it("[−] volumes subdivisés en nombre : refusés avant d'être maillés, par l'aperçu comme par les emprises", async () => {
    const lourd = { ...newStudioDocument("d"), subdivisions: Array.from({ length: 120 }, (_, i) => volume(`b${i}`, i * 3)) };
    expect(await calculerPourAgent("a", { genre: "apercu-studio", document: lourd, commandes: [creer("n")] })).toEqual({ etat: "non_evalue", motif: "dessin_trop_lourd" });
    const r = await calculerPourAgent("a", { genre: "emprises-studio", document: lourd });
    const etats = r.etat === "emprises" ? r.emprises.objets.map((o) => o.etat) : [];
    expect([etats.filter((e) => e === "evalue").length, etats.filter((e) => e === "non_evalue").length]).toEqual([32, 88]);
  }, 30_000);

  it("[−] un calcul à la fois par compte, deux en tout ; les autres comptes passent, l'attente est bornée", async () => {
    const finir: (() => void)[] = [];
    tenir.faire = () => new Promise((r) => finir.push(() => r({ etat: "indisponible" })));
    const a = Array.from({ length: ATTENTE_COMPTE_MAX + 2 }, () => calculerPourAgent("a", emprises));
    expect(finir).toHaveLength(1);
    expect(await a.at(-1)).toEqual({ etat: "occupe" });
    const b = calculerPourAgent("b", emprises), c = calculerPourAgent("c", emprises);
    expect(finir).toHaveLength(CALCULS_SIMULTANES);
    // Une place rendue va au compte qui attend, jamais à un second calcul d'un compte déjà servi.
    finir[1]!();
    await b;
    await vi.waitFor(() => expect(finir).toHaveLength(3));
    finir[2]!();
    expect(await c).toEqual({ etat: "indisponible" });
    for (let i = 0; i < finir.length || i < ATTENTE_COMPTE_MAX + 3; i++) { await vi.waitFor(() => expect(finir.length).toBeGreaterThan(i)); finir[i]!(); }
    await Promise.all(a);
  });
  it("assemble un fil à part sans base, sans réseau ni fichier : tout ce qu'il embarque est relevé, pas seulement son texte", async () => {
    const { metafile } = await build({
      entryPoints: [fileURLToPath(new URL("./calcul-agent.worker.ts", import.meta.url))],
      bundle: true, platform: "node", format: "esm", target: "node22", write: false, metafile: true, logLevel: "silent", 
      external: ["occt-wasm"],
      alias: Object.fromEntries(["domain-model", "core-geometry", "geometry-exact", "geodata-model"].map((p) => [`@parcours/${p}`, fileURLToPath(new URL(`../../../../packages/${p}/src/index.ts`, import.meta.url))])),
    });
    const [sortie] = Object.values(metafile.outputs);
    // La compression de l'image PNG, rien d'autre.
    expect([...new Set(sortie!.imports.filter((i) => i.external).map((i) => i.path))].sort()).toEqual(["node:zlib"]);
    expect(Object.keys(metafile.inputs).filter((f) => /\/db\/|drizzle|[\\/]pg[\\/]/.test(f))).toEqual([]);
  }, 30_000);
});
