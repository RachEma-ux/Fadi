#!/usr/bin/env node
/**
 * Échéance de revue des sources de prix : avertit 21 jours avant, puis après l'échéance. N'échoue jamais : le produit
 * ferme lui-même les prix à la date dite, et la revue des droits appartient à une personne.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DELAI_JOURS = 21;
const REGISTRE = "docs/geodata/sources/prix/prix-sources.json";

/** Message à afficher, ou `null` tant que l'échéance est à plus de 21 jours. `jour` : date suisse AAAA-MM-JJ. */
export function avertissement(revueAvant, jour) {
  const reste = Math.round((Date.parse(revueAvant) - Date.parse(jour)) / 86_400_000);
  if (Number.isNaN(reste)) return `Date de revue des prix illisible dans ${REGISTRE}.`;
  if (reste > DELAI_JOURS) return null;
  const date = revueAvant.split("-").reverse().join(".");
  return reste > 0
    ? `Droits des sources de prix à revoir avant le ${date} (${reste} jour${reste > 1 ? "s" : ""}). Sans revue, les prix se ferment à cette date.`
    : `Revue des droits des sources de prix échue le ${date} : les prix sont fermés jusqu'à la revue.`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { revueAvant } = JSON.parse(readFileSync(new URL(`../../${REGISTRE}`, import.meta.url), "utf8"));
  const jour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
  const message = avertissement(revueAvant, jour);
  console.log(message ? `::warning file=${REGISTRE}::${message}` : `Revue des sources de prix : échéance le ${revueAvant.split("-").reverse().join(".")}.`);
}
