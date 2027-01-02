import type { RepereDessinK1 } from "../../lib/contrats-projet/comparaison-k1";
import type { RelireK1 } from "../../lib/contrats-projet/lecture-k1";
import type { ControleContoursG21, ControleStratesG21, DemandeContoursG21, DemandeStratesG21, RelireContoursK1 } from "../../lib/contrats-projet/raccord-fabrication-g21";
import type { TerrainSceneA10 } from "../../lib/contrats-projet/terrain-scene-a10";
import { couvertureK1 } from "./relief-impression";

/** Couche du contexte du document K1 : titre et attribution lus dans le document, pour l'affichage seulement. */
export interface CoucheContexteK1 {
  readonly versionId: string;
  readonly empreinteVersion: string;
  readonly titre: string;
  readonly attribution: string | null;
}

/** Ce que la vue Découpe laser de la Planche reçoit : couches du contexte, contrôle et export. */
export interface DecoupeLaser {
  readonly couches: () => Promise<readonly CoucheContexteK1[]>;
  /** Repère du dessin : un changement (±0,00, nord…) périme le bilan. */
  readonly empreinteDessin: string;
  readonly controler: (demande: DemandeContoursG21, signal: AbortSignal) => Promise<ControleContoursG21>;
  readonly exporter: (nom: string, contenu: string | Uint8Array, type: string) => void;
  /** E65 : relief posé et qualifié, à découper en strates ; `null` pour un document sans relief. */
  readonly strates: {
    readonly source: string | null;
    readonly points: number | null;
    readonly controler: (demande: DemandeStratesG21, signal: AbortSignal) => Promise<ControleStratesG21>;
  } | null;
}

const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** Couches du contexte d'un document K1 (rubriques autres que « terrain »), dans l'ordre du document. */
export function couchesContexteK1(brut: unknown): CoucheContexteK1[] {
  const lectures = (brut as { site?: { reference?: { lectures?: unknown } } } | null)?.site?.reference?.lectures;
  if (!Array.isArray(lectures)) return [];
  return lectures.flatMap((l: { rubrique?: unknown; versionId?: unknown; empreinteVersion?: unknown; provenance?: { titre?: unknown; attribution?: unknown } }) => {
    const versionId = texte(l?.versionId), empreinteVersion = texte(l?.empreinteVersion);
    if (l?.rubrique === "terrain" || !versionId || !empreinteVersion) return [];
    return [{ versionId, empreinteVersion, titre: texte(l.provenance?.titre) ?? versionId, attribution: texte(l.provenance?.attribution) }];
  });
}

/**
 * G21-b : hôte de la découpe laser dans la Planche. Proposée seulement quand un document K1 est ouvert et que son site est
 * conforme à celui du dessin (relief posé ou document sans relief). Au contrôle, le document est relu au serveur, puis
 * les contours de la couche choisie (six usages exigés là ; 403 → « Droits de fabrication non établis »).
 */
export function decoupePourLaser(scene: TerrainSceneA10, documentOuvert: () => File | null, dessin: RepereDessinK1 | null,
  relire: RelireK1, relireContours: RelireContoursK1, refusDroits: (e: unknown) => boolean, refusVolume: (e: unknown) => boolean,
  exporter: (nom: string, contenu: string | Uint8Array, type: string) => void): DecoupeLaser | null {
  const conforme = scene.etat === "evalue" || (scene.etat === "relief-indisponible" && scene.motif === "terrain-absent");
  if (!conforme || !documentOuvert()) return null;
  const lire = async (): Promise<unknown> => {
    const fichier = documentOuvert();
    if (!fichier) throw new Error("Document fermé");
    return JSON.parse(await fichier.text()) as unknown;
  };
  return {
    empreinteDessin: JSON.stringify(dessin),
    exporter,
    strates: scene.etat === "evalue" && scene.qualification ? {
      source: scene.qualification.source,
      points: couvertureK1(scene.qualification.couverture)?.total ?? null,
      controler: async (demande, signal) => {
        let brut: unknown;
        try { brut = await lire(); } catch { return { resultat: { ok: false, motif: "document" }, analyse: null }; }
        const { controlerStratesG21 } = await import("../../lib/contrats-projet/raccord-fabrication-g21");
        return controlerStratesG21(brut, dessin, demande, relire, signal, refusDroits);
      },
    } : null,
    couches: async () => couchesContexteK1(await lire()),
    controler: async (demande, signal) => {
      let brut: unknown;
      try { brut = await lire(); } catch { return { resultat: { ok: false, motif: "document" }, analyse: null, couche: null }; }
      const { controlerContoursG21 } = await import("../../lib/contrats-projet/raccord-fabrication-g21");
      return controlerContoursG21(brut, dessin, demande, relire, relireContours, signal, refusDroits, refusVolume);
    },
  };
}
