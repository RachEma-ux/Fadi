/**
 * « Déjà dans ce projet » (lot IP-3b) : variantes modifiables du projet qui portent déjà la Planche envoyée vers Studio, la
 * plus récemment modifiée d'abord. Mettre à jour passe par la variante et sa comparaison (IP-2) ; une copie à jour reste
 * montrée, pour ne pas créer la même étude deux fois. Rien ne s'affiche sans copie.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { NOMBRES } from "../../../lib/i18n";
import { cheminVarianteStudio } from "../routes-studio";
import { nomVariante } from "../variante/nom-variante";
import { copiesMontrees, dateCourte, lireCopies, type CopieDePlanche } from "./planche-client";

const ETATS: Record<CopieDePlanche["etat"], { texte: string; action: string }> = {
  "a-jour": { texte: "À jour", action: "Ouvrir" }, ancienne: { texte: "La Planche a changé depuis", action: "Mettre à jour" }, "a-ameliorer": { texte: "Angles des murs à mieux dessiner", action: "Mettre à jour" }, interrompue: { texte: "Import interrompu", action: "Terminer l’import" },
  independante: { texte: "Copie indépendante, ne suit plus la Planche", action: "Ouvrir" },
};

/** Une copie à jour, ou devenue indépendante, s'ouvre sans comparaison. */
const suitLaPlanche = (c: CopieDePlanche) => c.etat === "ancienne" || c.etat === "a-ameliorer" || c.etat === "interrompue";

/** Lecture partagée par la liste et par le formulaire, qui n'ouvre l'import d'office que sans copie. */
export const useCopiesPlanche = (projectId: string, planche: string | undefined) => useQuery({
  queryKey: ["studio-planche-copies", planche, projectId], queryFn: () => lireCopies(planche!, projectId), enabled: !!planche, staleTime: 0, gcTime: 0, retry: 1, refetchOnMount: "always",
});

export function CopiesPlanche({ projectId, planche }: { projectId: string; planche: string }) {
  const q = useCopiesPlanche(projectId, planche);
  const [toutes, setToutes] = useState(false);
  if (q.isPending) return <p role="status">Recherche des études qui contiennent déjà cette Planche…</p>;
  if (q.isError) return <p role="alert" data-studio-copies-erreur><span>Les études qui contiennent déjà cette Planche n’ont pas pu être lues.</span> <button type="button" onClick={() => void q.refetch()}>Réessayer</button></p>;
  const { visibles, reste } = copiesMontrees(q.data.copies, toutes);
  if (!visibles.length) return null;
  const premiere = visibles.find(suitLaPlanche);
  return (
    <section className="studio-lanceur-section" aria-labelledby="studio-copies-titre" data-studio-copies={q.data.copies.length}>
      <h2 id="studio-copies-titre">Déjà dans ce projet</h2>
      <ul className="studio-copies">{visibles.map((c) => {
        const vers = cheminVarianteStudio(projectId, c.etude.id, c.variante.id, null, suitLaPlanche(c) ? { maj: planche } : {});
        return <li key={c.variante.id} data-studio-copie={c.variante.id} data-studio-copie-etat={c.etat}>
          <span><b translate="no">{c.etude.nom}</b> <span translate="no">{nomVariante({ id: c.variante.id, name: c.variante.nom }, c.etude.varianteInitialeId)}</span>
            <small>{c.copieLe && <><span>copie du</span> <span translate="no">{dateCourte(c.copieLe)}</span>{" · "}</>}<span>{ETATS[c.etat].texte}</span></small></span>
          <Link to={vers} className={c === premiere ? "studio-bouton-principal" : "studio-bouton-lien"} data-studio-copie-ouvrir>{suitLaPlanche(c) && <Icon name="studio-planche-maj" size={18} />}{ETATS[c.etat].action}</Link>
        </li>;
      })}</ul>
      {reste > 0 && <button type="button" onClick={() => setToutes(true)} data-studio-copies-autres>{`Voir les autres (${reste.toLocaleString(NOMBRES)})`}</button>}
    </section>
  );
}
