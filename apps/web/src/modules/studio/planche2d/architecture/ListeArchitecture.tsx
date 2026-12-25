/**
 * Liste des objets d'architecture du dessin, sous « Propriétés » : une seule section, pliée d'office et résumée en une
 * ligne, puis un groupe pliable par nature. Un bâtiment importé en compte plusieurs centaines ; rien ne se déroule sans
 * un geste. Une nature absente du dessin n'est pas annoncée. Un ouvrage se montre en 3D, avec sa fiche.
 */
import type { StudioDocument } from "@parcours/atelier-model";
import { Icon } from "../../../../components/Icon";
import { NomObjet } from "../../NomObjet";
import type { NomsObjets } from "../../noms-objets";
import { decompteGroupe, groupesArchitecture } from "./groupes-architecture";
import "../../ouvrages/ouvrages.css";

export function ListeArchitecture({ doc, noms, selection, surSelection, surOuvrage }: { doc: StudioDocument; noms: NomsObjets; selection: string | null; surSelection: (id: string | null) => void; surOuvrage: (id: string) => void }) {
  const groupes = groupesArchitecture(doc);
  if (!groupes.length) return null;
  const n = groupes.reduce((s, g) => s + g.objets.length, 0);
  return <details className="studio-repli studio-architecture-liste" data-studio-architecture-liste={n}>
    <summary><Icon name="studio-architecture-edit" size={18} /><span><span>Objets d’architecture</span><small>{groupes.map((g, i) => <span key={g.nature}>{i > 0 ? " · " : ""}<span>{decompteGroupe(g)}</span></span>)}</small></span><Icon name="chevron-down" size={18} /></summary>
    {groupes.map((g) => <details key={g.nature} className="studio-repli" data-studio-architecture-groupe={g.nature}>
      <summary><Icon name={g.icone} size={18} /><span><span>{g.titre}</span><small>{decompteGroupe(g)}</small></span><Icon name="chevron-down" size={18} /></summary>
      <ul>{g.objets.map((x) => <li key={x.id}>
        <button type="button" aria-pressed={x.id === selection} onClick={() => g.nature === "ouvrage" ? surOuvrage(x.id) : surSelection(x.id === selection ? null : x.id)} data-studio-architecture-choisir={x.id} data-studio-type={x.type}>
          <Icon name={g.icone} size={16} /> <NomObjet noms={noms} id={x.id} />
        </button>
      </li>)}</ul>
    </details>)}
  </details>;
}
