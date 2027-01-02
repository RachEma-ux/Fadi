// G08 : termes, contour et cause d'un calcul non fait, lus depuis des lignes simulées de la base (aucune donnée réelle).
import { describe, expect, it, vi } from "vitest";
vi.mock("../../db/client.js", () => ({ pool: {}, db: {} }));
import { resultatStatistique } from "../../routes/geodata/analyses.js";
import { statistiqueTerritoriale, type DemandeTerritoriale } from "./statistiques-territoriales.js";

const zone = { versionId: "v", coucheId: "c", code: "1", indicateurId: "i" };
const ligne = (o: Record<string, unknown> = {}) => ({ empreinte: "e", aire: 2e6, definition: "d", unite: "hab", periode: "RGPH 2024",
  valeur: 10, motif: null, meme_emprise: true, incomplet: false, sans_contour: null, ...o });
const jouer = async (operation: DemandeTerritoriale["operation"], rows: unknown[], reference = zone) => {
  const s = await statistiqueTerritoriale({ query: async () => ({ rows }) } as never, "espace", { operation, zone, reference } as DemandeTerritoriale);
  return resultatStatistique(s!, []).rubriques.map((r) => [r.id, r.valeur, r.motif]);
};

describe("G08 : chaque résultat non fait dit sa cause", () => {
  it("période non reconnue et dénominateur nul : un motif propre, jamais « mesure absente »", async () => {
    expect(await jouer("densite-km2", [ligne({ periode: "Base OpenStreetMap des extraits du 2026-10-23" })])).toEqual([
      ["densite-km2", null, "Période de la mesure absente ou non reconnue : calcul non fait."], ["numerateur", 10, null], ["denominateur", 2, null]]);
    expect((await jouer("densite-km2", [ligne({ periode: null })]))[0]?.[2]).toBe("Période de la mesure absente ou non reconnue : calcul non fait.");
    expect(await jouer("ratio", [ligne(), ligne({ valeur: 0 })])).toEqual([
      ["ratio", null, "Dénominateur nul : calcul non fait."], ["numerateur", 10, null], ["denominateur", 0, null]]);
  });

  it("un zéro publié reste zéro ; un terme absent garde son propre motif", async () => {
    expect((await jouer("densite-km2", [ligne({ valeur: 0 })]))[0]).toEqual(["densite-km2", 0, null]);
    const secret = await jouer("densite-km2", [ligne({ valeur: null, motif: "secret-statistique" })]);
    expect(secret.map((r) => r[2])).toEqual(["Valeur couverte par le secret statistique de la source : non diffusée.",
      "Valeur couverte par le secret statistique de la source : non diffusée.", null]);
  });
});

describe("G08 : contour incomplet", () => {
  const texte = (n: number) => `Contour incomplet : ${n} entités publiées sans contour ; la valeur publiée pour l'unité ne décrit pas son seul contour disponible.`;
  it("un même objet lu par deux indicateurs ne compte qu'une fois", async () => {
    const r = await jouer("ratio", [ligne({ incomplet: true, sans_contour: 3 }), ligne({ incomplet: true, sans_contour: 3 })]);
    expect(r[0]).toEqual(["ratio", null, texte(3)]);
  });
  it("deux éditions ne s'additionnent pas : chaque terme dit le nombre de la sienne", async () => {
    const r = await jouer("evolution-pourcent", [ligne({ incomplet: true, sans_contour: 3, valeur: null, motif: "hors-couverture" }),
      ligne({ incomplet: true, sans_contour: 5, periode: "RGPH 2014", valeur: null, motif: "hors-couverture" })], { ...zone, versionId: "v2" });
    expect(r.map((x) => x[2])).toEqual([
      "Contour incomplet : la valeur publiée pour l'unité ne décrit pas son seul contour disponible.", texte(3), texte(5)]);
  });
  it("une valeur que la source déclare hors de sa couverture, sur un contour complet, ne dit pas « Contour incomplet »", async () => {
    expect(await jouer("densite-km2", [ligne({ valeur: null, motif: "hors-couverture" })])).toEqual([
      ["densite-km2", null, "Territoire hors de la couverture de la source."],
      ["numerateur", null, "Territoire hors de la couverture de la source."], ["denominateur", 2, null]]);
  });
});
