/**
 * Document lu par les calculs de fond (maillage 3D, quantités) : une couleur, une finition ou une scène enregistrée
 * produisent un nouveau document sans rien changer à la géométrie. Le document déjà calculé est alors gardé, avec sa
 * révision : aucun calcul ne repart. La caméra n'est pas dans le document, sauf dans une scène enregistrée.
 */
import { useRef } from "react";
import { studioEmpreinteContenu, studioVersionProjection, type StudioDocument } from "@parcours/atelier-model";

/** Vrai si `apres` ne diffère de `avant` que par ce que ces calculs ne lisent pas. */
export function memeCalcul(avant: StudioDocument, apres: StudioDocument): boolean {
  if (avant === apres) return true;
  // Mêmes scènes : c'est autre chose qui a changé, inutile de comparer la géométrie.
  if (avant.id !== apres.id || JSON.stringify(avant.scenes) === JSON.stringify(apres.scenes)) return false;
  return (["maillage-3d", "plan-2d"] as const).every((p) => studioVersionProjection(avant, p, "").contenu === studioVersionProjection(apres, p, "").contenu)
    && studioEmpreinteContenu(avant.nonNatifs) === studioEmpreinteContenu(apres.nonNatifs);
}

export function useDocumentDeCalcul(doc: StudioDocument): StudioDocument {
  const garde = useRef(doc);
  if (!memeCalcul(garde.current, doc)) garde.current = doc;
  return garde.current;
}
