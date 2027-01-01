/**
 * Ombres d'un lien de consultation (EXT-287) : ce que la copie reçue permet de calculer, et les heures que l'auteur a figées.
 * Lecture seule. Une copie sans emplacement, ou sans la rubrique « Étude d'ombres », ne propose rien : ni calcul, ni heure.
 */
import { type Emplacement, nordEstEvalue } from "./emplacement.js";
import type { Modele } from "./geometrie-libre.js";
import { OMBRE_ECRITE } from "./ombres-capturees.js";
import { lireDossierConsultation } from "./planche-c3-consultation.js";
import { auPole, estFuseauLieu, positionSoleil, rangDuJour } from "./soleil-l5.js";
import { tracesSolairesDe } from "./traces-solaires.js";

export interface InstantOmbres {
  readonly annee: number;
  /** Jour de l'année (1–366). */
  readonly jour: number;
  /** Heure décimale (0–24), légale si l'emplacement a un fuseau, sinon solaire. */
  readonly heure: number;
}
export type OmbresDuLien =
  | { readonly etat: "pret"; readonly emplacement: Emplacement; readonly heures: readonly InstantOmbres[] }
  | { readonly etat: "non-evalue"; readonly motif: "nord" | "pole" | "fuseau" };

/** Heures des ombres capturées et des scènes, sans doublon, dans l'ordre du temps. */
export function heuresFigees(m: Modele): InstantOmbres[] {
  const { ombre } = tracesSolairesDe(m);
  const lues = new Map<string, InstantOmbres>();
  const ajouter = (i: InstantOmbres) => void lues.set(`${i.annee}:${i.jour}:${Math.round(i.heure * 60)}`, i);
  for (const o of Object.values(m.racine.occurrences)) {
    const e = ombre(o) ? OMBRE_ECRITE.exec(m.definitions[o.definition]?.description ?? "") : null;
    if (!e) continue;
    const [jour, mois, annee, h, mn] = e.slice(1).map(Number) as [number, number, number, number, number];
    ajouter({ annee, jour: rangDuJour(annee, mois, jour), heure: h + mn / 60 });
  }
  // Sans année, la date d'une scène ne désigne pas un jour : elle n'est pas proposée.
  for (const { soleil } of Object.values(m.annotations?.scenes ?? {})) if (soleil?.annee !== undefined) ajouter({ annee: soleil.annee, jour: soleil.jour, heure: soleil.heure });
  return [...lues.values()].sort((a, b) => a.annee - b.annee || a.jour - b.jour || a.heure - b.heure);
}

/** `null` : rien à proposer. Un nord à 0° sans statut ne se distingue pas du défaut : il reste non évalué. */
export function ombresDuLien(m: Modele): OmbresDuLien | null {
  const d = lireDossierConsultation(m), e = m.annotations?.reglages?.emplacement;
  if (!d?.position || !d.rubriques.includes("ombres") || !e) return null;
  if (auPole(e.latitude)) return { etat: "non-evalue", motif: "pole" };
  if (!nordEstEvalue(e, null)) return { etat: "non-evalue", motif: "nord" };
  if (e.fuseau && !estFuseauLieu(e.fuseau)) return { etat: "non-evalue", motif: "fuseau" };
  return { etat: "pret", emplacement: e, heures: heuresFigees(m) };
}

/** Années proposées autour de l'année en cours ; celles des heures choisies par l'auteur y sont toujours. */
const ANNEES_AUTOUR = 20;
export function anneesProposees(heures: readonly InstantOmbres[], courante: number): { readonly min: number; readonly max: number } {
  const annees = heures.map((h) => h.annee);
  return { min: Math.max(1970, Math.min(courante - ANNEES_AUTOUR, ...annees)), max: Math.min(2100, Math.max(courante + ANNEES_AUTOUR, ...annees)) };
}

/** Pas du rejeu d'une journée (heures). */
export const PAS_REJEU = 0.25;
/**
 * Heures d'une journée où le soleil est levé, au pas du rejeu. `decalage` : minutes du fuseau à cette heure ; `null` : heure
 * qui n'existe pas ou existe deux fois ce jour-là, sautée ; absent : heure solaire.
 */
export function heuresSoleilLeve(e: Emplacement, annee: number, date: { readonly mois: number; readonly jour: number }, decalage?: (heure: number) => number | null): number[] {
  const heures: number[] = [];
  for (let heure = 0; heure < 24; heure += PAS_REJEU) {
    const minutes = decalage ? decalage(heure) : undefined;
    if (minutes === null) continue;
    if (positionSoleil({ annee, ...date, heure, decalageMinutes: minutes ?? null, latitude: e.latitude, longitude: e.longitude }).hauteur > 0) heures.push(heure);
  }
  return heures;
}
