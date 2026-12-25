/** Export GeoTIFF du terrain (GWS-409) : une cellule sans mesure ne sort jamais comme une altitude, bords compris. Exige GDAL, comme `derives-gdal.test.ts`. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { fromFile } from "geotiff";
import { decouperGeotiff, ecrireGrille, fenetreExport } from "./exports.js";
import { ecrireFixture } from "./fixtures-synthetiques.js";

const gdal = (() => { try { execFileSync("gdalinfo", ["--version"]); return true; } catch { return false; } })();
const dossier = mkdtempSync(join(tmpdir(), "terrain-export-"));
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

async function lire(chemin: string) {
  const t = await fromFile(chemin);
  try {
    const i = await t.getImage();
    return { largeur: i.getWidth(), hauteur: i.getHeight(), nodata: i.getGDALNoData(), bornes: i.getBoundingBox() as [number, number, number, number], valeurs: Array.from(((await i.readRasters({ samples: [0] })) as unknown as [ArrayLike<number>])[0]) };
  } finally { await t.close?.(); }
}

describe("fenêtre d'export", () => {
  it("se tient dans la grille du relief ; hors de la grille, rien", () => {
    expect(fenetreExport([-5, 2, 8, 20], [0, 0, 10, 10])).toEqual([0, 2, 8, 10]);
    expect(fenetreExport([11, 0, 20, 10], [0, 0, 10, 10])).toBeNull();
  });
});

describe.skipIf(!gdal)("découpe d'un original dont seule la fiche déclare la valeur « sans donnée »", () => {
  it("la valeur est écrite au fichier, et un bord ajouté n'est jamais 0", async () => {
    const balise = join(dossier, "balise.tif"), original = join(dossier, "original.tif");
    ecrireFixture(balise, { largeur: 40, hauteur: 30, valeur: (c) => (c === 5 ? -9999 : 500) });
    execFileSync("gdal_translate", ["-q", "-a_nodata", "none", balise, original]);
    const o = await lire(original);
    expect(o.nodata).toBeNull();
    const [x0, y0, x1, y1] = o.bornes, pas = (x1 - x0) / o.largeur;

    const entier = join(dossier, "entier.tif");
    const fenetre = fenetreExport([x0 - 3 * pas, y0 - 3 * pas, x1 + 3 * pas, y1 + 3 * pas], o.bornes)!;
    await decouperGeotiff({ source: original, cible: entier, fenetre, nodata: -9999, srs: null, metadonnees: { FADI_UNITE_VERTICALE: "m" } });
    const e = await lire(entier);
    expect([e.largeur, e.hauteur, e.nodata]).toEqual([o.largeur, o.hauteur, -9999]);
    expect(e.valeurs).toEqual(o.valeurs);

    const deborde = join(dossier, "deborde.tif");
    await decouperGeotiff({ source: original, cible: deborde, fenetre: [x0 - 3 * pas, y0, x1, y1], nodata: -9999, srs: null, metadonnees: {} });
    const d = await lire(deborde);
    expect(d.largeur).toBe(o.largeur + 3);
    expect(d.valeurs).not.toContain(0);
    expect(d.valeurs.filter((v) => v === -9999)).toHaveLength(4 * o.hauteur);
  });
});

describe.skipIf(!gdal)("grille du fond mondial lue à la demande (GWS-448)", () => {
  it.each([[-9999, -9999], [NaN, NaN]])("place, pas, valeurs, repère et attribution gardés ; « sans donnée » écrit (%s)", async (nodata, attendu) => {
    const provisoire = join(dossier, `grille${nodata}.tif`), cible = join(dossier, `zone${nodata}.tif`), pas = 1 / 3600;
    const valeurs = Float32Array.from({ length: 12 }, (_, i) => (i === 5 ? nodata : 100 + i));
    await ecrireGrille(provisoire, { ouest: 8, nord: 47, pasX: pas, pasY: pas, largeur: 4, hauteur: 3, valeurs, nodata });
    await decouperGeotiff({ source: provisoire, cible, fenetre: [8, 47 - 3 * pas, 8 + 4 * pas, 47], nodata, srs: null, metadonnees: { FADI_VERSION: "gdtv_essai", FADI_ATTRIBUTION: "Attribution d'essai" } });
    const l = await lire(cible);
    expect([l.largeur, l.hauteur, l.nodata]).toEqual([4, 3, attendu]);
    expect(l.valeurs).toEqual(Array.from(valeurs));
    expect(l.bornes[0]).toBeCloseTo(8, 9);
    expect(l.bornes[3]).toBeCloseTo(47, 9);
    const infos = execFileSync("gdalinfo", [cible]).toString();
    expect(infos).toMatch(/WGS 84/);
    expect(infos).toContain("FADI_VERSION=gdtv_essai");
    expect(infos).toContain("FADI_ATTRIBUTION=Attribution d'essai");
  });
});
