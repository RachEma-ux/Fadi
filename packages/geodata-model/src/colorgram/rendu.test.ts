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
    expect(r.nonRendus).toEqual([{ role: "roads", motif: "sans-objet" }]);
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
    expect(rolesIndisponibles2D("neutre", ZONE)).toEqual({ vegetation: "NO_GEOMETRY", water: "NO_GEOMETRY", roads: "NO_GEOMETRY", buildings: "NO_GEOMETRY" });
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

describe("GWS-556 : contexte OpenStreetMap peint par rôle", () => {
  const [a, b] = originalColorgramPalette().colors;
  const p = avec({ ground: a!.id, roads: b!.id, buildings: a!.id, vegetation: b!.id, water: a!.id });
  it("chaque rôle présent peint ses calques, tirets compris ; un rôle absent n'est ni peint ni légendé", async () => {
    const { couleursPeintes2D } = await import("./rendu.js");
    const presents = new Set<Role>(["roads", "water"]);
    const r = renduColorgram2D(p, "neutre", presents);
    expect(r.peintures.map((x) => x.calque)).toEqual(["gd-fond-neutre", "gd-osm-voirie", "gd-osm-voirie-non-evaluee", "gd-osm-eau", "gd-osm-eau-cours", "gd-osm-eau-intermittente"]);
    expect(r.nonRendus.map((x) => x.role)).toEqual(["vegetation", "buildings"]);
    // La légende dit exactement ce que la carte peint, une couleur par rôle.
    expect(couleursPeintes2D(p, "neutre", presents)).toEqual({ ground: a!.hex, roads: b!.hex, water: a!.hex });
    expect(couleursPeintes2D(originalColorgramPalette(), "neutre", presents)).toEqual({});
  });
  it("fond image : les objets dessinés par la carte sont peints, jamais ceux du fournisseur", () => {
    const r = renduColorgram2D(p, "image", new Set<Role>(["buildings"]));
    expect(r.peintures).toEqual([{ calque: "gd-osm-bati", propriete: "fill-color", valeur: a!.hex }]);
    expect(r.nonRendus.every((x) => x.motif === "fond-image")).toBe(true);
  });
  it("un calque n'appartient qu'à un rôle", async () => {
    const { CALQUES_COLORGRAM_2D } = await import("./rendu.js");
    const calques = Object.values(CALQUES_COLORGRAM_2D).flat().map((x) => `${x.calque} ${x.propriete}`);
    expect(new Set(calques).size).toBe(calques.length);
  });
});
