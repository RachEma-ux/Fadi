/** E57 — champ lu dans le fichier archivé d'une version publiée : maille, lacunes, révision, refus. Sans base. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Executeur } from "./archive-fichiers.js";
import { lireCoucheChamp, lireFichierChamps, lireFichiersChamps } from "./champs.js";
import { coucheDepuisVersion, lireDescriptionCouche, moyennesParMaille, referenceVersion, type DescriptionCouche } from "./champs-version.js";
import { lireGeoTiff } from "./raster.js";

const DOSSIER = fileURLToPath(new URL("../../../../../docs/geodata/sources/", import.meta.url));
const lu = lireFichierChamps(JSON.parse(lireFichiersChamps(DOSSIER)[0]!.contenu.toString("utf8")));
if (!lu.ok) throw new Error(lu.detail);
const DECRITES = lu.valeur.couchesDeVersion;
const archive = (contenu: Buffer | null) => ({ query: async () => ({ rows: contenu ? [{ contenu }] : [] }) }) as unknown as Executeur;
const fiche = (cle: string) => JSON.parse(readFileSync(`${DOSSIER}${cle}.json`, "utf8")) as { version: { fichier: string; empreinte: string }; couche: { raster: { unite: string } } };

describe("champs livrés", () => {
  it.each(DECRITES.map((d) => [d.id, d] as const))("%s : unité de la fiche, empreinte du fichier, couche recevable, lacunes gardées", async (_id, d) => {
    const f = fiche(d.sourceCle), octets = readFileSync(`${DOSSIER}${f.version.fichier}`);
    expect(createHash("sha256").update(octets).digest("hex")).toBe(f.version.empreinte);
    expect(d.unite).toBe(f.couche.raster.unite);
    const r = lireCoucheChamp(await coucheDepuisVersion(archive(octets), d, { id: "gdver_x", sourceId: "gdsrc_x", empreinte: f.version.empreinte }));
    if (!r.ok) throw new Error(`${r.champ} — ${r.detail}`);
    expect(r.valeur.grandeur).toBe(d.grandeur);
    const grilles = r.valeur.pas.map((p) => ("grille" in p ? p.grille : p.u));
    expect(grilles).toHaveLength(d.pas.length);
    const absents = (g: (typeof grilles)[number]) => g.values.filter((z) => z === null).length;
    expect(absents(grilles[0]!)).toBeGreaterThan(0);
    expect(new Set(grilles.map(absents)).size).toBe(1);
    expect(grilles[0]!.values.length - absents(grilles[0]!)).toBeGreaterThan(20_000);
  });

  it("pluie mensuelle : la première bande est la somme des douze mois", async () => {
    const octets = readFileSync(`${DOSSIER}${fiche("chirps-mar-precipitations-mensuelles-2025").version.fichier}`);
    const bandes = await Promise.all(Array.from({ length: 13 }, (_, i) => lireGeoTiff(octets, i + 1)));
    const [somme, ...mois] = bandes.map((b) => b.grille);
    const nd = somme!.nodata;
    let compares = 0;
    somme!.valeurs.forEach((z, i) => {
      const m = mois.map((g) => g.valeurs[i]!);
      if (z === nd) { expect(m.every((v) => v === nd)).toBe(true); return; }
      if (i % 97) return;
      compares++;
      expect(m.reduce((a, b) => a + b, 0)).toBeCloseTo(z, 1);
    });
    expect(compares).toBeGreaterThan(200);
    await expect(lireGeoTiff(octets, 14)).rejects.toThrow(/Bande 14 absente/);
  });
});

describe("maille, révision et refus", () => {
  it("moyenne par maille du sud au nord ; une cellule absente laisse la maille sans valeur, un zéro compte", () => {
    const g = { largeur: 4, hauteur: 4, emprise: [0, 0, 4, 4] as const, nodata: -1, valeurs: [1, 3, 0, 0, 1, 3, 0, 0, 5, 5, 7, -1, 5, 5, 7, 7] };
    expect(moyennesParMaille(g, 2, 1)).toEqual({ largeur: 2, hauteur: 2, valeurs: [5, null, 2, 0] });
    expect(() => moyennesParMaille(g, 3, 1)).toThrow(/non divisible/);
  });
  it("révision : change avec la version, le fichier ou la description ; stable sinon", () => {
    const d = DECRITES[0]!, v = { id: "v1", sourceId: "s", empreinte: "a".repeat(64) };
    const r = referenceVersion(d, v).revision;
    expect(referenceVersion(d, v).revision).toBe(r);
    expect(referenceVersion(d, { ...v, id: "v2" }).revision).not.toBe(r);
    expect(referenceVersion(d, { ...v, empreinte: "b".repeat(64) }).revision).not.toBe(r);
    expect(referenceVersion({ ...d, decimales: 2 }, v).revision).not.toBe(r);
    expect(referenceVersion(d, v).inputs[0]).toMatchObject({ versionId: "v1", datasetId: "s" });
  });
  it("fichier non archivé : refus dit, rien d'inventé ; description mal formée refusée", async () => {
    await expect(coucheDepuisVersion(archive(null), DECRITES[0]!, { id: "v", sourceId: "s", empreinte: "a".repeat(64) })).rejects.toThrow(/pas archivé/);
    const d = DECRITES[0] as DescriptionCouche;
    for (const faux of [{ nature: "observed" }, { unite: "" }, { grandeur: "" }, { agregation: 0 }, { pas: [] }, { pas: [{ bande: 0, debut: "2024-01-01", fin: "2024-12-31" }] }, { pas: [{ bande: 1, debut: "janvier", fin: "2024-12-31" }] }]) {
      expect(lireDescriptionCouche({ ...d, ...faux }, "c").ok, JSON.stringify(faux)).toBe(false);
    }
    expect(lireDescriptionCouche({ ...d, valeur: 3 }, "c")).toEqual({ ok: true, valeur: d });
  });
});
