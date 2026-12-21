/**
 * ECO-L05 : diagnostic territorial et demande potentielle, logique de saisie et d'affichage. Pur : ni React ni DOM.
 *
 * Les calculs sont ceux du contrat (`evaluerAgregation`, `evaluerDemande`) ; ici, seulement la lecture des
 * saisies et les motifs affichés. Aucun territoire, effectif, part ou taux n'est proposé.
 */
import {
  UNITE_POURCENT, type Agregation, type DemandePotentielle, type DiagnosticTerritorial, type EtapeDemande, type EvaluationDemande,
  type Indicateur, type MethodeAgregation, type NatureEtape, type NatureIndicateur, type ResultatAgregation, type RoleTerritoire,
  type ScenarioEconomique, type SourceEconomique, type Territoire,
} from "@parcours/domain-model";
import { identifiantLibre, valeurDeSaisie, type SaisieValeur } from "./estimation";
import { MESSAGES_DIAGNOSTIC as M } from "./messages";

const gabarit = (t: string, ...v: string[]) => v.reduce((r, x, i) => r.replace(`{${i}}`, () => x), t);
type Lecture<T> = { ok: true; valeur: T } | { ok: false; motif: string };

export const ROLES: Record<RoleTerritoire, string> = {
  "zone-projet": M.zoneProjet, "zone-chalandise": M.zoneChalandise, "unite-statistique": M.uniteStatistique,
};
export const NATURES: Record<NatureIndicateur, string> = { effectif: M.effectif, part: M.part, moyenne: M.moyenne, taux: M.taux };
export const METHODES: Record<MethodeAgregation, string> = {
  somme: M.somme, "moyenne-ponderee": M.moyennePonderee, "moyenne-simple": M.moyenneSimple,
};
export const NATURES_ETAPE: Record<NatureEtape, string> = { segment: M.segment, besoin: M.besoin, acces: M.acces, comportement: M.comportement };

export interface SaisieTerritoire { readonly nom: string; readonly role: RoleTerritoire; readonly decoupage: string; readonly inclusDans: string }
export const territoireVide = (): SaisieTerritoire => ({ nom: "", role: "zone-projet", decoupage: "", inclusDans: "" });

export function territoireDeSaisie(s: SaisieTerritoire, d: DiagnosticTerritorial): Lecture<Territoire> {
  if (!s.nom.trim() || !s.decoupage.trim()) return { ok: false, motif: M.motifNom };
  const id = identifiantLibre(d.territoires.map((t) => t.id), "t");
  return { ok: true, valeur: { id, nom: s.nom.trim(), role: s.role, decoupage: s.decoupage.trim(), ...(s.inclusDans ? { inclusDans: s.inclusDans } : {}) } };
}

export interface SaisieIndicateur {
  readonly definition: string; readonly territoire: string; readonly periode: string; readonly nature: NatureIndicateur;
  readonly valeur: SaisieValeur; readonly denominateur: string;
}
const valeurVide = (): SaisieValeur => ({ etat: "hypothese", valeur: "", unite: "", justification: "", source: "", motif: "" });
export const indicateurVide = (): SaisieIndicateur => ({ definition: "", territoire: "", periode: "", nature: "effectif", valeur: valeurVide(), denominateur: "" });

export function indicateurDeSaisie(s: SaisieIndicateur, d: DiagnosticTerritorial, sources: readonly SourceEconomique[]): Lecture<Indicateur> {
  if (!s.definition.trim() || !s.territoire || !s.periode.trim()) return { ok: false, motif: M.motifIndicateur };
  const v = valeurDeSaisie(s.valeur, sources);
  if (!v.ok) return v;
  if (s.denominateur) {
    const den = d.indicateurs.find((i) => i.id === s.denominateur);
    if (!den || den.nature !== "effectif" || den.territoire !== s.territoire) return { ok: false, motif: M.motifDenominateur };
  }
  const id = identifiantLibre(d.indicateurs.map((i) => i.id), "i");
  return {
    ok: true,
    valeur: {
      id, definition: s.definition.trim(), territoire: s.territoire, periode: s.periode.trim(), nature: s.nature, valeur: v.valeur,
      ...(s.nature !== "effectif" && s.denominateur ? { denominateur: s.denominateur } : {}),
    },
  };
}

export interface SaisieAgregation {
  readonly nom: string; readonly methode: MethodeAgregation; readonly indicateurs: readonly string[];
  readonly enonce: string; readonly justification: string;
}
export const agregationVide = (): SaisieAgregation => ({ nom: "", methode: "somme", indicateurs: [], enonce: "", justification: "" });

export function agregationDeSaisie(s: SaisieAgregation, d: DiagnosticTerritorial): Lecture<Agregation> {
  if (!s.nom.trim() || s.indicateurs.length < 2) return { ok: false, motif: M.motifAgregation };
  const enonce = s.enonce.trim(), justification = s.justification.trim();
  if ((enonce === "") !== (justification === "")) return { ok: false, motif: M.motifTransformation };
  const id = identifiantLibre(d.agregations.map((a) => a.id), "a");
  return {
    ok: true,
    valeur: {
      id, nom: s.nom.trim(), methode: s.methode, indicateurs: [...s.indicateurs],
      ...(enonce ? { transformation: { enonce, justification, auteur: "compte-connecte" } } : {}),
    },
  };
}

export interface SaisieEtape { readonly nature: NatureEtape; readonly enonce: string; readonly taux: SaisieValeur }
export const etapeVide = (): SaisieEtape => ({ nature: "segment", enonce: "", taux: { ...valeurVide(), unite: UNITE_POURCENT } });

/** Le taux d'une étape est toujours un pourcentage : l'unité n'est pas saisie. */
export function etapeDeSaisie(s: SaisieEtape, existantes: readonly EtapeDemande[], sources: readonly SourceEconomique[]): Lecture<EtapeDemande> {
  if (!s.enonce.trim()) return { ok: false, motif: M.motifEtape };
  const v = valeurDeSaisie({ ...s.taux, unite: UNITE_POURCENT }, sources);
  if (!v.ok) return v;
  return { ok: true, valeur: { id: identifiantLibre(existantes.map((e) => e.id), "e"), nature: s.nature, enonce: s.enonce.trim(), taux: v.valeur } };
}

/** Éléments du diagnostic qui renvoient à un territoire, un indicateur ou une agrégation. */
export function renvois(d: DiagnosticTerritorial, type: "territoire" | "indicateur" | "agregation", id: string): string[] {
  if (type === "territoire") {
    return [...d.territoires.filter((t) => t.inclusDans === id).map((t) => t.id), ...d.indicateurs.filter((i) => i.territoire === id).map((i) => i.id)];
  }
  if (type === "indicateur") {
    return [
      ...d.indicateurs.filter((i) => i.denominateur === id).map((i) => i.id),
      ...d.agregations.filter((a) => a.indicateurs.includes(id)).map((a) => a.id),
      ...d.demandes.filter((x) => x.base.type === "indicateur" && x.base.id === id).map((x) => x.id),
    ];
  }
  return d.demandes.filter((x) => x.base.type === "agregation" && x.base.id === id).map((x) => x.id);
}

/** Retire un élément s'il n'est la cible d'aucun renvoi ; sinon le motif dit pourquoi. */
export function sansElement(d: DiagnosticTerritorial, type: "territoire" | "indicateur" | "agregation", id: string, nom: string): Lecture<DiagnosticTerritorial> {
  if (renvois(d, type, id).length) return { ok: false, motif: gabarit(M.renvoi, nom) };
  if (type === "territoire") return { ok: true, valeur: { ...d, territoires: d.territoires.filter((t) => t.id !== id) } };
  if (type === "indicateur") return { ok: true, valeur: { ...d, indicateurs: d.indicateurs.filter((i) => i.id !== id) } };
  return { ok: true, valeur: { ...d, agregations: d.agregations.filter((a) => a.id !== id) } };
}

/** Une demande dont le scénario a été retiré disparaît avec lui (comme les plages de sensibilité). */
export function sansDemandesOrphelines(d: DiagnosticTerritorial, scenarios: readonly ScenarioEconomique[]): DiagnosticTerritorial {
  const ids = new Set(scenarios.map((s) => s.id));
  const demandes = d.demandes.filter((x) => ids.has(x.scenario));
  return demandes.length === d.demandes.length ? d : { ...d, demandes };
}

export const estVide = (d: DiagnosticTerritorial) =>
  d.territoires.length === 0 && d.indicateurs.length === 0 && d.agregations.length === 0 && d.demandes.length === 0;

const MOTIFS_AGREGATION: Record<Extract<ResultatAgregation, { ok: false }>["motif"], string> = {
  "moyenne-simple": M.refusMoyenneSimple,
  "somme-de-parts": M.refusSommeDeParts,
  "ponderation-d-effectifs": M.refusPonderationEffectifs,
  "natures-differentes": M.refusNatures,
  "definitions-differentes": M.refusDefinitions,
  "periodes-differentes": M.refusPeriodes,
  "unites-differentes": M.refusUnites,
  "territoires-non-disjoints": M.refusTerritoires,
  "denominateur-absent": M.refusDenominateurAbsent,
  "denominateur-incompatible": M.refusDenominateurIncompatible,
  "valeur-non-evaluee": M.refusValeur,
  "indicateur-inconnu": M.refusInconnu,
};
export const motifAgregation = (r: Extract<ResultatAgregation, { ok: false }>) => MOTIFS_AGREGATION[r.motif];

/** Bases possibles d'une chaîne de demande : effectifs déclarés et agrégations d'effectifs. */
export function basesPossibles(d: DiagnosticTerritorial): { cle: string; base: DemandePotentielle["base"]; libelle: string }[] {
  const nomTerritoire = new Map(d.territoires.map((t) => [t.id, t.nom]));
  return [
    ...d.indicateurs.filter((i) => i.nature === "effectif").map((i) => ({
      cle: `indicateur:${i.id}`, base: { type: "indicateur" as const, id: i.id }, libelle: `${i.definition}, ${nomTerritoire.get(i.territoire) ?? i.territoire}, ${i.periode}`,
    })),
    ...d.agregations.filter((a) => a.methode === "somme").map((a) => ({ cle: `agregation:${a.id}`, base: { type: "agregation" as const, id: a.id }, libelle: a.nom })),
  ];
}

export function motifDemande(e: EvaluationDemande, d: DemandePotentielle): string | null {
  if (!e.motif) return null;
  const nom = d.etapes.find((x) => x.id === e.motif!.detail)?.enonce ?? e.motif.detail;
  switch (e.motif.code) {
    case "base-inconnue": return M.motifBaseInconnue;
    case "base-non-evaluee": return M.motifBaseNonEvaluee;
    case "base-non-effectif": return M.motifBaseNonEffectif;
    case "etape-sans-taux": return gabarit(M.motifEtapeSansTaux, nom);
    case "taux-invalide": return gabarit(M.motifTauxInvalide, nom);
  }
}

/** Rubriques Démographie et Demande des onglets Données et Analyser, selon l'état réel du diagnostic. */
export function rubriquesDiagnostic(d: DiagnosticTerritorial, evaluees: number): { demographie: string | null; demande: string | null } {
  const n = d.indicateurs.length;
  return {
    demographie: n === 0 ? null : n === 1 ? M.rubriqueIndicateur : gabarit(M.rubriqueIndicateurs, String(n)),
    demande: evaluees === 0 ? null : evaluees === 1 ? M.rubriqueDemande : gabarit(M.rubriqueDemandes, String(evaluees)),
  };
}
