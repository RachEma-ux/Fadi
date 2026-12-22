/**
 * Studio 06 · sections pliables : résumé d'une ligne de chaque section. Pur : ni React, ni DOM. Ordre : ce qui
 * bloque l'enregistrement (« Bloquant : … », ou « À remplir : … » tant que la personne n'a pas essayé d'enregistrer),
 * puis les refus et les « Non évalué », puis le contenu. Rien n'est calculé ici qui ne le soit déjà ailleurs.
 */
import { conventionsManquantes } from "@parcours/domain-model";
import { conventionsDeSaisie, dateAffichee, dateIso, type LangueDate, type SaisieCadre } from "./cadre-etude";
import { gabarit } from "./gabarit";
import { TEXTES_SECTIONS_STUDIO06 } from "./messages";

export type Langue = LangueDate;

/** Résumé d'une section : son texte, et `bloquant` si la section empêche l'enregistrement (style « erreur »). */
export interface Resume { texte: string; bloquant: boolean }

const resume = (texte: string, bloquant = false): Resume => ({ texte, bloquant });
const joindre = (parties: readonly (string | null | false | undefined)[], langue: Langue) =>
  parties.filter((p): p is string => typeof p === "string" && p !== "").join(TEXTES_SECTIONS_STUDIO06[langue].sep);
/** « question et périmètre », « a, b et c ». */
export function enumerer(mots: readonly string[], langue: Langue): string {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  return mots.length <= 1 ? (mots[0] ?? "") : `${mots.slice(0, -1).join(T.liste)}${T.et}${mots.at(-1)}`;
}

/**
 * Bloc Étude : question et périmètre requis pour enregistrer. Tant que la personne n'a pas essayé d'enregistrer,
 * « À remplir », en style normal ; après un enregistrement refusé, « Bloquant ».
 */
export function resumeEtude(s: SaisieCadre, refusee: boolean, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  const manque: string[] = [...(s.question.trim() ? [] : [T.question]), ...(s.perimetre.trim() ? [] : [T.perimetre])];
  if (manque.length > 0) return resume(gabarit(refusee ? T.bloquant : T.aRemplir, enumerer(manque, langue)), refusee);
  return resume(s.question.trim().replace(/\s+/g, " "));
}

/** Convention saisie qui empêche l'enregistrement (valeur fausse), dans l'ordre des refus de l'enregistrement. */
export function conventionInvalide(s: SaisieCadre, langue: Langue): "date" | "devise" | "horizon" | null {
  if (dateIso(s.dateReference, langue) === undefined) return "date";
  const c = conventionsDeSaisie(s, langue);
  if (c.devise !== null && !/^[A-Z]{3}$/.test(c.devise)) return "devise";
  if (c.horizon !== null && !(Number.isSafeInteger(c.horizon) && c.horizon > 0 && c.horizon <= 1200)) return "horizon";
  return null;
}

/** Bloc Conventions : valeur fausse (bloquante dès la saisie), conventions requises non déclarées, puis les valeurs. */
export function resumeConventions(s: SaisieCadre, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  const invalide = conventionInvalide(s, langue);
  if (invalide) {
    const valeur = invalide === "date" ? s.dateReference : invalide === "devise" ? s.devise : s.horizon;
    return resume(gabarit(T.bloquant, gabarit(T.valeurInvalide, T.conventions[invalide], valeur.trim())), true);
  }
  const c = conventionsDeSaisie(s, langue);
  const manquantes = conventionsManquantes(c);
  const noms = { devise: T.conventions.devise, dateReference: T.conventions.date, taxes: T.conventions.taxes, montants: T.conventions.montants } as Record<string, string>;
  const tete = manquantes.length === 0 ? null : manquantes.length === 1 ? gabarit(T.nonDeclaree, noms[manquantes[0]!] ?? manquantes[0]!) : gabarit(T.nonDeclarees, manquantes.length);
  return resume(joindre([tete, c.devise, c.dateReference && dateAffichee(c.dateReference, langue), c.taxes && T.taxes[c.taxes]], langue));
}

/** Colonne « Mes études ». */
export function resumeEtudes(liste: { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; etudes: readonly unknown[] }, revisionOuverte: number | null, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (liste.etat === "chargement") return resume(T.lecture);
  if (liste.etat === "erreur") return resume(T.listeIllisible);
  const n = liste.etudes.length;
  return resume(joindre([n === 0 ? T.etudes.zero : n === 1 ? T.etudes.une : gabarit(T.etudes.n, n),
    n > 0 && (revisionOuverte === null ? T.aucuneOuverte : gabarit(T.revisionOuverte, revisionOuverte))], langue));
}

/** Révisions de l'étude ouverte : nombre et jour de la dernière (`jour` : date déjà au format de la langue). */
export function resumeRevisions(n: number, jour: string, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  return resume(n === 1 ? gabarit(T.revisions.une, jour) : gabarit(T.revisions.n, n, jour));
}

type Compte = { readonly zero: string; readonly une: string; readonly n: string };
/** « Aucun … », « 1 … », « n … ». */
export const compter = (c: Compte, n: number) => (n === 0 ? c.zero : n === 1 ? c.une : gabarit(c.n, n));
/** Premier mot en capitale : « export » → « Export ». */
const capitale = (t: string) => t.charAt(0).toLocaleUpperCase() + t.slice(1);

/** Sources de l'étude : indisponibles (bloquant), droits refusés, puis le nombre de sources. */
export function resumeSources(sources: readonly { disponible: boolean; droits: Readonly<Partial<Record<string, string>>> | null }[], langue: Langue,
  refusee = false): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  const indisponibles = sources.filter((s) => !s.disponible).length;
  const refuses = (Object.keys(T.usages) as (keyof typeof T.usages)[]).filter((u) => sources.some((s) => s.droits?.[u] === "refuse")).map((u) => T.usages[u]);
  return resume(joindre([
    indisponibles > 0 ? gabarit(T.bloquant, compter({ zero: "", ...T.sourcesIndisponibles }, indisponibles)) : refusee && gabarit(T.bloquant, T.sourceRetiree),
    refuses.length === 1 ? gabarit(T.refuse.un, capitale(refuses[0]!)) : refuses.length > 1 && gabarit(T.refuse.n, refuses.join(T.liste)),
    compter(T.sources, sources.length),
  ], langue), indisponibles > 0 || refusee);
}

/** Rubriques : combien restent non évaluées. */
export function resumeRubriques(rubriques: readonly { declaree: string | null }[], langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  const n = rubriques.filter((r) => r.declaree === null).length;
  return resume(n === 0 ? gabarit(T.rubriquesDeclarees, rubriques.length) : gabarit(T.rubriquesNonEvaluees, n, rubriques.length));
}

/** Diagnostic territorial : incohérent (bloquant), sinon ce qui est déclaré. */
export function resumeDiagnostic(d: { territoires: readonly unknown[]; indicateurs: readonly unknown[]; agregations: readonly unknown[] }, incoherent: boolean, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  const vide = d.territoires.length === 0 && d.indicateurs.length === 0;
  return resume(joindre([
    incoherent && gabarit(T.bloquant, T.diagnosticIncoherent),
    vide ? T.diagnosticVide : compter(T.territoires, d.territoires.length),
    !vide && compter(T.indicateurs, d.indicateurs.length),
    !vide && d.agregations.length > 0 && compter(T.agregations, d.agregations.length),
  ], langue), incoherent);
}

/** Données retenues dans GeoData : nombre, et combien sont déjà sources de l'étude. */
export function resumeRetenues(etat: "chargement" | "erreur" | "prete", n: number, dansEtude: number, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (etat === "chargement") return resume(T.lecture);
  if (etat === "erreur") return resume(T.lectureImpossible);
  return resume(joindre([compter(T.retenues, n), dansEtude > 0 && gabarit(T.dansEtude, dansEtude)], langue));
}

/**
 * Demande potentielle du scénario affiché. `etat` : celui de la section (sans-scenario, sans-base, vide,
 * non-evaluee, evaluee) ; `resultat` : demande déjà formatée avec son unité.
 */
export function resumeDemande(etat: "sans-scenario" | "sans-base" | "vide" | "non-evaluee" | "evaluee", etapes: number, resultat: string | null, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (etat === "sans-scenario") return resume(gabarit(T.nonEvaluee, T.aucunScenario));
  if (etat === "sans-base") return resume(gabarit(T.nonEvaluee, T.aucunEffectif));
  if (etat === "vide") return resume(gabarit(T.nonEvaluee, T.aucuneChaine));
  if (etat === "non-evaluee" || resultat === null) return resume(joindre([gabarit(T.nonEvaluee, T.chaineIncomplete), compter(T.etapes, etapes)], langue));
  return resume(joindre([resultat, compter(T.etapes, etapes)], langue));
}

/** Postes du scénario affiché : métré lié (bloquant), devise absente, postes non évalués, puis le nombre de postes. */
export function resumePostes(postes: number, nonEvalues: readonly string[], deviseDeclaree: boolean, lieMetre: boolean, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  return resume(joindre([
    lieMetre && gabarit(T.bloquant, T.metre),
    !deviseDeclaree && postes > 0 && gabarit(T.nonEvalue, T.deviseNonDeclaree),
    nonEvalues.length > 0 && gabarit(T.nonEvalue, nonEvalues.join(T.liste)),
    compter(T.postes, postes),
  ], langue), lieMetre);
}

/** Résultat du scénario affiché : devise absente, postes non évalués et total partiel, sinon la couverture. */
export function resumeResultat(valorises: number, comptes: number, nonEvalues: readonly string[], deviseDeclaree: boolean, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (!deviseDeclaree) return resume(gabarit(T.nonEvalue, T.deviseNonDeclaree));
  if (nonEvalues.length > 0) return resume(joindre([gabarit(T.nonEvalue, nonEvalues.join(T.liste)), gabarit(T.partiel, valorises, comptes)], langue));
  return resume(gabarit(T.valorises, valorises, comptes));
}

/** Flux par période : VAN et TRI, non évalués en tête (`van`, `tri` : valeurs formatées, ou `null`). */
export function resumeFlux(van: string | null, tri: string | null, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (van === null && tri === null) return resume(gabarit(T.nonEvaluees, T.vanTri));
  if (van === null) return resume(joindre([gabarit(T.nonEvaluee, T.vanSeule), gabarit(T.tri, tri!)], langue));
  if (tri === null) return resume(joindre([gabarit(T.nonEvalue, T.triSeul), gabarit(T.van, van)], langue));
  return resume(joindre([gabarit(T.van, van), gabarit(T.tri, tri)], langue));
}

type Categorie = "investissement" | "exploitation" | "recette" | "ajustement";

/**
 * Comparaison de deux scénarios : catégories non évaluées en tête, puis l'écart de chaque catégorie évaluée qui
 * change (« écart nul » si aucune). Montants déjà écrits dans le format de la langue.
 */
export function resumeComparerScenarios(ecarts: readonly { categorie: Categorie; ecart: string | null; nul: boolean }[] | null, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (ecarts === null) return resume(T.indisponible);
  const nonEvaluees = ecarts.filter((e) => e.ecart === null).map((e) => T.categories[e.categorie]);
  const evaluees = ecarts.filter((e) => e.ecart !== null);
  const changes = evaluees.filter((e) => !e.nul);
  // Un écart n'est dit que pour les catégories évaluées : aucune évaluée (sans devise), aucun écart écrit.
  return resume(joindre([
    nonEvaluees.length > 0 && gabarit(nonEvaluees.length > 1 ? T.nonEvaluees : T.nonEvaluee, nonEvaluees.join(T.liste)),
    evaluees.length > 0 && (changes.length === 0 ? T.ecartNul : gabarit(T.ecart, changes.map((e) => gabarit(T.ecartCategorie, T.categories[e.categorie], e.ecart!)).join(T.liste))),
  ], langue));
}

/** Écarts par poste : postes dont l'écart n'est pas évalué en tête, puis le nombre de postes en écart. */
export function resumeEcartsPostes(postes: number, nonEvalues: readonly string[], langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (postes === 0) return resume(T.aucunEcartPoste);
  return resume(joindre([nonEvalues.length > 0 && gabarit(T.nonEvalue, nonEvalues.join(T.liste)), compter(T.postesEcart, postes)], langue));
}

/**
 * Sensibilité : plage refusée (bloquant, avec son motif), ou refusée par le serveur à l'enregistrement (bloquant, même
 * sans motif local), sinon le nombre de plages et la plage affichée.
 */
export function resumeSensibilite(etat: {
  valeurs: number; plages: number; refus: string | null; plage: [string, string] | null; refuseeServeur?: boolean;
}, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (etat.valeurs === 0) return resume(T.aucuneValeur);
  if (etat.refus !== null) return resume(joindre([gabarit(T.bloquant, gabarit(T.plageRefusee, etat.refus)), etat.plages > 0 && compter(T.plages, etat.plages)], langue), true);
  if (etat.refuseeServeur) return resume(joindre([gabarit(T.bloquant, T.plageRefuseeServeur), etat.plages > 0 && compter(T.plages, etat.plages)], langue), true);
  return resume(joindre([compter(T.plages, etat.plages), etat.plage && gabarit(T.plage, ...etat.plage)], langue));
}

/** Formulaire de publication : changements non enregistrés en tête, puis révision, scénarios retenus, limites. */
export function resumePublier(revision: number, scenarios: number, limites: number, nonEnregistres: boolean, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  return resume(joindre([nonEnregistres && T.nonEnregistres, gabarit(T.revisionN, revision), compter(T.scenariosPublies, scenarios), compter(T.limites, limites)], langue));
}

/** Publications : une publication dépassée par une révision postérieure en tête, puis le nombre, « à jour » si toutes le sont. */
export function resumePublications(liste: readonly { id: string; situation: { etat: string } | null }[] | "erreur" | null, langue: Langue): Resume {
  const T = TEXTES_SECTIONS_STUDIO06[langue];
  if (liste === null) return resume(T.lecture);
  if (liste === "erreur") return resume(T.listeIllisible);
  const posterieure = liste.find((p) => p.situation?.etat === "revision-posterieure");
  const aJour = liste.length > 0 && liste.every((p) => p.situation?.etat === "a-jour");
  return resume(joindre([posterieure && gabarit(T.posterieure, posterieure.id), compter(T.publications, liste.length), aJour && T.aJour], langue));
}
