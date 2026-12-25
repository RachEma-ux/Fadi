/**
 * Études de site reçues par les dessins d'une étude Studio, pour consultation. La section n'existe que si une remise a été
 * faite. Le serveur ne rend le nom et la question qu'à qui peut exporter les données du projet, et le lien qu'à l'auteur.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { apiRequest } from "../../lib/api";
import { instantEnvoi } from "./analyse-sites/envoi-mesures";
import { adresseAnalyse, PARAMETRE_ETUDE } from "./analyse-sites/navigation";

interface EtudeRecue {
  id: string; revision: number; recueLe: string; retireeLe: string | null; variante: string | null;
  nommee: boolean; nom: string | null; question: string | null; suspendue: boolean; auteur: boolean; etude: string | null;
}

export function EtudesRecues({ projectId, studyId }: { projectId: string; studyId: string }) {
  const lecture = useQuery({
    queryKey: ["studio-etudes-recues", projectId, studyId], staleTime: 0,
    queryFn: ({ signal }) => apiRequest<{ recues: EtudeRecue[] }>(`/projects/${encodeURIComponent(projectId)}/etudes-recues/${encodeURIComponent(studyId)}`, { cache: "no-store", signal }),
  });
  if (lecture.isError) return <p role="alert">Études de site reçues : lecture impossible. <button type="button" onClick={() => void lecture.refetch()}>Réessayer</button></p>;
  const recues = lecture.data?.recues ?? [];
  if (recues.length === 0) return null;
  return (
    <section className="studio-publications" data-studio-etudes-recues>
      <h2>Études de site reçues</h2>
      <p className="studio-publications-sub">À consulter seulement : elles ne changent rien au dessin.</p>
      <ul className="studio-publications-liste">{recues.map((r) => <Recue key={r.id} recue={r} />)}</ul>
    </section>
  );
}

function Recue({ recue: r }: { recue: EtudeRecue }) {
  const retiree = r.retireeLe !== null;
  return (
    <li className="studio-publication" data-studio-etude-recue={retiree ? "retiree" : r.suspendue ? "suspendue" : "vivante"} data-nommee={r.nommee}>
      <div className="studio-publication-tete">
        <strong>{r.nommee ? <span translate="no">{r.nom}</span> : "Une étude de site a été reçue"}</strong>
        <span className="studio-publication-statut">{`Révision ${r.revision}`}</span>
        {retiree ? <span className="studio-publication-perimee">Retirée par l’auteur</span> : r.suspendue && <span className="studio-publication-perimee">Suspendue</span>}
      </div>
      <dl className="studio-publication-faits">
        {r.nommee && r.question && <><dt>Question</dt><dd translate="no">{r.question}</dd></>}
        <dt>Reçue par</dt><dd translate="no">{r.variante}</dd>
        <dt>Reçue le</dt><dd>{instantEnvoi(r.recueLe)}</dd>
        {retiree && <><dt>Retirée le</dt><dd>{instantEnvoi(r.retireeLe!)}</dd></>}
      </dl>
      {r.etude !== null ? <p><Link to={`${adresseAnalyse("cadrer")}&${new URLSearchParams({ [PARAMETRE_ETUDE]: r.etude })}`}>Ouvrir l’étude</Link></p>
        : retiree ? null
        : <p className="studio-publications-sub">{r.suspendue ? "Une source n’autorise plus la consultation ou l’export : le reçu reste, son lien est fermé."
          : !r.nommee ? "Son nom et sa question se lisent avec le droit d’export du projet."
          : r.auteur ? "Cette étude est archivée : rien ne s’ouvre." : "Seul l’auteur de l’étude peut l’ouvrir."}</p>}
    </li>
  );
}
