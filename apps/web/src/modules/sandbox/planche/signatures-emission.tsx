import { t } from "../messages";
import { dateHeure } from "./date-heure";
import type { DecisionC5, EtapeC5 } from "./planche-c3-c5-emission-client";

export const ETAPES_C5: readonly EtapeC5[] = ["verifier", "approuver", "publier"];

/** Qui a signé et quand, sans identifiant de compte. Une vérification faite par le déposant est dite en clair. */
export function Signature({ d }: { d: DecisionC5 }) {
  return <>
    <span translate="no">{d.nom ?? t("planche.c5.destinataire.sans-nom")}, {dateHeure(d.date)}</span>
    {d.etape === "verifier" && d.accord && d.deposant && <span data-verifie-par-deposant>{t("planche.c5.verifie-par-deposant")}</span>}
  </>;
}

/** Ce qui empêche la diffusion d'un paquet, et qui peut le lever ; `null` si les trois signatures sont valables. */
export function motifSansPublication(decisions: readonly DecisionC5[], valides: Readonly<Record<EtapeC5, boolean>> | undefined) {
  for (const etape of ETAPES_C5) {
    const d = decisions.find((x) => x.etape === etape);
    if (!d) return `planche.c5.manque.${etape}` as const;
    if (!d.accord) return "planche.c5.manque.refus" as const;
    if (!valides?.[etape]) return "planche.c5.manque.droit" as const;
  }
  return null;
}
