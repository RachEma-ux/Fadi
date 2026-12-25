import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROLES_REFERENCE_STUDIO05, SECTIONS_DOSSIER_STUDIO05 } from "@parcours/domain-model";
import { prochaineEtape, RACCOURCIS, sequenceGuidee, type AvancementEtude } from "./aide-etude";
import { EXPLICATIONS } from "./illustrations-etude";
import { chercherPlanches, PLANCHES, type PlancheUi } from "./planches-ui";
import { avecRole, type ReferencesEtude } from "./references-etude";
import { comptesParRole, ROLES, rolesRetenus } from "./roles-donnees";
import { SECTIONS } from "./sections-dossier";

describe("E44 · rôles des données", () => {
  const etat = {
    references: [
      { id: "a", titre: "Relief", empreinte: "1", role: "terrain" }, { id: "b", titre: "Rues", empreinte: "2", role: "mobilite" },
      { id: "c", titre: "Terrain sans version", empreinte: "", role: "climat" }, { id: "d", titre: "Relief sans rôle", empreinte: "4" },
    ],
    sources: [{ id: "a", revision: "1" }, { id: "b", revision: "2" }, { id: "d", revision: "4" }],
  } as unknown as ReferencesEtude;

  it("ne compte que les références liées à une version et le rôle donné par la personne, jamais le titre", () => {
    const n = comptesParRole(etat, 0);
    expect(n).toEqual({ geodata: 0, terrain: 1, bim: 0, climat: 0, mobilite: 1, reglements: 0 });
    expect(rolesRetenus(n)).toBe(2);
    expect(comptesParRole(etat, 2).geodata).toBe(2);
    expect(Object.keys(ROLES)).toEqual([...ROLES_REFERENCE_STUDIO05]);
  });

  it("retirer un rôle ne laisse aucune clé : l'empreinte d'une étude sans rôle ne change pas", () => {
    expect(avecRole({ id: "a", titre: "Relief", empreinte: "1", role: "terrain" }, undefined)).toStrictEqual({ id: "a", titre: "Relief", empreinte: "1" });
  });
});

describe("E44 · séquence, planches et sections", () => {
  const rien: AvancementEtude = { nommee: false, sources: 0, zone: false, cartes: 0, enregistree: false };

  it("la prochaine étape vient de l'étude ; ce que l'étude ne dit pas n'est jamais donné pour fait", () => {
    expect(prochaineEtape(rien)?.onglet).toBe("cadrer");
    expect(prochaineEtape({ ...rien, nommee: true })?.onglet).toBe("donnees");
    const complete = { nommee: true, sources: 1, zone: true, cartes: 1, enregistree: true };
    expect(prochaineEtape(complete)).toBeNull();
    expect(sequenceGuidee(complete).filter((e) => e.faite === null).map((e) => e.onglet)).toEqual(["comparer", "livrer"]);
  });

  it("trente-quatre planches, chacune avec un écran ; recherche par numéro et sans accents", () => {
    const textes = (p: PlancheUi) => [p.titre, p.onglet];
    expect(PLANCHES).toHaveLength(34);
    expect(new Set(PLANCHES.map((p) => p.titre)).size).toBe(34);
    expect(chercherPlanches("P27", textes).map((r) => r.numero)).toEqual(["P27"]);
    expect(chercherPlanches("revision publier", textes).map((r) => r.planche.onglet)).toContain("livrer");
    expect(chercherPlanches("ecrans reduits", textes)).toHaveLength(1);
    expect(chercherPlanches("introuvable", textes)).toEqual([]);
  });

  it("une explication par famille ; chaque question renvoie à une famille qui existe", () => {
    expect(EXPLICATIONS).toHaveLength(16);
    expect(RACCOURCIS.every((r) => r.famille >= 0 && r.famille < EXPLICATIONS.length)).toBe(true);
  });

  it("les limites ne sont pas une section que l'on retire", () => {
    expect(Object.keys(SECTIONS)).toEqual([...SECTIONS_DOSSIER_STUDIO05]);
    expect(SECTIONS_DOSSIER_STUDIO05).not.toContain("limites");
  });

  it("aucun de ces écrans n'écrit, ne lit le réseau ni ne garde quoi que ce soit", () => {
    for (const f of ["aide-etude.tsx", "illustrations-etude.tsx", "roles-donnees.tsx", "sections-dossier.tsx", "schemas-familles.tsx", "Fenetre.tsx", "planches-ui.ts"]) {
      expect(readFileSync(new URL(`./${f}`, import.meta.url), "utf8"), f).not.toMatch(/\b(?:fetch|apiRequest|localStorage|sessionStorage|indexedDB|useQuery)\b|\/projects/);
    }
  });
});
