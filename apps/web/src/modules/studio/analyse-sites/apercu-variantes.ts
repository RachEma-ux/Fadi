import { ApercuVariantesSchema, CADRE_APERCU, type ApercuVariantes } from "@parcours/domain-model";
import { useEffect, useState } from "react";
import { apiRequest } from "../../../lib/api";
import type { CibleComparaison } from "./comparaison-client";

export type ApercuDessine = Extract<ApercuVariantes, { etat: "dessine" }>;
export type Traces = ApercuDessine["etude"];

/** `lecture` : réponse attendue ; `null` : rien à lire, ou illisible. */
export type ApercuRecu = ApercuVariantes | "lecture" | null;

/** L'aperçu illustre la comparaison ; son absence ne la bloque jamais. */
export function useApercuVariantes(cible: CibleComparaison | null, actif: boolean): ApercuRecu {
  const [lu, setLu] = useState<{ cle: string; apercu: ApercuVariantes | null } | null>(null);
  const cle = actif && cible ? `/studio05/api/studies/${encodeURIComponent(cible.id)}/versions/${cible.revision}/apercu-variantes` : null;
  useEffect(() => {
    // Rien n'est gardé d'une révision, d'un compte ou d'une ouverture à l'autre : les droits sont relus à chaque fois.
    setLu(null);
    if (!cle) return;
    const controleur = new AbortController();
    void apiRequest<unknown>(cle, { cache: "no-store", signal: controleur.signal }).then(valeur => {
      const apercu = ApercuVariantesSchema.parse(valeur);
      if (!controleur.signal.aborted) setLu({ cle, apercu });
    }).catch(() => { if (!controleur.signal.aborted) setLu({ cle, apercu: null }); });
    return () => controleur.abort();
  }, [cle]);
  if (!cle) return null;
  return lu?.cle === cle ? lu.apercu : "lecture";
}

/** Tracé SVG dans le cadre commun, nord en haut. Un trou est un contour de plus : remplissage « evenodd ». */
export function chemin(traces: Traces, largeurM: number, fermer: boolean): string {
  const k = CADRE_APERCU.largeur / largeurM;
  const point = ([x, y]: readonly [number, number]) =>
    `${(CADRE_APERCU.largeur / 2 + x * k).toFixed(1)} ${(CADRE_APERCU.hauteur / 2 - y * k).toFixed(1)}`;
  return traces.map(trace => `M${trace.map(point).join("L")}${fermer ? "Z" : ""}`).join("");
}

/** Longueur ronde (1, 2 ou 5 fois une puissance de dix) qui tient dans le quart du cadre. */
export function longueurEchelle(largeurM: number): number {
  const quart = largeurM / 4;
  const puissance = 10 ** Math.floor(Math.log10(quart));
  return puissance * (quart >= 5 * puissance ? 5 : quart >= 2 * puissance ? 2 : 1);
}

export type Position = "centre" | "nord" | "sud" | "est" | "ouest" | "nord-est" | "nord-ouest" | "sud-est" | "sud-ouest";

/** Dimensions arrondies à deux chiffres et place dans le cadre, pour la description textuelle. */
export function situer(traces: Traces, largeurM: number): { estOuest: number; nordSud: number; position: Position } {
  const etendue = (axe: 0 | 1) => {
    let min = Infinity, max = -Infinity;
    for (const trace of traces) for (const point of trace) { min = Math.min(min, point[axe]); max = Math.max(max, point[axe]); }
    return { cote: max - min, milieu: (min + max) / 2 };
  };
  const [x, y] = [etendue(0), etendue(1)];
  const tiers = (milieu: number, cote: number, avant: "ouest" | "sud", apres: "est" | "nord") =>
    milieu < -cote / 6 ? avant : milieu > cote / 6 ? apres : null;
  const vertical = tiers(y.milieu, largeurM * CADRE_APERCU.hauteur / CADRE_APERCU.largeur, "sud", "nord");
  const horizontal = tiers(x.milieu, largeurM, "ouest", "est");
  const arrondir = (metres: number) => Number(metres.toPrecision(2));
  return {
    estOuest: arrondir(x.cote), nordSud: arrondir(y.cote),
    position: ([vertical, horizontal].filter(Boolean).join("-") || "centre") as Position,
  };
}
