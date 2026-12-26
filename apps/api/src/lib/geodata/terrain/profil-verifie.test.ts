import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ecrireFixture, ficheSynthetique } from "./fixtures-synthetiques.js";
import { profilTerrain, type Executeur } from "./services.js";
import { empreinteFichier, StockageTerrain } from "./stockage.js";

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
    const lire = (retrait: number, distant = false, y = 3) => {
      let lectures = 0;
      const ex = { query: async (sql: string, args: [number[], number[]]) => {
        if (sql.includes("ST_Dump")) return { rows: args[0].map((x, i) => ({ x, y: args[1][i] })) };
        // Cause des points sans altitude : l'essai se joue hors de la grille.
        if (sql.includes("jsonb_to_recordset")) return { rows: args[1].map(() => ({ dedans: false, interdit: false })) };
        if (sql.includes("SELECT empreinte")) return { rows: [{ empreinte }] };
        if (!sql.includes("WHERE v.id = $1")) throw new Error("Sélection automatique interdite");
        const droits = { consultation: "autorise", calcul: ++lectures === retrait ? "inconnu" : "autorise" };
        return { rows: [{ id: versionId, altitude, produit: "MNT", etat_le: new Date(), srid_natif: 2056,
          reference_verticale: { statut: "non-declaree" }, entete: { pas: [1, 1], bornes: [0, 0, 16, 16] }, nodata: -9999,
          declaration: ficheSynthetique({ droits, acquisition: { methode: distant ? "distant" : "depot" } }) }] };
      } } as unknown as Executeur;
      return profilTerrain(ex, stockage, [[2, y], [6, y]], 1, "MNT", { versionId, empreinte });
    };
    await expect(lire(1)).rejects.toMatchObject({ code: "usage_refuse" });
    await expect(lire(0, true)).rejects.toMatchObject({ code: "derive_absent" });
    expect((await lire(0)).profil.points.map(p => p.altitude)).toEqual([0, 0, 0, 0, 0]);
    // Hors du fichier : cinq lacunes et le reçu de la version, sans refus.
    const horsCouverture = await lire(0, false, 40);
    expect(horsCouverture.profil.points.map(p => p.altitude)).toEqual([null, null, null, null, null]);
    expect([...horsCouverture.absences.values()]).toEqual(Array(5).fill("hors-emprise"));
    expect(horsCouverture.recu).toMatchObject({ versionId, empreinte });
    await expect(lire(2)).rejects.toMatchObject({ code: "usage_refuse" });
    writeFileSync(chemin, "altéré");
    await expect(lire(0)).rejects.toMatchObject({ code: "empreinte_divergente" });
  } finally {
    rmSync(racine, { recursive: true, force: true });
  }
});
