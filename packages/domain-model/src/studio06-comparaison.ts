/**
 * Studio 06 · Analyse économique · ECO-L06 : comparaison de deux scénarios et plages de sensibilité.
 *
 * Pur : ni React, ni DOM, ni base. Les deux scénarios sont valorisés par la même méthode et les mêmes
 * conventions de l'étude (`valoriserScenario`) ; chaque écart est rattaché au poste et à la valeur qui le
 * produisent (concept 06 §8, ECO-A09). Une plage de sensibilité est déclarée par l'utilisateur, justifiée,
 * et n'est jamais une probabilité (§5, ECO-A20) : aucune plage n'est proposée par Fadi.
 */
import {
  CATEGORIES_POSTE, canonique, valoriserScenario, type CategoriePoste, type EtudeEconomique, type LignePoste,
  type PosteEconomique, type Sensibilite, type ValeurEconomique, type ValorisationScenario,
} from "./studio06-etude.js";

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
    if (de && vers && (de.valeur !== vers.valeur || de.unite !== vers.unite)) origines.push({ code, de, a: vers });
  }
  return origines;
}

/** Compare deux scénarios de la même étude. `null` si l'un des deux est inconnu. */
/** Échéancier dans l'ordre des périodes : l'ordre de saisie des échéances ne fait pas un écart de calendrier. */
const echeancierTrie = (p: PosteEconomique) => (p.echeancier ? [...p.echeancier].sort((a, b) => a.periode - b.periode) : null);

export function comparerScenarios(etude: EtudeEconomique, referenceId: string, compareId: string): ComparaisonScenarios | null {
  const sa = etude.scenarios.find((s) => s.id === referenceId);
  const sb = etude.scenarios.find((s) => s.id === compareId);
  const reference = valoriserScenario(etude, referenceId);
  const compare = valoriserScenario(etude, compareId);
  if (!sa || !sb || !reference || !compare) return null;
  const totaux = Object.fromEntries(CATEGORIES_POSTE.map((c) => {
    const x = reference.totaux[c];
    const y = compare.totaux[c];
    return [c, x === null || y === null ? null : y - x];
  })) as Record<CategoriePoste, number | null>;
  const comparable = reference.devise !== null && reference.couverture.comptes > 0 && compare.couverture.comptes > 0;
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
      ecart: ca === null || cb === null ? null : cb - ca, origines,
    });
  }
  return {
    reference, compare, totaux, postes,
    couverture: comparable ? compare.couverture.valorises - reference.couverture.valorises : null,
  };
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
  if (v.unite !== s.unite) return { code: "unite-differente", declaree: s.unite, actuelle: v.unite };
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
