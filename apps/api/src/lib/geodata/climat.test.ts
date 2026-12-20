import { expect, it } from "vitest";
import type { Executeur } from "./archive-fichiers.js";
import { blocagesClimat } from "./climat.js";

const droits = { consultation: "autorise", stockage: "autorise", calcul: "autorise", commercial: "autorise" };
function lecture(versions: unknown[]): Executeur {
  const lots = [["GL-ERA5", "GL-ERA5L", "GL-LANDSAT"].map(id => ({ id, droits })), versions];
  return { query: async () => ({ rows: lots.shift() }) } as unknown as Executeur;
}

it("ne substitue pas une pluie annuelle à un profil, un indice de confort ou une comparaison thermique", async () => {
  const r = await blocagesClimat(lecture([{ version: "pluie", droits }]), "pluie");
  expect(r.contextePluie?.version).toBe("pluie");
  for (const sortie of [r.profils, r.utci, r.ilots]) {
    expect(sortie).toMatchObject({ valeur: null, etat: "blocage qualifié" });
    expect(sortie.motif).toBeTruthy();
    for (const { manquants: m } of sortie.produits) {
      expect([m.produit, m.edition, m.resolution, m.couverture, m.validation].every(Boolean)).toBe(true);
      expect(m.droits).toHaveLength(4);
    }
  }
  expect(r.profils.produits.map(p => p.id)).toEqual(["GL-CHIRPS", "MA-DGM"]);
  expect(r.utci.produits.map(p => p.id)).toEqual(["MA-DGM", "GL-ERA5", "GL-ERA5L"]);
  expect(r.utci.produits.some(p => p.manquants.validation.includes("radiante"))).toBe(true);
});

it("distingue les températures de surface et de l’air et conserve les droits manquants", async () => {
  const r = await blocagesClimat(lecture([]), null);
  expect(r.contextePluie).toBeNull();
  const [surface, air] = r.ilots.produits;
  expect(surface?.manquants.produit).toContain("surface");
  expect(air?.manquants.produit).toContain("air");
  expect(air?.fiche).toBeNull();
  expect(air?.manquants.droits.every(d => d.indicationRegistre === "inconnu")).toBe(true);
  expect(r.ilots.valeur).toBeNull();
});

it("écarte une édition dont le stockage est inconnu", async () => {
  const r = await blocagesClimat(lecture([{ droits: { ...droits, stockage: "inconnu" } }]), "pluie");
  expect(r.contextePluie).toBeNull();
  expect(r.profils.valeur).toBeNull();
});
