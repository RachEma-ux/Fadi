/**
 * Studio 06 · Analyse économique · ECO-L06 : comparaison de deux scénarios et plages de sensibilité.
 *
 * Pur : ni React, ni DOM, ni base. Les deux scénarios sont valorisés par la même méthode et les mêmes
 * conventions de l'étude (`valoriserScenario`) ; chaque écart est rattaché au poste et à la valeur qui le
 * produisent (concept 06 §8, ECO-A09). Une plage de sensibilité est déclarée par l'utilisateur, justifiée,
 * et n'est jamais une probabilité (§5, ECO-A20) : aucune plage n'est proposée par Fadi.
 */
import {
  CATEGORIES_POSTE, canonique, valoriserScenario, type CategoriePoste, type ConventionsEconomiques, type EtudeEconomique,
  type LignePoste, type PosteEconomique, type Sensibilite, type ValeurEconomique, type ValorisationScenario,
} from "./studio06-etude.js";
import { diagnosticVide } from "./studio06-diagnostic.js";
import { memeUnite } from "./studio06-unites.js";
import type { SourceEconomique } from "./studio06-valeur.js";

export interface ValeurNumerique { valeur: number; unite: string }

export type OrigineEcart =
  | { code: "present-reference-seulement" }
  | { code: "present-compare-seulement" }
  | { code: "non-evalue-des-deux-cotes" }
  | { code: "non-evalue-reference" }
  | { code: "non-evalue-compare" }
  | { code: "categorie-differente"; de: CategoriePoste; a: CategoriePoste }
  | { code: "couverture-differente" }
  | { code: "mode-different" }
  | { code: "calendrier" }
  | { code: "quantite" | "prix-unitaire" | "montant"; de: ValeurNumerique; a: ValeurNumerique };

export interface EcartPoste {
  poste: string;
  /** Libellé dans le scénario comparé s'il y figure, sinon dans le scénario de référence. */
  libelle: string;
  reference: LignePoste | null;
  compare: LignePoste | null;
  /** Écart de la contribution au total (comparé moins référence) ; `null` si un côté n'est pas évalué. */
  ecart: number | null;
  origines: OrigineEcart[];
}

export interface ComparaisonScenarios {
  reference: ValorisationScenario;
  compare: ValorisationScenario;
  /** Écart des totaux par catégorie ; `null` si l'un des deux totaux n'est pas évalué. */
  totaux: Record<CategoriePoste, number | null>;
  /** Écart du nombre de postes valorisés ; `null` si la couverture n'est pas comparable. */
  couverture: number | null;
  /** Postes qui portent au moins une origine d'écart, dans l'ordre de la référence puis du comparé. */
  postes: EcartPoste[];
}

/** Contribution d'une ligne au total : un poste hors total compte zéro, un poste non valorisé n'est pas évalué. */
function contribution(l: LignePoste | null): number | null {
  if (l === null) return 0;
  if (l.etat === "valorise") return l.montant;
  return l.etat === "non-valorise" ? null : 0;
}

const numerique = (v: ValeurEconomique): ValeurNumerique | null => ("valeur" in v ? { valeur: v.valeur, unite: v.unite } : null);

function originesValeurs(a: PosteEconomique, b: PosteEconomique): OrigineEcart[] {
  const va = a.valorisation;
  const vb = b.valorisation;
  if (va.mode !== vb.mode) return [{ code: "mode-different" }];
  const paires: ["quantite" | "prix-unitaire" | "montant", ValeurEconomique, ValeurEconomique][] =
    va.mode === "unitaire" && vb.mode === "unitaire"
      ? [["quantite", va.quantite, vb.quantite], ["prix-unitaire", va.prixUnitaire, vb.prixUnitaire]]
      : va.mode === "forfait" && vb.mode === "forfait" ? [["montant", va.montant, vb.montant]] : [];
  const origines: OrigineEcart[] = [];
  for (const [code, x, y] of paires) {
    const de = numerique(x);
    const vers = numerique(y);
    if (de && vers && (de.valeur !== vers.valeur || !memeUnite(de.unite, vers.unite))) origines.push({ code, de, a: vers });
  }
  return origines;
}

/** Échéancier dans l'ordre des périodes : l'ordre de saisie des échéances ne fait pas un écart de calendrier. */
const echeancierTrie = (p: PosteEconomique) => (p.echeancier ? [...p.echeancier].sort((a, b) => a.periode - b.periode) : null);

/** Compare deux scénarios de la même étude. `null` si l'un des deux est inconnu. */
export function comparerScenarios(etude: EtudeEconomique, referenceId: string, compareId: string): ComparaisonScenarios | null {
  return comparerScenariosEntre(etude, referenceId, etude, compareId);
}

/**
 * Compare un scénario de l'étude `etudeReference` à un scénario de l'étude `etudeCompare` (deux révisions de la
 * même étude, Studio 06 · révisions). Chaque côté est valorisé avec les conventions de sa propre étude : rien n'est
 * converti. Deux devises différentes rendent les montants incomparables : écarts et totaux non évalués.
 */
export function comparerScenariosEntre(
  etudeReference: EtudeEconomique, referenceId: string, etudeCompare: EtudeEconomique, compareId: string,
): ComparaisonScenarios | null {
  const sa = etudeReference.scenarios.find((s) => s.id === referenceId);
  const sb = etudeCompare.scenarios.find((s) => s.id === compareId);
  const reference = valoriserScenario(etudeReference, referenceId);
  const compare = valoriserScenario(etudeCompare, compareId);
  if (!sa || !sb || !reference || !compare) return null;
  const memeDevise = reference.devise === compare.devise;
  const totaux = Object.fromEntries(CATEGORIES_POSTE.map((c) => {
    const x = reference.totaux[c];
    const y = compare.totaux[c];
    return [c, !memeDevise || x === null || y === null ? null : y - x];
  })) as Record<CategoriePoste, number | null>;
  const comparable = memeDevise && reference.devise !== null && reference.couverture.comptes > 0 && compare.couverture.comptes > 0;
  const lignesA = new Map(reference.lignes.map((l) => [l.poste, l]));
  const lignesB = new Map(compare.lignes.map((l) => [l.poste, l]));
  const postesA = new Map(sa.postes.map((p) => [p.id, p]));
  const postesB = new Map(sb.postes.map((p) => [p.id, p]));
  const ids = [...postesA.keys(), ...[...postesB.keys()].filter((id) => !postesA.has(id))];
  const postes: EcartPoste[] = [];
  for (const id of ids) {
    const pa = postesA.get(id) ?? null;
    const pb = postesB.get(id) ?? null;
    const la = pa ? lignesA.get(id) ?? null : null;
    const lb = pb ? lignesB.get(id) ?? null : null;
    const origines: OrigineEcart[] = [];
    if (!pa) origines.push({ code: "present-compare-seulement" });
    else if (!pb) origines.push({ code: "present-reference-seulement" });
    else {
      const nonA = la?.etat === "non-valorise";
      const nonB = lb?.etat === "non-valorise";
      if (nonA && nonB) origines.push({ code: "non-evalue-des-deux-cotes" });
      else if (nonA) origines.push({ code: "non-evalue-reference" });
      else if (nonB) origines.push({ code: "non-evalue-compare" });
      if (pa.categorie !== pb.categorie) origines.push({ code: "categorie-differente", de: pa.categorie, a: pb.categorie });
      if (canonique(pa.couverture) !== canonique(pb.couverture)) origines.push({ code: "couverture-differente" });
      origines.push(...originesValeurs(pa, pb));
      // ECO-L07 : un calendrier différent change les flux sans changer le montant.
      if (canonique(echeancierTrie(pa)) !== canonique(echeancierTrie(pb)) || pa.sens !== pb.sens) origines.push({ code: "calendrier" });
    }
    if (origines.length === 0) continue;
    const ca = contribution(la);
    const cb = contribution(lb);
    postes.push({
      poste: id, libelle: (pb ?? pa)!.libelle, reference: la, compare: lb,
      ecart: !memeDevise || ca === null || cb === null ? null : cb - ca, origines,
    });
  }
  return {
    reference, compare, totaux, postes,
    couverture: comparable ? compare.couverture.valorises - reference.couverture.valorises : null,
  };
}

/** Convention déclarée différemment entre deux révisions. */
export interface EcartConvention { cle: keyof ConventionsEconomiques; de: ConventionsEconomiques[keyof ConventionsEconomiques]; a: ConventionsEconomiques[keyof ConventionsEconomiques] }

/** Scénario de deux révisions, apparié par identifiant. */
export type ScenarioEntreRevisions =
  | { id: string; nom: string; etat: "ancienne-seulement" }
  | { id: string; nom: string; etat: "actuelle-seulement" }
  | {
    /** Comparaison poste par poste ; un poste identique non évalué des deux côtés n'y figure pas (inchangé). */
    id: string; nom: string; etat: "compare"; comparaison: ComparaisonScenarios;
    /** Postes présents des deux côtés et sans aucune origine d'écart. */
    inchanges: number;
    /** Somme des écarts de contribution de ses postes ; `null` si un écart n'est pas évalué. */
    ecartTotal: number | null;
  };

export interface ComparaisonRevisions {
  conventions: EcartConvention[];
  sources: { ajoutees: SourceEconomique[]; retirees: SourceEconomique[]; changees: { id: string; de: string; a: string }[] };
  /** Devise déclarée et identique des deux côtés : sinon aucun écart de montant n'est évalué. */
  memeDevise: boolean;
  /** Devise des montants d'écart, si elle est comparable. */
  devise: string | null;
  scenarios: ScenarioEntreRevisions[];
  /** Postes qui changent (toutes origines, scénarios comparés) et postes inchangés. */
  postesChanges: number;
  postesInchanges: number;
  /**
   * Conventions de montant qui diffèrent (devise, date de référence, taxes, montants) : aucun écart de montant n'est
   * chiffré entre deux révisions qui ne mesurent pas la même chose ; l'écran dit « Non comparable » avec la raison.
   */
  nonComparable: ConventionMontant[];
  /**
   * Autres parties du document qui changent, hors conventions, sources et postes comparés. Toute différence que
   * rien d'autre ne dit (champ d'un poste ou d'une source sans effet sur les montants, compteur, champ inconnu de
   * l'écran) y figure : « document » en dernier recours.
   */
  autres: PartieEtude[];
  /** Vrai seulement si les deux documents entiers sont égaux (absent et vide valent pareil pour diagnostic et plages). */
  identiques: boolean;
}

export const CONVENTIONS_MONTANT = ["devise", "dateReference", "taxes", "montants"] as const;
export type ConventionMontant = (typeof CONVENTIONS_MONTANT)[number];
/**
 * Parties d'une étude comparées en bloc : cadre (question, périmètre, usage, responsable, rattachement), scénarios
 * hors postes, autres champs des postes et des sources, diagnostic, plages, et le reste du document.
 */
export type PartieEtude = "cadre" | "scenarios" | "postes" | "sources" | "diagnostic" | "sensibilites" | "compteur" | "ordre" | "document";

const CLES_CONVENTIONS: (keyof ConventionsEconomiques)[] = ["devise", "dateReference", "taxes", "montants", "definitionSurface", "pas", "horizon"];

/**
 * Compare une révision antérieure d'une étude (`ancienne`, référence) à la révision actuelle (`actuelle`) :
 * conventions, sources, puis chaque scénario apparié par identifiant, poste par poste (`comparerScenariosEntre`).
 * Pur ; un scénario présent d'un seul côté est signalé, jamais comparé à un autre.
 */
export function comparerRevisions(ancienne: EtudeEconomique, actuelle: EtudeEconomique): ComparaisonRevisions {
  const conventions: EcartConvention[] = CLES_CONVENTIONS
    .filter((cle) => canonique(ancienne.conventions[cle]) !== canonique(actuelle.conventions[cle]))
    .map((cle) => ({ cle, de: ancienne.conventions[cle], a: actuelle.conventions[cle] }));
  const avant = new Map(ancienne.sources.map((s) => [s.id, s]));
  const apres = new Map(actuelle.sources.map((s) => [s.id, s]));
  const sources = {
    ajoutees: actuelle.sources.filter((s) => !avant.has(s.id)),
    retirees: ancienne.sources.filter((s) => !apres.has(s.id)),
    changees: actuelle.sources.flatMap((s) => {
      const a = avant.get(s.id);
      return a && a.revision !== s.revision ? [{ id: s.id, de: a.revision, a: s.revision }] : [];
    }),
  };
  const memeDevise = ancienne.conventions.devise !== null && ancienne.conventions.devise === actuelle.conventions.devise;
  const nonComparable = CONVENTIONS_MONTANT.filter((cle) => canonique(ancienne.conventions[cle]) !== canonique(actuelle.conventions[cle]));
  const chiffrable = memeDevise && nonComparable.length === 0;
  const ids = [...ancienne.scenarios.map((s) => s.id), ...actuelle.scenarios.map((s) => s.id).filter((id) => !ancienne.scenarios.some((s) => s.id === id))];
  let postesChanges = 0;
  let postesInchanges = 0;
  // Postes présents des deux côtés qui diffèrent sans aucune origine d'écart (libellé, périmètre, justification, lien de métré…).
  let postesAutres = 0;
  const scenarios: ScenarioEntreRevisions[] = ids.map((id) => {
    const a = ancienne.scenarios.find((s) => s.id === id);
    const b = actuelle.scenarios.find((s) => s.id === id);
    if (!b) return { id, nom: a!.nom, etat: "ancienne-seulement" };
    if (!a) return { id, nom: b.nom, etat: "actuelle-seulement" };
    const brute = comparerScenariosEntre(ancienne, id, actuelle, id)!;
    // Un poste identique dans les deux révisions ne change pas, même s'il n'est évalué d'aucun côté.
    const identique = (poste: string) => {
      const x = a.postes.find((p) => p.id === poste);
      const y = b.postes.find((p) => p.id === poste);
      return x !== undefined && y !== undefined && canonique(x) === canonique(y);
    };
    const retenus = brute.postes.filter((p) => !(identique(p.poste) && p.origines.every((o) => o.code === "non-evalue-des-deux-cotes")));
    // Conventions de montant différentes : le changement du poste est dit, son écart n'est pas chiffré.
    const comparaison = { ...brute, postes: chiffrable ? retenus : retenus.map((p) => ({ ...p, ecart: null })) };
    const changes = new Set(comparaison.postes.map((p) => p.poste));
    const sansOrigine = a.postes.filter((p) => !changes.has(p.id) && b.postes.some((q) => q.id === p.id));
    const inchanges = sansOrigine.filter((p) => identique(p.id)).length;
    postesAutres += sansOrigine.length - inchanges;
    postesChanges += comparaison.postes.length;
    postesInchanges += inchanges;
    const ecarts = comparaison.postes.map((p) => p.ecart);
    const ecartTotal = !chiffrable || ecarts.some((e) => e === null) ? null : ecarts.reduce<number>((t, e) => t + e!, 0);
    return { id, nom: b.nom, etat: "compare", comparaison, inchanges, ecartTotal };
  });
  const cadre = (e: EtudeEconomique) =>
    canonique({ question: e.question, perimetre: e.perimetre, usage: e.usage, responsable: e.responsable, rattachement: e.rattachement });
  // Hors postes (comparés poste par poste) et hors compteur de révision du scénario, qui suit chaque modification.
  const horsPostes = (e: EtudeEconomique) => canonique(e.scenarios.map(({ revision: _r, postes: _p, ...reste }) => reste));
  // Une source de même version dont un autre champ change (titre, droits, disponibilité…).
  const sourcesAutres = actuelle.sources.some((s) => { const a = avant.get(s.id); return a !== undefined && a.revision === s.revision && canonique(a) !== canonique(s); });
  // Une étude antérieure au diagnostic ou aux plages (champ absent) équivaut à un diagnostic vide, à aucune plage.
  const entierNormal = (e: EtudeEconomique) => ({ ...e, diagnostic: e.diagnostic ?? diagnosticVide(), sensibilites: e.sensibilites ?? [] });
  const identiques = canonique(entierNormal(ancienne)) === canonique(entierNormal(actuelle));
  const parties = ([
    ["cadre", cadre(ancienne) !== cadre(actuelle)],
    ["scenarios", horsPostes(ancienne) !== horsPostes(actuelle)],
    ["postes", postesAutres > 0],
    ["sources", sourcesAutres],
    ["diagnostic", canonique(ancienne.diagnostic ?? diagnosticVide()) !== canonique(actuelle.diagnostic ?? diagnosticVide())],
    ["sensibilites", canonique(ancienne.sensibilites ?? []) !== canonique(actuelle.sensibilites ?? [])],
  ] as const).filter(([, change]) => change).map(([partie]): PartieEtude => partie);
  // Dernier recours : les documents diffèrent et rien d'autre ne le dit (ordre, compteur, champ inconnu de l'écran).
  const ditAilleurs = parties.length > 0 || conventions.length > 0 || postesChanges > 0 || sources.ajoutees.length > 0
    || sources.retirees.length > 0 || sources.changees.length > 0 || scenarios.some((s) => s.etat !== "compare");
  const autres = identiques || ditAilleurs ? parties : [...parties, ...resteDiffere(entierNormal(ancienne), entierNormal(actuelle))];
  return {
    conventions, sources, memeDevise, devise: chiffrable ? actuelle.conventions.devise : null, scenarios, postesChanges, postesInchanges,
    nonComparable, autres, identiques,
  };
}

/** Listes triées partout : deux documents qui ne diffèrent que par l'ordre d'une liste deviennent égaux. */
function trie(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(trie).sort((a, b) => (canonique(a) < canonique(b) ? -1 : canonique(a) > canonique(b) ? 1 : 0));
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trie(x)]));
  return v;
}

/**
 * Différence que rien d'autre ne dit : seulement le compteur de révision d'un scénario, seulement l'ordre d'une
 * liste (scénarios, postes, sources…), les deux, ou autre chose (« document »).
 */
function resteDiffere(a: EtudeEconomique, b: EtudeEconomique): PartieEtude[] {
  const sansCompteur = (e: EtudeEconomique) => ({ ...e, scenarios: e.scenarios.map(({ revision: _r, ...s }) => s) });
  if (canonique(trie(sansCompteur(a))) !== canonique(trie(sansCompteur(b)))) return ["document"];
  const compteur = canonique(a.scenarios.map((s) => [s.id, s.revision]).sort()) !== canonique(b.scenarios.map((s) => [s.id, s.revision]).sort());
  const ordre = canonique(sansCompteur(a)) !== canonique(sansCompteur(b));
  return [...(compteur ? ["compteur" as const] : []), ...(ordre ? ["ordre" as const] : [])];
}

export type RefusSensibilite =
  | { code: "scenario-inconnu" }
  | { code: "poste-inconnu" }
  | { code: "valeur-non-numerique" }
  | { code: "bornes-inversees" }
  | { code: "hors-bornes"; actuelle: number }
  | { code: "unite-differente"; declaree: string; actuelle: string }
  | { code: "plage-en-double" };

/** Valeur du poste visée par la plage, ou `null` si le poste ne la porte pas (autre mode de valorisation). */
export function valeurVisee(etude: EtudeEconomique, s: Pick<Sensibilite, "scenario" | "poste" | "valeur">): ValeurEconomique | null {
  const p = etude.scenarios.find((x) => x.id === s.scenario)?.postes.find((x) => x.id === s.poste);
  if (!p) return null;
  const v = p.valorisation;
  if (v.mode === "unitaire") return s.valeur === "quantite" ? v.quantite : s.valeur === "prixUnitaire" ? v.prixUnitaire : null;
  return s.valeur === "montant" ? v.montant : null;
}

/** Contrôle d'une plage : poste connu, valeur numérique, bornes ordonnées, valeur actuelle entre les bornes. */
export function controlerSensibilite(etude: EtudeEconomique, s: Sensibilite): RefusSensibilite | null {
  const scenario = etude.scenarios.find((x) => x.id === s.scenario);
  if (!scenario) return { code: "scenario-inconnu" };
  if (!scenario.postes.some((p) => p.id === s.poste)) return { code: "poste-inconnu" };
  const v = valeurVisee(etude, s);
  if (!v || !("valeur" in v)) return { code: "valeur-non-numerique" };
  // Des bornes déclarées en m2 ne valent rien pour une valeur passée en m3 : la plage est refusée, pas convertie.
  if (!memeUnite(v.unite, s.unite)) return { code: "unite-differente", declaree: s.unite, actuelle: v.unite };
  if (!(s.basse < s.haute)) return { code: "bornes-inversees" };
  if (v.valeur < s.basse || v.valeur > s.haute) return { code: "hors-bornes", actuelle: v.valeur };
  return null;
}

export interface RefusSensibiliteIndexe { index: number; refus: RefusSensibilite }

/** Toutes les plages refusées d'une étude ; une même valeur ne porte qu'une plage. */
export function controlerSensibilites(etude: EtudeEconomique): RefusSensibiliteIndexe[] {
  const vues = new Set<string>();
  const refus: RefusSensibiliteIndexe[] = [];
  (etude.sensibilites ?? []).forEach((s, index) => {
    const cle = `${s.scenario}\u0000${s.poste}\u0000${s.valeur}`;
    const r = vues.has(cle) ? { code: "plage-en-double" as const } : controlerSensibilite(etude, s);
    vues.add(cle);
    if (r) refus.push({ index, refus: r });
  });
  return refus;
}

export interface ResultatSensibilite {
  scenario: string;
  categorie: CategoriePoste;
  actuelle: number;
  /** Total de la catégorie du poste avec la valeur à la borne basse, puis haute ; `null` si non évalué. */
  basse: number | null;
  haute: number | null;
}

function avecValeur(etude: EtudeEconomique, s: Sensibilite, valeur: number): EtudeEconomique {
  const remplacer = (v: ValeurEconomique): ValeurEconomique => ("valeur" in v ? { ...v, valeur } : v);
  return {
    ...etude,
    scenarios: etude.scenarios.map((sc) => sc.id !== s.scenario ? sc : {
      ...sc,
      postes: sc.postes.map((p): PosteEconomique => {
        if (p.id !== s.poste) return p;
        const v = p.valorisation;
        if (v.mode === "forfait") return { ...p, valorisation: { ...v, montant: remplacer(v.montant) } };
        return { ...p, valorisation: s.valeur === "quantite" ? { ...v, quantite: remplacer(v.quantite) } : { ...v, prixUnitaire: remplacer(v.prixUnitaire) } };
      }),
    }),
  };
}

/** Valorise le scénario aux deux bornes de la plage ; une plage refusée n'est pas évaluée. */
export function evaluerSensibilite(etude: EtudeEconomique, s: Sensibilite):
  { ok: true; resultat: ResultatSensibilite } | { ok: false; refus: RefusSensibilite } {
  const refus = controlerSensibilite(etude, s);
  if (refus) return { ok: false, refus };
  const poste = etude.scenarios.find((x) => x.id === s.scenario)!.postes.find((p) => p.id === s.poste)!;
  const v = valeurVisee(etude, s)!;
  const total = (valeur: number) => valoriserScenario(avecValeur(etude, s, valeur), s.scenario)!.totaux[poste.categorie];
  return {
    ok: true,
    resultat: { scenario: s.scenario, categorie: poste.categorie, actuelle: "valeur" in v ? v.valeur : 0, basse: total(s.basse), haute: total(s.haute) },
  };
}
