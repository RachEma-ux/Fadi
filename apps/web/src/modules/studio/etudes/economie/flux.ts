/**
 * ECO-L07 : flux par période, logique d'affichage. Pur : ni React ni DOM.
 *
 * Les flux sont ceux du contrat (`fluxScenario`) ; la VAN et le TRI, ceux de la fonction S02 (`evaluerScenario`),
 * appliquée aux soldes enregistrés. Aucun taux, pas ni horizon n'est proposé.
 */
import type { FluxScenario, PosteEconomique, ScenarioEconomique } from "@parcours/domain-model";
import { evaluerScenario, nombreHypothese } from "../scenario-economique";
import { MESSAGES_ESTIMATION as ME, MESSAGES_FLUX as M, TEXTES_CHIFFRES_STUDIO06 } from "./messages";

type Langue = keyof typeof TEXTES_CHIFFRES_STUDIO06;
type Actualisation = NonNullable<ScenarioEconomique["actualisation"]>;
const gabarit = (t: string, ...v: string[]) => v.reduce((r, x, i) => r.replace(`{${i}}`, () => x), t);

/** Rappel des conventions de Cadrer en tête du bloc (texte rendu dans la langue, hors traduction). */
export function cadreFlux(pas: "mois" | "annee", horizon: number, date: string | null, langue: Langue): string {
  const T = TEXTES_CHIFFRES_STUDIO06[langue];
  const p = pas === "annee" ? T.annee : T.mois;
  // Une seule période : gabarit au singulier.
  if (horizon === 1) return date === null ? gabarit(T.cadreFluxUneSansDate, p) : gabarit(T.cadreFluxUne, p, date);
  return date === null ? gabarit(T.cadreFluxSansDate, p, String(horizon)) : gabarit(T.cadreFlux, p, String(horizon), date);
}

/** Motifs des flux incomplets, poste par poste (les postes sans échéancier regroupés). */
export function motifsFlux(f: Extract<FluxScenario, { ok: true }>, postes: readonly PosteEconomique[]): string[] {
  const parId = new Map(postes.map((p) => [p.id, p]));
  const nom = (id: string) => parId.get(id)?.libelle ?? id;
  const motifs: string[] = [];
  const sans = f.incomplets.filter((i) => i.motif === "sans-echeancier").map((i) => `« ${nom(i.poste)} »`);
  for (const i of f.incomplets) {
    if (i.motif === "non-valorise") {
      const periodes = (parId.get(i.poste)?.echeancier ?? []).map((e) => e.periode).sort((a, b) => a - b);
      motifs.push(gabarit(periodes.length > 1 ? M.incompletPeriodes : M.incompletPeriode, nom(i.poste), periodes.join(", ")));
    } else if (i.motif === "echeancier-invalide") motifs.push(gabarit(M.echeancierInvalide, nom(i.poste)));
    else if (i.motif === "hors-horizon") motifs.push(gabarit(M.horsHorizon, nom(i.poste)));
    else if (i.motif === "sens-absent") motifs.push(gabarit(M.sensAbsent, nom(i.poste)));
  }
  if (sans.length) motifs.push(gabarit(M.sansEcheancier, sans.join(", ")));
  return motifs;
}

export interface SaisieTaux { readonly taux: string; readonly justification: string }

export const saisieDeTaux = (a: Actualisation | undefined): SaisieTaux =>
  ({ taux: a ? String(a.tauxPourcent) : "", justification: a?.justification ?? "" });

/** Taux du document ; l'auteur est fixé par le serveur. Incomplet ou invalide : aucun taux n'est gardé. */
export function tauxDeSaisie(s: SaisieTaux): { etat: "vide" } | { etat: "incomplet"; motif: string } | { etat: "saisi"; actualisation: Actualisation } {
  if (!s.taux.trim() && !s.justification.trim()) return { etat: "vide" };
  const t = nombreHypothese(s.taux);
  if (t === null || t <= -100) return { etat: "incomplet", motif: M.tauxInvalide };
  if (!s.justification.trim()) return { etat: "incomplet", motif: M.tauxAbsent };
  return { etat: "saisi", actualisation: { tauxPourcent: t, justification: s.justification.trim(), auteur: "compte-connecte" } };
}

export interface IndicateursFlux { van: number | null; tri: number | null; motifVan: string | null; motifTri: string | null }

/** VAN et TRI des soldes ; chaque absence a sa cause, rien n'est complété. */
export function indicateursFlux(f: FluxScenario, devise: string | null, actualisation: Actualisation | undefined,
  postes: readonly PosteEconomique[]): IndicateursFlux {
  const absent = (motif: string): IndicateursFlux => ({ van: null, tri: null, motifVan: motif, motifTri: motif });
  if (!f.ok) return absent(f.motif === "aucun-poste" ? M.aucunPoste : M.sansCadre);
  if (devise === null) return absent(ME.motifDeviseNonDeclaree);
  const motifs = motifsFlux(f, postes);
  if (motifs.length) return absent(motifs[0]!);
  // Moins de deux périodes (horizon nul) : ni actualisation ni taux interne n'ont de sens.
  if (f.periodes.length < 2) return absent(M.deuxPeriodes);
  const soldes = f.periodes.map((p) => p.solde!);
  const r = evaluerScenario({ devise, periode: f.pas, tauxPourcent: actualisation?.tauxPourcent ?? null, flux: soldes }, 1201);
  return {
    van: r.van, tri: r.triPourcent,
    motifVan: r.van !== null ? null : actualisation ? M.vanHorsPlage : M.tauxAbsent,
    motifTri: r.triPourcent !== null ? null : M.triAbsent,
  };
}
