import { describe, expect, it } from "vitest";
import {
  blocAnonymise, classeVoirie, coucheOsmDeId, COUCHES_OSM_EMPRISE, decisionLectureOsm, decisionSortie, empriseDesMailles, empriseMaille,
  estBlocAnonymise, lireMaille, lireReponseOverpass, mailleDuPoint, maillesDeEmprise, mailleValide, MOTIFS_OSM, objetsDansEmprise,
  OBJETS_MAX_MAILLE_OSM, OCTETS_MAX_MAILLE_OSM, octetsUtf8, requeteOverpass, SORTIES_RESEAU,
} from "./index.js";

describe("GEO-OSM, grille des mailles", () => {
  it("rattache un point à sa maille de 0,01° et rend son emprise exacte", () => {
    expect(mailleDuPoint(-7.6253, 34.0082)).toBe("-763_3400");
    expect(empriseMaille("-763_3400")).toEqual([-7.63, 34.0, -7.62, 34.01]);
    // Une borne écrite pile sur la grille ne glisse pas dans la maille voisine.
    expect(mailleDuPoint(-7.62, 34.01)).toBe("-762_3401");
  });

  it("refuse un identifiant mal formé ou hors du globe", () => {
    expect(lireMaille("a_b")).toBeNull();
    expect(lireMaille("18000_0")).toBeNull();
    expect(lireMaille("-763_3400")).toEqual({ i: -763, j: 3400 });
  });

  it("liste les mailles d'une emprise, bords est et nord exclus, et refuse au-delà de la borne", () => {
    expect(maillesDeEmprise([-7.63, 34.0, -7.61, 34.01])).toEqual(["-763_3400", "-762_3400"]);
    expect(maillesDeEmprise([-7.635, 34.005, -7.615, 34.015])).toEqual(["-764_3400", "-763_3400", "-762_3400", "-764_3401", "-763_3401", "-762_3401"]);
    expect(maillesDeEmprise([-7.7, 34.0, -7.6, 34.1])).toBeNull();
  });

  it("forme le bloc anonymisé 3 × 3 aligné sur 0,03° autour du centre de la vue, sans dépendre de la forme de la vue", () => {
    const a = blocAnonymise([-7.6253, 34.0035, -7.6140, 34.0130]);
    const b = blocAnonymise([-7.6200, 34.0080, -7.6190, 34.0090]);
    expect(a).toEqual(b);
    expect(a.emprise).toEqual([-7.62, 33.99, -7.59, 34.02]);
    expect(a.mailles).toHaveLength(9);
    expect(estBlocAnonymise(a.mailles)).toBe(true);
    expect(estBlocAnonymise(a.mailles.slice(0, 8))).toBe(false);
    expect(estBlocAnonymise(["-763_3400", "-762_3400", "-761_3400", "-763_3401", "-762_3401", "-761_3401", "-763_3402", "-762_3402", "-761_3402"])).toBe(false);
  });

  it("couvre l'emprise des mailles et juge leur validité de 30 jours", () => {
    expect(empriseDesMailles(["-763_3400", "-762_3401"])).toEqual([-7.63, 34.0, -7.61, 34.02]);
    expect(empriseDesMailles([])).toBeNull();
    const t = new Date("2026-12-22T00:00:00Z");
    expect(mailleValide("2026-12-01T00:00:00Z", t)).toBe(true);
    expect(mailleValide("2026-11-01T00:00:00Z", t)).toBe(false);
    expect(mailleValide(null, t)).toBe(false);
  });
});

describe("GEO-OSM, confidentialité", () => {
  const bloc = blocAnonymise([-7.63, 34.00, -7.61, 34.01]).mailles;
  it("lit la vue sans site privé actif", () => {
    expect(decisionLectureOsm(false, "vue", ["-763_3400"])).toEqual({ autorisee: true });
  });
  it("site privé actif : refuse la vue, n'admet que le bloc anonymisé entier demandé par geste", () => {
    expect(decisionLectureOsm(true, "vue", bloc)).toEqual({ autorisee: false, motif: MOTIFS_OSM.sitePrive });
    expect(decisionLectureOsm(true, "bloc", bloc.slice(0, 4))).toMatchObject({ autorisee: false });
    expect(decisionLectureOsm(true, "bloc", bloc)).toEqual({ autorisee: true });
  });
  it("déclare la sortie osm-contexte, faite par le serveur et gardée", () => {
    expect(SORTIES_RESEAU.find((s) => s.id === "osm-contexte")).toMatchObject({ par: "serveur", parametre: "mailles-fixes", gardee: true });
    expect(decisionSortie("osm-contexte", true)).toMatchObject({ autorisee: false });
  });
});

describe("GEO-OSM, classes de voirie", () => {
  it("range les classes connues et laisse les autres non évaluées, jamais en desserte", () => {
    expect(classeVoirie("primary")).toBe("principale");
    expect(classeVoirie("tertiary_link")).toBe("secondaire");
    expect(classeVoirie("residential")).toBe("desserte");
    expect(classeVoirie("road")).toBe("non-evaluee");
    expect(classeVoirie("footway")).toBe("non-evaluee");
    expect(classeVoirie(undefined)).toBe("non-evaluee");
  });
});

describe("GEO-OSM, requête et réponse du fournisseur", () => {
  it("écrit la requête Overpass de la seule maille, dans l'ordre sud, ouest, nord, est", () => {
    const q = requeteOverpass("voirie", "-763_3400");
    expect(q).toContain('way["highway"~"^(motorway|');
    expect(q).toContain(")$\"](34,-7.63,34.01,-7.62);out tags geom;");
    // Revue E-27 (contre-lecture) : aucun [bbox] global, qui découperait la géométrie de out geom à la maille.
    expect(q).not.toContain("[bbox:");
    expect(requeteOverpass("bati", "-763_3400")).toContain('way["building"](34,-7.63,34.01,-7.62);relation["building"]["type"="multipolygon"](34,-7.63,34.01,-7.62);');
    expect(q).toContain('way["highway"~"^(motorway|');
    expect(requeteOverpass("bati", "-763_3400")).toContain('relation["building"]["type"="multipolygon"]');
  });

  const reponse = (elements: unknown[], extra: Record<string, unknown> = {}) =>
    JSON.stringify({ osm3s: { timestamp_osm_base: "2026-12-22T03:00:00Z" }, elements, ...extra });
  const g = (pts: [number, number][]) => pts.map(([lon, lat]) => ({ lon, lat }));

  it("lit les voies avec leur classe et les seules propriétés déclarées", () => {
    const r = lireReponseOverpass("voirie", reponse([
      { type: "way", id: 1, tags: { highway: "primary", name: "Route", surface: "asphalt" }, geometry: g([[-7.625, 34.005], [-7.621, 34.006]]) },
      { type: "way", id: 2, tags: { highway: "road" }, geometry: g([[-7.624, 34.004], [-7.622, 34.004]]) },
      { type: "way", id: 3, tags: { highway: "residential" }, geometry: g([[-7.624, 34.004]]) },
    ]));
    expect(r).toMatchObject({ etat: "lue", ecartes: 1, baseOsm: "2026-12-22T03:00:00Z" });
    if (r.etat !== "lue") throw new Error();
    expect(r.objets.map((o) => [o.code, o.proprietes])).toEqual([
      ["w1", { highway: "primary", name: "Route", classe: "principale" }],
      ["w2", { highway: "road", classe: "non-evaluee" }],
    ]);
  });

  it("lit le bâti fermé avec height et building:levels tels quels, écarte l'ouvert et le multipolygone ambigu", () => {
    const carre: [number, number][] = [[-7.62, 34.00], [-7.619, 34.00], [-7.619, 34.001], [-7.62, 34.00]];
    const r = lireReponseOverpass("bati", reponse([
      { type: "way", id: 10, tags: { building: "yes", height: "12", "building:levels": "3" }, geometry: g(carre) },
      { type: "way", id: 11, tags: { building: "yes" }, geometry: g(carre.slice(0, 3)) },
      { type: "way", id: 12, tags: { building: "no" }, geometry: g(carre) },
      { type: "relation", id: 20, tags: { building: "yes", type: "multipolygon" }, members: [{ role: "outer", geometry: g(carre) }, { role: "inner", geometry: g(carre) }] },
      { type: "relation", id: 21, tags: { building: "yes", type: "multipolygon" }, members: [{ role: "outer", geometry: g(carre) }, { role: "outer", geometry: g(carre) }, { role: "inner", geometry: g(carre) }] },
    ]));
    if (r.etat !== "lue") throw new Error();
    expect(r.ecartes).toBe(3);
    expect(r.objets.map((o) => [o.code, o.geometrie.type])).toEqual([["w10", "Polygon"], ["r20", "MultiPolygon"]]);
    expect(r.objets[0]!.proprietes).toEqual({ building: "yes", height: "12", "building:levels": "3" });
  });

  it("rend la maille non évaluée, jamais vide ni tronquée : illisible, remarque d'erreur, trop d'objets, trop lourde", () => {
    expect(lireReponseOverpass("voirie", "<html>")).toEqual({ etat: "non-evaluee", motif: MOTIFS_OSM.illisible });
    expect(lireReponseOverpass("voirie", reponse([], { remark: "runtime error: Query timed out" }))).toEqual({ etat: "non-evaluee", motif: MOTIFS_OSM.tropLourd });
    const beaucoup = Array.from({ length: OBJETS_MAX_MAILLE_OSM + 1 }, (_, k) => ({ type: "way", id: k, tags: { highway: "service" }, geometry: g([[-7.62, 34.00], [-7.619, 34.00]]) }));
    expect(lireReponseOverpass("voirie", reponse(beaucoup))).toEqual({ etat: "non-evaluee", motif: MOTIFS_OSM.tropObjets });
    expect(lireReponseOverpass("voirie", " ".repeat(OCTETS_MAX_MAILLE_OSM + 1))).toEqual({ etat: "non-evaluee", motif: MOTIFS_OSM.tropLourd });
    // Revue E-27, P2-4 : la taille est comptée en octets. 6 millions de « é » restent sous la borne en caractères mais
    // pèsent 12 Mo en UTF-8 : refusés.
    const lourd = `{"elements":[],"x":"${"é".repeat(6_000_000)}"}`;
    expect(lourd.length).toBeLessThan(OCTETS_MAX_MAILLE_OSM);
    expect(octetsUtf8(lourd)).toBe(new TextEncoder().encode(lourd).length);
    expect(lireReponseOverpass("voirie", lourd)).toEqual({ etat: "non-evaluee", motif: MOTIFS_OSM.tropLourd });
    expect(octetsUtf8("a€😀")).toBe(1 + 3 + 4);
  });
});

describe("GEO-OSM, lecture servie", () => {
  it("rend une fois l'objet à cheval sur deux mailles et filtre par l'emprise", () => {
    const voie = { code: "w1", geometrie: { type: "LineString" as const, coordinates: [[-7.625, 34.005], [-7.615, 34.005]] }, proprietes: {} };
    const loin = { code: "w2", geometrie: { type: "LineString" as const, coordinates: [[-7.629, 34.009], [-7.628, 34.009]] }, proprietes: {} };
    expect(objetsDansEmprise([{ objets: [voie, loin] }, { objets: [voie] }], [-7.622, 34.00, -7.61, 34.006]).map((o) => o.code)).toEqual(["w1"]);
  });
  it("désigne les deux couches par leur identifiant de catalogue", () => {
    expect(coucheOsmDeId(COUCHES_OSM_EMPRISE.voirie.id)).toBe("voirie");
    expect(coucheOsmDeId("osm-mar-canaux")).toBeNull();
    expect(COUCHES_OSM_EMPRISE.bati.proprietesExposees).toContain("building");
    expect(COUCHES_OSM_EMPRISE.voirie.proprietesExposees).toContain("highway");
  });
});
