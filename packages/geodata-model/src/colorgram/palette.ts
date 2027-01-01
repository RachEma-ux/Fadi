import { COLORGRAM_MOODS, COLORGRAM_ROLES, type ColorEntry, type ColorgramEdit, type ColorId, type Hex, type Mood, type MoodParameters, type PaletteV1, type ValidationColorgram } from "./types.js";
import { avecRoleEau, COLORGRAM_DEFAULT_PROFILE, rolesFrom } from "./resolveur.js";
import { generateColorgramHex } from "./ambiances.js";

export const invalid = (path: string): ValidationColorgram<never> => ({ ok: false, path });
export const valid = <T>(value: T): ValidationColorgram<T> => ({ ok: true, value });
export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const isId = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 100 && value.trim().length > 0;
export const isMood = (value: unknown): value is Mood => typeof value === "string" && COLORGRAM_MOODS.some(mood => mood === value);
export const isHex = (value: unknown): value is Hex =>
  typeof value === "string" && value.length === 7 && /^#[0-9A-F]{6}$/.test(value);

export function normalizeColorgramHex(value: string): Hex | null {
  if (typeof value !== "string") return null;
  const upper = value.toUpperCase();
  return isHex(upper) ? upper : null;
}

const isParameters = (value: MoodParameters): boolean =>
  record(value) && [value.hue, value.saturation, value.lightness].every(n => typeof n === "number" && Number.isFinite(n));

/** Source de hasard contrôlée : une valeur non finie rend la génération invalide au lieu de produire un HEX corrompu. */
function tirage(random: () => number): { readonly next: () => number; readonly ok: () => boolean } {
  let ok = typeof random === "function";
  return {
    next: () => {
      const value = ok ? random() : Number.NaN;
      if (typeof value !== "number" || !Number.isFinite(value)) { ok = false; return 0; }
      return value;
    },
    ok: () => ok,
  };
}

export function validatePalette(value: unknown): ValidationColorgram<PaletteV1> {
  if (!record(value) || value["schemaVersion"] !== 1) return invalid("schemaVersion");
  if (!isMood(value["mood"])) return invalid("mood");
  if (!Array.isArray(value["colors"]) || value["colors"].length < 2 || value["colors"].length > 10) return invalid("colors");
  const colors: ColorEntry[] = [];
  const ids = new Set<ColorId>();
  for (const [index, color] of value["colors"].entries()) {
    if (!record(color) || !isId(color["id"]) || ids.has(color["id"]) || !isHex(color["hex"]) || typeof color["locked"] !== "boolean") {
      return invalid(`colors[${index}]`);
    }
    ids.add(color["id"]);
    colors.push({ id: color["id"], hex: color["hex"], locked: color["locked"] });
  }
  if (!record(value["bindings"])) return invalid("bindings");
  // Palette d'avant le rôle Eau : le rôle est non affecté (défaut natif).
  const bindings = avecRoleEau(value["bindings"], null);
  if (Object.keys(bindings).length !== COLORGRAM_ROLES.length) return invalid("bindings");
  for (const role of COLORGRAM_ROLES) {
    const id = bindings[role];
    if (!Object.hasOwn(bindings, role) || (id !== null && (!isId(id) || !ids.has(id)))) return invalid(`bindings.${role}`);
  }
  return valid({ schemaVersion: 1, colors, mood: value["mood"], bindings: rolesFrom(role => bindings[role] as ColorId | null) });
}

export function originalColorgramPalette(): PaletteV1 {
  return {
    schemaVersion: 1,
    mood: "Auto",
    colors: COLORGRAM_ROLES.map(role => ({ id: `c-${role}`, hex: COLORGRAM_DEFAULT_PROFILE.roles[role], locked: false })),
    bindings: rolesFrom(role => `c-${role}`),
  };
}

function replacePalette(current: PaletteV1, incoming: PaletteV1, newId: () => ColorId): PaletteV1 {
  if (!current.colors.some(color => color.locked)) return incoming;
  let index = 0;
  const colors = current.colors.map(color => {
    if (color.locked || index >= incoming.colors.length) return color;
    return { ...color, hex: incoming.colors[index++]!.hex };
  });
  while (index < incoming.colors.length && colors.length < 10) {
    colors.push({ id: newId(), hex: incoming.colors[index++]!.hex, locked: false });
  }
  return { ...current, colors, mood: incoming.mood };
}

/**
 * Applique une commande d'édition. Le résultat est toujours revalidé : une commande ne peut produire
 * qu'une palette réhydratable (ambiance connue, verrou booléen, HEX canonique, IDs uniques, liaisons existantes).
 */
export function editColorgramPalette(palette: PaletteV1, edit: ColorgramEdit): ValidationColorgram<PaletteV1> {
  if (!record(edit)) return invalid("edit");
  if ((edit.type === "generer" || edit.type === "melanger" || edit.type === "ajouter") && !isParameters(edit.parameters)) return invalid("parameters");
  const result = applyEdit(palette, edit);
  if (!result.ok) return result;
  if (result.value === palette) return validatePalette(palette).ok ? result : invalid("palette");
  return validatePalette(result.value);
}

function applyEdit(palette: PaletteV1, edit: ColorgramEdit): ValidationColorgram<PaletteV1> {
  const update = (id: ColorId, change: (color: ColorEntry, index: number) => ColorEntry, allowLocked = false) =>
    palette.colors.map((color, index) => color.id === id && (allowLocked || !color.locked) ? change(color, index) : color);
  switch (edit.type) {
    case "modifier": {
      const hex = normalizeColorgramHex(edit.hex);
      return hex === null ? invalid("hex") : valid({ ...palette, colors: update(edit.id, color => ({ ...color, hex })) });
    }
    case "verrouiller":
      return valid({ ...palette, colors: update(edit.id, color => ({ ...color, locked: edit.locked }), true) });
    case "choisirAmbiance":
      return valid({ ...palette, mood: edit.mood });
    case "affecter":
      return valid({ ...palette, bindings: { ...palette.bindings, [edit.role]: edit.id } });
    case "generer": {
      const hasard = tirage(edit.random);
      const colors = palette.colors.map((color, index) => color.locked ? color : { ...color, hex: generateColorgramHex(edit.parameters, index, hasard.next) });
      return hasard.ok() ? valid({ ...palette, colors }) : invalid("random");
    }
    case "melanger": {
      const hasard = tirage(edit.random);
      const colors = update(edit.id, (color, index) => ({ ...color, hex: generateColorgramHex(edit.parameters, index, hasard.next) }));
      return hasard.ok() ? valid({ ...palette, colors }) : invalid("random");
    }
    case "ajouter": {
      if (palette.colors.length >= 10) return valid(palette);
      const hasard = tirage(edit.random);
      const hex = generateColorgramHex(edit.parameters, palette.colors.length, hasard.next);
      return hasard.ok() ? valid({ ...palette, colors: [...palette.colors, { id: edit.id, locked: false, hex }] }) : invalid("random");
    }
    case "supprimer":
      if (palette.colors.length <= 2 || !palette.colors.some(color => color.id === edit.id && !color.locked)) return valid(palette);
      return valid({
        ...palette,
        colors: palette.colors.filter(color => color.id !== edit.id),
        bindings: rolesFrom(role => palette.bindings[role] === edit.id ? null : palette.bindings[role]),
      });
    case "charger": {
      const incoming = validatePalette(edit.palette);
      return incoming.ok ? valid(replacePalette(palette, incoming.value, edit.newId)) : invalid(`palette.${incoming.path}`);
    }
    case "origine": {
      const { couleursOrigine } = edit;
      if (couleursOrigine !== undefined && !record(couleursOrigine)) return invalid("couleursOrigine");
      const surcharges = { ...couleursOrigine };
      if (Object.entries(surcharges).some(
        ([role, hex]) => !Object.hasOwn(COLORGRAM_DEFAULT_PROFILE.roles, role) || !isHex(hex),
      )) return invalid("couleursOrigine");

      const original = originalColorgramPalette();
      const roles = { ...COLORGRAM_DEFAULT_PROFILE.roles, ...surcharges };
      const byId = new Map(COLORGRAM_ROLES.map(role => [original.bindings[role], roles[role]]));
      if (!palette.colors.some(color => color.locked)) return valid({
        ...original,
        colors: original.colors.map(color => ({ ...color, hex: byId.get(color.id) ?? color.hex })),
      });

      // Une couleur d'origine explicite suit le premier rôle lié à la case. Sinon, on restaure par ID natif,
      // puis par rôle. Une couleur sans origine ni rôle reste telle quelle.
      const roleOf = (id: ColorId) => COLORGRAM_ROLES.find(role => palette.bindings[role] === id);
      return valid({
        ...palette,
        mood: original.mood,
        colors: palette.colors.map(color => {
          if (color.locked) return color;
          const role = roleOf(color.id);
          const explicite = role === undefined ? undefined : surcharges[role];
          const hex = explicite ?? byId.get(color.id) ?? (role === undefined ? undefined : roles[role]);
          return hex === undefined ? color : { ...color, hex };
        }),
      });
    }
    default:
      return invalid("edit.type");
  }
}
