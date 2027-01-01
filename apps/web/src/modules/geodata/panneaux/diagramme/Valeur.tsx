// Nombre d'interface écrit à la française ; le traducteur le convertit en anglais.
const nombres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
/** Surfaces en m² et densités : lues à l'unité près, sauf si elles s'afficheraient zéro ; la valeur exacte est dans les références. */
export const arrondie = (v: number, unite: string | null) => unite !== null && /^m²$|\/(km²|ha)$/.test(unite) && Math.abs(v) >= 0.5 ? Math.round(v) : v;
/** Toutes les décimales, avec la virgule en français et le point en anglais ; à écrire sous `translate="no"`. */
export const valeurExacte = (v: number) => document.documentElement.lang === "en" ? String(v) : String(v).replace(".", ",");
/** Au plus deux décimales, sans jamais annoncer 100 % ni 0 % pour une part qui ne l'atteint pas. Un nom reste tel quel. */
export function Valeur({ v, unite, decimales }: { v: number | string; unite: string | null; decimales?: number | undefined }) {
  if (typeof v === "string") return <span translate="no">{v}</span>;
  const plancher = decimales === undefined ? 0.01 : 10 ** -decimales;
  const affichee = unite === "%" && v > 0 && v < 100 ? Math.min(100 - plancher, Math.max(plancher, v)) : v;
  const lue = decimales === undefined ? arrondie(affichee, unite) : Math.round(affichee * 10 ** decimales) / 10 ** decimales;
  return <span>{nombres.format(lue) + (unite === "°" || unite === "″" ? unite : unite ? "\u00a0" + unite : "")}</span>;
}
/** Une part lue sur N cellules ne s'écrit pas plus finement qu'une cellule ne la fait varier : à l'unité sous 1 000
 * cellules, au dixième au-delà. Le nombre de cellules reste écrit ; la valeur exacte est dans les références techniques. */
export const decimalesPart = (cellules: number) => (cellules < 1000 ? 0 : 1);
/** Marque invisible (U+2060, gluon de mots) d'un libellé de classe de la légende publiée : le dictionnaire anglais a des
 * entrées réservées à ces libellés (« Bâti » de la source se lit « Built-up »), sans changer la traduction commune du même
 * mot (« Bâti » → « Buildings », couche de bâtiments). Sans entrée, le libellé publié s'affiche tel quel. */
export const MARQUE_CLASSE = "\u2060";
/** « sur 24 cellules de 36″, environ 1,1 km » : un seul texte, que le dictionnaire traduit par motif. */
export function texteCellules(n: number, pasSecondes: number, metres: number | undefined): string {
  const debut = `sur ${nombres.format(n)} cellules de ${nombres.format(pasSecondes)}″`;
  if (metres === undefined) return debut;
  return metres >= 1000 ? `${debut}, environ ${nombres.format(Math.round(metres / 100) / 10)} km` : `${debut}, environ ${nombres.format(Math.round(metres * 10) / 10)} m`;
}
