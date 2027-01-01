import { choixDeVariante, definitionDeCritere, SOMMETS_APERCU_MAX, type IntentionComparaison } from "@parcours/domain-model";
import { beforeEach, expect, it, vi } from "vitest";
import type { Executeur } from "./geodata/acces.js";

// Pilote SQL simulé : la géométrie est jouée sur PostGIS dans geodata.test.ts (Comparer, aperçu).
const catalogue = vi.hoisted(() => ({ coucheConsultable: vi.fn() }));
vi.mock("../db/client.js", () => ({ pool: {} }));
vi.mock("../routes/geodata/consultation.js", () => catalogue);
import { lireApercuVariantes, sqlApercuCouche, sqlApercuZones } from "./studio05-apercu-variantes.js";

const empreinte = "e".repeat(64);
const droits = { consultation: "autorise", calcul: "autorise" };
const couche = (id: string) => ({ couche_titre: `Couche ${id}`, libelle: "v1", empreinte, droits });
const carre = [[[[0, 0], [10, 0], [10, 10], [0, 0]]]];
const zones = { etude_lue: true, trop_etendue: false, largeur: 400, resserre: false, etude: [[[-90, 0], [90, 0]]], variantes: { 1: carre } };
const etude = { id: "etude", revision: 2 };
const intention = (...ids: string[]): IntentionComparaison => ({
  format: "studio.comparison-intent/2", variantes: [choixDeVariante({ id: "va", revision: 1 })], profils: [],
  criteres: ids.map((id, i) => ({ id: `c${i}`, intitule: "Critère", definition: definitionDeCritere({ id, empreinte }) })),
  contraintes: ids.slice(0, 1).map(id => ({
    id: "k", definition: definitionDeCritere({ id, empreinte }), controle: { type: "seuil", comparateur: "<=", seuil: 30, unite: "%" },
  })),
});

const query = vi.fn();
const ex = { query } as unknown as Executeur;
function base({ actives = [{ id: "etude", revision: 2 }, { id: "va", revision: 1 }] as { id: string; revision: number; revision_geometrie?: number }[], lue = zones as object, dessin = {}, publiees = [] as string[] } = {}) {
  query.mockImplementation(async (sql: string, valeurs: unknown[] = []) => ({
    rows: sql.includes("FROM geodata_espaces") ? [{ id: "espace" }]
      : sql === sqlApercuZones ? [lue]
      : sql === sqlApercuCouche ? [{ trop: false, refuses: false, traces: carre, entiere: true, ...dessin }]
      : sql.startsWith("SELECT id, revision, revision_geometrie FROM geodata_zones") ? actives
      : sql.startsWith("SELECT 1 FROM geodata_couches") && publiees.includes(String(valeurs[0])) ? [{}] : [],
  }));
}
const lire = (voulue = intention("a")) => lireApercuVariantes(ex, "moi", "7", etude, voulue);
const lectures = () => query.mock.calls.filter(([sql]) => sql === sqlApercuCouche);

beforeEach(() => {
  vi.resetAllMocks();
  catalogue.coucheConsultable.mockImplementation(async (_espace: string, id: string) => couche(id));
  base();
});

it("lit une seule fois la couche d'un critère et d'une contrainte", async () => {
  expect(await lire()).toEqual({
    etat: "dessine", largeurM: 400, resserre: false, etude: [[[-90, 0], [90, 0]]], couchesDisparues: 0, couchesIllisibles: 0,
    variantes: [{ scenario: { id: "va", revision: "1" }, etat: "dessinee", traces: carre[0] }],
    couches: [{ etat: "dessinee", titre: "Couche a", libelle: "v1", emprise: "entiere", traces: carre[0] }],
  });
  expect(lectures()).toHaveLength(1);
});

it("ne dessine rien au-delà du plafond de sommets, et le dit", async () => {
  const cercle = Array.from({ length: SOMMETS_APERCU_MAX + 1 }, (_, i) => [i / 100, 0]);
  for (const dessin of [{ trop: true, refuses: null, entiere: null, traces: null }, { traces: [[cercle]] }]) {
    base({ dessin });
    expect(await lire()).toMatchObject({ couches: [{ etat: "trop_detaillee", titre: "Couche a", libelle: "v1" }] });
  }
  base({ dessin: { traces: [[cercle.slice(1)]] } });
  expect(await lire()).toMatchObject({ couches: [{ etat: "dessinee" }] });
  // Le plafond porte sur la somme des contours, pas sur chacun.
  base({ dessin: { traces: [[cercle.slice(0, 3000)], [cercle.slice(0, 3000)]] } });
  expect(await lire()).toMatchObject({ couches: [{ etat: "trop_detaillee" }] });
  base({ dessin: { refuses: true, traces: null } });
  expect(await lire()).toMatchObject({ couches: [{ etat: "non_mesurable" }] });
});

it("juge le plafond avant tout calcul géométrique, et rend la largeur au millimètre", async () => {
  const [, compte = ""] = /compte AS MATERIALIZED \(([\s\S]*?)\), volume AS/.exec(sqlApercuCouche) ?? [];
  expect(compte.match(/ST_\w+/g)).toEqual(["ST_NPoints", "ST_NPoints"]);
  base({ lue: { ...zones, largeur: 400.123456789 } });
  expect(await lire()).toMatchObject({ largeurM: 400.123 });
});

it("dessine trois couches au plus et nomme les autres, sauf celles que le lecteur ne peut pas lire", async () => {
  const refusees: Record<string, object | null> = {
    // b : retirée ; h : refusée par sa source, mais toujours publiée ; c : droit refusé ; d : contenu remplacé.
    b: null, h: null, c: { ...couche("c"), droits: { ...droits, consultation: "refuse" } }, d: { ...couche("d"), empreinte: "autre" },
  };
  catalogue.coucheConsultable.mockImplementation(async (_e: string, id: string) => id in refusees ? refusees[id] : couche(id));
  base({ publiees: ["h"] });
  const lu = await lire(intention("a", "b", "c", "d", "e", "f", "g", "h"));
  expect(lu).toMatchObject({ couchesDisparues: 2, couchesIllisibles: 2, couches: [{}, {}, {}, { etat: "au_dela", titre: "Couche g" }] });
  expect(lectures().map(([, valeurs]) => valeurs.at(-1))).toEqual(["a", "e", "f"]);
  expect(JSON.stringify(lu)).not.toMatch(/Couche [bcdh]/);
});

it("distingue une zone révisée d'une zone retirée, et n'ouvre rien sans zone d'étude", async () => {
  base({ actives: [{ id: "etude", revision: 3 }] });
  expect(await lire()).toEqual({ etat: "indisponible", motif: "zone_etude_non_conservee" });
  // Renommée : même contour, dessinée à sa révision courante.
  base({ actives: [{ id: "etude", revision: 3, revision_geometrie: 2 }, { id: "va", revision: 1 }] });
  expect(await lire()).toMatchObject({ etat: "dessine" });
  expect(query.mock.calls.filter(([sql]) => sql === sqlApercuZones).at(-1)?.[1]).toEqual(["espace", "etude", 3, ["va"], [1], "7"]);
  const sansVariante = { ...zones, variantes: null };
  base({ actives: [{ id: "etude", revision: 2 }, { id: "va", revision: 2 }], lue: sansVariante });
  expect(await lire()).toMatchObject({ variantes: [{ etat: "non_conservee" }] });
  base({ actives: [{ id: "etude", revision: 2 }], lue: sansVariante });
  expect(await lire()).toMatchObject({ variantes: [{ etat: "indisponible" }] });
  base({ lue: { ...zones, trop_etendue: true } });
  expect(await lire()).toEqual({ etat: "indisponible", motif: "trop_etendue" });
  expect(await lireApercuVariantes(ex, "moi", "7", null, intention("a"))).toEqual({ etat: "indisponible" });
});

it("remplace une erreur PostGIS, qui peut citer un point, par un message neutre", async () => {
  query.mockImplementation(async (sql: string) => {
    if (sql === sqlApercuZones) throw new Error("lwgeom_intersection: TopologyException at 6.6312 46.5197");
    return { rows: sql.includes("FROM geodata_espaces") ? [{ id: "espace" }] : [] };
  });
  const erreur = await lire().catch((e: Error) => e) as Error;
  expect([erreur.message, erreur.cause, /\d\.\d{3}/.test(String(erreur.stack))])
    .toEqual(["Aperçu des variantes : lecture géométrique impossible.", undefined, false]);
});
