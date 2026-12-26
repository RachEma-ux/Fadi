import type { GrilleRelief, Triplet } from "@parcours/sandbox-planche-model";
import type { RepereDessinK1 } from "../../lib/contrats-projet/comparaison-k1";
import type { RelireK1 } from "../../lib/contrats-projet/lecture-k1";
import type { ResultatReliefG21 } from "../../lib/contrats-projet/raccord-fabrication-g21";
import type { TerrainSceneA10 } from "../../lib/contrats-projet/terrain-scene-a10";

/** Ce que la vue Impression 3D de la Planche reçoit : qualification du relief posé, contrôle et export. */
export interface ReliefImpression {
  readonly qualification: {
    readonly source: string | null; readonly versionId: string; readonly empreinteVersion: string;
    readonly manquants: number | null; readonly total: number | null;
  };
  /** Repère du dessin (emplacement, nord, ±0,00, système vertical) : un bilan calculé sur un autre repère n'est plus montré. */
  readonly empreinteDessin: string;
  readonly exporter: (texte: string) => void;
  readonly controler: (demande: { echelle: number; plateauMm: Triplet; seuilMm: number; socleMm: number }, signal: AbortSignal) =>
    Promise<{ readonly resultat: ResultatReliefG21; readonly grille: GrilleRelief | null }>;
}

/** « 39601 / 39613 » (lecture de la qualification K1) → points couverts et total ; `null` si illisible. */
export function couvertureK1(couverture: string | null): { readonly manquants: number; readonly total: number } | null {
  const m = /^(\d+) \/ (\d+)$/.exec(couverture ?? "");
  if (!m) return null;
  const lus = Number(m[1]), total = Number(m[2]);
  return lus <= total ? { manquants: total - lus, total } : null;
}

/**
 * G21-a : hôte de l'impression 3D du relief dans la Planche. Proposée seulement quand le relief relu est posé (site du
 * document conforme à celui du dessin) et qualifié. Au contrôle, le document ouvert est relu au serveur : les droits
 * export et téléchargement courants de la version sont exigés là (403 → « Droits de fabrication non établis »).
 */
export function reliefPourImpression(scene: TerrainSceneA10, documentOuvert: () => File | null, dessin: RepereDessinK1 | null,
  relire: RelireK1, refusDroits: (erreur: unknown) => boolean, exporter: (texte: string) => void): ReliefImpression | null {
  if (scene.etat !== "evalue" || !scene.qualification || !documentOuvert()) return null;
  const q = scene.qualification;
  const couverture = couvertureK1(q.couverture);
  return {
    qualification: { source: q.source, versionId: q.versionId, empreinteVersion: q.empreinteVersion,
      manquants: couverture?.manquants ?? null, total: couverture?.total ?? null },
    empreinteDessin: JSON.stringify(dessin),
    exporter,
    controler: async (demande, signal) => {
      const fichier = documentOuvert();
      if (!fichier) return { resultat: { ok: false, motif: "document" }, grille: null };
      const brut: unknown = JSON.parse(await fichier.text());
      const { controlerReliefG21 } = await import("../../lib/contrats-projet/raccord-fabrication-g21");
      return controlerReliefG21(brut, dessin, demande, relire, signal, refusDroits);
    },
  };
}
