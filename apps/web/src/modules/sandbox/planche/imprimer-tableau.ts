/**
 * Impression d'un tableau exporté (Skrine : débit imprimable) avec le même rendu HTML que les nomenclatures (F11) :
 * fenêtre d'impression dédiée, sans iframe (ARC-10), écrite, imprimée puis refermée, comme les feuilles de la Planche.
 */
import { tableauHtml, type TableauExport } from "@parcours/sandbox-planche-model";

export interface FenetreImpression {
  readonly document: { open(): unknown; write(html: string): void; close(): void };
  focus(): void;
  print(): void;
  close(): void;
}
export type OuvrirFenetre = () => FenetreImpression | null;
const fenetreNavigateur: OuvrirFenetre = () => window.open("", "_blank", "width=1200,height=900");

/** Imprime le tableau ; `false` si le navigateur a bloqué la fenêtre (rien n'est imprimé). */
export function imprimerTableau(tableau: TableauExport, ouvrir: OuvrirFenetre = fenetreNavigateur): boolean {
  const fenetre = ouvrir();
  if (!fenetre) return false;
  fenetre.document.open();
  fenetre.document.write(tableauHtml(tableau));
  fenetre.document.close();
  fenetre.focus();
  fenetre.print();
  fenetre.close();
  return true;
}
