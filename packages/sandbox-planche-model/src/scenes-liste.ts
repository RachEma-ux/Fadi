/**
 * Liste des scènes organisée (famille F14 « Caméra, scènes », lots 0 et 1 ; maquettes `f14-lot1-*.png` validées par Roch
 * le 29.11.2026, point 36). Pur : ni React, ni DOM.
 *
 * L'ordre et les dossiers sont des données de la Planche : chaque scène peut porter un rang (`ordre`) et un dossier
 * (`dossier`) ; les dossiers (un seul niveau) sont rangés dans les réglages (`reglages.dossiersScenes`) avec leur propre
 * rang, dans la même suite que les scènes hors dossier. Une scène sans rang (Planche antérieure, scène ajoutée depuis) vient
 * après les scènes rangées, dans l'ordre de création. Chaque opération est un seul pas d'annulation et passe par la
 * synchronisation comme toute mutation des annotations. Supprimer un dossier remet ses scènes hors dossier, à sa place.
 */
import type { Feuille, ReglagesPlanche, Scene } from "./annotations.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
import type { AnnotationsMutables } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { modifierAnnotations } from "./geometrie-libre.js";

/** Dossier de scènes : nom (une étiquette) et rang parmi les éléments de premier niveau. */
export interface DossierScenes {
  readonly id: Id;
  readonly nom: string;
  readonly ordre?: number;
}

/** Élément de la liste : une scène, ou un dossier et ses scènes (dans l'ordre). */
export type ElementListeScenes = { readonly genre: "scene"; readonly scene: Scene } | { readonly genre: "dossier"; readonly dossier: DossierScenes; readonly scenes: readonly Scene[] };

/** Élément désigné pour une opération : une scène ou un dossier. */
export interface CibleListe {
  readonly genre: "scene" | "dossier";
  readonly id: Id;
}

export const MESSAGES_LISTE_SCENES = Object.freeze({
  nom: "Donnez un nom.",
  absente: "Cette scène n'existe plus.",
  dossierAbsent: "Ce dossier n'existe plus.",
  dossierDansDossier: "Un dossier ne se range pas dans un autre dossier.",
});

const NOM_MAX = 120;
const nomValide = (nom: string): string | null => {
  const n = nom.trim();
  return n === "" ? null : n.slice(0, NOM_MAX);
};
const numero = (id: Id): number => {
  const n = Number(id.replace(/^[^0-9]*/, ""));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};
/** Rang de tri : le rang enregistré, sinon après tous les éléments rangés, dans l'ordre de création. */
const rang = (ordre: number | undefined, id: Id): number => (typeof ordre === "number" && Number.isFinite(ordre) ? ordre : 1e9 + numero(id));
const comparer = (a: { ordre?: number; id: Id }, b: { ordre?: number; id: Id }): number => rang(a.ordre, a.id) - rang(b.ordre, b.id) || numero(a.id) - numero(b.id);

/** Dossiers de scènes déclarés (entrées illisibles ignorées), dans leur ordre. */
export function dossiersScenes(m: Modele): DossierScenes[] {
  const brut = (m.annotations?.reglages as ReglagesPlanche | undefined)?.dossiersScenes;
  if (!Array.isArray(brut)) return [];
  return brut.filter((d): d is DossierScenes => !!d && typeof d === "object" && typeof d.id === "string" && typeof d.nom === "string").slice().sort(comparer);
}

/** Toutes les scènes, dans l'ordre de la liste : premier niveau et contenu des dossiers à leur place. */
export function scenesOrdonnees(m: Modele): Scene[] {
  return listeScenes(m).flatMap((e) => (e.genre === "scene" ? [e.scene] : e.scenes));
}

/** Arbre de la liste « Mes scènes » : scènes hors dossier et dossiers mêlés selon leur rang. */
export function listeScenes(m: Modele): ElementListeScenes[] {
  const dossiers = dossiersScenes(m);
  const ids = new Set(dossiers.map((d) => d.id));
  const scenes = Object.values(m.annotations?.scenes ?? {});
  const dans = (d: Id) => scenes.filter((s) => s.dossier === d).sort(comparer);
  const libres = scenes.filter((s) => !s.dossier || !ids.has(s.dossier));
  const tete: ({ ordre?: number; id: Id } & ({ genre: "scene"; scene: Scene } | { genre: "dossier"; dossier: DossierScenes }))[] = [
    ...libres.map((s) => ({ genre: "scene" as const, scene: s, id: s.id, ...(s.ordre !== undefined ? { ordre: s.ordre } : {}) })),
    ...dossiers.map((d) => ({ genre: "dossier" as const, dossier: d, id: d.id, ...(d.ordre !== undefined ? { ordre: d.ordre } : {}) })),
  ];
  return tete.sort(comparer).map((e) => (e.genre === "scene" ? { genre: "scene", scene: e.scene } : { genre: "dossier", dossier: e.dossier, scenes: dans(e.dossier.id) }));
}

// ————————————————————————————————————————————————————————————— écriture

type Refus = { readonly ok: false; readonly erreur: string };
export type ResultatListeScenes = { readonly ok: true; readonly modele: Modele; readonly id: Id } | Refus;
const refus = (erreur: string): Refus => ({ ok: false, erreur });

const reglagesDe = (a: AnnotationsMutables): ReglagesPlanche => a.reglages ?? REGLAGES_DEFAUT;
const lireDossiers = (a: AnnotationsMutables): DossierScenes[] => {
  const brut = reglagesDe(a).dossiersScenes;
  return Array.isArray(brut) ? brut.filter((d) => !!d && typeof d.id === "string").slice() : [];
};
const ecrireDossiers = (a: AnnotationsMutables, dossiers: readonly DossierScenes[]): void => {
  const { dossiersScenes: _ancien, ...reste } = reglagesDe(a);
  a.reglages = dossiers.length ? { ...reste, dossiersScenes: dossiers } : reste;
};

/** Contenu ordonné d'un conteneur (premier niveau si `dossier` vaut null), lu dans les annotations en cours. */
function conteneur(a: AnnotationsMutables, dossiers: readonly DossierScenes[], dossier: Id | null): CibleListe[] {
  const ids = new Set(dossiers.map((d) => d.id));
  const scenes = Object.values(a.scenes).filter((s) => (dossier === null ? !s.dossier || !ids.has(s.dossier) : s.dossier === dossier));
  const elements = [...scenes.map((s) => ({ genre: "scene" as const, id: s.id, ...(s.ordre !== undefined ? { ordre: s.ordre } : {}) })), ...(dossier === null ? dossiers.map((d) => ({ genre: "dossier" as const, id: d.id, ...(d.ordre !== undefined ? { ordre: d.ordre } : {}) })) : [])];
  return elements.sort(comparer).map(({ genre, id }) => ({ genre, id }));
}

/** Réécrit les rangs d'un conteneur dans l'ordre donné (0, 1, 2…) et range ses scènes dans `dossier`. */
function ranger(a: AnnotationsMutables, dossiers: DossierScenes[], dossier: Id | null, ordre: readonly CibleListe[]): DossierScenes[] {
  let ds = dossiers;
  ordre.forEach((e, i) => {
    if (e.genre === "dossier") ds = ds.map((d) => (d.id === e.id ? { ...d, ordre: i } : d));
    else {
      const s = a.scenes[e.id];
      if (!s) return;
      const { dossier: _d, ordre: _o, ...reste } = s;
      a.scenes[e.id] = { ...reste, ...(dossier ? { dossier } : {}), ordre: i };
    }
  });
  return ds;
}

/** Conteneur d'une scène (son dossier s'il existe, sinon le premier niveau). */
const dossierDe = (s: Scene, dossiers: readonly DossierScenes[]): Id | null => (s.dossier && dossiers.some((d) => d.id === s.dossier) ? s.dossier : null);

/** Renomme une scène (le nom est une étiquette : rien d'autre ne change). */
export function renommerScene(m: Modele, id: Id, nom: string): ResultatListeScenes {
  const s = m.annotations?.scenes?.[id];
  if (!s) return refus(MESSAGES_LISTE_SCENES.absente);
  const n = nomValide(nom);
  if (!n) return refus(MESSAGES_LISTE_SCENES.nom);
  const r = modifierAnnotations(m, (a) => {
    a.scenes[id] = { ...s, nom: n };
  });
  return { ok: true, modele: r.modele, id };
}

/**
 * Duplique une scène juste après elle, dans le même dossier : caméra, état mémorisé, échelle, soleil et repère (instantané
 * et référence) sont repris ; la copie est une nouvelle scène, qu'aucune fenêtre de feuille ne cite.
 */
export function dupliquerScene(m: Modele, id: Id, nom: string): ResultatListeScenes {
  const s = m.annotations?.scenes?.[id];
  if (!s) return refus(MESSAGES_LISTE_SCENES.absente);
  const n = nomValide(nom);
  if (!n) return refus(MESSAGES_LISTE_SCENES.nom);
  const r = modifierAnnotations(m, (a, nouvelId) => {
    const dossiers = lireDossiers(a);
    const dossier = dossierDe(s, dossiers);
    const avant = conteneur(a, dossiers, dossier);
    const k = nouvelId("v");
    const { id: _id, ordre: _o, dossier: _d, ...reste } = s;
    a.scenes[k] = { ...reste, id: k, nom: n };
    const i = avant.findIndex((e) => e.genre === "scene" && e.id === id);
    const ordre = [...avant.slice(0, i + 1), { genre: "scene" as const, id: k }, ...avant.slice(i + 1)];
    ecrireDossiers(a, ranger(a, dossiers, dossier, ordre));
    return k;
  });
  return { ok: true, modele: r.modele, id: r.extra };
}

/** Crée un dossier vide à la fin du premier niveau. */
export function creerDossierScenes(m: Modele, nom: string): ResultatListeScenes {
  const n = nomValide(nom);
  if (!n) return refus(MESSAGES_LISTE_SCENES.nom);
  const r = modifierAnnotations(m, (a, nouvelId) => {
    const dossiers = lireDossiers(a);
    const tete = conteneur(a, dossiers, null);
    const k = nouvelId("k");
    const ds = ranger(a, [...dossiers, { id: k, nom: n }], null, [...tete, { genre: "dossier", id: k }]);
    ecrireDossiers(a, ds);
    return k;
  });
  return { ok: true, modele: r.modele, id: r.extra };
}

/** Renomme un dossier. */
export function renommerDossierScenes(m: Modele, id: Id, nom: string): ResultatListeScenes {
  const n = nomValide(nom);
  if (!n) return refus(MESSAGES_LISTE_SCENES.nom);
  if (!dossiersScenes(m).some((d) => d.id === id)) return refus(MESSAGES_LISTE_SCENES.dossierAbsent);
  const r = modifierAnnotations(m, (a) => {
    ecrireDossiers(a, lireDossiers(a).map((d) => (d.id === id ? { ...d, nom: n } : d)));
  });
  return { ok: true, modele: r.modele, id };
}

/** Supprime un dossier : ses scènes reviennent au premier niveau, à la place du dossier et dans leur ordre. */
export function supprimerDossierScenes(m: Modele, id: Id): ResultatListeScenes {
  if (!dossiersScenes(m).some((d) => d.id === id)) return refus(MESSAGES_LISTE_SCENES.dossierAbsent);
  const r = modifierAnnotations(m, (a) => {
    const dossiers = lireDossiers(a);
    const tete = conteneur(a, dossiers, null);
    const contenu = conteneur(a, dossiers, id);
    const restants = dossiers.filter((d) => d.id !== id);
    const ordre = tete.flatMap((e) => (e.genre === "dossier" && e.id === id ? contenu : [e]));
    ecrireDossiers(a, ranger(a, restants, null, ordre));
  });
  return { ok: true, modele: r.modele, id };
}

/**
 * Déplace une scène ou un dossier dans un conteneur (`dossier` null = premier niveau), à la position `index` du conteneur
 * d'arrivée (bornée). Un dossier ne va qu'au premier niveau (un seul niveau de dossiers).
 */
export function deplacerDansListe(m: Modele, cible: CibleListe, dossier: Id | null, index: number): ResultatListeScenes {
  const dossiersM = dossiersScenes(m);
  if (cible.genre === "scene" && !m.annotations?.scenes?.[cible.id]) return refus(MESSAGES_LISTE_SCENES.absente);
  if (cible.genre === "dossier" && !dossiersM.some((d) => d.id === cible.id)) return refus(MESSAGES_LISTE_SCENES.dossierAbsent);
  if (dossier !== null && !dossiersM.some((d) => d.id === dossier)) return refus(MESSAGES_LISTE_SCENES.dossierAbsent);
  if (cible.genre === "dossier" && dossier !== null) return refus(MESSAGES_LISTE_SCENES.dossierDansDossier);
  const r = modifierAnnotations(m, (a) => {
    let dossiers = lireDossiers(a);
    const depart = cible.genre === "scene" ? dossierDe(a.scenes[cible.id]!, dossiers) : null;
    const memeCible = (e: CibleListe) => e.genre === cible.genre && e.id === cible.id;
    if (depart !== dossier) dossiers = ranger(a, dossiers, depart, conteneur(a, dossiers, depart).filter((e) => !memeCible(e)));
    const arrivee = conteneur(a, dossiers, dossier).filter((e) => !memeCible(e));
    const i = Math.max(0, Math.min(arrivee.length, Math.round(index)));
    dossiers = ranger(a, dossiers, dossier, [...arrivee.slice(0, i), cible, ...arrivee.slice(i)]);
    ecrireDossiers(a, dossiers);
  });
  return { ok: true, modele: r.modele, id: cible.id };
}

/** Monte (−1) ou descend (+1) d'un rang dans son conteneur ; sans effet en tête ou en queue (refus `null`). */
export function decalerDansListe(m: Modele, cible: CibleListe, sens: -1 | 1): ResultatListeScenes | null {
  const dossiers = dossiersScenes(m);
  const s = cible.genre === "scene" ? m.annotations?.scenes?.[cible.id] : undefined;
  if (cible.genre === "scene" && !s) return refus(MESSAGES_LISTE_SCENES.absente);
  const dossier = s ? dossierDe(s, dossiers) : null;
  const liste = dossier === null ? listeScenes(m).map((e): CibleListe => (e.genre === "scene" ? { genre: "scene", id: e.scene.id } : { genre: "dossier", id: e.dossier.id })) : (listeScenes(m).find((e) => e.genre === "dossier" && e.dossier.id === dossier) as { scenes: readonly Scene[] } | undefined)?.scenes.map((x): CibleListe => ({ genre: "scene", id: x.id })) ?? [];
  const i = liste.findIndex((e) => e.genre === cible.genre && e.id === cible.id);
  if (i < 0) return refus(cible.genre === "scene" ? MESSAGES_LISTE_SCENES.absente : MESSAGES_LISTE_SCENES.dossierAbsent);
  const j = i + sens;
  if (j < 0 || j >= liste.length) return null;
  return deplacerDansListe(m, cible, dossier, j);
}

/** Feuilles dont une fenêtre de vue cite la scène (pour l'avertissement avant suppression). */
export function feuillesCitantScene(m: Modele, id: Id): Feuille[] {
  return Object.values(m.annotations?.feuilles ?? {}).filter((f) => f.fenetres.some((w) => w.scene === id));
}

/** Nom proposé pour une copie : « Façade sud (copie) », puis « (copie 2) »… sans doublon. */
export function nomCopieScene(m: Modele, nom: string): string {
  const pris = new Set(Object.values(m.annotations?.scenes ?? {}).map((s) => s.nom));
  const base = `${nom} (copie)`;
  if (!pris.has(base)) return base;
  for (let i = 2; ; i++) if (!pris.has(`${nom} (copie ${i})`)) return `${nom} (copie ${i})`;
}

/** Nom proposé pour un nouveau dossier : « Nouveau dossier », puis « Nouveau dossier 2 »… */
export function nomNouveauDossier(m: Modele, base: string): string {
  const pris = new Set(dossiersScenes(m).map((d) => d.nom));
  if (!pris.has(base)) return base;
  for (let i = 2; ; i++) if (!pris.has(`${base} ${i}`)) return `${base} ${i}`;
}
