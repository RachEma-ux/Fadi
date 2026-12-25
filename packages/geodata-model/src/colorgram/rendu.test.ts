import { describe, expect, it } from "vitest";
import { originalColorgramPalette } from "./palette.js";
import { renduColorgram2D } from "./rendu.js";
import { appliquer, createColorgramSession, retirerApplique } from "./historique.js";
import type { PaletteV1, Role } from "./types.js";

const avec = (bindings: Partial<PaletteV1["bindings"]>): PaletteV1 => {
  const p = originalColorgramPalette();
  const aucun = { ground: null, vegetation: null, roads: null, buildings: null, studyBoundary: null, water: null };
  return { ...p, bindings: { ...aucun, ...bindings } };
};

/** Une zone d'étude est affichée sur la carte. */
const ZONE: ReadonlySet<Role> = new Set(["studyBoundary"]);

describe("Colorgram CG-E — rendu 2D", () => {
  it("palette d'origine (jamais modifiée ou couleurs natives) : la carte garde son apparence native", () => {
    expect(renduColorgram2D(originalColorgramPalette(), "neutre", ZONE)).toEqual({ peintures: [], nonRendus: [] });
    const verrouillee = { ...originalColorgramPalette(), colors: originalColorgramPalette().colors.map((c) => ({ ...c, locked: true })) };
    expect(renduColorgram2D(verrouillee, "neutre", ZONE).peintures).toEqual([]);
  });
  it("aucun rôle affecté : aucune peinture, la carte garde son apparence native", () => {
    const p = avec({});
    expect(renduColorgram2D(p, "neutre", ZONE)).toEqual({ peintures: [], nonRendus: [] });
  });
  it("sol et contour de zone peints avec la couleur résolue ; rôles du fond signalés, jamais inventés", () => {
    const base = originalColorgramPalette();
    const [a, b, c] = base.colors;
    const p = avec({ ground: a!.id, studyBoundary: b!.id, roads: c!.id });
    const r = renduColorgram2D(p, "neutre", ZONE);
    expect(r.peintures).toEqual([
      { calque: "gd-fond-neutre", propriete: "background-color", valeur: a!.hex },
      { calque: "gd-zones-remplissage", propriete: "fill-color", valeur: b!.hex },
      { calque: "gd-zones-contour", propriete: "line-color", valeur: b!.hex },
      { calque: "gd-zones-points", propriete: "circle-color", valeur: b!.hex },
    ]);
    expect(r.nonRendus).toEqual([{ role: "roads", motif: "aucun-calque" }]);
  });
  it("fond image : le sol n'est plus visible et les couleurs du fournisseur ne sont jamais modifiées", () => {
    const base = originalColorgramPalette();
    const p = avec({ ground: base.colors[0]!.id, vegetation: base.colors[1]!.id });
    const r = renduColorgram2D(p, "image", ZONE);
    expect(r.nonRendus).toEqual([{ role: "ground", motif: "fond-image" }, { role: "vegetation", motif: "fond-image" }]);
    expect(r.peintures).toEqual([]);
    const avecZone = avec({ ground: base.colors[0]!.id, studyBoundary: base.colors[1]!.id });
    expect(renduColorgram2D(avecZone, "image", ZONE).peintures.map(({ calque }) => calque)).toEqual([
      "gd-zones-remplissage", "gd-zones-contour", "gd-zones-points",
    ]);
    expect(renduColorgram2D(p, "neutre", ZONE).peintures).toContainEqual({
      calque: "gd-fond-neutre", propriete: "background-color", valeur: base.colors[0]!.hex,
    });
  });
});

describe("Colorgram CG-E — rôles indisponibles en 2D", () => {
  it("fond neutre : seuls sol et contour sont rendus ; fond image : seul le contour", async () => {
    const { rolesIndisponibles2D } = await import("./rendu.js");
    expect(rolesIndisponibles2D("neutre", ZONE)).toEqual({ vegetation: "UNSUPPORTED", water: "UNSUPPORTED", roads: "UNSUPPORTED", buildings: "UNSUPPORTED" });
    expect(rolesIndisponibles2D("image", ZONE)).toEqual({ ground: "PROTECTED", vegetation: "PROTECTED", water: "PROTECTED", roads: "PROTECTED", buildings: "PROTECTED" });
  });

  it("sans zone d'étude active, le contour n'est ni peint ni dit appliqué, quel que soit le fond", async () => {
    const { rolesIndisponibles2D } = await import("./rendu.js");
    const base = originalColorgramPalette();
    const p = avec({ ground: base.colors[0]!.id, studyBoundary: base.colors[1]!.id });
    expect(renduColorgram2D(p, "neutre", new Set())).toEqual({
      peintures: [{ calque: "gd-fond-neutre", propriete: "background-color", valeur: base.colors[0]!.hex }],
      nonRendus: [{ role: "studyBoundary", motif: "sans-objet" }],
    });
    expect(rolesIndisponibles2D("image", new Set()).studyBoundary).toBe("NO_GEOMETRY");
  });

  it("rétablir les couleurs natives : la session appliquée redevient l'origine, le brouillon est gardé, plus rien n'est peint", () => {
    const peinte = avec({ studyBoundary: originalColorgramPalette().colors[0]!.id });
    const s0 = appliquer({ ...createColorgramSession("carte", "1", { id: "h", at: "2026-12-06T00:00:00Z", action: "initial" }), draft: peinte });
    expect(renduColorgram2D(s0.applied, "neutre", ZONE).peintures.length).toBeGreaterThan(0);
    const s1 = retirerApplique(s0);
    expect(renduColorgram2D(s1.applied, "neutre", ZONE).peintures).toEqual([]);
    expect(s1.draft).toEqual(s0.draft);
    expect(s1.history).toEqual(s0.history);
  });
});
