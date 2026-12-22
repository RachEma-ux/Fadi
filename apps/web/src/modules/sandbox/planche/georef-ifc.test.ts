import { describe, expect, it, vi } from "vitest";
import type { Emplacement } from "@parcours/sandbox-planche-model";
import { georefDuSite, texteGeorefIfc, type GeorefSite } from "./georef-ifc";
import { ErreurProjection } from "./projections-client";

const lieu: Emplacement = { latitude: 33.5899, longitude: -7.6039, nord: 0 };
const systeme = "EPSG:26191";
const projeter = () => vi.fn(async () => ({ points: [[295000, 335000], [295002, 335110]] as [number, number][], source: "fadi" as const }));
const texte = (georef: GeorefSite, reference: number | null = 57.3, altitudeDuSite = false) =>
  texteGeorefIfc(null, reference, { nom: "Site A", systeme, georef, altitudeDuSite }, ",");

describe("IFC-GEO : géoréférencement montré avant l'export", () => {
  it("un nord non évalué arrête tout avant la projection et le dit", async () => {
    const p = projeter();
    const g = await georefDuSite(lieu, false, systeme, p);
    expect(g).toEqual({ etat: "nord-non-evalue" });
    expect(p).not.toHaveBeenCalled();
    expect(texte(g)).toEqual({ possible: false, texte: "Nord du dessin sur le site « Site A » : Non évalué. L'export n'est pas géoréférencé." });
  });

  it("une projection refusée ou inutilisable n'est pas confondue avec un point de base absent", async () => {
    const refus = await georefDuSite(lieu, true, systeme, vi.fn(async () => { throw new ErreurProjection("systeme_inconnu"); }));
    const vide = await georefDuSite(lieu, true, systeme, vi.fn(async () => ({ points: [], source: "fadi" as const })));
    for (const g of [refus, vide]) {
      expect(g).toEqual({ etat: "projection-impossible" });
      expect(texte(g)).toMatchObject({ possible: false, texte: expect.stringContaining("non projetée en EPSG:26191") });
    }
    expect(texte(await georefDuSite(null, true, systeme, projeter())).texte).toContain("Aucun point de base déclaré");
  });

  it("un nord déclaré donne le point, son échelle et l'origine de l'altitude", async () => {
    const g = await georefDuSite(lieu, true, systeme, projeter());
    expect(g).toMatchObject({ etat: "pret", point: { e: 295000, n: 335000, systeme }, echelle: expect.closeTo(110.018 / 110.92, 2) });
    expect(texte(g)).toMatchObject({ possible: true, texte: expect.not.stringContaining("altitude déclarée") });
    expect(texte(g, 57.3, true).texte).toContain("(H : altitude déclarée sur le site)");
    expect(texte(g, null)).toMatchObject({ possible: false, texte: expect.stringContaining("H non évaluée") });
  });

  it("le point de base déclaré dans la Planche prime sur l'état du site", () => {
    const declare = { e: 300000, n: 370000, systeme, rotation: 0 };
    expect(texteGeorefIfc(declare, 10, { nom: "Site A", systeme, georef: { etat: "nord-non-evalue" }, altitudeDuSite: false }, ",").possible).toBe(true);
    expect(texteGeorefIfc(declare, null, { nom: "", systeme: "", georef: { etat: "sans-site" }, altitudeDuSite: false }, ",").possible).toBe(false);
  });
});
