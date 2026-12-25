/**
 * Studio 06 · Analyse économique · ECO-L08a : rapport, publication figée et transmission au Parcours (modèle pur).
 *
 * Pur : ni React, ni DOM, ni base, ni réseau, ni hachage (l'empreinte SHA-256 est calculée par l'appelant sur
 * `contenuCanonique`). Concept 06 §9 et §10, critères ECO-A18 et ECO-A19.
 *
 * - Le rapport est composé depuis une révision de l'étude : question, périmètre, conventions, manifeste des sources
 *   (références seulement), hypothèses, méthode versionnée, résultats gelés des scénarios retenus, flux, sensibilités,
 *   comparaison éventuelle, limites (calculées et déclarées) et conclusion de l'auteur. Rien n'est recalculé après
 *   composition ; rien n'est ajouté à la place de l'auteur (une conclusion absente reste absente).
 * - Rien n'y est présenté comme validé : l'examen métier et la diffusion sont des statuts indépendants, posés à
 *   « non examiné » et « non diffusé ». Seule une décision K5 approuvée, relue par le serveur, vaut validation.
 * - Une publication est figée (gelée en mémoire, liée à l'empreinte de son contenu). Une étude modifiée donne une
 *   nouvelle révision et une nouvelle publication ; l'ancienne reste lisible telle quelle (ECO-A18).
 * - La transmission au Parcours passe par le contrat K5 : références de l'étude et de la conclusion avec leurs
 *   empreintes, sans copie ni recalcul des montants (ECO-A19). Une étude autonome n'a pas de projet : elle n'est pas
 *   transmissible (aucun projet fictif, concept §9).
 */
import type { ContenuK5, PorteeK5 } from "./contrat-etudes-studio-k5.js";
import type { ReferenceEtudeStudio } from "./reference-etude-studio.js";
import { texteContrat } from "./reference-modele.js";
import { empreinteContratValide } from "./validation-contrat.js";
import { comparerScenarios, evaluerSensibilite, type ComparaisonScenarios, type RefusSensibilite, type ResultatSensibilite } from "./studio06-comparaison.js";
import {
  canonique, cleCalculScenario, conventionsManquantes, METHODE_VALORISATION, produireResultat,
  type ConventionsEconomiques, type EtudeEconomique, type ResultatEconomique, type SourceEconomique,
} from "./studio06-etude.js";
import { fluxScenario, type FluxScenario } from "./studio06-flux.js";
import { controlerLiensMetre, type ProblemeLienMetre } from "./studio06-metres.js";

export const FORMAT_RAPPORT_ECONOMIQUE = "studio06.rapport-economique/1" as const;
export const FORMAT_PUBLICATION_ECONOMIQUE = "studio06.publication-economique/1" as const;

/** Texte rédigé par l'auteur ; jamais complété par le modèle. */
export interface RedactionRapport {
  readonly conclusion: string | null;
  readonly limites: readonly string[];
}

export interface ScenarioRapport {
  readonly id: string;
  readonly nom: string;
  readonly revision: number;
  readonly hypotheses: EtudeEconomique["scenarios"][number]["hypotheses"];
  /** Résultat gelé, avec la clé de ses entrées (§7). */
  readonly resultat: ResultatEconomique;
  readonly flux: FluxScenario;
  readonly sensibilites: readonly ({ readonly ok: true; readonly resultat: ResultatSensibilite } | { readonly ok: false; readonly refus: RefusSensibilite })[];
}

export interface LimitesRapport {
  readonly conventionsManquantes: readonly (keyof ConventionsEconomiques)[];
  /** Scénarios dont une partie des postes comptés n'est pas valorisée (ECO-A22). */
  readonly couverturesPartielles: readonly { readonly scenario: string; readonly valorises: number; readonly comptes: number }[];
  /** Scénarios retenus sans aucun poste compté : ni montant ni flux évalués, ils rendent la couverture partielle. */
  readonly scenariosNonEvalues: readonly string[];
  readonly avertissements: readonly { readonly scenario: string; readonly code: string; readonly poste: string; readonly detail: string }[];
  readonly liensMetre: readonly ({ readonly scenario: string } & ProblemeLienMetre)[];
  /** Limites d'usage déclarées par l'auteur. */
  readonly declarees: readonly string[];
}

/** Statuts indépendants (§9) : l'exécution du calcul ne vaut ni examen ni diffusion. */
export interface StatutsRapport {
  readonly couverture: "complete" | "partielle" | "non-evaluee";
  readonly calcul: "execute";
  readonly examen: "non-examine";
  readonly diffusion: "non-diffuse";
}

export interface RapportEconomique {
  readonly format: typeof FORMAT_RAPPORT_ECONOMIQUE;
  readonly etudeRevision: number;
  readonly question: string;
  readonly perimetre: string;
  readonly usage: string | null;
  readonly conventions: ConventionsEconomiques;
  /** Manifeste des sources : références autorisées seulement, aucune valeur embarquée. */
  readonly sources: readonly SourceEconomique[];
  readonly methodes: readonly (typeof METHODE_VALORISATION)[];
  readonly scenarios: readonly ScenarioRapport[];
  readonly comparaison: ComparaisonScenarios | null;
  readonly limites: LimitesRapport;
  readonly conclusion: string | null;
  readonly statuts: StatutsRapport;
}

export type RefusRapport =
  | "aucun-scenario" | "scenario-inconnu" | "scenario-en-double" | "comparaison-hors-selection"
  | "conclusion-invalide" | "limite-invalide" | "rapport-non-serialisable";

const LIMITE_TEXTE = 2000;

/** Texte que la base JSON garde tel quel : ni caractère nul, ni demi-paire UTF-16 isolée. */
const TEXTE_NON_STOCKABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function textesStockables(v: unknown): boolean {
  if (typeof v === "string") return !TEXTE_NON_STOCKABLE.test(v);
  if (Array.isArray(v)) return v.every(textesStockables);
  if (v && typeof v === "object") return Object.entries(v).every(([k, x]) => textesStockables(k) && textesStockables(x));
  return true;
}

/**
 * Le rapport survit-il tel quel à son enregistrement JSON (ECO-L08b-4) ? Son contenu canonique doit être le même avant et
 * après un aller-retour JSON (aucune valeur `undefined` dans un tableau, aucun objet non JSON comme une date),
 * et ses textes doivent être stockables : sinon l'empreinte relue ne correspondrait plus et la publication deviendrait
 * illisible.
 */
export function rapportSerialisable(r: RapportEconomique): boolean {
  if (!textesStockables(r)) return false;
  try {
    return canonique(JSON.parse(JSON.stringify(r))) === canonique(r);
  } catch {
    return false;
  }
}

function geler<T>(v: T): T {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) geler((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}

/**
 * Compose le rapport d'une révision de l'étude pour les scénarios retenus, dans l'ordre donné. Composition
 * reproductible : mêmes entrées, même rapport (et même contenu canonique).
 */
export function composerRapport(
  etude: EtudeEconomique, etudeRevision: number, scenarios: readonly string[], redaction: RedactionRapport,
  comparaison: { readonly reference: string; readonly compare: string } | null = null,
): { ok: true; rapport: RapportEconomique } | { ok: false; refus: RefusRapport } {
  if (scenarios.length === 0) return { ok: false, refus: "aucun-scenario" };
  if (new Set(scenarios).size !== scenarios.length) return { ok: false, refus: "scenario-en-double" };
  if (redaction.conclusion !== null && !texteContrat(redaction.conclusion, LIMITE_TEXTE)) return { ok: false, refus: "conclusion-invalide" };
  if (redaction.limites.some((l) => !texteContrat(l, LIMITE_TEXTE))) return { ok: false, refus: "limite-invalide" };
  if (comparaison && (!scenarios.includes(comparaison.reference) || !scenarios.includes(comparaison.compare) || comparaison.reference === comparaison.compare))
    return { ok: false, refus: "comparaison-hors-selection" };

  const lignes: ScenarioRapport[] = [];
  const couverturesPartielles: LimitesRapport["couverturesPartielles"][number][] = [];
  const avertissements: LimitesRapport["avertissements"][number][] = [];
  const liensMetre: LimitesRapport["liensMetre"][number][] = [];
  for (const id of scenarios) {
    const s = etude.scenarios.find((x) => x.id === id);
    const resultat = s ? produireResultat(etude, etudeRevision, id) : null;
    if (!s || !resultat) return { ok: false, refus: "scenario-inconnu" };
    const v = resultat.valorisation;
    if (v.couverture.comptes > 0 && v.couverture.valorises < v.couverture.comptes)
      couverturesPartielles.push({ scenario: id, valorises: v.couverture.valorises, comptes: v.couverture.comptes });
    for (const a of v.avertissements) avertissements.push({ scenario: id, ...a });
    for (const p of controlerLiensMetre(s)) liensMetre.push({ scenario: id, ...p });
    lignes.push({
      id, nom: s.nom, revision: s.revision, hypotheses: s.hypotheses, resultat, flux: fluxScenario(etude, id),
      sensibilites: (etude.sensibilites ?? []).filter((x) => x.scenario === id).map((x) => evaluerSensibilite(etude, x)),
    });
  }
  const evaluees = lignes.filter((l) => l.resultat.valorisation.couverture.comptes > 0);
  const scenariosNonEvalues = lignes.filter((l) => l.resultat.valorisation.couverture.comptes === 0).map((l) => l.id);
  const couverture: StatutsRapport["couverture"] = evaluees.length === 0 ? "non-evaluee"
    : couverturesPartielles.length > 0 || scenariosNonEvalues.length > 0 ? "partielle" : "complete";
  const rapport: RapportEconomique = {
    format: FORMAT_RAPPORT_ECONOMIQUE, etudeRevision,
    question: etude.question, perimetre: etude.perimetre, usage: etude.usage, conventions: etude.conventions,
    sources: etude.sources, methodes: [METHODE_VALORISATION], scenarios: lignes,
    comparaison: comparaison ? comparerScenarios(etude, comparaison.reference, comparaison.compare) : null,
    limites: { conventionsManquantes: conventionsManquantes(etude.conventions), couverturesPartielles, scenariosNonEvalues, avertissements, liensMetre, declarees: [...redaction.limites] },
    conclusion: redaction.conclusion,
    statuts: { couverture, calcul: "execute", examen: "non-examine", diffusion: "non-diffuse" },
  };
  const copie = structuredClone(rapport);
  if (!rapportSerialisable(copie)) return { ok: false, refus: "rapport-non-serialisable" };
  return { ok: true, rapport: copie };
}

/** Contenu canonique du rapport (clés triées) : l'empreinte SHA-256 de la publication se calcule dessus. */
export function contenuCanonique(r: RapportEconomique): string {
  return canonique(r);
}

export interface PublicationEconomique {
  readonly format: typeof FORMAT_PUBLICATION_ECONOMIQUE;
  /** Identifiant de l'étude publiée et sa révision. */
  readonly etude: string;
  readonly etudeRevision: number;
  /** Rattachement de l'étude à la publication : seule une étude rattachée à un projet est transmissible (K5). */
  readonly rattachement: EtudeEconomique["rattachement"];
  readonly empreinte: string;
  /** Clés des entrées de chaque scénario au moment de la publication. */
  readonly cles: readonly { readonly scenario: string; readonly cle: string }[];
  readonly rapport: RapportEconomique;
}

export type RefusPublication = "reference-invalide" | "empreinte-invalide" | "empreinte-divergente";

/**
 * Fige un rapport en publication (ECO-A18), étude autonome comprise : elle se publie dans son rapport ; seule la
 * transmission au Parcours exige un projet. L'appelant fournit l'empreinte calculée sur `contenuCanonique` et la
 * fonction qui la recalcule (`verifier`) : une empreinte qui ne correspond pas au contenu est refusée.
 */
export function publierRapport(
  etude: EtudeEconomique, rapport: RapportEconomique, etudeId: string, empreinte: string, verifier: (contenu: string) => string,
): { ok: true; publication: PublicationEconomique } | { ok: false; refus: RefusPublication } {
  if (!texteContrat(etudeId)) return { ok: false, refus: "reference-invalide" };
  if (!empreinteContratValide(empreinte)) return { ok: false, refus: "empreinte-invalide" };
  if (verifier(contenuCanonique(rapport)) !== empreinte) return { ok: false, refus: "empreinte-divergente" };
  const cles = rapport.scenarios.map((s) => ({ scenario: s.id, cle: s.resultat.cleEntrees }));
  return {
    ok: true,
    publication: geler(structuredClone({
      format: FORMAT_PUBLICATION_ECONOMIQUE, etude: etudeId, etudeRevision: rapport.etudeRevision,
      rattachement: etude.rattachement, empreinte, cles, rapport,
    })),
  };
}

/**
 * Situation d'une publication face à l'étude courante (ECO-A18) : la publication ne change jamais ; une révision
 * postérieure est signalée, avec les scénarios dont les entrées diffèrent (nouvelle proposition, concept §10).
 */
export function situationPublication(p: Pick<PublicationEconomique, "cles" | "etudeRevision">, etude: EtudeEconomique, revisionCourante: number):
  { etat: "a-jour" } | { etat: "revision-posterieure"; scenariosModifies: string[]; scenariosRetires: string[] } {
  const modifies: string[] = [];
  const retires: string[] = [];
  for (const c of p.cles) {
    const cle = cleCalculScenario(etude, c.scenario);
    if (cle === null) retires.push(c.scenario);
    else if (cle !== c.cle) modifies.push(c.scenario);
  }
  if (revisionCourante === p.etudeRevision && modifies.length === 0 && retires.length === 0) return { etat: "a-jour" };
  return { etat: "revision-posterieure", scenariosModifies: modifies, scenariosRetires: retires };
}

/** Situation affichée d'une publication : « non évaluée », avec son motif, quand la comparaison ne peut pas se faire. */
export type SituationAffichee = ReturnType<typeof situationPublication> | { etat: "non-evaluee"; motif: "publication-illisible" | "etude-illisible" };

/** Clés figées telles qu'enregistrées ; `null` si elles sont illisibles (une publication porte au moins un scénario). */
function lireCles(brut: unknown): PublicationEconomique["cles"] | null {
  if (!Array.isArray(brut) || brut.length === 0) return null;
  // La clé est le texte canonique des entrées du scénario : sa longueur n'est pas bornée.
  const plein = (v: unknown) => typeof v === "string" && v !== "";
  const lisibles = brut.every((c: unknown) => typeof c === "object" && c !== null
    && plein((c as Record<string, unknown>)["scenario"]) && plein((c as Record<string, unknown>)["cle"]));
  return lisibles ? (brut as PublicationEconomique["cles"]) : null;
}

/**
 * (STU-365) Situation d'une publication relue de la base : des clés illisibles ou une étude actuelle illisible (`null`)
 * donnent « non évaluée », jamais une erreur ni « à jour ». Une publication illisible ne touche donc pas les autres.
 */
export function situationAffichee(p: { readonly cles: unknown; readonly etudeRevision: number }, etude: EtudeEconomique | null, revisionCourante: number): SituationAffichee {
  const cles = lireCles(p.cles);
  if (!cles) return { etat: "non-evaluee", motif: "publication-illisible" };
  if (!etude) return { etat: "non-evaluee", motif: "etude-illisible" };
  return situationPublication({ cles, etudeRevision: p.etudeRevision }, etude, revisionCourante);
}

/** Référence K5 d'une publication d'une étude rattachée : la variante est l'identifiant de la publication. */
export function referenceK5Publication(p: PublicationEconomique, publicationId: string): ReferenceEtudeStudio | null {
  if (p.rattachement.type !== "projet" || !texteContrat(publicationId)) return null;
  return { projet: p.rattachement.projectId, etude: p.etude, variante: publicationId, revision: String(p.etudeRevision) };
}

/** Publication proposée au Parcours, avec sa conclusion éventuelle (empreinte calculée par l'appelant). */
export interface PublicationTransmise {
  readonly id: string;
  readonly publication: PublicationEconomique;
  readonly conclusion: { readonly id: string; readonly empreinte: string } | null;
}

export type RefusTransmission = "aucune-publication" | "etude-autonome" | "portee-divergente" | "conclusion-absente" | "empreinte-invalide";

/**
 * Contenu K5 proposé au Parcours (ECO-A19) : références des publications et de leurs conclusions, avec empreintes,
 * sans copie de montant. Une étude autonome n'est pas transmissible (aucun projet fictif, concept §9). La décision
 * nommée n'est qu'un identifiant : sa validité (approuvée, mêmes jeux) est relue par `lireContenuK5` côté serveur,
 * jamais affirmée ici.
 */
export function contenuK5Depuis(transmises: readonly PublicationTransmise[], portee: PorteeK5, decision: string):
  { ok: true; contenu: ContenuK5 } | { ok: false; refus: RefusTransmission } {
  if (transmises.length === 0) return { ok: false, refus: "aucune-publication" };
  const etudes: ContenuK5["etudes"][number][] = [];
  const conclusions: ContenuK5["conclusions"][number][] = [];
  for (const t of transmises) {
    if (t.publication.rattachement.type !== "projet") return { ok: false, refus: "etude-autonome" };
    const ref = referenceK5Publication(t.publication, t.id);
    if (!ref || portee.dossier !== portee.projetStudio || ref.projet !== portee.projetStudio) return { ok: false, refus: "portee-divergente" };
    if (!empreinteContratValide(t.publication.empreinte)) return { ok: false, refus: "empreinte-invalide" };
    etudes.push({ ref, empreinte: t.publication.empreinte });
    if (t.conclusion === null) continue;
    const texte = t.publication.rapport.conclusion;
    if (texte === null) return { ok: false, refus: "conclusion-absente" };
    if (!empreinteContratValide(t.conclusion.empreinte)) return { ok: false, refus: "empreinte-invalide" };
    conclusions.push({ id: t.conclusion.id, source: { ...ref }, texte, empreinte: t.conclusion.empreinte });
  }
  return { ok: true, contenu: structuredClone({ decision, dossier: portee.dossier, projetStudio: portee.projetStudio, etudes, conclusions }) };
}

/**
 * Réception côté Parcours (ECO-A19) : la référence K5 acceptée désigne-t-elle exactement cette publication (même
 * révision, même empreinte) ? Si oui, le Parcours affiche les résultats et limites de la publication elle-même,
 * sans ressaisie ni recalcul.
 */
export function memePublication(p: PublicationEconomique, publicationId: string, contenu: ContenuK5): boolean {
  const ref = referenceK5Publication(p, publicationId);
  return ref !== null && contenu.etudes.some((e) => e.empreinte === p.empreinte && e.ref.projet === ref.projet
    && e.ref.etude === ref.etude && e.ref.variante === ref.variante && e.ref.revision === ref.revision);
}
