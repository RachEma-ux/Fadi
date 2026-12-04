/**
 * Réseaux électriques de la Planche (famille F21, lot 0 ; maquettes `analyses/familles/F21-Reseaux/maquettes/`, point 42
 * validé par Roch le 29.11.2026). Pur : ni React, ni DOM.
 *
 * Trois tables d'annotations :
 * - `circuits` (préfixe « e ») : un nom, un tableau, un câble **saisi** (désignation libre, ou `null` = « non saisi ») ;
 * - `appareils` : un appareil posé (prise, interrupteur, point lumineux, luminaire, tableau, boîte) = une occurrence de la
 *   racine, son genre, son repère, son circuit, son support et sa hauteur depuis le sol fini (posés au lot 1) ;
 * - `cables` : un câble tracé = un chemin (polyligne 3D) d'un appareil à un autre, sur un circuit (tracés au lot 2).
 *
 * Aucune hauteur, section, norme ni minimum n'est fourni ici (règle D-180, R3) : une valeur non saisie reste `null` et
 * s'affiche « non évaluée ». La Planche reste indépendante de l'Atelier : l'ontologie Réseaux de l'Atelier sert de
 * convention (segment routé le long d'une polyligne), rien n'en est importé.
 *
 * Appareils et câbles portent la balise « Électricité », créée d'office à la première pose (décision du 29.11.2026),
 * pour que l'extension Coordination et structure les contrôle comme les autres familles.
 */
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";
import { type Vec3, len, sub } from "./vecteur.js";

export const NOM_CIRCUIT_MAX = 60;
export const TEXTE_CIRCUIT_MAX = 60;
/** Nom de la balise posée d'office sur les appareils et les câbles. */
export const NOM_BALISE_ELECTRICITE = "Électricité";

export const GENRES_APPAREIL = ["prise", "interrupteur", "point-lumineux", "luminaire", "tableau", "boite"] as const;
export type GenreAppareil = (typeof GENRES_APPAREIL)[number];

export interface Circuit {
  readonly id: Id;
  readonly nom: string;
  /** Tableau d'origine, texte saisi (« TD rez ») ; vide = non saisi. */
  readonly tableau: string;
  /** Désignation du câble saisie (« 3G2,5 ») ; `null` = non saisi. Aucune section n'est déduite. */
  readonly cable: string | null;
}

export interface AppareilElectrique {
  readonly id: Id;
  /** Occurrence de la racine qui porte le symbole (composant de la bibliothèque ou composant déclaré appareil). */
  readonly occurrence: Id;
  readonly genre: GenreAppareil;
  /** Repère (« P1 ») : numéroté seul par genre, modifiable. */
  readonly repere: string;
  readonly circuit: Id | null;
  /** Mur porteur (identifiant de `annotations.murs`), ou `null` (plafond, sol, objet libre). */
  readonly support: Id | null;
  /** Hauteur de l'axe (m) depuis le sol fini du niveau, sinon depuis la dalle brute (`reference`) ; `null` = non évaluée. */
  readonly hauteur: number | null;
  readonly reference: "fini" | "brut";
}

export interface CableElectrique {
  readonly id: Id;
  readonly circuit: Id;
  readonly depart: Id;
  readonly arrivee: Id;
  /** Axe du câble, au moins deux points. */
  readonly chemin: readonly Vec3[];
  /** Réserve de longueur saisie (m) ; `null` = aucune saisie (aucune n'est supposée). */
  readonly reserve: number | null;
}

export type ErreurCircuit = "nom-vide" | "nom-long" | "nom-pris" | "texte-long" | "absent" | "circuit-utilise";
export type ResultatCircuit = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurCircuit };

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const texte = (x: unknown, max: number): x is string => typeof x === "string" && x.length <= max;
const point = (p: unknown): p is Vec3 => objet(p) && fini(p["x"]) && fini(p["y"]) && fini(p["z"]);

export function estCircuit(id: Id, v: unknown): v is Circuit {
  return objet(v) && v["id"] === id && texte(v["nom"], NOM_CIRCUIT_MAX) && (v["nom"] as string).trim() !== "" && texte(v["tableau"], TEXTE_CIRCUIT_MAX) && (v["cable"] === null || (texte(v["cable"], TEXTE_CIRCUIT_MAX) && (v["cable"] as string).trim() !== ""));
}

export function estAppareilElectrique(id: Id, v: unknown): v is AppareilElectrique {
  return (
    objet(v) &&
    v["id"] === id &&
    typeof v["occurrence"] === "string" &&
    (GENRES_APPAREIL as readonly unknown[]).includes(v["genre"]) &&
    texte(v["repere"], TEXTE_CIRCUIT_MAX) &&
    (v["circuit"] === null || typeof v["circuit"] === "string") &&
    (v["support"] === null || typeof v["support"] === "string") &&
    (v["hauteur"] === null || fini(v["hauteur"])) &&
    (v["reference"] === "fini" || v["reference"] === "brut")
  );
}

export function estCableElectrique(id: Id, v: unknown): v is CableElectrique {
  return (
    objet(v) &&
    v["id"] === id &&
    typeof v["circuit"] === "string" &&
    typeof v["depart"] === "string" &&
    typeof v["arrivee"] === "string" &&
    Array.isArray(v["chemin"]) &&
    v["chemin"].length >= 2 &&
    v["chemin"].every(point) &&
    (v["reserve"] === null || (fini(v["reserve"]) && v["reserve"] >= 0))
  );
}

/** Circuits triés par nom (ordre naturel : « C2 » avant « C10 »). */
export function circuits(m: Modele): readonly Circuit[] {
  return Object.values(m.annotations?.circuits ?? {}).sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }) || (a.id < b.id ? -1 : 1));
}

function verifier(m: Modele, v: { readonly nom: string; readonly tableau: string; readonly cable: string | null }, sauf: Id | null): ErreurCircuit | null {
  const nom = v.nom.trim();
  if (!nom) return "nom-vide";
  if (nom.length > NOM_CIRCUIT_MAX) return "nom-long";
  if (v.tableau.trim().length > TEXTE_CIRCUIT_MAX || (v.cable ?? "").trim().length > TEXTE_CIRCUIT_MAX) return "texte-long";
  const cle = nom.toLocaleLowerCase("fr");
  if (circuits(m).some((c) => c.id !== sauf && c.nom.toLocaleLowerCase("fr") === cle)) return "nom-pris";
  return null;
}
const propre = (v: { readonly nom: string; readonly tableau: string; readonly cable: string | null }) => ({ nom: v.nom.trim(), tableau: v.tableau.trim(), cable: v.cable && v.cable.trim() ? v.cable.trim() : null });

/** Nom proposé pour le circuit suivant : « C1 », « C2 »… (le premier numéro libre). */
export function nomCircuitSuivant(m: Modele): string {
  const pris = new Set(circuits(m).map((c) => c.nom.toLocaleLowerCase("fr")));
  let n = 1;
  while ([...pris].some((p) => p === `c${n}` || p.startsWith(`c${n} `))) n++;
  return `C${n}`;
}

/** Crée un circuit (un pas). Nom obligatoire et unique ; tableau et câble facultatifs. */
export function creerCircuit(m: Modele, v: { readonly nom: string; readonly tableau: string; readonly cable: string | null }): ResultatCircuit {
  const e = verifier(m, v, null);
  if (e) return { ok: false, erreur: e };
  let id = "" as Id;
  const modele = modifierAnnotations(m, (a, nouvel) => {
    id = nouvel("e");
    a.circuits[id] = { id, ...propre(v) };
  }).modele;
  return { ok: true, modele, id };
}

/** Modifie nom, tableau ou câble d'un circuit (un pas). */
export function modifierCircuit(m: Modele, id: Id, v: Partial<{ readonly nom: string; readonly tableau: string; readonly cable: string | null }>): ResultatCircuit {
  const c = m.annotations?.circuits?.[id];
  if (!c) return { ok: false, erreur: "absent" };
  const suivant = { nom: v.nom ?? c.nom, tableau: v.tableau ?? c.tableau, cable: v.cable !== undefined ? v.cable : c.cable };
  const e = verifier(m, suivant, id);
  if (e) return { ok: false, erreur: e };
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.circuits[id] = { id, ...propre(suivant) })).modele, id };
}

/** Supprime un circuit vide (un pas) ; refusé tant qu'un appareil ou un câble y est rattaché. */
export function supprimerCircuit(m: Modele, id: Id): ResultatCircuit {
  if (!m.annotations?.circuits?.[id]) return { ok: false, erreur: "absent" };
  const utilise = Object.values(m.annotations.appareils ?? {}).some((x) => x.circuit === id) || Object.values(m.annotations.cables ?? {}).some((x) => x.circuit === id);
  if (utilise) return { ok: false, erreur: "circuit-utilise" };
  return { ok: true, modele: modifierAnnotations(m, (a) => void delete a.circuits[id]).modele, id };
}

/** Longueur d'un câble : son chemin, plus sa réserve saisie. */
export function longueurCable(c: CableElectrique): number {
  let l = 0;
  for (let i = 1; i < c.chemin.length; i++) l += len(sub(c.chemin[i]!, c.chemin[i - 1]!));
  return l + (c.reserve ?? 0);
}

export interface LigneCircuit {
  readonly circuit: Circuit;
  readonly appareils: number;
  /** Somme des câbles du circuit (réserves comprises) ; `null` = aucun câble tracé (« non évaluée »). */
  readonly longueur: number | null;
}

/** Une ligne par circuit, pour le panneau : nombre d'appareils et longueur des câbles tracés. */
export function bilanCircuits(m: Modele): readonly LigneCircuit[] {
  const app = Object.values(m.annotations?.appareils ?? {});
  const cab = Object.values(m.annotations?.cables ?? {});
  return circuits(m).map((c) => {
    const siens = cab.filter((x) => x.circuit === c.id);
    return { circuit: c, appareils: app.filter((x) => x.circuit === c.id).length, longueur: siens.length ? siens.reduce((s, x) => s + longueurCable(x), 0) : null };
  });
}

/** Balise « Électricité » du modèle (par son nom, casse ignorée), sinon `undefined`. */
export function baliseElectricite(m: Modele): Id | undefined {
  const cle = NOM_BALISE_ELECTRICITE.toLocaleLowerCase("fr");
  return Object.values(m.annotations?.balises ?? {}).find((b) => b.nom.trim().toLocaleLowerCase("fr") === cle)?.id;
}

/**
 * Balise « Électricité » posée d'office : la reprend si elle existe (même nom), sinon la crée avec la couleur fournie par
 * l'interface (#rrggbb). Un pas ; modèle inchangé si elle existe déjà.
 */
export function assurerBaliseElectricite(m: Modele, couleur: string): { readonly modele: Modele; readonly id: Id } {
  const deja = baliseElectricite(m);
  if (deja) return { modele: m, id: deja };
  if (!/^#[0-9a-f]{6}$/i.test(couleur)) throw new RangeError("Couleur de balise invalide (#rrggbb).");
  let id = "" as Id;
  const modele = modifierAnnotations(m, (a, nouvel) => {
    id = nouvel("b");
    a.balises[id] = { id, nom: NOM_BALISE_ELECTRICITE, couleur: couleur.toLowerCase(), visible: true };
  }).modele;
  return { modele, id };
}
