// Contour du site privé repris par le menu « Sites » (P.118 bis) : un KMZ importé dans GeoData puis enregistré comme site
// commun doit garder son contour (zone indicative WGS 84), sans devenir une parcelle cadastrale.
import { describe, expect, it } from "vitest";
import { contourGeoJson, fichierSite, lireFichierSite, positionSite, validerContenuSite, type ContenuSite } from "@parcours/domain-model";
import { fusionnerEtatModule, zoneDepuisSitePrive } from "./contour-site";

const ANNEAU = [[6.6301, 46.5201], [6.6309, 46.5201], [6.6309, 46.5206], [6.6301, 46.5206], [6.6301, 46.5201]] as const;
const KMZ = { origine: "kml" as const, geometrie: { repere: "geographic" as const, type: "Polygon" as const, coordinates: [ANNEAU] } };
const VIDE: ContenuSite = {
  fiche: { nom: "P.118 bis", nature: null, lieu: "" },
  parcelle: null,
  observations: { frontageEdge: null, approachStatus: "hypothesis", priority: "balanced", frontContext: "unknown", backContext: "unknown", source: "", note: "", geographic: null, observedAt: null, nord: null, altitudeReference: null },
  altimetrie: null,
  zone: null,
};

describe("Menu Sites — contour du site privé (P.118 bis)", () => {
  it("un site enregistré depuis GeoData avec un KMZ actif garde son contour, en zone indicative importée, jamais en parcelle", () => {
    const centre = { geographic: { longitude: 6.6305, latitude: 46.52035, source: "Centre de la carte GeoData" } };
    const c = fusionnerEtatModule(VIDE, { observations: centre, zone: zoneDepuisSitePrive(KMZ) });
    expect(c.zone).toEqual({ anneau: ANNEAU.map(([x, y]) => [x, y]), provenance: "import", source: { genre: "kml" } });
    expect(c.parcelle).toBeNull();
    expect(validerContenuSite(c).ok).toBe(true);
    expect(contourGeoJson(c, null)?.properties.nature).toBe("zone-indicative");
    expect(positionSite(c, null)?.hypothese).toBe(true);
  });

  it("sans site privé actif, le contour déjà enregistré n'est pas effacé", () => {
    const avec = { ...VIDE, zone: { anneau: ANNEAU.map(([x, y]) => [x, y] as const), provenance: "import" as const } };
    expect(fusionnerEtatModule(avec, {}).zone).toBe(avec.zone);
  });

  it("origines et géométries : dessin repris, point ou plusieurs polygones non repris (rien d'inventé), trou gardé", () => {
    expect(zoneDepuisSitePrive({ ...KMZ, origine: "dessin" })?.provenance).toBe("dessin");
    expect(zoneDepuisSitePrive({ origine: "emplacement", geometrie: { type: "Point", coordinates: [6.63, 46.52] } })).toBeNull();
    expect(zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "MultiPolygon", coordinates: [[ANNEAU], [ANNEAU]] } })).toBeNull();
    expect(zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "MultiPolygon", coordinates: [[ANNEAU]] } })?.anneau).toHaveLength(5);
    const trou = [[6.6303, 46.5203], [6.6304, 46.5203], [6.6304, 46.5204], [6.6303, 46.5203]] as const;
    const avecTrou = zoneDepuisSitePrive({ ...KMZ, geometrie: { ...KMZ.geometrie, coordinates: [ANNEAU, trou] } });
    expect(avecTrou?.anneau).toHaveLength(5);
    expect(avecTrou?.trous).toEqual([trou.map(([x, y]) => [x, y])]);
    expect(zoneDepuisSitePrive(null)).toBeNull();
  });

  // Revue G2, P2 (surface) : carré de 0,001° et trou de 0,0008° ; PostGIS mesure 4 431 m² avec le trou, 12 309 m² sans.
  const CARRE = [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]] as const;
  const TROU = [[0.0001, 0.0001], [0.0001, 0.0009], [0.0009, 0.0009], [0.0009, 0.0001], [0.0001, 0.0001]] as const;
  it("revue G2 : le trou du contour est enregistré, relu et exporté (Polygon et MultiPolygon à une partie)", () => {
    for (const geometrie of [
      { type: "Polygon" as const, coordinates: [CARRE, TROU] },
      { type: "MultiPolygon" as const, coordinates: [[CARRE, TROU]] },
    ]) {
      const zone = zoneDepuisSitePrive({ origine: "kml", geometrie });
      expect(zone?.trous).toEqual([TROU.map(([x, y]) => [x, y])]);
      expect(zone?.trousNonPortes).toBeUndefined();
      const c = fusionnerEtatModule(VIDE, { zone });
      const v = validerContenuSite(JSON.parse(JSON.stringify(c)));
      expect(v.ok && v.valeur.zone).toEqual(zone);
      expect(contourGeoJson(c, null)?.geometry.coordinates).toEqual([CARRE.map(([x, y]) => [x, y]), TROU.map(([x, y]) => [x, y])]);
    }
  });

  it("revue G2 : des trous que la zone ne peut porter sont écartés et signalés (surface non évaluée), jamais tronqués", () => {
    const cercle = (n: number, r: number) => Array.from({ length: n }, (_, i) => [0.0005 + Math.cos(i / n * 6.28) * r, 0.0005 + Math.sin(i / n * 6.28) * r] as const);
    const grandTrou = cercle(1996, 0.0003);
    const z = zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "Polygon", coordinates: [CARRE, grandTrou] } });
    expect(z?.anneau).toHaveLength(5);
    expect(z?.trous).toBeUndefined();
    expect(z?.trousNonPortes).toBe(true);
    expect(validerContenuSite({ ...VIDE, zone: z }).ok).toBe(true);
    // un trou dégénéré n'est pas inventé en anneau : il est signalé de même
    const degenere = zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "Polygon", coordinates: [CARRE, [[0.0001, 0.0001], [0.0002, 0.0002]]] } });
    expect(degenere?.trousNonPortes).toBe(true);
    // le serveur refuse une zone qui dépasserait la borne avec ses trous
    expect(validerContenuSite({ ...VIDE, zone: { anneau: CARRE, trous: [grandTrou], provenance: "import" } }).ok).toBe(false);
  });

  it("revue G2, P2 (traçabilité) : KML A rév. 3 et sélection B rév. 9 restent distincts ; le fichier d'échange ne garde que la nature", () => {
    const a = zoneDepuisSitePrive({ id: "gds_A", revision: 3, origine: "kml", geometrie: { type: "Polygon", coordinates: [ANNEAU] } });
    const b = zoneDepuisSitePrive({ id: "gds_B", revision: 9, origine: "selection", geometrie: { type: "Polygon", coordinates: [ANNEAU] } });
    expect(a?.source).toEqual({ genre: "kml", id: "gds_A", revision: 3 });
    expect(b?.source).toEqual({ genre: "selection", id: "gds_B", revision: 9 });
    expect(a).not.toEqual(b);
    const c = fusionnerEtatModule(VIDE, { zone: a });
    const relu = validerContenuSite(JSON.parse(JSON.stringify(c)));
    expect(relu.ok && relu.valeur.zone?.source).toEqual({ genre: "kml", id: "gds_A", revision: 3 });
    const fichier = fichierSite(c, null, "2026-12-21T23:00:00.000Z");
    expect(fichier.zone?.source).toEqual({ genre: "kml" });
    expect(JSON.stringify(fichier)).not.toContain("gds_A");
    const reimporte = lireFichierSite(JSON.parse(JSON.stringify(fichier)));
    expect(reimporte.ok && reimporte.valeur.zone?.source).toEqual({ genre: "kml" });
    // une source incomplète ou d'une nature inconnue est refusée, jamais devinée
    expect(validerContenuSite({ ...VIDE, zone: { ...a, source: { genre: "kml", id: "gds_A" } } }).ok).toBe(false);
    expect(validerContenuSite({ ...VIDE, zone: { ...a, source: { genre: "emplacement" } } }).ok).toBe(false);
  });

  it("un contour au-delà de la borne d'une zone (2000 sommets) n'est pas tronqué : non repris", () => {
    const long = Array.from({ length: 2001 }, (_, i) => [6.63 + Math.cos(i / 318) * 1e-3, 46.52 + Math.sin(i / 318) * 1e-3] as const);
    expect(zoneDepuisSitePrive({ ...KMZ, geometrie: { ...KMZ.geometrie, coordinates: [[...long, long[0]!]] } })).toBeNull();
  });

  it("revue G2, 2e passe : la borne se compte anneaux fermés ; un trou ouvert de 1 995 positions n'est pas porté", () => {
    const cercle = (n: number) => Array.from({ length: n }, (_, i) => [0.0005 + Math.cos(i / n * 6.28) * 0.0003, 0.0005 + Math.sin(i / n * 6.28) * 0.0003] as const);
    // 5 positions (carré fermé) + 1 995 ouvertes = 2 000 avant fermeture, 2 001 après : la base ne pourrait pas le relire.
    const z = zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "Polygon", coordinates: [CARRE, cercle(1995)] } });
    expect(z?.trous).toBeUndefined();
    expect(z?.trousNonPortes).toBe(true);
    expect(validerContenuSite({ ...VIDE, zone: z }).ok).toBe(true);
    // à la borne exacte (1 994 ouvertes, 1 995 fermées), le trou est porté et le serveur l'accepte
    const juste = zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "Polygon", coordinates: [CARRE, cercle(1994)] } });
    expect(juste?.trous?.[0]).toHaveLength(1994);
    expect(validerContenuSite({ ...VIDE, zone: juste }).ok).toBe(true);
  });
});
