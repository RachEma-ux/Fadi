import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, lireDroits } from "@parcours/geodata-model";
import { ajouterCouche } from "../composition-ops";
import { qualifierEchange, qualifierSources, verdictImageValable } from "./qualification-sorties";

const composition = ajouterCouche(COMPOSITION_INITIALE, "a", "v1", { mode: "categories" });
const carte = {
  id: "carte-a", revision: 1, composition,
  disponibilite: { a: { etat: "disponible", versionPlusRecente: null } },
} as const;
const source = {
  titre: "Test", typeGeometrie: "point",
  version: {
    id: "v1", libelle: "Version test", licence: " ", attribution: "Auteur", periode: null,
    crsSource: " ", droits: lireDroits({ export: "autorise", telechargement: "refuse" }),
  },
} as const;

describe("Qualification des sorties GeoData", () => {
  it("sépare les usages et garde les métadonnées absentes à null", () => {
    expect(qualifierSources(carte, new Map([["a", source]]))).toMatchObject([{
      composition: "autorise", telechargement: "refuse", periode: null, crsSource: null, licence: null,
    }]);
  });
  it("ne reprend pas la licence ni les droits d’une autre version", () => {
    const autre = { ...source, version: { ...source.version, id: "v2" } };
    expect(qualifierSources(carte, new Map([["a", autre]]))).toMatchObject([{
      versionId: "v1", composition: "inconnu", telechargement: "inconnu", attribution: null,
    }]);
  });
  it("conserve la ligne refusée sans exposer les métadonnées et exclut les couches masquées", () => {
    const indisponible = { ...carte, disponibilite: { a: { etat: "inaccessible", motif: "Refus de test" } } } as const;
    const sources = new Map([["a", source]]);
    expect(qualifierSources(indisponible, sources)).toMatchObject([{ titre: null, motif: "Refus de test", composition: "inconnu" }]);
    expect(qualifierSources({ ...carte, composition: { ...composition, couches: composition.couches.map(c => ({ ...c, visible: false })) } }, sources)).toEqual([]);
  });
  it("échange vectoriel : mêmes règles que le serveur, motif donné, Planche seulement pour voirie et bâti qualifiés", () => {
    const droits = lireDroits({ consultation: "autorise", export: "autorise" });
    const couche = (c: object = {}, v: object = {}) => ({
      titre: "Test", typeGeometrie: "ligne", proprietesExposees: ["highway"], raster: null, ...c,
      version: { id: "v1", libelle: "2026", droits, qualification: { etat: "qualifiee" }, ...v },
    }) as never;
    const de = (c: never) => qualifierEchange(composition, new Map([["a", c]]))[0]!;
    expect(de(couche())).toMatchObject({ motif: null, planche: "voirie" });
    expect(de(couche({ typeGeometrie: "polygone", proprietesExposees: ["building"] }))).toMatchObject({ motif: null, planche: "bati" });
    // Transmissible à Studio 05, mais jamais supposée voirie ou bâti.
    expect(de(couche({ proprietesExposees: ["waterway"] }))).toMatchObject({ motif: null, planche: null });
    expect(de(couche({}, { qualification: { etat: "provisoire" } }))).toMatchObject({ motif: null, planche: null });
    for (const d of [{ consultation: "autorise" }, { consultation: "autorise", export: "refuse" }, { export: "autorise" }, {}]) {
      const r = de(couche({}, { droits: lireDroits(d) }));
      expect(r.motif).toBeTruthy();
      expect(r.planche).toBeNull();
    }
    expect(de(couche({ typeGeometrie: "raster" })).motif).toMatch(/matricielle/);
    expect(de(couche({}, { id: "v2" }))).toMatchObject({ titre: null, motif: "Version non disponible.", planche: null });
    // Fiche non lue : aucun verdict, jamais un refus inventé. Un refus donné par la carte garde son motif.
    expect(qualifierEchange(composition, new Map())).toMatchObject([{ coucheId: "a", titre: null, etat: "non-evalue", motif: null }]);
    expect(qualifierEchange(composition, new Map(), carte.disponibilite)).toMatchObject([{ etat: "non-evalue", motif: null }]);
    expect(qualifierEchange(composition, new Map([["a", couche()]]), { a: { etat: "retiree", motif: "Retirée" } })).toMatchObject([{ titre: null, etat: "refuse", motif: "Retirée" }]);
    expect(de(couche({ sourcePrix: true }))).toMatchObject({ etat: "possible", prix: true });
    expect(qualifierEchange({ couches: composition.couches.map((c) => ({ ...c, visible: false })) }, new Map())).toEqual([]);
  });
  it("écarte une autorisation expirée, refusée ou liée à une autre carte, révision ou vue", () => {
    const verdict = { carteId: carte.id, etat: "autorise", carteRevision: 1, expireLe: new Date(100).toISOString() } as const;
    expect(verdictImageValable(carte, carte, composition, verdict, 99)).toBe(true);
    expect(verdictImageValable(carte, carte, composition, verdict, 100)).toBe(false);
    expect(verdictImageValable(carte, carte, composition, { ...verdict, etat: "refuse" }, 99)).toBe(false);
    expect(verdictImageValable(carte, carte, composition, { ...verdict, carteId: "autre" }, 99)).toBe(false);
    expect(verdictImageValable(carte, carte, composition, { ...verdict, carteRevision: 2 }, 99)).toBe(false);
    for (const active of [null, { ...carte, id: "autre" }, { ...carte, revision: 2 }]) {
      expect(verdictImageValable(carte, active, composition, verdict, 99)).toBe(false);
    }
    const autreVue = { ...composition, camera: { ...composition.camera, zoom: 0 } };
    expect(verdictImageValable(carte, carte, autreVue, verdict, 99)).toBe(false);
  });
});
