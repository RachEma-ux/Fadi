import type { FenetreVue } from "./annotations.js";
import { CLE_PROVENANCE_SOL, empreinteDiagrammeSolaire, type ProvenanceDiagrammeSolaire } from "./etude-solaire.js";
import type { Modele } from "./geometrie-libre.js";

function nombre(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}
function provenance(v: unknown): v is ProvenanceDiagrammeSolaire & { readonly signature: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  return typeof p.signature === "string" && nombre(p.annee, 1800, 2200) && Number.isInteger(p.annee) &&
    nombre(p.mois, 1, 12) && Number.isInteger(p.mois) && nombre(p.jour, 1, 31) && Number.isInteger(p.jour) &&
    nombre(p.heure, 0, 24) && nombre(p.latitude, -90, 90) && (p.longitude === null || nombre(p.longitude, -180, 180)) &&
    nombre(p.nord, -360, 360) && (p.decalageMinutes === null || nombre(p.decalageMinutes, -720, 840));
}
/** Ne lance aucun calcul et ne rattache pas un ancien diagramme déjà dépourvu de provenance. */
export function soleilDocumentaire(m: Modele, w: FenetreVue, balisesTracees: ReadonlySet<string>): ProvenanceDiagrammeSolaire | null {
  // Vue de dessus non coupée uniquement : n’imprime pas la provenance d’un diagramme coupé ou non visible.
  if (w.nature || w.coupe !== "aucune" || w.scene || w.elevation) return null;
  const e = m.annotations?.reglages?.emplacement;
  if (!e) return null;
  const candidats = Object.values(m.racine.occurrences).filter(o =>
    !o.masquee && o.balise && balisesTracees.has(o.balise) && o.donnees?.[CLE_PROVENANCE_SOL] !== undefined);
  if (candidats.length !== 1) return null;
  const o = candidats[0]!;
  const p = o.donnees?.[CLE_PROVENANCE_SOL];
  if (!provenance(p) || empreinteDiagrammeSolaire(m, o.id) !== p.signature ||
      Math.abs(p.latitude - e.latitude) > 1e-7 || p.longitude === null || Math.abs(p.longitude - e.longitude) > 1e-7 ||
      Math.abs(Math.sin((p.nord - e.nord) * Math.PI / 360)) > 1e-7) return null;
  return p;
}
