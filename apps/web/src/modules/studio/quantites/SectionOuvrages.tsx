/**
 * Section « Ouvrages » des quantités (IP-4a) : repliée, elle dit le nombre d'ouvrages et les superpositions trouvées ;
 * dépliée, un total par classe déclarée. « Objet générique » n'a jamais de total : il est détaillé par type écrit à la
 * main dans la Planche. Rien n'entre dans le total général, rien n'est corrigé.
 */
import { useState } from "react";
import type { GroupeOuvrages, QuantitesOuvrages, StudioSuperposition } from "@parcours/atelier-model";
import { Icon } from "../../../components/Icon";
import { codeClasse, compteOuvrages, compteSuperpositions, libelleClasse, m3, nonEvaluees, seuilsSuperposition } from "../ouvrages/ouvrages-ui";
import "../import/import-planche.css";
import "../ouvrages/ouvrages.css";

const PREMIERES = 3;
const Volume = ({ v, estimes }: { v: number; estimes: number }) => <b data-volume={v}><span translate="no">{m3(v)}</span>{estimes > 0 && <> <span data-estime>(estimé)</span></>}</b>;

function Groupe({ g }: { g: GroupeOuvrages }) {
  return <>
    <li data-studio-ouvrages-classe={g.classe ?? ""} data-nombre={g.nombre}>
      <span><b>{libelleClasse(g.classe)}</b><small>{codeClasse(g.classe) !== null && <><span translate="no">{codeClasse(g.classe)}</span>, </>}<span>{compteOuvrages(g.nombre)}</span>{g.volume !== null && g.estimes > 0 && <><span>, </span><span>{g.estimes > 1 ? `dont ${g.estimes} estimés` : "dont 1 estimé"}</span></>}</small></span>
      {g.volume === null ? <span>sans total<small>types différents</small></span> : <Volume v={g.volume} estimes={g.estimes} />}
    </li>
    {g.volume === null && <>
      {g.types.map((t) => <li key={t.type ?? ""} className="studio-ouvrages-type" data-studio-ouvrages-type={t.type ?? ""} data-nombre={t.nombre}>
        <span>{t.type === null ? "Type non déclaré" : <span translate="no">{t.type}</span>}<small>{compteOuvrages(t.nombre)}</small></span><Volume v={t.volume} estimes={t.estimes} />
      </li>)}
      <li className="studio-ouvrages-type"><small>Types écrits à la main dans la Planche, non interprétés</small></li>
    </>}
  </>;
}

export function SectionOuvrages({ q, surMontrer }: { q: QuantitesOuvrages; surMontrer?: (id: string) => void }) {
  const [toutes, setToutes] = useState(false);
  const n = q.superpositions.length, nom = (id: string) => q.ouvrages.find((o) => o.objetId === id)?.nom ?? id;
  // Les volumes superposés en entier d'abord : ce sont les doublons.
  const rangees = [...q.superpositions].sort((a, b) => Number(b.etendue === "entier") - Number(a.etendue === "entier") || b.volume - a.volume);
  const ligne = (s: StudioSuperposition) => <li key={`${s.a} ${s.b}`} data-studio-superposition={s.etendue} data-volume={s.volume}>
    <span><span translate="no">{nom(s.a)}</span><small><span>{s.etendue === "entier" ? "même volume que" : s.etendue === "inclus" ? "l’un dans l’autre, avec" : "en partie avec"}</span> <span translate="no">{nom(s.b)}</span></small></span>
    <span><b translate="no">{m3(s.volume)}</b>{surMontrer && <button type="button" onClick={() => surMontrer(s.a)} data-studio-superposition-montrer><Icon name="studio-view-3d" size={16} />Montrer</button>}</span>
  </li>;
  return <details className="studio-bilan studio-ouvrages" data-studio-ouvrages={q.ouvrages.length}>
    <summary><Icon name="studio-view-3d" size={20} /><span>Ouvrages<small><span>{q.ouvrages.length > 1 ? `${q.ouvrages.length} volumes, comptés à part` : "1 volume, compté à part"}</span>
      {n > 0 && <><span> · </span><span data-studio-ouvrages-superpositions={n}>{compteSuperpositions(n)}</span></>}{q.nonEvaluees > 0 && <><span> · </span><span>superpositions non évaluées en partie</span></>}</small></span><Icon name="chevron-down" size={18} /></summary>
    <div className="studio-ouvrages-corps">
      <p>Volumes venus de la Planche. Le total général des murs, dalles et poteaux ne les contient pas.</p>
      <ul>{q.groupes.map((g) => <Groupe key={g.classe ?? ""} g={g} />)}</ul>
      {n > 0 ? <h4>{n > 1 ? `${n} superpositions signalées, rien n’est corrigé` : "1 superposition signalée, rien n’est corrigé"}</h4> : q.nonEvaluees === 0 && <p data-studio-superposition-aucune>Aucune superposition entre ouvrages.</p>}
      {n > 0 && <ul>{(toutes ? rangees : rangees.slice(0, PREMIERES)).map(ligne)}</ul>}
      {n > PREMIERES && !toutes && <button type="button" className="studio-ouvrage-bouton" onClick={() => setToutes(true)} data-studio-superpositions-toutes><Icon name="chevron-down" size={16} />{`Voir les ${n} superpositions`}</button>}
      {q.nonEvaluees > 0 && <p role="note" data-studio-superposition-non-evaluees={q.nonEvaluees}>{nonEvaluees(q.nonEvaluees)}</p>}
      <p><small><span>{seuilsSuperposition()}</span> <span>Les murs, dalles et poteaux de Studio ne sont pas comparés.</span></small></p>
    </div>
  </details>;
}
