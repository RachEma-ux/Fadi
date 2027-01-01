import { useId } from "react";
import type { DessinPleinVide } from "@parcours/geodata-model";

/** Plus grande longueur ronde (1, 2 ou 5 suivi de zéros) sous un tiers du plan, en mètres. */
export function longueurBarre(largeurM: number): number {
  const tiers = largeurM / 3, dizaine = 10 ** Math.floor(Math.log10(tiers));
  return dizaine * (tiers >= 5 * dizaine ? 5 : tiers >= 2 * dizaine ? 2 : 1);
}

/** Bâti noir, vide blanc, part inconnue hachurée : couleurs du dessin, les mêmes dans tous les thèmes. */
export function PlanPleinVide({ dessin: d }: { dessin: DessinPleinVide }) {
  const hachure = "gd-hachure-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const u = Math.max(d.largeurM, d.hauteurM) / 100, barre = longueurBarre(d.largeurM);
  const y = d.hauteurM + 7 * u, x = d.largeurM;
  const trait = { stroke: "#161616", fill: "none", strokeWidth: 0.5 * u };
  const legende = [["plein", "Bâti"], ...(d.couverture === "non déclarée" ? [] : [["vide", "Sans bâtiment"]]),
    ...(d.inconnu ? [["inconnu", d.couverture === "partielle" ? "Hors couverture" : "Couverture non déclarée"]] : [])];
  return <figure className="gd-plan-plein-vide" data-gd-couverture={d.couverture}>
    <svg role="img" aria-label="Plan des bâtiments de la zone" viewBox={[-2 * u, -2 * u, d.largeurM + 4 * u, d.hauteurM + 13 * u].join(" ")}>
      <pattern id={hachure} width={2.4 * u} height={2.4 * u} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d={`M0 0V${2.4 * u}`} stroke="var(--muted)" strokeWidth={0.8 * u} />
      </pattern>
      <path d={d.zone} fill="#fff" />
      {d.inconnu && <path d={d.inconnu} fill={`url(#${hachure})`} fillRule="evenodd" data-gd-part="inconnu" />}
      <path d={d.plein} fill="#161616" fillRule="evenodd" data-gd-part="plein" />
      <path d={d.zone} {...trait} strokeWidth={0.4 * u} />
      <path d={`M0 ${y - 2 * u}V${y}H${barre}V${y - 2 * u}`} {...trait} />
      <text x={barre + 2 * u} y={y} fontSize={4.5 * u} fill="#161616">{barre >= 1000 ? `${barre / 1000} km` : `${String(barre).replace(".", ",")} m`}</text>
      <path d={`M${x - 8 * u} ${y + u}V${y - 4 * u}l${-1.2 * u} ${2 * u}m${1.2 * u} ${-2 * u}l${1.2 * u} ${2 * u}`} {...trait} />
      <text x={x - 5 * u} y={y} fontSize={4.5 * u} fill="#161616">N</text>
    </svg>
    <figcaption>{legende.map(([part, nom]) => <span key={part} data-gd-legende={part}>{nom}</span>)}</figcaption>
  </figure>;
}
