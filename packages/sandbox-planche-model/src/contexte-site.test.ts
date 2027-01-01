import { describe, expect, it } from "vitest";
import { contexte, modeleVide } from "./geometrie-libre.js";
import { COTE_MAX_CONTEXTE_SITE, ETENDUE_MAX_DEGRES_CONTEXTE_SITE, type ContexteLu, axesDuContexte, batiDuContexte, contexteSiteDe, estBatiment, estVoie, hauteurBati, niveauxBati, empriseAutour, poserContexteSite, cadreDansDessin, ecartAuCentre, emplacementDansEmprise } from "./contexte-site.js";
import { depuisDessin, versDessin } from "./terrain-site.js";

const E = { latitude: 46.52, longitude: 6.63, nord: 0 };

/** Objets de voirie : balise `highway` posée sauf si l'objet porte déjà ses propriétés. */
const voies = (objets: ContexteLu["objets"]): ContexteLu["objets"] => objets.map((o) => ({ proprietes: { highway: "residential" }, ...o }));
/** Lecture synthétique : coordonnées obtenues depuis le dessin par la conversion explicite. */
function lu(objets: ContexteLu["objets"]): ContexteLu {
  return { coucheId: "c1", versionId: "v1", titre: "Voirie témoin", source: "Témoin", libelle: "base témoin", licence: "ODbL 1.0", attribution: "© témoin", emprise: [6.62, 46.51, 6.64, 46.53], objets: voies(objets) };
}
const ligne = (...pts: [number, number][]) => ({ type: "LineString", coordinates: pts.map(([x, y]) => depuisDessin(E, x, y)) });

describe("F09.9 · emprise autour de l'Emplacement", () => {
  it("contient les quatre coins du carré, nord quelconque", () => {
    for (const nord of [0, 30, 90]) {
      const e = { ...E, nord };
      const b = empriseAutour(e, 300)!;
      for (const [x, y] of [[-150, -150], [150, -150], [150, 150], [-150, 150]] as const) {
        const [lon, lat] = depuisDessin(e, x, y);
        expect(lon).toBeGreaterThanOrEqual(b[0] - 1e-12);
        expect(lat).toBeGreaterThanOrEqual(b[1] - 1e-12);
        expect(lon).toBeLessThanOrEqual(b[2] + 1e-12);
        expect(lat).toBeLessThanOrEqual(b[3] + 1e-12);
      }
    }
  });
  it("refuse un côté admis dont l'emprise dépasse l'étendue en degrés (latitude haute, dessin tourné)", () => {
    // À 46,5° de latitude, 1 000 m tourné de 45° : environ 0,018° en longitude, admis ; à 65°, plus de 0,02°.
    const b = empriseAutour({ ...E, nord: 45 }, COTE_MAX_CONTEXTE_SITE)!;
    expect(b[2] - b[0]).toBeLessThanOrEqual(ETENDUE_MAX_DEGRES_CONTEXTE_SITE);
    expect(empriseAutour({ latitude: 65, longitude: 25, nord: 45 }, COTE_MAX_CONTEXTE_SITE)).toBeNull();
    expect(empriseAutour({ latitude: 65, longitude: 25, nord: 45 }, 300)).not.toBeNull();
  });
  it("refuse un côté nul, négatif, non fini ou au-delà de la borne", () => {
    for (const c of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, COTE_MAX_CONTEXTE_SITE + 1]) expect(empriseAutour(E, c)).toBeNull();
  });
});

describe("F09.9 · axes de voirie", () => {
  it("convertit chaque sommet par versDessin, au sol, sans largeur", () => {
    const r = axesDuContexte(E, voies([{ code: "way/1", nom: "Rue", geometrie: ligne([-100, 0], [0, 10], [100, 0]) }]));
    expect(r.axes).toBe(1);
    expect(r.ignores).toBe(0);
    expect(r.segments).toHaveLength(2);
    const [a, b] = r.segments[0]!;
    expect(a.x).toBeCloseTo(-100, 6);
    expect(a.y).toBeCloseTo(0, 6);
    expect(b.x).toBeCloseTo(0, 6);
    expect(b.y).toBeCloseTo(10, 6);
    expect(r.segments.every(([p, q]) => p.z === 0 && q.z === 0)).toBe(true);
  });
  it("lit les MultiLineString et ignore (sans deviner) le reste", () => {
    const multi = { type: "MultiLineString", coordinates: [ligne([0, 0], [10, 0]).coordinates, ligne([0, 5], [0, 15], [5, 20]).coordinates] };
    const r = axesDuContexte(E, voies([
      { code: "a", nom: null, geometrie: multi },
      { code: "b", nom: null, geometrie: { type: "Point", coordinates: [6.63, 46.52] } },
      { code: "c", nom: null, geometrie: { type: "Polygon", coordinates: [] } },
      { code: "d", nom: null, geometrie: { type: "LineString", coordinates: [[6.63, 46.52]] } },
      { code: "e", nom: null, geometrie: { type: "LineString", coordinates: [[6.63, 46.52], ["x", 1]] } },
      { code: "f", nom: null, geometrie: null },
    ]));
    expect(r).toMatchObject({ axes: 1, ignores: 5 });
    expect(r.segments).toHaveLength(3);
  });
  it("aller-retour exact WGS 84 ↔ dessin", () => {
    const [lon, lat] = depuisDessin({ ...E, nord: 25 }, 123.4, -56.7);
    const p = versDessin({ ...E, nord: 25 }, lon, lat);
    expect(p.x).toBeCloseTo(123.4, 6);
    expect(p.y).toBeCloseTo(-56.7, 6);
  });
});

describe("F09.9 · pose dans la Planche", () => {
  it("pose un groupe verrouillé d'arêtes sans face, avec provenance et bâti non évalué", () => {
    // Boucle fermée : quatre axes qui entourent un îlot. Aucune face ne doit naître.
    const objets = [ligne([0, 0], [50, 0]), ligne([50, 0], [50, 50]), ligne([50, 50], [0, 50]), ligne([0, 50], [0, 0])].map((g, i) => ({ code: `w${i}`, nom: null, geometrie: g }));
    const r = poserContexteSite(modeleVide(), E, lu(objets), 300, "Voirie · GeoData");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = contexte(r.modele, r.occurrence);
    expect(Object.keys(c.faces)).toHaveLength(0);
    expect(Object.keys(c.aretes)).toHaveLength(4);
    const o = r.modele.racine.occurrences[r.occurrence]!;
    expect(o.verrouille).toBe(true);
    expect(r.modele.definitions[o.definition]!.nom).toBe("Voirie · GeoData");
    expect(r.info).toMatchObject({ coucheId: "c1", versionId: "v1", licence: "ODbL 1.0", attribution: "© témoin", cote: 300, axes: 4, ignores: 0,
      largeur: "non-evaluee", bati: { etat: "non-evalue", motif: "non-lu" } });
    expect(contexteSiteDe(r.modele)?.occurrence).toBe(r.occurrence);
    expect(r.remplace).toBe(false);
  });
  it("remplace le contexte précédent et ne touche rien d'autre", () => {
    const un = poserContexteSite(modeleVide(), E, lu([{ code: "a", nom: null, geometrie: ligne([0, 0], [10, 0]) }]), 300, "Voirie");
    if (!un.ok) throw new Error("pose");
    const deux = poserContexteSite(un.modele, E, lu([{ code: "b", nom: null, geometrie: ligne([0, 0], [0, 10]) }, { code: "c", nom: null, geometrie: ligne([5, 5], [6, 6]) }]), 200, "Voirie");
    if (!deux.ok) throw new Error("pose");
    expect(deux.remplace).toBe(true);
    expect(Object.keys(deux.modele.racine.occurrences)).toEqual([deux.occurrence]);
    expect(deux.info).toMatchObject({ axes: 2, cote: 200 });
  });
  it("refuse une lecture sans axe, modèle inchangé", () => {
    const m = modeleVide();
    expect(poserContexteSite(m, E, lu([{ code: "p", nom: null, geometrie: { type: "Point", coordinates: [6.63, 46.52] } }]), 300, "Voirie")).toEqual({ ok: false, erreur: "vide" });
    expect(poserContexteSite(m, E, lu([]), 300, "Voirie")).toEqual({ ok: false, erreur: "vide" });
  });
});

/** Polygone fermé depuis le dessin (premier sommet répété). */
const polygone = (...pts: [number, number][]) => ({ type: "Polygon", coordinates: [[...pts, pts[0]!].map(([x, y]) => depuisDessin(E, x, y))] });
const batiLu = (objets: ContexteLu["objets"]): ContexteLu => ({ ...lu(objets), coucheId: "b1", versionId: "vb1", titre: "Bâti témoin", licence: "ODbL 1.0", attribution: "© bâti" });

describe("F09.9 · bâti : hauteur et niveaux lus, jamais supposés", () => {
  it("hauteur depuis height en mètres seulement", () => {
    expect(hauteurBati({ height: "12" })).toEqual({ etat: "evaluee", metres: 12, propriete: "height", ecrit: "12" });
    expect(hauteurBati({ height: "12.5 m" })).toMatchObject({ etat: "evaluee", metres: 12.5 });
    expect(hauteurBati({ height: "7m" })).toMatchObject({ etat: "evaluee", metres: 7 });
    expect(hauteurBati({ height: 9 })).toMatchObject({ etat: "evaluee", metres: 9, ecrit: "9" });
    for (const ecrit of ["40'", "12 ft", "12,5", "10-12", "12;15", "0", "", "haut"]) {
      expect(hauteurBati({ height: ecrit }), ecrit).toEqual({ etat: "non-evaluee", motif: "illisible", ecrit });
    }
    expect(hauteurBati({})).toEqual({ etat: "non-evaluee", motif: "absente", ecrit: null });
    expect(hauteurBati(undefined)).toEqual({ etat: "non-evaluee", motif: "absente", ecrit: null });
  });
  it("niveaux relus sans conversion en hauteur", () => {
    expect(hauteurBati({ "building:levels": "4" })).toEqual({ etat: "non-evaluee", motif: "absente", ecrit: null });
    expect(niveauxBati({ "building:levels": "4" })).toEqual({ etat: "lus", nombre: 4, ecrit: "4" });
    expect(niveauxBati({ "building:levels": "2.5" })).toEqual({ etat: "non-evalues", motif: "illisibles", ecrit: "2.5" });
    expect(niveauxBati({})).toEqual({ etat: "non-evalues", motif: "absents", ecrit: null });
  });
  it("emprise au sol en arêtes ; hauteur évaluée : contour haut et arêtes verticales", () => {
    const r = batiDuContexte(E, [
      { code: "way/1", nom: null, geometrie: polygone([0, 0], [10, 0], [10, 8], [0, 8]), proprietes: { building: "yes", height: "12" } },
      { code: "way/2", nom: null, geometrie: polygone([20, 0], [30, 0], [30, 5]), proprietes: { building: "house", "building:levels": "3" } },
      { code: "node/3", nom: null, geometrie: { type: "Point", coordinates: [6.63, 46.52] }, proprietes: { building: "yes" } },
      { code: "way/4", nom: null, geometrie: { type: "Polygon", coordinates: [[[6.63, 46.52], [6.631, 46.52], [6.631, 46.521]]] }, proprietes: { building: "yes" } },
    ]);
    expect(r.ignores).toBe(2);
    expect(r.batiments.map((b) => [b.code, b.hauteur.etat, b.niveaux.etat])).toEqual([["way/1", "evaluee", "non-evalues"], ["way/2", "non-evaluee", "lus"]]);
    // 4 arêtes au sol + 4 en haut + 4 verticales pour way/1 ; 3 au sol pour way/2 (aucune hauteur supposée depuis ses niveaux).
    expect(r.segments).toHaveLength(15);
    expect(Math.max(...r.segments.flatMap(([a, b]) => [a.z, b.z]))).toBe(12);
    const sol = r.segments.filter(([a, b]) => a.z === 0 && b.z === 0);
    expect(sol).toHaveLength(7);
    expect(sol[0]![0].x).toBeCloseTo(0, 6);
    expect(sol[0]![1].x).toBeCloseTo(10, 6);
  });
  it("lit les anneaux intérieurs et les MultiPolygon", () => {
    const ext = polygone([0, 0], [20, 0], [20, 20], [0, 20]).coordinates[0]!;
    const cour = polygone([5, 5], [15, 5], [15, 15], [5, 15]).coordinates[0]!;
    const r = batiDuContexte(E, [{ code: "rel/1", nom: null, geometrie: { type: "MultiPolygon", coordinates: [[ext, cour], [polygone([30, 0], [40, 0], [40, 10]).coordinates[0]!]] }, proprietes: { building: "yes" } }]);
    expect(r.batiments).toHaveLength(1);
    expect(r.segments).toHaveLength(11);
  });
});

describe("F09.9 · pose du bâti avec la voirie", () => {
  it("pose voirie et bâti dans le même groupe, provenance du bâti gardée", () => {
    const r = poserContexteSite(modeleVide(), E, lu([{ code: "w", nom: null, geometrie: ligne([-50, -20], [50, -20]) }]), 300, "Contexte",
      batiLu([{ code: "way/1", nom: null, geometrie: polygone([0, 0], [10, 0], [10, 8], [0, 8]), proprietes: { building: "yes", height: "6.5", "building:levels": "2" } },
        { code: "way/2", nom: null, geometrie: polygone([20, 0], [30, 0], [30, 5]), proprietes: { building: "yes" } }]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = contexte(r.modele, r.occurrence);
    expect(Object.keys(c.faces)).toHaveLength(0);
    expect(Object.keys(c.aretes)).toHaveLength(1 + 12 + 3);
    expect(r.info.bati).toMatchObject({ etat: "evalue", coucheId: "b1", versionId: "vb1", licence: "ODbL 1.0", attribution: "© bâti", emprises: 2, ignores: 0, hauteursEvaluees: 1 });
    if (r.info.bati.etat !== "evalue") return;
    // X-360 : l'emprise au sol est gardée dans le dessin (anneaux), pour le volume des voisins de la présentation.
    expect(r.info.bati.batiments[0]).toEqual({ code: "way/1", hauteur: { etat: "evaluee", metres: 6.5, propriete: "height", ecrit: "6.5" }, niveaux: { etat: "lus", nombre: 2, ecrit: "2" }, anneaux: [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }]] });
    expect(r.info.bati.batiments[1]!.hauteur).toEqual({ etat: "non-evaluee", motif: "absente", ecrit: null });
    expect(contexteSiteDe(r.modele)?.info.bati.etat).toBe("evalue");
  });
  it("pose le bâti seul quand l'emprise n'a aucun axe ; refuse si ni axe ni emprise", () => {
    const seul = poserContexteSite(modeleVide(), E, lu([]), 300, "Contexte", batiLu([{ code: "way/1", nom: null, geometrie: polygone([0, 0], [10, 0], [10, 8]), proprietes: { building: "yes" } }]));
    expect(seul.ok && seul.info.axes === 0 && seul.info.bati.etat === "evalue").toBe(true);
    const m = modeleVide();
    expect(poserContexteSite(m, E, lu([]), 300, "Contexte", batiLu([{ code: "p", nom: null, geometrie: { type: "Point", coordinates: [6.63, 46.52] } }]))).toEqual({ ok: false, erreur: "vide" });
  });
});

describe("F09.9 · revue E-27 : formes dégénérées et objets non bâtis", () => {
  it("une ligne aux sommets confondus n'est pas un axe : écartée, aucun segment nul", () => {
    const r = axesDuContexte(E, voies([
      { code: "nul", nom: null, geometrie: ligne([5, 5], [5, 5]) },
      { code: "doublons", nom: null, geometrie: ligne([0, 0], [0, 0], [10, 0], [10, 0]) },
    ]));
    expect([r.axes, r.ignores, r.segments.length]).toEqual([1, 1, 1]);
  });
  it("une lecture dont le seul axe est dégénéré est refusée, le contexte en place n'est pas remplacé", () => {
    const un = poserContexteSite(modeleVide(), E, lu([{ code: "a", nom: null, geometrie: ligne([0, 0], [10, 0]) }]), 300, "Voirie");
    if (!un.ok) throw new Error("pose");
    expect(poserContexteSite(un.modele, E, lu([{ code: "nul", nom: null, geometrie: ligne([5, 5], [5, 5]) }]), 300, "Voirie")).toEqual({ ok: false, erreur: "vide" });
  });
  it("un anneau dégénéré (sommets confondus, aire nulle) écarte l'emprise", () => {
    const b = { building: "yes" };
    const r = batiDuContexte(E, [
      { code: "plat", nom: null, geometrie: polygone([0, 0], [10, 0], [20, 0]), proprietes: b },
      { code: "point", nom: null, geometrie: polygone([3, 3], [3, 3], [3, 3]), proprietes: b },
      { code: "doublons", nom: null, geometrie: polygone([0, 0], [0, 0], [10, 0], [10, 8], [10, 8]), proprietes: b },
    ]);
    expect([r.batiments.map((x) => x.code), r.ignores, r.segments.length]).toEqual([["doublons"], 2, 3]);
    expect(poserContexteSite(modeleVide(), E, lu([]), 300, "Contexte", batiLu([{ code: "plat", nom: null, geometrie: polygone([0, 0], [10, 0], [20, 0]), proprietes: b }])))
      .toEqual({ ok: false, erreur: "vide" });
  });
  it("un polygone sans balise building (commune, parcelle) n'est jamais un bâtiment", () => {
    expect(estBatiment({ building: "yes" })).toBe(true);
    expect(estBatiment({ building: "house" })).toBe(true);
    for (const p of [undefined, {}, { building: "no" }, { building: "" }, { building: false }, { building: true }, { nom: "Commune" }]) expect(estBatiment(p), JSON.stringify(p)).toBe(false);
    const commune = { code: "MA-001", nom: "Commune témoin", geometrie: polygone([-400, -400], [400, -400], [400, 400], [-400, 400]), proprietes: { population: 12000 } };
    const r = batiDuContexte(E, [commune]);
    expect([r.batiments.length, r.ignores, r.segments.length]).toEqual([0, 1, 0]);
  });
});

describe("F09.9 · voirie attestée (avis E-27 Claude, « Canaux d'eau »)", () => {
  it("une ligne sans balise highway (canal, cours d'eau, ligne électrique) n'est jamais une voie", () => {
    expect(estVoie({ highway: "residential" })).toBe(true);
    for (const p of [undefined, {}, { highway: "" }, { waterway: "canal" }, { power: "line" }, { highway: true as unknown as string }]) expect(estVoie(p), JSON.stringify(p)).toBe(false);
    const canal = { code: "way/77", nom: "Canal témoin", geometrie: ligne([-100, 0], [100, 0]), proprietes: { waterway: "canal" } };
    expect(axesDuContexte(E, [canal])).toMatchObject({ axes: 0, ignores: 1, segments: [] });
    expect(poserContexteSite(modeleVide(), E, { ...lu([]), objets: [canal] }, 300, "Voirie")).toEqual({ ok: false, erreur: "vide" });
  });
  it("building : texte seul (le booléen n'est pas une balise OSM)", () => {
    expect(estBatiment({ building: "roof" })).toBe(true);
    expect(estBatiment({ building: true })).toBe(false);
  });
});

describe("T12-6 · jeu de contexte : bornage, rôle choisi, information posée", () => {
  const nu = (objets: ContexteLu["objets"]): ContexteLu => ({ ...lu([]), objets });
  it("Emplacement dans ou hors du bornage, écart au centre en mètres", () => {
    const b = empriseAutour(E, 400)!;
    expect(emplacementDansEmprise(E, b)).toBe(true);
    expect(ecartAuCentre(E, b)).toBeLessThan(1e-6);
    const decale = empriseAutour({ ...E, latitude: E.latitude + 100 / 111_195 }, 400)!;
    expect(emplacementDansEmprise(E, decale)).toBe(true);
    expect(ecartAuCentre(E, decale)).toBeCloseTo(100, 0);
    expect(emplacementDansEmprise(E, empriseAutour({ ...E, latitude: E.latitude + 300 / 111_195 }, 400)!)).toBe(false);
  });
  it("le cadre du bornage passe dans le repère du dessin, tourné avec le nord", () => {
    const b = empriseAutour(E, 400)!;
    const droit = cadreDansDessin(E, b);
    expect(droit[0]!.x).toBeCloseTo(-200, 0);
    expect(droit[2]!.y).toBeCloseTo(200, 0);
    const tourne = cadreDansDessin({ ...E, nord: 30 }, b);
    expect(Math.abs(tourne[0]!.x + 200)).toBeGreaterThan(10);
  });
  it("sans balise, une couche au rôle choisi est posée selon sa géométrie ; déclarée, la balise reste exigée", () => {
    const objets = [{ code: "x", nom: null, geometrie: ligne([0, 0], [20, 0]), proprietes: { waterway: "canal" } }];
    expect(axesDuContexte(E, objets).axes).toBe(0);
    expect(axesDuContexte(E, objets, "choisi").axes).toBe(1);
    const p = [{ code: "p", nom: null, geometrie: polygone([0, 0], [10, 0], [10, 10]), proprietes: { niveaux: 3 } }];
    expect(batiDuContexte(E, p).batiments).toHaveLength(0);
    const b = batiDuContexte(E, p, "choisi");
    expect(b.batiments).toHaveLength(1);
    expect(b.batiments[0]!.hauteur.etat).toBe("non-evaluee");
  });
  it("garde le jeu et sa révision ; sans jeu, l'information posée n'a pas de champ origine", () => {
    const objets = [{ code: "w", nom: null, geometrie: ligne([0, 0], [20, 0]), proprietes: { kind: "x" } }];
    const origine = { type: "jeu", jeuId: "j1", revision: 3, nom: "Îlot", roles: { voirie: "choisi", bati: null } } as const;
    const r = poserContexteSite(modeleVide(), E, nu(objets), 1000, "Contexte GeoData", null, origine);
    expect(r.ok && r.info.origine).toEqual(origine);
    const libre = poserContexteSite(modeleVide(), E, lu([{ code: "a", nom: null, geometrie: ligne([0, 0], [10, 0]) }]), 300, "Voirie");
    expect(libre.ok && "origine" in libre.info).toBe(false);
  });
});
