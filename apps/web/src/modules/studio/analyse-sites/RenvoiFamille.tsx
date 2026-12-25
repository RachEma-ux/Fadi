import { Link } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { MESSAGES_RENVOIS as M } from "./messages-renvois";
import { adresseAnalyse, type Onglet } from "./navigation";

const renvois: Record<number, { titre: string; texte: string; liens: readonly (readonly [Onglet, string])[] }> = {
  13: { titre: M.harmonieTitre, texte: M.harmonieTexte, liens: [["comparer", M.ouvrirComparer]] },
  14: { titre: M.comparaisonTitre, texte: M.comparaisonTexte, liens: [["comparer", M.ouvrirComparer]] },
  15: { titre: M.syntheseTitre, texte: M.syntheseTexte, liens: [["presenter", M.ouvrirPresenter], ["livrer", M.ouvrirLivrer]] },
};

/** Familles 14 à 16 : leur travail se fait dans un autre onglet ; Analyser y conduit et ne calcule rien. */
export function RenvoiFamille({ famille }: { famille: number }) {
  const renvoi = renvois[famille];
  if (!renvoi) return null;
  return (
    <article className="as-renvoi" data-analyser-renvoi="">
      <h3>{renvoi.titre}</h3>
      <p>{renvoi.texte}</p>
      <p className="as-renvoi-liens">
        {renvoi.liens.map(([onglet, libelle]) => (
          <Link key={onglet} to={adresseAnalyse(onglet)}><Icon name="arrow-right" size={16} />{libelle}</Link>
        ))}
      </p>
    </article>
  );
}
