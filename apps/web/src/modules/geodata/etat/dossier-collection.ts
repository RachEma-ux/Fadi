/**
 * Dossier d'une collection (GWS-481) : ses cartes dans leur ordre, chacune avec les sources qu'elle affiche. Chaque carte
 * passe par la même décision d'export que son image (`POST /exports`) : une carte refusée reste dans le dossier avec son
 * motif, sans ses sources. Rien n'est omis en silence. Pur, les lectures sont données par l'appelant.
 */
import type { CarteDeCollection } from "@parcours/geodata-model";
import type { CarteRecue, ExportRecu } from "../client";

export interface LigneDossier {
  readonly id: string;
  readonly nom: string;
  readonly etat: "autorisee" | "refusee" | "archivee" | "non-lue";
  readonly revision: number | null;
  readonly sources: readonly ExportRecu["sources"][number][];
  readonly attributions: readonly string[];
  /** Motifs du refus, ou de l'échec de lecture. */
  readonly motifs: readonly { readonly titre: string | null; readonly motif: string }[];
}
export interface DossierCollection {
  readonly nom: string;
  readonly description: string;
  readonly revision: number;
  /** Instant ISO, affiché en heure suisse. */
  readonly prepareLe: string;
  readonly cartes: readonly LigneDossier[];
}

const sansSource = { sources: [], attributions: [] } as const;

/** Le motif d'un refus du fond le nomme déjà (« Fond d'un fournisseur… », « Fond non configuré… ») : pas de titre répété. */
const titreUtile = (r: { coucheId: string | null; titre: string; motif: string }) => (r.coucheId === null && r.motif.startsWith("Fond ") ? null : r.titre);

/** Lit les cartes une à une (chaque demande est journalisée par le serveur) ; `null` si l'appelant a renoncé entre-temps. */
export async function preparerDossier(
  collection: { nom: string; description: string; revision: number; cartes: readonly CarteDeCollection[] },
  lectures: {
    carte(id: string): Promise<Pick<CarteRecue, "nom" | "revision">>;
    exporter(id: string, revision: number): Promise<ExportRecu>;
    renonce(): boolean;
    onAvance(lues: number): void;
    maintenant(): Date;
  },
): Promise<DossierCollection | null> {
  const cartes: LigneDossier[] = [];
  for (const c of collection.cartes) {
    if (lectures.renonce()) return null;
    if (c.etat === "archivee") cartes.push({ id: c.id, nom: c.nom, etat: "archivee", revision: null, ...sansSource, motifs: [] });
    else {
      try {
        const carte = await lectures.carte(c.id);
        const r = await lectures.exporter(c.id, carte.revision);
        cartes.push(r.etat === "autorise"
          ? { id: c.id, nom: carte.nom, etat: "autorisee", revision: r.carteRevision, sources: r.sources, attributions: r.attributions, motifs: [] }
          : { id: c.id, nom: carte.nom, etat: "refusee", revision: r.carteRevision, ...sansSource, motifs: r.refus.map((x) => ({ titre: titreUtile(x), motif: x.motif })) });
      } catch (e) {
        cartes.push({ id: c.id, nom: c.nom, etat: "non-lue", revision: null, ...sansSource, motifs: [{ titre: null, motif: e instanceof Error ? e.message : String(e) }] });
      }
    }
    lectures.onAvance(cartes.length);
  }
  return lectures.renonce() ? null : { nom: collection.nom, description: collection.description, revision: collection.revision, prepareLe: lectures.maintenant().toISOString(), cartes };
}

/** Attributions de toutes les cartes autorisées, chacune une fois, dans l'ordre de la collection. */
export const attributionsDossier = (d: DossierCollection): string[] => [...new Set(d.cartes.flatMap((c) => c.attributions))].filter((a) => a.trim().length > 0);

/** Nom de fichier du dossier : lettres et chiffres de son titre, toutes écritures comprises. */
export const fichierDossier = (d: DossierCollection): string => `geodata-collection-${d.nom.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "sans-titre"}.html`;
