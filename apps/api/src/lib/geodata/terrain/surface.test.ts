/** SRC-4e, lot E2 : lecture attestée d'une surface, sur un fichier synthétique et une base simulée. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PLAFOND_POINTS_SURFACE, verifierRecuSurface, type DemandeSurface } from "@parcours/geodata-model";
import { ecrireFixture, ficheSynthetique } from "./fixtures-synthetiques.js";
import type { Executeur } from "./services.js";
import { StockageTerrain, empreinteFichier } from "./stockage.js";
import { surfaceTerrain } from "./surface.js";

const NODATA = -9999;
let racine: string, stockage: StockageTerrain;
const cles = { petit: "derives/petit.tif", grand: "derives/grand.tif", vide: "derives/vide.tif" };
const empreintes = {} as Record<keyof typeof cles, string>;

beforeAll(async () => {
  racine = mkdtempSync(join(tmpdir(), "surface-terrain-"));
  stockage = new StockageTerrain(racine);
  await stockage.preparer();
  // La valeur d'une cellule est son rang : toute moyenne ou tout décalage se verrait. La cellule (2, 1) est une lacune.
  ecrireFixture(stockage.chemin(cles.petit), { largeur: 8, hauteur: 6, pas: 1, origine: [0, 6], valeur: (c, l) => (c === 2 && l === 1 ? NODATA : 100 * l + c) });
  ecrireFixture(stockage.chemin(cles.grand), { largeur: 401, hauteur: 300, pas: 1, origine: [0, 300], valeur: (c, l) => 1000 * l + c });
  ecrireFixture(stockage.chemin(cles.vide), { largeur: 4, hauteur: 4, pas: 1, origine: [0, 4], valeur: () => NODATA });
  for (const k of Object.keys(cles) as (keyof typeof cles)[]) empreintes[k] = (await empreinteFichier(stockage.chemin(cles[k]))).empreinte;
});
afterAll(() => rmSync(racine, { recursive: true, force: true }));

function base(fichier: keyof typeof cles, o: { distant?: boolean; droits?: (lecture: number) => Record<string, string>; pendant?: () => void; absente?: boolean } = {}) {
  let lectures = 0;
  return { query: async (sql: string, args: [number[], number[]]) => {
    if (sql.includes("ST_Dump")) { o.pendant?.(); return { rows: args[0].map((x, i) => ({ x, y: args[1][i] })) }; }
    if (sql.includes("SELECT empreinte")) return { rows: [{ empreinte: empreintes[fichier] }] };
    if (!sql.includes("WHERE v.id = $1")) throw new Error("Sélection automatique interdite");
    if (o.absente) return { rows: [] };
    const droits = o.droits?.(++lectures) ?? { consultation: "autorise", calcul: "autorise" };
    return { rows: [{ id: "temoin", altitude: cles[fichier], produit: "MNT", etat_le: new Date(0), srid_natif: 2056,
      reference_verticale: { statut: "non-declaree" }, entete: { geographique: false, pas: [1, 1], bornes: [0, 0, 8, 6] }, nodata: NODATA,
      declaration: ficheSynthetique({ droits, acquisition: { methode: o.distant ? "distant" : "depot" } }) }] };
  } } as unknown as Executeur;
}
const demande = (fichier: keyof typeof cles, o: Partial<DemandeSurface> = {}): DemandeSurface =>
  ({ versionId: "temoin", empreinte: empreintes[fichier], produit: "MNT", emprise: [0, 0, 8, 6], facteur: 1, ...o });

describe("surface attestée", () => {
  it("rend les cellules natives, la lacune à null et un reçu que l'hôte accepte", async () => {
    const d = demande("petit");
    const r = await surfaceTerrain(base("petit"), stockage, d);
    expect(r.grille).toEqual({ largeur: 8, hauteur: 6, origine: [0, 6], pas: [1, 1], facteur: 1 });
    expect(r.valeurs).toEqual(Array.from({ length: 48 }, (_, i) => (i === 10 ? null : 100 * Math.floor(i / 8) + (i % 8))));
    expect(r.couverture).toEqual({ valides: 47, lues: 48 });
    expect(verifierRecuSurface(JSON.parse(JSON.stringify(r)), d)).toMatchObject({ ok: true });
  });

  it("refuse un fichier rangé du sud au nord au lieu de le retourner", async () => {
    const cle = "derives/petit-retourne.tif", octets = Buffer.from(ecrireFixture(stockage.chemin(cle), { largeur: 8, hauteur: 6, pas: 1, origine: [0, 6] }));
    // Même fichier, pas vertical négatif dans ModelPixelScale : la première ligne devient la plus au sud.
    const motif = Buffer.alloc(16); motif.writeDoubleLE(1, 0); motif.writeDoubleLE(1, 8);
    const motifBE = Buffer.alloc(16); motifBE.writeDoubleBE(1, 0); motifBE.writeDoubleBE(1, 8);
    const le = octets.indexOf(motif), be = octets.indexOf(motifBE);
    if (le >= 0) octets.writeDoubleLE(-1, le + 8); else octets.writeDoubleBE(-1, be + 8);
    writeFileSync(stockage.chemin(cle), octets);
    const empreinte = (await empreinteFichier(stockage.chemin(cle))).empreinte, avant = cles.petit, attendue = empreintes.petit;
    cles.petit = cle; empreintes.petit = empreinte;
    try { await expect(surfaceTerrain(base("petit"), stockage, demande("petit", { emprise: [0, 6, 8, 12] }))).rejects.toMatchObject({ code: "grille_non_orientee" }); } finally { cles.petit = avant; empreintes.petit = attendue; }
  });

  it("décime sans moyenne et se limite à la fenêtre demandée", async () => {
    const r = await surfaceTerrain(base("petit"), stockage, demande("petit", { emprise: [2, 0, 7, 5], facteur: 2 }));
    expect(r.grille).toEqual({ largeur: 3, hauteur: 3, origine: [2, 5], pas: [1, 1], facteur: 2 });
    // La première cellule est la lacune : elle n'est pas remplacée par sa voisine.
    expect(r.valeurs).toEqual([null, 104, 106, 302, 304, 306, 502, 504, 506]);
  });

  it("refuse au-delà du plafond en donnant le facteur qui tient, puis lit avec ce facteur", async () => {
    const d = demande("grand", { emprise: [0, 0, 401, 300] as never });
    const e = await surfaceTerrain(base("grand"), stockage, d).catch((x: unknown) => x);
    expect(e).toMatchObject({ statut: 413, code: "facteur_insuffisant", details: { facteurMinimal: 2 } });
    const r = await surfaceTerrain(base("grand"), stockage, { ...d, facteur: 2 });
    expect(r.valeurs.length).toBe(201 * 150);
    expect(r.valeurs.length).toBeLessThanOrEqual(PLAFOND_POINTS_SURFACE);
    expect(r.valeurs[201 * 149 + 200]).toBe(298_400);
  });

  it("chaque refus a son code et ne rend aucune valeur", async () => {
    const lire = (ex: Executeur, o: Partial<DemandeSurface> = {}, f: keyof typeof cles = "petit", s: StockageTerrain | null = stockage) => surfaceTerrain(ex, s, demande(f, o));
    await expect(lire(base("petit", { absente: true }))).rejects.toMatchObject({ statut: 404, code: "not_found" });
    await expect(lire(base("petit"), { empreinte: "b".repeat(64) })).rejects.toMatchObject({ statut: 409, code: "empreinte_divergente" });
    await expect(lire(base("petit"), { produit: "MNS" })).rejects.toMatchObject({ statut: 409, code: "produit_incompatible" });
    await expect(lire(base("petit", { distant: true }))).rejects.toMatchObject({ statut: 409, code: "derive_absent" });
    await expect(lire(base("petit"), {}, "petit", null)).rejects.toMatchObject({ statut: 503, code: "terrain_indisponible" });
    for (const calcul of ["refuse", "inconnu"]) {
      await expect(lire(base("petit", { droits: () => ({ consultation: "autorise", calcul }) }))).rejects.toMatchObject({ statut: 403, code: "usage_refuse" });
    }
    // Droit perdu pendant la lecture : la confirmation refuse.
    await expect(lire(base("petit", { droits: (n) => ({ consultation: "autorise", calcul: n === 1 ? "autorise" : "refuse" }) }))).rejects.toMatchObject({ code: "usage_refuse" });
    await expect(lire(base("vide"), {}, "vide")).rejects.toMatchObject({ statut: 422, code: "surface_sans_donnee" });
    await expect(lire(base("petit"), { emprise: [20, 20, 21, 21] })).rejects.toMatchObject({ statut: 422, code: "surface_sans_donnee" });
  });

  it("un fichier substitué sous la même clé est refusé", async () => {
    const d = demande("petit"), chemin = stockage.chemin(cles.petit);
    await expect(surfaceTerrain(base("petit", { pendant: () => writeFileSync(chemin, "altéré") }), stockage, d)).rejects.toMatchObject({ code: "empreinte_divergente" });
  });
});
