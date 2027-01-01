import type { ConfigurationStudio05 } from "@parcours/domain-model";
import {
  annuler, appliquer, COLORGRAM_DEFAULT_PROFILE, COLORGRAM_ROLES, createColorgramSession,
  editColorgramPalette, editColorgramSession, normalizeColorgramHex, retablir, validatePalette,
  type ColorgramHistoryEntry, type Hex, type PaletteV1, type SessionColorgram, type ValidationColorgram,
} from "@parcours/geodata-model";

const ROLES = { Bâti: "buildings", Végétation: "vegetation", Eau: "water", Voirie: "roads" } as const;

export type RolePalettePresentation = keyof typeof ROLES;
export type CouleursPresentation = ConfigurationStudio05["couleurs"];
export type ActionPalettePresentation = Omit<ColorgramHistoryEntry, "snapshot">;

export const couleursInitialesPresentation = {
  Bâti: "#c8c0b4",
  Végétation: "#a1b59a",
  Eau: "#b5d3d6",
  Voirie: "#e5e2db",
} as const satisfies CouleursPresentation;

const couleursOrigineStudio = {
  buildings: normalizeColorgramHex(couleursInitialesPresentation.Bâti)!,
  vegetation: normalizeColorgramHex(couleursInitialesPresentation.Végétation)!,
  water: normalizeColorgramHex(couleursInitialesPresentation.Eau)!,
  roads: normalizeColorgramHex(couleursInitialesPresentation.Voirie)!,
};

const rolesPresentation = Object.keys(ROLES) as RolePalettePresentation[];

/** Des couleurs choisies dans Colorgram ne sont pas encore appliquées à l'étude. */
export const paletteAAppliquer = (session: SessionColorgram, couleurs: CouleursPresentation): boolean =>
  rolesPresentation.some(role => lireCouleurPresentation(session, role).hex !== normalizeColorgramHex(couleurs[role]));

/** Palette de présentation rattachée à l'étude où elle a été choisie (`undefined` : brouillon sans étude). */
export type PaletteEtude = { etude: string | undefined; session: SessionColorgram };

/**
 * L16-5.3 · Une palette choisie dans une étude ne passe pas à une autre : dans une autre étude (ou un brouillon sans
 * étude), la session repart des couleurs de cette étude.
 */
export function paletteDeLEtude(retenue: PaletteEtude, idEtude: string | undefined, nouvelle: () => SessionColorgram): SessionColorgram {
  return retenue.etude === idEtude ? retenue.session : nouvelle();
}

export function creerPalettePresentation(
  idSession: string, revision: string, couleurs: CouleursPresentation, action: ActionPalettePresentation,
): SessionColorgram {
  const session = createColorgramSession(idSession, revision, action);
  let draft = session.draft;
  for (const role of rolesPresentation) {
    const id = draft.bindings[ROLES[role]];
    if (id === null) throw new RangeError(`Colorgram : rôle natif sans couleur (${role})`);
    const edition = editColorgramPalette(draft, { type: "modifier", id, hex: couleurs[role] });
    if (!edition.ok) throw new RangeError(`Colorgram : couleur Studio invalide (${role})`);
    draft = edition.value;
  }
  // La première entrée représente l'instantané Studio déjà ouvert.
  return appliquer({ ...session, draft, history: [{ ...action, snapshot: draft }] });
}

function couleurLiee(session: SessionColorgram, role: RolePalettePresentation) {
  return session.draft.colors.find(couleur => couleur.id === session.draft.bindings[ROLES[role]]);
}

export function lireCouleurPresentation(session: SessionColorgram, role: RolePalettePresentation) {
  const couleur = couleurLiee(session, role);
  return {
    hex: couleur?.hex ?? COLORGRAM_DEFAULT_PROFILE.roles[ROLES[role]],
    verrouillee: couleur?.locked ?? false,
    modifiable: couleur !== undefined && !couleur.locked,
  };
}

export function modifierCouleurPresentation(
  session: SessionColorgram, role: RolePalettePresentation, hex: string, action: ActionPalettePresentation,
): ValidationColorgram<SessionColorgram> {
  const couleur = couleurLiee(session, role);
  return couleur
    ? editColorgramSession(session, { type: "modifier", id: couleur.id, hex }, action)
    : { ok: false, path: "role" };
}

export function verrouillerCouleurPresentation(
  session: SessionColorgram, role: RolePalettePresentation, verrouillee: boolean, action: ActionPalettePresentation,
): ValidationColorgram<SessionColorgram> {
  const couleur = couleurLiee(session, role);
  return couleur
    ? editColorgramSession(session, { type: "verrouiller", id: couleur.id, locked: verrouillee }, action)
    : { ok: false, path: "role" };
}

export function chargerPalettePresentation(
  session: SessionColorgram, palette: unknown, action: ActionPalettePresentation,
): ValidationColorgram<SessionColorgram> {
  const controle = validatePalette(palette);
  if (!controle.ok) return { ok: false, path: `palette.${controle.path}` };
  const occupes = new Set(session.draft.colors.map(couleur => couleur.id));
  let numero = 0;
  function newId() {
    let id: string;
    do {
      id = `c-presentation-${++numero}`;
    } while (occupes.has(id));
    return id;
  }
  return editColorgramSession(session, { type: "charger", palette: avecEauCourante(session, controle.value, newId), newId }, action);
}

/** Palette d'avant le rôle Eau (non affecté) : la couleur d'eau de l'étude est gardée et reste modifiable, s'il y a la place. */
function avecEauCourante(session: SessionColorgram, palette: PaletteV1, newId: () => string): PaletteV1 {
  const eau = couleurLiee(session, "Eau");
  if (palette.bindings.water !== null || !eau || palette.colors.length >= 10) return palette;
  const prises = new Set(palette.colors.map(couleur => couleur.id));
  let id = newId();
  while (prises.has(id)) id = newId();
  return { ...palette, colors: [...palette.colors, { ...eau, id }], bindings: { ...palette.bindings, water: id } };
}

export function reinitialiserPalettePresentation(session: SessionColorgram, action: ActionPalettePresentation) {
  return editColorgramSession(session, { type: "origine", couleursOrigine: couleursOrigineStudio }, action);
}

export { appliquer as appliquerPalettePresentation };

export function projeterCouleursPresentation(session: SessionColorgram, couleurs: CouleursPresentation): CouleursPresentation {
  const resultat = { ...couleurs };
  for (const role of rolesPresentation) {
    const hex: Hex = session.appliedStyle.roles[ROLES[role]];
    if (normalizeColorgramHex(couleurs[role]) !== hex) resultat[role] = hex;
  }
  return resultat;
}

export function deplacerHistoriquePresentation(
  session: SessionColorgram, sens: "annuler" | "retablir",
): SessionColorgram {
  const cible = sens === "annuler" ? annuler(session) : retablir(session);
  if (cible === session) return session;

  // Une marche peut annuler le geste de verrouillage lui-même. Elle ne peut pas
  // déplacer son affectation ni toucher à la couleur d'une case encore verrouillée.
  for (const couleur of session.draft.colors) {
    if (!couleur.locked) continue;
    if (cible.draft.colors.find(entree => entree.id === couleur.id)?.hex !== couleur.hex ||
        COLORGRAM_ROLES.some(role => session.draft.bindings[role] === couleur.id && cible.draft.bindings[role] !== couleur.id)) {
      return session;
    }
  }
  return cible;
}
