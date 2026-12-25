import { z } from "zod";
import { RevisionEtudeSchema, type RevisionEtude } from "./studio-etude.js";

const identifiant = z.string().trim().min(1);
const reference = RevisionEtudeSchema;
const nombre = z.number();
const fraction = nombre.min(0).max(1);
const points = z.int().min(0).max(100);

function cleReference(r: RevisionEtude): string {
  return JSON.stringify([r.id, r.revision]);
}

function uniques<T>(elements: readonly T[], cle: (element: T) => string): boolean {
  return new Set(elements.map(cle)).size === elements.length;
}

const references = z.array(reference).min(1).refine(liste => uniques(liste, cleReference));
const choixVariante = z.strictObject({ scenario: reference, definition: reference });
const repere = z.strictObject({
  bas: nombre, haut: nombre, unite: identifiant, sens: z.enum(["maximiser", "minimiser"]),
}).refine(v => v.bas < v.haut, { path: ["haut"] });
const choixCritere = z.strictObject({ id: identifiant, definition: reference, repere: repere.optional() });
/**
 * Critère /2 : un intitulé saisi, et une définition seulement quand un producteur l'a publiée. Un critère repris d'une
 * intention /1 garde sa définition et peut rester sans intitulé ; un critère nouveau est nommé.
 */
const choixCritereNomme = z.strictObject({
  id: identifiant, intitule: identifiant.max(150).optional(), definition: reference.optional(), repere: repere.optional(),
}).refine(c => c.intitule !== undefined || c.definition !== undefined, { path: ["intitule"] });
const seuil = z.strictObject({
  type: z.literal("seuil"), comparateur: z.enum(["<", "<=", "=", ">=", ">"]), seuil: nombre, unite: identifiant,
});
const choixContrainte = z.strictObject({
  id: identifiant,
  definition: reference,
  controle: z.discriminatedUnion("type", [seuil, z.strictObject({ type: z.literal("documentaire") })]),
});
const PREFIXE_CLAUSE = "clause-reglement/1:";
/** Longueur du motif d'un avis, écran et serveur. */
export const MOTIF_AVIS_MAX = 500;
/** Avis d'une personne sur une clause, pour une révision de la variante et un contenu exact de la clause. */
const avisClause = z.strictObject({
  scenario: reference, definition: reference, avis: z.enum(["respectee", "non_respectee"]),
  motif: identifiant.max(MOTIF_AVIS_MAX),
});
export type AvisClause = z.infer<typeof avisClause>;
/**
 * Clause d'un règlement (format /3). `definition` de la contrainte porte la clause et l'empreinte de son contenu ; un avis
 * donné pour une autre définition ou une autre révision de la variante reste déclaré, mais ne vaut plus.
 */
const controleClause = z.strictObject({
  type: z.literal("clause"), couche: identifiant.max(128), version: identifiant.max(128), code: identifiant.max(200), date: z.iso.date(),
  avis: z.array(avisClause).max(3).refine(liste => uniques(liste, a => a.scenario.id)),
});
export type ControleClause = z.infer<typeof controleClause>;
const choixContrainteOuClause = choixContrainte.extend({
  controle: z.discriminatedUnion("type", [seuil, z.strictObject({ type: z.literal("documentaire") }), controleClause]),
}).refine(({ definition, controle }) => controle.type !== "clause" || definition.id === idClause(controle), { path: ["definition"] });
/** Une clause est désignée par sa couche, qui fixe sa version, et par son code dans cette couche. */
export function idClause({ couche, code }: Pick<ControleClause, "couche" | "code">): string {
  return PREFIXE_CLAUSE + JSON.stringify([couche, code]);
}
/** Couche de la clause que désigne une définition, ou `null` si elle désigne autre chose. */
export function coucheDeClause({ id }: RevisionEtude): string | null {
  if (!id.startsWith(PREFIXE_CLAUSE)) return null;
  try {
    const lue = z.tuple([identifiant, identifiant]).safeParse(JSON.parse(id.slice(PREFIXE_CLAUSE.length)));
    return lue.success ? lue.data[0] : null;
  } catch {
    return null;
  }
}
const poids = z.strictObject({ critereId: identifiant, points });
const choixProfil = z.strictObject({
  id: identifiant,
  poids: z.array(poids).refine(liste => uniques(liste, p => p.critereId)),
});

const profilsChoisis = z.array(choixProfil).max(2).refine(liste => uniques(liste, p => p.id));
const variantesChoisies = z.array(choixVariante).max(3).refine(liste => uniques(liste, v => cleReference(v.scenario)));
const controlesEtProfils = {
  contraintes: z.array(choixContrainte).refine(liste => uniques(liste, c => c.id)),
  profils: profilsChoisis,
};

/**
 * Nombre admis à l'enregistrement (G7-019) : la comparaison se calcule pour chaque variante et chaque ligne. Il est
 * contrôlé à l'écriture seulement : une révision déjà scellée se relit toujours.
 */
export const CRITERES_MAX = 20;
export const CONTRAINTES_MAX = 20;

/**
 * Seuls ces paramètres et références peuvent entrer depuis l'interface. Le format /1 reste lu et réécrit tel quel :
 * une révision scellée avant les intitulés n'est jamais convertie. Le format /3 est /2 avec des clauses de règlement ; il
 * n'est écrit que pour elles.
 */
export const IntentionComparaisonSchema = z.discriminatedUnion("format", [
  z.strictObject({
    format: z.literal("studio.comparison-intent/1"),
    variantes: variantesChoisies,
    criteres: z.array(choixCritere).refine(liste => uniques(liste, c => c.id)),
    ...controlesEtProfils,
  }),
  z.strictObject({
    format: z.literal("studio.comparison-intent/2"),
    variantes: variantesChoisies,
    criteres: z.array(choixCritereNomme).refine(liste => uniques(liste, c => c.id)),
    ...controlesEtProfils,
  }),
  z.strictObject({
    format: z.literal("studio.comparison-intent/3"),
    variantes: variantesChoisies,
    criteres: z.array(choixCritereNomme).refine(liste => uniques(liste, c => c.id)),
    contraintes: z.array(choixContrainteOuClause).refine(liste => uniques(liste, c => c.id)),
    profils: profilsChoisis,
  }),
]).refine(intention => {
  const criteres = new Set(intention.criteres.map(c => c.id));
  return intention.profils.every(profil => profil.poids.every(p => criteres.has(p.critereId)));
}, { path: ["profils"] });
export type IntentionComparaison = z.infer<typeof IntentionComparaisonSchema>;

const motifsPreuve = [
  "definition_introuvable", "resultat_introuvable", "preuve_absente", "droit_indisponible", "revision_incompatible",
  "source_non_integree", "methode_indisponible", "couverture_insuffisante", "denominateur_invalide",
  "donnee_non_qualifiee", "preuve_inapplicabilite_absente",
] as const;
const motifPreuve = z.enum(motifsPreuve);
/** Une clause lue ne vaut qu'avec l'avis d'une personne, donné pour ce contenu et cette révision de la variante. */
const motifsClause = ["avis_absent", "avis_a_revoir", "contact_indistinct", "clause_hors_validite", "clause_remplacee"] as const;
const nonEvaluee = { etat: z.literal("non_evaluee"), motif: motifPreuve };
const assise = z.strictObject({
  perimetre: reference,
  repere: reference,
  // Le producteur scelle ensemble début, fin et fuseau sous cette révision.
  // La période nulle est réservée aux méthodes dont la preuve ne dépend pas du temps.
  periode: reference.nullable(),
  methode: reference,
  parametres: z.record(identifiant, z.json()),
  resolution: z.strictObject({ pas: nombre.positive(), unite: identifiant }).nullable(),
  couverture: z.strictObject({ emprise: reference, proportion: fraction }),
  sources: references,
  nature: z.enum(["observed", "official", "estimated", "modelled", "scenario", "derived"]),
});
const preuve = z.strictObject({ resultat: reference, sources: references, qualite: reference, droits: references });
const quantite = { valeur: nombre, unite: identifiant };
const identiteCritere = { critereId: identifiant, definition: reference };
/** `precision` : écart que la mesure ne distingue pas, dans son unité. Absente, la valeur est lue comme exacte. */
const quantitePrecise = { ...quantite, precision: nombre.nonnegative().optional() };
const preuveMesure = { ...quantitePrecise, preuve, base: assise };
function sourcesCouvertes(mesure: { base: { sources: RevisionEtude[] }; preuve: { sources: RevisionEtude[] } }): boolean {
  const sources = new Set(mesure.preuve.sources.map(cleReference));
  return mesure.base.sources.every(source => sources.has(cleReference(source)));
}

const critereQualifie = z.strictObject({ ...identiteCritere, ...preuveMesure, etat: z.literal("qualifiee") })
  .refine(sourcesCouvertes, { path: ["base", "sources"] });
const preuveCritere = z.discriminatedUnion("etat", [
  critereQualifie,
  z.strictObject({ ...identiteCritere, ...nonEvaluee }),
]);

const identiteContrainte = { contrainteId: identifiant, definition: reference };
const preuveControle = { preuve, portee: reference };
/** `exacte` : valeur que la géométrie établit sans erreur d'arrondi, quand l'autorité peut la prouver. */
const quantiteControlee = { ...quantitePrecise, exacte: nombre.optional() };
const etatControle = z.enum(["satisfaite", "echouee", "sans_objet"]);
/** Avis tel que le serveur le garde : l'auteur, l'instant du premier enregistrement et la version de la clause. */
const avisSigne = avisClause.extend({
  auteur: identifiant, nom: identifiant.nullable(), le: z.iso.datetime(), version: identifiant,
});
export type AvisSigne = z.infer<typeof avisSigne>;
const avecAvis = { avis: avisSigne.optional() };
const preuveContrainte = z.discriminatedUnion("etat", [
  z.strictObject({ ...identiteContrainte, ...preuveControle, ...quantiteControlee, etat: z.literal("mesuree") }),
  z.strictObject({ ...identiteContrainte, ...preuveControle, ...avecAvis, etat: etatControle }),
  z.strictObject({ ...identiteContrainte, ...avecAvis, etat: z.literal("non_evaluee"), motif: z.enum([...motifsPreuve, ...motifsClause]) }),
]);
const preuveVariante = z.discriminatedUnion("etat", [
  choixVariante.extend({
    etat: z.literal("qualifiee"), titre: identifiant,
    criteres: z.array(preuveCritere).refine(liste => uniques(liste, c => c.critereId)),
    contraintes: z.array(preuveContrainte).refine(liste => uniques(liste, c => c.contrainteId)),
  }),
  choixVariante.extend(nonEvaluee),
]);

/** Seul le serveur obtient ces preuves de producteurs qualifiés sous droits courants. */
export const PreuvesComparaisonSchema = z.array(preuveVariante)
  .max(3).refine(liste => uniques(liste, v => cleReference(v.scenario)));
export type PreuvesComparaison = z.infer<typeof PreuvesComparaisonSchema>;
export type PreuveCritereComparaison = z.infer<typeof preuveCritere>;
export type PreuveContrainteComparaison = z.infer<typeof preuveContrainte>;

const motifsCritere = [...motifsPreuve, "critere_non_relie", "repere_absent", "unite_incompatible", "base_incomparable", "hors_domaine"] as const;
const motifCritere = z.enum(motifsCritere);
const motifVariante = z.enum([...motifsPreuve, "contrainte_echouee", "contrainte_non_evaluee"]);
const motifProfil = z.enum(["aucun_critere_declare", "poids_absent", "total_nul", "variantes_insuffisantes"]);
const motifScore = z.enum([...motifVariante.options, ...motifProfil.options, "critere_non_evalue"]);
const motifControle = z.enum([...motifsPreuve, ...motifsClause, "unite_incompatible", "controle_incompatible", "seuil_indistinct"]);

const critereEvalue = z.union([
  z.strictObject({ ...identiteCritere, ...preuveMesure, etat: z.literal("evaluee"), normalisee: fraction })
    .refine(sourcesCouvertes, { path: ["base", "sources"] }),
  z.strictObject({ ...identiteCritere, etat: z.literal("non_evaluee"), motif: motifCritere }),
  // Critère /2 sans définition publiée : aucune mesure ne peut lui être associée.
  z.strictObject({ critereId: identifiant, etat: z.literal("non_evaluee"), motif: z.literal("critere_non_relie") }),
  z.strictObject({ ...identiteCritere, ...preuveMesure, etat: z.literal("non_evaluee"), motif: motifCritere })
    .refine(sourcesCouvertes, { path: ["base", "sources"] }),
]);
const contrainteEvaluee = z.union([
  z.strictObject({ ...identiteContrainte, ...preuveControle, ...avecAvis, etat: etatControle }),
  z.strictObject({ ...identiteContrainte, ...preuveControle, ...quantiteControlee, etat: etatControle }),
  // La mesure reste lisible quand sa précision ne permet pas de trancher.
  z.strictObject({ ...identiteContrainte, ...preuveControle, ...quantiteControlee, etat: z.literal("non_evaluee"), motif: z.literal("seuil_indistinct") }),
  z.strictObject({ ...identiteContrainte, ...avecAvis, etat: z.literal("non_evaluee"), motif: motifControle }),
]);
const axesVariante = {
  titre: identifiant.optional(), criteres: z.array(critereEvalue), contraintes: z.array(contrainteEvaluee),
};
const varianteEvaluee = z.discriminatedUnion("etat", [
  choixVariante.extend({ ...axesVariante, etat: z.literal("admissible"), titre: identifiant }),
  choixVariante.extend({ ...axesVariante, etat: z.literal("ecartee"), motif: z.literal("contrainte_echouee") }),
  choixVariante.extend({ ...axesVariante, etat: z.literal("non_evaluee"), motif: motifVariante }),
]);
const scoreVariante = z.discriminatedUnion("etat", [
  z.strictObject({
    scenario: reference, etat: z.literal("evaluee"), score: fraction,
    contributions: z.array(z.strictObject({ critereId: identifiant, valeur: fraction })),
  }),
  z.strictObject({
    scenario: reference, etat: z.literal("non_evaluee"), motif: motifScore, contributions: z.tuple([]),
  }),
]);
const lectureProfil = {
  id: identifiant, total: z.int().nonnegative().nullable(), scores: z.array(scoreVariante),
  classement: z.array(z.strictObject({ rang: z.int().positive(), scenarios: z.array(reference).min(1) })),
};
const profilEvalue = z.discriminatedUnion("etat", [
  z.strictObject({ ...lectureProfil, etat: z.literal("evaluee") }),
  z.strictObject({ ...lectureProfil, etat: z.literal("non_evaluee"), motif: motifProfil, classement: z.tuple([]) }),
]);
const ordre = z.literal([-1, 0, 1]);
const ecart = nombre.min(-1).max(1);
const sensibilite = z.discriminatedUnion("etat", [
  z.strictObject({
    etat: z.literal("evaluee"), profils: z.tuple([identifiant, identifiant]), paires: z.array(z.strictObject({
      scenarios: z.tuple([reference, reference]), ordreInitial: ordre, ordreVarie: ordre,
      changement: z.enum(["stable", "bascule", "egalite_atteinte", "egalite_quittee"]),
      contributions: z.array(z.strictObject({ critereId: identifiant, ecartInitial: ecart, ecartVarie: ecart })),
    })),
  }),
  z.strictObject({ etat: z.literal("non_evaluee"), motif: z.enum([
    "profils_insuffisants", "classement_indisponible", "variantes_insuffisantes",
  ]) }),
]);

export const ComparaisonEvalueeSchema = z.strictObject({
  variantes: z.array(varianteEvaluee), profils: z.array(profilEvalue), sensibilite,
});
export type ComparaisonEvaluee = z.infer<typeof ComparaisonEvalueeSchema>;

type ChoixContrainte = z.infer<typeof choixContrainteOuClause>;
type ChoixCritere = z.infer<typeof choixCritereNomme>;
type ChoixCritereDefini = ChoixCritere & { definition: RevisionEtude };
type CritereEvalue = z.infer<typeof critereEvalue>;
type ContrainteEvaluee = z.infer<typeof contrainteEvaluee>;
type VarianteEvaluee = z.infer<typeof varianteEvaluee>;
type ProfilEvalue = z.infer<typeof profilEvalue>;
type MotifPreuve = z.infer<typeof motifPreuve>;
type MotifProfil = z.infer<typeof motifProfil>;
type Assise = z.infer<typeof assise>;
type Fraction = readonly [numerateur: bigint, denominateur: bigint];
interface ValeurExacte { valeur: Fraction; precision: Fraction }

const zero: Fraction = [0n, 1n];
const echelleRestitution = 10n ** 336n;

function comparerCles(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function memeRevision(a: RevisionEtude, b: RevisionEtude): boolean {
  return a.id === b.id && a.revision === b.revision;
}

function jsonCanonique(valeur: z.infer<ReturnType<typeof z.json>>): string {
  if (Array.isArray(valeur)) return `[${valeur.map(jsonCanonique).join(",")}]`;
  if (valeur === null || typeof valeur !== "object") return JSON.stringify(valeur);
  const champs = Object.keys(valeur).sort().map(cle => `${JSON.stringify(cle)}:${jsonCanonique(valeur[cle]!)}`);
  return `{${champs.join(",")}}`;
}

function cleAssise(base: Assise): string {
  // Les paramètres de liste gardent leur ordre. L'ordre des sources indépendantes ne change pas l'assise.
  const sources = base.sources.map(cleReference).sort();
  return jsonCanonique({ ...base, sources });
}

function reduire(numerateur: bigint, denominateur: bigint): Fraction {
  if (numerateur === 0n) return zero;
  let a = numerateur < 0n ? -numerateur : numerateur;
  let b = denominateur;
  while (b !== 0n) [a, b] = [b, a % b];
  return [numerateur / a, denominateur / a];
}

function decimale(valeur: number): Fraction {
  const [mantisse = "0", exposant = "0"] = valeur.toString().split("e");
  const [entiere = "0", decimales = ""] = mantisse.split(".");
  const chiffres = BigInt(entiere + decimales);
  const puissance = Number(exposant) - decimales.length;
  return puissance < 0 ? reduire(chiffres, 10n ** BigInt(-puissance)) : [chiffres * 10n ** BigInt(puissance), 1n];
}

function addition([a, b]: Fraction, [c, d]: Fraction): Fraction {
  return reduire(a * d + c * b, b * d);
}

function difference(a: Fraction, [c, d]: Fraction): Fraction {
  return addition(a, [-c, d]);
}

function comparerFractions([a, b]: Fraction, [c, d]: Fraction): -1 | 0 | 1 {
  const difference = a * d - c * b;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

function restituer([numerateur, denominateur]: Fraction): number {
  // Seule la restitution est arrondie à Number. Les 336 décimales couvrent même les sous-normaux JS.
  const decimal = numerateur * echelleRestitution / denominateur;
  return Number(`${decimal}e-336`);
}

/** Précision d'une mesure ramenée à l'échelle de son repère. */
function precisionNormalisee(precision: number, repere: NonNullable<ChoixCritere["repere"]>): Fraction {
  const [n, d] = decimale(precision);
  const [amplitude, echelle] = difference(decimale(repere.haut), decimale(repere.bas));
  return reduire(n * echelle, d * amplitude);
}

function normaliser(valeur: number, repere: NonNullable<ChoixCritere["repere"]>): Fraction {
  // Les décimales des nombres sérialisés donnent un ordre reproductible sans seuil d'égalité ajouté.
  const bas = decimale(repere.bas);
  const haut = decimale(repere.haut);
  const mesure = decimale(valeur);
  const [n, d] = repere.sens === "maximiser" ? difference(mesure, bas) : difference(haut, mesure);
  const [amplitude, echelle] = difference(haut, bas);
  return reduire(n * echelle, d * amplitude);
}

/** Le seuil est à portée de la précision : la mesure ne dit pas de quel côté elle tombe. Une valeur exacte tranche toujours. */
function seuilIndistinct(valeur: number, precision: number, limite: number): boolean {
  if (precision === 0) return false;
  const [n, d] = difference(decimale(valeur), decimale(limite));
  return comparerFractions([n < 0 ? -n : n, d], decimale(precision)) <= 0;
}

function satisfait(valeur: number, controle: z.infer<typeof seuil>): boolean {
  switch (controle.comparateur) {
    case "<": return valeur < controle.seuil;
    case "<=": return valeur <= controle.seuil;
    case "=": return valeur === controle.seuil;
    case ">=": return valeur >= controle.seuil;
    case ">": return valeur > controle.seuil;
  }
}

function evaluerContrainte(choix: ChoixContrainte, source?: PreuveContrainteComparaison): ContrainteEvaluee {
  const identite = { contrainteId: choix.id, definition: choix.definition, etat: "non_evaluee" as const };
  if (!source) return { ...identite, motif: "preuve_absente" };
  if (!memeRevision(source.definition, choix.definition)) return { ...identite, motif: "revision_incompatible" };
  if (source.etat === "non_evaluee" || source.etat === "sans_objet") return source;
  if (choix.controle.type === "documentaire") {
    return source.etat === "mesuree" ? { ...identite, motif: "controle_incompatible" } : source;
  }
  if (choix.controle.type === "clause") {
    // Une clause ne se tranche que par l'avis motivé d'une personne, jamais par une mesure.
    return source.etat === "mesuree" || !source.avis || !memeRevision(source.avis.definition, choix.definition)
      || (source.avis.avis === "respectee") !== (source.etat === "satisfaite")
      ? { ...identite, motif: "controle_incompatible" } : source;
  }
  if (source.etat !== "mesuree") return { ...identite, motif: "controle_incompatible" };
  if (source.unite !== choix.controle.unite) return { ...identite, motif: "unite_incompatible" };
  if (source.exacte === undefined && seuilIndistinct(source.valeur, source.precision ?? 0, choix.controle.seuil)) {
    return { ...source, etat: "non_evaluee", motif: "seuil_indistinct" };
  }
  return { ...source, etat: satisfait(source.exacte ?? source.valeur, choix.controle) ? "satisfaite" : "echouee" };
}

function estDefini(choix: ChoixCritere): choix is ChoixCritereDefini {
  return choix.definition !== undefined;
}

function verifierCritere(choix: ChoixCritereDefini, source: PreuveCritereComparaison | undefined): PreuveCritereComparaison {
  const identite = { critereId: choix.id, definition: choix.definition, etat: "non_evaluee" as const };
  if (!source) return { ...identite, motif: "preuve_absente" };
  if (!memeRevision(source.definition, choix.definition)) return { ...identite, motif: "revision_incompatible" };
  return source;
}

function evaluerCritere(
  choix: ChoixCritere, source: PreuveCritereComparaison, compatible: boolean,
): { lecture: CritereEvalue; exacte?: ValeurExacte } {
  if (source.etat === "non_evaluee") return { lecture: source };
  const mesure = { ...source, etat: "non_evaluee" as const };
  if (!compatible) return { lecture: { ...mesure, motif: "base_incomparable" } };
  if (!choix.repere) return { lecture: { ...mesure, motif: "repere_absent" } };
  if (choix.repere.unite !== source.unite) return { lecture: { ...mesure, motif: "unite_incompatible" } };
  if (source.valeur < choix.repere.bas || source.valeur > choix.repere.haut) {
    return { lecture: { ...mesure, motif: "hors_domaine" } };
  }
  const exacte = normaliser(source.valeur, choix.repere);
  const precision = precisionNormalisee(source.precision ?? 0, choix.repere);
  return { lecture: { ...source, etat: "evaluee", normalisee: restituer(exacte) }, exacte: { valeur: exacte, precision } };
}

function lireVariante(
  intention: IntentionComparaison, choix: z.infer<typeof choixVariante>, source?: PreuvesComparaison[number],
): { variante: VarianteEvaluee; mesures: Map<string, PreuveCritereComparaison> } {
  const definis = (intention.criteres as readonly ChoixCritere[]).filter(estDefini);
  let motif: MotifPreuve | undefined;
  if (!source) motif = "definition_introuvable";
  else if (!memeRevision(choix.definition, source.definition)) motif = "revision_incompatible";
  else if (source.etat === "non_evaluee") motif = source.motif;
  if (motif || source?.etat !== "qualifiee") {
    const cause = motif ?? "definition_introuvable";
    const lecture = { etat: "non_evaluee" as const, motif: cause };
    const mesures = new Map(definis.map(c => [c.id, { ...lecture, critereId: c.id, definition: c.definition }]));
    const contraintes = intention.contraintes.map(c => ({ ...lecture, contrainteId: c.id, definition: c.definition }));
    return { variante: { ...choix, ...lecture, contraintes, criteres: [] }, mesures };
  }

  const parContrainte = new Map(source.contraintes.map(c => [c.contrainteId, c]));
  const parCritere = new Map(source.criteres.map(c => [c.critereId, c]));
  const contraintes = intention.contraintes.map(c => evaluerContrainte(c, parContrainte.get(c.id)));
  const mesures = new Map(definis.map(c => [c.id, verifierCritere(c, parCritere.get(c.id))]));
  const lecture = { ...choix, titre: source.titre, criteres: [], contraintes };
  if (contraintes.some(c => c.etat === "echouee")) {
    return { variante: { ...lecture, etat: "ecartee", motif: "contrainte_echouee" }, mesures };
  }
  if (contraintes.some(c => c.etat === "non_evaluee")) {
    return { variante: { ...lecture, etat: "non_evaluee", motif: "contrainte_non_evaluee" }, mesures };
  }
  return { variante: { ...lecture, etat: "admissible" }, mesures };
}

function chercherIncompatibilites(lectures: readonly ReturnType<typeof lireVariante>[]): Map<string, Set<string>> {
  const bases = new Map<string, { scenario: string; assise: string }[]>();
  for (const { variante, mesures } of lectures) {
    if (variante.etat !== "admissible") continue;
    const scenario = cleReference(variante.scenario);
    for (const [id, mesure] of mesures) {
      if (mesure.etat !== "qualifiee") continue;
      const assise = JSON.stringify([mesure.unite, cleAssise(mesure.base)]);
      const precedentes = bases.get(id) ?? [];
      precedentes.push({ scenario, assise });
      bases.set(id, precedentes);
    }
  }

  // Avec au plus trois variantes, deux assises différentes ne peuvent pas former deux paires.
  const incompatibles = new Map<string, Set<string>>();
  for (const [critere, candidates] of bases) {
    if (candidates.length < 2) continue;
    const isolees = candidates.filter(candidate => !candidates.some(autre =>
      autre.scenario !== candidate.scenario && autre.assise === candidate.assise));
    incompatibles.set(critere, new Set(isolees.map(v => v.scenario)));
  }
  return incompatibles;
}

interface ScoreExact {
  scenario: RevisionEtude;
  total: Fraction;
  /** Somme pondérée des précisions des critères. */
  precision: Fraction;
  contributions: Map<string, Fraction>;
}

/** Ordre de deux scores ; 0 quand leur écart reste dans leurs deux précisions réunies. */
function comparerScores(a: ScoreExact, b: ScoreExact): -1 | 0 | 1 {
  const ecart = difference(a.total, b.total);
  const signe = comparerFractions(ecart, zero);
  const absolu: Fraction = [signe < 0 ? -ecart[0] : ecart[0], ecart[1]];
  return comparerFractions(absolu, addition(a.precision, b.precision)) <= 0 ? 0 : signe;
}

type ClassementEvalue = Extract<ProfilEvalue, { etat: "evaluee" }>["classement"];

function classer(exacts: Map<string, ScoreExact>): ClassementEvalue {
  const classes: ClassementEvalue = [];
  const scores = Array.from(exacts.values());
  // Le rang compte les seules variantes nettement meilleures : deux variantes de même rang sont à égalité.
  const rangs = scores.map(score => ({ score, rang: 1 + scores.filter(autre => comparerScores(autre, score) > 0).length }));
  rangs.sort((a, b) => a.rang - b.rang || comparerFractions(b.score.total, a.score.total)
    || comparerCles(cleReference(a.score.scenario), cleReference(b.score.scenario)));
  for (const { score, rang } of rangs) {
    if (classes.at(-1)?.rang === rang) classes.at(-1)!.scenarios.push(score.scenario);
    else classes.push({ rang, scenarios: [score.scenario] });
  }
  return classes;
}

function evaluerProfil(
  profil: IntentionComparaison["profils"][number], criteres: readonly ChoixCritere[],
  variantes: readonly { variante: VarianteEvaluee; valeurs: Map<string, ValeurExacte> }[],
): { lecture: ProfilEvalue; exacts: Map<string, ScoreExact> } {
  const total = profil.poids.length ? profil.poids.reduce((somme, p) => somme + p.points, 0) : null;
  const motif: MotifProfil | undefined = !criteres.length ? "aucun_critere_declare"
    : profil.poids.length !== criteres.length ? "poids_absent"
    : total === 0 ? "total_nul" : undefined;
  const actifs = profil.poids.filter(p => p.points > 0).sort((a, b) => comparerCles(a.critereId, b.critereId));
  const exacts = new Map<string, ScoreExact>();
  const scores = variantes.map(({ variante, valeurs }): z.infer<typeof scoreVariante> => {
    const { scenario } = variante;
    const nonEvalue = { scenario, etat: "non_evaluee" as const, contributions: [] as [] };
    if (variante.etat !== "admissible") return { ...nonEvalue, motif: variante.motif };
    if (motif || total === null) return { ...nonEvalue, motif: motif ?? "poids_absent" };
    const contributions = new Map<string, Fraction>();
    let somme = zero;
    let precision = zero;
    for (const { critereId, points: p } of actifs) {
      const mesure = valeurs.get(critereId);
      if (!mesure) return { ...nonEvalue, motif: "critere_non_evalue" };
      const ponderer = ([n, d]: Fraction) => reduire(n * BigInt(p), d * BigInt(total));
      const contribution = ponderer(mesure.valeur);
      precision = addition(precision, ponderer(mesure.precision));
      contributions.set(critereId, contribution);
      somme = addition(somme, contribution);
    }
    exacts.set(cleReference(scenario), { scenario, contributions, total: somme, precision });
    return {
      scenario, etat: "evaluee", score: restituer(somme),
      contributions: Array.from(contributions, ([critereId, valeur]) => ({ critereId, valeur: restituer(valeur) })),
    };
  });
  const synthese = { id: profil.id, total, scores };
  if (motif || exacts.size < 2) {
    return { lecture: { ...synthese, etat: "non_evaluee", motif: motif ?? "variantes_insuffisantes", classement: [] }, exacts };
  }
  return { lecture: { ...synthese, etat: "evaluee", classement: classer(exacts) }, exacts };
}

function typeChangement(initial: -1 | 0 | 1, varie: -1 | 0 | 1) {
  if (initial === varie) return "stable";
  if (initial === 0) return "egalite_quittee";
  if (varie === 0) return "egalite_atteinte";
  return "bascule";
}

function evaluerSensibilite(
  profils: readonly ReturnType<typeof evaluerProfil>[], criteres: readonly ChoixCritere[],
): ComparaisonEvaluee["sensibilite"] {
  const [initial, varie] = profils;
  if (!initial || !varie) return { etat: "non_evaluee", motif: "profils_insuffisants" };
  if (initial.lecture.etat !== "evaluee" || varie.lecture.etat !== "evaluee") {
    return { etat: "non_evaluee", motif: "classement_indisponible" };
  }
  const communes = Array.from(initial.exacts.keys()).filter(cle => varie.exacts.has(cle)).sort();
  if (communes.length < 2) return { etat: "non_evaluee", motif: "variantes_insuffisantes" };

  type SensibiliteEvaluee = Extract<ComparaisonEvaluee["sensibilite"], { etat: "evaluee" }>;
  const paires: SensibiliteEvaluee["paires"] = [];
  const ordonnes = criteres.map(c => c.id).sort();
  for (const [index, cle] of communes.entries()) {
    for (const autre of communes.slice(index + 1)) {
      const ai = initial.exacts.get(cle)!;
      const bi = initial.exacts.get(autre)!;
      const av = varie.exacts.get(cle)!;
      const bv = varie.exacts.get(autre)!;
      const ordreInitial = comparerScores(ai, bi);
      const ordreVarie = comparerScores(av, bv);
      const contributions = ordonnes.map(id => ({
        critereId: id,
        ecartInitial: restituer(difference(ai.contributions.get(id) ?? zero, bi.contributions.get(id) ?? zero)),
        ecartVarie: restituer(difference(av.contributions.get(id) ?? zero, bv.contributions.get(id) ?? zero)),
      }));
      paires.push({ scenarios: [ai.scenario, bi.scenario], ordreInitial, ordreVarie,
        changement: typeChangement(ordreInitial, ordreVarie), contributions });
    }
  }
  return { etat: "evaluee", profils: [initial.lecture.id, varie.lecture.id], paires };
}

export function evaluerComparaison(intention: IntentionComparaison, preuves: PreuvesComparaison): ComparaisonEvaluee {
  const index = new Map(preuves.map(p => [cleReference(p.scenario), p]));
  const lectures = intention.variantes.map(v => lireVariante(intention, v, index.get(cleReference(v.scenario))));
  const incompatibles = chercherIncompatibilites(lectures);
  const variantes = lectures.map(({ variante, mesures }) => {
    const scenario = cleReference(variante.scenario);
    const valeurs = new Map<string, ValeurExacte>();
    const criteres = intention.criteres.map((critere): CritereEvalue => {
      const source = mesures.get(critere.id);
      if (!source) return { critereId: critere.id, etat: "non_evaluee", motif: "critere_non_relie" };
      const mesure = evaluerCritere(critere, source, !incompatibles.get(critere.id)?.has(scenario));
      if (mesure.exacte) valeurs.set(critere.id, mesure.exacte);
      return mesure.lecture;
    });
    return { variante: { ...variante, criteres }, valeurs };
  });
  const profils = intention.profils.map(p => evaluerProfil(p, intention.criteres, variantes));
  return {
    variantes: variantes.map(v => v.variante),
    profils: profils.map(p => p.lecture),
    sensibilite: evaluerSensibilite(profils, intention.criteres),
  };
}
