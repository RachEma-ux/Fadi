/**
 * Studio 06 · Analyse économique · ECO-L00 : contrat de l'étude économique.
 *
 * Pur : ni React, ni DOM, ni base. Aucun taux, prix, devise, ratio ou paramètre fiscal par défaut
 * (concept 06 §6.1) : une valeur absente reste « manquante », zéro est une valeur explicite (§4.3).
 * Les trois objets du §7 restent séparés : la définition (étude, scénarios, postes, hypothèses), le
 * résultat (immuable, lié à la clé de ses entrées) et la représentation (hors de ce contrat).
 */
import { z } from "zod";

export const FORMAT_ETUDE_ECONOMIQUE = "studio06.etude-economique/1" as const;
export const FORMAT_RESULTAT_ECONOMIQUE = "studio06.resultat-economique/1" as const;
/** Identifiant et version de la méthode de valorisation des postes (§6.2). */
export const METHODE_VALORISATION = { id: "studio06.valorisation-postes", version: "1" } as const;

import { dateIso, devise, fini, identifiant, texte, ValeurEconomiqueSchema, SourceEconomiqueSchema, type ValeurEconomique } from "./studio06-valeur.js";
import { LienMesureSchema } from "./studio05-envoi.js";
import { memeUnite } from "./studio06-unites.js";
import { controlerDiagnostic, DiagnosticTerritorialSchema, type ProblemeDiagnostic } from "./studio06-diagnostic.js";

export { ETATS_NUMERIQUES, SourceEconomiqueSchema, ValeurEconomiqueSchema } from "./studio06-valeur.js";
export type { EtatValeurEconomique, SourceEconomique, ValeurEconomique } from "./studio06-valeur.js";

/** Conventions de l'étude (§6.1). Une convention non déclarée vaut `null`, jamais une valeur choisie. */
export const ConventionsEconomiquesSchema = z.strictObject({
  devise: devise.nullable(),
  dateReference: dateIso.nullable(),
  taxes: z.enum(["hors-taxes", "toutes-taxes-comprises"]).nullable(),
  montants: z.enum(["courants", "date-reference"]).nullable(),
  definitionSurface: texte.nullable(),
  pas: z.enum(["mois", "annee"]).nullable(),
  horizon: z.number().int().positive().max(1200).nullable(),
});
export type ConventionsEconomiques = z.infer<typeof ConventionsEconomiquesSchema>;

/** Relation de couverture d'un poste avec les autres (§6.2) : rien ne s'additionne implicitement. */
export const CouverturePosteSchema = z.discriminatedUnion("relation", [
  z.strictObject({ relation: z.literal("autonome") }),
  z.strictObject({ relation: z.literal("inclus-dans"), poste: identifiant }),
  z.strictObject({ relation: z.literal("remplace-par"), postes: z.array(identifiant).min(1) }),
  z.strictObject({ relation: z.literal("exclu"), motif: texte }),
]);
export type CouverturePoste = z.infer<typeof CouverturePosteSchema>;

/** Grandeurs du métré F11 de la Planche reprises comme quantités (ECO-L04), avec l'unité native du contrat K2. */
export const UNITES_GRANDEUR_METRE = Object.freeze({ aretes: "m", faces: "m2", volume: "m3" } as const);
export type GrandeurMetre = keyof typeof UNITES_GRANDEUR_METRE;

/**
 * Lien d'une quantité vers une ligne d'un métré F11 capturé (contrat K2, ECO-L04) : révision exacte du modèle,
 * clé de la ligne et grandeur. Le lien ne change que par adoption explicite d'une actualisation (ECO-A08).
 */
export const LienMetreSchema = z.strictObject({
  origine: z.literal("planche.f11"),
  modele: z.strictObject({
    origine: z.enum(["atelier", "planche"]),
    id: identifiant,
    revision: z.union([identifiant, z.number().int().min(0)]),
  }),
  ligne: identifiant,
  grandeur: z.enum(["aretes", "faces", "volume"]),
});
export type LienMetre = z.infer<typeof LienMetreSchema>;

export const CATEGORIES_POSTE = ["investissement", "exploitation", "recette", "ajustement"] as const;
export type CategoriePoste = (typeof CATEGORIES_POSTE)[number];

/**
 * Poste économique. Valorisation unitaire : `quantite` × `prixUnitaire`, le prix étant exprimé en
 * `<devise>/<unité de quantité>`. Valorisation forfaitaire : `forfait`, en `<devise>`.
 */
export const PosteEconomiqueSchema = z.strictObject({
  id: identifiant,
  libelle: texte,
  categorie: z.enum(CATEGORIES_POSTE),
  perimetre: texte.optional(),
  valorisation: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("unitaire"), quantite: ValeurEconomiqueSchema, prixUnitaire: ValeurEconomiqueSchema }),
    z.strictObject({ mode: z.literal("forfait"), montant: ValeurEconomiqueSchema }),
  ]),
  couverture: CouverturePosteSchema,
  /**
   * Échéancier (ECO-L07) : part du montant par période (0 = date de référence), déclarée par l'utilisateur ;
   * la somme des parts vaut exactement 1. Absent : le poste n'est réparti sur aucune période (aucun défaut).
   */
  echeancier: z.array(z.strictObject({ periode: z.number().int().min(0).max(1200), part: fini.refine((x) => x > 0 && x <= 1, "part dans ]0, 1]") }))
    .min(1).max(1201).optional(),
  /** Sens du flux d'un ajustement (les autres catégories ont un sens fixe : recette en entrée, le reste en sortie). */
  sens: z.enum(["sortie", "entree"]).optional(),
  /** Quantité reprise d'un métré F11 (ECO-L04) ; absent : quantité saisie ou issue d'une autre source. */
  metre: LienMetreSchema.optional(),
  /** Quantité reprise d'une mesure publiée par Studio 05 (QA-29) ; absent : autre origine. */
  mesure: LienMesureSchema.optional(),
});
export type PosteEconomique = z.infer<typeof PosteEconomiqueSchema>;

export const ScenarioEconomiqueSchema = z.strictObject({
  id: identifiant,
  nom: texte,
  revision: z.number().int().positive(),
  programme: SourceEconomiqueSchema.nullable(),
  postes: z.array(PosteEconomiqueSchema).max(2000),
  hypotheses: z.array(z.strictObject({ id: identifiant, enonce: texte, valeur: ValeurEconomiqueSchema })).max(500),
  /** Taux d'actualisation par période (ECO-L07), hypothèse justifiée ; absent : VAN non évaluée. */
  actualisation: z.strictObject({ tauxPourcent: fini, justification: texte, auteur: identifiant }).optional(),
});
export type ScenarioEconomique = z.infer<typeof ScenarioEconomiqueSchema>;

/** Valeur d'un poste sur laquelle porte une plage de sensibilité. */
export const VALEURS_SENSIBLES = ["quantite", "prixUnitaire", "montant"] as const;
export type ValeurSensible = (typeof VALEURS_SENSIBLES)[number];

/**
 * Plage de sensibilité (§5, ECO-L06) : déclarée par l'utilisateur sur une valeur numérique d'un poste, avec
 * sa justification comme toute hypothèse. Exploratoire, jamais une probabilité (ECO-A20). La valeur actuelle
 * doit être comprise entre les bornes, sinon la plage est refusée (`controlerSensibilites`).
 */
export const SensibiliteSchema = z.strictObject({
  scenario: identifiant,
  poste: identifiant,
  valeur: z.enum(VALEURS_SENSIBLES),
  /** Unité de la valeur visée à la déclaration : une plage ne survit pas à un changement d'unité. */
  unite: identifiant,
  basse: fini,
  haute: fini,
  justification: texte,
  auteur: identifiant,
});
export type Sensibilite = z.infer<typeof SensibiliteSchema>;

/** Une étude est autonome ou rattachée explicitement à un projet (§3, §9) ; jamais de projet fictif. */
export const EtudeEconomiqueSchema = z.strictObject({
  format: z.literal(FORMAT_ETUDE_ECONOMIQUE),
  question: texte,
  responsable: identifiant,
  perimetre: texte,
  usage: texte.nullable(),
  rattachement: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("autonome") }),
    z.strictObject({ type: z.literal("projet"), projectId: identifiant }),
  ]),
  conventions: ConventionsEconomiquesSchema,
  sources: z.array(SourceEconomiqueSchema).max(500),
  scenarios: z.array(ScenarioEconomiqueSchema).max(50),
  /** Absent des études antérieures à ECO-L06 : aucune plage déclarée. */
  sensibilites: z.array(SensibiliteSchema).max(500).optional(),
  /** Diagnostic territorial et demande potentielle (ECO-L05) ; absent des études antérieures. */
  diagnostic: DiagnosticTerritorialSchema.optional(),
});
export type EtudeEconomique = z.infer<typeof EtudeEconomiqueSchema>;

export type ProblemeEtude =
  | { code: "poste-en-double"; scenario: string; poste: string }
  | { code: "scenario-en-double"; scenario: string }
  | { code: "source-en-double"; source: string }
  | { code: "poste-inconnu"; scenario: string; poste: string; reference: string }
  | { code: "couverture-circulaire"; scenario: string; poste: string }
  | { code: "diagnostic"; detail: ProblemeDiagnostic };

export type LectureEtude =
  | { ok: true; etude: EtudeEconomique; problemes: ProblemeEtude[] }
  | { ok: false; erreurs: string[] };

/** Lit un document reçu : forme stricte, puis cohérence des renvois entre postes. */
export function lireEtudeEconomique(brut: unknown): LectureEtude {
  const lu = EtudeEconomiqueSchema.safeParse(brut);
  if (!lu.success) return { ok: false, erreurs: lu.error.issues.map((i) => `${i.path.join(".") || "racine"} : ${i.message}`) };
  return { ok: true, etude: lu.data, problemes: controlerEtude(lu.data) };
}

const cibles = (c: CouverturePoste): string[] =>
  c.relation === "inclus-dans" ? [c.poste] : c.relation === "remplace-par" ? c.postes : [];

export function controlerEtude(etude: EtudeEconomique): ProblemeEtude[] {
  const problemes: ProblemeEtude[] = [];
  const vuesSources = new Set<string>();
  for (const source of etude.sources) {
    if (vuesSources.has(source.id)) problemes.push({ code: "source-en-double", source: source.id });
    vuesSources.add(source.id);
  }
  const vusScenarios = new Set<string>();
  for (const s of etude.scenarios) {
    if (vusScenarios.has(s.id)) problemes.push({ code: "scenario-en-double", scenario: s.id });
    vusScenarios.add(s.id);
    const postes = new Map<string, PosteEconomique>();
    for (const p of s.postes) {
      if (postes.has(p.id)) problemes.push({ code: "poste-en-double", scenario: s.id, poste: p.id });
      else postes.set(p.id, p);
    }
    for (const p of postes.values())
      for (const ref of cibles(p.couverture))
        if (!postes.has(ref)) problemes.push({ code: "poste-inconnu", scenario: s.id, poste: p.id, reference: ref });
    for (const p of postes.values()) {
      // Un poste qui, de renvoi en renvoi, revient à lui-même n'a pas de périmètre déterminable.
      const pile = [...cibles(p.couverture)];
      const vus = new Set<string>();
      while (pile.length) {
        const id = pile.pop()!;
        if (id === p.id) { problemes.push({ code: "couverture-circulaire", scenario: s.id, poste: p.id }); break; }
        if (vus.has(id)) continue;
        vus.add(id);
        const suivant = postes.get(id);
        if (suivant) pile.push(...cibles(suivant.couverture));
      }
    }
  }
  if (etude.diagnostic)
    for (const detail of controlerDiagnostic(etude.diagnostic, etude.scenarios.map((s) => s.id), etude.sources.map((x) => x.id)))
      problemes.push({ code: "diagnostic", detail });
  return problemes;
}

/** Conventions nécessaires à une valorisation et non déclarées : aucune n'est choisie à la place de l'auteur. */
export function conventionsManquantes(c: ConventionsEconomiques): (keyof ConventionsEconomiques)[] {
  const requises: (keyof ConventionsEconomiques)[] = ["devise", "dateReference", "taxes", "montants"];
  return requises.filter((k) => c[k] === null);
}

export type MotifNonValorise =
  | "quantite-absente" | "prix-absent" | "montant-absent" | "devise-non-declaree"
  | "devise-differente" | "unites-incompatibles" | "hors-plage";

export type LignePoste =
  | { poste: string; categorie: CategoriePoste; etat: "valorise"; montant: number }
  | { poste: string; categorie: CategoriePoste; etat: "non-valorise"; motif: MotifNonValorise; detail: string | null }
  | { poste: string; categorie: CategoriePoste; etat: "non-applicable"; motif: string }
  | { poste: string; categorie: CategoriePoste; etat: "exclu"; motif: string }
  | { poste: string; categorie: CategoriePoste; etat: "couvert"; par: string[]; chevauchement: boolean };

export interface AvertissementValorisation {
  code: "chevauchement" | "remplacement-incomplet" | "probleme-etude";
  poste: string;
  detail: string;
}

export interface ValorisationScenario {
  scenario: string;
  revision: number;
  devise: string | null;
  lignes: LignePoste[];
  /** Somme des seuls postes comptés et valorisés, par catégorie ; `null` si aucun ne l'est. */
  totaux: Record<CategoriePoste, number | null>;
  /** Postes comptés et valorisés / postes comptés (hors exclus, non applicables et couverts). */
  couverture: { valorises: number; comptes: number; part: number | null };
  avertissements: AvertissementValorisation[];
  conventionsManquantes: (keyof ConventionsEconomiques)[];
}

const absence = (v: ValeurEconomique) => v.etat === "manquante" || v.etat === "non-accessible";

function valoriserPoste(p: PosteEconomique, deviseEtude: string | null): LignePoste {
  const base = { poste: p.id, categorie: p.categorie };
  const nonValorise = (motif: MotifNonValorise, detail: string | null = null): LignePoste => ({ ...base, etat: "non-valorise", motif, detail });
  const v = p.valorisation;
  const valeurs = v.mode === "unitaire" ? [v.quantite, v.prixUnitaire] : [v.montant];
  const na = valeurs.find((x) => x.etat === "non-applicable");
  if (na && na.etat === "non-applicable") return { ...base, etat: "non-applicable", motif: na.motif };
  if (v.mode === "forfait") {
    if (absence(v.montant) || !("valeur" in v.montant)) return nonValorise("montant-absent", "motif" in v.montant ? v.montant.motif : null);
    if (deviseEtude === null) return nonValorise("devise-non-declaree");
    if (v.montant.unite !== deviseEtude) return nonValorise("devise-differente", v.montant.unite);
    return { ...base, etat: "valorise", montant: v.montant.valeur };
  }
  const { quantite: q, prixUnitaire: pu } = v;
  if (!("valeur" in q)) return nonValorise("quantite-absente", "motif" in q ? q.motif : null);
  if (!("valeur" in pu)) return nonValorise("prix-absent", "motif" in pu ? pu.motif : null);
  if (deviseEtude === null) return nonValorise("devise-non-declaree");
  const [devisePrix, par, ...reste] = pu.unite.split("/");
  if (reste.length || !par) return nonValorise("unites-incompatibles", pu.unite);
  if (devisePrix !== deviseEtude) return nonValorise("devise-differente", devisePrix ?? null);
  // Aucune conversion d'unité n'est implicite (ECO-A05) : l'unité du prix doit être celle de la quantité.
  if (!memeUnite(par, q.unite)) return nonValorise("unites-incompatibles", `${q.unite}|${par}`);
  const montant = q.valeur * pu.valeur;
  return Number.isFinite(montant) ? { ...base, etat: "valorise", montant } : nonValorise("hors-plage");
}

/**
 * Valorise un scénario (§6.2) : un poste inclus dans un autre ou remplacé par un détail n'entre
 * pas au total ; s'il porte lui-même un montant, le chevauchement est signalé (ECO-A06). Les postes
 * sans prix restent visibles et la couverture est rendue quel que soit le succès du calcul (ECO-A22).
 */
export function valoriserScenario(etude: EtudeEconomique, scenarioId: string): ValorisationScenario | null {
  const s = etude.scenarios.find((x) => x.id === scenarioId);
  if (!s) return null;
  const deviseEtude = etude.conventions.devise;
  const problemes = controlerEtude(etude).filter((p) => "scenario" in p && p.scenario === s.id && p.code !== "scenario-en-double");
  const postes = new Map(s.postes.map((p) => [p.id, p] as const));
  const propres = new Map(s.postes.map((p) => [p.id, valoriserPoste(p, deviseEtude)] as const));
  const avertissements: AvertissementValorisation[] = problemes.map((p) => ({
    code: "probleme-etude", poste: "poste" in p ? p.poste : "", detail: p.code,
  }));
  const lignes: LignePoste[] = [];
  for (const p of postes.values()) {
    const propre = propres.get(p.id)!;
    const c = p.couverture;
    if (c.relation === "exclu") { lignes.push({ poste: p.id, categorie: p.categorie, etat: "exclu", motif: c.motif }); continue; }
    if (c.relation === "autonome") { lignes.push(propre); continue; }
    const par = c.relation === "inclus-dans" ? [c.poste] : c.postes;
    const connus = par.filter((id) => postes.has(id));
    if (connus.length !== par.length) {
      // Renvoi vers un poste absent : le poste reste compté pour ne rien perdre en silence.
      lignes.push(propre);
      continue;
    }
    const chevauchement = propre.etat === "valorise";
    if (chevauchement) avertissements.push({ code: "chevauchement", poste: p.id, detail: par.join(", ") });
    if (c.relation === "remplace-par" && connus.some((id) => propres.get(id)!.etat !== "valorise"))
      avertissements.push({ code: "remplacement-incomplet", poste: p.id, detail: par.join(", ") });
    lignes.push({ poste: p.id, categorie: p.categorie, etat: "couvert", par, chevauchement });
  }
  const totaux = Object.fromEntries(CATEGORIES_POSTE.map((k) => [k, null])) as Record<CategoriePoste, number | null>;
  let comptes = 0;
  let valorises = 0;
  for (const l of lignes) {
    if (l.etat !== "valorise" && l.etat !== "non-valorise") continue;
    comptes++;
    if (l.etat === "valorise") {
      valorises++;
      totaux[l.categorie] = (totaux[l.categorie] ?? 0) + l.montant;
    }
  }
  return {
    scenario: s.id, revision: s.revision, devise: deviseEtude, lignes, totaux,
    couverture: { valorises, comptes, part: comptes === 0 ? null : valorises / comptes },
    avertissements, conventionsManquantes: conventionsManquantes(etude.conventions),
  };
}

/** Sérialisation canonique (clés triées) : mêmes entrées et même méthode, même clé (ECO-A15). */
export function canonique(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonique).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(o[k])}`).join(",")}}`;
}

/** Clé de calcul : conventions, scénario exact et méthode versionnée (§7). Ne vaut pas contrôle d'accès. */
export function cleCalculScenario(etude: EtudeEconomique, scenarioId: string): string | null {
  const s = etude.scenarios.find((x) => x.id === scenarioId);
  if (!s) return null;
  return canonique({ methode: METHODE_VALORISATION, conventions: etude.conventions, scenario: s });
}

export interface ResultatEconomique {
  readonly format: typeof FORMAT_RESULTAT_ECONOMIQUE;
  readonly etudeRevision: number;
  readonly scenario: string;
  readonly scenarioRevision: number;
  readonly methode: typeof METHODE_VALORISATION;
  readonly cleEntrees: string;
  readonly valorisation: ValorisationScenario;
}

function geler<T>(v: T): T {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) geler((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}

/** Résultat immuable pour une exécution identifiée (§7) : il ne peut plus être modifié. */
export function produireResultat(etude: EtudeEconomique, etudeRevision: number, scenarioId: string): ResultatEconomique | null {
  const valorisation = valoriserScenario(etude, scenarioId);
  const cleEntrees = cleCalculScenario(etude, scenarioId);
  if (!valorisation || cleEntrees === null) return null;
  return geler({
    format: FORMAT_RESULTAT_ECONOMIQUE, etudeRevision, scenario: scenarioId, scenarioRevision: valorisation.revision,
    methode: METHODE_VALORISATION, cleEntrees, valorisation: structuredClone(valorisation),
  });
}

/**
 * Un calcul terminé tardivement ne s'engage pas dans une révision plus récente (ECO-A14) : seul un
 * résultat de la révision courante et des entrées courantes peut devenir le résultat affiché.
 */
export function peutEngagerResultat(r: ResultatEconomique, etudeCourante: EtudeEconomique, revisionCourante: number): boolean {
  return r.etudeRevision === revisionCourante && r.cleEntrees === cleCalculScenario(etudeCourante, r.scenario);
}
