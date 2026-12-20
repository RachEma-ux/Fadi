import { describe, expect, it, vi } from "vitest";
import { bilanVentG12 } from "./vent.js";
import type { Executeur } from "./archive-fichiers.js";

const empreinte = "63a89f590d489f0c13b9519929a4e515352080c62f7698c9884c63872a4e7866";
const droits = { consultation: "autorise", calcul: "autorise", commercial: "autorise" } as const;
const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64");
const arch = { version_id: "v-atlas", source_id: "s-atlas", etat: "publiee", qualification: "qualifiee",
  espace_id: null, synthetique: false, droits, licence: "CC BY 4.0", empreinte,
  archive_retiree: false, empreinte_conforme: true, controle_conforme: true,
  // Métadonnées de témoin, telles que la base les fournirait : le code ne doit en inventer aucune.
  produit: "Produit témoin", edition: "Édition témoin lue le 2026-10-25", periode: "Période témoin",
  precision: "Précision témoin", couverture: "Couverture témoin",
  fiches: [b64({ cle: "gwa-mar-vent-100m", titre: "Produit témoin", couverture: "Couverture témoin",
    version: { libelle: "Édition témoin lue le 2026-10-25", fichier: "donnees/gwa-mar-vent-100m.tif", empreinte,
      periode: "Période témoin", precision: "Précision témoin" } })] };
const ficheArchivee = (modif: (f: { titre?: string; couverture?: string; version: Record<string, unknown> }) => void) => {
  const f = JSON.parse(Buffer.from(arch.fiches[0]!, "base64").toString("utf8")) as { titre?: string; couverture?: string; version: Record<string, unknown> };
  modif(f);
  return [b64(f)];
};
const fiche = (id: string, d: object = {}) => ({ id, empreinte: "a".repeat(64), niveau_preuve: "D",
  produit: id, territoire: "déclaré", couverture: "inconnue", droits: d, limites: "documentation seulement" });
const api = (fiches: object[], archives: object[]) => {
  const query = vi.fn().mockResolvedValueOnce({ rows: fiches }).mockResolvedValueOnce({ rows: archives });
  return { query, ex: { query } as unknown as Executeur };
};

describe("G12 : qualification documentaire du vent", () => {
  it("ne fabrique ni donnée, ni preuve, ni calcul quand les sources et archives sont absentes", async () => {
    const { ex, query } = api([], []);
    const r = await bilanVentG12(ex);
    for (const sortie of Object.values(r)) expect(sortie).toMatchObject({ etat: "blocage qualifié", valeur: null });
    expect(r.roseDesVents.preuves).toEqual({ registre: null, vitesseMoyenne: null });
    expect(r.roseDesVents.piecesManquantes.join()).toMatch(/fichier d’archive absent/);
    expect(r.zonesExposees.sources.map(x => x.preuve)).toEqual([null, null]);
    expect(r.simulationLbmCfd).toMatchObject({ calculLance: false, piecesManquantes: expect.arrayContaining(["Domaine validé", "Rugosité", "Conditions aux limites", "Maillage", "Étalons", "Validation scientifique Q"]) });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls.every(([sql]) => /^\s*SELECT/.test(String(sql)))).toBe(true);
    expect(query.mock.calls[0]![0]).toContain("s.retire_le IS NULL");
    expect(query.mock.calls[0]![0]).toContain("encode(sha256(f.contenu), 'hex') = f.empreinte");
    expect(query.mock.calls[1]![1]).toEqual(["gwa-mar-vent-100m", "donnees/gwa-mar-vent-100m.tif", empreinte]);
    expect(query.mock.calls[1]![0]).toContain("encode(sha256(f.contenu), 'hex') = f.empreinte");
  });

  it("garde le raster exact comme preuve scalaire uniquement ; distingue DGM et ERA5 sans déduire des droits", async () => {
    const { ex } = api([fiche("GL-GWA"), fiche("MA-DGM"), fiche("GL-ERA5", droits)], [arch]);
    const r = await bilanVentG12(ex);
    expect(r.roseDesVents.preuves.vitesseMoyenne).toMatchObject({ versionId: "v-atlas", empreinte, produit: "Produit témoin", edition: "Édition témoin lue le 2026-10-25",
      periode: "Période témoin", precision: "Précision témoin", couverture: "Couverture témoin",
      droitsDeCetteVersion: { consultation: "autorise", export: "inconnu" } });
    expect(r.roseDesVents.preuves.registre?.droitsDocumentaires.calcul).toBe("inconnu");
    expect(r.roseDesVents.piecesManquantes.join()).toContain("la licence du raster scalaire n’y est pas transférée");
    expect(r.zonesExposees).toMatchObject({ etat: "blocage qualifié", valeur: null, sources: [
      { id: "MA-DGM", preuve: { droitsDocumentaires: { calcul: "inconnu" } } },
      { id: "GL-ERA5", preuve: { droitsDocumentaires: { calcul: "autorise" } } },
    ] });
    expect(r.zonesExposees.sources[0]!.piecesManquantes.join()).toContain("Station ou réseau identifié");
    expect(r.zonesExposees.sources[1]!.piecesManquantes.join()).toContain("pas ERA5T par substitution");
    expect(r.simulationLbmCfd.valeur).toBeNull();
  });

  it.each([["produit", "produit"], ["edition", "édition"], ["periode", "période"], ["precision", "précision"], ["couverture", "couverture"]])(
    "bloque la preuve scalaire si %s manque en base et ne nomme que ce champ", async (champ, nom) => {
    for (const vide of [null, "  "]) {
      const { ex, query } = api([fiche("GL-GWA", droits)], [{ ...arch, [champ]: vide }]);
      const r = await bilanVentG12(ex);
      expect(r.roseDesVents.preuves.vitesseMoyenne).toBeNull();
      const manque = r.roseDesVents.piecesManquantes.find((p) => p.startsWith("Non renseigné"));
      expect(manque).toBe(`Non renseigné en base ou dans la fiche archivée : ${nom}`);
      expect(JSON.stringify(r)).not.toMatch(/2008|250 m|0,01°|0,25°|100 m/);
      expect(query.mock.calls[1]![0]).toMatch(/v\.precision_donnees/);
      expect(query.mock.calls[1]![0]).toMatch(/fi\.role = 'fiche' AND fi\.retire_le IS NULL/);
    }
  });

  it.each([
    [{ fiches: null }, "Fiche de source archivée absente ou retirée"],
    [{ fiches: [] }, "Fiche de source archivée absente ou retirée"],
    [{ fiches: [arch.fiches[0]!, arch.fiches[0]!] }, "Fiche de source archivée ambiguë : aucune substitution"],
    [{ fiches: [Buffer.from("{").toString("base64")] }, "Fiche de source archivée illisible"],
    [{ fiches: [b64(null)] }, "Fiche de source archivée illisible"],
    [{ fiches: [b64([1])] }, "Fiche de source archivée illisible"],
    [{ fiches: [Buffer.from([0xff]).toString("base64")] }, "Fiche de source archivée illisible"],
    [{ fiches: ficheArchivee((f) => { (f as { version: unknown }).version = null; }) }, "Fiche de source archivée sans concordance avec l’artefact scalaire"],
    [{ fiches: ficheArchivee((f) => { f.version.empreinte = "c".repeat(64); }) }, "Fiche de source archivée sans concordance avec l’artefact scalaire"],
    [{ fiches: ficheArchivee((f) => { delete f.version.periode; }) }, "Non renseigné en base ou dans la fiche archivée : période"],
    [{ couverture: "Couverture modifiée dans la seule ligne source" }, "Discordance entre la base et la fiche archivée : couverture"],
    [{ fiches: ficheArchivee((f) => { f.version.libelle = "Autre édition"; }) }, "Discordance entre la base et la fiche archivée : édition"],
  ])("exige une seule fiche archivée concordante (%j)", async (variation, motif) => {
    const { ex } = api([fiche("GL-GWA", droits)], [{ ...arch, ...variation }]);
    const r = await bilanVentG12(ex);
    expect(r.roseDesVents.preuves.vitesseMoyenne).toBeNull();
    expect(r.roseDesVents.piecesManquantes).toContain(motif);
    expect(r.roseDesVents.valeur).toBeNull();
  });

  it.each([
    [{ archive_retiree: true }, /retirée/],
    [{ empreinte_conforme: false }, /divergente/],
    [{ controle_conforme: false }, /divergente/],
    [{ empreinte: "b".repeat(64) }, /divergente/],
    [{ droits: { consultation: "autorise" } }, /Droits ou qualification/],
    [{ qualification: "provisoire" }, /Droits ou qualification/],
    [{ espace_id: "prive" }, /Droits ou qualification/],
    [{ synthetique: true }, /Droits ou qualification/],
  ])("refuse l’archive ou la qualification dégradée (%j), sans prendre une autre source", async (variation, motif) => {
    const { ex } = api([fiche("GL-GWA", droits), fiche("GL-ERA5", droits)], [{ ...arch, ...variation }]);
    const r = await bilanVentG12(ex);
    expect(r.roseDesVents.preuves.vitesseMoyenne).toBeNull();
    expect(r.roseDesVents.piecesManquantes.join()).toMatch(motif);
    expect(r.roseDesVents.valeur).toBeNull();
    expect(r.zonesExposees.sources[0]!.preuve).toBeNull();
  });

  it("refuse l’ambiguïté même quand deux versions citent le même artefact", async () => {
    const { ex } = api([fiche("GL-GWA"), fiche("GL-GWA")], [arch, { ...arch, version_id: "autre" }]);
    const r = await bilanVentG12(ex);
    expect(r.roseDesVents.preuves).toEqual({ registre: null, vitesseMoyenne: null });
    expect(r.roseDesVents.piecesManquantes.join()).toContain("Version scalaire ambiguë");
  });
});
