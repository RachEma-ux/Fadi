import { describe, expect, it } from "vitest";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite, type VersionLue } from "@parcours/geodata-model";
import { resoudreContoursK1 } from "./contours-k1.js";
import type { Executeur } from "./services.js";

/** G21-b : contours d'une couche du contexte K1, relus avec leurs six usages, à l'emprise du site, sans réparation. */
const maintenant = new Date("2026-11-27T10:00:00Z");
const origine = { lon: 0, lat: 33 };
const droitsTous = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise",
  commercial: "inconnu", partage: "autorise", telechargement: "autorise", export: "autorise" } as const;
const version: VersionLue = {
  id: "parcelles", empreinte: "c".repeat(64), libelle: "Essai", periode: null, publieeLe: null,
  licence: "Licence d'essai", attribution: "Producteur d'essai", urlSource: null, precision: null, privee: false,
  source: { id: "s", titre: "Parcelles d'essai", producteur: "Essai", couverture: "" }, droits: droitsTous,
};
const lecture = assemblerLectureSite({
  entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: origine, rayonM: 100 },
  maintenant, unites: null, fiche: null, prix: null, terrain: null,
  services: { ok: true, valeur: [{ coucheId: "c", accessible: true, titre: "Essai", nombre: 0, plusProche: null, version }] },
});
const e = constituerEnveloppeSite(constituerReferenceSite(lecture, [], maintenant));
if (!e.ok) throw new Error(e.erreur);
const site = e.enveloppe;
const document = { site, nord: 0, zero: null, terrain: null };
const carre = (x0: number, y0: number, c: number) => [[x0, y0], [x0 + c, y0], [x0 + c, y0 + c], [x0, y0 + c], [x0, y0]];
const objets = [
  { g: JSON.stringify({ type: "Polygon", coordinates: [carre(0, 33, 0.0005), carre(0.0001, 33.0001, 0.0001)] }), surfacique: true, valide: true },
  { g: JSON.stringify({ type: "MultiPolygon", coordinates: [[carre(-0.0005, 33, 0.0004)]] }), surfacique: true, valide: true },
  { g: null, surfacique: false, valide: true },
  { g: null, surfacique: true, valide: false },
];
const base = (o: { droits?: Record<string, string>; lignes?: unknown[]; sql?: string[] } = {}) => ({
  query: async (sql: string, args: unknown[]) => {
    o.sql?.push(sql);
    if (sql.includes("FROM geodata_versions v")) return { rows: [{ droits: o.droits ?? droitsTous, titre: "Parcelles d'essai", licence: "Licence d'essai", attribution: "Producteur d'essai" }] };
    if (sql.includes("ST_Dump")) { const [xs, ys] = args as [number[], number[]]; return { rows: xs.map((x, i) => ({ x: x / 1e5, y: 33 + ys[i]! / 1e5 })) }; }
    if (sql.includes("geodata_objets")) return { rows: o.lignes ?? objets };
    throw new Error(`requête inattendue : ${sql}`);
  },
}) as unknown as Executeur;
const demande = { document, versionId: version.id, empreinteVersion: version.empreinte };
const autoriser = async () => {};

describe("resoudreContoursK1", () => {
  it("rend les polygones découpés, l'emprise du site, l'attribution, et compte lignes et objets invalides", async () => {
    const sql: string[] = [];
    const r = await resoudreContoursK1(base({ sql }), demande, autoriser, 10);
    expect(r.polygones).toHaveLength(2);
    expect(r.polygones[0]).toHaveLength(2);
    expect(r).toMatchObject({ nonDecoupes: 1, invalides: 1, attribution: "Producteur d'essai", licence: "Licence d'essai" });
    expect(r.emprise).toEqual([[-0.001, 32.999], [0.001, 32.999], [0.001, 33.001], [-0.001, 33.001]]);
    // Découpe à l'emprise au serveur, objets invalides jamais réparés.
    expect(sql.find((s) => s.includes("geodata_objets"))).toMatch(/ST_Intersection[\s\S]*ST_IsValid/);
    expect(sql.join(" ")).not.toMatch(/ST_MakeValid|ST_Buffer/);
  });

  it("refuse une version hors du contexte du document", async () => {
    await expect(resoudreContoursK1(base(), { ...demande, versionId: "autre" }, autoriser, 10)).rejects.toMatchObject({ statut: 422, code: "hors_contexte" });
    await expect(resoudreContoursK1(base(), { ...demande, empreinteVersion: "d".repeat(64) }, autoriser, 10)).rejects.toMatchObject({ code: "hors_contexte" });
  });

  it("exige les six usages : un seul inconnu ou refusé donne 403", async () => {
    for (const usage of ["consultation", "calcul", "stockage", "partage", "export", "telechargement"]) {
      await expect(resoudreContoursK1(base({ droits: { ...droitsTous, [usage]: "inconnu" } }), demande, autoriser, 10))
        .rejects.toMatchObject({ statut: 403, code: "usage_refuse" });
    }
  });

  it("refuse au-delà du plafond, sans rien tronquer", async () => {
    await expect(resoudreContoursK1(base(), demande, autoriser, 3)).rejects.toMatchObject({ statut: 413, code: "volume" });
  });

  it("garde du compte et document invalide : refus avant toute lecture des objets", async () => {
    const sql: string[] = [];
    await expect(resoudreContoursK1(base({ sql }), demande, async () => { throw Object.assign(new Error("retrait"), { statut: 403 }); }, 10)).rejects.toThrow("retrait");
    await expect(resoudreContoursK1(base({ sql }), { ...demande, document: { ...document, nord: 400 } }, autoriser, 10)).rejects.toMatchObject({ code: "k1_incompatible" });
    await expect(resoudreContoursK1(base({ sql }), { document }, autoriser, 10)).rejects.toMatchObject({ code: "k1_incompatible" });
    expect(sql.some((s) => s.includes("geodata_objets"))).toBe(false);
  });
});
