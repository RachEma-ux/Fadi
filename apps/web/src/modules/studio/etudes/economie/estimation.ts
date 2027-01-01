/**
 * ECO-L03 : scénarios et estimation initiale. Pur : ni React ni DOM.
 *
 * Un poste se valorise par quantité × prix unitaire ou par forfait ; chaque valeur est une hypothèse
 * (justification obligatoire), une observation (source choisie parmi les sources de l'étude) ou une valeur
 * manquante (motif obligatoire). Aucun ratio, prix, unité ni devise n'est proposé : la saisie part vide.
 * La valorisation est celle du contrat (`valoriserScenario`) : rien n'est recalculé ici.
 */
import {
  CATEGORIES_POSTE, type CategoriePoste, type CouverturePoste, type EtudeEconomique, type PosteEconomique,
  type LignePoste, type ScenarioEconomique, type SourceEconomique, type ValeurEconomique, type ValorisationScenario,
} from "@parcours/domain-model";
import { nombreHypothese } from "../scenario-economique";
import { gabarit } from "./gabarit";
import { memeUnite, uniteAffichee, uniteEnregistree } from "@parcours/domain-model";
import { LANGUE, modeleInterface } from "../../../../lib/i18n";
import { MESSAGES_ESTIMATION as M, MESSAGES_FLUX as MF, MESSAGES_POSTES as MP, TEXTES_CHIFFRES_STUDIO06, TEXTES_MESURES_STUDIO06 } from "./messages";

/**
 * Revue G1 (suite #881, P3 de littéralité) : texte affiché qui porte une valeur saisie (motif, libellé, unité). Le gabarit
 * est localisé d'abord (anglais de `en.json`), la valeur y est posée une seule fois, et l'appelant rend le résultat hors
 * traduction du DOM (`translate="no"`) : « Dalle 1,2 » reste « Dalle 1,2 », jamais « Dalle 1.2 ».
 */
const localise = (fr: string, ...valeurs: readonly string[]) => gabarit(modeleInterface(fr, LANGUE), ...valeurs);

export type EtatSaisi = "hypothese" | "observee" | "manquante";

export interface SaisieValeur {
  readonly etat: EtatSaisi;
  readonly valeur: string;
  /** Unité telle qu'elle se lit à l'écran (« XTS/m³ »). */
  readonly unite: string;
  /** Unité enregistrée d'une valeur relue (« XTS/m3 »). */
  readonly uniteLue?: string;
  readonly justification: string;
  /** Identifiant de version de la source de l'étude (observée). */
  readonly source: string;
  readonly motif: string;
  /**
   * Valeur relue dans un état que ce formulaire ne saisit pas (calculée, non applicable, non accessible) : elle est
   * gardée telle quelle, motif ou méthode compris, tant que l'auteur ne choisit pas de la remplacer (revue D #881).
   */
  readonly conserve?: ValeurEconomique;
}

export interface SaisiePoste {
  readonly id: string;
  readonly libelle: string;
  readonly categorie: CategoriePoste | "";
  readonly mode: "unitaire" | "forfait";
  readonly quantite: SaisieValeur;
  readonly prix: SaisieValeur;
  readonly montant: SaisieValeur;
  readonly relation: CouverturePoste["relation"];
  /** Poste qui inclut celui-ci, ou postes qui le remplacent (séparés par des virgules dans l'interface). */
  readonly cibles: readonly string[];
  readonly motifExclusion: string;
  /** ECO-L07 : échéances saisies (période, part en %) ; aucune n'est proposée. */
  readonly echeancier: readonly { readonly periode: string; readonly part: string }[];
  /** Sens d'un ajustement ; vide : non déclaré. */
  readonly sens: "" | "sortie" | "entree";
  /** QA-29 : origine de la quantité reprise de Studio 05 ; perdue dès que la quantité est remplacée. */
  readonly mesure?: PosteEconomique["mesure"];
}

const valeurVide = (): SaisieValeur => ({ etat: "hypothese", valeur: "", unite: "", justification: "", source: "", motif: "" });

export function nouveauPoste(id: string): SaisiePoste {
  return {
    id, libelle: "", categorie: "", mode: "unitaire", quantite: valeurVide(), prix: valeurVide(), montant: valeurVide(),
    relation: "autonome", cibles: [], motifExclusion: "", echeancier: [], sens: "",
  };
}

/** Identifiant libre suivant (p1, p2… ou A, B…), jamais réutilisé dans la liste courante. */
export function identifiantLibre(existants: readonly string[], prefixe: string): string {
  for (let i = 1; ; i++) {
    const id = `${prefixe}${i}`;
    if (!existants.includes(id)) return id;
  }
}
export function lettreScenarioLibre(existants: readonly string[]): string {
  for (let i = 0; i < 26; i++) {
    const id = String.fromCharCode(65 + i);
    if (!existants.includes(id)) return id;
  }
  return identifiantLibre(existants, "S");
}

export function nouveauScenario(existants: readonly ScenarioEconomique[]): ScenarioEconomique {
  const id = lettreScenarioLibre(existants.map((s) => s.id));
  // Le nom par défaut est la lettre du scénario : une donnée neutre, jamais un libellé dans une langue.
  return { id, nom: id, revision: 1, programme: null, postes: [], hypotheses: [] };
}

type Lecture = { ok: true; valeur: ValeurEconomique } | { ok: false; motif: string };

/** Valeur du document depuis la saisie ; l'auteur d'une hypothèse est fixé par le serveur (compte connecté). */
export function valeurDeSaisie(s: SaisieValeur, sources: readonly SourceEconomique[], forfait = false): Lecture {
  if (s.conserve) return { ok: true, valeur: s.conserve };
  if (s.etat === "manquante") {
    return s.motif.trim() ? { ok: true, valeur: { etat: "manquante", motif: s.motif.trim() } } : { ok: false, motif: M.motifManquant };
  }
  const valeur = nombreHypothese(s.valeur);
  if (valeur === null) return { ok: false, motif: M.motifValeur };
  // Une unité relue et laissée telle quelle garde son écriture enregistrée.
  const saisie = s.unite.trim();
  const unite = forfait ? saisie.toUpperCase() : s.uniteLue !== undefined && saisie === uniteAffichee(s.uniteLue) ? s.uniteLue : uniteEnregistree(saisie);
  if (!/^[\p{L}\p{N}_./:%-]{1,64}$/u.test(unite)) return { ok: false, motif: forfait ? M.motifDevise : M.motifUnite };
  if (s.etat === "hypothese") {
    if (!s.justification.trim()) return { ok: false, motif: M.motifJustification };
    return { ok: true, valeur: { etat: "hypothese", valeur, unite, justification: s.justification.trim(), auteur: "compte-connecte" } };
  }
  const source = sources.find((x) => x.id === s.source);
  if (!source) return { ok: false, motif: M.motifSource };
  return { ok: true, valeur: { etat: "observee", valeur, unite, source: { id: source.id, revision: source.revision } } };
}

export function saisieDeValeur(v: ValeurEconomique): SaisieValeur {
  const vide = valeurVide();
  switch (v.etat) {
    case "hypothese": return { ...vide, etat: "hypothese", valeur: String(v.valeur), unite: uniteAffichee(v.unite), uniteLue: v.unite, justification: v.justification };
    case "observee": return { ...vide, etat: "observee", valeur: String(v.valeur), unite: uniteAffichee(v.unite), uniteLue: v.unite, source: v.source.id };
    case "manquante": return { ...vide, etat: "manquante", motif: v.motif };
    // États que ce formulaire ne saisit pas : gardés tels quels jusqu'à un remplacement explicite. La saisie
    // proposée en cas de remplacement part d'un formulaire vide, jamais d'une conversion de l'état.
    case "non-applicable": case "non-accessible": case "calculee": return { ...vide, etat: "manquante", conserve: v };
  }
}

export type DocumentPoste = { ok: true; poste: PosteEconomique } | { ok: false; motif: string };

/**
 * Une mesure reprise de Studio 05 ne reste que dans un poste de la même unité : rien n'est converti (le serveur le refuse
 * aussi). Motif lisible tant que le prix saisi porte sur une autre unité, sinon `null`.
 */
export function motifUniteDifferente(s: SaisiePoste, langue: keyof typeof TEXTES_MESURES_STUDIO06): string | null {
  const q = s.quantite.conserve;
  if (s.mode !== "unitaire" || !s.mesure || q?.etat !== "calculee" || s.prix.conserve || s.prix.etat === "manquante" || !s.prix.unite.trim()) return null;
  const attendue = uniteEnregistree(s.prix.unite.trim()).split("/")[1] ?? "";
  if (memeUnite(attendue, q.unite)) return null;
  return gabarit(TEXTES_MESURES_STUDIO06[langue].uniteDifferente, uniteAffichee(q.unite), uniteAffichee(attendue || s.prix.unite.trim()));
}

export function posteDeSaisie(s: SaisiePoste, sources: readonly SourceEconomique[], langue: keyof typeof TEXTES_MESURES_STUDIO06 = "fr"): DocumentPoste {
  if (!s.libelle.trim()) return { ok: false, motif: M.motifLibelle };
  if (!s.categorie || !CATEGORIES_POSTE.includes(s.categorie)) return { ok: false, motif: M.motifCategorie };
  let couverture: CouverturePoste;
  if (s.relation === "autonome") couverture = { relation: "autonome" };
  else if (s.relation === "exclu") {
    if (!s.motifExclusion.trim()) return { ok: false, motif: M.motifExclusion };
    couverture = { relation: "exclu", motif: s.motifExclusion.trim() };
  } else if (s.cibles.length === 0) return { ok: false, motif: M.motifCible };
  else couverture = s.relation === "inclus-dans" ? { relation: "inclus-dans", poste: s.cibles[0]! } : { relation: "remplace-par", postes: [...s.cibles] };
  const echeancier = echeancierDeSaisie(s.echeancier);
  if (!echeancier.ok) return echeancier;
  const base = {
    id: s.id, libelle: s.libelle.trim(), categorie: s.categorie, couverture,
    ...(echeancier.valeur ? { echeancier: echeancier.valeur } : {}),
    ...(s.categorie === "ajustement" && s.sens ? { sens: s.sens } : {}),
  };
  if (s.mode === "forfait") {
    const m = valeurDeSaisie(s.montant, sources, true);
    return m.ok ? { ok: true, poste: { ...base, valorisation: { mode: "forfait", montant: m.valeur } } } : m;
  }
  const q = valeurDeSaisie(s.quantite, sources);
  if (!q.ok) return { ok: false, motif: `${M.quantite} : ${q.motif}` };
  const p = valeurDeSaisie(s.prix, sources);
  if (!p.ok) return { ok: false, motif: `${M.prixUnitaire} : ${p.motif}` };
  // Le lien vers la mesure ne survit qu'avec sa quantité : une valeur ressaisie est celle de la personne.
  const mesure = s.mesure && s.quantite.conserve?.etat === "calculee" ? { mesure: s.mesure } : {};
  const unites = motifUniteDifferente(s, langue);
  if (unites) return { ok: false, motif: unites };
  return { ok: true, poste: { ...base, ...mesure, valorisation: { mode: "unitaire", quantite: q.valeur, prixUnitaire: p.valeur } } };
}

type Echeancier = NonNullable<PosteEconomique["echeancier"]>;

/** Somme des parts saisies en %, ou `null` si une part n'est pas un nombre. */
export function totalParts(lignes: SaisiePoste["echeancier"]): number | null {
  let total = 0;
  for (const l of lignes) {
    const n = nombreHypothese(l.part);
    if (n === null) return null;
    total += n;
  }
  return total;
}

/** Échéancier du document : parts en fraction, somme exactement 100 % ; aucune ligne : pas d'échéancier. */
export function echeancierDeSaisie(lignes: SaisiePoste["echeancier"]): { ok: true; valeur: Echeancier | null } | { ok: false; motif: string } {
  if (lignes.length === 0) return { ok: true, valeur: null };
  const valeur: Echeancier = [];
  for (const l of lignes) {
    const periode = nombreHypothese(l.periode);
    if (periode === null || !Number.isInteger(periode) || periode < 0 || periode > 1200) return { ok: false, motif: MF.motifPeriode };
    const part = nombreHypothese(l.part);
    if (part === null || part <= 0 || part > 100) return { ok: false, motif: MF.motifPart };
    if (valeur.some((e) => e.periode === periode)) return { ok: false, motif: MF.motifDouble };
    valeur.push({ periode, part: part / 100 });
  }
  if (Math.abs(totalParts(lignes)! - 100) > 1e-9) return { ok: false, motif: MF.motifSomme };
  return { ok: true, valeur };
}

export function saisieDePoste(p: PosteEconomique): SaisiePoste {
  const v = p.valorisation;
  const c = p.couverture;
  return {
    ...nouveauPoste(p.id), libelle: p.libelle, categorie: p.categorie, mode: v.mode,
    ...(v.mode === "unitaire" ? { quantite: saisieDeValeur(v.quantite), prix: saisieDeValeur(v.prixUnitaire) } : { montant: saisieDeValeur(v.montant) }),
    relation: c.relation,
    cibles: c.relation === "inclus-dans" ? [c.poste] : c.relation === "remplace-par" ? c.postes : [],
    motifExclusion: c.relation === "exclu" ? c.motif : "",
    // Part relue en % sans bruit binaire (0,7 × 100 = 70.00000000000001).
    echeancier: (p.echeancier ?? []).map((e) => ({ periode: String(e.periode), part: String(Number((e.part * 100).toPrecision(12))) })),
    sens: p.sens ?? "", ...(p.mesure ? { mesure: p.mesure } : {}),
  };
}

/** Remplace (ou ajoute) un poste et fait avancer la révision du scénario. */
export function avecPoste(s: ScenarioEconomique, poste: PosteEconomique): ScenarioEconomique {
  const existe = s.postes.some((p) => p.id === poste.id);
  return { ...s, revision: s.revision + 1, postes: existe ? s.postes.map((p) => (p.id === poste.id ? poste : p)) : [...s.postes, poste] };
}

/** Retire un poste ; les postes qui y renvoyaient redeviennent autonomes plutôt que de pointer dans le vide. */
export function sansPoste(s: ScenarioEconomique, id: string): ScenarioEconomique {
  const postes = s.postes.filter((p) => p.id !== id).map((p): PosteEconomique => {
    const c = p.couverture;
    if (c.relation === "inclus-dans" && c.poste === id) return { ...p, couverture: { relation: "autonome" } };
    if (c.relation === "remplace-par" && c.postes.includes(id)) {
      const reste = c.postes.filter((x) => x !== id);
      return { ...p, couverture: reste.length ? { relation: "remplace-par", postes: reste } : { relation: "autonome" } };
    }
    return p;
  });
  return { ...s, revision: s.revision + 1, postes };
}

/** Sources de valeurs absentes des sources de l'étude (une source retirée de l'onglet Données). */
export function sourcesOrphelines(etude: Pick<EtudeEconomique, "sources" | "scenarios" | "diagnostic">): string[] {
  const connues = new Set(etude.sources.map((s) => `${s.id}\u0000${s.revision}`));
  const orphelines = new Set<string>();
  const voir = (v: ValeurEconomique) => {
    if ("source" in v && v.source && !connues.has(`${v.source.id}\u0000${v.source.revision}`)) orphelines.add(v.source.id);
  };
  for (const s of etude.scenarios) {
    for (const h of s.hypotheses) voir(h.valeur);
    for (const p of s.postes) (p.valorisation.mode === "unitaire" ? [p.valorisation.quantite, p.valorisation.prixUnitaire] : [p.valorisation.montant]).forEach(voir);
  }
  // ECO-L05 : indicateurs du diagnostic et taux des étapes de demande.
  for (const i of etude.diagnostic?.indicateurs ?? []) voir(i.valeur);
  for (const d of etude.diagnostic?.demandes ?? []) for (const e of d.etapes) voir(e.taux);
  return [...orphelines];
}

export type LigneAffichee = { etat: "valorise"; montant: number } | { etat: "non-evalue"; motif: string } | { etat: "hors-total"; texte: string };

/** Montant d'un poste tel qu'affiché : même libellé que le résultat (« Non évaluée ») avec son motif. */
export function ligneAffichee(l: LignePoste, relation: CouverturePoste["relation"]): LigneAffichee {
  switch (l.etat) {
    case "valorise": return { etat: "valorise", montant: l.montant };
    case "exclu": return { etat: "hors-total", texte: localise(M.exclu, l.motif) };
    case "non-applicable": return { etat: "hors-total", texte: localise(M.nonApplicable, l.motif) };
    case "couvert": return { etat: "hors-total", texte: localise(relation === "inclus-dans" ? M.inclusNonAdditionne : M.remplaceNonAdditionne) };
    case "non-valorise": {
      const detail = l.detail ?? modeleInterface(M.motifSansDetail, LANGUE);
      const motif = {
        "quantite-absente": localise(M.motifQuantiteAbsente, detail),
        "prix-absent": localise(M.motifPrixAbsent, detail),
        "montant-absent": localise(M.motifMontantAbsent, detail),
        "devise-non-declaree": localise(M.motifDeviseNonDeclaree),
        "devise-differente": localise(M.motifDeviseDifferente, detail),
        "unites-incompatibles": localise(M.motifUnites, uniteAffichee(detail).replace("|", " / ")),
        "hors-plage": localise(M.motifHorsPlage),
      }[l.motif];
      return { etat: "non-evalue", motif };
    }
  }
}

/**
 * Avertissements de la valorisation, en libellés (poste nommé par son libellé). Revues B et D #881 : la phrase porte un
 * libellé saisi (« Dalle 1,2 ») ; elle est rendue dans la langue de l'interface et posée hors traduction, la couche de
 * traduction lirait sinon la virgule comme un séparateur décimal.
 */
export function avertissementsAffiches(v: ValorisationScenario, libelles: ReadonlyMap<string, string>,
  langue: keyof typeof TEXTES_CHIFFRES_STUDIO06 = "fr"): string[] {
  const T = TEXTES_CHIFFRES_STUDIO06[langue];
  return v.avertissements.map((a) => {
    const nom = libelles.get(a.poste) ?? a.poste;
    if (a.code === "chevauchement") return gabarit(T.avertissementChevauchement, nom);
    if (a.code === "remplacement-incomplet") return gabarit(T.avertissementRemplacement, nom);
    return gabarit(T.avertissementProbleme, nom, a.detail);
  });
}

/**
 * ECO-L04c : origine du montant d'un poste (ECO-A16), telle qu'affichée dans le tableau des postes. Un poste non
 * valorisé reprend le motif de son montant ; un poste hors total n'a pas d'origine à afficher.
 */
export function origineAffichee(p: PosteEconomique, a: LigneAffichee | null): string {
  if (!a || a.etat === "hors-total") return "";
  if (a.etat === "non-evalue") return a.motif;
  const v = p.valorisation;
  if (v.mode === "forfait") return v.montant.etat === "observee" ? MP.forfaitObserve : v.montant.etat === "calculee" ? MP.forfaitCalcule : MP.forfaitDeclare;
  const qObs = v.quantite.etat === "observee", pObs = v.prixUnitaire.etat === "observee";
  if (v.prixUnitaire.etat === "calculee") return v.quantite.etat === "calculee" ? MP.calculeeCalcule : qObs ? MP.observeeCalcule : MP.ressaisieCalcule;
  if (v.quantite.etat === "calculee") return pObs ? MP.calculeeObserve : MP.calculeeDeclare;
  return qObs ? (pObs ? MP.observeeObserve : MP.observeeDeclare) : (pObs ? MP.ressaisieObserve : MP.ressaisieDeclare);
}

/** Postes comptés et non valorisés, avec leur motif : le total les annonce au lieu de les taire. */
export function postesNonEvalues(v: ValorisationScenario, libelles: ReadonlyMap<string, string>): { poste: string; libelle: string; motif: string }[] {
  return v.lignes.flatMap((l) => {
    if (l.etat !== "non-valorise") return [];
    const a = ligneAffichee(l, "autonome");
    return a.etat === "non-evalue" ? [{ poste: l.poste, libelle: libelles.get(l.poste) ?? l.poste, motif: a.motif }] : [];
  });
}

/** Changement d'un poste depuis la révision enregistrée (ECO-A07) : prix, quantité, les deux, ou rien. */
export function changementPoste(avant: PosteEconomique | undefined, apres: PosteEconomique): "prix" | "quantite" | "deux" | null {
  if (!avant || avant.valorisation.mode !== "unitaire" || apres.valorisation.mode !== "unitaire") return null;
  const q = JSON.stringify(avant.valorisation.quantite) !== JSON.stringify(apres.valorisation.quantite);
  const pr = JSON.stringify(avant.valorisation.prixUnitaire) !== JSON.stringify(apres.valorisation.prixUnitaire);
  return q && pr ? "deux" : q ? "quantite" : pr ? "prix" : null;
}

/** Un poste lié à un métré de la Planche : raccordement non ouvert (décision réservée), l'étude ne s'enregistre pas. */
export const postesLiesMetre = (scenarios: readonly ScenarioEconomique[]) => scenarios.flatMap((s) => s.postes.filter((p) => p.metre !== undefined));
