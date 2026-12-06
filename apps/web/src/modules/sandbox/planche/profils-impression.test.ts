import { expect, it } from "vitest";
import { enregistrerProfilsImpression, lireProfilsImpression } from "./profils-impression";

it("isole le profil par compte confirmé dans le même navigateur et valide les nombres", () => {
  const carte = new Map<string, string>();
  const stockage = { getItem: (s: string) => carte.get(s) ?? null, setItem: (k: string, v: string) => { carte.set(k, v); } };
  const profil = { nom: "Mon plateau", plateauMm: [180, 120, 20], echelle: 20, seuilMm: 10.1 };
  enregistrerProfilsImpression(stockage, "Compte A", [profil]);
  expect(lireProfilsImpression(stockage, "Compte B")).toEqual([]);
  expect(lireProfilsImpression(stockage, "Compte A")).toEqual([profil]);
  expect(() => enregistrerProfilsImpression(stockage, "", [profil])).toThrow();
  expect(() => enregistrerProfilsImpression(stockage, "Compte A", [{ ...profil, echelle: Infinity }])).toThrow();
  expect(() => enregistrerProfilsImpression(stockage, "Compte A", [profil, { ...profil, nom: "MON PLATEAU" }])).toThrow();
  expect(lireProfilsImpression(stockage, "Compte A")).toEqual([profil]);
});
