import { describe, expect, it } from "vitest";
import { cadrerNuagesRevision, comparerInstantanesRevision, type InstantaneRevision, type MarqueRevision } from "./revision-feuille.js";

const m = (id: string, signature = "a"): MarqueRevision => ({ id, signature, cadre: [2, 4, 5, 8] });
const instant = (...marques: MarqueRevision[]): InstantaneRevision => ({ feuille: "A01", largeur: 100, hauteur: 80, marques });

describe("révisions de feuille", () => {
  it("ignore les réordonnancements et signale les vrais ajouts, suppressions et modifications", () => {
    const avant = instant(m("modifie"), m("supprime"), m("identique"));
    const apres = instant(m("identique"), m("modifie", "b"), m("ajoute"));
    const r = comparerInstantanesRevision(avant, apres);
    expect(r.genre === "compare" && r.ecarts.map((e) => [e.id, e.genre]))
      .toEqual([["ajoute", "ajout"], ["modifie", "modification"], ["supprime", "suppression"]]);
  });

  it("signale un changement de statut même lorsque la géométrie ne bouge pas", () => {
    const a = { ...m("mur"), etat: "existant" as const };
    const b = { ...a, etat: "a-demolir" as const };
    const r = comparerInstantanesRevision(instant(a), instant(b));
    expect(r).toMatchObject({ genre: "compare", ecarts: [{ id: "mur", genre: "modification", avant: a, apres: b }] });
  });

  it("refuse les identités doublonnées, les feuilles et les formats différents", () => {
    expect(comparerInstantanesRevision(instant(m("x"), m("x")), instant())).toEqual({ genre: "incomparable", cause: "instantane" });
    expect(comparerInstantanesRevision(instant(), { ...instant(), largeur: 42 })).toEqual({ genre: "incomparable", cause: "format" });
    expect(comparerInstantanesRevision(instant(), { ...instant(), feuille: "B21" })).toEqual({ genre: "incomparable", cause: "feuille" });
  });

  it("entoure les deux positions d'un déplacement, limite les cadres au papier et les indice", () => {
    const a = m("mur");
    const b: MarqueRevision = { ...a, cadre: [90, 77, 100, 80] };
    const r = comparerInstantanesRevision(instant(a), instant(b));
    expect(cadrerNuagesRevision(r.genre === "compare" ? r.ecarts : [], "B", 100, 80)).toEqual([
      { id: "mur:0", genre: "modification", indice: "B", cadre: [0, 2, 7, 10] },
      { id: "mur:1", genre: "modification", indice: "B", cadre: [88, 75, 100, 80] },
    ]);
  });
});

describe("états de travaux de la révision", () => {
  it("garde le bâti commun et montre le jeu à démolir séparément du résultat construit", async () => {
    const { visibleRevisionTravaux } = await import("./revision-feuille.js");
    const e = [undefined, "existant", "a-demolir", "projete"] as const;
    expect(e.filter((x) => visibleRevisionTravaux(x, "existant"))).toEqual([undefined, "existant", "a-demolir"]);
    expect(e.filter((x) => visibleRevisionTravaux(x, "demoli"))).toEqual(["a-demolir"]);
    expect(e.filter((x) => visibleRevisionTravaux(x, "construit"))).toEqual([undefined, "existant", "projete"]);
  });
});
