import { LOCALE } from "../../../lib/i18n";

/** Date et heure de l'appareil, un seul format pour la consultation, la diffusion et les remarques BCF. */
export const dateHeure = (instant: string | number): string =>
  new Date(instant).toLocaleString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Jour « AAAA-MM-JJ », sans décalage de fuseau. */
export const dateJour = (jour: string): string =>
  new Date(`${jour}T12:00:00`).toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });
