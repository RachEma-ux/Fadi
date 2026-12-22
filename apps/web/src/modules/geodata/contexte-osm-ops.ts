/**
 * GEO-OSM · état affiché du contexte OpenStreetMap lu à l'emprise (rubrique du Catalogue, carte, légende). Logique pure,
 * sans DOM : résumé d'une ligne, états « Non évaluée » regroupés par motif (toujours visibles), détail plié (base OSM,
 * mailles, confidentialité, budget), mailles non évaluées à hachurer.
 */
import { COUCHES_OSM_EMPRISE, empriseMaille, type CoucheOsm } from "@parcours/geodata-model";
import type { LectureOsmRecue } from "./client";

export interface EtatCoucheOsm {
  readonly active: boolean;
  readonly lecture: LectureOsmRecue | null;
  readonly chargement: boolean;
  readonly erreur: string | null;
}
export const ETAT_OSM_INITIAL: EtatCoucheOsm = Object.freeze({ active: false, lecture: null, chargement: false, erreur: null });

/** Ce qui sort vers le fournisseur quand un site privé est actif (texte arrêté avec la maquette). */
export const TEXTE_CONFIDENTIALITE_OSM = "Seul le bloc de 3,3 km est transmis au fournisseur Overpass, ni la position exacte ni le contour du site.";

export const zoomSuffisant = (couche: CoucheOsm, zoom: number): boolean => zoom >= COUCHES_OSM_EMPRISE[couche].zoomMin;

/** Mailles non évaluées regroupées par motif, dans l'ordre de première apparition. */
export function nonEvaluees(l: LectureOsmRecue | null): { readonly motif: string; readonly mailles: number }[] {
  const m = new Map<string, number>();
  for (const x of l?.mailles ?? []) if (x.etat === "non-evaluee") m.set(x.motif ?? "Maille non lue.", (m.get(x.motif ?? "Maille non lue.") ?? 0) + 1);
  return [...m].map(([motif, mailles]) => ({ motif, mailles }));
}

/** Résumé d'une ligne, toujours visible. */
export function resumeOsm(couche: CoucheOsm, e: EtatCoucheOsm, zoom: number): string {
  if (!zoomSuffisant(couche, zoom)) return `Visible à partir du zoom ${COUCHES_OSM_EMPRISE[couche].zoomMin}.`;
  if (e.chargement) return "Lecture en cours…";
  if (e.erreur) return `Lecture impossible : ${e.erreur}`;
  const l = e.lecture;
  if (!l) return e.active ? "Non lue." : "Non affichée.";
  const lues = l.mailles.filter((m) => m.etat === "lue");
  const cache = lues.filter((m) => m.cache).length;
  const objets = l.objets.features.length;
  if (lues.length === 0) return "Non évaluée sur le bloc de la vue.";
  return `${lues.length} maille(s) lue(s) sur ${l.mailles.length}, dont ${cache} en cache ; ${objets} objet(s).`;
}

/** Instant ISO affiché en heure suisse (« 20.12.2026 01:00 ») ; illisible : rendu tel quel, jamais deviné. */
export function heureSuisse(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${p["day"]}.${p["month"]}.${p["year"]} ${p["hour"]}:${p["minute"]}`;
}

/** Base OpenStreetMap des mailles lues, en une phrase (« du X » ou « du X au Y », heure suisse), sinon `null`. */
export function baseOsm(l: LectureOsmRecue | null): string | null {
  const bases = [...new Set((l?.mailles ?? []).filter((m) => m.etat === "lue").map((m) => m.baseOsm).filter((b): b is string => !!b))].sort().map(heureSuisse);
  if (!bases.length) return null;
  return bases.length === 1 ? `Base OpenStreetMap du ${bases[0]} (heure suisse).` : `Base OpenStreetMap du ${bases[0]} au ${bases[bases.length - 1]} (heure suisse).`;
}

/**
 * Mention de la fiche de source et base OpenStreetMap des mailles lues (règle du 22.12.2026 : la fiche qualifie la
 * source, pas les objets). Rien lu ou fiche non valide : `null`.
 */
export function mentionOsm(l: LectureOsmRecue | null): { readonly mention: string; readonly base: string } | null {
  const base = baseOsm(l);
  if (!l || l.fiche.etat !== "valide" || !l.fiche.mention || !base) return null;
  return { mention: l.fiche.mention, base };
}

/** Couche inactive faute de fiche de source valide couvrant l'usage : motif, sinon `null`. */
export const ficheInactive = (l: LectureOsmRecue | null): string | null => (l && l.fiche.etat !== "valide" ? l.fiche.motif ?? "Fiche de source non valide." : null);

/** Détail plié : base OSM, dates, mailles, budget. Aucune valeur absente n'est inventée. */
export function detailOsm(l: LectureOsmRecue | null): string[] {
  if (!l) return ["Aucune lecture."];
  const lues = l.mailles.filter((m) => m.etat === "lue");
  const bases = [...new Set(lues.map((m) => m.baseOsm).filter((b): b is string => !!b))].sort().map(heureSuisse);
  const dates = lues.map((m) => m.lueLe).filter((d): d is string => !!d).sort().map(heureSuisse);
  const ecartes = lues.reduce((n, m) => n + m.ecartes, 0);
  return [
    `Bloc de 3 × 3 mailles (0,03°, environ 3,3 km) : ouest ${l.bloc[0]}, sud ${l.bloc[1]}, est ${l.bloc[2]}, nord ${l.bloc[3]}.`,
    bases.length ? `Base OpenStreetMap : ${bases[0]}${bases.length > 1 ? ` à ${bases[bases.length - 1]}` : ""} (heure suisse).` : "Base OpenStreetMap : non évaluée.",
    dates.length ? `Lue le ${dates[0]}${dates.length > 1 ? ` au ${dates[dates.length - 1]}` : ""} (heure suisse).` : "Date de lecture : non évaluée.",
    l.fiche.etat === "valide" && l.fiche.cle && l.fiche.empreinte ? `Fiche de source : ${l.fiche.cle} (empreinte ${l.fiche.empreinte.slice(0, 12)}).` : l.fiche.motif ? `Fiche de source : ${l.fiche.motif}.` : "Fiche de source non valide.",
    `Objets écartés (géométrie illisible ou anneau ouvert, jamais réparés) : ${ecartes}.`,
    ...(lues.some((m) => m.perimee) ? ["Mailles périmées servies : leur relecture a échoué."] : []),
    l.fournisseur?.etat === "refuse" ? `Fournisseur refusé par la configuration : ${l.fournisseur.motif ?? "motif non évalué"}.`
      : l.budget.parJour === null ? "Budget du jour : non réglé (aucun fournisseur configuré)." : `Requêtes de votre espace aujourd'hui : ${l.budget.faites} (quota commun du fournisseur : ${l.budget.parJour} par jour).`,
  ];
}

/** Mailles non évaluées d'une lecture, en polygones GeoJSON (hachurées sur la carte). */
export function polygonesNonEvalues(l: LectureOsmRecue | null): { type: "Polygon"; coordinates: number[][][] }[] {
  return (l?.mailles ?? []).filter((m) => m.etat === "non-evaluee").map((m) => {
    const [o, s, e, n] = empriseMaille(m.maille);
    return { type: "Polygon", coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] };
  });
}

/** Faut-il relire ? Couche active, zoom suffisant, et bloc de la vue différent du bloc lu. */
export function doitLire(couche: CoucheOsm, e: EtatCoucheOsm, zoom: number, blocVue: readonly number[]): boolean {
  if (!e.active || e.chargement || !zoomSuffisant(couche, zoom)) return false;
  return !e.lecture || e.lecture.bloc.join(",") !== blocVue.join(",");
}
