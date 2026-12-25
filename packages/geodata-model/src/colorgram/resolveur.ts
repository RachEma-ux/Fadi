import { COLORGRAM_ROLES, type NativeColorProfile, type PaletteV1, type Role, type StyleApplique } from "./types.js";

export const COLORGRAM_DEFAULT_PROFILE: NativeColorProfile = Object.freeze({
  id: "geodata-native",
  version: "1",
  roles: Object.freeze({
    ground: "#F3F4F1", vegetation: "#D4DACE", roads: "#FFFFFF",
    buildings: "#E6E6E6", studyBoundary: "#3A3F45", water: "#B5D3D6",
  }),
});

/** Style ou palette écrits avant le rôle Eau : la clé absente (et elle seule) reçoit `eau`, sans rien changer d'autre. */
export function avecRoleEau(valeurs: Record<string, unknown>, eau: unknown): Record<string, unknown> {
  return Object.hasOwn(valeurs, "water") ? valeurs : { ...valeurs, water: eau };
}

export function rolesFrom<T>(get: (role: Role) => T): Record<Role, T> {
  return Object.fromEntries(COLORGRAM_ROLES.map(role => [role, get(role)])) as Record<Role, T>;
}

export function resolvePalette(palette: PaletteV1, profile = COLORGRAM_DEFAULT_PROFILE): StyleApplique {
  const colors = new Map(palette.colors.map(color => [color.id, color.hex]));
  const roles = rolesFrom(role => colors.get(palette.bindings[role] ?? "") ?? profile.roles[role]);
  // Identité du style rendu, stable entre sessions et indépendante des réglages du brouillon.
  // L'eau n'y entre que si elle s'écarte du profil natif : un style résolu avant ce rôle garde la même identité.
  const styleRevision = JSON.stringify([profile.id, profile.version, ...COLORGRAM_ROLES.filter(role => role !== "water").map(role => roles[role]),
    ...(roles.water === profile.roles.water ? [] : [roles.water])]);
  return { schemaVersion: 1, styleRevision, roles, defaultProfileId: profile.id, defaultProfileVersion: profile.version };
}
