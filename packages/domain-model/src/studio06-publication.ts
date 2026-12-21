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
  | "conclusion-invalide" | "limite-invalide";

const LIMITE_TEXTE = 2000;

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
  const couverture: StatutsRapport["couverture"] = evaluees.length === 0 ? "non-evaluee" : couverturesPartielles.length > 0 ? "partielle" : "complete";
  const rapport: RapportEconomique = {
    format: FORMAT_RAPPORT_ECONOMIQUE, etudeRevision,
    question: etude.question, perimetre: etude.perimetre, usage: etude.usage, conventions: etude.conventions,
    sources: etude.sources, methodes: [METHODE_VALORISATION], scenarios: lignes,
    comparaison: comparaison ? comparerScenarios(etude, comparaison.reference, comparaison.compare) : null,
    limites: { conventionsManquantes: conventionsManquantes(etude.conventions), couverturesPartielles, avertissements, liensMetre, declarees: [...redaction.limites] },
    conclusion: redaction.conclusion,
    statuts: { couverture, calcul: "execute", examen: "non-examine", diffusion: "non-diffuse" },
  };
  return { ok: true, rapport: structuredClone(rapport) };
}

/** Contenu canonique du rapport (clés triées) : l'empreinte SHA-256 de la publication se calcule dessus. */
export function contenuCanonique(r: RapportEconomique): string {
  return canonique(r);
}

export interface PublicationEconomique {
  readonly format: typeof FORMAT_PUBLICATION_ECONOMIQUE;
  /** Référence de l'étude publiée (projet, étude, variante = scénarios retenus, révision). */
  readonly ref: ReferenceEtudeStudio;
  readonly empreinte: string;
  /** Clés des entrées de chaque scénario au moment de la publication. */
  readonly cles: readonly { readonly scenario: string; readonly cle: string }[];
  readonly rapport: RapportEconomique;
}

export type RefusPublication = "etude-autonome" | "empreinte-invalide" | "empreinte-divergente" | "reference-invalide";

/**
 * Fige un rapport en publication (ECO-A18). L'appelant fournit l'empreinte qu'il a calculée sur `contenuCanonique` et
 * la relecture de la même empreinte (`verifier`) : une empreinte qui ne correspond pas au contenu est refusée.
 * Une étude autonome n'est rattachée à aucun projet : elle se publie dans son rapport, pas vers le Parcours.
 */
export function publierRapport(
  etude: EtudeEconomique, rapport: RapportEconomique, ref: Omit<ReferenceEtudeStudio, "revision">,
  empreinte: string, verifier: (contenu: string) => string,
): { ok: true; publication: PublicationEconomique } | { ok: false; refus: RefusPublication } {
  if (etude.rattachement.type !== "projet") return { ok: false, refus: "etude-autonome" };
  if (ref.projet !== etude.rattachement.projectId || ![ref.projet, ref.etude, ref.variante].every((x) => texteContrat(x)))
    return { ok: false, refus: "reference-invalide" };
  if (!empreinteContratValide(empreinte)) return { ok: false, refus: "empreinte-invalide" };
  if (verifier(contenuCanonique(rapport)) !== empreinte) return { ok: false, refus: "empreinte-divergente" };
  const cles = rapport.scenarios.map((s) => ({ scenario: s.id, cle: s.resultat.cleEntrees }));
  return {
    ok: true,
    publication: geler(structuredClone({
      format: FORMAT_PUBLICATION_ECONOMIQUE, ref: { ...ref, revision: String(rapport.etudeRevision) }, empreinte, cles, rapport,
    })),
  };
}

/**
 * Situation d'une publication face à l'étude courante (ECO-A18) : la publication ne change jamais ; une révision
 * postérieure est signalée, avec les scénarios dont les entrées diffèrent (nouvelle proposition, concept §10).
 */
export function situationPublication(p: PublicationEconomique, etude: EtudeEconomique, revisionCourante: number):
  { etat: "a-jour" } | { etat: "revision-posterieure"; scenariosModifies: string[]; scenariosRetires: string[] } {
  const modifies: string[] = [];
  const retires: string[] = [];
  for (const c of p.cles) {
    const cle = cleCalculScenario(etude, c.scenario);
    if (cle === null) retires.push(c.scenario);
    else if (cle !== c.cle) modifies.push(c.scenario);
  }
  if (String(revisionCourante) === p.ref.revision && modifies.length === 0 && retires.length === 0) return { etat: "a-jour" };
  return { etat: "revision-posterieure", scenariosModifies: modifies, scenariosRetires: retires };
}

/** Conclusion transmise : identifiant, texte de l'auteur et son empreinte (calculée par l'appelant). */
export interface ConclusionTransmise { readonly id: string; readonly empreinte: string }

export type RefusTransmission = "aucune-publication" | "portee-divergente" | "conclusion-absente" | "empreinte-invalide";

/**
 * Contenu K5 proposé au Parcours (ECO-A19) : références des publications et de leurs conclusions, avec empreintes,
 * sans copie de montant. La décision nommée n'est qu'un identifiant : sa validité (approuvée, mêmes jeux) est relue
 * par `lireContenuK5` côté serveur, jamais affirmée ici.
 */
export function contenuK5Depuis(
  publications: readonly PublicationEconomique[], conclusions: readonly (ConclusionTransmise | null)[], portee: PorteeK5, decision: string,
): { ok: true; contenu: ContenuK5 } | { ok: false; refus: RefusTransmission } {
  if (publications.length === 0 || conclusions.length !== publications.length) return { ok: false, refus: "aucune-publication" };
  if (portee.dossier !== portee.projetStudio || publications.some((p) => p.ref.projet !== portee.projetStudio)) return { ok: false, refus: "portee-divergente" };
  const etudes = publications.map((p) => ({ ref: { ...p.ref }, empreinte: p.empreinte }));
  const transmises: ContenuK5["conclusions"][number][] = [];
  for (let i = 0; i < publications.length; i++) {
    const c = conclusions[i];
    const texte = publications[i]!.rapport.conclusion;
    if (c === null || c === undefined) continue;
    if (texte === null) return { ok: false, refus: "conclusion-absente" };
    if (!empreinteContratValide(c.empreinte)) return { ok: false, refus: "empreinte-invalide" };
    transmises.push({ id: c.id, source: { ...publications[i]!.ref }, texte, empreinte: c.empreinte });
  }
  if (etudes.some((e) => !empreinteContratValide(e.empreinte))) return { ok: false, refus: "empreinte-invalide" };
  return { ok: true, contenu: structuredClone({ decision, dossier: portee.dossier, projetStudio: portee.projetStudio, etudes, conclusions: transmises }) };
}

/**
 * Réception côté Parcours (ECO-A19) : la référence K5 acceptée désigne-t-elle exactement cette publication (même
 * révision, même empreinte) ? Si oui, le Parcours affiche les résultats et limites de la publication elle-même,
 * sans ressaisie ni recalcul.
 */
export function memePublication(p: PublicationEconomique, contenu: ContenuK5): boolean {
  return contenu.etudes.some((e) => e.empreinte === p.empreinte && e.ref.projet === p.ref.projet && e.ref.etude === p.ref.etude
    && e.ref.variante === p.ref.variante && e.ref.revision === p.ref.revision);
}
