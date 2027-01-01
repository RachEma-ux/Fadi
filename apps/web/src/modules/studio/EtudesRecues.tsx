/**
 * Études de site reçues par les dessins et les dossiers d'une étude Studio, pour consultation ; `dossier` ne garde que celles
 * de ce dossier. La section n'existe que si une remise a été
 * faite. Le serveur ne rend le nom et la question qu'à qui peut exporter les données du projet, et le lien qu'à l'auteur.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { apiRequest } from "../../lib/api";
import { instantEnvoi } from "./analyse-sites/instant-envoi";
import { adresseAnalyse, PARAMETRE_ETUDE } from "./analyse-sites/navigation";

interface EtudeRecue {
  id: string; revision: number; recueLe: string; retireeLe: string | null; variante: string | null; dossier: string | null; dossierTitre: string | null;
  nommee: boolean; nom: string | null; question: string | null; suspendue: boolean; auteur: boolean; etude: string | null;
}

export function EtudesRecues({ projectId, studyId, dossier }: { projectId: string; studyId: string; dossier?: string }) {
  const lecture = useQuery({
    queryKey: ["studio-etudes-recues", projectId, studyId], staleTime: 0,
    queryFn: ({ signal }) => apiRequest<{ recues: EtudeRecue[] }>(`/projects/${encodeURIComponent(projectId)}/etudes-recues/${encodeURIComponent(studyId)}`, { cache: "no-store", signal }),
  });
  if (lecture.isError) return <p role="alert">Études de site reçues : lecture impossible. <button type="button" onClick={() => void lecture.refetch()}>Réessayer</button></p>;
  const recues = (lecture.data?.recues ?? []).filter((r) => dossier === undefined || r.dossier === dossier);
  if (recues.length === 0) return null;
  // Sur la page de l'étude, une section ; dans la fiche d'un dossier, un titre du même rang que « Modifier le dossier ».
  const Titre = dossier === undefined ? "h2" : "h4";
  return (
    <section className="studio-publications" data-studio-etudes-recues>
      <Titre>Études de site reçues</Titre>
      <p className="studio-publications-sub">À consulter seulement : elles ne changent ni le dessin ni le dossier.</p>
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
        <dt>{r.dossier === null ? "Reçue par le dessin" : "Reçue par le dossier"}</dt><dd translate="no">{r.dossierTitre ?? r.variante}</dd>
        <dt>Reçue le</dt><dd>{instantEnvoi(r.recueLe)}</dd>
        {retiree && <><dt>Retirée le</dt><dd>{instantEnvoi(r.retireeLe!)}</dd></>}
      </dl>
      {r.etude !== null ? <p><Link to={`${adresseAnalyse("cadrer")}&${new URLSearchParams({ [PARAMETRE_ETUDE]: r.etude })}`}>Ouvrir l’étude</Link></p>
        : retiree ? null
        : <p className="studio-publications-sub">{r.suspendue ? "Une source n’autorise plus la consultation ou l’export : le reçu reste, son lien est fermé."
          : !r.nommee ? "Son nom et sa question se lisent avec le droit d’export du projet."
          : r.auteur ? "Cette étude est archivée : rien ne s’ouvre." : "Seul l’auteur de l’étude peut l’ouvrir."}</p>}
    </li>
  );
}
