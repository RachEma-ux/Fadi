/**
 * Famille F17 « Analyses », lot 5 (mission M5, D6-F9a-020, transférée du lot C3 du cas 4 à F17 par décision de Roch du
 * 29.11) : ombre ajoutée par le projet sur les voisins, avant et après.
 *
 * Calcul : **aucun second moteur**. Pour chaque période, le moteur du lot 3 (`calculerEnsoleillement`) tourne deux fois
 * sur les mêmes faces voisines et la même grille (socle 0) :
 * - « avant » : masques = objets de la Planche **sans** les maillages des objets désignés comme projet ;
 * - « après » : masques = tous les objets de la Planche, projet compris.
 * L'ombre ajoutée en un point est la différence des heures ensoleillées (avant − après, jamais négative : ajouter des
 * masques ne peut qu'en retirer) ; l'aire d'ombre ajoutée d'une face est l'aire des points qui perdent au moins un pas
 * de temps de soleil.
 *
 * Unités : heures (h) sur la période et heures par jour en moyenne (h/j) ; aires en m² ; angles en degrés.
 * Le résultat est un **calcul** : conformité « non évaluée ». Une comparaison n'est faite qu'à un seuil saisi avec sa
 * source (`comparerSeuil` du lot 3, sur l'état « après »). Aucune donnée réglementaire, climatique ou de projet ici.
 */
import { type FaceAnalyse, type LieuAnalyse, type PeriodeAnalyse, type PointAnalyse, MAX_INSTANTS_ANALYSE, type ClassesAnalyse, classesAnalyse, facesAnalyse } from "./analyse-solaire.js";
import { type AvancementEnsoleillement, type ComparaisonSeuil, HYPOTHESES_ENSOLEILLEMENT, type RefusEnsoleillement, type ResultatEnsoleillement, type SeuilEnsoleillement, calculerEnsoleillement, comparerSeuil, preparerEnsoleillement } from "./ensoleillement.js";
import type { Id, Modele } from "./geometrie-libre.js";
import type { MaillageMasques } from "./soleil-l5.js";

/** Hypothèses propres à la comparaison avant / après, écrites après celles du lot 3. */
export const HYPOTHESES_OMBRE_VOISINS: readonly string[] = Object.freeze([
  ...HYPOTHESES_ENSOLEILLEMENT,
  "État « avant » : le modèle sans les objets désignés comme projet ; un existant démoli par le projet n'est pas représenté (non évalué).",
  "État « après » : le modèle entier, objets du projet compris.",
  "Ombre ajoutée en un point : heures ensoleillées avant moins heures après ; aire d'ombre ajoutée : aire des points qui perdent au moins un pas de temps de soleil.",
]);

/** Identifiant de l'objet de premier niveau qui porte une face (celui de `maillagesPlanche`) ; « racine » hors objet. */
export const objetDeFace = (f: Pick<FaceAnalyse, "chemin">): string => (f.chemin[0] as string | undefined) ?? "racine";

/**
 * Faces voisines désignées : les faces choisies (clés de `facesAnalyse`) et toutes les faces des objets choisis
 * (objets de premier niveau, « racine » pour la géométrie libre), sans les faces tournées vers le bas (jamais devant le
 * soleil, elles diluent la moyenne). Chaque face n'apparaît qu'une fois.
 */
export function facesVoisins(m: Modele, choix: { readonly faces?: ReadonlySet<string>; readonly objets?: ReadonlySet<string> }): FaceAnalyse[] {
  return facesAnalyse(m).filter((f) => choix.faces?.has(f.cle) || (choix.objets?.has(objetDeFace(f)) && f.normale.z > -0.999));
}

/** Maillage d'un objet de premier niveau (forme de `maillagesPlanche`) : son identifiant sert à écarter le projet. */
export interface MaillageObjet extends MaillageMasques {
  readonly id: string;
}

export type RefusOmbreVoisins = RefusEnsoleillement | "voisins" | "projet" | "chevauchement" | "periodes";

export interface DemandeOmbreVoisins {
  /** Faces voisines désignées (`facesVoisins`). */
  readonly voisins: readonly FaceAnalyse[];
  /** Objets de premier niveau qui forment le projet (l'« après » moins l'« avant »). */
  readonly projet: ReadonlySet<Id | "racine">;
  /** Tous les maillages de la Planche (`maillagesPlanche`), projet compris. */
  readonly maillages: readonly MaillageObjet[];
  readonly pas: number;
  /** Une ou plusieurs périodes (par exemple une par date) : le résultat est donné pour chacune. */
  readonly periodes: readonly PeriodeAnalyse[];
  /** `null` : pas d'Emplacement, calcul refusé. */
  readonly lieu: LieuAnalyse | null;
}

export interface FaceOmbreAjoutee {
  readonly cle: string;
  readonly objet: string | null;
  readonly orientation: number | null;
  readonly inclinaison: number;
  readonly aire: number;
  readonly points: number;
  /** Heures ensoleillées sur la période (moyennes pondérées par l'aire). */
  readonly avant: number;
  readonly apres: number;
  /** Ombre ajoutée : moyenne pondérée par l'aire, et plus grande valeur d'un point (h sur la période). */
  readonly ajoutee: number;
  readonly ajouteeMax: number;
  /** Aire des points qui perdent au moins un pas de temps de soleil (m²). */
  readonly aireOmbreAjoutee: number;
}

export interface PeriodeOmbreVoisins {
  readonly periode: PeriodeAnalyse;
  readonly jours: number;
  /** Résultats bruts du moteur du lot 3, réutilisables tels quels (CSV, `comparerSeuil`). */
  readonly avant: ResultatEnsoleillement;
  readonly apres: ResultatEnsoleillement;
  readonly faces: readonly FaceOmbreAjoutee[];
  /** Ombre ajoutée de chaque point (h sur la période), face par face. */
  readonly ajoutee: readonly (readonly number[])[];
  /** Aire des faces voisines et aire d'ombre ajoutée, toutes faces (m²). */
  readonly aireVoisins: number;
  readonly aireOmbreAjoutee: number;
}

export interface ResultatOmbreVoisins {
  readonly periodes: readonly PeriodeOmbreVoisins[];
  readonly grille: readonly (readonly PointAnalyse[])[];
  /** Objets du projet effectivement écartés pour l'« avant ». */
  readonly projet: readonly string[];
  readonly hypotheses: readonly string[];
  readonly conformite: "non-evaluee";
}

export type IssueOmbreVoisins = { readonly ok: true; readonly resultat: ResultatOmbreVoisins } | { readonly ok: false; readonly refus: RefusOmbreVoisins; readonly total?: number };

/** Tolérance (h) sous laquelle une différence d'heures est un arrondi, pas une ombre. */
const EPS = 1e-9;

/** Vérifie les données ; refus motivé si elles sont insuffisantes. Rend le nombre de points et les maillages « avant ». */
export function preparerOmbreVoisins(d: DemandeOmbreVoisins): { readonly ok: true; readonly total: number; readonly sansProjet: readonly MaillageObjet[]; readonly projet: readonly string[] } | { readonly ok: false; readonly refus: RefusOmbreVoisins; readonly total?: number } {
  if (!d.lieu || !Number.isFinite(d.lieu.latitude)) return { ok: false, refus: "emplacement" };
  if (d.voisins.length === 0) return { ok: false, refus: "voisins" };
  const projet = d.maillages.filter((m) => d.projet.has(m.id)).map((m) => m.id);
  if (projet.length === 0) return { ok: false, refus: "projet" };
  if (d.voisins.some((f) => d.projet.has(objetDeFace(f)))) return { ok: false, refus: "chevauchement" };
  if (d.periodes.length === 0) return { ok: false, refus: "periodes" };
  let instants = 0;
  let total = 0;
  for (const periode of d.periodes) {
    const p = preparerEnsoleillement({ faces: d.voisins, maillages: [], pas: d.pas, periode, lieu: d.lieu });
    if (!p.ok) return p;
    total = p.total;
    // Plafond d'instants du socle, sur toutes les périodes ensemble (le travail suit leur somme).
    instants += p.joursCalcules * Math.max(1, Math.round((periode.a - periode.de) / (periode.pasMinutes / 60)));
    if (instants > MAX_INSTANTS_ANALYSE) return { ok: false, refus: "trop" };
  }
  return { ok: true, total, sansProjet: d.maillages.filter((m) => !d.projet.has(m.id)), projet };
}

/**
 * Calcul découpé : avancement après chaque point de chaque passe (deux passes, avant et après, par période), puis le
 * résultat ; jamais de résultat partiel. Le travailleur du lot 3 le fait tourner de la même façon.
 */
export function* calculerOmbreVoisins(d: DemandeOmbreVoisins): Generator<AvancementEnsoleillement, IssueOmbreVoisins, void> {
  const prep = preparerOmbreVoisins(d);
  if (!prep.ok) return prep;
  const total = prep.total * 2 * d.periodes.length;
  let base = 0;
  const passe = function* (maillages: readonly MaillageMasques[], periode: PeriodeAnalyse): Generator<AvancementEnsoleillement, ResultatEnsoleillement | { readonly refus: RefusEnsoleillement; readonly total?: number }, void> {
    const g = calculerEnsoleillement({ faces: d.voisins, maillages, pas: d.pas, periode, lieu: d.lieu });
    for (;;) {
      const r = g.next();
      if (r.done) {
        base += prep.total;
        return r.value.ok ? r.value.resultat : r.value;
      }
      yield { faits: base + r.value.faits, total };
    }
  };
  const periodes: PeriodeOmbreVoisins[] = [];
  let grille: readonly (readonly PointAnalyse[])[] = [];
  for (const periode of d.periodes) {
    const avant = yield* passe(prep.sansProjet, periode);
    if ("refus" in avant) return { ok: false, ...avant };
    const apres = yield* passe(d.maillages, periode);
    if ("refus" in apres) return { ok: false, ...apres };
    grille = apres.grille;
    periodes.push(comparerEtats(avant, apres));
  }
  return { ok: true, resultat: { periodes, grille, projet: prep.projet, hypotheses: HYPOTHESES_OMBRE_VOISINS, conformite: "non-evaluee" } };
}

/** Différence point par point de deux résultats du lot 3 sur la même grille. */
function comparerEtats(avant: ResultatEnsoleillement, apres: ResultatEnsoleillement): PeriodeOmbreVoisins {
  const ajoutee = avant.valeurs.map((vs, i) => vs.map((v, k) => Math.max(0, v - apres.valeurs[i]![k]!)));
  const faces = apres.faces.map((f, i): FaceOmbreAjoutee => {
    const pts = apres.grille[i]!;
    const aj = ajoutee[i]!;
    const aire = pts.reduce((s, p) => s + p.aire, 0);
    const moyenne = aire > 0 ? pts.reduce((s, p, k) => s + p.aire * aj[k]!, 0) / aire : 0;
    return {
      cle: f.cle,
      objet: f.objet,
      orientation: f.orientation,
      inclinaison: f.inclinaison,
      aire: f.aire,
      points: f.points,
      avant: avant.faces[i]!.moyenne,
      apres: f.moyenne,
      ajoutee: moyenne,
      ajouteeMax: aj.length ? Math.max(...aj) : 0,
      aireOmbreAjoutee: pts.reduce((s, p, k) => s + (aj[k]! > EPS ? p.aire : 0), 0),
    };
  });
  return {
    periode: apres.periode,
    jours: apres.jours,
    avant,
    apres,
    faces,
    ajoutee,
    aireVoisins: faces.reduce((s, f) => s + f.aire, 0),
    aireOmbreAjoutee: faces.reduce((s, f) => s + f.aireOmbreAjoutee, 0),
  };
}

/** Calcul complet en une fois (tests, petites grilles). */
export function ombreVoisins(d: DemandeOmbreVoisins): IssueOmbreVoisins {
  const g = calculerOmbreVoisins(d);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/**
 * Légende commune de la carte de différence : ombre ajoutée en heures par jour, cinq classes d'égale étendue, palette
 * du socle, posées sur les seuls points qui perdent du soleil ; les points sans ombre ajoutée restent hors classes
 * (affichés « sans ombre ajoutée »). `null` : aucune ombre ajoutée sur la période.
 */
export function classesOmbreAjoutee(p: PeriodeOmbreVoisins): ClassesAnalyse | null {
  return classesAnalyse(p.ajoutee.flat().filter((v) => v > EPS).map((v) => v / p.jours));
}

/**
 * Comparaison de l'état « après » à un seuil d'heures par jour saisi **avec sa source** : c'est `comparerSeuil` du lot 3,
 * sans autre règle ; statut « comparaison au seuil saisi », jamais « conforme ».
 */
export function comparerSeuilVoisins(p: PeriodeOmbreVoisins, s: SeuilEnsoleillement): { readonly ok: true; readonly comparaison: ComparaisonSeuil } | { readonly ok: false; readonly refus: "source" | "seuil" } {
  return comparerSeuil(p.apres, s);
}
