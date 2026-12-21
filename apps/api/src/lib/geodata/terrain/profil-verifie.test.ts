import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { lireDroits } from "@parcours/geodata-model";
import { ecrireFixture, ficheSynthetique } from "./fixtures-synthetiques.js";
import { candidatLectureTerrain, grilleTerrainAttestee, profilTerrain, type Executeur } from "./services.js";
import { empreinteFichier, StockageTerrain } from "./stockage.js";

it("n'annonce le SHA-256 du dérivé qu'avec droit de calcul et référence verticale déclarée", () => {
  const empreinte = "a".repeat(64);
  const droits = lireDroits({ consultation: "autorise", calcul: "autorise" });
  const source = {
    droits, distant: null, altitude: "derives/temoin.tif", empreinteAltitude: empreinte,
    referenceVerticale: { statut: "declaree", code: "EPSG:5728", libelle: "Datum témoin", origine: "documentation", source: "fixture" },
  } as const;
  expect(candidatLectureTerrain(source)).toEqual({ etat: "eligible", empreinte });
  expect(candidatLectureTerrain({ ...source, droits: { ...droits, calcul: "refuse" } }))
    .toEqual({ etat: "non-evalue", motif: "calcul-refuse" });
  expect(candidatLectureTerrain({ ...source, droits: { ...droits, calcul: "inconnu" } }))
    .toEqual({ etat: "non-evalue", motif: "calcul-non-qualifie" });
  expect(candidatLectureTerrain({ ...source, altitude: null }))
    .toEqual({ etat: "non-evalue", motif: "derive-indisponible" });
  expect(candidatLectureTerrain({ ...source, empreinteAltitude: "incorrecte" }))
    .toEqual({ etat: "non-evalue", motif: "derive-indisponible" });
  expect(candidatLectureTerrain({ ...source, referenceVerticale: { statut: "non-declaree", indice: "Témoin" } }))
    .toEqual({ etat: "non-evalue", motif: "datum-non-declare" });
});

it("vérifie le fichier hors cache et relit les droits avant remise du profil", async () => {
  const racine = mkdtempSync(join(tmpdir(), "profil-verifie-"));
  try {
    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    const altitude = "derives/profil.tif";
    const chemin = stockage.chemin(altitude);
    ecrireFixture(chemin, { largeur: 16, hauteur: 16, pas: 1, origine: [0, 16], valeur: () => 0 });
    const { empreinte } = await empreinteFichier(chemin);
    const versionId = "temoin";
    const lire = (retrait: number, distant = false) => {
      let lectures = 0;
      const ex = { query: async (sql: string, args: [number[], number[]]) => {
        if (sql.includes("ST_Dump")) return { rows: args[0].map((x, i) => ({ x, y: args[1][i] })) };
        if (sql.includes("SELECT empreinte")) return { rows: [{ empreinte }] };
        if (!sql.includes("WHERE v.id = $1")) throw new Error("Sélection automatique interdite");
        const droits = { consultation: "autorise", calcul: ++lectures === retrait ? "inconnu" : "autorise" };
        return { rows: [{ id: versionId, altitude, produit: "MNT", etat_le: new Date(), srid_natif: 2056,
          reference_verticale: { statut: "non-declaree" }, entete: { pas: [1, 1] }, nodata: -9999,
          declaration: ficheSynthetique({ droits, acquisition: { methode: distant ? "distant" : "depot" } }) }] };
      } } as unknown as Executeur;
      return profilTerrain(ex, stockage, [[2, 3], [6, 3]], 1, "MNT", { versionId, empreinte });
    };
    await expect(lire(1)).rejects.toMatchObject({ code: "usage_refuse" });
    await expect(lire(0, true)).rejects.toMatchObject({ code: "derive_absent" });
    expect((await lire(0)).profil.points.map(p => p.altitude)).toEqual([0, 0, 0, 0, 0]);
    await expect(lire(2)).rejects.toMatchObject({ code: "usage_refuse" });
    writeFileSync(chemin, "altéré");
    await expect(lire(0)).rejects.toMatchObject({ code: "empreinte_divergente" });
  } finally {
    rmSync(racine, { recursive: true, force: true });
  }
});

it("atteste les rangs exacts et relit la source avant de remettre la grille", async () => {
  const racine = mkdtempSync(join(tmpdir(), "grille-attestee-"));
  try {
    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    const altitude = "derives/grille-temoin.tif";
    const chemin = stockage.chemin(altitude);
    ecrireFixture(chemin, { largeur: 16, hauteur: 16, pas: 1, origine: [0, 16], valeur: c => c >= 8 ? -9999 : 0 });
    const { empreinte } = await empreinteFichier(chemin);
    const versionId = "grille-temoin";
    const fiche = ficheSynthetique();
    const rangs = [[[2.5, 3.5], [12.5, 3.5]], [[20, 3.5], [21, 3.5]]] as const;
    let vues: string[] = [];
    const demander = (etat: "normal" | "retire" | "refuse" | "datum-absent") => {
      vues = [];
      let lectures = 0;
      const ex = { query: async (sql: string, args: [number[], number[]]) => {
        if (sql.includes("ST_Dump")) {
          vues.push("points");
          expect(args[0]).toEqual([2.5, 12.5]);
          expect(args[1]).toEqual([3.5, 3.5]);
          return { rows: args[0].map((x, i) => ({ x, y: args[1][i] })) };
        }
        if (sql.includes("SELECT empreinte")) {
          vues.push("empreinte");
          return { rows: [{ empreinte }] };
        }
        if (!sql.includes("WHERE v.id = $1")) throw new Error("Sélection automatique interdite");
        vues.push("version");
        lectures++;
        if (lectures === 2 && etat === "retire") return { rows: [] };
        const droits = lireDroits({ consultation: "autorise", calcul: lectures === 2 && etat === "refuse" ? "refuse" : "autorise" });
        const reference_verticale = etat === "datum-absent" ? { statut: "non-declaree", indice: null } : fiche["referenceVerticale"];
        return { rows: [{ id: versionId, altitude, produit: "MNT", etat_le: new Date(), srid_natif: 2056, reference_verticale,
          entete: { pas: [1, 1] }, nodata: -9999, ouest: 0, sud: 0, est: 16, nord: 16, declaration: { ...fiche, droits } }] };
      } } as unknown as Executeur;
      return grilleTerrainAttestee(ex, stockage, rangs, "MNT", { versionId, empreinte });
    };
    const resultat = await demander("normal");
    expect(vues).toEqual(["version", "empreinte", "points", "version", "empreinte"]);
    expect(resultat.rangs).toMatchObject([
      [{ lon: 2.5, lat: 3.5, altitude: 0, motif: null }, { lon: 12.5, lat: 3.5, altitude: null, motif: "sans-donnee-sur-derive" }],
      [{ lon: 20, lat: 3.5, altitude: null, motif: "hors-emprise-declaree" }, { lon: 21, lat: 3.5, altitude: null, motif: "hors-emprise-declaree" }],
    ]);
    expect(resultat.recu).toMatchObject({ versionId, empreinte, produit: "MNT", referenceVerticale: { code: "EPSG:5728" } });
    await expect(demander("datum-absent")).rejects.toMatchObject({ code: "datum_non_declare" });
    expect(vues).toEqual(["version", "empreinte"]);
    await expect(demander("retire")).rejects.toMatchObject({ code: "not_found" });
    await expect(demander("refuse")).rejects.toMatchObject({ code: "usage_refuse" });
    writeFileSync(chemin, "altéré");
    await expect(demander("normal")).rejects.toMatchObject({ code: "empreinte_divergente" });
  } finally {
    rmSync(racine, { recursive: true, force: true });
  }
});
