import { beforeEach, describe, expect, it, vi } from "vitest";
import { espacementMetrique, FORMAT_CONTEXTE_SURFACE, PLAFOND_OBJETS_CONTEXTE } from "@parcours/geodata-model";
import type { Executeur } from "./terrain/services.js";
import { contexteRelief, versGeographique } from "./contexte-relief.js";

const placer = vi.hoisted(() => vi.fn());
const verifier = vi.hoisted(() => vi.fn());
vi.mock("../../db/client.js", () => ({ pool: {} }));
vi.mock("./contexte-3d.js", () => ({ placerAvecProfil: placer, SQL_PREUVE: "SELECT 1", parametresPreuve: () => [] }));
vi.mock("./terrain/services.js", () => ({
  verifierVersionProfil: verifier,
  transformer: (_: unknown, points: [number, number][]) => Promise.resolve(points.map(([x, y]) => [x * 1000, y * 1000])),
}));

const geo = (lon: number, lat: number) => ({ repere: "geographic", lon, lat });
const local = (x: number, y: number) => ({ repere: "local", x, y });
const empreinte = "1".repeat(64);
const demande = { versionId: "mnt", empreinte, emprise: [-1, -1, 1, 1] as const };
const releve = (code = "A") => ({ etatTerrain: empreinte, chemin: "references/test.json", empreinte, version: "mesures", fiche: { chemin: "test.json", empreinte },
  fichierTerrain: { chemin: "donnees/mnt.tif", empreinte }, controles: [0, 1].map((i) => ({ reference: String(i), point: geo(0, i), cible: local(0, i) })),
  visibilite: {
    objet: { source: "bati", code, theme: "bati", versionId: "obj", empreinte, fiche: empreinte, ancre: geo(0, 0) },
    terrain: { versionId: "mnt", empreinte, pas: 10, finProfil: geo(0, 1) },
    repere: { origine: geo(0, 0), nord: 0, zero: 100, systemeVertical: "test", unite: "m", axes: "lon-lat", toleranceM: 0.01, emprise: { sudOuest: geo(-1, -1), nordEst: geo(1, 1) } },
    couverture: { centre: geo(0, 0), rayonM: 20, exhaustive: true, sansLacune: true, reliefInclus: true, reference: "témoin" },
    hauteurObservateurM: 0, cible: { ...local(5, 0), z: 0 }, porteeM: 10,
    volumes: [{ id: "mur", contour: [local(0, 0), local(10, 0), local(10, 10)], bas: 0 as number | null, haut: 12 as number | null }],
  },
});
/** Relevés rendus par l'inventaire ; objets encore publiés et consultables rendus par la relecture des codes. */
const releves = vi.fn(), consultables = vi.fn();
const query = vi.fn(async (sql: string, args: unknown[]) => (sql.includes("unnest($1::text[]") ? consultables(args) : releves(sql, args)));
const ex = { query } as unknown as Executeur;
beforeEach(() => {
  verifier.mockReset().mockResolvedValue({ id: "mnt", srid: 32630 });
  placer.mockReset().mockResolvedValue({ valeur: { altitude: 101.5 }, motif: "", ligne: { edition_mesure: "mesures" }, objet: { attribution: "Essai", licence: "Essai" } });
  query.mockClear();
  releves.mockReset().mockResolvedValue({ rows: [releve()] });
  consultables.mockReset().mockImplementation(([s, v, c]: string[][]) => ({ rows: s!.map((source, i) => ({ source, version_id: v![i], code: c![i] })) }));
});
const lire = async () => (await contexteRelief(ex, null, demande)).objets;

describe("PLA-110 — contexte relu par le serveur", () => {
  it("pose l'objet dans le repère du relief, cotes ramenées à sa référence verticale", async () => {
    const recu = await contexteRelief(ex, null, demande);
    expect(recu).toMatchObject({ format: FORMAT_CONTEXTE_SURFACE, versionId: "mnt", empreinte, srid: 32630, tronque: false });
    expect(recu.objets).toEqual([{ theme: "bati", code: "A", etat: "place", position: [0, 0], altitude: 101.5, attribution: "Essai", licence: "Essai",
      volumes: [{ id: "mur", bas: 100, haut: 112, contour: [[0, 0], [expect.closeTo(1000 * 10 / 111319.49, 4), 0], [expect.any(Number), expect.closeTo(1000 * 10 / 110574.28, 4)]] }] }]);
    expect(query).toHaveBeenCalledWith(expect.any(String), ["mnt", -1, -1, 1, 1]);
    expect(verifier).toHaveBeenCalledTimes(2);
  });
  it("garde une cote non relevée absente, jamais zéro ni une hauteur supposée", async () => {
    const r = releve(); r.visibilite.volumes[0]!.haut = null;
    releves.mockResolvedValue({ rows: [r] });
    expect(await lire()).toMatchObject([{ etat: "place", volumes: [{ bas: 100, haut: null }] }]);
  });
  it("nomme chaque objet non posé avec son motif, sans position", async () => {
    placer.mockResolvedValueOnce({ valeur: null, motif: "Référence verticale absente ou différente." });
    const illisible = { ...releve("B"), etatTerrain: null }, ailleurs = releve("C"); ailleurs.visibilite.terrain.empreinte = "2".repeat(64);
    releves.mockResolvedValue({ rows: [releve(), illisible, ailleurs, { visibilite: { objet: { theme: "inconnu" } } }] });
    expect(await lire()).toEqual([
      { theme: "bati", code: "A", etat: "non-place", motif: "placement", detail: "Référence verticale absente ou différente." },
      { theme: "bati", code: "B", etat: "non-place", motif: "releve", detail: null },
      { theme: "bati", code: "C", etat: "non-place", motif: "relief", detail: null },
      { theme: null, code: null, etat: "non-place", motif: "releve", detail: null },
    ]);
    expect(placer).toHaveBeenCalledTimes(1);
  });
  it("tait le code d'un objet refusé que sa source ne laisse plus consulter, le garde quand seul le placement échoue", async () => {
    placer.mockResolvedValue({ valeur: null, motif: "Preuves de placement insuffisantes." });
    releves.mockResolvedValue({ rows: [releve("A"), releve("B")] });
    consultables.mockImplementation(([s, v]: string[][]) => ({ rows: [{ source: s![0], version_id: v![0], code: "B" }] }));
    const objets = await lire();
    expect(objets).toMatchObject([{ theme: "bati", code: null, motif: "placement" }, { code: "B", motif: "placement" }]);
    expect(consultables).toHaveBeenCalledWith([["bati", "bati"], ["obj", "obj"], ["A", "B"]]);
    expect(JSON.stringify(objets)).not.toContain('"A"');
  });
  it("s'arrête au plafond et le dit ; sans relevé, rien n'est supposé", async () => {
    releves.mockResolvedValue({ rows: Array.from({ length: PLAFOND_OBJETS_CONTEXTE + 1 }, () => releve()) });
    const recu = await contexteRelief(ex, null, demande);
    expect([recu.objets.length, recu.tronque]).toEqual([PLAFOND_OBJETS_CONTEXTE, true]);
    releves.mockResolvedValue({ rows: [] });
    expect(await lire()).toEqual([]);
  });
  it("un relief retiré pendant la lecture annule tout le contexte", async () => {
    verifier.mockResolvedValueOnce({ id: "mnt", srid: 32630 }).mockRejectedValueOnce(new Error("retiré"));
    await expect(contexteRelief(ex, null, demande)).rejects.toThrow("retiré");
  });
  it("revient du repère tourné du relevé au point géographique", () => {
    const r = { origine: { repere: "geographic" as const, lon: 2, lat: 45 }, nord: 30 };
    const [lon, lat] = versGeographique(r, { x: 40, y: -15 });
    const { pasX: est, pasY: nord } = espacementMetrique(45, lon - 2, lat - 45), a = Math.PI / 6;
    expect([est * Math.cos(a) + nord * Math.sin(a), -est * Math.sin(a) + nord * Math.cos(a)]).toEqual([expect.closeTo(40, 6), expect.closeTo(-15, 6)]);
  });
});
