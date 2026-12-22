/**
 * Studio 06 · révisions : textes du panneau de lecture d'une révision passée et de sa comparaison avec la
 * révision actuelle. Pur : ni React, ni DOM. Les nombres et les dates suivent la langue de l'interface ; ils sont
 * posés hors traduction (voir TEXTES_REVISION_STUDIO06). Rien n'est déduit : un écart non évalué est dit tel.
 */
import type {
  ComparaisonRevisions, ConventionsEconomiques, EtudeEconomique, OrigineEcart, ValeurNumerique,
} from "@parcours/domain-model";
import { dateAffichee, type LangueDate } from "./cadre-etude";
import type { SourceVue } from "./donnees-etude";
import { accorder, gabarit } from "./gabarit";
import { memeUnite, uniteAffichee } from "@parcours/domain-model";
import { MESSAGES_COMPARER as MK, TEXTES_CHIFFRES_STUDIO06, TEXTES_REVISION_STUDIO06 } from "./messages";

export type Langue = LangueDate;

/** Formats des nombres de la langue : `nombre` pour une valeur, `signe` pour un écart (« +12 600 », « −400 »). */
export function formatsNombres(langue: Langue): { nombre: (n: number) => string; signe: (n: number) => string } {
  const locale = langue === "en" ? "en-GB" : "fr-FR";
  const nombre = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const signe = new Intl.NumberFormat(locale, { maximumFractionDigits: 4, signDisplay: "exceptZero" });
  // Le signe moins typographique, dans les deux langues : « −400 » se lit mieux qu'un trait d'union.
  return { nombre: (n) => nombre.format(n), signe: (n) => signe.format(n).replace("-", "\u2212") };
}

/** Écart de montant signé avec sa devise ; « Non évalué » si l'écart ou la devise manque. */
export function ecartAffiche(ecart: number | null, devise: string | null, langue: Langue): string {
  if (ecart === null || devise === null) return TEXTES_REVISION_STUDIO06[langue].nonEvalue;
  return `${formatsNombres(langue).signe(ecart)} ${devise}`;
}

export function resumeCadre(etude: EtudeEconomique, projet: string | null, langue: Langue): string {
  const T = TEXTES_REVISION_STUDIO06[langue];
  const c = etude.conventions;
  return [
    c.devise ?? T.deviseNonDeclaree,
    c.dateReference === null ? T.dateNonDeclaree : dateAffichee(c.dateReference, langue),
    etude.rattachement.type === "autonome" ? T.autonome : gabarit(T.projet, projet ?? etude.rattachement.projectId),
  ].join(" · ");
}

export function resumeSources(sources: readonly Pick<SourceVue, "disponible">[], langue: Langue): string {
  const T = TEXTES_REVISION_STUDIO06[langue];
  const n = sources.length;
  const total = n === 0 ? T.sourcesZero : n === 1 ? T.sourcesUne : gabarit(T.sourcesN, n);
  const indisponibles = sources.filter((s) => !s.disponible).length;
  return indisponibles === 0 ? total : `${total} · ${accorder(T.indisponibles, indisponibles, langue)}`;
}

export function resumeScenarios(etude: EtudeEconomique, langue: Langue): string {
  const postes = etude.scenarios.reduce((t, s) => t + s.postes.length, 0);
  const T = TEXTES_REVISION_STUDIO06[langue];
  return `${accorder(T.nbScenarios, etude.scenarios.length, langue)} · ${accorder(T.nbPostes, postes, langue)}`;
}

/** Vrai seulement si les deux documents entiers sont égaux ; toute autre différence, même inconnue de l'écran, est dite. */
export function revisionsIdentiques(c: ComparaisonRevisions): boolean {
  return c.identiques;
}

/** Écart entre deux révisions : « Non comparable » si leurs conventions de montant diffèrent, jamais un chiffre. */
export function ecartRevision(ecart: number | null, c: ComparaisonRevisions, langue: Langue): string {
  return c.nonComparable.length > 0 ? TEXTES_REVISION_STUDIO06[langue].nonComparable : ecartAffiche(ecart, c.devise, langue);
}

/** Raison d'une comparaison non chiffrée : les conventions de montant qui diffèrent, ou `null`. */
export function raisonNonComparable(c: ComparaisonRevisions, langue: Langue): string | null {
  const T = TEXTES_REVISION_STUDIO06[langue];
  return c.nonComparable.length === 0 ? null : gabarit(T.nonComparableRaison, c.nonComparable.map((k) => T.raisons[k]).join(", "));
}

/** Autres parties du document qui changent (cadre, scénarios hors postes, diagnostic, plages), ou `null`. */
export function autresChangements(c: ComparaisonRevisions, langue: Langue): string | null {
  const T = TEXTES_REVISION_STUDIO06[langue];
  return c.autres.length === 0 ? null : gabarit(T.autres, c.autres.map((p) => T.parties[p]).join(", "));
}

/**
 * Résumé plié de la comparaison. « Non comparable » vient en premier avec sa raison ; puis les postes qui changent
 * et l'écart total de chaque scénario comparé qui change (« Non évalué » s'il ne l'est pas ; aucun chiffre si non
 * comparable) ; sans écart sur les conventions, les sources et les postes, il le dit ; enfin les autres changements.
 * « Identique » seulement si tout le document l'est.
 */
export function resumeComparaison(c: ComparaisonRevisions, langue: Langue): string {
  const T = TEXTES_REVISION_STUDIO06[langue];
  if (revisionsIdentiques(c)) return T.identique;
  const parties: string[] = [];
  const raison = raisonNonComparable(c, langue);
  if (raison !== null) parties.push(raison);
  const chiffre = c.postesChanges > 0 || c.conventions.length > 0 || c.sources.ajoutees.length + c.sources.retirees.length + c.sources.changees.length > 0
    || c.scenarios.some((s) => s.etat !== "compare");
  // « Aucun écart sur … les sources et les postes » serait faux si un autre champ d'un poste ou d'une source change.
  // Seuls l'ordre ou le compteur changent : ils sont nommés, sans « Aucun écart » devant.
  const nommes = c.autres.length > 0 && c.autres.every((p) => p === "ordre" || p === "compteur");
  if (!chiffre) { if (!nommes && !c.autres.includes("postes") && !c.autres.includes("sources")) parties.push(T.aucunEcart); }
  else {
    parties.push(`${accorder(T.postesChangent, c.postesChanges, langue)} · ${accorder(T.inchangesCourt, c.postesInchanges, langue)}`);
    const compares = c.scenarios.filter((s) => s.etat === "compare");
    const changes = compares.filter((s) => s.comparaison.postes.length > 0);
    if (raison === null && compares.length === 1 && changes.length === 1) parties.push(gabarit(T.ecart, ecartAffiche(changes[0]!.ecartTotal, c.devise, langue)));
    else if (raison === null && changes.length > 0) {
      parties.push(gabarit(T.ecart, changes.map((s) => gabarit(T.ecartScenario, s.nom, ecartAffiche(s.ecartTotal, c.devise, langue))).join(", ")));
    }
  }
  const autres = autresChangements(c, langue);
  if (autres !== null) parties.push(autres);
  return parties.join(" · ");
}

/** Valeur d'une convention affichée : date au format de la langue, « non déclaré » si absente. */
export function valeurConvention(cle: keyof ConventionsEconomiques, v: ConventionsEconomiques[keyof ConventionsEconomiques], langue: Langue): string {
  const T = TEXTES_REVISION_STUDIO06[langue];
  if (v === null) return T.nonDeclaree;
  if (cle === "dateReference" && typeof v === "string") return dateAffichee(v, langue);
  if (cle === "horizon" && typeof v === "number") return gabarit(T.horizon, formatsNombres(langue).nombre(v));
  // Valeurs codées (taxes, montants, pas) : leur libellé ; une saisie libre (devise, surfaces) telle quelle.
  return (T.valeurs as Record<string, string>)[String(v)] ?? String(v);
}

/**
 * Origine d'un écart dite pour deux révisions : la révision `r` (consultée) et la révision actuelle. `traduire` :
 * texte français du dictionnaire ; sinon texte déjà dans la langue, posé hors traduction.
 */
export function origineRevision(o: OrigineEcart, r: number, langue: Langue): { texte: string; traduire: boolean } {
  const t = origineTexte(o, r, langue);
  return { texte: t, traduire: o.code === "categorie-differente" || o.code === "couverture-differente" || o.code === "mode-different" || o.code === "calendrier" };
}

function origineTexte(o: OrigineEcart, r: number, langue: Langue): string {
  const T = TEXTES_REVISION_STUDIO06[langue];
  const C = TEXTES_CHIFFRES_STUDIO06[langue];
  const { nombre } = formatsNombres(langue);
  const valeur = (v: ValeurNumerique) => `${nombre(v.valeur)} ${uniteAffichee(v.unite)}`;
  // Même unité des deux côtés : elle n'est écrite qu'une fois (« de 420 à 465 CHF/m³ »).
  const de = (x: ValeurNumerique, y: ValeurNumerique) => (memeUnite(x.unite, y.unite) ? nombre(x.valeur) : valeur(x));
  switch (o.code) {
    case "quantite": return gabarit(C.quantite, de(o.de, o.a), valeur(o.a));
    case "prix-unitaire": return gabarit(C.prixUnitaire, de(o.de, o.a), valeur(o.a));
    case "montant": return gabarit(C.montant, de(o.de, o.a), valeur(o.a));
    case "present-reference-seulement": return gabarit(T.presentAncienne, r);
    case "present-compare-seulement": return T.presentActuelle;
    case "non-evalue-des-deux-cotes": return T.nonEvalueDeux;
    case "non-evalue-reference": return gabarit(T.nonEvalueAncienne, r);
    case "non-evalue-compare": return T.nonEvalueActuelle;
    // Textes sans nombre : traduits par le dictionnaire, comme dans l'onglet Comparer.
    case "categorie-differente": return MK.categorieDifferente;
    case "couverture-differente": return MK.couvertureDifferente;
    case "mode-different": return MK.modeDifferent;
    case "calendrier": return MK.calendrierDifferent;
  }
}
