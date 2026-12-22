// Diagrammes GeoData publiés pour Présenter › Vues (GDE-L12b). Lecture seule : la liste vient de
// GET /geodata/api/diagrammes/publies (L12b-0), le rendu de l'entrée publique GeoData (D6). Aucun calcul.
import {
  ReferenceDiagrammeEtudeSchema, type ReferenceDiagrammeEtude, type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { apiRequest } from "../../../lib/api";

export interface ZoneRetenue {
  id: string;
  revision: number;
}

export interface DiagrammePublie {
  nom: string;
  /** Date de publication en heure suisse (jj.mm.aaaa), absente si le serveur ne la donne pas. */
  publieLe: string | null;
  reference: ReferenceDiagrammeEtude;
}

export type ListeDiagrammes =
  | { etat: "lecture" }
  | { etat: "indisponible" }
  | { etat: "prete"; diagrammes: DiagrammePublie[]; autresRevisions: number; suite: boolean };

const numero = (v: string) => /^[1-9][0-9]{0,8}$/.test(v) ? Number(v) : null;

/** Zone d'étude retenue dans Cadrer, si elle est relisible ; sinon aucune. */
export function zoneRetenue(selection: SelectionContexteStudio05 | null, indisponible: boolean): ZoneRetenue | null {
  const zone = indisponible ? undefined : selection?.zones.find(lien => lien.role === "zone-etude")?.zone;
  const revision = zone && numero(zone.revision);
  return zone && revision ? { id: zone.id, revision } : null;
}

export function datePublication(iso: unknown): string | null {
  const d = typeof iso === "string" ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

export const memeDiagramme = (a: ReferenceDiagrammeEtude | undefined, b: ReferenceDiagrammeEtude | undefined) =>
  !!a && !!b && a.id === b.id && a.revision === b.revision && a.empreinte === b.empreinte &&
  a.zone.id === b.zone.id && a.zone.revision === b.zone.revision;

type Lire = (chemin: string, options: { cache: "no-store"; signal?: AbortSignal }) => Promise<unknown>;

/**
 * Révisions publiées de la zone retenue, les plus récentes d'abord. Une révision publiée pour une autre
 * révision de la zone n'est pas proposée ; une entrée de forme inattendue est écartée.
 */
export async function lireDiagrammesPublies(zone: ZoneRetenue, signal?: AbortSignal,
  lire: Lire = (chemin, options) => apiRequest<unknown>(chemin, options)): Promise<ListeDiagrammes> {
  let corps: unknown;
  try {
    corps = await lire("/geodata/api/diagrammes/publies?zoneId=" + encodeURIComponent(zone.id), { cache: "no-store", signal });
  } catch {
    return { etat: "indisponible" };
  }
  const recu = corps as { publies?: unknown; suite?: unknown } | null;
  if (!recu || !Array.isArray(recu.publies)) return { etat: "indisponible" };
  const diagrammes: DiagrammePublie[] = [];
  let autresRevisions = 0;
  for (const entree of recu.publies as Array<{ nom?: unknown; creeLe?: unknown; reference?: unknown }>) {
    const reference = ReferenceDiagrammeEtudeSchema.safeParse(entree?.reference);
    if (!reference.success || typeof entree.nom !== "string" || reference.data.zone.id !== zone.id) continue;
    if (reference.data.zone.revision !== zone.revision) {
      autresRevisions++;
      continue;
    }
    diagrammes.push({ nom: entree.nom, publieLe: datePublication(entree.creeLe), reference: reference.data });
  }
  return { etat: "prete", diagrammes, autresRevisions, suite: recu.suite === true };
}
