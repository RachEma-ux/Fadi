import { describe, expect, it, vi } from "vitest";
import { altitudeZeroIfc, type AltitudeZero, type Emplacement, type StatutValeur } from "@parcours/sandbox-planche-model";
import { empechementDuSite, georefDuSite, georefEnSession, nordEstEvalue, texteGeorefIfc, type GeorefSite } from "./georef-ifc";
import { ErreurProjection } from "./projections-client";

const lieu: Emplacement = { latitude: 33.5899, longitude: -7.6039, nord: 0 };
const systeme = "EPSG:26191";
const projeter = () => vi.fn(async () => ({ points: [[295000, 335000], [295002, 335110]] as [number, number][], source: "fadi" as const }));
const altitude = (x: Partial<AltitudeZero> = {}): AltitudeZero => ({ h: 42.84, systemeVertical: "EGM2008", statut: "estimee", source: "planche", ...x });
const texte = (georef: GeorefSite, h: AltitudeZero = altitude(), statutNord: StatutValeur | null = "estimee") =>
  texteGeorefIfc(null, h, { nom: "Site A", systeme, georef, statutNord }, ",");

describe("IFC-GEO : géoréférencement montré avant l'export", () => {
  it("un nord non évalué arrête tout avant la projection et le dit", async () => {
    const p = projeter();
    const g = await georefDuSite(lieu, false, systeme, p);
    expect(g).toEqual({ etat: "nord-non-evalue" });
    expect(p).not.toHaveBeenCalled();
    expect(texte(g)).toEqual({ possible: false, texte: "Nord du dessin sur le site « Site A » : Non évalué. L'export n'est pas géoréférencé." });
  });

  it("invité d'une session sans point de base partagé : le panneau et le contrôle disent que la position n'est pas transmise", () => {
    const g = georefEnSession({ etat: "sans-site" }, true);
    expect(texte(g)).toEqual({ possible: false, texte: expect.stringMatching(/^Export non géoréférencé : .*n’est pas transmise aux invités/) });
    expect(empechementDuSite(g)).toEqual({ empechementSite: "position-non-transmise" });
    expect(georefEnSession({ etat: "sans-site" }, false)).toEqual({ etat: "sans-site" });
    expect(georefEnSession({ etat: "nord-non-evalue" }, true)).toEqual({ etat: "nord-non-evalue" });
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
    expect(texte(g)).toMatchObject({ possible: true, texte: expect.stringMatching(/H 42,84 m \(EGM2008, estimée\), nord du quadrillage [\d,]+° \(estimé\)$/) });
    expect(texte(g, altitude({ source: "site" })).texte).toContain("(altitude reprise du site)");
    expect(texte(g, altitude({ h: null }))).toMatchObject({ possible: false, texte: expect.stringContaining("H non évaluée") });
    // Aucun statut choisi : dit non précisé, jamais déclaré.
    expect(texte(g, altitude({ statut: null }), null).texte.match(/statut non précisé/g)).toHaveLength(2);
  });

  it("sans système vertical, rien n'est géoréférencé et le message dit quoi saisir", async () => {
    const g = await georefDuSite(lieu, true, systeme, projeter());
    expect(texte(g, altitude({ systemeVertical: "" }))).toMatchObject({ possible: false, texte: expect.stringContaining("Saisissez-le dans Emplacement") });
  });

  it("un 0° sans statut reste non évalué ; un statut, une autre valeur ou le site le déclarent", () => {
    expect(nordEstEvalue(null, null)).toBe(false);
    expect(nordEstEvalue(lieu, null)).toBe(false);
    expect(nordEstEvalue(lieu, { valeur: 12 })).toBe(false);
    expect(nordEstEvalue(lieu, { valeur: 0 })).toBe(true);
    expect(nordEstEvalue({ ...lieu, nordStatut: "declaree" }, null)).toBe(true);
    expect(nordEstEvalue({ ...lieu, nord: 1.054 }, null)).toBe(true);
    expect(empechementDuSite({ etat: "nord-non-evalue" })).toEqual({ empechementSite: "nord-non-evalue" });
    expect(empechementDuSite({ etat: "sans-site" })).toEqual({});
  });

  it("l'altitude et sa qualité viennent de la même origine", () => {
    const site = { valeur: 42.84, systemeVertical: "EGM2008", statut: "estimee" as const };
    expect(altitudeZeroIfc({ altitude: 10 }, site)).toEqual({ h: 10, source: "planche", systemeVertical: "", statut: null });
    expect(altitudeZeroIfc({ altitude: null }, site)).toEqual({ h: 42.84, source: "site", systemeVertical: "EGM2008", statut: "estimee" });
  });

  it("le point de base déclaré dans la Planche prime sur l'état du site", () => {
    const declare = { e: 300000, n: 370000, systeme, rotation: 0 };
    expect(texteGeorefIfc(declare, altitude({ h: 10 }), { nom: "Site A", systeme, georef: { etat: "nord-non-evalue" }, statutNord: null }, ",")).toMatchObject({ possible: true, texte: expect.stringContaining("H 10,00 m (EGM2008, estimée)") });
    expect(texteGeorefIfc(declare, altitude({ h: null }), { nom: "", systeme: "", georef: { etat: "sans-site" }, statutNord: null }, ",").possible).toBe(false);
  });
});
