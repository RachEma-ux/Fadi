/**
 * SU-6 — champs environnementaux versionnés, niveau scientifique E0–E3 et primitives de récit analytique (P6 de #687).
 *
 * Contrats purs : ni React, ni DOM, ni moteur graphique, ni accès fournisseur. Les valeurs des champs viennent de versions
 * GeoData qualifiées (D-GD-29) ; ce module ne contient aucune donnée. Une valeur absente reste `null` (« non évaluée »),
 * jamais zéro ; aucune extrapolation dans l'espace ni dans le temps.
 *
 * Niveau scientifique (décision SU-6, consignée dans `docs/workstreams/geodata/source-universelle/SU-6/HISTORIQUE.md`) :
 * - E0 « illustratif » : preuve incomplète ou nature `scenario` — montré comme schéma, jamais comme mesure ;
 * - E1 « indicatif » : preuve complète, nature `estimated` ou `derived` ;
 * - E2 « modélisé » : preuve complète, nature `modelled` ;
 * - E3 « observé » : preuve complète, nature `observed` ou `official`.
 * Le niveau se déduit de la preuve ; il ne se déclare pas. Un rendu n'affiche jamais un niveau supérieur à celui de son
 * entrée la plus faible.
 */
import { echantillonnerChamp, echantillonnerVecteur, verifierPreuveAnalytique, type ChampRegulier, type ResultatAnalytique } from "./analytique-environnement.js";

export const NIVEAUX_SCIENTIFIQUES = ["E0", "E1", "E2", "E3"] as const;
export type NiveauScientifique = (typeof NIVEAUX_SCIENTIFIQUES)[number];

const RANG: Readonly<Record<NiveauScientifique, number>> = { E0: 0, E1: 1, E2: 2, E3: 3 };

/** Niveau déduit d'un résultat : une preuve incomplète ramène toujours à E0. */
export function niveauScientifique(r: ResultatAnalytique): NiveauScientifique {
  if (!verifierPreuveAnalytique(r)) return "E0";
  switch (r.nature) {
    case "observed": case "official": return "E3";
    case "modelled": return "E2";
    case "estimated": case "derived": return "E1";
    default: return "E0";
  }
}

/** Niveau le plus faible d'un ensemble (E0 pour un ensemble vide : rien ne prouve rien). */
export function niveauMinimal(niveaux: readonly NiveauScientifique[]): NiveauScientifique {
  if (!niveaux.length) return "E0";
  return niveaux.reduce((a, b) => (RANG[b] < RANG[a] ? b : a));
}

export const comparerNiveaux = (a: NiveauScientifique, b: NiveauScientifique): number => RANG[a] - RANG[b];

/** Ce qu'un rendu peut montrer selon le niveau : E0 est un schéma, sans valeur ni légende chiffrée. */
export function capacitesRendu(n: NiveauScientifique): { readonly valeurs: boolean; readonly legendeChiffree: boolean; readonly animation: boolean; readonly mention: "illustratif" | "indicatif" | "modelise" | "observe" } {
  switch (n) {
    case "E3": return { valeurs: true, legendeChiffree: true, animation: true, mention: "observe" };
    case "E2": return { valeurs: true, legendeChiffree: true, animation: true, mention: "modelise" };
    case "E1": return { valeurs: true, legendeChiffree: true, animation: false, mention: "indicatif" };
    default: return { valeurs: false, legendeChiffree: false, animation: false, mention: "illustratif" };
  }
}

/**
 * Animation d'une série de pas datés. Deux règles, l'une à côté de l'autre :
 * - SU-6 : un champ modélisé (E2) ou observé (E3) s'anime ; un schéma (E0) et un résultat dérivé (E1) ne s'animent pas ;
 * - E57 : une ESTIMATION datée (E1, nature `estimated`) s'anime aussi, à trois conditions que l'affichage tient : chaque
 *   image porte sa date et la mention « estimation (E1) » reste visible ; aucune image intermédiaire n'est calculée entre
 *   deux pas ; la légende garde la même échelle pour tous les pas.
 * Un seul pas n'a rien à animer, quel que soit son niveau.
 */
export function animationSerie(niveau: NiveauScientifique, nature: ResultatAnalytique["nature"], nombrePas: number): boolean {
  return nombrePas > 1 && (capacitesRendu(niveau).animation || (niveau === "E1" && nature === "estimated"));
}

/** Repère d'une grille : toujours explicite (aucune conversion implicite WGS 84 / CRS local). */
export interface RepereChamp { readonly crs: string; readonly axes: "x-est_y-nord" }

/**
 * Jours couverts par un pas qui cumule ou moyenne une durée (AAAA-MM-JJ, bornes comprises) : un mois, une année, une
 * climatologie. Un tel pas ne s'interpole jamais avec son voisin : il n'existe aucune valeur « entre deux mois ».
 */
export interface PeriodePas { readonly debut: string; readonly fin: string }

export interface PasDeTemps { readonly instant: string; readonly grille: ChampRegulier; readonly periode?: PeriodePas }
export interface PasDeTempsVectoriel { readonly instant: string; readonly u: ChampRegulier; readonly v: ChampRegulier }

interface CoucheChampBase {
  readonly id: string;
  readonly revision: string;
  readonly repere: RepereChamp;
  /** Ce que vaut un nœud d'un pas (« Cumul mensuel de précipitations »), quand la couche le dit elle-même. */
  readonly grandeur?: string;
  /** Résultat analytique qui porte la preuve (entrées, méthode, rapport qualité, droits). */
  readonly resultat: ResultatAnalytique;
}
export interface CoucheChampScalaire extends CoucheChampBase { readonly sorte: "scalaire"; readonly unite: string; readonly pas: readonly PasDeTemps[] }
export interface CoucheChampVectoriel extends CoucheChampBase { readonly sorte: "vectoriel"; readonly unite: "m/s"; readonly cadre: "east_north"; readonly pas: readonly PasDeTempsVectoriel[] }
export type CoucheChamp = CoucheChampScalaire | CoucheChampVectoriel;

export type MotifChamp = "identite" | "repere" | "unite" | "preuve" | "pas" | "instant" | "ordre" | "grille";

const texte = (s: unknown): s is string => typeof s === "string" && s.trim().length > 0;
/** Instant ISO 8601 avec fuseau ; une date inexistante (30 février, 24 h) est refusée, jamais reportée au jour suivant. */
export function instantChampValide(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-](\d{2}):(\d{2}))$/.exec(s);
  if (!m || !Number.isFinite(Date.parse(s))) return false;
  const [an, mois, jour, h, min, sec] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? "0"].map(Number) as [number, number, number, number, number, number];
  const d = new Date(Date.UTC(an, mois - 1, jour));
  const decalageValide = m[8] === "Z" || (Number(m[9]) <= 23 && Number(m[10]) <= 59);
  return d.getUTCFullYear() === an && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour && h <= 23 && min <= 59 && sec <= 59 && decalageValide;
}
const jourValide = (j: string) => /^\d{4}-\d{2}-\d{2}$/.test(j) && instantChampValide(`${j}T00:00:00Z`);
/** Période d'un pas : deux jours réels, dans l'ordre, et l'instant du pas est le premier. */
const periodeValide = (instant: string, p: PeriodePas) => jourValide(p.debut) && jourValide(p.fin) && p.debut <= p.fin && Date.parse(`${p.debut}T00:00:00Z`) === Date.parse(instant);
const grilleValide = (g: ChampRegulier) =>
  [g.x0, g.y0, g.dx, g.dy].every(Number.isFinite) && g.dx > 0 && g.dy > 0 && Number.isSafeInteger(g.width) && Number.isSafeInteger(g.height)
  && g.width >= 2 && g.height >= 2 && g.values.length === g.width * g.height && (!g.mask || g.mask.length === g.values.length)
  && g.values.every((v) => v === null || Number.isFinite(v));
const memeGrille = (a: ChampRegulier, b: ChampRegulier) => a.width === b.width && a.height === b.height && a.x0 === b.x0 && a.y0 === b.y0 && a.dx === b.dx && a.dy === b.dy;

/** Contrôle complet d'une couche de champ ; la liste des motifs est vide quand la couche est recevable. */
export function validerCoucheChamp(c: CoucheChamp): MotifChamp[] {
  const motifs = new Set<MotifChamp>();
  if (!texte(c.id) || !texte(c.revision)) motifs.add("identite");
  if (!texte(c.repere?.crs) || c.repere.axes !== "x-est_y-nord") motifs.add("repere");
  if (c.sorte === "scalaire" ? !texte(c.unite) || c.unite !== c.resultat.unit : c.unite !== "m/s" || c.cadre !== "east_north" || c.resultat.unit !== "m/s") motifs.add("unite");
  if (!verifierPreuveAnalytique(c.resultat)) motifs.add("preuve");
  if (!c.pas.length) motifs.add("pas");
  let precedent = -Infinity;
  let reference: ChampRegulier | null = null;
  for (const p of c.pas) {
    if (!instantChampValide(p.instant)) { motifs.add("instant"); continue; }
    const t = Date.parse(p.instant);
    if (t <= precedent) motifs.add("ordre");
    if ("grille" in p && p.periode && !periodeValide(p.instant, p.periode)) motifs.add("instant");
    precedent = t;
    const grilles = "grille" in p ? [p.grille] : [p.u, p.v];
    for (const g of grilles) {
      if (!grilleValide(g)) { motifs.add("grille"); continue; }
      if (reference && !memeGrille(reference, g)) motifs.add("grille");
      reference ??= g;
    }
  }
  return [...motifs];
}

/**
 * Contrôle léger avant échantillonnage (O(pas), sans parcourir les valeurs) : identité, repère, unité, preuve, instants
 * valides et ordonnés, et géométrie de grille stable. Les cellules voisines sont contrôlées par l'échantillonnage lui-même ; `validerCoucheChamp` reste le
 * contrôle complet, à faire une fois à la réception de la couche.
 */
function recevablePourEchantillon(c: CoucheChamp): boolean {
  if (!texte(c.id) || !texte(c.revision) || !texte(c.repere?.crs) || c.repere.axes !== "x-est_y-nord" || !verifierPreuveAnalytique(c.resultat) || !c.pas.length) return false;
  if (c.sorte === "scalaire" ? !texte(c.unite) || c.unite !== c.resultat.unit : c.unite !== "m/s" || c.cadre !== "east_north" || c.resultat.unit !== "m/s") return false;
  let precedent = -Infinity;
  let grilleReference: ChampRegulier | undefined;
  for (const p of c.pas) {
    if (!instantChampValide(p.instant)) return false;
    const t = Date.parse(p.instant);
    if (t <= precedent) return false;
    precedent = t;
    const grilles = "grille" in p ? [p.grille] : [p.u, p.v];
    for (const grille of grilles) {
      if (grilleReference && !memeGrille(grilleReference, grille)) return false;
      grilleReference ??= grille;
    }
  }
  return true;
}

/**
 * Encadrement d'un instant : deux pas voisins et la fraction ; `null` hors de la période (aucune extrapolation), et entre
 * deux pas quand l'un couvre une durée (un cumul mensuel ne s'interpole pas).
 */
function encadrer(pas: readonly { instant: string; periode?: PeriodePas }[], instant: string): { i: number; j: number; f: number } | null {
  if (!instantChampValide(instant) || !pas.length) return null;
  const t = Date.parse(instant);
  const temps = pas.map((p) => Date.parse(p.instant));
  if (t < temps[0]! || t > temps[temps.length - 1]!) return null;
  for (let k = 0; k < temps.length; k++) {
    if (temps[k] === t) return { i: k, j: k, f: 0 };
    if (k + 1 < temps.length && temps[k]! < t && t < temps[k + 1]!) return pas[k]!.periode || pas[k + 1]!.periode ? null : { i: k, j: k + 1, f: (t - temps[k]!) / (temps[k + 1]! - temps[k]!) };
  }
  return null;
}

/** Valeur d'un champ scalaire en un point et un instant ; `null` si une valeur voisine manque (jamais zéro). */
export function echantillonnerCoucheScalaire(c: CoucheChampScalaire, x: number, y: number, instant: string): number | null {
  if (!recevablePourEchantillon(c)) return null;
  const e = encadrer(c.pas, instant);
  if (!e) return null;
  if (!memeGrille(c.pas[e.i]!.grille, c.pas[e.j]!.grille)) return null;
  const a = echantillonnerChamp(c.pas[e.i]!.grille, x, y);
  if (e.i === e.j) return a;
  const b = echantillonnerChamp(c.pas[e.j]!.grille, x, y);
  return a === null || b === null ? null : a + (b - a) * e.f;
}

/** Vecteur (u, v) et vitesse d'un champ vectoriel en un point et un instant ; `null` si une composante manque. */
export function echantillonnerCoucheVectorielle(c: CoucheChampVectoriel, x: number, y: number, instant: string): { u: number; v: number; vitesse: number } | null {
  if (!recevablePourEchantillon(c)) return null;
  const e = encadrer(c.pas, instant);
  if (!e) return null;
  if (!memeGrille(c.pas[e.i]!.u, c.pas[e.j]!.u)) return null;
  const lire = (k: number) => echantillonnerVecteur({ u: c.pas[k]!.u, v: c.pas[k]!.v, frame: "east_north", unit: "m/s" }, x, y);
  const a = lire(e.i);
  if (!a) return null;
  const b = e.i === e.j ? a : lire(e.j);
  if (!b) return null;
  const u = a.u + (b.u - a.u) * e.f, v = a.v + (b.v - a.v) * e.f;
  const vitesse = Math.hypot(u, v);
  return Number.isFinite(vitesse) ? { u, v, vitesse } : null;
}

// ——— Récit analytique ———

/** Référence stable vers une couche ou un résultat : un récit cite toujours une révision précise. */
export interface ReferenceRecit { readonly sorte: "champ" | "resultat"; readonly id: string; readonly revision: string }

export interface EtapeRecit {
  readonly id: string;
  readonly titre: string;
  /** Texte saisi par l'auteur ; aucun chiffre n'y est inventé : les valeurs affichées viennent des références. */
  readonly texte: string;
  readonly references: readonly ReferenceRecit[];
  /** Instant affiché pour les champs temporels (facultatif). */
  readonly instant?: string;
  /** Vue temporaire de présentation : la changer ne change ni les sources ni les valeurs. */
  readonly vue?: { readonly centre: readonly [number, number]; readonly zoom: number; readonly inclinaison?: number; readonly cap?: number };
}

export interface RecitAnalytique { readonly id: string; readonly revision: string; readonly titre: string; readonly etapes: readonly EtapeRecit[] }

/**
 * Taille au plus d'un récit de compte (titre et étapes, JSON en UTF-8). Sous la limite générale d'un envoi (256 ko) : les
 * bornes par étape ne s'atteignent pas toutes à la fois, la borne totale est donc dite avant l'envoi et contrôlée au serveur.
 */
export const RECIT_OCTETS_MAX = 200_000;
export const octetsRecit = (r: { readonly titre: string; readonly etapes: readonly unknown[] }): number =>
  new TextEncoder().encode(JSON.stringify({ titre: r.titre, etapes: r.etapes })).length;
/** Révisions gardées d'un récit de compte : la première et les plus récentes. */
export const REVISIONS_PAR_RECIT = 50;

export type MotifRecit = "identite" | "etapes" | "etape" | "reference" | "reference-inconnue" | "revision-perimee" | "instant" | "vue";

export interface EtapeEvaluee { readonly id: string; readonly niveau: NiveauScientifique; readonly mention: ReturnType<typeof capacitesRendu>["mention"]; readonly motifs: readonly MotifRecit[] }
export interface RecitEvalue { readonly motifs: readonly MotifRecit[]; readonly etapes: readonly EtapeEvaluee[]; readonly niveau: NiveauScientifique }

/**
 * Évalue un récit contre les couches et résultats disponibles (révisions courantes) : chaque étape reçoit le niveau de sa
 * référence la plus faible ; une référence inconnue ou périmée ramène l'étape à E0 et est signalée, jamais corrigée.
 */
export function evaluerRecit(r: RecitAnalytique, disponibles: { readonly champs: readonly CoucheChamp[]; readonly resultats: readonly ResultatAnalytique[] }): RecitEvalue {
  const motifs = new Set<MotifRecit>();
  if (!texte(r.id) || !texte(r.revision) || !texte(r.titre)) motifs.add("identite");
  if (!r.etapes.length) motifs.add("etapes");
  const racineInvalide = motifs.size > 0;
  const ids = new Set<string>();
  const etapes = r.etapes.map((e): EtapeEvaluee => {
    const m = new Set<MotifRecit>();
    if (!texte(e.id) || ids.has(e.id) || !texte(e.titre)) m.add("etape");
    ids.add(e.id);
    if (!e.references.length) m.add("reference");
    if (e.instant !== undefined && !instantChampValide(e.instant)) m.add("instant");
    if (e.vue && (!e.vue.centre.every(Number.isFinite) || !Number.isFinite(e.vue.zoom) || Math.abs(e.vue.centre[1]) > 90 || Math.abs(e.vue.centre[0]) > 180)) m.add("vue");
    const niveaux: NiveauScientifique[] = [];
    for (const ref of e.references) {
      if (!texte(ref.id) || !texte(ref.revision)) { m.add("reference"); niveaux.push("E0"); continue; }
      const trouve = ref.sorte === "champ" ? disponibles.champs.find((c) => c.id === ref.id) : disponibles.resultats.find((x) => x.id === ref.id);
      if (!trouve) { m.add("reference-inconnue"); niveaux.push("E0"); continue; }
      if (trouve.revision !== ref.revision) { m.add("revision-perimee"); niveaux.push("E0"); continue; }
      if (ref.sorte === "champ") {
        const champ = trouve as CoucheChamp;
        if (validerCoucheChamp(champ).length) { m.add("reference"); niveaux.push("E0"); continue; }
        if (e.instant !== undefined && encadrer(champ.pas, e.instant) === null) { m.add("instant"); niveaux.push("E0"); continue; }
      }
      niveaux.push(niveauScientifique(ref.sorte === "champ" ? (trouve as CoucheChamp).resultat : (trouve as ResultatAnalytique)));
    }
    const niveau = racineInvalide || m.size ? "E0" : niveauMinimal(niveaux);
    for (const x of m) motifs.add(x);
    return { id: e.id, niveau, mention: capacitesRendu(niveau).mention, motifs: [...m] };
  });
  return { motifs: [...motifs], etapes, niveau: niveauMinimal(etapes.map((e) => e.niveau)) };
}
