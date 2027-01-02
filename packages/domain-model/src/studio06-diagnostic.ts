/**
 * Studio 06 · Analyse économique · ECO-L05 : diagnostic territorial et demande potentielle.
 *
 * Pur : ni React, ni DOM, ni base. Aucun effectif, part, taux ou découpage fourni par Fadi : chaque valeur
 * est déclarée dans l'étude (observée avec sa source, hypothèse justifiée, ou manquante). Concept 06 §4.2 :
 * des effectifs s'additionnent seulement sur des territoires disjoints et des définitions compatibles ; une
 * part, un taux ou une moyenne exige son dénominateur et une pondération (ECO-A10) ; un écart de période ou
 * de définition est refusé sauf transformation déclarée (ECO-A11). §6.3 : la demande potentielle est une
 * chaîne d'étapes nommées, jamais une prévision de ventes (ECO-A12).
 */
import { z } from "zod";
import { uniteEnregistree } from "./studio06-unites.js";
import { dateIso, ETATS_NUMERIQUES, identifiant, texte, ValeurEconomiqueSchema, type ValeurEconomique } from "./studio06-valeur.js";

/** Unité des taux d'étape de la demande potentielle : un pourcentage, rien d'autre. */
export const UNITE_POURCENT = "%" as const;

export const ROLES_TERRITOIRE = ["zone-projet", "zone-chalandise", "unite-statistique"] as const;
export type RoleTerritoire = (typeof ROLES_TERRITOIRE)[number];

/** Territoire déclaré (§4.2) : rôle et découpage décrits par l'utilisateur ; une inclusion se déclare. */
export const TerritoireSchema = z.strictObject({
  id: identifiant,
  nom: texte,
  role: z.enum(ROLES_TERRITOIRE),
  decoupage: texte,
  /** Territoire qui contient celui-ci : leurs populations ne sont pas disjointes. */
  inclusDans: identifiant.optional(),
});
export type Territoire = z.infer<typeof TerritoireSchema>;

export const NATURES_INDICATEUR = ["effectif", "part", "moyenne", "taux"] as const;
export type NatureIndicateur = (typeof NATURES_INDICATEUR)[number];

/**
 * Indicateur repris de GeoData (STU-369) : la couche, l'indicateur et l'unité lus dans la version citée par la valeur, et
 * le jour de la lecture. Le serveur relit la valeur dans le registre à chaque enregistrement ; la nature reste déclarée.
 */
export const OrigineGeoDataSchema = z.strictObject({ couche: identifiant, indicateur: identifiant, code: identifiant, lu: dateIso });
export type OrigineGeoData = z.infer<typeof OrigineGeoDataSchema>;

/** Indicateur d'un territoire pour une période ; part, moyenne et taux portent leur dénominateur. */
export const IndicateurSchema = z.strictObject({
  id: identifiant,
  /** Définition de l'indicateur : deux indicateurs ne s'agrègent que sous la même définition. */
  definition: texte,
  territoire: identifiant,
  periode: texte,
  nature: z.enum(NATURES_INDICATEUR),
  valeur: ValeurEconomiqueSchema,
  /** Indicateur d'effectif du même territoire qui sert de dénominateur (part, moyenne, taux). */
  denominateur: identifiant.optional(),
  geodata: OrigineGeoDataSchema.optional(),
}).refine((i) => i.geodata === undefined || i.valeur.etat === "observee", { path: ["geodata"] });
export type Indicateur = z.infer<typeof IndicateurSchema>;

export const METHODES_AGREGATION = ["somme", "moyenne-ponderee", "moyenne-simple"] as const;
export type MethodeAgregation = (typeof METHODES_AGREGATION)[number];

/** Transformation déclarée (§4.2) : hypothèse justifiée qui rend comparables des périodes ou définitions. */
export const TransformationSchema = z.strictObject({ enonce: texte, justification: texte, auteur: identifiant });

export const AgregationSchema = z.strictObject({
  id: identifiant,
  nom: texte,
  methode: z.enum(METHODES_AGREGATION),
  indicateurs: z.array(identifiant).min(2).max(200),
  transformation: TransformationSchema.optional(),
});
export type Agregation = z.infer<typeof AgregationSchema>;

export const NATURES_ETAPE = ["segment", "besoin", "acces", "comportement"] as const;
export type NatureEtape = (typeof NATURES_ETAPE)[number];

/** Étape de la chaîne de demande : un taux en pourcentage, observé ou hypothèse, ou manquant. */
export const EtapeDemandeSchema = z.strictObject({
  id: identifiant,
  nature: z.enum(NATURES_ETAPE),
  enonce: texte,
  taux: ValeurEconomiqueSchema,
});
export type EtapeDemande = z.infer<typeof EtapeDemandeSchema>;

/** Demande potentielle d'un scénario (§6.3) : base d'effectif puis étapes nommées. */
export const DemandePotentielleSchema = z.strictObject({
  id: identifiant,
  scenario: identifiant,
  base: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("indicateur"), id: identifiant }),
    z.strictObject({ type: z.literal("agregation"), id: identifiant }),
  ]),
  etapes: z.array(EtapeDemandeSchema).max(50),
});
export type DemandePotentielle = z.infer<typeof DemandePotentielleSchema>;

export const DiagnosticTerritorialSchema = z.strictObject({
  territoires: z.array(TerritoireSchema).max(200),
  indicateurs: z.array(IndicateurSchema).max(2000),
  agregations: z.array(AgregationSchema).max(500),
  demandes: z.array(DemandePotentielleSchema).max(50),
});
export type DiagnosticTerritorial = z.infer<typeof DiagnosticTerritorialSchema>;

export const diagnosticVide = (): DiagnosticTerritorial => ({ territoires: [], indicateurs: [], agregations: [], demandes: [] });

export type ProblemeDiagnostic =
  | { code: "territoire-en-double" | "indicateur-en-double" | "agregation-en-double" | "demande-en-double"; id: string }
  | { code: "territoire-inconnu"; id: string; reference: string }
  | { code: "inclusion-circulaire"; id: string }
  | { code: "denominateur-inconnu"; id: string; reference: string }
  | { code: "indicateur-inconnu"; id: string; reference: string }
  | { code: "base-inconnue"; id: string; reference: string }
  | { code: "scenario-inconnu"; id: string; reference: string }
  | { code: "source-inconnue"; id: string; reference: string };

const sourceDe = (v: ValeurEconomique) => (v.etat === "observee" || v.etat === "hypothese" ? v.source : undefined);

/**
 * Cohérence des renvois du diagnostic : identifiants uniques, territoires, dénominateurs, indicateurs,
 * bases et scénarios connus, sources citées présentes dans l'étude. Une agrégation incompatible n'est pas
 * un problème de document : elle est refusée à l'évaluation avec son motif.
 */
export function controlerDiagnostic(d: DiagnosticTerritorial, scenarios: readonly string[], sources: readonly string[]): ProblemeDiagnostic[] {
  const p: ProblemeDiagnostic[] = [];
  const uniques = <T extends { id: string }>(l: readonly T[], code: "territoire-en-double" | "indicateur-en-double" | "agregation-en-double" | "demande-en-double") => {
    const vus = new Set<string>();
    for (const e of l) { if (vus.has(e.id)) p.push({ code, id: e.id }); vus.add(e.id); }
    return vus;
  };
  const territoires = uniques(d.territoires, "territoire-en-double");
  const indicateurs = uniques(d.indicateurs, "indicateur-en-double");
  const agregations = uniques(d.agregations, "agregation-en-double");
  uniques(d.demandes, "demande-en-double");
  const scenariosConnus = new Set(scenarios);
  const sourcesConnues = new Set(sources);
  const parId = new Map(d.territoires.map((t) => [t.id, t]));
  for (const t of d.territoires) {
    if (t.inclusDans === undefined) continue;
    if (!territoires.has(t.inclusDans)) { p.push({ code: "territoire-inconnu", id: t.id, reference: t.inclusDans }); continue; }
    const vus = new Set<string>([t.id]);
    for (let c = parId.get(t.inclusDans); c; c = c.inclusDans ? parId.get(c.inclusDans) : undefined) {
      if (vus.has(c.id)) { p.push({ code: "inclusion-circulaire", id: t.id }); break; }
      vus.add(c.id);
    }
  }
  const citer = (id: string, v: ValeurEconomique) => {
    const s = sourceDe(v);
    if (s && !sourcesConnues.has(s.id)) p.push({ code: "source-inconnue", id, reference: s.id });
  };
  for (const i of d.indicateurs) {
    if (!territoires.has(i.territoire)) p.push({ code: "territoire-inconnu", id: i.id, reference: i.territoire });
    if (i.denominateur !== undefined && !indicateurs.has(i.denominateur)) p.push({ code: "denominateur-inconnu", id: i.id, reference: i.denominateur });
    citer(i.id, i.valeur);
  }
  for (const a of d.agregations)
    for (const r of a.indicateurs) if (!indicateurs.has(r)) p.push({ code: "indicateur-inconnu", id: a.id, reference: r });
  for (const dem of d.demandes) {
    if (!scenariosConnus.has(dem.scenario)) p.push({ code: "scenario-inconnu", id: dem.id, reference: dem.scenario });
    const connue = dem.base.type === "indicateur" ? indicateurs.has(dem.base.id) : agregations.has(dem.base.id);
    if (!connue) p.push({ code: "base-inconnue", id: dem.id, reference: dem.base.id });
    for (const e of dem.etapes) citer(`${dem.id}/${e.id}`, e.taux);
  }
  return p;
}

const numerique = (v: ValeurEconomique): v is Extract<ValeurEconomique, { valeur: number }> => ETATS_NUMERIQUES.includes(v.etat);

export type MotifAgregation =
  | "indicateur-inconnu" | "valeur-non-evaluee" | "natures-differentes" | "definitions-differentes"
  | "periodes-differentes" | "unites-differentes" | "territoires-non-disjoints" | "somme-de-parts"
  | "moyenne-simple" | "denominateur-absent" | "denominateur-incompatible" | "ponderation-d-effectifs";

export type ResultatAgregation =
  | { ok: true; valeur: number; unite: string; nature: NatureIndicateur; transformation: boolean }
  | { ok: false; motif: MotifAgregation; detail: string[] };

const refus = (motif: MotifAgregation, detail: string[] = []): ResultatAgregation => ({ ok: false, motif, detail });

/** Territoires dont l'un contient l'autre, directement ou par inclusions successives. */
function chevauchent(d: DiagnosticTerritorial, a: string, b: string): boolean {
  if (a === b) return true;
  const parId = new Map(d.territoires.map((t) => [t.id, t]));
  const ancetres = (id: string) => {
    const r = new Set<string>();
    for (let c = parId.get(id)?.inclusDans; c !== undefined && !r.has(c); c = parId.get(c)?.inclusDans) r.add(c);
    return r;
  };
  return ancetres(a).has(b) || ancetres(b).has(a);
}

/**
 * Évalue une agrégation déclarée. Somme : effectifs seulement, territoires disjoints. Moyenne pondérée :
 * part, taux ou moyenne, chacun avec un dénominateur d'effectif du même territoire et de la même période.
 * Moyenne simple : toujours refusée (ECO-A10). Périodes et définitions identiques, sauf transformation.
 */
export function evaluerAgregation(d: DiagnosticTerritorial, a: Agregation): ResultatAgregation {
  const parId = new Map(d.indicateurs.map((i) => [i.id, i]));
  const membres: Indicateur[] = [];
  for (const id of a.indicateurs) {
    const i = parId.get(id);
    if (!i) return refus("indicateur-inconnu", [id]);
    membres.push(i);
  }
  if (a.methode === "moyenne-simple") return refus("moyenne-simple");
  const natures = new Set(membres.map((i) => i.nature));
  if (natures.size > 1) return refus("natures-differentes", [...natures]);
  const nature = membres[0]!.nature;
  if (!a.transformation) {
    const defs = new Set(membres.map((i) => i.definition));
    if (defs.size > 1) return refus("definitions-differentes", [...defs]);
    const periodes = new Set(membres.map((i) => i.periode));
    if (periodes.size > 1) return refus("periodes-differentes", [...periodes]);
  }
  const sansValeur = membres.filter((i) => !numerique(i.valeur)).map((i) => i.id);
  if (sansValeur.length) return refus("valeur-non-evaluee", sansValeur);
  const valeurs = membres.map((i) => i.valeur as Extract<ValeurEconomique, { valeur: number }>);
  const unites = new Set(valeurs.map((v) => uniteEnregistree(v.unite)));
  if (unites.size > 1) return refus("unites-differentes", [...unites]);
  const unite = valeurs[0]!.unite;
  for (let x = 0; x < membres.length; x++)
    for (let y = x + 1; y < membres.length; y++)
      if (chevauchent(d, membres[x]!.territoire, membres[y]!.territoire))
        return refus("territoires-non-disjoints", [membres[x]!.territoire, membres[y]!.territoire]);
  const transformation = a.transformation !== undefined;
  if (a.methode === "somme") {
    if (nature !== "effectif") return refus("somme-de-parts");
    return { ok: true, valeur: valeurs.reduce((s, v) => s + v.valeur, 0), unite, nature, transformation };
  }
  if (nature === "effectif") return refus("ponderation-d-effectifs");
  let somme = 0, poids = 0;
  for (let k = 0; k < membres.length; k++) {
    const i = membres[k]!;
    if (i.denominateur === undefined) return refus("denominateur-absent", [i.id]);
    const den = parId.get(i.denominateur);
    if (!den) return refus("denominateur-absent", [i.id]);
    if (den.nature !== "effectif" || den.territoire !== i.territoire || (!transformation && den.periode !== i.periode))
      return refus("denominateur-incompatible", [i.id, den.id]);
    if (!numerique(den.valeur)) return refus("valeur-non-evaluee", [den.id]);
    somme += valeurs[k]!.valeur * den.valeur.valeur;
    poids += den.valeur.valeur;
  }
  if (!(poids > 0)) return refus("denominateur-incompatible", membres.map((i) => i.denominateur ?? i.id));
  return { ok: true, valeur: somme / poids, unite, nature, transformation };
}

export type MotifDemande = "base-inconnue" | "base-non-evaluee" | "base-non-effectif" | "etape-sans-taux" | "taux-invalide";

export interface EtapeEvaluee {
  id: string;
  /** Taux retenu en pourcentage ; `null` si l'étape n'a pas de taux numérique en %. */
  taux: number | null;
  resultat: number | null;
  origine: ValeurEconomique["etat"];
}

export interface EvaluationDemande {
  base: number | null;
  unite: string | null;
  etapes: EtapeEvaluee[];
  /** Demande potentielle du scénario ; `null` (non évaluée) dès qu'un maillon manque. */
  resultat: number | null;
  motif: { code: MotifDemande; detail: string } | null;
}

/**
 * Chaîne de demande potentielle (§6.3, ECO-A12) : la base est un effectif (indicateur ou agrégation) ;
 * chaque étape applique son taux en %. Une étape sans taux arrête la chaîne : la demande reste non évaluée.
 */
export function evaluerDemande(d: DiagnosticTerritorial, dem: DemandePotentielle): EvaluationDemande {
  let base: number | null = null, unite: string | null = null;
  let motif: EvaluationDemande["motif"] = null;
  if (dem.base.type === "indicateur") {
    const i = d.indicateurs.find((x) => x.id === dem.base.id);
    if (!i) motif = { code: "base-inconnue", detail: dem.base.id };
    else if (i.nature !== "effectif") motif = { code: "base-non-effectif", detail: i.id };
    else if (!numerique(i.valeur)) motif = { code: "base-non-evaluee", detail: i.id };
    else { base = i.valeur.valeur; unite = i.valeur.unite; }
  } else {
    const a = d.agregations.find((x) => x.id === dem.base.id);
    const r = a ? evaluerAgregation(d, a) : null;
    if (!a || !r) motif = { code: "base-inconnue", detail: dem.base.id };
    else if (!r.ok) motif = { code: "base-non-evaluee", detail: a.id };
    else if (r.nature !== "effectif") motif = { code: "base-non-effectif", detail: a.id };
    else { base = r.valeur; unite = r.unite; }
  }
  let courant = base;
  const etapes: EtapeEvaluee[] = dem.etapes.map((e) => {
    const t = e.taux;
    const valide = numerique(t) && t.unite === UNITE_POURCENT && t.valeur >= 0 && t.valeur <= 100;
    if (!valide && motif === null) motif = numerique(t) ? { code: "taux-invalide", detail: e.id } : { code: "etape-sans-taux", detail: e.id };
    const taux = valide ? t.valeur : null;
    courant = courant !== null && taux !== null ? (courant * taux) / 100 : null;
    return { id: e.id, taux, resultat: courant, origine: t.etat };
  });
  return { base, unite, etapes, resultat: motif === null ? courant : null, motif };
}
