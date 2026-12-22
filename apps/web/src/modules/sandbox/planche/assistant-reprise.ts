import { LOCALE } from "../../../lib/i18n";

/**
 * Heure à partir de laquelle l'assistant répond de nouveau, d'après le délai donné par le serveur (quota F23.6-Q) :
 * minute suivante entière, jamais trop tôt ; le jour est écrit quand ce n'est pas aujourd'hui. Sans `langue`, celle de l'interface.
 */
export function heureDeReprise(maintenant: Date, delaiS: number, langue?: string): string {
  const locale = langue ?? LOCALE;
  const fin = new Date(Math.ceil((maintenant.getTime() + delaiS * 1000) / 60_000) * 60_000);
  const heure = locale.startsWith("fr")
    ? `${fin.getHours()} h ${String(fin.getMinutes()).padStart(2, "0")}`
    : new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(fin);
  if (fin.toDateString() === maintenant.toDateString()) return heure;
  const jour = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(fin);
  return locale.startsWith("fr") ? `le ${jour} à ${heure}` : `${heure} on ${jour}`;
}
