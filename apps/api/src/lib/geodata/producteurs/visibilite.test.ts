import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOTIFS_VISIBILITE } from "@parcours/geodata-model";
import type { Lecture } from "./contrat.js";
import { MOTIFS_FICHE_VISIBILITE, visibilite } from "./visibilite.js";
import { MOTIFS_RESEAU, accessibilite, isochrones } from "./reseau.js";
import { MOTIF_OMBRES, MOTIFS_MOBILITE, ombres, transports } from "./sans-resultat.js";
import { analysesDeLaZone } from "./index.js";

const lireVisibilite = vi.hoisted(() => vi.fn());
vi.mock("../../../db/client.js", () => ({ pool: {} }));
vi.mock("../visibilite.js", () => ({ lireVisibilite }));
vi.mock("../terrain/services.js", async (reel) => ({ ...await reel<object>(), sourcePubliee: async () => ({ id: "mnt", titre: "Relief", edition: "3", publieeLe: "2026-12-01T00:00:00Z",
  date: "2025", licence: { nom: "Licence" }, attribution: "Relief" }) }));

const point = { versionId: "mnt", lon: 1, lat: 2 };
const publiee = (version: string) => ({ nom: version, edition: "1", publieeLe: "2026-12-01T00:00:00Z", version, empreinte: "a".repeat(64), periode: null, licence: "Licence", attribution: "Auteur" });
const query = vi.fn();
const lecture = { ex: { query }, stockage: null, zone: { id: "z", revision: 1, anneaux: [], geo: "{}" } } as unknown as Lecture;
const lire = async () => (await analysesDeLaZone(lecture, [visibilite]))[0]!;
const valeur = { ciel: { etat: "évalué", valeur: { fraction: 0.25 } }, isoviste: { etat: "évalué", valeur: { aireM2: 40 } },
  provenance: { version: "releve", objet: "objet", terrain: "mnt", derive: "b".repeat(64), porteeM: 50 } };
beforeEach(() => { query.mockReset(); lireVisibilite.mockReset(); });

describe("fiche visibilité", () => {
  it("rend le ciel et la surface visibles au point du relevé, avec ses trois sources", async () => {
    query.mockResolvedValueOnce({ rows: [point] }).mockResolvedValueOnce({ rows: [publiee("releve"), publiee("objet")] });
    lireVisibilite.mockResolvedValue({ etat: "évalué", valeur });
    const r = await lire();
    expect(r.portee).toEqual({ genre: "point", lon: 1, lat: 2 });
    expect(r.rubriques.map((x) => [x.id, x.valeur, x.unite])).toEqual([["ciel-visible", 25, "%"], ["aire-visible", 40, "m²"], ["portee-visibilite", 50, "m"]]);
    expect(r.rubriques[0]!.sources.map((s) => s.version)).toEqual(["releve", "objet", "mnt"]);
    expect(lireVisibilite).toHaveBeenCalledWith(lecture.ex, null, point);
  });

  it("reste fermée sans relevé, avec deux relevés, sur un refus du calcul ou une source introuvable", async () => {
    const motif = async (points: unknown[], reponse?: unknown, sources: unknown[] = []) => {
      query.mockReset().mockResolvedValueOnce({ rows: points }).mockResolvedValueOnce({ rows: sources });
      lireVisibilite.mockResolvedValue(reponse);
      const r = await lire();
      expect(r).toMatchObject({ methode: null, portee: null });
      return r.rubriques[0]!.motif;
    };
    expect(await motif([])).toBe(MOTIFS_FICHE_VISIBILITE.absent);
    expect(await motif([point, { ...point, lon: 3 }])).toBe(MOTIFS_FICHE_VISIBILITE.plusieurs);
    expect(lireVisibilite).not.toHaveBeenCalled();
    expect(await motif([point], { etat: "non évalué", valeur: null, motif: "relief" })).toBe(MOTIFS_VISIBILITE["relief"]);
    expect(await motif([point], { etat: "évalué", valeur }, [publiee("releve")])).toBe(MOTIFS_VISIBILITE["preuves"]);
  });
});

describe("familles sans résultat gardé", () => {
  it("donnent leur motif et les pièces attendues, sans valeur ni méthode", async () => {
    query.mockResolvedValue({ rows: [] });
    const [o, t, i, a] = await analysesDeLaZone(lecture, [ombres, transports, isochrones, accessibilite]);
    expect([o, t, i, a].map((r) => [r!.methode, r!.rubriques.length, r!.rubriques[0]!.motif, r!.rubriques[0]!.manques.length]))
      .toEqual([[null, 1, MOTIF_OMBRES, 0], [null, 1, MOTIFS_MOBILITE.transports, 1], [null, 1, MOTIFS_RESEAU.aucun, 1], [null, 1, MOTIFS_RESEAU.aucun, 1]]);
  });
});
