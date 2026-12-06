/** Lecture d'une table de transitions F17. Aucun calcul Intl du navigateur dans ce chemin. */
const MIN = 60_000;
type Transition = { readonly utc: number; readonly minutes: number };
export interface TableFuseauSolaire {
  readonly format: "fuseau-solaire/1"; readonly etat: "qualifie"; readonly zone: string; readonly tzdata: string;
  readonly deUtc: number; readonly aUtc: number; readonly initial: number; readonly transitions: readonly Transition[];
}

const entier = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const offset = (v: unknown): v is number => entier(v) && Math.abs(v) <= 840;
const objet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

export function lireTableFuseauSolaire(v: unknown, zone: string): TableFuseauSolaire | null {
  if (!objet(v) || v.format !== "fuseau-solaire/1" || v.etat !== "qualifie" || v.zone !== zone ||
      typeof v.tzdata !== "string" || !/^\d{4}[a-z]+$/.test(v.tzdata) || v.tzdata < "2026c" ||
      !entier(v.deUtc) || !entier(v.aUtc) || v.aUtc <= v.deUtc || v.aUtc - v.deUtc > 737 * 86_400_000 ||
      !offset(v.initial) || !Array.isArray(v.transitions) || v.transitions.length > 64) return null;
  const transitions: Transition[] = [];
  let limite = v.deUtc;
  for (const t of v.transitions) {
    if (!objet(t) || !entier(t.utc) || t.utc <= limite || t.utc >= v.aUtc || !offset(t.minutes)) return null;
    transitions.push({ utc: t.utc, minutes: t.minutes });
    limite = t.utc;
  }
  return { format:"fuseau-solaire/1", etat:"qualifie", zone, tzdata:v.tzdata, deUtc:v.deUtc, aUtc:v.aUtc, initial:v.initial, transitions };
}

export function decalageSolaireUtc(t: TableFuseauSolaire, utc: number): number | null {
  if (!Number.isFinite(utc) || utc < t.deUtc || utc >= t.aUtc) return null;
  let minutes = t.initial;
  for (const transition of t.transitions) {
    if (transition.utc > utc) break;
    minutes = transition.minutes;
  }
  return minutes;
}

/**
 * Tous les instants UTC d'une heure civile : aucun pour une heure sautée (passage à l'heure d'été), deux pour une heure
 * répétée. `null` si l'heure tombe hors de la table (temps légal non résolu).
 */
export function instantsSolairesCivils(t: TableFuseauSolaire, annee: number, mois: number, jour: number, heure: number): { utc: number; minutes: number }[] | null {
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (date.getUTCFullYear() !== annee || date.getUTCMonth() + 1 !== mois || date.getUTCDate() !== jour ||
      !Number.isFinite(heure) || heure < 0 || heure > 24) return null;
  const civil = date.getTime() + Math.round(heure * 3_600_000);
  if (civil - 840 * MIN < t.deUtc || civil + 840 * MIN >= t.aUtc) return null;
  return [...new Set([t.initial, ...t.transitions.map((x) => x.minutes)])].flatMap((minutes) => {
    const utc = civil - minutes * MIN;
    return decalageSolaireUtc(t, utc) === minutes ? [{ utc, minutes }] : [];
  }).sort((a, b) => a.utc - b.utc);
}

/** Les heures civiles absentes et répétées ne désignent pas un instant unique. */
export function instantSolaireCivil(t: TableFuseauSolaire, annee: number, mois: number, jour: number, heure: number): { utc: number; minutes: number } | null {
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (date.getUTCFullYear() !== annee || date.getUTCMonth() + 1 !== mois || date.getUTCDate() !== jour ||
      !Number.isFinite(heure) || heure < 0 || heure > 24) return null;
  const civil = date.getTime() + Math.round(heure * 3_600_000);
  const candidats = [...new Set([t.initial, ...t.transitions.map((x) => x.minutes)])].flatMap((minutes) => {
    const utc = civil - minutes * MIN;
    return decalageSolaireUtc(t, utc) === minutes ? [{ utc, minutes }] : [];
  });
  return candidats.length === 1 ? candidats[0]! : null;
}
