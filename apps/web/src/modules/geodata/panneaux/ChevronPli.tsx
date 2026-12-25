import { IconeTabler } from "./IconeTabler";

/** Repère d'une section pliée ou ouverte : l'icône de la carte OpenStreetMap, jamais un caractère (G7-014). */
export const ChevronPli = ({ ouvert }: { ouvert: boolean }) =>
  <span aria-hidden="true" className={ouvert ? "gd-chevron" : "gd-chevron gd-chevron-plie"}><IconeTabler nom="chevron-down" /></span>;
