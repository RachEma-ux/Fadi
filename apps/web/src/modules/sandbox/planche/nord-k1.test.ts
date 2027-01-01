import { describe, expect, it } from "vitest";
import { nordPourK1, zeroSaisiApres } from "./nord-k1";

const lieu = { latitude: 33, longitude: -7, nord: 0 };
const autre = { ...lieu, latitude: 34 };
const site = (valeur: number | null, position = lieu) => ({ position, observations: { nord: valeur === null ? null : { valeur } } });

describe("nord transmis au contrôle d'un relief", () => {
  it("un site sans nord : le 0° des ombres n'est pas transmis", () => {
    expect(nordPourK1(lieu, "p:0", null, site(null))).toBeNull();
  });

  it("un autre angle ou un 0° avec statut vaut déclaration", () => {
    expect(nordPourK1({ ...lieu, nord: 1.054 }, "p:0", null, null)).toBe(1.054);
    expect(nordPourK1({ ...lieu, nordStatut: "declaree" }, "p:0", null, null)).toBe(0);
  });

  it("le nord à 0° du site rattaché vaut pour sa position seulement", () => {
    expect(nordPourK1(lieu, "p:0", null, site(0))).toBe(0);
    expect(nordPourK1(lieu, "p:0", null, site(12))).toBeNull();
    expect(nordPourK1(lieu, "p:0", null, site(0, autre))).toBeNull();
    // Parcelle centrée ailleurs, Emplacement de la Planche enregistré dans le site.
    expect(nordPourK1(lieu, "p:0", null, { ...site(0, autre), observations: { nord: { valeur: 0 }, geographic: lieu } })).toBe(0);
  });

  it("un 0° saisi vaut pour ce dessin et cette position ; vide ou effacé, il ne vaut plus", () => {
    const saisi = zeroSaisiApres(null, "p:0", lieu, "saisi");
    expect(nordPourK1(lieu, "p:0", saisi, null)).toBe(0);
    expect(nordPourK1(lieu, "p:1", saisi, null)).toBeNull();
    expect(nordPourK1(autre, "p:0", saisi, null)).toBeNull();
    expect(zeroSaisiApres(saisi, "p:0", lieu, "intact")).toBe(saisi);
    expect(zeroSaisiApres(null, "p:0", lieu, "intact")).toBeNull();
    expect(zeroSaisiApres(saisi, "p:0", autre, "intact")).toBeNull();
    expect(zeroSaisiApres(saisi, "p:1", lieu, "intact")).toBeNull();
    expect(zeroSaisiApres(saisi, "p:0", lieu, "vide")).toBeNull();
    expect(zeroSaisiApres(saisi, "p:0", null, "vide")).toBeNull();
  });
});
