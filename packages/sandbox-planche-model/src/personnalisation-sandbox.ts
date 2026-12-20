/**
 * Personnalisation du Sandbox (lot 5, recommandation §2, décisions du maître d'ouvrage du 20 octobre 2026) : profils
 * Standard, Métier et Personnel, favoris, regroupements nommés et choix des outils de la barre gauche — même
 * fonctionnement que le catalogue du 01, sans son code. Les préférences sont enregistrées sur le serveur, par compte
 * (`/sandbox/preferences`) ; ce module en fixe la forme, les valeurs par défaut et la validation, la même pour le
 * navigateur et le serveur. Pur : ni React, ni DOM, ni base.
 *
 * Un identifiant d'entrée s'écrit `<nature>:<id>` (« outil:ligne », « commande:groupe ») : il est vérifié contre le
 * registre, jamais filtré en silence. Rien ici ne touche au dessin : seule la visibilité des outils dans les barres.
 */
import { NUMEROS_MACRO } from "./numeros-macro.js";
import { clesMasquees, validerChoixExtensions, type ChoixExtensions } from "./extensions-sandbox.js";
import { BARRE_GAUCHE_SANDBOX, REGISTRE_SANDBOX, entreeSandbox, type NatureEntree } from "./registre-sandbox.js";
import { validerScripts, type ScriptPersonnel } from "./scripts.js";

/** Profils : Standard (disposition par défaut, lot 4), Métier (listes fournies par Fadi), Personnel (barre choisie). */
export type ProfilSandbox = "standard" | "personnel" | `metier:${string}`;

export interface RegroupementSandbox {
  readonly id: string;
  readonly nom: string;
  /** Entrées du registre, `<nature>:<id>`. */
  readonly entrees: readonly string[];
}

export interface PreferencesSandbox {
  readonly profil: ProfilSandbox;
  /** Outils de la barre gauche du profil Personnel, dans l'ordre choisi (identifiants d'outil). */
  readonly barrePersonnelle: readonly string[];
  /** Entrées favorites (`<nature>:<id>`), dans l'ordre choisi. */
  readonly favoris: readonly string[];
  readonly regroupements: readonly RegroupementSandbox[];
  /**
   * Extensions (25 novembre 2026) : écarts du compte aux défauts de chaque extension (`extensions-sandbox.ts`) ; vide
   * tant que rien n'a été choisi. Champ ajouté au format 1 : un corps ou une ligne qui ne le porte pas vaut « vide ».
   */
  readonly extensions: ChoixExtensions;
  /**
   * « Mes scripts » (extension Scripts, 25 novembre 2026) : scripts personnels du compte (`scripts.ts`). Champ ajouté au
   * format 1 : un corps ou une ligne qui ne le porte pas vaut « aucun script ». Ce n'est pas un réglage d'affichage :
   * « Réinitialiser » les garde.
   */
  readonly scripts: readonly ScriptPersonnel[];
  /**
   * Récentes (famille F20, lot 0, 29 novembre 2026) : derniers outils et commandes lancés (`<nature>:<id>` du registre),
   * le plus récent d'abord, sans doublon, au plus `MAX_RECENTES`. Champ ajouté au format 1 : un corps ou une ligne qui ne
   * le porte pas vaut « aucune ». C'est un historique, pas un choix : « Réinitialiser » les garde.
   */
  readonly recentes: readonly string[];
}

/** Version du format des préférences, enregistrée avec chaque ligne. */
export const FORMAT_PREFERENCES_SANDBOX = "sandbox-preferences/1";
export const MAX_REGROUPEMENTS = 20;
export const MAX_NOM_REGROUPEMENT = 60;
export const MAX_ENTREES = 120;
export const MOTIF_ID_REGROUPEMENT = /^[a-z0-9-]{1,40}$/;
/** Récentes gardées par compte (point 38 de Roch : 8 dans la liste Outils, 4 dans le menu par familles). */
export const MAX_RECENTES = 8;

/** Préférences par défaut : profil Standard, aucun favori, aucun regroupement (« Réinitialiser » y ramène). */
export const PREFERENCES_SANDBOX_DEFAUT: PreferencesSandbox = Object.freeze({
  profil: "standard",
  barrePersonnelle: [],
  favoris: [],
  regroupements: [],
  extensions: {},
  scripts: [],
  recentes: [],
});

export interface ProfilMetier {
  readonly id: `metier:${string}`;
  /** Clé du libellé (le web la traduit) et libellé français de référence. */
  readonly libelle: string;
  readonly barre: readonly string[];
}

/**
 * Profils métier fournis par Fadi : une barre gauche orientée vers un usage, faite d'outils existants du registre. Ce
 * sont des choix d'affichage, pas des données de projet ; un profil inconnu se lit comme le profil Standard.
 */
export const PROFILS_METIER: readonly ProfilMetier[] = Object.freeze([
  {
    id: "metier:bois",
    libelle: "Bois et menuiserie",
    barre: ["selection", "gomme", "ligne", "rectangle", "pousser-tirer", "deplacer", "faire-pivoter", "profile", "profiles-aretes", "onglet", "coupe-profil", "allonger-piece", "aligner-face", "metre", "cotation", "orbite", "panoramique", "zoom-etendu"],
  },
  {
    id: "metier:volumes",
    libelle: "Volumes et solides",
    barre: ["selection", "gomme", "ligne", "rectangle", "cercle", "pousser-tirer", "suivez-moi", "decalage", "epaissir", "union", "soustraction", "intersection", "scinder", "metre", "plan-de-coupe", "orbite", "panoramique", "zoom-etendu"],
  },
]);

/** Barre gauche du profil, **sans** le filtre des extensions : c'est elle qu'une édition de la barre réécrit. */
export function barreDuProfilSandbox(p: PreferencesSandbox): readonly string[] {
  if (p.profil === "personnel") return p.barrePersonnelle.length > 0 ? p.barrePersonnelle : BARRE_GAUCHE_SANDBOX;
  if (p.profil.startsWith("metier:")) return PROFILS_METIER.find((m) => m.id === p.profil)?.barre ?? BARRE_GAUCHE_SANDBOX;
  return BARRE_GAUCHE_SANDBOX;
}

/**
 * Barre gauche effective d'un jeu de préférences (identifiants d'outil, dans l'ordre affiché) : celle du profil, moins
 * les outils d'une extension désactivée (le choix du profil est gardé, ils reviennent avec l'extension).
 */
export function barreGaucheSandbox(p: PreferencesSandbox): readonly string[] {
  const barre = barreDuProfilSandbox(p);
  const masquees = clesMasquees(p.extensions);
  return masquees.size === 0 ? barre : barre.filter((id) => !masquees.has(`outil:${id}`));
}

/** Entrée du registre désignée par `<nature>:<id>`, ou `undefined`. */
export function entreeDeCle(cle: string): ReturnType<typeof entreeSandbox> {
  const i = cle.indexOf(":");
  if (i <= 0) return undefined;
  const nature = cle.slice(0, i) as NatureEntree;
  if (nature !== "outil" && nature !== "commande" && nature !== "panneau") return undefined;
  return entreeSandbox(nature, cle.slice(i + 1));
}

/** Clés de toutes les entrées qui peuvent être favorites ou regroupées : outils et commandes du registre. */
const COMMANDES_MACRO_PERSONNALISABLES: ReadonlySet<string> = new Set(NUMEROS_MACRO.map(n=>`macro-${n}`));
export const CLES_PERSONNALISABLES: readonly string[] = Object.freeze(REGISTRE_SANDBOX
  .filter(e => e.nature !== "panneau" && (!e.horsCatalogue || (e.nature === "commande" && COMMANDES_MACRO_PERSONNALISABLES.has(e.id))))
  .map(e => `${e.nature}:${e.id}`));
const PERSONNALISABLES: ReadonlySet<string> = new Set(CLES_PERSONNALISABLES);
const OUTILS: ReadonlySet<string> = new Set(REGISTRE_SANDBOX.filter((e) => e.nature === "outil").map((e) => e.id));
/** Entrées qui peuvent figurer dans les récentes : tout outil et toute commande du registre (catalogue ou non). */
const LANCABLES: ReadonlySet<string> = new Set(REGISTRE_SANDBOX.filter((e) => e.nature !== "panneau").map((e) => `${e.nature}:${e.id}`));
/** L'entrée `<nature>:<id>` peut figurer dans les récentes. */
export const estRecenteValide = (cle: string): boolean => LANCABLES.has(cle);

/**
 * Récentes après le lancement de `cle` : en tête, sans doublon, au plus `MAX_RECENTES`. Rend la même liste (même
 * référence) si `cle` y est déjà en tête ou n'est pas une entrée du registre : rien à enregistrer.
 */
export function ajouterRecente(recentes: readonly string[], cle: string): readonly string[] {
  if (!LANCABLES.has(cle) || recentes[0] === cle) return recentes;
  return [cle, ...recentes.filter((k) => k !== cle)].slice(0, MAX_RECENTES);
}

export type ResultatValidation =
  | { readonly ok: true; readonly preferences: PreferencesSandbox }
  | { readonly ok: false; readonly erreur: "forme_invalide" | "entree_inconnue" | "extension_inconnue"; readonly detail: string; readonly inconnues?: readonly string[] };

const estListe = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const sansDoublon = (l: readonly string[]) => new Set(l).size === l.length;

/**
 * Valide un corps de préférences (navigateur ou serveur) : forme stricte, bornes, identifiants du registre. Une entrée
 * inconnue est un refus nommé (`entree_inconnue`), jamais un filtrage silencieux.
 */
export function validerPreferencesSandbox(corps: unknown): ResultatValidation {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { ok: false, erreur: "forme_invalide", detail: "objet attendu" };
  const c = corps as Record<string, unknown>;
  const cles = Object.keys(c).filter((k) => !["profil", "barrePersonnelle", "favoris", "regroupements", "extensions", "scripts", "recentes"].includes(k));
  if (cles.length > 0) return { ok: false, erreur: "forme_invalide", detail: `champ inconnu : ${cles.join(", ")}` };
  const profil = c["profil"];
  if (typeof profil !== "string" || !(profil === "standard" || profil === "personnel" || /^metier:[a-z0-9-]{1,40}$/.test(profil))) {
    return { ok: false, erreur: "forme_invalide", detail: "profil : standard, personnel ou metier:<identifiant>" };
  }
  const barre = c["barrePersonnelle"];
  const favoris = c["favoris"];
  const regroupements = c["regroupements"];
  if (!estListe(barre) || barre.length > MAX_ENTREES || !sansDoublon(barre)) return { ok: false, erreur: "forme_invalide", detail: "barrePersonnelle : liste d'outils sans doublon" };
  if (!estListe(favoris) || favoris.length > MAX_ENTREES || !sansDoublon(favoris)) return { ok: false, erreur: "forme_invalide", detail: "favoris : liste d'entrées sans doublon" };
  if (!Array.isArray(regroupements) || regroupements.length > MAX_REGROUPEMENTS) return { ok: false, erreur: "forme_invalide", detail: `regroupements : au plus ${MAX_REGROUPEMENTS}` };
  const groupes: RegroupementSandbox[] = [];
  for (const g of regroupements) {
    if (!g || typeof g !== "object" || Array.isArray(g)) return { ok: false, erreur: "forme_invalide", detail: "regroupement : objet attendu" };
    const r = g as Record<string, unknown>;
    if (Object.keys(r).some((k) => !["id", "nom", "entrees"].includes(k))) return { ok: false, erreur: "forme_invalide", detail: "regroupement : champs id, nom, entrees" };
    const nom = typeof r["nom"] === "string" ? r["nom"].trim() : "";
    if (typeof r["id"] !== "string" || !MOTIF_ID_REGROUPEMENT.test(r["id"])) return { ok: false, erreur: "forme_invalide", detail: "regroupement : identifiant en minuscules, chiffres, tirets" };
    if (nom.length === 0 || nom.length > MAX_NOM_REGROUPEMENT) return { ok: false, erreur: "forme_invalide", detail: `regroupement : nom de 1 à ${MAX_NOM_REGROUPEMENT} caractères` };
    if (!estListe(r["entrees"]) || r["entrees"].length > MAX_ENTREES || !sansDoublon(r["entrees"])) return { ok: false, erreur: "forme_invalide", detail: "regroupement : entrées sans doublon" };
    groupes.push({ id: r["id"], nom, entrees: [...r["entrees"]] });
  }
  if (!sansDoublon(groupes.map((g) => g.id))) return { ok: false, erreur: "forme_invalide", detail: "regroupement cité deux fois" };
  if (!sansDoublon(groupes.map((g) => g.nom.toLocaleLowerCase("fr")))) return { ok: false, erreur: "forme_invalide", detail: "deux regroupements portent le même nom" };
  const inconnues = [
    ...barre.filter((id) => !OUTILS.has(id)).map((id) => `outil:${id}`),
    ...favoris.filter((k) => !PERSONNALISABLES.has(k)),
    ...groupes.flatMap((g) => g.entrees.filter((k) => !PERSONNALISABLES.has(k))),
  ];
  if (inconnues.length > 0) return { ok: false, erreur: "entree_inconnue", detail: "entrée absente du registre du Sandbox", inconnues: [...new Set(inconnues)] };
  // Extensions : champ facultatif (corps et lignes d'avant le 25 novembre 2026) ; présent, il est vérifié comme le reste.
  const extensions = c["extensions"] === undefined ? ({ ok: true, choix: {} } as const) : validerChoixExtensions(c["extensions"]);
  if (!extensions.ok) return extensions;
  // Scripts personnels : champ facultatif, vérifié comme le reste quand il est présent.
  const scripts = c["scripts"] === undefined ? ({ ok: true, scripts: [] } as const) : validerScripts(c["scripts"]);
  if (!scripts.ok) return scripts;
  // Récentes : champ facultatif ; présent, liste sans doublon d'entrées du registre, au plus MAX_RECENTES.
  const recentes = c["recentes"] === undefined ? [] : c["recentes"];
  if (!estListe(recentes) || recentes.length > MAX_RECENTES || !sansDoublon(recentes)) return { ok: false, erreur: "forme_invalide", detail: `recentes : liste d'au plus ${MAX_RECENTES} entrées sans doublon` };
  const recentesInconnues = recentes.filter((k) => !LANCABLES.has(k));
  if (recentesInconnues.length > 0) return { ok: false, erreur: "entree_inconnue", detail: "entrée absente du registre du Sandbox", inconnues: recentesInconnues };
  return { ok: true, preferences: { profil: profil as ProfilSandbox, barrePersonnelle: [...barre], favoris: [...favoris], regroupements: groupes, extensions: extensions.choix, scripts: scripts.scripts, recentes: [...recentes] } };
}

/**
 * Relecture tolérante (copie locale, ligne ancienne) : une valeur invalide donne les préférences par défaut. Les
 * récentes sont un historique : une entrée retirée du registre depuis y est simplement oubliée, sans perdre le reste.
 */
export function lirePreferencesSandbox(v: unknown): PreferencesSandbox {
  const brut = v && typeof v === "object" && !Array.isArray(v) && Array.isArray((v as Record<string, unknown>)["recentes"])
    ? { ...(v as Record<string, unknown>), recentes: [...new Set(((v as Record<string, unknown>)["recentes"] as unknown[]).filter((k): k is string => typeof k === "string" && LANCABLES.has(k)))].slice(0, MAX_RECENTES) }
    : v;
  const r = validerPreferencesSandbox(brut);
  return r.ok ? r.preferences : PREFERENCES_SANDBOX_DEFAUT;
}

/** Identifiant de regroupement libre, dérivé du nom (minuscules, tirets), suffixé au besoin. */
export function idRegroupement(nom: string, existants: readonly string[]): string {
  const base = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "groupe";
  let id = base;
  for (let n = 2; existants.includes(id); n++) id = `${base}-${n}`;
  return id;
}
