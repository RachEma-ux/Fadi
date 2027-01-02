/**
 * GEO-OSM · état affiché du contexte OpenStreetMap lu à l'emprise (rubrique du Catalogue, carte, légende). Logique pure,
 * sans DOM : résumés d'une ligne (carte et rubrique pliées), états « Non évaluée » regroupés par motif, détail plié (base OSM,
 * zones, confidentialité, budget), zones non évaluées à hachurer (une « zone » à l'écran est une maille du modèle).
 */
import { COUCHES_OSM, COUCHES_OSM_EMPRISE, empriseMaille, hauteurBatiM, MOTIFS_OSM, type CoucheOsm, type Role } from "@parcours/geodata-model";
import type { LectureOsmRecue } from "./client";

export interface EtatCoucheOsm {
  readonly active: boolean;
  readonly lecture: LectureOsmRecue | null;
  readonly chargement: boolean;
  readonly erreur: string | null;
  /** Lecture en échec : essais déjà faits, bloc visé, geste d'origine. Remis à zéro par une lecture réussie. */
  readonly echec?: EchecOsm | null;
}
export type ModeLectureOsm = "vue" | "bloc";
export interface EchecOsm { readonly essais: number; readonly bloc: string; readonly mode: ModeLectureOsm; readonly reconnexions: number }
export const ETAT_OSM_INITIAL: EtatCoucheOsm = Object.freeze({ active: false, lecture: null, chargement: false, erreur: null });

/** Ce qui sort vers le fournisseur quand un site privé est actif (texte arrêté avec la maquette). */
export const TEXTE_CONFIDENTIALITE_OSM = "Seul le bloc de 3,3 km est transmis au fournisseur Overpass, ni la position exacte ni le contour du site.";

/** Ce que les comptes ont en commun, et ce qu'un compte peut donc apprendre des autres (règles de confidentialité). */
export const TEXTE_PARTAGE_OSM = "Le quota du jour et l'attente après saturation du fournisseur sont communs à tous les comptes. Un compte peut apprendre que d'autres lisent des cartes ; Fadi ne dit jamais où ni qui.";

export const zoomSuffisant = (couche: CoucheOsm, zoom: number): boolean => zoom >= COUCHES_OSM_EMPRISE[couche].zoomMin;

/** Rôle de Colorgram que chaque couche donne à la carte (GWS-556). */
export const ROLES_OSM: Readonly<Record<CoucheOsm, Role>> = Object.freeze({ voirie: "roads", bati: "buildings", vegetation: "vegetation", eau: "water" });

type EtatsOsm = Readonly<Record<CoucheOsm, EtatCoucheOsm>>;
const objetsAffiches = (e: EtatCoucheOsm): number => (e.active ? e.lecture?.objets.features.length ?? 0 : 0);

/** Rôles dont la carte montre au moins un objet OpenStreetMap. */
export const rolesOsmPresents = (etats: EtatsOsm): Role[] => COUCHES_OSM.filter((c) => objetsAffiches(etats[c]) > 0).map((c) => ROLES_OSM[c]);

/** Signes réellement dessinés : classes de voie et formes d'eau lues (« voirie:principale », « eau:surface »…). */
export function signesOsm(etats: EtatsOsm): ReadonlySet<string> {
  const de = (c: "voirie" | "eau", cle: string) => (etats[c].active ? etats[c].lecture?.objets.features ?? [] : []).map((f) => `${c}:${String((f.properties as Record<string, unknown> | null)?.[cle])}`);
  return new Set([...de("voirie", "classe"), ...de("eau", "forme")]);
}

export type ConstatOsm = "lu" | "non-lu" | "aucun-objet";
/**
 * Ce que la légende peut dire d'une couche : « non lu » tant qu'aucune zone n'a été lue ici ; « aucun objet lu » seulement
 * si toutes les zones l'ont été. Une couche sans objet dont des zones manquent reste « non lu » : jamais une absence.
 */
export function constatOsm(e: EtatCoucheOsm): ConstatOsm {
  if (objetsAffiches(e) > 0) return "lu";
  const mailles = e.active ? e.lecture?.mailles ?? [] : [];
  return mailles.length > 0 && mailles.every((m) => m.etat === "lue") ? "aucun-objet" : "non-lu";
}

/** Bâti lu, chaque bâtiment portant `hauteurM` quand la source donne sa hauteur ; compte des volumes et du reste. */
export function batiEnVolume(objets: LectureOsmRecue["objets"] | null): { readonly objets: LectureOsmRecue["objets"] | null; readonly volumes: number; readonly aPlat: number } {
  if (!objets) return { objets: null, volumes: 0, aPlat: 0 };
  let volumes = 0;
  const features = objets.features.map((f) => {
    const hauteurM = hauteurBatiM((f.properties as Record<string, unknown> | null)?.["height"]);
    if (hauteurM === null) return f;
    volumes++;
    return { ...f, properties: { ...f.properties, hauteurM } };
  });
  return { objets: { ...objets, features }, volumes, aPlat: features.length - volumes };
}

/** Mailles non évaluées regroupées par motif, dans l'ordre de première apparition. */
export function nonEvaluees(l: LectureOsmRecue | null): { readonly motif: string; readonly mailles: number }[] {
  const m = new Map<string, number>();
  for (const x of l?.mailles ?? []) if (x.etat === "non-evaluee") m.set(x.motif ?? "Zone non lue.", (m.get(x.motif ?? "Zone non lue.") ?? 0) + 1);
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
  const zones = lues.length > 1 ? `${lues.length} zones lues sur ${l.mailles.length}` : `${lues.length} zone lue sur ${l.mailles.length}`;
  return `${zones}, dont ${cache} en cache ; ${objets > 1 ? `${objets} objets` : `${objets} objet`}.`;
}

/**
 * Résumé replié d'une couche (visa du 22.12.2026) : une ligne, accordée au singulier et au pluriel (0 et 1 au
 * singulier). « Sur la carte, 54 objets. », « Non évaluée : <motif> », « Site privé actif : aucune lecture
 * automatique. »… Aucune valeur absente n'est inventée.
 */
export function resumeCourtOsm(couche: CoucheOsm, e: EtatCoucheOsm, zoom: number, sitePriveActif = false): string {
  if (!zoomSuffisant(couche, zoom)) return `Visible à partir du zoom ${COUCHES_OSM_EMPRISE[couche].zoomMin}.`;
  if (e.chargement) return "Lecture en cours…";
  if (e.erreur) return `Lecture impossible : ${e.erreur}`;
  if (!e.active) return "Non affichée.";
  const l = e.lecture;
  const lues = l?.mailles.filter((m) => m.etat === "lue").length ?? 0;
  if (!l || lues === 0) {
    if (sitePriveActif) return MOTIFS_OSM.sitePrive;
    const motif = nonEvaluees(l)[0]?.motif;
    return motif ? `Non évaluée : ${motif}` : "Non lue.";
  }
  const n = l.objets.features.length;
  const objets = n > 1 ? `Sur la carte, ${n} objets` : `Sur la carte, ${n} objet`;
  const k = l.mailles.length - lues;
  if (k === 0) return `${objets}.`;
  return k > 1 ? `${objets} ; ${k} zones non évaluées.` : `${objets} ; ${k} zone non évaluée.`;
}

/** Résumé replié de la rubrique : une ligne par couche affichée (« Voirie : sur la carte, 54 objets »), sinon `null`. */
export function resumeRubriqueOsm(etats: Readonly<Record<CoucheOsm, EtatCoucheOsm>>, zoom: number, sitePriveActif = false): string | null {
  const lignes = COUCHES_OSM.filter((c) => etats[c].active).map((c) => {
    const nom = NOMS_COURTS_OSM[c];
    const e = etats[c];
    if (!zoomSuffisant(c, zoom)) return `${nom} : visible à partir du zoom ${COUCHES_OSM_EMPRISE[c].zoomMin}`;
    if (e.chargement) return `${nom} : lecture en cours`;
    if (e.erreur) return `${nom} : lecture impossible`;
    const l = e.lecture;
    const lues = l?.mailles.filter((m) => m.etat === "lue").length ?? 0;
    if (!l || lues === 0) return sitePriveActif ? `${nom} : site privé, aucune lecture automatique` : l ? `${nom} : non évaluée` : `${nom} : non lue`;
    const n = l.objets.features.length;
    return n > 1 ? `${nom} : sur la carte, ${n} objets` : `${nom} : sur la carte, ${n} objet`;
  });
  return lignes.length ? lignes.join(" · ") : null;
}

/** Nom court d'une couche dans le résumé de la rubrique. */
export const NOMS_COURTS_OSM: Readonly<Record<CoucheOsm, string>> = Object.freeze({ voirie: "Voirie", bati: "Bâti voisin", vegetation: "Végétation, parcs et jardins", eau: "Eau" });

/** Ligne « Non évaluée » d'une carte dépliée : motif et zones hachurées, accordées. */
export const ligneNonEvalueeOsm = (x: { readonly motif: string; readonly mailles: number }): string =>
  x.mailles > 1 ? `Non évaluée : ${x.motif} (${x.mailles} zones hachurées sur la carte)` : `Non évaluée : ${x.motif} (${x.mailles} zone hachurée sur la carte)`;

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
    `Bloc de 3 × 3 zones (0,03°, environ 3,3 km) : ouest ${l.bloc[0]}, sud ${l.bloc[1]}, est ${l.bloc[2]}, nord ${l.bloc[3]}.`,
    bases.length ? `Base OpenStreetMap : ${bases[0]}${bases.length > 1 ? ` à ${bases[bases.length - 1]}` : ""} (heure suisse).` : "Base OpenStreetMap : non évaluée.",
    dates.length ? `Lue le ${dates[0]}${dates.length > 1 ? ` au ${dates[dates.length - 1]}` : ""} (heure suisse).` : "Date de lecture : non évaluée.",
    l.fiche.etat === "valide" && l.fiche.cle && l.fiche.empreinte ? `Fiche de source : ${l.fiche.cle} (empreinte ${l.fiche.empreinte.slice(0, 12)}).` : l.fiche.motif ? `Fiche de source : ${l.fiche.motif}.` : "Fiche de source non valide.",
    `Objets écartés (géométrie illisible ou anneau ouvert, jamais réparés) : ${ecartes}.`,
    ...(lues.some((m) => m.perimee) ? ["Zones périmées servies : leur relecture a échoué."] : []),
    l.fournisseur?.etat === "refuse" ? `Fournisseur refusé par la configuration : ${l.fournisseur.motif ?? "motif non évalué"}.`
      : l.budget.parJour === null ? "Budget du jour : non réglé (aucun fournisseur configuré)." : `Requêtes de votre espace aujourd'hui : ${l.budget.faites} (quota commun du fournisseur : ${l.budget.parJour} par jour, remis à zéro à minuit, heure suisse).`,
  ];
}

/** Mailles non évaluées d'une lecture, en polygones GeoJSON (hachurées sur la carte). */
export function polygonesNonEvalues(l: LectureOsmRecue | null): { type: "Polygon"; coordinates: number[][][] }[] {
  return (l?.mailles ?? []).filter((m) => m.etat === "non-evaluee").map((m) => {
    const [o, s, e, n] = empriseMaille(m.maille);
    return { type: "Polygon", coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] };
  });
}

/** Essais d'une lecture qui échoue : le premier, puis trois reprises à délai croissant ; ensuite, un geste ou un autre bloc. */
export const ESSAIS_OSM_MAX = 4;
const DELAIS_OSM_MS = [2_000, 6_000, 18_000] as const;

/** Couche après un échec. Le geste explicite (« Lire par emprise anonymisée ») n'est jamais rejoué sans la personne. */
export function apresEchecOsm(e: EtatCoucheOsm, erreur: string, bloc: readonly number[], mode: ModeLectureOsm, reconnexions = 0): EtatCoucheOsm {
  const cleBloc = bloc.join(",");
  const essaisBloc = e.echec?.bloc === cleBloc ? e.echec.essais : 0;
  const essais = mode === "bloc" ? ESSAIS_OSM_MAX : Math.min(essaisBloc + 1, ESSAIS_OSM_MAX);
  return { ...e, chargement: false, erreur, echec: { essais, bloc: cleBloc, mode, reconnexions } };
}

/** Délai avant la reprise automatique (ms) ; `null` : aucune reprise (pas d'échec, couche masquée, essais épuisés). */
export function delaiReprise(couche: CoucheOsm, e: EtatCoucheOsm, zoom: number, reconnexions = 0): number | null {
  if (!e.active || e.chargement || !e.erreur || !e.echec || !zoomSuffisant(couche, zoom)) return null;
  const delai = DELAIS_OSM_MS[e.echec.essais - 1];
  if (delai === undefined || e.echec.mode === "bloc") return null;
  // Une reconnexion avance l'essai prévu, sans reconstituer le nombre d'essais disponibles.
  return reconnexions > e.echec.reconnexions ? 0 : delai;
}

/** Suite donnée à un échec, dite à l'écran ; `null` : pas d'échec. */
export function suiteEchecOsm(e: EtatCoucheOsm): string | null {
  if (!e.erreur || !e.echec || e.chargement) return null;
  if (e.echec.essais < ESSAIS_OSM_MAX) return "Nouvel essai automatique dans quelques secondes.";
  return "Aucun nouvel essai automatique ici.";
}

/** Faut-il lire ? Couche active, zoom suffisant, bloc de la vue différent du bloc lu et du bloc en échec. */
export function doitLire(couche: CoucheOsm, e: EtatCoucheOsm, zoom: number, blocVue: readonly number[]): boolean {
  if (!e.active || e.chargement || !zoomSuffisant(couche, zoom)) return false;
  const bloc = blocVue.join(",");
  if (e.erreur && e.echec?.bloc === bloc) return false;
  return !e.lecture || e.lecture.bloc.join(",") !== bloc;
}

/**
 * Décalage droit de la légende OSM (px) pour qu'elle ne passe jamais sous les barres d'outils de la carte (visa du
 * 22.12.2026) : à gauche de la barre la plus à gauche parmi celles de la moitié droite de la carte. Pur, sans DOM.
 */
export function droiteLegendeOsm(carte: { readonly left: number; readonly right: number }, barres: readonly { readonly left: number; readonly right: number }[], marge = 8): number {
  const milieu = (carte.left + carte.right) / 2;
  const gauche = barres.filter((b) => b.right > milieu && b.left < carte.right).reduce((m, b) => Math.min(m, b.left), carte.right);
  return Math.max(12, Math.round(carte.right - gauche + marge));
}
