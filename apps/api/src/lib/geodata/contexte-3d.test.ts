import { describe, expect, it, vi } from "vitest";
import { lireDroits } from "@parcours/geodata-model";
import { placerContexte, type DemandePlacement } from "./contexte-3d.js";
import type { Executeur } from "./terrain/services.js";

const profil = vi.hoisted(() => vi.fn());
vi.mock("./terrain/services.js", () => ({ profilTerrain: profil, ServiceRefuse: class extends Error {} }));

const droits = lireDroits({ consultation: "autorise", stockage: "autorise", calcul: "autorise", commercial: "autorise" });
const archive = "a".repeat(64);
const preuve = { pieces: { version: { empreinte: archive } }, fichier: "donnees/test.geojson", archive,
  attribution: "Témoin", licence: "Test", droits };
const terrain = { versionId: "mnt", empreinte: "b".repeat(64) };
function demande(): DemandePlacement {
  return {
    objet: { source: "temoin", code: "001", theme: "bati", ancre: [0.001, 0], versionId: "v", empreinte: archive, fiche: "c".repeat(64) },
    terrain: { ...terrain, finProfil: [0, 0], pas: 10 },
    repere: { origine: [0, 0], nord: 90, zero: 0, systemeVertical: "test", axes: "lon-lat", unite: "m",
      emprise: [-1, -1, 1, 1], toleranceM: 0.001, controles: [
        { point: [0, 0], x: 0, y: 0, reference: "témoin A" },
        { point: [0.001, 0], x: 0, y: -111.319491, reference: "témoin B" },
      ] },
  };
}
function banc() {
  const query = vi.fn().mockResolvedValue({ rows: [preuve] });
  const reponse = { recu: { ...terrain, droits },
    sources: [{ versionId: terrain.versionId, referenceVerticale: { statut: "declaree", code: "test" } }],
    profil: { points: [{ chainage: 0, altitude: 0 as number | null, source: terrain.versionId, interpolee: false }] } };
  profil.mockReset().mockResolvedValue(reponse);
  const d = demande();
  return { d, query, reponse, lire: () => placerContexte({ query } as unknown as Executeur, null, d) };
}

describe("G10 · ancre de contexte sur repère contrôlé", () => {
  it.each(["bati", "routes", "vegetation", "modeles-importes"] as const)("place %s au nord vrai, zéro intact", async theme => {
    const { d, lire, query } = banc();
    d.objet.theme = theme;
    const r = await lire();
    expect(r.valeur?.x).toBeCloseTo(0);
    expect(r.valeur?.y).toBeCloseTo(-111.319491);
    expect(r.valeur).toMatchObject({ z: 0, altitude: 0 });
    expect(profil.mock.calls[0]?.slice(2)).toEqual([[[0.001, 0], [0, 0]], 10, "MNT", terrain]);
    expect(query).toHaveBeenCalledTimes(2);
  });
  it("soustrait le zéro déclaré sans corriger la hauteur", async () => {
    const { d, lire } = banc();
    d.repere.zero = 15;
    expect((await lire()).valeur?.z).toBe(-15);
  });
  it("refuse hors emprise, contrôle dupliqué, résidu excessif et zéro absent avant lecture", async () => {
    for (const modifier of [
      (d: DemandePlacement) => { d.objet.ancre = [2, 0]; },
      (d: DemandePlacement) => { d.repere.controles = Array(2).fill(d.repere.controles[0]); },
      (d: DemandePlacement) => { d.repere.nord = 0; },
      (d: DemandePlacement) => { d.repere.zero = null; },
    ]) {
      const { d, lire, query } = banc();
      modifier(d);
      expect((await lire()).valeur).toBeNull();
      expect(query).not.toHaveBeenCalled();
    }
  });
  it("bloque fiche divergente, ambiguïté, droit inconnu et retrait en cours", async () => {
    for (const rows of [[], [preuve, preuve], [{ ...preuve, droits: {} }], [{ ...preuve, pieces: { version: { empreinte: "autre" } } }]]) {
      const { lire, query } = banc();
      query.mockResolvedValue({ rows });
      expect((await lire()).valeur).toBeNull();
      expect(profil).not.toHaveBeenCalled();
    }
    const { lire, query } = banc();
    query.mockResolvedValueOnce({ rows: [preuve] }).mockResolvedValueOnce({ rows: [] });
    expect((await lire()).valeur).toBeNull();
  });
  it("ne remplace pas une lacune à l’ancre par le point suivant", async () => {
    const { lire, reponse } = banc();
    const p = reponse.profil.points[0]!;
    reponse.profil.points.push({ ...p, chainage: 10, altitude: 20 });
    p.altitude = null;
    expect((await lire()).valeur).toBeNull();
  });
  it("refuse un autre dérivé, une autre verticale et un reçu sans droit de calcul", async () => {
    const { lire, reponse } = banc();
    reponse.recu.empreinte = archive;
    expect((await lire()).valeur).toBeNull();
    reponse.recu.empreinte = terrain.empreinte;
    reponse.sources[0]!.referenceVerticale.code = "autre";
    expect((await lire()).valeur).toBeNull();
    reponse.sources[0]!.referenceVerticale.code = "test";
    reponse.recu.droits = lireDroits({ ...droits, calcul: "inconnu" });
    expect((await lire()).valeur).toBeNull();
  });
});
