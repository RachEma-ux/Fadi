import { describe, expect, it } from "vitest";
import { contexte, modeleVide } from "./geometrie-libre.js";
import { COTE_MAX_CONTEXTE_SITE, ETENDUE_MAX_DEGRES_CONTEXTE_SITE, type ContexteLu, axesDuContexte, contexteSiteDe, empriseAutour, poserContexteSite } from "./contexte-site.js";
import { depuisDessin, versDessin } from "./terrain-site.js";

const E = { latitude: 46.52, longitude: 6.63, nord: 0 };

/** Lecture synthétique : coordonnées obtenues depuis le dessin par la conversion explicite. */
function lu(objets: ContexteLu["objets"]): ContexteLu {
  return { coucheId: "c1", versionId: "v1", titre: "Voirie témoin", source: "Témoin", libelle: "base témoin", licence: "ODbL 1.0", attribution: "© témoin", emprise: [6.62, 46.51, 6.64, 46.53], objets };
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
    const r = axesDuContexte(E, [{ code: "way/1", nom: "Rue", geometrie: ligne([-100, 0], [0, 10], [100, 0]) }]);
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
    const r = axesDuContexte(E, [
      { code: "a", nom: null, geometrie: multi },
      { code: "b", nom: null, geometrie: { type: "Point", coordinates: [6.63, 46.52] } },
      { code: "c", nom: null, geometrie: { type: "Polygon", coordinates: [] } },
      { code: "d", nom: null, geometrie: { type: "LineString", coordinates: [[6.63, 46.52]] } },
      { code: "e", nom: null, geometrie: { type: "LineString", coordinates: [[6.63, 46.52], ["x", 1]] } },
      { code: "f", nom: null, geometrie: null },
    ]);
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
