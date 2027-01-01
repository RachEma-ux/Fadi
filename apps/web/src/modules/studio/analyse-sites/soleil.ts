import { auPole, estFuseauLieu, estMasque, positionSoleil, type PositionSoleil, type SilhouetteMasques } from "@parcours/core-geometry";

/**
 * Site de calcul : coordonnées WGS 84 ; nord du modèle seulement s'il est renseigné (sans lui, l'orientation dans le
 * modèle n'est pas évaluée et l'azimut reste géographique). La référence cite le site de l'étude quand il en vient.
 */
export interface SiteSolaire {
  readonly latitude: number;
  readonly longitude: number;
  readonly nord?: number;
  readonly reference?: { readonly id: string; readonly revision: number; readonly source: string; readonly hypothese: boolean };
}

/** Silhouette des obstacles vue depuis un récepteur, avec les révisions qui la qualifient. */
export interface MasqueRecepteur {
  readonly revisionObstacles: string;
  readonly revisionRecepteur: string;
  readonly repereVertical: string;
  readonly silhouette: SilhouetteMasques;
}

export interface EchantillonSolaire {
  readonly utc: number;
  readonly hauteur: number;
  /** `null` : à un pôle, l'azimut n'est pas défini. */
  readonly azimut: number | null;
  /** `null` : aucune silhouette référencée ou azimut non défini, la visibilité n'est pas évaluée. */
  readonly visible: boolean | null;
}

export interface CourseSite {
  readonly methode: typeof METHODE_SOLAIRE;
  readonly position: PositionSoleil;
  readonly points: readonly EchantillonSolaire[];
  /** `null` : durée non évaluée faute de silhouette référencée, ou à un pôle. */
  readonly minutesExposees: number | null;
  readonly provenance: {
    readonly site: SiteSolaire;
    readonly debut: number;
    readonly fin: number;
    readonly pasMinutes: number;
    readonly revisionObstacles?: string;
    readonly revisionRecepteur?: string;
    readonly repereVertical?: string;
  };
}

export const METHODE_SOLAIRE = "f17-noaa/1";
const MINUTE = 60_000;

/**
 * Instants UTC représentés par une minute civile dans un fuseau IANA. Une heure sautée au passage à l'heure d'été
 * ne rend aucun instant ; une heure répétée au retour en rend deux. Une saisie invalide ne rend rien, ni une
 * abréviation (CST, IST) ou un décalage signé, qui ne désignent pas l'heure légale d'un seul lieu.
 */
export function instantsCivils(civil: string, fuseau: string): number[] {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(civil)) return [];
  const date = Date.parse(civil + ":00Z");
  if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 16) !== civil) return [];
  if (!estFuseauLieu(fuseau)) return [];
  const annee = new Date(date).getUTCFullYear();
  if (annee < 1800 || annee > 2200) return [];
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("sv-SE", {
      timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
  } catch {
    return [];
  }
  const local = (utc: number) => format.format(utc).replace(" ", "T");
  const candidats = new Set<number>();
  for (const heures of [-36, -12, 0, 12, 36]) {
    const sonde = date + heures * 60 * MINUTE;
    const decalage = Date.parse(local(sonde) + ":00Z") - sonde;
    const candidat = date - decalage;
    if (local(candidat) === civil) candidats.add(candidat);
  }
  return [...candidats].sort((a, b) => a - b);
}

function verifierMasque(masque: MasqueRecepteur): void {
  if (!masque.revisionObstacles.trim() || !masque.revisionRecepteur.trim() || !masque.repereVertical.trim())
    throw new RangeError("Référence des obstacles incomplète");
  const { pas, hauteurs, intervalles } = masque.silhouette;
  if (!Number.isFinite(pas) || pas <= 0 || pas > 360 || intervalles.length !== Math.ceil(360 / pas) ||
      hauteurs.length !== intervalles.length || !hauteurs.every(Number.isFinite) ||
      intervalles.some(tranche => tranche.some(([bas, haut]) => !Number.isFinite(bas) || !Number.isFinite(haut) || bas > haut)))
    throw new RangeError("Silhouette incomplète");
}

/**
 * Trajectoire du soleil sur [debut, fin[ échantillonnée au milieu de chaque pas (dernier pas partiel pondéré).
 * La durée d'exposition n'est calculée qu'avec une silhouette référencée et complète ; sinon elle vaut `null`.
 */
export function courseSite(site: SiteSolaire, debut: number, fin: number, pasMinutes: number, masque?: MasqueRecepteur): CourseSite {
  if (![debut, fin, pasMinutes, site.longitude, site.latitude].every(Number.isFinite) ||
      (site.nord !== undefined && (!Number.isFinite(site.nord) || Math.abs(site.nord) > 360)) ||
      Math.abs(site.longitude) > 180 || Math.abs(site.latitude) > 90 ||
      !Number.isInteger(pasMinutes) || pasMinutes < 1 || pasMinutes > 60 || fin <= debut || fin - debut > 25 * 60 * MINUTE)
    throw new RangeError("Paramètres solaires hors domaine");
  if (masque) verifierMasque(masque);
  const position = (instant: number) => {
    const d = new Date(instant);
    return positionSoleil({
      annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate(),
      heure: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 + d.getUTCMilliseconds() / 3_600_000,
      decalageMinutes: 0, latitude: site.latitude, longitude: site.longitude, ...(site.nord !== undefined ? { nord: site.nord } : {}),
    });
  };
  const points: EchantillonSolaire[] = [];
  let minutesExposees = 0;
  const visibilite = masque && !auPole(site.latitude) ? masque.silhouette : null;
  for (let t = debut; t < fin; t += pasMinutes * MINUTE) {
    const duree = Math.min(pasMinutes * MINUTE, fin - t);
    const milieu = t + duree / 2;
    const p = position(milieu);
    const visible = visibilite ? p.hauteur > 0 && !estMasque(visibilite, p.azimut ?? 0, p.hauteur) : null;
    points.push({ utc: milieu, hauteur: p.hauteur, azimut: p.azimut, visible });
    if (visible) minutesExposees += duree / MINUTE;
  }
  return {
    methode: METHODE_SOLAIRE,
    position: position(debut),
    points,
    minutesExposees: visibilite ? minutesExposees : null,
    provenance: {
      site: { ...site }, debut, fin, pasMinutes,
      ...(masque ? { revisionObstacles: masque.revisionObstacles, revisionRecepteur: masque.revisionRecepteur, repereVertical: masque.repereVertical } : {}),
    },
  };
}

export interface MoisSolaire {
  /** 1 à 12. */
  readonly mois: number;
  readonly minutesSoleil: number;
  readonly minutesExposees: number | null;
}
export interface AnneeSite { readonly mois: readonly MoisSolaire[]; readonly minutesSoleil: number; readonly minutesExposees: number | null }

/** Durée où le centre du soleil est au-dessus de l'horizon plat, au pas de la course. */
export const dureeSoleil = ({ points, provenance }: CourseSite) => points.reduce((somme, { hauteur }, i) => hauteur > 0
  ? somme + (Math.min(provenance.debut + (i + 1) * provenance.pasMinutes * MINUTE, provenance.fin) - provenance.debut - i * provenance.pasMinutes * MINUTE) / MINUTE
  : somme, 0);

/** Somme des journées civiles, mois par mois. Les jours viennent de `joursCivils`. */
export function anneeSite(site: SiteSolaire, jours: readonly { mois: number; debut: number; fin: number }[], pasMinutes: number, masque?: MasqueRecepteur): AnneeSite {
  // À un pôle, l'azimut n'existe pas : l'exposition de l'année reste non évaluée, comme celle de la journée.
  const evalue = !!masque && !auPole(site.latitude);
  const mois = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, minutesSoleil: 0, minutesExposees: evalue ? 0 : null as number | null }));
  for (const jour of jours) {
    const course = courseSite(site, jour.debut, jour.fin, pasMinutes, masque), ligne = mois[jour.mois - 1]!;
    ligne.minutesSoleil += dureeSoleil(course);
    if (ligne.minutesExposees !== null) ligne.minutesExposees += course.minutesExposees ?? 0;
  }
  return {
    mois, minutesSoleil: mois.reduce((s, m) => s + m.minutesSoleil, 0),
    minutesExposees: evalue ? mois.reduce((s, m) => s + (m.minutesExposees ?? 0), 0) : null,
  };
}
