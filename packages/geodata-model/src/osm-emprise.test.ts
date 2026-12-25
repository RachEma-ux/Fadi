import { describe, expect, it } from "vitest";
import {
  blocAnonymise, classeVoirie, coucheOsmDeId, COUCHES_OSM_EMPRISE, decisionLectureOsm, decisionSortie, empriseDesMailles, empriseMaille,
  estBlocAnonymise, lireMaille, lireReponseOverpass, mailleDuPoint, maillesDeEmprise, mailleValide, MOTIFS_OSM, objetsDansEmprise,
  OBJETS_MAX_MAILLE_OSM, OCTETS_MAX_MAILLE_OSM, octetsUtf8, requeteOverpass, SORTIES_RESEAU,
} from "./index.js";

describe("GEO-OSM, grille des mailles", () => {
  it("rattache un point à sa maille de 0,01° et rend son emprise exacte", () => {
    expect(mailleDuPoint(-7.3253, 33.7082)).toBe("-733_3370");
    expect(empriseMaille("-733_3370")).toEqual([-7.33, 33.7, -7.32, 33.71]);
    // Une borne écrite pile sur la grille ne glisse pas dans la maille voisine.
    expect(mailleDuPoint(-7.32, 33.71)).toBe("-732_3371");
  });

  it("refuse un identifiant mal formé ou hors du globe", () => {
    expect(lireMaille("a_b")).toBeNull();
    expect(lireMaille("18000_0")).toBeNull();
    expect(lireMaille("-733_3370")).toEqual({ i: -733, j: 3370 });
  });

  it("liste les mailles d'une emprise, bords est et nord exclus, et refuse au-delà de la borne", () => {
    expect(maillesDeEmprise([-7.33, 33.7, -7.31, 33.71])).toEqual(["-733_3370", "-732_3370"]);
    expect(maillesDeEmprise([-7.335, 33.705, -7.315, 33.715])).toEqual(["-734_3370", "-733_3370", "-732_3370", "-734_3371", "-733_3371", "-732_3371"]);
    expect(maillesDeEmprise([-7.4, 33.7, -7.3, 33.8])).toBeNull();
  });

  it("forme le bloc anonymisé 3 × 3 aligné sur 0,03° autour du centre de la vue, sans dépendre de la forme de la vue", () => {
    const a = blocAnonymise([-7.3253, 33.7035, -7.3140, 33.7130]);
    const b = blocAnonymise([-7.3200, 33.7080, -7.3190, 33.7090]);
    expect(a).toEqual(b);
    expect(a.emprise).toEqual([-7.32, 33.69, -7.29, 33.72]);
    expect(a.mailles).toHaveLength(9);
    expect(estBlocAnonymise(a.mailles)).toBe(true);
    expect(estBlocAnonymise(a.mailles.slice(0, 8))).toBe(false);
    expect(estBlocAnonymise(["-733_3370", "-732_3370", "-731_3370", "-733_3371", "-732_3371", "-731_3371", "-733_3372", "-732_3372", "-731_3372"])).toBe(false);
  });

  it("couvre l'emprise des mailles et juge leur validité de 30 jours", () => {
    expect(empriseDesMailles(["-733_3370", "-732_3371"])).toEqual([-7.33, 33.7, -7.31, 33.72]);
    expect(empriseDesMailles([])).toBeNull();
    const t = new Date("2026-12-22T00:00:00Z");
    expect(mailleValide("2026-12-01T00:00:00Z", t)).toBe(true);
    expect(mailleValide("2026-11-01T00:00:00Z", t)).toBe(false);
    expect(mailleValide(null, t)).toBe(false);
  });
});

describe("GEO-OSM, confidentialité", () => {
  const bloc = blocAnonymise([-7.33, 33.70, -7.31, 33.71]).mailles;
  it("lit la vue sans site privé actif", () => {
    expect(decisionLectureOsm(false, "vue", ["-733_3370"])).toEqual({ autorisee: true });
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
    const q = requeteOverpass("voirie", "-733_3370");
    expect(q).toContain('way["highway"~"^(motorway|');
    expect(q).toContain(")$\"](33.7,-7.33,33.71,-7.32);out tags geom;");
    // Revue E-27 (contre-lecture) : aucun [bbox] global, qui découperait la géométrie de out geom à la maille.
    expect(q).not.toContain("[bbox:");
    expect(requeteOverpass("bati", "-733_3370")).toContain('way["building"](33.7,-7.33,33.71,-7.32);relation["building"]["type"="multipolygon"](33.7,-7.33,33.71,-7.32);');
    expect(q).toContain('way["highway"~"^(motorway|');
    expect(requeteOverpass("bati", "-733_3370")).toContain('relation["building"]["type"="multipolygon"]');
  });

  const reponse = (elements: unknown[], extra: Record<string, unknown> = {}) =>
    JSON.stringify({ osm3s: { timestamp_osm_base: "2026-12-22T03:00:00Z" }, elements, ...extra });
  const g = (pts: [number, number][]) => pts.map(([lon, lat]) => ({ lon, lat }));

  it("lit les voies avec leur classe et les seules propriétés déclarées", () => {
    const r = lireReponseOverpass("voirie", reponse([
      { type: "way", id: 1, tags: { highway: "primary", name: "Route", surface: "asphalt" }, geometry: g([[-7.325, 33.705], [-7.321, 33.706]]) },
      { type: "way", id: 2, tags: { highway: "road" }, geometry: g([[-7.324, 33.704], [-7.322, 33.704]]) },
      { type: "way", id: 3, tags: { highway: "residential" }, geometry: g([[-7.324, 33.704]]) },
    ]));
    expect(r).toMatchObject({ etat: "lue", ecartes: 1, baseOsm: "2026-12-22T03:00:00Z" });
    if (r.etat !== "lue") throw new Error();
    expect(r.objets.map((o) => [o.code, o.proprietes])).toEqual([
      ["w1", { highway: "primary", name: "Route", classe: "principale", pont: "non" }],
      ["w2", { highway: "road", classe: "non-evaluee", pont: "non" }],
    ]);
  });

  it("lit le bâti fermé avec height et building:levels tels quels, écarte l'ouvert et le multipolygone ambigu", () => {
    const carre: [number, number][] = [[-7.32, 33.70], [-7.319, 33.70], [-7.319, 33.701], [-7.32, 33.70]];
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
    const beaucoup = Array.from({ length: OBJETS_MAX_MAILLE_OSM + 1 }, (_, k) => ({ type: "way", id: k, tags: { highway: "service" }, geometry: g([[-7.32, 33.70], [-7.319, 33.70]]) }));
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
    const voie = { code: "w1", geometrie: { type: "LineString" as const, coordinates: [[-7.325, 33.705], [-7.315, 33.705]] }, proprietes: {} };
    const loin = { code: "w2", geometrie: { type: "LineString" as const, coordinates: [[-7.329, 33.709], [-7.328, 33.709]] }, proprietes: {} };
    expect(objetsDansEmprise([{ objets: [voie, loin] }, { objets: [voie] }], [-7.322, 33.70, -7.31, 33.706]).map((o) => o.code)).toEqual(["w1"]);
  });
  it("désigne les deux couches par leur identifiant de catalogue", () => {
    expect(coucheOsmDeId(COUCHES_OSM_EMPRISE.voirie.id)).toBe("voirie");
    expect(coucheOsmDeId("osm-mar-canaux")).toBeNull();
    expect(COUCHES_OSM_EMPRISE.bati.proprietesExposees).toContain("building");
    expect(COUCHES_OSM_EMPRISE.voirie.proprietesExposees).toContain("highway");
  });
});
