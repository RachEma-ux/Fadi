// Relecture du 22.12.2026 (trois P2) : une section repliée ne tait ni un échec ni une limite qui ne partirait pas.
import { describe, expect, it } from "vitest";
import { erreurProjet, limiteEnAttente, ouvrirEtudes, resumeLimites, statutEtudes } from "./etats-sections";

describe("sections pliées : états lus dans le résumé", () => {
  it("Études : un enregistrement refusé se lit dans le résumé et ouvre la section", () => {
    const refus = "Enregistrement refusé. Le brouillon reste non enregistré.";
    expect(statutEtudes(refus, false, "Brouillon de session")).toBe(refus);
    expect(ouvrirEtudes(refus)).toBe(true);
    expect(statutEtudes(null, true, "Brouillon de session")).toBe("Opération en cours…");
    expect(statutEtudes(null, false, "Enregistré")).toBe("Enregistré");
    expect(ouvrirEtudes(null)).toBe(false);
  });

  it("Projet : la liste des projets illisible ouvre la section et ne se lit plus « Non rattachée »", () => {
    expect(erreurProjet(undefined, "erreur")).toBe("Lecture des projets impossible. Réessayez.");
    expect(erreurProjet("projet", "pret")).toBe("Refus à lire dans cette section");
    expect(erreurProjet(undefined, "chargement")).toBeNull();
    expect(erreurProjet("publier", "pret")).toBeNull();
  });

  it("Limites : une limite écrite sans « Ajouter » est dite et retient Publier, sans être ajoutée", () => {
    expect(limiteEnAttente("  ")).toBe(false);
    expect(limiteEnAttente("Hors du périmètre communal")).toBe(true);
    expect(resumeLimites(0, "Hors du périmètre communal")).toBe("1 limite saisie, à ajouter");
    expect(resumeLimites(2, "Hors du périmètre communal")).toBe("1 limite saisie, à ajouter");
    expect(resumeLimites(0, "")).toBe("Aucune limite ajoutée, seulement les limites obligatoires");
    expect(resumeLimites(1, "")).toBe("1 limite ajoutée, plus les limites obligatoires");
    expect(resumeLimites(3, "")).toBe("3 limites ajoutées, plus les limites obligatoires");
  });
});
