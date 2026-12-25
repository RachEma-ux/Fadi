import { COLORGRAM_ROLES, type ColorgramEdit, type ColorgramHistoryEntry, type Hex, type SessionColorgram, type PaletteV1, type ValidationColorgram } from "./types.js";
import { avecRoleEau, COLORGRAM_DEFAULT_PROFILE, resolvePalette, rolesFrom } from "./resolveur.js";
import { editColorgramPalette, invalid, isHex, isId, originalColorgramPalette, record, valid, validatePalette } from "./palette.js";

export const COLORGRAM_HISTORY_LIMIT = 80;

function samePalette(a: PaletteV1, b: PaletteV1): boolean {
  return a.mood === b.mood && a.colors.length === b.colors.length
    && a.colors.every((color, index) => {
      const other = b.colors[index]!;
      return color.id === other.id && color.hex === other.hex && color.locked === other.locked;
    })
    && COLORGRAM_ROLES.every(role => a.bindings[role] === b.bindings[role]);
}

type HistoryMetadata = Omit<ColorgramHistoryEntry, "snapshot">;

/** Longueur maximale des textes libres d'une session (horodatage, libellé d'action, révision de carte). */
export const COLORGRAM_TEXT_LIMIT = 200;
const isText = (value: unknown): value is string => typeof value === "string" && value.length <= COLORGRAM_TEXT_LIMIT;
const isMetadata = (value: unknown): value is Record<string, unknown> & HistoryMetadata =>
  record(value) && isId(value["id"]) && isText(value["at"]) && isText(value["action"]);

/**
 * Session initiale : brouillon = appliqué = palette d'origine. Lève une RangeError si `mapId`, `baseMapRevision`
 * ou les métadonnées ne pourraient pas être réhydratées par `validateColorgramSession`.
 */
export function createColorgramSession(mapId: string, baseMapRevision: string, initial: HistoryMetadata): SessionColorgram {
  if (!isId(mapId) || !isText(baseMapRevision) || !isMetadata(initial)) throw new RangeError("session Colorgram : identifiant de carte, révision ou métadonnées invalides");
  const palette = originalColorgramPalette();
  return {
    schemaVersion: 1, mapId, baseMapRevision, draft: palette, applied: palette,
    appliedStyle: resolvePalette(palette), history: [{ id: initial.id, at: initial.at, action: initial.action, snapshot: palette }], cursor: 0,
  };
}

/**
 * Transaction d'édition du brouillon : l'appliqué ne change pas. Une édition sans effet ne crée aucune entrée
 * et conserve le redo ; une édition effective après Annuler supprime le redo et borne l'historique à 80 instantanés.
 */
export function editColorgramSession(session: SessionColorgram, edit: ColorgramEdit, metadata: HistoryMetadata): ValidationColorgram<SessionColorgram> {
  if (!isMetadata(metadata)) return invalid("metadata");
  const draft = editColorgramPalette(session.draft, edit);
  if (!draft.ok) return draft;
  if (samePalette(draft.value, session.draft)) return valid(session);
  const retained = session.history.slice(0, session.cursor + 1).slice(1 - COLORGRAM_HISTORY_LIMIT);
  const history = [...retained, { id: metadata.id, at: metadata.at, action: metadata.action, snapshot: draft.value }];
  return valid({ ...session, draft: draft.value, history, cursor: history.length - 1 });
}

function moveColorgramHistory(session: SessionColorgram, direction: -1 | 1): SessionColorgram {
  const cursor = session.cursor + direction;
  const entry = session.history[cursor];
  return entry ? { ...session, cursor, draft: entry.snapshot } : session;
}

export const annuler = (session: SessionColorgram): SessionColorgram => moveColorgramHistory(session, -1);
export const retablir = (session: SessionColorgram): SessionColorgram => moveColorgramHistory(session, 1);

export function appliquer(session: SessionColorgram, profile = COLORGRAM_DEFAULT_PROFILE): SessionColorgram {
  return { ...session, applied: session.draft, appliedStyle: resolvePalette(session.draft, profile) };
}

/** « Rétablir les couleurs natives » : la palette appliquée redevient l'origine (rien à peindre) ; le brouillon et l'historique sont gardés. */
export function retirerApplique(session: SessionColorgram, profile = COLORGRAM_DEFAULT_PROFILE): SessionColorgram {
  const origine = originalColorgramPalette();
  return { ...session, applied: origine, appliedStyle: resolvePalette(origine, profile) };
}

/** Réhydrate un instantané JSON en conservant exactement le style appliqué et le curseur. */
export function validateColorgramSession(value: unknown): ValidationColorgram<SessionColorgram> {
  if (!record(value) || value["schemaVersion"] !== 1) return invalid("schemaVersion");
  if (!isId(value["mapId"]) || !isText(value["baseMapRevision"])) return invalid("map");
  const draft = validatePalette(value["draft"]);
  if (!draft.ok) return invalid(`draft.${draft.path}`);
  const applied = validatePalette(value["applied"]);
  if (!applied.ok) return invalid(`applied.${applied.path}`);
  const style = value["appliedStyle"];
  if (!record(style) || style["schemaVersion"] !== 1 || !isId(style["defaultProfileId"]) || !isId(style["defaultProfileVersion"])
      || !record(style["roles"])) return invalid("appliedStyle");
  // Session d'avant le rôle Eau : son style applique la couleur native de l'eau.
  const storedRoles = avecRoleEau(style["roles"], COLORGRAM_DEFAULT_PROFILE.roles.water);
  if (Object.keys(storedRoles).length !== COLORGRAM_ROLES.length) return invalid("appliedStyle");
  if (!COLORGRAM_ROLES.every(role => Object.hasOwn(storedRoles, role) && isHex(storedRoles[role]))) return invalid("appliedStyle.roles");
  const profile = { id: style["defaultProfileId"], version: style["defaultProfileVersion"], roles: rolesFrom(role => storedRoles[role] as Hex) };
  const known = profile.id === COLORGRAM_DEFAULT_PROFILE.id && profile.version === COLORGRAM_DEFAULT_PROFILE.version;
  const appliedStyle = resolvePalette(applied.value, known ? COLORGRAM_DEFAULT_PROFILE : profile);
  if (style["styleRevision"] !== appliedStyle.styleRevision || !COLORGRAM_ROLES.every(role => appliedStyle.roles[role] === storedRoles[role])) {
    return invalid("appliedStyle");
  }
  if (!Array.isArray(value["history"]) || value["history"].length === 0 || value["history"].length > COLORGRAM_HISTORY_LIMIT) return invalid("history");
  const history: ColorgramHistoryEntry[] = [];
  for (const [index, entry] of value["history"].entries()) {
    if (!isMetadata(entry)) return invalid(`history[${index}]`);
    const snapshot = validatePalette(entry["snapshot"]);
    if (!snapshot.ok) return invalid(`history[${index}].snapshot.${snapshot.path}`);
    history.push({ id: entry["id"], at: entry["at"], action: entry["action"], snapshot: snapshot.value });
  }
  const cursor = value["cursor"];
  if (typeof cursor !== "number" || !Number.isInteger(cursor) || cursor < 0 || cursor >= history.length
      || !samePalette(draft.value, history[cursor]!.snapshot)) return invalid("cursor");
  return valid({
    schemaVersion: 1, mapId: value["mapId"], baseMapRevision: value["baseMapRevision"], draft: history[cursor]!.snapshot,
    applied: applied.value, appliedStyle, history, cursor,
  });
}
