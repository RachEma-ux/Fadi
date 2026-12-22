import type { ReactNode } from "react";
import { SectionPliable } from "./section-pliable";

/** Identifiants et empreintes, jamais montrés hors de ce détail plié. */
export function ReferencesTechniques({ lignes, children }: { lignes?: readonly (readonly [string, string])[]; children?: ReactNode }) {
  return <SectionPliable nom="references-techniques" titre="Références techniques" resume="Identifiants et empreintes">
    {children}
    {lignes?.map(([nom, valeur], i) => <p key={i} translate="no">{nom} : <code>{valeur}</code></p>)}
  </SectionPliable>;
}
/** Deux libellés identiques reçoivent un rang : sans identifiant à l'écran, ils ne se distingueraient plus. */
export function distinguer(libelles: readonly string[]): string[] {
  const vus = new Map<string, number>();
  return libelles.map((l) => {
    const n = (vus.get(l) ?? 0) + 1;
    vus.set(l, n);
    return libelles.indexOf(l) === libelles.lastIndexOf(l) ? l : `${l} (${n})`;
  });
}
