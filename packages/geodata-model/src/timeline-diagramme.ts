/**
 * GDE-L10a · Timeline et narration d'un diagramme géospatial, modèle pur.
 *
 * Lit la timeline validée par le contrat L01 (`presentation.timeline`) et en tire
 * l'état de lecture pour une progression narrative donnée. Aucune requête, aucun
 * calcul SIG, aucune écriture : la définition n'est jamais modifiée, et l'état
 * de rendu produit est un nouvel objet dont seul `instantMs` change.
 *
 * Deux temps distincts :
 * - le temps narratif, une progression de 0 à 1 partagée à parts égales entre
 *   les chapitres (un chapitre par étape) ;
 * - le temps physique, l'`instantMs` porté par chaque étape, interpolé entre deux
 *   étapes pour l'affichage seulement. L'écart entre deux instants ne change pas
 *   la durée de lecture.
 *
 * Un chapitre est désigné par le titre écrit par l'auteur, sinon par l'id de son étape : aucun titre n'est inventé.
 * Caméra et éclatement sont hors de ce modèle (L10b, voir la fiche GDE-L10).
 */
import type { DefinitionDiagramme, EtatRenduDiagramme } from "./contrats-diagramme.js";

export interface EtapeTimeline {
  readonly id: string;
  /** Titre écrit par l'auteur du récit ; absent s'il n'en a pas donné. */
  readonly titre?: string;
  readonly instantMs: number;
  readonly couches: readonly string[];
}

/** Timeline absente ou vide : rien à jouer. Ce n'est jamais une timeline de zéro étape jouée. */
export type TimelineDiagramme =
  | { readonly etat: "absente" }
  | { readonly etat: "presente"; readonly etapes: readonly EtapeTimeline[] };

export interface ChapitreTimeline {
  /** Id de l'étape, seule désignation du chapitre. */
  readonly id: string;
  readonly index: number;
  /** Plage narrative [debut, fin] sur la progression 0 → 1. */
  readonly debut: number;
  readonly fin: number;
  /** Instant physique de l'étape. */
  readonly instantMs: number;
}

export type EtatTimeline =
  | { readonly etat: "absente" }
  | {
    readonly etat: "presente";
    /** Progression narrative bornée à [0, 1]. */
    readonly progression: number;
    readonly chapitre: string;
    readonly index: number;
    /** Avancement dans le chapitre actif, de 0 à 1. */
    readonly fraction: number;
    /** Couches de l'étape active, dans l'ordre de l'étape. */
    readonly couches: readonly string[];
    /** Instant physique interpolé entre l'étape active et la suivante. */
    readonly instantMs: number;
  };

export type SensTimeline = "precedent" | "suivant";

export interface OptionsPasTimeline {
  /** Durée de lecture choisie par le lecteur pour parcourir 0 → 1, en millisecondes. */
  readonly dureeMs: number;
  /** Préférence « mouvement réduit » : saut direct à la cible. */
  readonly mouvementReduit: boolean;
}

const ABSENTE: TimelineDiagramme = Object.freeze({ etat: "absente" });
const ETAT_ABSENT: EtatTimeline = Object.freeze({ etat: "absente" });

export function lireTimeline(definition: DefinitionDiagramme): TimelineDiagramme {
  const brute = definition.presentation.timeline;
  if (!brute || brute.length === 0) return ABSENTE;
  const etapes = brute.map(e => Object.freeze({ id: e.id, ...(e.titre === undefined ? {} : { titre: e.titre }), instantMs: e.instantMs,
    couches: Object.freeze([...e.couches]) }));
  return Object.freeze({ etat: "presente", etapes: Object.freeze(etapes) });
}

/** Bornage à [0, 1] ; une valeur non finie ramène au début. */
export function bornerProgression(p: number): number {
  if (!Number.isFinite(p)) return p === Infinity ? 1 : 0;
  return Math.min(1, Math.max(0, p));
}

export function chapitresTimeline(t: TimelineDiagramme): readonly ChapitreTimeline[] {
  if (t.etat === "absente") return Object.freeze([]);
  const n = t.etapes.length;
  return Object.freeze(t.etapes.map((e, index) => Object.freeze({
    id: e.id, index, debut: index / n, fin: (index + 1) / n, instantMs: e.instantMs,
  })));
}

// Un aller-retour i / n * n ou des pas cumulés peuvent tomber quelques
// unités de précision de part et d'autre d'une borne. Employer le même
// repère pour la fraction, l'affichage et les deux sens de navigation.
function positionChapitre(n: number, p: number) {
  const brute = p * n;
  const borne = Math.round(brute);
  const proche = Math.abs(brute - borne) <= 8 * Number.EPSILON * Math.max(1, borne);
  const position = proche ? borne : brute;
  const index = Math.min(n - 1, Math.floor(position));
  return { index, fraction: position - index };
}

export function etatTimeline(t: TimelineDiagramme, progression: number): EtatTimeline {
  if (t.etat === "absente") return ETAT_ABSENT;
  const n = t.etapes.length;
  const p = bornerProgression(progression);
  const { index, fraction } = positionChapitre(n, p);
  const etape = t.etapes[index]!;
  const suivante = t.etapes[index + 1];
  const instantMs = suivante
    ? etape.instantMs + (suivante.instantMs - etape.instantMs) * fraction
    : etape.instantMs;
  return Object.freeze({ etat: "presente", progression: p, chapitre: etape.id, index, fraction,
    couches: etape.couches, instantMs });
}

/** Accès direct : progression du début du chapitre ; id inconnu → null. */
export function progressionDuChapitre(t: TimelineDiagramme, id: string): number | null {
  if (t.etat === "absente") return null;
  const index = t.etapes.findIndex(e => e.id === id);
  return index < 0 ? null : index / t.etapes.length;
}

/**
 * Chapitre voisin. `suivant` : début du chapitre suivant, null au dernier.
 * `precedent` : début du chapitre courant si l'on est entré dedans, sinon début
 * du chapitre précédent ; null au tout début.
 */
export function chapitreVoisin(t: TimelineDiagramme, progression: number, sens: SensTimeline): number | null {
  if (t.etat === "absente") return null;
  const n = t.etapes.length;
  const p = bornerProgression(progression);
  const { index, fraction } = positionChapitre(n, p);
  if (sens === "suivant") return index + 1 < n ? (index + 1) / n : null;
  const debut = index / n;
  if (fraction > 0) return debut;
  return index > 0 ? (index - 1) / n : null;
}

/**
 * Un pas de lecture, déterministe : avance de `dtMs / dureeMs` vers la cible sans
 * la dépasser. Mouvement réduit : saut direct à la cible. Pas invalide (durée ou
 * dt non positifs ou non finis) : aucun mouvement.
 */
export function avancerTimeline(courante: number, cible: number, dtMs: number,
  options: OptionsPasTimeline): number {
  const de = bornerProgression(courante);
  const vers = bornerProgression(cible);
  if (options.mouvementReduit) return vers;
  if (!(dtMs > 0) || !Number.isFinite(dtMs) || !(options.dureeMs > 0) || !Number.isFinite(options.dureeMs)) {
    return de;
  }
  // Conserver les pas entiers en millisecondes. La conversion depuis une
  // progression normalisée peut décaler un instant entier d’un ulp.
  const ms = de * options.dureeMs;
  const entier = Math.round(ms);
  const origine = Math.abs(ms - entier) <= Number.EPSILON * ms ? entier : ms;
  if (de === vers) return vers;
  const suivant = (origine + Math.sign(vers - de) * dtMs) / options.dureeMs;
  return vers > de ? Math.min(vers, suivant) : Math.max(vers, suivant);
}

/** Nouvel état de rendu dont seul `instantMs` change ; timeline absente → null. */
export function etatRenduA(etat: EtatRenduDiagramme, t: TimelineDiagramme,
  progression: number): EtatRenduDiagramme {
  const e = etatTimeline(t, progression);
  return Object.freeze({ ...etat, instantMs: e.etat === "presente" ? e.instantMs : null });
}
