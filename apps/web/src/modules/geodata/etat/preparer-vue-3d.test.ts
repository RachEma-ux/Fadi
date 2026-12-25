import { describe, expect, it, vi } from "vitest";
import { COMPOSITION_INITIALE, type Composition, type CoucheComposee } from "@parcours/geodata-model";
import { ErreurGeoData, type CarteRecue, type CoucheRecue } from "../client";
import { annonceVue3D, calquesADecouper, calquesHorsZone, carteDeReference, demandeDecoupage, estCarteVue3D, nomCarteVue3D, reprendreParNom } from "./preparer-vue-3d";

const calque = (coucheId: string, plus: Partial<CoucheComposee> = {}): CoucheComposee =>
  ({ coucheId, versionId: `${coucheId}-v1`, visible: true, opacite: 1, filtre: null, style: { mode: "simple", couleur: "#336699" }, ...plus });
const droits = (stockage: "autorise" | "refuse" = "autorise") => ({
  consultation: "autorise", mise_en_cache: "autorise", stockage, telechargement: "autorise", export: "autorise", redistribution: "autorise" });
const couche = (id: string, plus: { type?: string; crs?: string; objets?: number; droits?: unknown; qualification?: string } = {}) => ({
  id, titre: id, typeGeometrie: plus.type ?? "polygone", nombreObjets: plus.objets ?? 3,
  version: { id: `${id}-v1`, empreinte: "a".repeat(64), qualification: { etat: plus.qualification ?? "qualifiee" }, crsSource: plus.crs ?? "OGC:CRS84", droits: plus.droits ?? droits() },
}) as unknown as CoucheRecue;
const carteDe = (...couches: CoucheComposee[]): Composition => ({ ...COMPOSITION_INITIALE, couches });
const zone = { id: "z1", revision: 2 };

describe("vue 3D préparée depuis l'écran (GDE-L06)", () => {
  it("annonce les objets que le découpage n'a pas examinés (F7R-015)", () => {
    expect(annonceVue3D(undefined)).toBe("Vue 3D préparée, brouillon enregistré");
    expect(annonceVue3D(1)).toContain("1 objet très étendu (segment de plus de 10°) n'a pas été examiné");
    expect(annonceVue3D(3)).toContain("3 objets très étendus (segments de plus de 10°) n'ont pas été examinés");
  });
  it("nomme chaque calque qui ne se découpe pas, avec son motif", () => {
    const carte = carteDe(calque("a"), calque("relief"), calque("masque", { visible: false }), calque("filtre", { filtre: { propriete: "p", operateur: "egal", valeur: "x" } as never }),
      calque("prive"), calque("droits"), calque("repere"), calque("vide"), calque("loin"));
    const couches = new Map([couche("a"), couche("relief", { type: "raster" }), couche("filtre"), couche("prive", { qualification: "provisoire" }), couche("droits", { droits: droits("refuse") }),
      couche("repere", { crs: "EPSG:26191" }), couche("vide", { objets: 0 }), couche("loin")].map(c => [c.id, c]));
    expect(Object.fromEntries(calquesADecouper(carte, couches, new Set(["loin"])).map(c => [c.coucheId, c.motif]))).toEqual({
      a: null, relief: "raster", masque: "masque", filtre: "filtre", prive: "qualification", droits: "droits", repere: "repere", vide: "vide", loin: "hors-zone" });
    expect(demandeDecoupage(zone, carte, couches, { id: "c", revision: 1 })).toBeNull();
  });

  it("demande le découpage de tous les calques, rattaché à la zone et à la carte enregistrées", () => {
    const carte = carteDe(calque("a"), calque("b"));
    const d = demandeDecoupage(zone, carte, new Map([["a", couche("a")], ["b", couche("b", { crs: "EPSG:4326" })]]), { id: "carte1", revision: 4 });
    expect(d?.demande).toMatchObject({ zone: { zoneId: "z1", revision: 2 }, composition: { carteId: "carte1", revision: 4 } });
    expect(d?.sources.map(s => [s.coucheId, s.analytique, s.spatial.crsSource])).toEqual([["a", true, "OGC:CRS84"], ["b", true, "EPSG:4326"]]);
    expect(d?.resultats).toEqual([]);
    // Un seul calque : le gabarit Superposition le refuserait à l'enregistrement.
    expect(demandeDecoupage(zone, carteDe(calque("a")), new Map([["a", couche("a")]]), { id: "carte1", revision: 4 })).toBeNull();
  });

  it("donne à la carte un nom reconnu, jamais pris deux fois ni trop long", () => {
    expect(nomCarteVue3D("Quartier", new Set())).toBe("Quartier, vue 3D");
    expect(nomCarteVue3D("Quartier", new Set(["Quartier, vue 3D"]))).toBe("Quartier, vue 3D (2)");
    const long = nomCarteVue3D("x".repeat(200), new Set());
    expect(long).toHaveLength(120);
    expect([long, "Quartier, vue 3D (2)", "Quartier"].map(estCarteVue3D)).toEqual([true, true, false]);
  });

  it("reprend la carte d'un essai précédent, la révise si la composition change, sans toucher à une carte de travail", async () => {
    const v1 = carteDe(calque("a")), v2 = carteDe(calque("b"));
    const recue = (plus: Partial<CarteRecue>) => ({ id: "c1", nom: "Q, vue 3D", revision: 3, etat: "active", composition: v1, ...plus }) as CarteRecue;
    const acces = (carte: CarteRecue | Error) => ({
      carte: vi.fn(async () => { if (carte instanceof Error) throw carte; return carte; }),
      cartes: vi.fn(async (etat: string) => ({ cartes: etat === "archivee" ? [{ id: "vieille", nom: "Q, vue 3D" }] : [] })),
      creerCarte: vi.fn(async (nom: string, composition: Composition) => recue({ id: "neuve", nom, revision: 1, composition })),
      reviserCarte: vi.fn(async (id: string, corps: { composition: Composition }) => recue({ id, revision: 4, composition: corps.composition })),
    });
    const absente = new Error("404"), introuvable = (e: unknown) => e === absente;
    let api = acces(recue({}));
    expect(await carteDeReference(api, "Q", v1, "c1", introuvable)).toMatchObject({ id: "c1", revision: 3 });
    expect(api.reviserCarte).not.toHaveBeenCalled();
    expect(await carteDeReference(api, "Q", v2, "c1", introuvable)).toMatchObject({ id: "c1", revision: 4 });
    expect(api.creerCarte).not.toHaveBeenCalled();
    for (const connue of [recue({ nom: "Carte de travail" }), recue({ etat: "archivee" }), absente]) {
      api = acces(connue);
      expect(await carteDeReference(api, "Q", v1, "c1", introuvable)).toMatchObject({ id: "neuve", nom: "Q, vue 3D (2)" });
      expect(api.reviserCarte).not.toHaveBeenCalled();
    }
    await expect(carteDeReference(acces(new Error("panne")), "Q", v1, "c1", introuvable)).rejects.toThrow("panne");
  });

  it("création sans réponse : dite incertaine, puis reprise par son nom sans seconde carte", async () => {
    const v1 = carteDe(calque("a")), cartes: { id: string; nom: string }[] = [];
    const recue = { id: "c9", nom: "Q, vue 3D", revision: 1, etat: "active", composition: v1 } as CarteRecue;
    const acces = {
      carte: vi.fn(async () => recue), cartes: vi.fn(async (etat: string) => ({ cartes: etat === "active" ? cartes : [] })), reviserCarte: vi.fn(),
      // Le serveur a créé la carte, la réponse se perd.
      creerCarte: vi.fn(async () => { cartes.push(recue); throw new ErreurGeoData(0, "reseau", "coupé"); }),
    };
    await expect(carteDeReference(acces, "Q", v1, undefined, () => false)).rejects.toMatchObject({ nom: "Q, vue 3D" });
    expect(await carteDeReference(acces, "Q", v1, reprendreParNom("Q, vue 3D"), () => false)).toMatchObject({ id: "c9" });
    expect(acces.creerCarte).toHaveBeenCalledTimes(1);
    // Refus net du serveur : rien n'a été créé, l'erreur d'origine est rendue.
    acces.creerCarte.mockRejectedValueOnce(new ErreurGeoData(422, "invalide", "refus"));
    await expect(carteDeReference(acces, "R", v1, undefined, () => false)).rejects.toBeInstanceOf(ErreurGeoData);
  });

  it("nomme un calque sans objet dans la zone", () => {
    expect(calquesHorsZone(carteDe(calque("a"), calque("b")), [{ coucheId: "a" }])).toEqual(["b"]);
  });
});
