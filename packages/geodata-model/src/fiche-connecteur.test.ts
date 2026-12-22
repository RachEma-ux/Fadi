/**
 * Fiche de connecteur à la demande (règle du 22.12.2026) : schéma, refus motivés, usages, hôtes. Fiches d'essai
 * construites ici, aucune donnée réelle.
 */
import { describe, expect, it } from "vitest";
import { hoteAutorise, hoteNormalise, motifFicheConnecteur, SCHEMA_FICHE_CONNECTEUR, validerFicheConnecteur, type FicheConnecteur } from "./fiche-connecteur.js";
import { USAGES } from "./droits.js";

const essai = (x: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema: SCHEMA_FICHE_CONNECTEUR, cle: "connecteur-essai", titre: "Connecteur d'essai", producteur: "Producteur d'essai", licence: "Licence d'essai",
  attribution: "© essai", liens: { copyright: "https://essai.exemple.test/droits", correction: "https://essai.exemple.test/corriger" },
  droits: Object.fromEntries(USAGES.map((u) => [u, u === "partage" ? "inconnu" : "autorise"])),
  motifsDroits: Object.fromEntries(USAGES.map((u) => [u, `motif ${u}`])),
  conditions: [{ fournisseur: "Fournisseur d'essai", url: "https://essai.exemple.test/conditions", luesLe: "2026-12-22", resume: "Conditions d'essai." }],
  hotes: ["api.essai.exemple.test"], portee: "Source seulement.", mention: "Contenu d'essai, non vérifié", ...x,
});
const valide = (x: Record<string, unknown> = {}): FicheConnecteur => {
  const v = validerFicheConnecteur(essai(x));
  if (!v.ok) throw new Error(v.motif);
  return v.fiche;
};

describe("fiche de connecteur : schéma", () => {
  it("accepte une fiche complète, sans rien compléter par défaut", () => {
    const f = valide();
    expect(f.droits.partage).toBe("inconnu");
    expect(f.hotes).toEqual(["api.essai.exemple.test"]);
  });

  it.each([
    [{ schema: "autre" }, /schéma attendu/],
    [{ cle: "Majuscules" }, /clé invalide/],
    [{ mention: "" }, /mention manquant/],
    [{ liens: { copyright: "http://essai.exemple.test", correction: "https://essai.exemple.test" } }, /liens/],
    [{ droits: { ...essai()["droits"] as object, export: "peut-etre" } }, /droit « export »/],
    [{ droits: { ...essai()["droits"] as object, revente: "autorise" } }, /usage inconnu/],
    [{ motifsDroits: { ...essai()["motifsDroits"] as object, calcul: " " } }, /motif du droit « calcul »/],
    [{ conditions: [] }, /conditions du fournisseur manquantes/],
    [{ conditions: [{ fournisseur: "F", url: "https://f.exemple.test", luesLe: "22.12.2026", resume: "r" }] }, /date de lecture/],
    [{ hotes: [] }, /hôtes autorisés manquants/],
    [{ hotes: ["10.0.0.1"] }, /hôte refusé : 10\.0\.0\.1/],
    [{ hotes: ["API.essai.exemple.test"] }, /hôte refusé/],
    [{ hotes: ["api.essai.exemple.test."] }, /hôte refusé/],
    [{ hotes: ["localhost"] }, /hôte refusé/],
  ])("refuse %j", (x, motif) => {
    const v = validerFicheConnecteur(essai(x));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motif).toMatch(motif);
  });
});

describe("fiche de connecteur : usages", () => {
  it("absente, invalide, usage non couvert ou incertain : motif ; couvert : null", () => {
    expect(motifFicheConnecteur({ etat: "absente", motif: "introuvable" }, ["consultation"])).toBe("Fiche de source absente : introuvable");
    expect(motifFicheConnecteur({ etat: "invalide", motif: "JSON illisible" }, ["consultation"])).toBe("Fiche de source invalide : JSON illisible");
    const l = { etat: "valide" as const, fiche: valide(), empreinte: "a".repeat(64) };
    expect(motifFicheConnecteur(l, ["consultation", "export"])).toBeNull();
    expect(motifFicheConnecteur(l, ["consultation", "partage"])).toBe("Usage non couvert par la fiche de source : partage");
  });
});

describe("fiche de connecteur : hôtes", () => {
  const f = valide();
  it("compare l'hôte normalisé (casse, point final) à la liste fermée", () => {
    expect(hoteNormalise("https://API.Essai.Exemple.Test./api/interpreter")).toBe("api.essai.exemple.test");
    expect(hoteAutorise("https://API.essai.exemple.test./api", f)).toBe(true);
    expect(hoteAutorise("https://autre.exemple.test/api", f)).toBe(false);
    expect(hoteAutorise("https://essai.exemple.test/api", f)).toBe(false);
  });
  it("refuse adresse IP, port explicite, identifiants et non-https", () => {
    for (const a of ["https://127.0.0.1/api", "https://[::1]/api", "https://api.essai.exemple.test:8443/api", "https://u:p@api.essai.exemple.test/api", "http://api.essai.exemple.test/api", "pas une adresse"]) {
      expect(hoteNormalise(a)).toBeNull();
      expect(hoteAutorise(a, f)).toBe(false);
    }
  });
});
