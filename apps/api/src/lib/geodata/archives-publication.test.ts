import { describe, expect, it, vi } from "vitest";
import type { Executeur } from "./archive-fichiers.js";
import { lireArchivesDeclarees, motifArchivesPublication, verifierAncrageManifeste } from "./archives-publication.js";

const fiche = { fichier: "donnees/temoin-source.json", empreinte: "a".repeat(64) };
const controles = { ok: true, archives: { brut: fiche } };
const conforme = { chemin: fiche.fichier, empreinte: fiche.empreinte, calculee: fiche.empreinte };

function archive(rows: object[]) {
  const query = vi.fn().mockResolvedValue({ rows });
  return { query, db: { query } as unknown as Executeur };
}

describe("preuves d'archive d'une publication GeoData", () => {
  it("laisse passer une version antérieure sans inventaire de pièces", async () => {
    const { db, query } = archive([]);
    await expect(motifArchivesPublication(db, { ok: true })).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it("valide le chemin, l'empreinte et l'unicité à la préparation", () => {
    expect(lireArchivesDeclarees(controles.archives)).toEqual(controles.archives);
    for (const inventaire of [{}, { brut: { ...fiche, fichier: "donnees/../autre" } }, { brut: fiche, autre: fiche }]) {
      expect(() => lireArchivesDeclarees(inventaire)).toThrow("Inventaire des pièces source invalide.");
    }
  });

  it("lie le manifeste déclaré à celui du GeoJSON importé", () => {
    const archives = { manifesteNormalise: fiche };
    const geojson = { provenanceGeoData: { manifesteSha256: fiche.empreinte } };
    expect(() => verifierAncrageManifeste(geojson, archives)).not.toThrow();
    expect(() => verifierAncrageManifeste({}, undefined)).not.toThrow();
    expect(() => verifierAncrageManifeste(geojson, undefined)).toThrow(/diffère/);
    expect(() => verifierAncrageManifeste({}, archives)).toThrow(/diffère/);
    expect(() => verifierAncrageManifeste(geojson, { manifesteNormalise: { ...fiche, empreinte: "b".repeat(64) } })).toThrow(/diffère/);
  });

  it("ne publie pas sur un inventaire déclaré invalide", async () => {
    const { db, query } = archive([conforme]);
    await expect(motifArchivesPublication(db, { ok: true, archives: null })).resolves.toMatch(/invalide/);
    expect(query).not.toHaveBeenCalled();
  });

  it("verrouille les archives actives et compare leur contenu à l'inventaire préparé", async () => {
    const { db, query } = archive([conforme]);
    await expect(motifArchivesPublication(db, controles)).resolves.toBeNull();
    expect(query).toHaveBeenCalledWith(expect.stringContaining("encode(sha256(contenu), 'hex')"), [[fiche.fichier]]);
    expect(query.mock.calls[0]?.[0]).toContain("retire_le IS NULL");
    expect(query.mock.calls[0]?.[0]).toContain("FOR SHARE");
  });

  it("motive une pièce absente ou retirée et une divergence des octets ou de l'empreinte enregistrée", async () => {
    await expect(motifArchivesPublication(archive([]).db, controles)).resolves.toMatch(/absente ou retirée/);
    for (const divergence of [{ ...conforme, calculee: "b".repeat(64) }, { ...conforme, empreinte: "b".repeat(64) }]) {
      await expect(motifArchivesPublication(archive([divergence]).db, controles)).resolves.toMatch(/Empreinte.*différente/);
    }
  });
});
