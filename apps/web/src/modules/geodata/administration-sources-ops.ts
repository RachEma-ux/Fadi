/**
 * B7-3 · écran « Sources d'acquisition » (☰ › Administration GeoData) : opérations pures. Activer rattache une source à
 * une fiche approuvée ; couper révoque l'activation sans rien effacer. Aucun quota par source n'existe : l'écran montre
 * les budgets des plans d'acquisition, « Non évalué » quand il n'y en a pas.
 */
import { estEtatPlan, LIBELLES_ETATS_PLAN, LIBELLES_MOTIFS_ACTIVATION, LIBELLES_USAGES, USAGES, type DroitsVersion, type MotifActivation, type TypeCible } from "@parcours/geodata-model";
import { dateFr } from "./administration-versions-ops";
import { nombreFr } from "./jeu-contexte-ops";

export interface PlanBudget { readonly etat: string; readonly octets: number; readonly requetes: number }
export interface SourceAdministreeRecue {
  readonly id: string; readonly producteur: string; readonly jeu: string; readonly territoire: string; readonly licenceIndicative: string;
  readonly activation: {
    readonly le: string; readonly motif: string; readonly couverturePreuve: string; readonly qualitePreuve: string | null;
    readonly fiche: string | null; readonly licence: string | null; readonly droits: DroitsVersion;
  } | null;
  readonly revocation: { readonly le: string; readonly motif: string | null } | null;
  readonly plans: readonly PlanBudget[]; readonly plansPrives: number; readonly plansEnService: number;
}
export interface FicheActivableRecue { readonly type: TypeCible; readonly fiche: string; readonly titre: string; readonly licence: string | null; readonly motifs: readonly MotifActivation[] }

export type EtatSource = "active" | "coupee" | "jamais";
export const etatSource = (s: Pick<SourceAdministreeRecue, "activation" | "revocation">): EtatSource => (s.activation ? "active" : s.revocation ? "coupee" : "jamais");
export const SECTIONS_SOURCES: readonly { readonly etat: EtatSource; readonly titre: string }[] = [
  { etat: "active", titre: "Sources activées" }, { etat: "coupee", titre: "Sources coupées" }, { etat: "jamais", titre: "Sources jamais activées" },
];
export const resumeSources = (n: number): string => (n === 0 ? "Aucune source" : n === 1 ? "1 source" : `${nombreFr(n)} sources`);

const plat = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Recherche dans le producteur, le jeu et le territoire, sans égard aux accents ni à la casse. */
export function filtrerSources(sources: readonly SourceAdministreeRecue[], recherche: string): readonly SourceAdministreeRecue[] {
  const mots = plat(recherche).split(/\s+/).filter(Boolean);
  return mots.length ? sources.filter((s) => { const t = plat(`${s.producteur} ${s.jeu} ${s.territoire}`); return mots.every((m) => t.includes(m)); }) : sources;
}

export function phraseActivation(s: Pick<SourceAdministreeRecue, "activation" | "revocation">): string {
  const e = etatSource(s);
  if (e === "jamais") return "Jamais activée";
  const d = dateFr(e === "active" ? s.activation!.le : s.revocation!.le);
  return !d ? "Date : Non évalué" : e === "active" ? `Activée le ${d}` : `Coupée le ${d}`;
}

/** Budget d'un plan : mégaoctets à partir de 0,1 Mo, octets en dessous. */
export function phraseBudget(p: Pick<PlanBudget, "octets" | "requetes">): string {
  const dixiemes = Math.round(p.octets / 100_000);
  const [entier, reste] = [Math.floor(dixiemes / 10), dixiemes % 10];
  const volume = p.octets >= 100_000 ? `${nombreFr(entier)}${reste ? `,${reste}` : ""} Mo` : `${nombreFr(p.octets)} octets`;
  return p.requetes === 1 ? `Budget : ${volume} et 1 requête.` : p.requetes === 0 ? `Budget : ${volume}, aucune requête.` : `Budget : ${volume} et ${nombreFr(p.requetes)} requêtes.`;
}
export const etatPlan = (e: string): string => (estEtatPlan(e) ? LIBELLES_ETATS_PLAN[e] : "Non évalué");

/** Plans privés : comptés, jamais détaillés. */
export const phrasePlansPrives = (n: number): string | null =>
  n === 0 ? null : n === 1 ? "1 plan privé, dont le budget n'est pas montré." : `${nombreFr(n)} plans privés, dont les budgets ne sont pas montrés.`;

/** Usages que la licence n'autorise pas (refusés ou à qualifier), en mots. */
export const usagesBloques = (d: DroitsVersion): readonly string[] => USAGES.filter((u) => d[u] !== "autorise").map((u) => LIBELLES_USAGES[u]);

export const fichesActivables = (f: readonly FicheActivableRecue[]) => f.filter((x) => x.motifs.length === 0);
export const phraseFichesBloquees = (f: readonly FicheActivableRecue[]): string | null => {
  const n = f.length - fichesActivables(f).length;
  return n === 0 ? null : n === 1 ? "1 fiche n'est pas proposée : sa licence n'autorise pas l'usage commercial ou la consultation."
    : `${nombreFr(n)} fiches ne sont pas proposées : leur licence n'autorise pas l'usage commercial ou la consultation.`;
};

export interface SaisieSource { readonly cle: string; readonly couverture: string; readonly qualite: string }
export const SAISIE_SOURCE_VIDE: SaisieSource = { cle: "", couverture: "", qualite: "" };
export const PREUVE_MAX = 2000;
export const cleFiche = (f: Pick<FicheActivableRecue, "type" | "fiche">) => `${f.type}:${f.fiche}`;
const preuve = (t: string) => { const p = t.trim(); return p.length >= 3 && p.length <= PREUVE_MAX ? p : null; };

/** Corps envoyé, sans le motif ; `null` tant que la fiche ou la preuve de couverture manque. Qualité vide : non évaluée. */
export function corpsActivation(s: SaisieSource, fiches: readonly FicheActivableRecue[]) {
  const f = fichesActivables(fiches).find((x) => cleFiche(x) === s.cle);
  const couverturePreuve = preuve(s.couverture);
  const qualitePreuve = s.qualite.trim() ? preuve(s.qualite) : null;
  if (!f || !couverturePreuve || (s.qualite.trim() && !qualitePreuve)) return null;
  return { fiche: f, corps: { cible: { type: f.type, fiche: f.fiche }, couverturePreuve, qualitePreuve } };
}

export const effetActivation = (qualiteEvaluee: boolean): readonly string[] => [
  "Des plans d'acquisition pourront être préparés et autorisés pour cette source. Rien n'est téléchargé maintenant.",
  "Les droits sont relus dans la fiche approuvée, jamais saisis ici.",
  ...(qualiteEvaluee ? [] : ["Qualité : Non évalué. Les plans resteront refusés tant qu'elle n'est pas évaluée."]),
];
export function effetCoupure(s: Pick<SourceAdministreeRecue, "plansEnService">): readonly string[] {
  const n = s.plansEnService;
  return [
    n === 0 ? "Aucun plan d'acquisition n'est autorisé ou en cours." : n === 1 ? "1 plan d'acquisition est autorisé ou en cours : il sera refusé à sa prochaine action."
      : `${nombreFr(n)} plans d'acquisition sont autorisés ou en cours : ils seront refusés à leur prochaine action.`,
    "Les données déjà publiées restent publiées. Rien n'est effacé.",
    "La source pourra être activée à nouveau.",
  ];
}

export const libellesRefus = (motifs: readonly string[]): readonly string[] => motifs.map((m) => LIBELLES_MOTIFS_ACTIVATION[m as MotifActivation] ?? m);
