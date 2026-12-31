import { describe, expect, it } from "vitest";
import { empriseFeuille } from "@parcours/geodata-model";
import { choixCadrageFeuille } from "./cadrage";

describe("GEO-107 · cadrage proposé dans le volet d’export", () => {
  it("bloque la vue entière hors limite et permet un cadrage plus rapproché", () => {
    const papier = { papier: "A4", orientation: "portrait" } as const;
    const vue = [-25, -1, 25, 1] as const;
    const choix = choixCadrageFeuille(papier, vue, "vue");
    expect(choix.entiere).toBe(30_000_000);
    expect(choix.vueEntiereAdmise).toBe(false);
    expect(choix.cadrage).toBeNull();
    expect(choix.proches.length).toBeGreaterThan(0);
    for (const echelle of choix.proches) {
      const detail = choixCadrageFeuille(papier, vue, String(echelle)).cadrage;
      expect(detail?.echelle).toBe(echelle);
      expect(detail && empriseFeuille(detail)).not.toBeNull();
    }
    expect(choixCadrageFeuille(papier, vue, "999").cadrage).toBeNull();
  });

  it("garde la vue entière par défaut quand son emprise est admise", () => {
    const choix = choixCadrageFeuille({ papier: "A4", orientation: "portrait" }, [6.1, 46.18, 6.13, 46.2], "vue");
    expect(choix.vueEntiereAdmise).toBe(true);
    expect(choix.cadrage?.echelle).toBe(choix.entiere);
  });
});
