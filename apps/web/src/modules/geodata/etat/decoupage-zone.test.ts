import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, type Composition, type CoucheComposee } from "@parcours/geodata-model";
import { ErreurGeoData, type CoucheRecue } from "../client";
import { couchesALire, couchesDuDecoupage, demandeDecoupageZone, echecDecoupage, longueurLue, partLue, resumerDecoupage, surfaceLue, type ResultatDecoupage } from "./decoupage-zone";
import { demandeDecoupage } from "./preparer-vue-3d";
import { cercleDeZone, libelleCercle, lireCercleSaisi } from "./zone-cercle";

const calque = (coucheId: string, plus: Partial<CoucheComposee> = {}): CoucheComposee =>
  ({ coucheId, versionId: `${coucheId}-v1`, visible: true, opacite: 1, filtre: null, style: { mode: "simple", couleur: "#336699" }, ...plus });
const droits = (stockage: "autorise" | "refuse" = "autorise") => ({
  consultation: "autorise", mise_en_cache: "autorise", stockage, telechargement: "autorise", export: "autorise", redistribution: "autorise" });
const couche = (id: string, plus: { type?: string; crs?: string; objets?: number; droits?: unknown; version?: string } = {}) => ({
  id, titre: id, typeGeometrie: plus.type ?? "polygone", nombreObjets: plus.objets ?? 3,
  version: { id: plus.version ?? `${id}-v1`, empreinte: "a".repeat(64), crsSource: plus.crs ?? "OGC:CRS84", droits: plus.droits ?? droits() },
}) as unknown as CoucheRecue;
const connues = (...c: CoucheRecue[]) => new Map(c.map((x) => [x.id, x]));
const carteDe = (...couches: CoucheComposee[]): Composition => ({ ...COMPOSITION_INITIALE, couches });
const forme = { type: "Cercle", centre: [0, 0], rayonM: 250, toleranceM: 0.1 };
const zone = { id: "z1", revision: 2, provenanceDetail: null }, disque = { ...zone, provenanceDetail: `gde-cercle/1:${JSON.stringify(forme)}` };
const reference = { id: "carte1", revision: 4 };

describe("découpage analytique d'une zone (STU-012)", () => {
  it("nomme ce qui est laissé de côté et ce qui bloque, du dessus vers le dessous", () => {
    const carte = carteDe(calque("a"), calque("relief"), calque("masque", { visible: false }), calque("filtre", { filtre: { propriete: "p", operateur: "egal", valeur: "x" } as never }), calque("droits"), calque("vide"), calque("repere"), calque("ancienne"), calque("partie"));
    const lues = couchesDuDecoupage(carte, connues(couche("a"), couche("relief", { type: "raster" }), couche("masque"), couche("filtre"), couche("droits", { droits: droits("refuse") }), couche("vide", { objets: 0 }),
      couche("repere", { crs: "EPSG:26191" }), couche("ancienne", { version: "autre" })));
    expect(lues.map((c) => [c.coucheId, c.blocage ?? c.ecart])).toEqual([["partie", "inconnue"], ["ancienne", "version"], ["repere", "repere"], ["vide", "vide"], ["droits", "droits"], ["filtre", "filtre"], ["masque", "masque"], ["relief", "raster"], ["a", null]]);
  });
  it("une couche disponible dont la fiche n'est pas lue est à lire, pas indisponible", () => {
    const carte = { composition: carteDe(calque("a"), calque("lente"), calque("retiree")), disponibilite: { a: { etat: "disponible" }, lente: { etat: "disponible" }, retiree: { etat: "retiree" } } as never };
    expect(couchesALire(carte, connues(couche("a")))).toEqual(["lente"]);
  });
  it("déclare chaque couche de la carte et ne calcule que celles qui se découpent", () => {
    const d = demandeDecoupageZone(zone, carteDe(calque("a"), calque("b", { visible: false })), connues(couche("a"), couche("b", { crs: "EPSG:4326" })), reference)!;
    expect(d.sources.map((s) => [s.coucheId, s.analytique])).toEqual([["a", true], ["b", false]]);
    expect(d).toMatchObject({ gabarit: { id: "plan", version: "1" }, demande: { zone: { zoneId: "z1", revision: 2 }, composition: { carteId: "carte1", revision: 4 } }, decoupage: { tolerance: 0 } });
  });
  it("une couche bloquante ou une carte sans couche à découper ne part pas au serveur", () => {
    expect(demandeDecoupageZone(zone, carteDe(calque("a"), calque("r")), connues(couche("a"), couche("r", { crs: "EPSG:26191" })), reference)).toBeNull();
    expect(demandeDecoupageZone(zone, carteDe(calque("a", { visible: false })), connues(couche("a")), reference)).toBeNull();
    expect(demandeDecoupageZone(zone, carteDe(), connues(), reference)).toBeNull();
  });
  it("un cercle garde son écart déclaré, dans le découpage comme dans la vue 3D", () => {
    const couches = connues(couche("a"), couche("b"));
    expect(demandeDecoupageZone(disque, carteDe(calque("a")), couches, reference)!.decoupage).toMatchObject({ tolerance: 0.1 });
    couches.forEach((c) => { (c.version as { qualification?: unknown }).qualification = { etat: "qualifiee" }; });
    expect(demandeDecoupage(disque, carteDe(calque("a"), calque("b")), couches, reference)!.decoupage).toMatchObject({ tolerance: 0.1 });
    expect(demandeDecoupage(zone, carteDe(calque("a"), calque("b")), couches, reference)!.decoupage).toMatchObject({ tolerance: 0 });
  });
  it("résume par couche, sépare les contacts et ne confond jamais absent et zéro", () => {
    const base = { aireZoneM2: 200, aireCouverteM2: 50, cercle: null, methode: { id: "m", version: "2" },
      sources: [["bati", "polygone"], ["voies", "ligne"], ["points", "point"]].map(([coucheId, type]) => ({ coucheId: coucheId!, type: type!, licence: "", attribution: "" })) };
    const r: ResultatDecoupage = { ...base, objets: [
      { coucheId: "bati", contact: false, aireM2: 30, longueurM: null }, { coucheId: "bati", contact: false, aireM2: 30, longueurM: null }, { coucheId: "bati", contact: true, aireM2: 0, longueurM: null },
      { coucheId: "points", contact: false, aireM2: null, longueurM: null }] };
    expect(resumerDecoupage(r, ["points", "bati", "voies", "relief"])).toEqual({ contacts: 1, part: 0.25, lignes: [
      { coucheId: "points", objets: 1, aireM2: null, longueurM: null }, { coucheId: "bati", objets: 2, aireM2: 60, longueurM: null }, { coucheId: "voies", objets: 0, aireM2: null, longueurM: 0 }] });
    expect(resumerDecoupage({ ...r, aireCouverteM2: null }, []).part).toBeNull();
  });
  it("une valeur plus petite que l'arrondi ne s'affiche pas zéro", () => {
    expect([surfaceLue(0), surfaceLue(0.2), surfaceLue(41_200)]).toEqual(["0 m²", "moins de 1 m²", "4,12 ha"].map((x) => expect.stringMatching(x.replace(" ", "\\s"))));
    expect(longueurLue(0.2)).toBe("moins de 1 m");
    expect([partLue(0), partLue(0.0001), partLue(0.21)]).toEqual(["0,0 %", "moins de 0,1 %", "21,0 %"]);
  });
  it("chaque refus a son motif", () => {
    const e = (statut: number, code: string, motif?: string) => echecDecoupage(new ErreurGeoData(statut, code, "", motif ? { motif } : {}));
    expect([e(503, "delai"), e(422, "budget", "budget"), e(422, "geometrie", "geometrie"), e(422, "crs", "crs"), e(404, "indisponible"), e(409, "x"), e(0, "reseau"), e(500, "x"), echecDecoupage(new Error())])
      .toEqual(["delai", "budget", "geometrie", "refus", "indisponible", "conflit", "reseau", "panne", "panne"]);
  });
});

describe("zone en cercle", () => {
  it("relit le cercle déclaré et le dit en mètres ; une provenance libre n'est pas un cercle", () => {
    expect(cercleDeZone(disque)).toEqual(forme);
    expect(libelleCercle(cercleDeZone(disque)!)).toBe("cercle de 250 m de rayon");
    expect(libelleCercle({ rayonM: 250.5 }).replace(/\s/g, " ")).toMatch(/^cercle de 250,50? m de rayon$/);
    for (const provenanceDetail of [null, "cercle", "gde-cercle/1:{", 'gde-cercle/1:{"type":"Cercle","centre":[0,0],"rayonM":0,"toleranceM":1}']) expect(cercleDeZone({ provenanceDetail })).toBeNull();
  });
  it("accepte la virgule décimale et refuse ce que le serveur refuserait", () => {
    const s = { lon: "0,5", lat: "-0.25", rayon: "250", ecart: "0,1" };
    expect(lireCercleSaisi(s)).toEqual({ forme: { type: "Cercle", centre: [0.5, -0.25], rayonM: 250, toleranceM: 0.1 } });
    // Milliers écrits avec une espace, insécable ou fine comprise ; une espace ailleurs reste refusée.
    for (const rayon of ["50 000", "50\u00a0000", "50\u202f000"]) expect(lireCercleSaisi({ ...s, rayon })).toMatchObject({ forme: { rayonM: 50_000 } });
    for (const rayon of ["50 00", "5 0000", "1 2"]) expect(lireCercleSaisi({ ...s, rayon })).toHaveProperty("erreur");
    for (const faux of [{ lon: "" }, { lat: "86" }, { rayon: "0" }, { rayon: "50001" }, { rayon: "" }, { ecart: "0" }, { ecart: "" }, { ecart: "250" }, { rayon: "50000", ecart: "0,0001" }])
      expect(lireCercleSaisi({ ...s, ...faux })).toHaveProperty("erreur");
  });
});
