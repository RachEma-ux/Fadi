import { COMPOSITION_INITIALE, lireDroits, verifierUsage, type Composition } from "@parcours/geodata-model";
import { api, type CoucheRecue, type ZoneRecue } from "../../client";
import { ajouterCouche } from "../../composition-ops";
import { styleIndicateurDiagramme } from "../../etat/diagramme";
import { presentationNative as m } from "./messages";
import type { ReferenceCoucheRetenue } from "./presentation-retenues";

export type EntreeSpatiale = { motif: string } | { composition: Composition };

export function refusSpatial(zone: ZoneRecue | null, couche: CoucheRecue, reference: ReferenceCoucheRetenue) {
  if (zone?.nature !== "zone" || !zone.geometrie) return m.activerZone;
  const { version } = couche;
  const droits = lireDroits(version.droits);
  if (couche.id !== reference.coucheId || version.id !== reference.versionId ||
      version.etat !== "publiee" || !verifierUsage(droits, "consultation").ok) return m.indisponible;
  const tuiles = verifierUsage(droits, "tuiles");
  if (!tuiles.ok) return tuiles.etat === "refuse" ? m.tuilesRefusees : m.tuilesInconnues;
  return null;
}

/** Une matrice n'a pas d'indicateur unique. Garder son style publié, sans agrégation. */
export async function entreeSpatiale(couche: CoucheRecue, indicateurId: string | null,
  lire = api.valeurs): Promise<EntreeSpatiale> {
  let style = couche.styleDefaut;
  if (indicateurId !== null) {
    if (!couche.indicateurs.some(i => i.id === indicateurId)) return { motif: m.indisponible };
    try {
      const thematique = styleIndicateurDiagramme(indicateurId, (await lire(indicateurId)).valeurs);
      if (!thematique) return { motif: m.sansValeur };
      style = thematique;
    } catch {
      return { motif: m.indisponible };
    }
  }
  return { composition: ajouterCouche(COMPOSITION_INITIALE, couche.id, couche.version.id, style) };
}
