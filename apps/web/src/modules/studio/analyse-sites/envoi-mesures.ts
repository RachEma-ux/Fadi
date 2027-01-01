/**
 * QA-29 (Studio 05) : lecture des envois d'une publication vers Studio 06 et état à afficher. Pur, sans React ni DOM.
 * Une réponse mal formée donne `null` : l'écran le dit et ne propose aucun envoi.
 */
import { NOMBRES } from "../../../lib/i18n";
import { MESSAGES_ENVOI as E } from "./messages";
import { remplir } from "./messages-recit";

export interface EnvoiLu { readonly id: string; readonly revision: number; readonly etude: string; readonly envoyeLe: string }
export interface MesureAEnvoyer { readonly rang: number; readonly valeurs: { readonly emprise: number; readonly part: number } | null }
export interface EnvoisLus {
  readonly envois: readonly EnvoiLu[];
  /** Dernier envoi d'une publication plus ancienne de la même étude. */
  readonly anterieur: EnvoiLu | null;
  readonly destinations: readonly { readonly id: string; readonly question: string }[];
  /** Révision la plus récente reçue par chaque étude du projet, s'il y en a une. */
  readonly revisions: readonly { readonly etude: string; readonly revision: number }[];
  readonly export: boolean;
  readonly motif: string | null;
  readonly mesures: readonly MesureAEnvoyer[];
  readonly couchePersonnelle: boolean;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v !== "";
const rang = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

function lireEnvoi(v: unknown): EnvoiLu | null {
  return objet(v) && texte(v.id) && rang(v.revision) && texte(v.etude) && texte(v.envoyeLe) && !Number.isNaN(Date.parse(v.envoyeLe))
    ? { id: v.id, revision: v.revision, etude: v.etude, envoyeLe: v.envoyeLe } : null;
}

function lireMesure(v: unknown): MesureAEnvoyer | null {
  if (!objet(v) || !rang(v.rang)) return null;
  if (v.valeurs === null) return { rang: v.rang, valeurs: null };
  if (!Array.isArray(v.valeurs)) return null;
  const lire = (grandeur: string) => {
    const x: unknown = (v.valeurs as unknown[]).find((y) => objet(y) && y.grandeur === grandeur);
    return objet(x) && typeof x.valeur === "number" && Number.isFinite(x.valeur) ? x.valeur : null;
  };
  const emprise = lire("numerateur");
  const part = lire("pourcentage");
  return emprise === null || part === null ? null : { rang: v.rang, valeurs: { emprise, part } };
}

const tous = <T>(liste: readonly (T | null)[]): readonly T[] | null => (liste.every((x) => x !== null) ? liste as readonly T[] : null);

export function lireEnvois(v: unknown): EnvoisLus | null {
  if (!objet(v) || !Array.isArray(v.envois) || !Array.isArray(v.destinations) || !Array.isArray(v.revisions) || typeof v.export !== "boolean"
    || typeof v.couchePersonnelle !== "boolean" || !(v.motif === null || texte(v.motif))) return null;
  const envois = tous(v.envois.map(lireEnvoi));
  const anterieur = v.anterieur === null ? null : lireEnvoi(v.anterieur);
  const destinations = tous(v.destinations.map((d: unknown) => (objet(d) && texte(d.id) && typeof d.question === "string" ? { id: d.id, question: d.question } : null)));
  const revisions = tous(v.revisions.map((r: unknown) => (objet(r) && texte(r.etude) && rang(r.revision) ? { etude: r.etude, revision: r.revision } : null)));
  const brutes = v.contenu === null ? [] : objet(v.contenu) && Array.isArray(v.contenu.mesures) ? v.contenu.mesures : null;
  const mesures = brutes && tous(brutes.map(lireMesure));
  if (!envois || !destinations || !revisions || !mesures || (v.anterieur !== null && anterieur === null)) return null;
  return { envois, anterieur, destinations, revisions, export: v.export, motif: v.motif, mesures, couchePersonnelle: v.couchePersonnelle };
}

export interface SituationEnvoi {
  readonly etat: "non-envoyee" | "recue" | "nouvelle-revision" | "refuse" | "sans-mesure" | "sans-etude";
  /** Études du projet qui n'ont pas encore reçu cette publication. */
  readonly restantes: EnvoisLus["destinations"];
  /** Pourquoi rien ne part et quoi faire ; `null` si l'envoi est permis. */
  readonly refus: { readonly pourquoi: string; readonly quoiFaire: string } | null;
}

function refusEnvoi(e: EnvoisLus): SituationEnvoi["refus"] {
  if (e.motif === "source_reference_unavailable") return { pourquoi: E.refusSource, quoiFaire: E.resoudreSource };
  if (e.motif !== null && e.motif !== "no_measure") return { pourquoi: E.refusRecit, quoiFaire: E.resoudreRecit };
  return e.export ? null : { pourquoi: E.refusExport, quoiFaire: E.resoudreExport };
}

export function situationEnvoi(e: EnvoisLus): SituationEnvoi {
  const recues = new Set(e.envois.map((x) => x.etude));
  const restantes = e.destinations.filter((d) => !recues.has(d.id));
  const refus = refusEnvoi(e);
  const etat = e.motif === "no_measure" ? "sans-mesure" : refus ? "refuse" : e.envois.length > 0 ? "recue"
    : restantes.length === 0 ? "sans-etude" : e.anterieur ? "nouvelle-revision" : "non-envoyee";
  return { etat, restantes, refus };
}

/** Études du projet qui n'ont pas reçu la même révision, la plus récente d'abord ; vide si toutes ont la même. */
export function revisionsDifferentes(e: EnvoisLus): readonly { readonly etude: string; readonly question: string; readonly revision: number }[] {
  if (new Set(e.revisions.map((r) => r.revision)).size < 2) return [];
  return e.revisions.flatMap((r) => { const d = e.destinations.find((x) => x.id === r.etude); return d ? [{ etude: r.etude, question: d.question, revision: r.revision }] : []; })
    .sort((a, b) => b.revision - a.revision);
}

/** Étude proposée d'abord : celle restée à la révision la plus ancienne si elles diffèrent, sinon celle du dernier envoi. */
export function destinationProposee(e: EnvoisLus, restantes: EnvoisLus["destinations"]): string {
  const [ancienne] = revisionsDifferentes(e).length === 0 ? [] : e.revisions.filter((r) => restantes.some((d) => d.id === r.etude)).sort((a, b) => a.revision - b.revision);
  return ancienne?.etude ?? (restantes.find((d) => d.id === e.anterieur?.etude) ?? restantes[0])?.id ?? "";
}

/** La section s'ouvre d'elle-même sur un refus, sur deux révisions différentes, ou quand une révision n'est pas partie après une première remise. */
export const ouvrirEnvoi = (e: EnvoisLus | null): boolean => {
  const etat = e && situationEnvoi(e).etat;
  return etat === "refuse" || etat === "nouvelle-revision" || (e !== null && revisionsDifferentes(e).length > 0);
};

export function resumeEnvoi(e: EnvoisLus | null, revision: number): string {
  if (!e) return E.resumeIllisible;
  const { etat } = situationEnvoi(e);
  return etat === "refuse" ? E.resumeRefuse : etat === "sans-mesure" ? E.resumeSansMesure : etat === "sans-etude" ? E.resumeSansEtude
    : etat === "recue" && revisionsDifferentes(e).length > 0 ? E.resumeDifferentes : remplir(etat === "recue" ? E.resumeRecue : E.resumeNonEnvoyee, String(revision));
}

/** Écrit à la française, l'unité ne se sépare jamais du nombre ; la traduction convertit la phrase entière. */
export function valeurMesure(m: MesureAEnvoyer): string {
  if (!m.valeurs) return E.nonEvaluee;
  const { emprise } = m.valeurs;
  const part = m.valeurs.part.toLocaleString(NOMBRES, { maximumFractionDigits: 2 });
  const phrase = emprise > 0 && emprise < 0.5 ? remplir(E.valeurFaible, part)
    : remplir(E.valeur, emprise.toLocaleString(NOMBRES, { maximumFractionDigits: 0 }), part);
  return phrase.replace(/(\d) (?=m²|%)/g, "$1\u00a0");
}

export const instantEnvoi = (iso: string) => new Date(iso).toLocaleString("fr-CH", {
  timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
