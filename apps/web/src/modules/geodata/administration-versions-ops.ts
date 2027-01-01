/**
 * B7-1 · écran « Publication des versions » (☰ › Administration GeoData) : opérations pures. Une version de couche ou de relief
 * se publie ou se retire en deux temps, avec un motif écrit ; l'effet est dit avant le geste. Le serveur refait tous les
 * contrôles. Un nombre non connu est « Non évalué », jamais zéro.
 */
import { motifEcrit, type LienRelief } from "@parcours/geodata-model";
import { PHRASES_LIEN_FERME } from "./liens-reliefs";
import { ErreurGeoData } from "./client";
import { accord, nombreFr } from "./jeu-contexte-ops";

export type FamilleVersion = "couche" | "relief";
export type EtatVersion = "a-publier" | "publiee" | "remplacee" | "retiree";
export type GesteVersion = "publier" | "retirer";
/** `cartes` nul : nombre non connu. Des nombres seulement, jamais un nom de carte ni son propriétaire. */
export interface UtilisationRecue { readonly cartes: number | null; readonly diagrammes: number }

export interface VersionAdministree {
  readonly id: string; readonly famille: FamilleVersion; readonly etat: EtatVersion;
  readonly titre: string; readonly libelle: string | null; readonly licence: string | null; readonly attribution: string | null;
  /** Date du dernier état connu, telle que reçue. */
  readonly le: string | null; readonly motifRetrait: string | null; readonly utilisation: UtilisationRecue | null;
  /** Relief : un relief du même jeu est publié, la publication de celui-ci le remplacera. */
  readonly remplacera: boolean;
  /** Couche à publier : ce que l'écran montre avant le geste, et l'empreinte que la publication relit. */
  readonly preparation: { readonly empreinte: string; readonly couches: number; readonly controlesReussis: boolean } | null;
  /** Couche : relief relié, évalué par le serveur (SRC-173). */
  readonly lien?: LienReliefAdministre | null;
  /** Relief publié, local et autorisé au calcul : il peut être relié à une couche. */
  readonly reliable?: boolean;
}

export type LienReliefAdministre = LienRelief;
export type ReliefReliable = Pick<VersionAdministree, "id" | "titre" | "libelle">;
export const reliefsReliables = (versions: readonly VersionAdministree[]): readonly ReliefReliable[] =>
  versions.filter((v) => v.famille === "relief" && v.etat === "publiee" && v.reliable === true);

/** Ce que l'écran dit du lien : jamais un lien supposé, toujours la raison d'un lien fermé. */
export function phraseLien(l: LienReliefAdministre | null): readonly string[] {
  if (!l) return ["Aucun relief n’est relié : la 3D de cette donnée reste fermée."];
  return [l.etat === "ferme" ? PHRASES_LIEN_FERME[l.motif] : "Ce relief ouvre la 3D de cette donnée dans l’onglet Source."];
}
export function effetDuLien(geste: "relier" | "delier", enVigueur: boolean): readonly string[] {
  if (geste === "delier") return ["La 3D de cette donnée se ferme pour tous les comptes.", "Le lien reste dans l’historique, avec votre motif."];
  return [
    "La 3D de cette donnée s’ouvre pour tous les comptes, sur ce relief.",
    ...(enVigueur ? ["Le lien actuel est retiré, avec le même motif."] : []),
    "Le lien se ferme seul si l’une des deux versions est retirée, remplacée ou perd son droit.",
  ];
}

/** Refus qui dit que la version n'est plus dans l'état affiché : la liste est à relire. */
export const versionPerimee = (e: unknown): boolean =>
  e instanceof ErreurGeoData && (e.statut === 404 || ["deja_publiee", "version_modifiee", "version_retiree", "version_non_publiee", "etat_incompatible"].includes(e.code));

export interface VersionCoucheRecue {
  readonly id: string; readonly libelle: string; readonly etat: string; readonly licence: string | null; readonly attribution: string | null;
  readonly prepareeLe: string | null; readonly publieeLe: string | null; readonly motifRetrait: string | null; readonly couches: number;
  readonly empreinte: string; readonly controles: { readonly ok?: unknown } | null;
  readonly source: { readonly titre: string }; readonly utilisation?: UtilisationRecue; readonly relief?: LienRelief | null;
}
export interface ReliefRecu {
  readonly id: string; readonly remplacera: boolean; readonly titre: string; readonly produit: string; readonly etat: string; readonly etatLe: string;
  readonly date: string | null; readonly attribution: string; readonly licence: string; readonly etiquette: string | null; readonly motifRetrait: string | null;
  readonly utilisation: UtilisationRecue; readonly reliable?: boolean;
}

const ETATS_COUCHE: Readonly<Record<string, EtatVersion>> = { preparation: "a-publier", publiee: "publiee", retiree: "retiree" };
const ETATS_RELIEF: Readonly<Record<string, EtatVersion>> = { accepte: "a-publier", publie: "publiee", remplace: "remplacee", retire: "retiree" };

/** Un état inconnu de l'écran est écarté : aucun geste n'est proposé sur ce qu'il ne sait pas décrire. */
export function versionsDeCouches(recues: readonly VersionCoucheRecue[]): VersionAdministree[] {
  return recues.flatMap((v) => {
    const etat = ETATS_COUCHE[v.etat];
    return etat ? [{
      id: v.id, famille: "couche" as const, etat, titre: v.source.titre, libelle: v.libelle, licence: v.licence, attribution: v.attribution,
      le: etat === "a-publier" ? v.prepareeLe : v.publieeLe, motifRetrait: v.motifRetrait, utilisation: v.utilisation ?? null, remplacera: false,
      preparation: etat === "a-publier" ? { empreinte: v.empreinte, couches: v.couches, controlesReussis: v.controles?.ok === true } : null,
      lien: v.relief ?? null,
    }] : [];
  });
}
export function versionsDeReliefs(recus: readonly ReliefRecu[]): VersionAdministree[] {
  return recus.flatMap((r) => {
    const etat = ETATS_RELIEF[r.etat];
    return etat ? [{
      id: r.id, famille: "relief" as const, etat, titre: r.titre, libelle: [r.produit, r.date, r.etiquette].filter(Boolean).join(" · "), licence: r.licence,
      attribution: r.attribution, le: r.etatLe, motifRetrait: r.motifRetrait, utilisation: r.utilisation,
      remplacera: r.remplacera, preparation: null, reliable: r.reliable === true,
    }] : [];
  });
}

export const SECTIONS: readonly { readonly famille: FamilleVersion; readonly etat: EtatVersion; readonly titre: string }[] = [
  { famille: "couche", etat: "a-publier", titre: "Couches à publier" },
  { famille: "couche", etat: "publiee", titre: "Couches publiées" },
  { famille: "couche", etat: "retiree", titre: "Couches retirées" },
  { famille: "relief", etat: "a-publier", titre: "Reliefs à publier" },
  { famille: "relief", etat: "publiee", titre: "Reliefs publiés" },
  { famille: "relief", etat: "remplacee", titre: "Reliefs remplacés" },
  { famille: "relief", etat: "retiree", titre: "Reliefs retirés" },
];

export function gestesPossibles(v: Pick<VersionAdministree, "etat">): readonly GesteVersion[] {
  if (v.etat === "a-publier") return ["publier"];
  if (v.etat === "publiee") return ["retirer"];
  return v.etat === "remplacee" ? ["publier", "retirer"] : [];
}

export const dateFr = (d: string | null): string | null => {
  const t = d ? Date.parse(d) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich" });
};

/** Date de l'état, en une phrase ; date inconnue → « Non évalué ». */
export function phraseEtat(v: Pick<VersionAdministree, "famille" | "etat" | "le">): string {
  const d = dateFr(v.le);
  if (!d) return "Date : Non évalué";
  if (v.etat === "a-publier") return v.famille === "couche" ? `Préparée le ${d}` : `Accepté le ${d}`;
  // Couche retirée : la date reçue est celle de sa publication, elle est dite comme telle.
  if (v.famille === "couche") return `Publiée le ${d}`;
  return v.etat === "publiee" ? `Publié le ${d}` : v.etat === "remplacee" ? `Remplacé le ${d}` : `Retiré le ${d}`;
}

/** « 3 cartes l'utilisent. » puis les diagrammes ; un nombre inconnu est dit, jamais remplacé par zéro. */
export function phrasesUtilisation(u: UtilisationRecue | null): readonly string[] {
  if (!u) return ["Cartes et diagrammes qui l'utilisent : Non évalué."];
  const n = u.diagrammes;
  return [
    u.cartes === null ? "Cartes qui l'utilisent : Non évalué. Une carte n'enregistre pas le relief qu'elle lit."
      : u.cartes === 0 ? "Aucune carte ne l'utilise." : u.cartes === 1 ? "1 carte l'utilise." : `${nombreFr(u.cartes)} cartes l'utilisent.`,
    n === 0 ? "Aucun diagramme ne l'utilise." : n === 1 ? "1 diagramme l'utilise." : `${nombreFr(n)} diagrammes l'utilisent.`,
  ];
}

/** Ce que le geste va changer, affiché avant la confirmation. */
export function effetDuGeste(v: VersionAdministree, geste: GesteVersion): readonly string[] {
  if (geste === "retirer") return [
    ...phrasesUtilisation(v.utilisation),
    ...(v.famille === "couche"
      ? v.utilisation?.cartes === 0 ? [] : ["Les cartes qui l'utilisent la gardent dans leur liste, avec votre motif, mais ne l'affichent plus."]
      : ["Ce relief ne sera plus proposé ni lu. Aucun autre relief n'est publié à sa place."]),
    "Rien n'est effacé.",
    "Retrait définitif : cette version ne pourra plus être publiée.",
  ];
  if (v.famille === "couche") return [
    "Cette version devient visible pour tous les comptes.",
    "Ni la version ni son emprise ne se corrigent ensuite : il faudra une nouvelle version.",
    "Les cartes déjà enregistrées gardent leur version.",
  ];
  return [
    "Ce relief devient visible pour tous les comptes.",
    v.remplacera ? "Il remplace le relief publié du même jeu, qui pourra être republié." : "Aucun relief publié n'est remplacé.",
  ];
}

export const MOTIF_MIN = 10;
export const MOTIF_MAX = 500;
/** Motif prêt à l'envoi, ou `null` : la même règle que le serveur, le bouton ne s'ouvre pas sur un motif refusé. */
export const motifValable = (t: string): string | null => motifEcrit(t, MOTIF_MIN, MOTIF_MAX);

export function resumeSection(n: number): string {
  return n === 0 ? "Aucune version" : accord(n, "version", "versions");
}
