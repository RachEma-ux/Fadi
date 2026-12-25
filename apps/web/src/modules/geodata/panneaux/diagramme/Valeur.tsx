// Nombre d'interface écrit à la française ; le traducteur le convertit en anglais.
const nombres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
/** Surfaces en m² et densités : lues à l'unité près, sauf si elles s'afficheraient zéro ; la valeur exacte est dans les références. */
export const arrondie = (v: number, unite: string | null) => unite !== null && /^m²$|\/(km²|ha)$/.test(unite) && Math.abs(v) >= 0.5 ? Math.round(v) : v;
/** Au plus deux décimales, sans jamais annoncer 100 % ni 0 % pour une part qui ne l'atteint pas. Un nom reste tel quel. */
export function Valeur({ v, unite }: { v: number | string; unite: string | null }) {
  if (typeof v === "string") return <span translate="no">{v}</span>;
  const affichee = unite === "%" && v > 0 && v < 100 ? Math.min(99.99, Math.max(0.01, v)) : v;
  return <span>{nombres.format(arrondie(affichee, unite)) + (unite === "°" || unite === "″" ? unite : unite ? "\u00a0" + unite : "")}</span>;
}
