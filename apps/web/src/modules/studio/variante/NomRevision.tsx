/**
 * Une révision se dit par son rang dans l'historique de la variante et par sa date (« 12 · 22 déc. 2026, 16:50 »), jamais
 * par son identifiant : l'empreinte reste en infobulle, pour un rapprochement. Le rang n'est pas enregistré, il se compte
 * dans l'historique complet que rend le serveur (de la plus récente à la plus ancienne). Historique illisible : l'empreinte.
 */
import { createContext, useContext, useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { api, type StudioRevisionSummary } from "../../../lib/api";
import { LOCALE } from "../../../lib/i18n";
import { refused } from "./etat-variante";

export function dateRevision(iso: string): string {
  const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" });
}

/** Rang de la révision (1 : la première de la variante) ; `null` : elle n'est pas dans cet historique. */
export function rangRevision(revisions: readonly Pick<StudioRevisionSummary, "id">[], id: string): number | null {
  const i = revisions.findIndex((r) => r.id === id);
  return i < 0 ? null : revisions.length - i;
}

type RevisionLue = Pick<StudioRevisionSummary, "id" | "createdAt">;
/** « 12 · 22 déc. 2026, 16:50 » si l'un des historiques connaît la révision ; « … » tant qu'on les lit ou relit ; sinon la fin de son identifiant. */
export function nommerRevision(historiques: readonly (readonly RevisionLue[])[], id: string, enLecture = false): string {
  for (const h of historiques) { const rang = rangRevision(h, id); if (rang !== null) return `${rang} · ${dateRevision(h[h.length - rang]!.createdAt)}`; }
  return enLecture ? "…" : id.slice(-8);
}
export type NommeRevision = (id: string) => string;
const demande = (projectId: string, studyId: string, variantId: string) => ({ queryKey: ["studio-revisions", projectId, studyId, variantId], queryFn: () => api.studioRevisions(projectId, studyId, variantId), staleTime: 30_000, retry: (n: number, e: Error) => !refused(e) && n < 1, enabled: !!projectId });

/** Nomme les révisions de plusieurs variantes d'une étude dans un texte ; l'identifiant entier va en infobulle. */
export function useNomsRevisions(projectId: string, studyId: string, variantIds: readonly (string | null | undefined)[]): NommeRevision {
  const lues = useQueries({ queries: [...new Set(variantIds.filter((v): v is string => !!v))].map((v) => demande(projectId, studyId, v)) });
  const enLecture = lues.some((l) => l.isFetching), version = `${lues.map((l) => l.dataUpdatedAt).join(" ")} ${enLecture}`;
  return useMemo(() => { const historiques = lues.flatMap((l) => (l.data ? [l.data.revisions] : [])); return (id: string) => nommerRevision(historiques, id, enLecture); }, [version]);
}

/** Nom des révisions à portée d'un écran : l'écran lit les historiques une fois, ses boîtes et ses vues s'en servent. */
export const NomsRevisions = createContext<NommeRevision>((id) => id.slice(-8));
export const useNommeRevision = (): NommeRevision => useContext(NomsRevisions);

export function NomRevision({ projectId, studyId, variantId, id }: { projectId: string; studyId: string; variantId: string; id: string }) {
  const lues = useQuery(demande(projectId, studyId, variantId));
  const revisions = lues.data?.revisions ?? [], rang = rangRevision(revisions, id);
  const texte = rang !== null ? `${rang} · ${dateRevision(revisions[revisions.length - rang]!.createdAt)}` : lues.isPending && projectId ? "…" : id.slice(-8);
  return <span translate="no" title={id} data-studio-nom-revision={rang ?? ""}>{texte}</span>;
}
