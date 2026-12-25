import { describe, expect, it } from "vitest";
import {
  COLORGRAM_DEFAULT_PROFILE, COLORGRAM_MOODS, appliquer, colorgramShades,
  createColorgramSession, editColorgramPalette, editColorgramSession, generateColorgramHex,
  annuler, retablir, originalColorgramPalette, resolvePalette, validateColorgramSession, validatePalette,
  type ColorgramEdit, type SessionColorgram, type PaletteV1,
} from "./index.js";

const metadata = (n: number) => ({ id: `h-${n}`, at: "2026-12-05T00:00:00Z", action: "test" });
const initial = () => createColorgramSession("map", "1", metadata(0));
const parameters = { hue: 232, saturation: 42, lightness: 32 };
const random = () => 0.25;

function edit(session: SessionColorgram, command: ColorgramEdit, n = session.history.length): SessionColorgram {
  const result = editColorgramSession(session, command, metadata(n));
  if (!result.ok) throw new Error(result.path);
  return result.value;
}

describe("Colorgram", () => {
  it("valide les formats, IDs, versions, liaisons et bornes", () => {
    const palette = originalColorgramPalette();
    expect(validatePalette(palette)).toEqual({ ok: true, value: palette });
    for (const invalid of [
      { ...palette, schemaVersion: 2 },
      { ...palette, mood: "toString" },
      { ...palette, colors: palette.colors.slice(0, 1) },
      { ...palette, colors: Array(11).fill(palette.colors[0]) },
      { ...palette, colors: [palette.colors[0], palette.colors[0]] },
      { ...palette, colors: [{ ...palette.colors[0], hex: "#abcdef" }, ...palette.colors.slice(1)] },
      { ...palette, colors: [{ ...palette.colors[0], locked: 1 }, ...palette.colors.slice(1)] },
      { ...palette, bindings: { ...palette.bindings, ground: "unknown" } },
      { ...palette, bindings: { ...palette.bindings, neige: null } },
    ]) expect(validatePalette(invalid).ok).toBe(false);
    expect(edit(initial(), { type: "modifier", id: "c-ground", hex: "#abcdef" }).draft.colors[0]?.hex).toBe("#ABCDEF");
  });

  it("expose 23 IDs d’ambiance et génère depuis des paramètres fournis", () => {
    expect(new Set(COLORGRAM_MOODS).size).toBe(23);
    const hex = generateColorgramHex(parameters, 0, random);
    expect(hex).toMatch(/^#[0-9A-F]{6}$/);
    expect(generateColorgramHex(parameters, 0, random)).toBe(hex);
    const shades = colorgramShades("#12CDEF");
    expect(shades).toHaveLength(11);
    expect(shades[5]).toBe("#12CDEF");
  });

  it("conserve les verrous, IDs, positions et liaisons en édition", () => {
    const session = edit(initial(), { type: "verrouiller", id: "c-vegetation", locked: true });
    const incoming = edit(initial(), { type: "choisirAmbiance", mood: "Night" }).draft;
    for (const command of [
      { type: "generer", parameters, random },
      { type: "melanger", id: "c-vegetation", parameters, random },
      { type: "modifier", id: "c-vegetation", hex: "#000000" },
      { type: "supprimer", id: "c-vegetation" },
      { type: "charger", palette: incoming, newId: () => "new" },
      { type: "origine" },
    ] satisfies ColorgramEdit[]) {
      const updated = edit(session, command);
      expect(updated.draft.colors[1]).toEqual(session.draft.colors[1]);
      expect(updated.draft.bindings).toEqual(session.draft.bindings);
      expect(updated.applied).toBe(session.applied);
    }
    const shuffled = edit(session, { type: "melanger", id: "c-roads", parameters, random });
    expect(shuffled.draft.colors.filter(color => color.id !== "c-roads"))
      .toEqual(session.draft.colors.filter(color => color.id !== "c-roads"));
  });

  it("remplit les places libres avant d’ajouter des couleurs et refuse un ID en collision", () => {
    const locked = edit(initial(), { type: "verrouiller", id: "c-ground", locked: true });
    const incoming = initial().draft;
    const loaded = edit(locked, { type: "charger", palette: incoming, newId: () => "added" });
    expect(loaded.draft.colors).toHaveLength(7);
    expect(loaded.draft.colors[0]).toEqual(locked.draft.colors[0]);
    expect(loaded.draft.colors[1]?.hex).toBe(incoming.colors[0]?.hex);
    expect(loaded.draft.colors[6]?.id).toBe("added");
    expect(loaded.draft.bindings).toEqual(locked.draft.bindings);
    expect(editColorgramPalette(locked.draft, { type: "charger", palette: incoming, newId: () => "c-ground" }).ok).toBe(false);
  });

  it("n’utilise aucun hasard et ne crée aucune révision quand tout est verrouillé", () => {
    let session = initial();
    for (const color of session.draft.colors) {
      session = edit(session, { type: "verrouiller", id: color.id, locked: true });
    }
    const never = () => { throw new Error("appel inattendu"); };
    expect(edit(session, { type: "generer", parameters, random: never })).toBe(session);
    expect(edit(session, { type: "melanger", id: "c-roads", parameters, random: never })).toBe(session);
  });

  it("charge une palette personnelle avec ses verrous en l’absence de verrou local", () => {
    const saved = edit(initial(), { type: "verrouiller", id: "c-roads", locked: true }).draft;
    expect(edit(initial(), { type: "charger", palette: saved, newId: () => "unused" }).draft).toEqual(saved);
  });

  it("résout les rôles par ID, y compris les assignations partagées et les défauts", () => {
    let session = edit(initial(), { type: "modifier", id: "c-studyBoundary", hex: "#F01020" });
    session = edit(session, { type: "affecter", role: "roads", id: "c-studyBoundary" });
    session = edit(session, { type: "supprimer", id: "c-vegetation" });
    expect(resolvePalette(session.draft).roles).toEqual({
      ...COLORGRAM_DEFAULT_PROFILE.roles, roads: "#F01020", studyBoundary: "#F01020",
    });
    session = edit(session, { type: "supprimer", id: "c-studyBoundary" });
    session = edit(session, { type: "supprimer", id: "c-buildings" });
    session = edit(session, { type: "supprimer", id: "c-water" });
    expect(session.draft.colors).toHaveLength(2);
    expect(session.draft.bindings.ground).toBe("c-ground");
    expect(session.draft.bindings.studyBoundary).toBeNull();
    expect(session.draft.bindings.roads).toBeNull();
    expect(resolvePalette(session.draft).roles).toEqual(COLORGRAM_DEFAULT_PROFILE.roles);
    expect(edit(session, { type: "supprimer", id: "c-ground" })).toBe(session);
  });

  it("borne l’ajout à dix et refuse les identifiants dupliqués", () => {
    let session = initial();
    expect(editColorgramPalette(session.draft, { type: "ajouter", id: "c-ground", parameters, random }).ok).toBe(false);
    for (let index = 5; index < 10; index++) session = edit(session, { type: "ajouter", id: `new-${index}`, parameters, random });
    expect(session.draft.colors).toHaveLength(10);
    expect(edit(session, { type: "ajouter", id: "extra", parameters, random })).toBe(session);
  });

  it("restaure les verrous et tronque redo seulement après une édition effective", () => {
    const locked = edit(initial(), { type: "verrouiller", id: "c-ground", locked: true });
    const undone = annuler(locked);
    expect(undone.draft.colors[0]?.locked).toBe(false);
    expect(retablir(undone).draft.colors[0]?.locked).toBe(true);
    expect(edit(undone, { type: "verrouiller", id: "c-ground", locked: false })).toBe(undone);
    const updated = edit(undone, { type: "modifier", id: "c-ground", hex: "#123456" });
    expect(retablir(updated)).toBe(updated);
    expect(annuler(updated).draft).toEqual(initial().draft);
  });

  it("réhydrate la session complète et préserve l’appliqué pendant undo et redo", () => {
    const dirty = edit(initial(), { type: "modifier", id: "c-ground", hex: "#012ABC" });
    expect(dirty.appliedStyle.roles.ground).toBe("#F3F4F1");
    const applied = appliquer(dirty);
    expect(applied.appliedStyle.roles.ground).toBe("#012ABC");
    const locked = edit(applied, { type: "verrouiller", id: "c-ground", locked: true });
    const undone = annuler(locked);
    const json: unknown = JSON.parse(JSON.stringify(undone));
    const hydrated = validateColorgramSession(json);
    expect(hydrated).toEqual({ ok: true, value: undone });
    if (!hydrated.ok) throw new Error(hydrated.path);
    expect(retablir(hydrated.value).draft.colors[0]?.locked).toBe(true);
    expect(validateColorgramSession({ ...undone, cursor: 0 }).ok).toBe(false);
    expect(validateColorgramSession({ ...undone, appliedStyle: { ...undone.appliedStyle, styleRevision: "wrong" } }).ok).toBe(false);
  });

  it("garde les 80 derniers snapshots et ne change pas la révision pour un verrou", () => {
    let session = initial();
    for (let index = 1; index <= 90; index++) {
      session = edit(session, { type: "verrouiller", id: "c-ground", locked: index % 2 === 1 }, index);
    }
    expect(session.history).toHaveLength(80);
    expect(session.history[0]?.id).toBe("h-11");
    expect(session.cursor).toBe(79);
    expect(appliquer(session).appliedStyle.styleRevision).toBe(initial().appliedStyle.styleRevision);
  });

  it("applique le défaut du contour à quatre couleurs et réhydrate un profil versionné", () => {
    const palette: PaletteV1 = edit(initial(), { type: "supprimer", id: "c-studyBoundary" }).draft;
    const profile = { ...COLORGRAM_DEFAULT_PROFILE, version: "2", roles: { ...COLORGRAM_DEFAULT_PROFILE.roles, studyBoundary: "#FF0000" as const } };
    expect(resolvePalette(palette).roles.studyBoundary).toBe("#3A3F45");
    const draft = edit(initial(), { type: "supprimer", id: "c-studyBoundary" });
    const session = appliquer(draft, profile);
    expect(session.appliedStyle.roles.studyBoundary).toBe("#FF0000");
    expect(validateColorgramSession(JSON.parse(JSON.stringify(session)))).toEqual({ ok: true, value: session });
  });
  it("Origine avec verrou après suppression : chaque rôle retrouve sa couleur (relevé CG-D sur #704)", () => {
    const sansVegetation = editColorgramPalette(originalColorgramPalette(), { type: "supprimer", id: "c-vegetation" });
    if (!sansVegetation.ok) throw new Error(sansVegetation.path);
    const verrouille = editColorgramPalette(sansVegetation.value, { type: "verrouiller", id: "c-ground", locked: true });
    if (!verrouille.ok) throw new Error(verrouille.path);
    const origine = editColorgramPalette(verrouille.value, { type: "origine" });
    if (!origine.ok) throw new Error(origine.path);
    const roles = resolvePalette(origine.value).roles;
    expect(roles.roads).toBe(COLORGRAM_DEFAULT_PROFILE.roles.roads);
    expect(roles.buildings).toBe(COLORGRAM_DEFAULT_PROFILE.roles.buildings);
  });
});
