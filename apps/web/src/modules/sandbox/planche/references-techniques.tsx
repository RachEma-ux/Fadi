import { useState, type ReactNode } from "react";
import { SectionPliable } from "./section-pliable";

/** Identifiants et empreintes, jamais montrés hors de ce détail plié ; un bouton les copie ensemble. */
export function ReferencesTechniques({ lignes, children }: { lignes?: readonly (readonly [string, string])[]; children?: ReactNode }) {
  const [copie, noter] = useState<"faite" | "impossible" | null>(null);
  const copier = () => {
    const texte = (lignes ?? []).map(([nom, valeur]) => `${nom} : ${valeur}`).join("\n");
    void Promise.resolve().then(() => navigator.clipboard.writeText(texte)).then(() => noter("faite"), () => noter("impossible"));
  };
  return <SectionPliable nom="references-techniques" titre="Références techniques" resume="Identifiants">
    {children}
    {lignes?.map(([nom, valeur], i) => <p key={i} translate="no">{nom} : <code>{valeur}</code></p>)}
    {!!lignes?.length && <button type="button" data-copier-references onClick={copier}>Copier les références</button>}
    {copie && <p role="status">{copie === "faite" ? "Références copiées" : "Copie impossible : sélectionnez le texte."}</p>}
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
