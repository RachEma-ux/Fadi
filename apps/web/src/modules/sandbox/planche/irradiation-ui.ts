/**
 * Irradiation (F17, lot 6, maquettes validées le 5 décembre 2026, n° 104) : textes des refus motivés et lecture des champs
 * saisis. Pur, sans React : le calcul reste dans `@parcours/sandbox-planche-model` (`irradiation.ts`).
 */
import { type AlbedoSaisi, HEURES_EPW, MAX_POINTS_ANALYSE, PAS_GRILLE_MAX, PAS_GRILLE_MIN, type RefusIrradiation, type RefusLectureEpw } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { nomDateF17, nombreF17 } from "./panneaux-f17";
import { NOMBRES } from "../../../lib/i18n";

const entier = (n: number): string => n.toLocaleString(NOMBRES);

/** Refus de lecture d'un fichier EPW, en texte d'interface (composé des champs du refus, jamais du détail français). */
export function texteLectureEpw(r: RefusLectureEpw): string {
  if (r.refus === "lieu") return t("planche.f17.irradiation.lecture.lieu");
  if (r.refus === "heures") return r.trouvees !== undefined ? t("planche.f17.irradiation.lecture.heures", { n: entier(r.trouvees), t: entier(HEURES_EPW) }) : t("planche.f17.irradiation.lecture.ordre", { k: entier(r.rang ?? 0) });
  if (r.refus === "manquantes") return t("planche.f17.irradiation.lecture.manquantes", { l: entier(r.ligne ?? 0), date: r.date ? nomDateF17(r.date.mois, r.date.jour) : "—", h: String(r.date?.heure ?? "—") });
  return t("planche.f17.irradiation.lecture.illisible");
}

/** Refus du calcul d'irradiation (préparation ou travailleur), en texte d'interface. */
export function texteRefusIrradiation(r: { readonly refus: RefusIrradiation; readonly total?: number; readonly distanceKm?: number }, ecartMaxKm: number): string {
  switch (r.refus) {
    case "emplacement":
      return t("planche.f17.irradiation.refus.emplacement");
    case "pole":
      return t("planche.f17.pole");
    case "meteo":
      return t("planche.f17.irradiation.motif.sans-fichier");
    case "source":
      return t("planche.f17.irradiation.refus.source");
    case "ecart":
      return t("planche.f17.irradiation.refus.ecart", { d: nombreF17(r.distanceKm ?? 0, 1), max: nombreF17(ecartMaxKm, ecartMaxKm % 1 === 0 ? 0 : 1) });
    case "albedo":
      return t("planche.f17.irradiation.refus.albedo");
    case "dates":
      return t("planche.f17.heures.refus.dates");
    case "faces":
      return t("planche.f17.heures.refus.faces");
    case "pas":
      return t("planche.f17.heures.refus.pas", { min: nombreF17(PAS_GRILLE_MIN, 1), max: String(PAS_GRILLE_MAX) });
    default:
      return t("planche.f17.heures.refus.trop", { n: String(r.total ?? 0), max: String(MAX_POINTS_ANALYSE) });
  }
}

/** Nombre saisi (virgule ou point) ; `null` si le champ est vide, `NaN` s'il est illisible. */
export function lireNombreChamp(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN;
}

/**
 * Albédo saisi : `null` si les deux champs sont vides (réfléchi non évalué) ; sinon la valeur et la source telles quelles,
 * que le calcul contrôle (refus « albedo » sans source ou hors de 0 à 1).
 */
export function albedoDepuisChamps(valeur: string, source: string): AlbedoSaisi | null {
  const v = lireNombreChamp(valeur);
  if (v === null && !source.trim()) return null;
  return { valeur: v ?? Number.NaN, source };
}

/** Motif d'un archivage refusé, en texte d'interface. */
export function texteArchivageRefuse(motif: string): string {
  const m = motif === "connexion" ? t("planche.f17.irradiation.archivage.connexion") : motif === "trop_lourd" ? t("planche.f17.irradiation.archivage.trop-lourd") : t("planche.f17.irradiation.archivage.autre");
  return t("planche.f17.irradiation.refus.archivage", { m });
}
