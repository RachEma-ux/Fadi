import { describe, expect, it, vi } from "vitest";
import { contenuDepuisEtape01, etape01DepuisContenu, contourGeoJson, emplacementDepuisSite, fichierSite, lireFichierSite, motifUniteParcelle, OBSERVATIONS_SITE_VIDES, positionSite, validerContenuSite, validerFiche, validerObservations, validerParcelle, type ContenuSite } from "./site-projet.js";
import { DEFAULT_SITE_OBSERVATIONS } from "./site.js";

const parcelle = { vertices: [[0, 0], [10, 0], [10, 10], [0, 10]], crs: "EPSG:26191", units: "m", parcelNumber: "T-1", commune: "Anfa" };
const decale = (_crs: string, p: readonly [number, number]): [number, number] => [-7 + p[0] / 1000, 33 + p[1] / 1000];

describe("Site de projet — modèle pur", () => {
  it("fiche : nom obligatoire, nature connue, lieu borné ; le champ fautif est nommé", () => {
    expect(validerFiche({ nom: "  Villa  ", nature: "renovation" })).toEqual({ ok: true, valeur: { nom: "Villa", nature: "renovation", lieu: "" } });
    expect(validerFiche({ nom: " " })).toEqual({ ok: false, champ: "nom" });
    expect(validerFiche({ nom: "A", nature: "demolition" })).toEqual({ ok: false, champ: "nature" });
    expect(validerFiche({ nom: "A", lieu: "x".repeat(121) })).toEqual({ ok: false, champ: "lieu" });
  });

  it("observations : celles de l'étape 01, nord et altitude déclarés avec leur source ; absents = non évalués", () => {
    expect(validerObservations(undefined)).toEqual({ ok: true, valeur: OBSERVATIONS_SITE_VIDES });
    expect(OBSERVATIONS_SITE_VIDES.nord).toBeNull();
    const o = validerObservations({ nord: { valeur: -15, source: "relevé" }, altitudeReference: { valeur: 45, source: "plan" } });
    expect(o.ok && o.valeur.nord).toEqual({ valeur: 345, source: "relevé" });
    expect(validerObservations({ priority: "x" })).toEqual({ ok: false, champ: "observations" });
    expect(validerObservations({ geographic: { longitude: 200, latitude: 0, source: "" } })).toEqual({ ok: false, champ: "position" });
    expect(validerObservations({ nord: { valeur: "N" } })).toEqual({ ok: false, champ: "nord" });
  });

  it("position : contour converti d'abord, sinon repère saisi, sinon zone indicative, sinon rien", () => {
    const c = validerContenuSite({ fiche: { nom: "S" }, parcelle });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const p = positionSite(c.valeur, decale);
    expect(p).toMatchObject({ longitude: -6.995, latitude: 33.005, hypothese: false });
    expect(positionSite(c.valeur, null)).toBeNull();
    const zone: ContenuSite = { ...c.valeur, parcelle: null, zone: { anneau: [[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]], provenance: "vue" } };
    expect(positionSite(zone, null)).toMatchObject({ longitude: 2, latitude: 2, hypothese: true });
    expect(contourGeoJson(zone, null)?.properties.nature).toBe("zone-indicative");
    expect(contourGeoJson(c.valeur, decale)?.geometry.coordinates[0]).toHaveLength(5);
  });

  it("fichier d'échange : aller-retour ; un autre fichier est refusé", () => {
    const c = validerContenuSite({ fiche: { nom: "S", lieu: "Anfa" }, parcelle, observations: { nord: { valeur: 12, source: "boussole" } } });
    if (!c.ok) throw new Error("invalide");
    const f = JSON.parse(JSON.stringify(fichierSite(c.valeur, decale, "2026-11-27T02:00:00Z")));
    expect(lireFichierSite(f)).toEqual({ ok: true, valeur: c.valeur });
    expect(lireFichierSite({ type: "FeatureCollection" })).toEqual({ ok: false, champ: "format" });
  });

  it.each(["EPSG:26191", "EPSG:2154"])("exige un mètre explicite pour %s et distingue les motifs", (crs) => {
    const fiche = { nom: "S" };
    const sansUnite = { vertices: parcelle.vertices, crs };
    expect(validerContenuSite({ fiche, parcelle: { ...sansUnite, units: "m" } })).toMatchObject({
      ok: true,
      valeur: { parcelle: { units: "m" } },
    });
    expect(motifUniteParcelle({ ...sansUnite, units: "m" })).toBeNull();
    expect(validerContenuSite({ fiche, parcelle: sansUnite })).toEqual({ ok: false, champ: "parcelle", motif: "unite_absente" });

    for (const [units, motif] of [
      ["ft", "unite_pied"], ["deg", "unite_degre"], ["", "unite_vide"], [" \t ", "unite_blanche"],
      [null, "unite_absente"], ["cm", "unite_incompatible"], [" m ", "unite_incompatible"], [42, "unite_incompatible"],
    ] as const) {
      const brute = { ...sansUnite, units };
      expect(motifUniteParcelle(brute)).toBe(motif);
      expect(validerContenuSite({ fiche, parcelle: brute })).toEqual({ ok: false, champ: "parcelle", motif });
    }
  });

  it("conserve les unités historiques et omet leur dérivation cadastrale", () => {
    const base = validerContenuSite({ fiche: { nom: "S" } });
    if (!base.ok) throw new Error("Site témoin invalide");
    const convertir = vi.fn(decale);

    for (const units of ["ft", "deg", "", " \t ", undefined]) {
      const historique = validerParcelle({ ...parcelle, units });
      if (!historique.ok || !historique.valeur) throw new Error("Parcelle historique invalide");
      expect(historique.valeur).toMatchObject({ vertices: parcelle.vertices, crs: parcelle.crs, units: units ?? "" });

      const site = { ...base.valeur, parcelle: historique.valeur };
      expect(positionSite(site, convertir)).toBeNull();
      const fichier = fichierSite(site, convertir, "2026-11-27T02:00:00Z");
      expect(fichier.parcelle).toEqual(historique.valeur);
      expect(fichier.contour).toBeNull();
      expect(lireFichierSite(fichier)).toMatchObject({ ok: false, champ: "parcelle" });
    }
    expect(convertir).not.toHaveBeenCalled();
    const fichierSansUnite = { ...fichierSite(base.valeur, null, "2026-11-27T02:00:00Z"), parcelle: { ...parcelle, units: undefined } };
    expect(lireFichierSite(fichierSansUnite)).toEqual({ ok: false, champ: "parcelle", motif: "unite_absente" });
  });

  it("conserve la position déclarée et la zone indicative avec une parcelle non qualifiée", () => {
    const base = validerContenuSite({
      fiche: { nom: "S" },
      observations: { geographic: { longitude: -7.6, latitude: 33.5, source: "saisi" } },
      zone: { anneau: [[1, 1], [3, 1], [3, 3], [1, 3]], provenance: "vue" },
    });
    const historique = validerParcelle({ ...parcelle, units: "ft" });
    if (!base.ok || !historique.ok) throw new Error("Site témoin invalide");
    const site = { ...base.valeur, parcelle: historique.valeur };
    const convertir = vi.fn(decale);

    expect(positionSite(site, convertir)).toEqual({ longitude: -7.6, latitude: 33.5, hypothese: true, source: "saisi" });
    expect(positionSite({ ...site, observations: OBSERVATIONS_SITE_VIDES }, convertir)).toMatchObject({ longitude: 2, latitude: 2, hypothese: true });
    expect(contourGeoJson(site, convertir)?.properties).toEqual({ nature: "zone-indicative", source: "Zone indicative (vue)" });
    expect(convertir).not.toHaveBeenCalled();
  });

  it("conserve un CRS inconnu et son unité déclarée pour consultation", () => {
    const site = validerContenuSite({ fiche: { nom: "S" }, parcelle: { ...parcelle, crs: "EPSG:999999", units: "ft" } });
    if (!site.ok) throw new Error("Site documentaire invalide");
    expect(site.valeur.parcelle).toMatchObject({ crs: "EPSG:999999", units: "ft" });
    expect(positionSite(site.valeur, () => null)).toBeNull();
    expect(contourGeoJson(site.valeur, () => null)).toBeNull();
  });

  it("garde la lecture documentaire existante hors des deux CRS métriques contrôlés", () => {
    const { units: _unite, ...brute } = { ...parcelle, crs: "EPSG:2056" };
    expect(validerParcelle(brute)).toMatchObject({ ok: true, valeur: { crs: brute.crs, units: "m" } });
    expect(validerParcelle({ ...brute, units: "  ft  " })).toMatchObject({ ok: true, valeur: { crs: brute.crs, units: "ft" } });
    expect(motifUniteParcelle(brute)).toBeNull();
  });

  it("emplacement de la Planche : nord absent → 0° gardé mais signalé non évalué", () => {
    const c = validerContenuSite({ fiche: { nom: "Villa" }, observations: { geographic: { longitude: -7.6, latitude: 33.5, source: "saisi" } } });
    if (!c.ok) throw new Error("invalide");
    expect(emplacementDepuisSite(c.valeur, positionSite(c.valeur, null))).toEqual({ latitude: 33.5, longitude: -7.6, nord: 0, lieu: "Villa", nordEvalue: false });
  });

  it("emplacement de la Planche : l'altitude du site garde sa source et son statut", () => {
    const c = (statut?: string) => validerContenuSite({ fiche: { nom: "Villa" }, observations: { geographic: { longitude: -12, latitude: 30, source: "saisi" }, altitudeReference: { valeur: 42, source: "Levé d'essai", ...(statut ? { statut } : {}) } } });
    const lu = (r: ReturnType<typeof c>) => { if (!r.ok) throw new Error("invalide"); return emplacementDepuisSite(r.valeur, positionSite(r.valeur, null)); };
    expect(lu(c("estimee"))).toMatchObject({ altitude: 42, altitudeSource: "Levé d'essai", altitudeStatut: "estimee" });
    expect(lu(c())).not.toHaveProperty("altitudeStatut");
  });

  it("étape 01 → site : parcelle, observations et altimétrie reprises telles quelles", () => {
    const elevation = { points: [[-7, 33, 40]], range: 0, at: "2026-11-27T00:00:00Z" };
    const c = contenuDepuisEtape01("Projet P", { ...parcelle, vertices: [[0, 0], [1, 0], [1, 1]], vertexIds: [], officialArea: null, sourceFile: "" }, { ...DEFAULT_SITE_OBSERVATIONS, priority: "retreat", elevation });
    expect(c.fiche).toEqual({ nom: "Projet P", nature: null, lieu: "Anfa" });
    expect(c.observations.priority).toBe("retreat");
    expect(c.altimetrie).toEqual(elevation);
    expect(validerContenuSite(JSON.parse(JSON.stringify(c))).ok).toBe(true);
  });
});

describe("etape01DepuisContenu — « Ouvrir un site… » à l'étape 01", () => {
  const parcelle = { vertices: [[0, 0], [10, 0], [10, 10]] as [number, number][], vertexIds: [], crs: "EPSG:26191", units: "m", officialArea: null, parcelNumber: "", commune: "", sourceFile: "" };
  const sansNord = { ...DEFAULT_SITE_OBSERVATIONS, nord: null, altitudeReference: null };
  it("rend ce que « Enregistrer comme site de projet » avait rangé", () => {
    const o = { ...DEFAULT_SITE_OBSERVATIONS, frontageEdge: 2, approachStatus: "documented" as const, source: "Visite du site", note: "n" };
    expect(etape01DepuisContenu(contenuDepuisEtape01("P", parcelle, o), null)).toEqual(o);
  });
  it("nouvelle parcelle : tout est remplacé ; même parcelle : seulement ce que le site déclare", () => {
    const projet = { ...DEFAULT_SITE_OBSERVATIONS, note: "à garder", backContext: "built" as const };
    const c = { parcelle, observations: { ...sansNord, frontContext: "open" as const }, altimetrie: null };
    expect(etape01DepuisContenu(c, null)).toMatchObject({ note: "", backContext: "unknown", frontContext: "open" });
    expect(etape01DepuisContenu(c, projet)).toMatchObject({ note: "à garder", backContext: "built", frontContext: "open" });
  });
  it("un côté hors du contour est écarté ; l'approche documentée redevient alors une hypothèse", () => {
    const observations = { ...sansNord, frontageEdge: 7, approachStatus: "documented" as const, source: "Visite du site" };
    expect(etape01DepuisContenu({ parcelle, observations, altimetrie: null }, null)).toMatchObject({ frontageEdge: null, approachStatus: "hypothesis" });
    expect(etape01DepuisContenu({ parcelle: null, observations: { ...observations, frontageEdge: 1 }, altimetrie: null }, null)).toMatchObject({ frontageEdge: null, approachStatus: "hypothesis" });
  });
});
