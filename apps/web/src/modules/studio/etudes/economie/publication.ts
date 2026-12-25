/**
 * L08c (Studio 06) : logique pure de l'onglet Publier. Lecture défensive des réponses de l'API (publications,
 * détail, transmissions), choix des comparaisons et corps de la demande de publication. Aucun montant n'est lu ici.
 */
import { lireSourcesVues, type SourceVue } from "./donnees-etude";

export type Langue = "fr" | "en";

/**
 * ECO-A17 : usage dont le refus, survenu depuis la publication, fera refuser une nouvelle publication de l'étude.
 * Même règle que le serveur à la publication : calcul puis stockage, chacun doit être `autorise` (refusé ou non
 * qualifié bloque). Une source déjà indisponible garde son propre motif : null. Les droits sont ceux que le serveur
 * relit à l'ouverture.
 */
export function usageRefuseDepuisPublication(s: Pick<SourceVue, "disponible" | "droits">): "calcul" | "stockage" | null {
  if (!s.disponible) return null;
  for (const usage of ["calcul", "stockage"] as const) if (s.droits?.[usage] !== "autorise") return usage;
  return null;
}

export interface ProjetRattache { id: string; code: string; nom: string }
export type Situation = { etat: "a-jour" } | { etat: "revision-posterieure"; scenariosModifies: string[]; scenariosRetires: string[] };
export interface PublicationListee { id: string; revision: number; publieLe: string; situation: Situation | null }
export interface PublicationDetail {
  id: string; revision: number; publieLe: string; conclusion: string | null; situation: Situation | null;
  /** Revue D #881 : une source du rapport n'est plus disponible ; le rapport n'est plus servi ni transmissible. */
  suspendue: boolean;
  /** ECO-A17 : sources figées à la publication, droits et disponibilité relus par le serveur à chaque lecture. */
  sources: SourceVue[];
}
export type EtatTransmission = "non-validee" | "approuvee" | "retiree";
export interface Transmission { id: string; etat: EtatTransmission; creeLe: string; decideLe: string | null; motif: string | null }

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const textes = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null);
const entier = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** Date du jour en heure suisse, au format de la langue (comme `dateAffichee`) : 21.12.2026 ou 21/12/2026. */
export function dateDuJour(iso: string, langue: Langue): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return langue === "en" ? `${p.day}/${p.month}/${p.year}` : `${p.day}.${p.month}.${p.year}`;
}

export function lireProjet(v: unknown): ProjetRattache | null {
  return objet(v) && texte(v.id) && typeof v.code === "string" && typeof v.nom === "string" ? { id: v.id, code: v.code, nom: v.nom } : null;
}

function lireSituation(v: unknown): Situation | null {
  if (!objet(v)) return null;
  if (v.etat === "a-jour") return { etat: "a-jour" };
  const modifies = textes(v.scenariosModifies), retires = textes(v.scenariosRetires);
  return v.etat === "revision-posterieure" && modifies && retires ? { etat: "revision-posterieure", scenariosModifies: modifies, scenariosRetires: retires } : null;
}

export function lirePublications(brut: unknown): PublicationListee[] {
  const liste = objet(brut) && Array.isArray(brut.publications) ? brut.publications : [];
  return liste.flatMap((p: unknown) => (objet(p) && texte(p.id) && entier(p.revision) && texte(p.publieLe)
    ? [{ id: p.id, revision: p.revision, publieLe: p.publieLe, situation: lireSituation(p.situation) }] : []));
}

export function lireDetail(brut: unknown): PublicationDetail | null {
  if (!objet(brut) || !texte(brut.id) || !texte(brut.publieLe) || !objet(brut.publication)) return null;
  const { publication } = brut;
  const suspendue = objet(brut.usage) && brut.usage.etat === "suspendu";
  const rapport = objet(publication.rapport) ? publication.rapport : null;
  if (!entier(publication.etudeRevision) || (!rapport && !suspendue)) return null;
  return {
    id: brut.id, revision: publication.etudeRevision, publieLe: brut.publieLe,
    conclusion: !suspendue && rapport && typeof rapport.conclusion === "string" && rapport.conclusion.length > 0 ? rapport.conclusion : null,
    situation: lireSituation(brut.situation), suspendue,
    sources: lireSourcesVues(brut.sources),
  };
}

const ETATS: readonly EtatTransmission[] = ["non-validee", "approuvee", "retiree"];
export function lireTransmissions(brut: unknown): { projet: ProjetRattache | null; transmissions: Transmission[] } {
  if (!objet(brut)) return { projet: null, transmissions: [] };
  const liste = Array.isArray(brut.transmissions) ? brut.transmissions : [];
  return {
    projet: lireProjet(brut.projet),
    transmissions: liste.flatMap((t: unknown) => (objet(t) && texte(t.id) && ETATS.includes(t.etat as EtatTransmission) && texte(t.creeLe)
      ? [{ id: t.id, etat: t.etat as EtatTransmission, creeLe: t.creeLe, decideLe: texte(t.decideLe) ? t.decideLe : null, motif: texte(t.motif) ? t.motif : null }]
      : [])),
  };
}

export interface ScenarioNomme { id: string; nom: string }
export interface Comparaison { reference: string; compare: string }
export const cleComparaison = (c: Comparaison) => JSON.stringify([c.reference, c.compare]);

/** Comparaisons proposées : chaque couple ordonné de scénarios retenus, dans l'ordre de l'étude. */
export function comparaisonsPossibles(scenarios: readonly ScenarioNomme[], retenus: ReadonlySet<string>): Comparaison[] {
  const choisis = scenarios.filter((s) => retenus.has(s.id));
  return choisis.flatMap((a) => choisis.filter((b) => b.id !== a.id).map((b) => ({ reference: a.id, compare: b.id })));
}

export interface SaisiePublication { scenarios: readonly string[]; comparaison: Comparaison | null; conclusion: string; limites: readonly string[] }

/** Corps de `POST /publications` ; `null` sans scénario retenu. Une comparaison hors des scénarios retenus est ignorée. */
export function corpsPublication(s: SaisiePublication, revision: number, requestId: string) {
  if (s.scenarios.length === 0) return null;
  const comparaison = s.comparaison && s.scenarios.includes(s.comparaison.reference) && s.scenarios.includes(s.comparaison.compare)
    && s.comparaison.reference !== s.comparaison.compare ? s.comparaison : null;
  const conclusion = s.conclusion.trim();
  return {
    requestId, revision, scenarios: [...s.scenarios], comparaison,
    conclusion: conclusion === "" ? null : conclusion,
    limites: s.limites.map((l) => l.trim()).filter((l) => l !== ""),
  };
}

/** Noms des scénarios d'une situation ; un scénario retiré de l'étude garde son identifiant. */
export const nomsScenarios = (ids: readonly string[], scenarios: readonly ScenarioNomme[]) =>
  ids.map((id) => scenarios.find((s) => s.id === id)?.nom ?? id).join(", ");
