import { describe, expect, it } from "vitest";
import { actualiserPresentation, creerGardeRevision, lirePresentationStudio, presentationStudio, renduColorgram3D, resultat2D } from "./adaptateur.js";
import { originalColorgramPalette } from "./palette.js";
import { resolvePalette } from "./resolveur.js";
import { renduColorgram2D } from "./rendu.js";
import type { PaletteV1, Role } from "./types.js";

const origine = originalColorgramPalette();
const id = (i: number) => origine.colors[i]!.id;
const avec = (bindings: Partial<PaletteV1["bindings"]>): PaletteV1 => ({
  ...origine,
  colors: origine.colors.map((c, i) => (i === 0 ? { ...c, hex: "#123456" } : c)),
  bindings: { ground: null, vegetation: null, roads: null, buildings: null, studyBoundary: null, water: null, ...bindings },
});
/** Une zone d'étude est affichée sur la carte. */
const ZONE: ReadonlySet<Role> = new Set(["studyBoundary"]);
const tout = avec({ ground: id(0), vegetation: id(1), roads: id(2), buildings: id(3), studyBoundary: id(4), water: id(5) });

describe("Colorgram CG-E2 — adaptateur 3D", () => {
  it("applique les rôles affectés aux groupes déclarés par la scène, avec les HEX du résolveur commun", () => {
    const r = renduColorgram3D(tout, { groupes: { ground: ["sol"], buildings: ["volumes-contexte", "volumes-contexte"], studyBoundary: ["zone-projetee"], roads: [] } });
    const style = resolvePalette(tout);
    expect(r.materiaux).toEqual([
      { role: "ground", groupe: "sol", couleur: style.roles.ground },
      { role: "buildings", groupe: "volumes-contexte", couleur: style.roles.buildings },
      { role: "studyBoundary", groupe: "zone-projetee", couleur: style.roles.studyBoundary },
    ]);
    expect(r.resultat).toEqual({
      styleRevision: style.styleRevision, appliedRoles: ["ground", "buildings", "studyBoundary"],
      skipped: [{ role: "vegetation", reason: "UNSUPPORTED" }, { role: "roads", reason: "NO_GEOMETRY" }, { role: "water", reason: "UNSUPPORTED" }],
    });
  });

  it("rôles protégés jamais recolorés ; rôle libre et palette d'origine : rien n'est appliqué", () => {
    const r = renduColorgram3D(tout, { groupes: { ground: ["sol"] }, proteges: ["ground"] });
    expect(r.materiaux).toEqual([]);
    expect(r.resultat.skipped[0]).toEqual({ role: "ground", reason: "PROTECTED" });
    expect(renduColorgram3D(avec({ buildings: id(3) }), { groupes: { ground: ["sol"], buildings: ["v"] } }).materiaux.map((m) => m.role)).toEqual(["buildings"]);
    expect(renduColorgram3D(origine, { groupes: { ground: ["sol"] } })).toEqual({ materiaux: [], groupesIgnores: [], resultat: { styleRevision: resolvePalette(origine).styleRevision, appliedRoles: [], skipped: [] } });
  });

  it("parité 2D / 3D : même révision de style et mêmes couleurs pour un rôle rendu des deux côtés", () => {
    const p = avec({ studyBoundary: id(4), ground: id(0) });
    const r2 = resultat2D(p, "neutre", ZONE);
    const r3 = renduColorgram3D(p, { groupes: { ground: ["sol"], studyBoundary: ["zone"] } });
    expect(r2.styleRevision).toBe(r3.resultat.styleRevision);
    expect(r2.appliedRoles).toEqual(["ground", "studyBoundary"]);
    const couleur2D = renduColorgram2D(p, "neutre", ZONE).peintures.find((x) => x.calque === "gd-zones-contour")!.valeur;
    expect(r3.materiaux.find((m) => m.role === "studyBoundary")!.couleur).toBe(couleur2D);
    expect(resultat2D(tout, "image", ZONE)).toMatchObject({ appliedRoles: ["studyBoundary"] });
    expect(resultat2D(tout, "image", ZONE).skipped.map((s) => [s.role, s.reason])).toEqual([["ground", "PROTECTED"], ["vegetation", "PROTECTED"], ["roads", "PROTECTED"], ["buildings", "PROTECTED"], ["water", "PROTECTED"]]);
    expect(resultat2D(tout, "neutre", ZONE).skipped.map((s) => s.reason as string)).toEqual(["UNSUPPORTED", "UNSUPPORTED", "UNSUPPORTED", "UNSUPPORTED"]);
  });

  it("X-131 : un groupe protégé n'est jamais repeint, même réclamé par un autre rôle", () => {
    const parRole = renduColorgram3D(tout, { groupes: { ground: ["texture"], buildings: ["texture", "volumes"] }, proteges: ["ground"] });
    expect(parRole.materiaux.map((m) => [m.role, m.groupe])).toEqual([["buildings", "volumes"]]);
    expect(parRole.groupesIgnores).toEqual([{ role: "buildings", groupe: "texture", reason: "PROTECTED" }]);
    const parGroupe = renduColorgram3D(tout, { groupes: { buildings: ["tuiles-3d"] }, groupesProteges: ["tuiles-3d"] });
    expect(parGroupe.materiaux).toEqual([]);
    expect(parGroupe.resultat.appliedRoles).toEqual([]);
    expect(parGroupe.resultat.skipped).toContainEqual({ role: "buildings", reason: "PROTECTED" });
  });

  it("X-131 : un groupe réclamé par deux rôles garde son matériau natif, même si un seul des deux est affecté", () => {
    const scene = { groupes: { ground: ["sol", "commun"], roads: ["commun"] } };
    const r = renduColorgram3D(tout, scene);
    expect(r.materiaux.map((m) => m.groupe)).toEqual(["sol"]);
    expect(r.groupesIgnores).toEqual([{ role: "ground", groupe: "commun", reason: "CONFLICT" }, { role: "roads", groupe: "commun", reason: "CONFLICT" }]);
    expect(r.resultat.appliedRoles).toEqual(["ground"]);
    expect(r.resultat.skipped).toContainEqual({ role: "roads", reason: "CONFLICT" });
    expect(renduColorgram3D(avec({ ground: id(0) }), scene).materiaux.map((m) => m.groupe)).toEqual(["sol"]);
  });

  it("X-131 : sans zone active, le contour n'est pas dit appliqué en 2D", () => {
    const r = resultat2D(avec({ studyBoundary: id(4) }), "neutre", new Set());
    expect(r.appliedRoles).toEqual([]);
    expect(r.skipped).toEqual([{ role: "studyBoundary", reason: "NO_GEOMETRY" }]);
  });

  it("garde de révision : une réponse tardive n'écrase jamais une demande plus récente", () => {
    const g = creerGardeRevision<string>();
    expect(g.estActuelle(0)).toBe(false);
    const a = g.demander("r1");
    const b = g.demander("r2");
    expect(g.estActuelle(a)).toBe(false);
    expect(g.estActuelle(b)).toBe(true);
    expect(g.derniere()).toBe("r2");
  });
});

describe("Colorgram CG-E2 — présentation Studio", () => {
  const carte = (palette: unknown, revision: number | string = 3) => ({ id: "carte-1", revision, colorgram: palette === null ? null : { palette } });

  it("instantané de la carte enregistrée ; ancienne carte ou style illisible → couleurs natives", () => {
    const p = presentationStudio(carte(tout));
    expect(p).toMatchObject({ schemaVersion: 1, sourceMapId: "carte-1", sourceMapRevision: "3", palette: { ...tout, colors: tout.colors.map((c) => ({ ...c, locked: false })) } });
    expect(p.style).toEqual(resolvePalette(tout));
    for (const natif of [presentationStudio(carte(null)), presentationStudio(carte({ bidon: true }))]) {
      expect(natif.palette).toBeNull();
      expect(natif.style).toEqual(resolvePalette(origine));
    }
    // Aucun brouillon, verrou de session, favori ni historique dans la présentation.
    expect(Object.keys(p).sort()).toEqual(["palette", "schemaVersion", "sourceMapId", "sourceMapRevision", "style"]);
  });

  it("actualiser : seule voie de changement ; même style = même présentation ; autre carte refusée", () => {
    const figee = presentationStudio(carte(tout));
    const meme = actualiserPresentation(figee, carte(tout, 4));
    expect(meme).toEqual({ ok: true, presentation: figee, change: false });
    const autre = avec({ buildings: id(3) });
    const r = actualiserPresentation(figee, carte(autre, 5));
    expect(r.ok && r.change && r.presentation.sourceMapRevision).toBe("5");
    expect(actualiserPresentation(figee, { ...carte(tout), id: "autre" })).toEqual({ ok: false, motif: "autre-carte" });
    // Désaffecter un rôle dont la couleur égale le défaut natif : même révision de style, mais rendu différent.
    const style = resolvePalette(origine);
    const defautBatiments = { ...origine, colors: origine.colors.map((c, i) => (i === 0 ? { ...c, hex: "#123456" as const } : i === 3 ? { ...c, hex: style.roles.buildings } : c)) };
    const avant = { ...defautBatiments, bindings: { ...defautBatiments.bindings, ground: id(0), buildings: id(3) } };
    const apres = { ...avant, bindings: { ...avant.bindings, buildings: null } };
    expect(resolvePalette(avant).styleRevision).toBe(resolvePalette(apres).styleRevision);
    const r2 = actualiserPresentation(presentationStudio(carte(avant)), carte(apres, 6));
    expect(r2.ok && r2.change).toBe(true);
    expect(r2.ok && renduColorgram3D(r2.presentation.palette!, { groupes: { buildings: ["v"] } }).materiaux).toEqual([]);
    // Retour aux couleurs natives : changement, palette nulle.
    const r3 = actualiserPresentation(figee, carte(null, 7));
    expect(r3.ok && r3.change && r3.presentation.palette).toBeNull();
    // Les verrous ne passent pas à Studio.
    const verrouillee = { ...tout, colors: tout.colors.map((c) => ({ ...c, locked: true })) };
    expect(presentationStudio(carte(verrouillee)).palette!.colors.every((c) => !c.locked)).toBe(true);
  });

  it("relecture d'une présentation rangée : reconstruite, un style modifié à la main est refusé", () => {
    const p = presentationStudio(carte(tout));
    expect(lirePresentationStudio(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(lirePresentationStudio({ ...p, style: { ...p.style, styleRevision: "faux" } })).toBeNull();
    expect(lirePresentationStudio({ ...p, palette: { faux: 1 } })).toBeNull();
    const roles: Role[] = ["ground"];
    expect(lirePresentationStudio({ ...p, sourceMapId: "" , roles })).toBeNull();
    expect(lirePresentationStudio(presentationStudio(carte(null)))).toEqual(presentationStudio(carte(null)));
  });
});
