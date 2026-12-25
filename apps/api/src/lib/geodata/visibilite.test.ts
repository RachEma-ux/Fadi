import { describe, expect, it, vi } from "vitest";
import type { Executeur } from "./terrain/services.js";
import { avecPreuves, lireVisibilite } from "./visibilite.js";

const placer = vi.hoisted(() => vi.fn());
vi.mock("./contexte-3d.js", () => ({ placerAvecProfil: placer, SQL_PREUVE: "SELECT 1", parametresPreuve: () => [] }));
const q = { lon: 0, lat: 0, versionId: "mnt" };
const geo = (lon: number, lat: number) => ({ repere: "geographic", lon, lat });
const local = (x: number, y: number) => ({ repere: "local", x, y });
const empreinte = "1".repeat(64);
function banc() {
  const ligne = { etatTerrain: empreinte, preuves: [{ edition_mesure: "mesures" }],
    chemin: "references/test.json", empreinte, version: "mesures", fiche: { chemin: "test.json", empreinte },
    fichierTerrain: { chemin: "donnees/mnt.tif", empreinte },
    controles: [0, 1].map(i => ({ reference: String(i), point: geo(0, i), cible: local(0, i) })),
    visibilite: {
      objet: { source: "bati", code: "A", theme: "bati", versionId: "obj", empreinte, fiche: empreinte, ancre: geo(0, 0) },
      terrain: { versionId: q.versionId, empreinte, pas: 10, finProfil: geo(0, 1) },
      repere: { origine: geo(0, 0), nord: 0, zero: 0, systemeVertical: "test", unite: "m", axes: "lon-lat",
        toleranceM: 0.01, emprise: { sudOuest: geo(-1, -1), nordEst: geo(1, 1) } },
      couverture: { centre: geo(0, 0), rayonM: 20, exhaustive: true, sansLacune: true, reliefInclus: true, reference: "témoin" },
      hauteurObservateurM: 0, cible: { ...local(5, 0), z: 0 }, porteeM: 10,
      volumes: [{ id: "mur", contour: [local(12, -1), local(13, -1), local(13, 1), local(12, 1)], bas: -1, haut: 12 }],
    },
  };
  const query = vi.fn().mockResolvedValue({ rows: [ligne] });
  const ex = { query } as unknown as Executeur;
  placer.mockReset().mockResolvedValue({ points: [], ligne: { edition_mesure: "mesures" }, valeur: { ...local(0, 0), z: 0, interpolee: false },
    objet: { attribution: "Essai", licence: "Essai" } });
  const calcul = vi.fn(() => 0);
  return { ex, query, ligne, calcul, lire: () => avecPreuves(ex, null, q, calcul) };
}

describe("G14 · preuves serveur", () => {
  it("conserve zéro, relit le dossier et le placement", async () => {
    const { lire, query } = banc();
    expect(await lire()).toEqual({ etat: "évalué", valeur: 0 });
    expect(query).toHaveBeenCalledTimes(3);
    expect(placer).toHaveBeenCalledTimes(2);
  });
  it.each([0, 2])("refuse %i dossiers pour une même sélection", async n => {
    const { lire, query, ligne, calcul } = banc();
    query.mockResolvedValue({ rows: Array(n).fill(ligne) });
    expect(await lire()).toMatchObject({ valeur: null, motif: "inventaire" });
    expect(calcul).not.toHaveBeenCalled();
  });
  it.each(["exhaustive", "sansLacune", "reliefInclus"] as const)("impose la preuve %s", async cle => {
    const { lire, ligne, calcul } = banc();
    ligne.visibilite.couverture[cle] = false;
    expect(await lire()).toMatchObject({ valeur: null, motif: "preuves" });
    expect(calcul).not.toHaveBeenCalled();
  });
  it("refuse le hors disque, la verticale absente et la perte de droits", async () => {
    const { lire, ligne, calcul } = banc();
    ligne.visibilite.cible.x = 21;
    expect(await lire()).toMatchObject({ motif: "couverture" });
    ligne.visibilite.cible.x = 5;
    ligne.visibilite.repere.systemeVertical = "";
    expect(await lire()).toMatchObject({ motif: "preuves" });
    ligne.visibilite.repere.systemeVertical = "test";
    placer.mockResolvedValue({ valeur: null, motif: "droits" });
    expect(await lire()).toMatchObject({ motif: "placement" });
    expect(calcul).not.toHaveBeenCalled();
  });
  it("retire la mesure si la fiche change ou disparaît en cours de calcul", async () => {
    const { lire, ligne, query } = banc();
    query.mockResolvedValueOnce({ rows: [ligne] }).mockResolvedValueOnce({ rows: [{ ...ligne, empreinte: "2".repeat(64) }] });
    expect(await lire()).toMatchObject({ valeur: null, motif: "revision" });
    query.mockResolvedValueOnce({ rows: [ligne] }).mockResolvedValueOnce({ rows: [] });
    expect(await lire()).toMatchObject({ valeur: null, motif: "revision" });
  });
  it("ignore les demandes annulées et refuse les preuves fournies par le client", async () => {
    const { ex, query, calcul } = banc();
    expect(await avecPreuves(ex, null, q, calcul, AbortSignal.abort())).toMatchObject({ motif: "annulation" });
    const injection = { ...q, volumes: [] };
    expect(await avecPreuves(ex, null, injection, calcul)).toMatchObject({ motif: "reference" });
    expect(query).not.toHaveBeenCalled();
  });
});

describe("G14 · restitution", () => {
  it("lie le ciel et sa provenance à la portée horizontale", async () => {
    const { ex, ligne } = banc();
    const court = (await lireVisibilite(ex, null, q)).valeur!;
    expect(court.ciel.valeur).toMatchObject({ fraction: 1, porteeM: 10 });
    expect(court.provenance.porteeM).toBe(10);
    ligne.visibilite.porteeM = 20;
    const long = (await lireVisibilite(ex, null, q)).valeur!;
    expect(long.ciel.valeur?.fraction).toBeLessThan(1);
    expect(long.ciel.valeur?.porteeM).toBe(20);
    expect(long.provenance.porteeM).toBe(20);
    expect(long.revision).not.toBe(court.revision);
  });
  it("ne restitue pas de polygone lorsque le point est intérieur", async () => {
    const { ex, ligne } = banc();
    ligne.visibilite.volumes[0]!.contour = [local(-1, -1), local(1, -1), local(1, 1), local(-1, 1)];
    const lecture = (await lireVisibilite(ex, null, q)).valeur!;
    expect(lecture.isoviste.valeur).toMatchObject({ aireM2: 0, contour: [] });
    expect(lecture.ciel.valeur?.fraction).toBe(0);
    expect(lecture.visee.valeur?.distanceM).toBe(0);
  });
  it("refuse les contours croisés sans substituer une enveloppe convexe", async () => {
    const { ex, ligne } = banc();
    ligne.visibilite.volumes[0]!.contour = [local(1, 1), local(2, 2), local(1, 2), local(2, 1)];
    const lecture = (await lireVisibilite(ex, null, q)).valeur!;
    for (const r of [lecture.visee, lecture.isoviste, lecture.ciel, lecture.horizon])
      expect(r).toMatchObject({ valeur: null, motif: expect.stringContaining("non convexe") });
  });
});

describe("G14 · conservation des preuves jusqu’à la restitution", () => {
  it("refuse un retrait de droits pendant le calcul", async () => {
    const { ex } = banc();
    placer.mockResolvedValueOnce({ points: [], ligne: { edition_mesure: "mesures" }, valeur: { ...local(0, 0), z: 0, interpolee: false },
      objet: { attribution: "Essai", licence: "Essai" } })
      .mockResolvedValueOnce({ valeur: null, motif: "Droits non vérifiés" });
    expect(await lireVisibilite(ex, null, q)).toEqual({ etat: "non évalué", valeur: null, motif: "revision" });
  });
  it("rejette un changement de droits ou de dérivé dans la photographie finale", async () => {
    for (const changement of [{ preuves: [{ edition_mesure: "mesures", droits: {} }] }, { etatTerrain: "a".repeat(64) }]) {
      const { ex, ligne, query } = banc();
      query.mockResolvedValueOnce({ rows: [ligne] }).mockResolvedValueOnce({ rows: [ligne] })
        .mockResolvedValueOnce({ rows: [{ ...ligne, ...changement }] });
      expect(await lireVisibilite(ex, null, q)).toMatchObject({ valeur: null, motif: "revision" });
    }
  });
  it("refuse un œil sous terre ou une somme non finie", async () => {
    const { ex, ligne } = banc();
    ligne.visibilite.hauteurObservateurM = -1;
    expect(await lireVisibilite(ex, null, q)).toMatchObject({ valeur: null, motif: "relief" });
    ligne.visibilite.hauteurObservateurM = Number.MAX_VALUE;
    placer.mockResolvedValue({ valeur: { ...local(0, 0), z: Number.MAX_VALUE }, ligne: ligne.preuves[0] });
    expect(await lireVisibilite(ex, null, q)).toMatchObject({ valeur: null, motif: "relief" });
  });
  it("exige une archive terrain, une fiche et un centre cohérents", async () => {
    const { ex, ligne } = banc();
    ligne.fichierTerrain.empreinte = "";
    expect(await lireVisibilite(ex, null, q)).toMatchObject({ valeur: null, motif: "preuves" });
    ligne.fichierTerrain.empreinte = empreinte;
    ligne.fiche.chemin = "";
    expect(await lireVisibilite(ex, null, q)).toMatchObject({ valeur: null, motif: "preuves" });
    ligne.fiche.chemin = "test.json";
    ligne.visibilite.couverture.centre.lat = 1;
    expect(await lireVisibilite(ex, null, q)).toMatchObject({ valeur: null, motif: "reference" });
    expect(placer).not.toHaveBeenCalled();
  });
  it("garde la portée du ciel et les tolérances déclarées", async () => {
    const { ex } = banc();
    const v = (await lireVisibilite(ex, null, q)).valeur!;
    expect(v.ciel).toMatchObject({ revision: v.revision, provenance: { epsilonM: 1e-8 } });
    expect(v.isoviste).toMatchObject({ revision: v.revision, provenance: { epsilonM: 1e-8 } });
    expect(v.horizon).toMatchObject({ revision: v.revision, valeur: { porteeM: 10 } });
    expect(v.visee).toMatchObject({ revision: v.revision, provenance: { epsilonM: 5e-9 } });
  });
});
