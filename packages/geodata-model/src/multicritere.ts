/**
 * Synthèse d'une zone : critères pondérés, contraintes éliminatoires, opportunités et demande immobilière.
 * Tout ce qui juge (poids, bornes, seuils, hypothèses) est saisi par la personne : ce module n'en fournit aucun et ne
 * recommande rien. Une valeur absente n'est ni zéro, ni une note moyenne, ni une conformité : elle reste « non évaluée »
 * et rend le total partiel. Pur : la lecture des sources et les droits appartiennent au serveur.
 */
import { z } from "zod";
import { ANALYSES, rubriquesProuvees, type NomAnalyse, type ResultatAnalyse } from "./analyses-territoire.js";

export const FORMAT_SYNTHESE = "geodata-synthese/1" as const;
/** Version du calcul : à changer dès qu'une formule change, une version enregistrée dit la sienne. */
export const METHODE_SYNTHESE = { id: "synthese-ponderee-zone", version: "1" } as const;
export const METHODE_OPPORTUNITES = { id: "opportunites-seuils-zone", version: "1" } as const;
export const METHODE_DEMANDE = { id: "demande-scenarios-zone", version: "1" } as const;
export const LIMITES_SYNTHESE = { criteres: 30, contraintes: 30, opportunites: 50 } as const;
export const CLES_SCENARIOS = ["a", "b", "c"] as const;
export type CleScenario = typeof CLES_SCENARIOS[number];

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
// Une étape en cours de saisie s'enregistre : un champ vide est `null` ou "", jamais remplacé.
const texte = (max: number) => z.string().max(max).refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(s));
const nombre = z.number().min(-1e12).max(1e12).nullable();
const part = z.number().min(0).max(100).nullable();
const quantite = z.number().min(0).max(1e9).nullable();

const lecture = z.strictObject({ version: z.string().min(1).max(200), empreinte: z.string().regex(/^[0-9a-f]{64}$/),
  methode: z.string().min(1).max(200), revisionZone: z.int().positive() });
const valeur = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("saisie"), valeur: nombre, unite: texte(20), origine: texte(300) }),
  // Aucune valeur du catalogue n'est gardée : seulement ce qui permet de la relire et de voir que sa source a changé.
  z.strictObject({ mode: z.literal("catalogue"), analyse: z.enum(ANALYSES), rubrique: z.string().regex(/^[a-z0-9-]{1,64}$/), lecture: lecture.nullable() }),
]);
const critere = z.strictObject({ id, nom: texte(120), valeur, valeurZero: nombre, valeurCent: nombre, poids: part, seuilOpportunite: part });
const contrainte = z.strictObject({ id, nom: texte(120), valeur, sens: z.enum(["minimum", "maximum"]), seuil: nombre });
const opportunite = z.strictObject({ id, nom: texte(120), texte: texte(1000) });
const scenario = z.strictObject({
  nom: texte(40), variationMenages: z.number().min(-1e9).max(1e9).nullable(), aRemplacer: quantite, disponibles: quantite,
  partSegment: part, partSolvable: part, partCaptee: part,
});
const synthese = z.strictObject({
  format: z.literal(FORMAT_SYNTHESE),
  criteres: z.array(critere).max(LIMITES_SYNTHESE.criteres),
  contraintes: z.array(contrainte).max(LIMITES_SYNTHESE.contraintes),
  opportunites: z.array(opportunite).max(LIMITES_SYNTHESE.opportunites),
  demande: z.strictObject({ periode: texte(60), segment: texte(120), origine: texte(300), scenarios: z.strictObject({ a: scenario, b: scenario, c: scenario }) }),
  /** Déplacement des poids à essayer, en points ; vide, la stabilité n'est pas évaluée. */
  deplacement: part,
}).refine((s) => [s.criteres, s.contraintes, s.opportunites].every((l) => new Set(l.map((x) => x.id)).size === l.length));

export type Synthese = z.output<typeof synthese>;
export type ValeurCritere = Synthese["criteres"][number]["valeur"];
export type Critere = Synthese["criteres"][number];
export type Contrainte = Synthese["contraintes"][number];
export type ScenarioDemande = Synthese["demande"]["scenarios"]["a"];

export function lireSynthese(v: unknown): Synthese | null {
  const lu = synthese.safeParse(v);
  return lu.success ? lu.data : null;
}

const SCENARIO_VIDE = { variationMenages: null, aRemplacer: null, disponibles: null, partSegment: null, partSolvable: null, partCaptee: null } as const;
/** Départ vide : les seuls mots fournis sont les noms de scénarios, que la personne change. */
export const syntheseVide = (noms: Record<CleScenario, string>): Synthese => ({
  format: FORMAT_SYNTHESE, criteres: [], contraintes: [], opportunites: [],
  demande: { periode: "", segment: "", origine: "", scenarios: { a: { nom: noms.a, ...SCENARIO_VIDE }, b: { nom: noms.b, ...SCENARIO_VIDE }, c: { nom: noms.c, ...SCENARIO_VIDE } } },
  deplacement: null,
});

export const MOTIFS_SYNTHESE = {
  valeur: "Aucune valeur.",
  origine: "Dites d’où vient cette valeur.",
  source: "À relire : la source a été retirée ou n’est plus lisible.",
  change: "À relire : la source, la méthode ou la zone a changé.",
  bornes: "Donnez la valeur qui vaut 0 et la valeur qui vaut 100.",
  bornesEgales: "Les valeurs qui valent 0 et 100 doivent être différentes.",
  seuil: "Donnez le seuil de cette contrainte.",
  criteres: "Aucun critère.",
  poids: "Donnez un poids à chaque critère.",
  somme: "Les poids ne font pas 100 % : aucun total.",
  aucun: "Aucun critère évalué.",
  hypotheses: "Dites d’où viennent ces hypothèses.",
  etape: "Une hypothèse manque.",
  deplacement: "Donnez le déplacement à essayer.",
  stabilite: "Il faut au moins deux critères évalués dont le poids peut varier.",
} as const;

type Lu<T> = ({ readonly etat: "évalué"; readonly motif: null } & T) | { readonly etat: "non évalué"; readonly motif: string };
const non = (motif: string) => ({ etat: "non évalué", motif } as const);

export interface ValeurLue { readonly valeur: number; readonly unite: string }

/** Familles calculées par ce module : elles ne se nourrissent jamais d'elles-mêmes. */
export const FAMILLES_SYNTHESE = ["synthèse multicritère", "opportunités", "demande immobilière"] as const satisfies readonly NomAnalyse[];
export const estFamilleSynthese = (famille: string) => (FAMILLES_SYNTHESE as readonly string[]).includes(famille);

const rubriquesDeLaZone = (a: ResultatAnalyse) => estFamilleSynthese(a.analyse) ? [] : rubriquesProuvees(a).filter((r) => r.lieu === undefined && r.objet === undefined && typeof r.valeur === "number");
/** Rubriques chiffrées et prouvées du catalogue, les seules qu'un critère puisse reprendre ; une mesure répétée par lieu ou par catégorie n'en désigne aucune. */
export function valeursDuCatalogue(analyses: readonly ResultatAnalyse[], revisionZone: number) {
  return analyses.flatMap((a) => rubriquesDeLaZone(a).flatMap((r) => typeof r.valeur === "number" && r.sources.length === 1
    ? [{ analyse: a.analyse, rubrique: r.id, valeur: r.valeur, unite: r.unite ?? "", lecture: { version: r.sources[0]!.version, empreinte: r.sources[0]!.empreinte,
      methode: `${a.methode!.id} ${a.methode!.version}`, revisionZone } }] : []));
}
export type ValeurCatalogue = ReturnType<typeof valeursDuCatalogue>[number];
/** Rubriques chiffrées tirées de plusieurs sources à la fois : un critère n'en suit qu'une, l'écran dit donc qu'elles manquent. */
export const rubriquesPlusieursSources = (analyses: readonly ResultatAnalyse[]) =>
  analyses.flatMap((a) => rubriquesDeLaZone(a).filter((r) => r.sources.length > 1).map((r) => ({ analyse: a.analyse, rubrique: r.id })));

export function lireValeurCritere(v: ValeurCritere, catalogue: readonly ValeurCatalogue[]): Lu<ValeurLue> {
  if (v.mode === "saisie") {
    if (v.valeur === null) return non(MOTIFS_SYNTHESE.valeur);
    return v.origine.trim() ? { etat: "évalué", motif: null, valeur: v.valeur, unite: v.unite.trim() } : non(MOTIFS_SYNTHESE.origine);
  }
  const lue = catalogue.find((c) => c.analyse === v.analyse && c.rubrique === v.rubrique);
  if (!lue) return non(MOTIFS_SYNTHESE.source);
  // Sans repère de lecture, ou avec un autre : la personne n'a pas encore vu cette valeur.
  const { version, empreinte, methode, revisionZone } = lue.lecture, l = v.lecture;
  if (l?.version !== version || l.empreinte !== empreinte || l.methode !== methode || l.revisionZone !== revisionZone) return non(MOTIFS_SYNTHESE.change);
  return { etat: "évalué", motif: null, valeur: lue.valeur, unite: lue.unite };
}

/** Note de 0 à 100 entre les deux valeurs déclarées, bornée ; leur ordre donne le sens favorable. */
export const noter = (valeur: number, zero: number, cent: number) => Math.min(100, Math.max(0, ((valeur - zero) / (cent - zero)) * 100));

export type CritereEvalue = { readonly critere: Critere; readonly valeur: Lu<ValeurLue>; readonly note: Lu<{ readonly note: number }> };
export type EtatContrainte = "respectée" | "non respectée" | "non évaluée";
export type ContrainteEvaluee = { readonly contrainte: Contrainte; readonly valeur: Lu<ValeurLue>; readonly etat: EtatContrainte; readonly motif: string | null };
export type Total =
  | { readonly etat: "aucun"; readonly motif: string }
  /** `points` acquis sur `poidsEvalue` ; le total sur 100 est compris entre `minimum` et `maximum`, égaux s'il est complet. */
  | { readonly etat: "complet" | "partiel"; readonly points: number; readonly poidsEvalue: number; readonly minimum: number; readonly maximum: number };
export type Stabilite = Lu<{ readonly bas: number; readonly haut: number; readonly sensible: string }>;

const proche = (a: number, b: number) => Math.abs(a - b) < 1e-6;
export const sommePoids = (criteres: readonly Critere[]) => criteres.reduce((s, c) => s + (c.poids ?? 0), 0);

function noteDe(c: Critere, v: Lu<ValeurLue>): CritereEvalue["note"] {
  if (v.etat === "non évalué") return v;
  if (c.valeurZero === null || c.valeurCent === null) return non(MOTIFS_SYNTHESE.bornes);
  return c.valeurZero === c.valeurCent ? non(MOTIFS_SYNTHESE.bornesEgales)
    : { etat: "évalué", motif: null, note: noter(v.valeur, c.valeurZero, c.valeurCent) };
}

function totaliser(criteres: readonly CritereEvalue[]): Total {
  if (!criteres.length) return { etat: "aucun", motif: MOTIFS_SYNTHESE.criteres };
  if (criteres.some((c) => c.critere.poids === null)) return { etat: "aucun", motif: MOTIFS_SYNTHESE.poids };
  if (!proche(sommePoids(criteres.map((c) => c.critere)), 100)) return { etat: "aucun", motif: MOTIFS_SYNTHESE.somme };
  let points = 0, poidsEvalue = 0;
  for (const { critere, note } of criteres) if (note.etat === "évalué") { points += critere.poids! * note.note / 100; poidsEvalue += critere.poids!; }
  if (criteres.every((c) => c.note.etat === "non évalué")) return { etat: "aucun", motif: MOTIFS_SYNTHESE.aucun };
  // Un critère absent rend le total partiel même si son poids est nul : la grille n'est pas remplie.
  const complet = criteres.every((c) => c.note.etat === "évalué");
  return complet ? { etat: "complet", points, poidsEvalue: 100, minimum: points, maximum: points }
    : { etat: "partiel", points, poidsEvalue, minimum: points, maximum: points + 100 - poidsEvalue };
}

/**
 * Stabilité sur les seuls critères évalués : chaque poids est déplacé de plus et de moins `deplacement` points, les autres
 * critères évalués absorbent l'écart au prorata. Un déplacement qui sortirait de l'intervalle permis n'est pas essayé.
 */
function eprouver(criteres: readonly CritereEvalue[], total: Total, deplacement: number | null): Stabilite {
  if (total.etat === "aucun") return non(total.motif);
  if (!deplacement) return non(MOTIFS_SYNTHESE.deplacement);
  const lus = criteres.flatMap(({ critere, note }) => note.etat === "évalué" ? [{ id: critere.id, poids: critere.poids!, note: note.note }] : []);
  let bas = total.points, haut = total.points, sensible: string | null = null, ecart = -1;
  for (const c of lus) {
    const autres = total.poidsEvalue - c.poids;
    if (!(autres > 1e-9)) continue;
    for (const poids of [c.poids - deplacement, c.poids + deplacement]) {
      if (poids < 0 || poids > total.poidsEvalue) continue;
      const k = (total.poidsEvalue - poids) / autres;
      const points = lus.reduce((s, x) => s + (x.id === c.id ? poids : x.poids * k) * x.note / 100, 0);
      bas = Math.min(bas, points); haut = Math.max(haut, points);
      const e = Math.abs(points - total.points);
      if (e > ecart + 1e-9) { ecart = e; sensible = c.id; }
    }
  }
  return sensible === null ? non(MOTIFS_SYNTHESE.stabilite) : { etat: "évalué", motif: null, bas, haut, sensible };
}

export type OpportuniteCalculee = { readonly critere: Critere; readonly note: CritereEvalue["note"]; readonly atteinte: boolean | null };

export interface ScenarioEvalue {
  readonly besoin: Lu<{ readonly valeur: number; /** Logements disponibles au-delà du besoin. */ readonly excedent: number }>;
  readonly solvable: Lu<{ readonly valeur: number }>;
  readonly captee: Lu<{ readonly valeur: number }>;
}
/** Écart entre les scénarios évalués : un encadrement par les hypothèses, jamais un intervalle de confiance. */
export type EcartScenarios = { readonly minimum: number; readonly maximum: number; readonly scenarios: number } | null;

function evaluerScenario(s: ScenarioDemande, origine: string): ScenarioEvalue {
  const chaine = (depart: Lu<{ valeur: number }>, ...parts: (number | null)[]): Lu<{ valeur: number }> =>
    depart.etat === "non évalué" ? depart : parts.some((p) => p === null) ? non(MOTIFS_SYNTHESE.etape)
      : { etat: "évalué", motif: null, valeur: parts.reduce<number>((v, p) => v * p! / 100, depart.valeur) };
  if (!origine.trim()) { const m = non(MOTIFS_SYNTHESE.hypotheses); return { besoin: m, solvable: m, captee: m }; }
  if (s.variationMenages === null || s.aRemplacer === null || s.disponibles === null) { const m = non(MOTIFS_SYNTHESE.etape); return { besoin: m, solvable: m, captee: m }; }
  const brut = s.variationMenages + s.aRemplacer - s.disponibles;
  const besoin = { etat: "évalué", motif: null, valeur: Math.max(0, brut), excedent: Math.max(0, -brut) } as const;
  const solvable = chaine(besoin, s.partSegment, s.partSolvable);
  return { besoin, solvable, captee: chaine(solvable, s.partCaptee) };
}

export interface SyntheseEvaluee {
  readonly criteres: readonly CritereEvalue[];
  readonly contraintes: readonly ContrainteEvaluee[];
  /** Une contrainte non respectée l'emporte sur tout total ; une contrainte non évaluée reste à vérifier. */
  readonly verdict: "écartée" | "à vérifier" | null;
  readonly total: Total;
  readonly stabilite: Stabilite;
  readonly opportunites: readonly OpportuniteCalculee[];
  readonly demande: { readonly scenarios: Readonly<Record<CleScenario, ScenarioEvalue>>; readonly ecartBesoin: EcartScenarios; readonly ecartSolvable: EcartScenarios };
}

export function evaluerSynthese(s: Synthese, catalogue: readonly ValeurCatalogue[]): SyntheseEvaluee {
  const criteres = s.criteres.map((critere) => { const v = lireValeurCritere(critere.valeur, catalogue); return { critere, valeur: v, note: noteDe(critere, v) }; });
  const contraintes = s.contraintes.map((c): ContrainteEvaluee => {
    const v = lireValeurCritere(c.valeur, catalogue);
    if (v.etat === "non évalué" || c.seuil === null) return { contrainte: c, valeur: v, etat: "non évaluée", motif: v.motif ?? MOTIFS_SYNTHESE.seuil };
    return { contrainte: c, valeur: v, etat: (c.sens === "minimum" ? v.valeur >= c.seuil : v.valeur <= c.seuil) ? "respectée" : "non respectée", motif: null };
  });
  const total = totaliser(criteres);
  const { a, b, c } = s.demande.scenarios;
  const scenarios = { a: evaluerScenario(a, s.demande.origine), b: evaluerScenario(b, s.demande.origine), c: evaluerScenario(c, s.demande.origine) };
  const ecart = (nom: "besoin" | "solvable"): EcartScenarios => {
    const v = CLES_SCENARIOS.flatMap((k) => { const x = scenarios[k][nom]; return x.etat === "évalué" ? [x.valeur] : []; });
    return v.length < 2 ? null : { minimum: Math.min(...v), maximum: Math.max(...v), scenarios: v.length };
  };
  return {
    criteres, contraintes, total,
    verdict: contraintes.some((x) => x.etat === "non respectée") ? "écartée" : contraintes.some((x) => x.etat === "non évaluée") ? "à vérifier" : null,
    stabilite: eprouver(criteres, total, s.deplacement),
    opportunites: criteres.flatMap(({ critere, note }) => critere.seuilOpportunite === null ? []
      : [{ critere, note, atteinte: note.etat === "évalué" ? note.note >= critere.seuilOpportunite - 1e-9 : null }]),
    demande: { scenarios, ecartBesoin: ecart("besoin"), ecartSolvable: ecart("solvable") },
  };
}
