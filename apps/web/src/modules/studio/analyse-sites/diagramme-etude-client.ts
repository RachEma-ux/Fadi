// Diagrammes GeoData publiés pour Présenter › Vues (GDE-L12b). Lecture seule : la liste vient de
// GET /geodata/api/diagrammes/publies (L12b-0), le rendu de l'entrée publique GeoData (D6). Aucun calcul.
import {
  ReferenceDiagrammeEtudeSchema, type ReferenceDiagrammeEtude, type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { apiRequest } from "../../../lib/api";

/** Vue de Présenter où le diagramme publié est rendu. */
export const VUE_DIAGRAMME = "Plan 2D";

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
  | { etat: "prete"; diagrammes: DiagrammePublie[]; autresRevisions: number; suite: boolean; /** Publications que le serveur ne sait plus relire. */ illisibles: number };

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

/**
 * Le diagramme choisi n'est rendu, ni cité au Récit, que pour la zone qu'il porte : après un changement de zone
 * (ou sans zone retenue), il redevient indisponible, motif « zone », jusqu'au retour de sa zone ou à son retrait.
 */
export const diagrammeDeLaZone = (choisi: ReferenceDiagrammeEtude | null | undefined, zone: ZoneRetenue | null) =>
  !!choisi && !!zone && choisi.zone.id === zone.id && choisi.zone.revision === zone.revision;

/** X-278 : pourquoi le diagramme choisi n'est plus de la zone retenue ; null s'il l'est encore. */
export function ecartDeZone(choisi: ReferenceDiagrammeEtude, zone: ZoneRetenue | null): "aucuneZone" | "autreZone" | "zone" | null {
  if (!zone) return "aucuneZone";
  if (choisi.zone.id !== zone.id) return "autreZone";
  return choisi.zone.revision === zone.revision ? null : "zone";
}

export interface VueChoisie {
  vue: string;
  /** Vue de l'auteur avant qu'un diagramme ne la porte sur Plan 2D ; null sans diagramme choisi. */
  avant: string | null;
}

/**
 * Choisir un diagramme porte la vue sur Plan 2D en retenant celle de l'auteur ; le retirer la rend, sauf si
 * l'auteur a lui-même changé de vue entre-temps : sa vue la plus récente est gardée.
 */
export function vueApresChoix(courante: VueChoisie, reference: ReferenceDiagrammeEtude | undefined): VueChoisie {
  if (reference) return { vue: VUE_DIAGRAMME, avant: courante.avant ?? courante.vue };
  if (courante.avant !== null && courante.vue === VUE_DIAGRAMME) return { vue: courante.avant, avant: null };
  return { vue: courante.vue, avant: null };
}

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
  const recu = corps as { publies?: unknown; suite?: unknown; indisponibles?: { nombre?: unknown } | null } | null;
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
  const illisibles = Number(recu.indisponibles?.nombre);
  return { etat: "prete", diagrammes, autresRevisions, suite: recu.suite === true,
    illisibles: Number.isSafeInteger(illisibles) && illisibles > 0 ? illisibles : 0 };
}
