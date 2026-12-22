/**
 * T12-6 · la commande C3 lit un jeu de contexte : lecture des réponses, rôle déclaré ou choisi, motifs, écran (rendu
 * statique) ; la traduction anglaise est vérifiée dans `lib/i18n/planche-jeu-contexte.test.ts`.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { empriseAutour, modeleVide } from "@parcours/sandbox-planche-model";
import { ContexteJeu } from "./planche-c3-jeu";
import { LOCALE } from "../../../lib/i18n";
import * as ops from "./jeu-contexte-planche";
import { ErreurTerrainGeoData } from "./terrain-geodata";

const E = { latitude: 46.52, longitude: 6.63, nord: 0 };
const EMPRISE = empriseAutour(E, 1000)!;
const couche = (id: string, role: unknown, etat: Record<string, unknown> = { etat: "prete", disponibles: 12, retenus: 12, plafond: 500 }, titre: string | null = id) =>
  ({ coucheId: id, versionId: `${id}-v`, titre, role, etat });
const corpsEtat = (couches: unknown[], emprise: unknown = EMPRISE) => ({ id: "j1", revision: 4, emprise, couches, resume: {} });
const etat = ops.lireEtatJeuPlanche(corpsEtat([
  couche("voirie", { declare: "voirie", compatibles: ["voirie"] }),
  couche("canaux", { declare: null, compatibles: ["voirie"] }),
  couche("bati", { declare: "bati", compatibles: ["bati"] }, { etat: "depassement", disponibles: 6200, retenus: 0, plafond: 5000, gestes: [] }),
  couche("secret", null, { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 500, motif: "couche-non-lisible" }, null),
]))!;

describe("T12-6 · réponses relues", () => {
  it("jeux sans couche écartés, état et rôle relus, couche mal formée jamais prête", () => {
    expect(ops.lireJeuxPlanche({ jeux: [{ id: "a", nom: "Îlot", coteM: 1000, revision: 2, couches: 3 }, { id: "b", nom: "Vide", coteM: 500, revision: 1, couches: 0 }, { id: 3 }] }))
      .toEqual([{ id: "a", nom: "Îlot", coteM: 1000, revision: 2 }]);
    expect(etat.emprise).toEqual(EMPRISE);
    expect(etat.couches.map((c) => [c.coucheId, c.etat, c.role?.declare ?? null])).toEqual([["voirie", "prete", "voirie"], ["canaux", "prete", null], ["bati", "depassement", "bati"], ["secret", "non-evaluee", null]]);
    // Un rôle déclaré incompatible avec la géométrie n'est pas repris ; une couche illisible est non évaluée.
    const x = ops.lireEtatJeuPlanche(corpsEtat([couche("p", { declare: "bati", compatibles: ["voirie"] }), { coucheId: "q" }]))!;
    expect(x.couches[0]!.role).toEqual({ declare: null, compatibles: ["voirie"] });
    expect(x.couches[1]).toMatchObject({ etat: "non-evaluee", motif: "etat-illisible" });
    // Corps d'un 409 d'import : pas d'emprise, celle d'avant est gardée.
    expect(ops.lireEtatJeuPlanche({ revision: 4, couches: [] }, EMPRISE)!.emprise).toEqual(EMPRISE);
  });
  it("la géométrie limite, la déclaration décide ; sans choix, la couche n'est pas posée", () => {
    const [voirie, canaux] = etat.couches;
    expect(ops.roleRetenu(voirie!, "bati")).toEqual({ role: "voirie", origine: "declare" });
    expect(ops.roleRetenu(canaux!, undefined)).toBeNull();
    expect(ops.roleRetenu(canaux!, "bati")).toBeNull();
    expect(ops.roleRetenu(canaux!, "voirie")).toEqual({ role: "voirie", origine: "choisi" });
    expect(ops.couchesParRole(etat, {}).voirie.map((c) => c.coucheId)).toEqual(["voirie"]);
    expect(ops.couchesParRole(etat, { canaux: "voirie" }).voirie.map((c) => c.coucheId)).toEqual(["voirie", "canaux"]);
    // Une couche refusée n'est jamais retenue, même déclarée.
    expect(ops.couchesParRole(etat, {}).bati).toEqual([]);
  });
  it("jeu changé depuis la pose : motif, jamais de relecture seule", () => {
    expect(ops.texteJeuChange(3, 3)).toBeNull();
    expect(ops.texteJeuChange(3, 5)).toBe("Jeu modifié dans GeoData depuis la pose (révision 3, maintenant 5)");
    expect(ops.texteJeuChange(3, null)).toBe("Jeu non accessible");
  });
  it("import relu en lectures de couches avec leur provenance, rien à moitié", () => {
    const corps = { jeu: { id: "j1", revision: 4, nom: "Îlot" }, lueLe: "2026-12-22T07:00:00Z", couches: [
      { coucheId: "voirie", versionId: "voirie-v", titre: "Voirie", source: "OSM", libelle: "base", licence: "ODbL", attribution: "© contributeurs OpenStreetMap (ODbL)", plafond: 500,
        objets: [{ code: "w1", nom: null, geometrie: { type: "LineString", coordinates: [[6.63, 46.52], [6.631, 46.52]] }, proprietes: { highway: "residential" } }] }] };
    const r = ops.lireImportPlanche(corps, EMPRISE)!;
    expect(r).toMatchObject({ revision: 4, nom: "Îlot" });
    expect(r.couches[0]).toMatchObject({ coucheId: "voirie", attribution: "© contributeurs OpenStreetMap (ODbL)", emprise: EMPRISE });
    expect(ops.lireImportPlanche({ ...corps, couches: [{ coucheId: "x" }] }, EMPRISE)).toBeNull();
  });
});

describe("T12-6 · lectures : adresses en toutes lettres, 409 lu avec son corps", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("import à la révision vue ; un 409 garde l'état recompté", async () => {
    const appels: [string, RequestInit | undefined][] = [];
    vi.stubGlobal("fetch", vi.fn((u: string, i?: RequestInit) => { appels.push([u, i]); return Promise.resolve(Response.json({ error: "etat-change", revision: 4, couches: [] }, { status: 409 })); }));
    const x = await ops.importerJeuPlanche("j1", 4, [etat.couches[0]!], EMPRISE).catch((e: unknown) => e);
    expect(appels[0]![0]).toBe("/geodata/api/contexte/jeux/j1/import");
    expect(JSON.parse(String(appels[0]![1]!.body))).toEqual({ revisionAttendue: 4, couches: [{ coucheId: "voirie", versionId: "voirie-v" }] });
    expect(x).toBeInstanceOf(ErreurTerrainGeoData);
    expect((x as ErreurTerrainGeoData).code).toBe("conflit");
    expect(ops.lireEtatJeuPlanche((x as ErreurTerrainGeoData).corps, EMPRISE)).toMatchObject({ revision: 4, emprise: EMPRISE });
  });
});

const rendu = (p: Partial<Parameters<typeof ContexteJeu>[0]> = {}) => renderToStaticMarkup(<ContexteJeu e={E} modele={modeleVide()} lecture={false} titre="Contexte"
  appliquer={() => true} depart={{ jeux: [{ id: "j1", nom: "Îlot P.118", coteM: 1000, revision: 4 }], jeuId: "j1", etat }} {...p} />).replace(/&#x27;/g, "'");

describe("T12-6 · écran (rendu statique)", () => {
  it("jeu, état recompté, écart, rôle déclaré, rôle non déclaré sans présélection", () => {
    const html = rendu();
    expect(html).toContain("Carré de 1");
    expect(html).toContain("2 couches prêtes · 1 refusée · 1 non évaluée");
    expect(html).toContain("Centre du jeu à 0 m de l’emplacement");
    expect(html).toContain('data-c3-role="voirie"');
    expect(html).toMatch(/data-c3-role-choix[^]*<option value="" selected="">Choisir un rôle<\/option>/);
    expect(html).toContain("Sans rôle choisi, la couche n’est pas posée.");
    expect(html).toContain("Couche non lisible · Non évalué : couche non lisible avec vos droits.");
    expect(html).not.toContain("data-c3-hors-bornage");
    expect(html).toMatch(/<button[^>]+data-c3-lire-jeu(?![^>]*disabled)/);
    // Rien de lu : la pose reste fermée.
    expect(html).toMatch(/<button[^>]+disabled=""[^>]*>Poser dans la Planche/);
  });
  it("emplacement hors du bornage : motif, lecture fermée", () => {
    const loin = { ...E, latitude: E.latitude + 0.01 };
    const html = rendu({ e: loin });
    expect(html).toContain("L’emplacement de la Planche est hors du bornage de ce jeu.");
    expect(html).toMatch(/<button[^>]+data-c3-lire-jeu[^>]+disabled/);
  });
  it("aucune voirie prête : rien n'est posé ; aucun jeu : renvoi vers GeoData", () => {
    const sans = ops.lireEtatJeuPlanche(corpsEtat([couche("canaux", { declare: null, compatibles: ["voirie"] })]))!;
    expect(rendu({ depart: { jeux: [{ id: "j1", nom: "x", coteM: 500, revision: 1 }], jeuId: "j1", etat: sans } })).toContain("Aucune couche de voirie prête dans ce jeu : rien n’est posé.");
    expect(rendu({ depart: { jeux: [] } })).toContain("Aucun jeu de contexte : préparez-en un dans GeoData.");
  });
});

describe("T12-6 · attribution OSM de la fiche, dans l'état et après un refus 409 (revue E-27 T12-5, P2)", () => {
  const fiche = { attribution: "Attribution lue dans la fiche de test", liens: { copyright: "https://exemple.test/c", correction: "https://exemple.test/r" } };
  const osm = (extra: Record<string, unknown>) => ops.lireEtatJeuPlanche({ ...corpsEtat([couche("osm-emprise-voirie", { declare: "voirie", compatibles: ["voirie"] })]), ...extra })!;
  it("relue de l'état et du corps d'un refus, jamais inventée", () => {
    expect(osm({ attributionOsm: fiche }).attributionOsm).toBe(fiche.attribution);
    expect(ops.lireEtatJeuPlanche({ error: "etat-change", revision: 4, couches: [], attributionOsm: fiche }, EMPRISE)!.attributionOsm).toBe(fiche.attribution);
    expect(osm({ attributionOsm: null }).attributionOsm).toBeNull();
    expect(osm({ attributionOsm: { attribution: "  " } }).attributionOsm).toBeNull();
  });
  it("montrée sous les couches dès qu'elle est rendue, absente sinon", () => {
    expect(rendu({ depart: { jeux: [{ id: "j1", nom: "Îlot", coteM: 1000, revision: 4 }], jeuId: "j1", etat: osm({ attributionOsm: fiche }) } }))
      .toContain(`<p data-c3-jeu-attribution-osm="true" translate="no">${fiche.attribution}</p>`);
    expect(rendu()).not.toContain("data-c3-jeu-attribution-osm");
  });
});

describe("T12-6 · un jeu au côté non entier reste listé, côté exact (revue E-27, P2 #884 7940530334)", () => {
  it("750,5 m : relu, listé et affiché tel quel ; seuls un côté nul, négatif ou non fini sont écartés", () => {
    const jeux = ops.lireJeuxPlanche({ jeux: [{ id: "a", nom: "Îlot", coteM: 750.5, revision: 2, couches: 1 },
      { id: "z", nom: "Nul", coteM: 0, revision: 1, couches: 1 }, { id: "n", nom: "Négatif", coteM: -5, revision: 1, couches: 1 }, { id: "i", nom: "Infini", coteM: "750", revision: 1, couches: 1 }] })!;
    expect(jeux).toEqual([{ id: "a", nom: "Îlot", coteM: 750.5, revision: 2 }]);
    const html = rendu({ depart: { jeux, jeuId: "a", etat } });
    expect(html).not.toContain("data-c3-sans-jeu");
    expect(html).toContain(`Carré de ${(750.5).toLocaleString(LOCALE)} m`);
  });
});
