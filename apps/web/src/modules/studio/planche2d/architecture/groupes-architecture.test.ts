import { describe, expect, it } from "vitest";
import type { StudioArchitectureItem } from "@parcours/atelier-model";
import dictionnaire from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { decompteGroupe, groupesArchitecture } from "./groupes-architecture";

const objet = (id: string, type: StudioArchitectureItem["type"]) => ({ id, type }) as StudioArchitectureItem;

describe("liste d'architecture", () => {
  it("groupe par nature présente, dans l'ordre d'un plan ; une nature absente n'est pas annoncée", () => {
    const g = groupesArchitecture({ architecture: [objet("d", "slab"), objet("a", "wall"), objet("o", "opening"), objet("b", "wall")] });
    expect(g.map((x) => [x.titre, x.objets.map((o) => o.id)])).toEqual([["Murs", ["a", "b"]], ["Ouvertures", ["o"]], ["Dalles", ["d"]]]);
    expect(g.map(decompteGroupe)).toEqual(["2 murs", "1 ouverture", "1 dalle"]);
    expect(groupesArchitecture({})).toEqual([]);
    // Un ouvrage se range avec les autres ; une forme sans fiche n'en est pas un.
    const o = groupesArchitecture({ subdivisions: [{ id: "v", ouvrage: { nom: "Volée" } }, { id: "f" }] } as never);
    expect(o.map((x) => [x.titre, x.objets.map((y) => y.id), decompteGroupe(x)])).toEqual([["Ouvrages", ["v"], "1 ouvrage"]]);
  });

  it("une échelle d'accès n'est jamais dite « escalier », en français comme en anglais", () => {
    const [g] = groupesArchitecture({ architecture: [objet("e", "ladder"), objet("f", "ladder")] });
    const t = new Traducteur(dictionnaire);
    expect([g!.titre, decompteGroupe(g!)]).toEqual(["Échelles d’accès", "2 échelles d’accès"]);
    expect([t.traduire(g!.titre), t.traduire(decompteGroupe(g!))]).toEqual(["Access ladders", "2 ladders"]);
  });

  it("chaque titre et chaque décompte se lit en anglais", () => {
    const t = new Traducteur(dictionnaire);
    for (const n of [1, 1234]) for (const type of ["wall", "opening", "ladder", "column", "beam", "slab"] as const) {
      const [g] = groupesArchitecture({ architecture: Array.from({ length: n }, (_, i) => objet(`${type}${i}`, type)) });
      expect(t.traduire(g!.titre), type).not.toBe(g!.titre);
      expect(t.traduire(decompteGroupe(g!)), type).toMatch(n === 1 ? /^1 [a-z ]+$/ : /^1,234 [a-z ]+$/);
      expect(t.traduire(decompteGroupe(g!)), type).not.toMatch(/mur|ouverture|poteau|poutre|dalle/);
    }
  });
});
