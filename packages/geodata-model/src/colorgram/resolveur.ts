import { COLORGRAM_ROLES, type NativeColorProfile, type PaletteV1, type Role, type StyleApplique } from "./types.js";

export const COLORGRAM_DEFAULT_PROFILE: NativeColorProfile = Object.freeze({
  id: "geodata-native",
  version: "1",
  roles: Object.freeze({
    ground: "#F3F4F1", vegetation: "#D4DACE", roads: "#FFFFFF",
    buildings: "#E6E6E6", studyBoundary: "#3A3F45",
  }),
});

export function rolesFrom<T>(get: (role: Role) => T): Record<Role, T> {
  return Object.fromEntries(COLORGRAM_ROLES.map(role => [role, get(role)])) as Record<Role, T>;
}

export function resolvePalette(palette: PaletteV1, profile = COLORGRAM_DEFAULT_PROFILE): StyleApplique {
  const colors = new Map(palette.colors.map(color => [color.id, color.hex]));
  const roles = rolesFrom(role => colors.get(palette.bindings[role] ?? "") ?? profile.roles[role]);
  // Identité du style rendu, stable entre sessions et indépendante des réglages du brouillon.
  const styleRevision = JSON.stringify([profile.id, profile.version, ...COLORGRAM_ROLES.map(role => roles[role])]);
  return { schemaVersion: 1, styleRevision, roles, defaultProfileId: profile.id, defaultProfileVersion: profile.version };
}
