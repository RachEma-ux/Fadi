/** T12-5b · occultation des jeux de contexte GeoData retenus par une étude Studio 05 (pur, sans base). */
import { describe, expect, it, vi } from "vitest";
import type { ConfigurationStudio05 } from "@parcours/domain-model";

vi.mock("../db/client.js", () => ({ pool: { query: vi.fn(), connect: vi.fn() }, db: {} }));
const { occulterContextesGeoData } = await import("./analyse-sites-etudes.js");

const base: ConfigurationStudio05 = {
  schema: "studio05-brouillon/1", cadre: { nom: "Étude", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
  revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
};
const ref = (jeuId: string) => ({ format: "studio05.contexte-geodata/1" as const, jeuId, revision: 2, nom: `Jeu ${jeuId.slice(-2)}`,
  couches: [{ coucheId: "c", versionId: "v", objets: 3 }], importeLe: "2026-12-22T06:00:00.000Z" });
const A = "01941f2a-7c00-7abc-8def-0123456789aa";
const B = "01941f2a-7c00-7abc-8def-0123456789bb";

describe("T12-5b · nom d'un jeu privé à son propriétaire", () => {
  it("consultation : nom gardé pour les jeux de l'espace du lecteur, retiré pour les autres", () => {
    const r = occulterContextesGeoData({ ...base, contextesGeoData: [ref(A), ref(B)] }, new Set([A]));
    expect(r.contextesGeoData).toEqual([ref(A), (({ nom: _n, ...x }) => x)(ref(B))]);
  });
  it("GEO-479 · jeu borné par une zone de son auteur : un autre compte lit le bornage, jamais le nom", () => {
    const zone = { ...ref(B), bornage: "zone" as const };
    const [r] = occulterContextesGeoData({ ...base, contextesGeoData: [zone] }, new Set([A])).contextesGeoData!;
    expect(r).toMatchObject({ jeuId: B, bornage: "zone" });
    expect(r).not.toHaveProperty("nom");
  });
  it("export : le champ part entier", () => {
    const r = occulterContextesGeoData({ ...base, contextesGeoData: [ref(A)] }, null);
    expect(r).not.toHaveProperty("contextesGeoData");
    expect(JSON.stringify(r)).toBe(JSON.stringify(base));
  });
  it("sans jeu : la configuration est rendue telle quelle (même objet, même empreinte)", () => {
    expect(occulterContextesGeoData(base, null)).toBe(base);
    expect(occulterContextesGeoData(base, new Set())).toBe(base);
  });
});
