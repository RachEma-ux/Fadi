import { estMasque, positionSoleil, type SilhouetteMasques } from "@parcours/sandbox-planche-model/soleil";

export interface SiteSolaire {
  latitude: number;
  longitude: number;
  nord: number;
  reference?: { id: string; revision: number; source: string; hypothese: boolean };
}
export interface MasqueRecepteur {
  revisionObstacles: string;
  revisionRecepteur: string;
  repereVertical: string;
  silhouette: SilhouetteMasques;
}
export const methodeSolaire = "f17-noaa/1";
const minute = 60_000;

/** Resolve the instants represented by a civil minute; DST gaps and folds remain explicit. */
export function instantsCivils(civil: string, fuseau: string): number[] {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(civil)) return [];
  const date = new Date(civil + ":00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 16) !== civil ||
      date.getUTCFullYear() < 1800 || date.getUTCFullYear() > 2200) return [];
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("sv-SE", { timeZone: fuseau, year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  } catch { return []; }
  const local = (utc: number) => formatter.format(utc).replace(" ", "T");
  const candidats = new Set<number>();
  for (const shift of [-36, -12, 0, 12, 36]) {
    const sonde = +date + shift * 60 * minute;
    const offset = Date.parse(local(sonde) + ":00Z") - sonde;
    const candidat = +date - offset;
    if (local(candidat) === civil) candidats.add(candidat);
  }
  return [...candidats].sort((a,b) => a-b);
}

export function courseSite(site: SiteSolaire, debut: number, fin: number, pasMinutes: number, masque?: MasqueRecepteur) {
  if (![debut,fin,pasMinutes,site.longitude,site.latitude,site.nord].every(Number.isFinite) ||
      Math.abs(site.longitude)>180 || Math.abs(site.latitude)>90 || Math.abs(site.nord)>360 ||
      !Number.isInteger(pasMinutes) || pasMinutes<1 || pasMinutes>60 || fin<=debut || fin-debut>25*60*minute)
    throw new RangeError("Paramètres solaires hors domaine");
  if (masque && (!masque.revisionObstacles.trim() || !masque.revisionRecepteur.trim() || !masque.repereVertical.trim()))
    throw new RangeError("Référence des obstacles incomplète");
  if (masque) {
    const {pas, hauteurs, intervalles} = masque.silhouette;
    if (!Number.isFinite(pas) || pas <= 0 || pas > 360 || intervalles.length !== Math.ceil(360/pas) ||
        hauteurs.length !== intervalles.length || !hauteurs.every(Number.isFinite) ||
        intervalles.some(tranche => tranche.some(([bas,haut]) => !Number.isFinite(bas) ||
          !Number.isFinite(haut) || bas > haut)))
      throw new RangeError("Silhouette incomplète");
  }
  const position = (instant: number) => {
    const d = new Date(instant);
    return positionSoleil({ ...site, annee:d.getUTCFullYear(), mois:d.getUTCMonth()+1, jour:d.getUTCDate(),
      heure:d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600, decalageMinutes:0 });
  };
  const points = [];
  let minutesExposees = 0;
  for (let t=debut; t<fin; t+=pasMinutes*minute) {
    const duree = Math.min(pasMinutes*minute,fin-t);
    const milieu = t+duree/2;
    const p = position(milieu);
    const visible = masque ? p.hauteur>0 && !estMasque(masque.silhouette,p.azimut,p.hauteur) : null;
    points.push({utc:milieu,hauteur:p.hauteur,azimut:p.azimut,visible});
    if (visible) minutesExposees += duree/minute;
  }
  return {methode:methodeSolaire,position:position(debut),points,minutesExposees:masque ? minutesExposees : null,
    provenance:{site:{...site},debut,fin,pasMinutes,revisionObstacles:masque?.revisionObstacles,
      revisionRecepteur:masque?.revisionRecepteur,repereVertical:masque?.repereVertical}};
}
