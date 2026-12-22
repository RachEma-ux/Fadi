/**
 * Une révision se dit par son rang dans l'historique de la variante et par sa date (« 12 · 22 déc. 2026, 16:50 »), jamais
 * par son identifiant : l'empreinte reste en infobulle, pour un rapprochement. Le rang n'est pas enregistré, il se compte
 * dans l'historique complet que rend le serveur (de la plus récente à la plus ancienne). Historique illisible : l'empreinte.
 */
import { useQuery } from "@tanstack/react-query";
import { api, type StudioRevisionSummary } from "../../../lib/api";
import { LOCALE } from "../../../lib/i18n";
import { refused } from "./etat-variante";

export function dateRevision(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" });
}

/** Rang de la révision (1 : la première de la variante) ; `null` : elle n'est pas dans cet historique. */
export function rangRevision(revisions: readonly Pick<StudioRevisionSummary, "id">[], id: string): number | null {
  const i = revisions.findIndex((r) => r.id === id);
  return i < 0 ? null : revisions.length - i;
}

export function NomRevision({ projectId, studyId, variantId, id }: { projectId: string; studyId: string; variantId: string; id: string }) {
  const lues = useQuery({ queryKey: ["studio-revisions", projectId, studyId, variantId], queryFn: () => api.studioRevisions(projectId, studyId, variantId), staleTime: 30_000, retry: (n, e) => !refused(e) && n < 1, enabled: !!projectId });
  const revisions = lues.data?.revisions ?? [], rang = rangRevision(revisions, id);
  const texte = rang !== null ? `${rang} · ${dateRevision(revisions[revisions.length - rang]!.createdAt)}` : lues.isPending && projectId ? "…" : id.slice(-8);
  return <span translate="no" title={id} data-studio-nom-revision={rang ?? ""}>{texte}</span>;
}
