/**
 * Section « Locaux » des quantités (IP-4b) : repliée, elle dit leur nombre, leur surface et ce qui manque ; dépliée, un
 * total par niveau puis chaque local, sa surface calculée par Studio, sa hauteur et son origine. Un écart avec la surface
 * de la Planche se dit à côté du local. Rien n'entre dans le total général.
 */
import type { StudioDocument, StudioLocalMesure } from "@parcours/atelier-model";
import { Icon } from "../../../components/Icon";
import { NON_EVALUE } from "../quantites/quantites-vue";
import { compteLocaux, ecartM2, m2, metres, ORIGINES_HAUTEUR, parNiveau } from "./locaux-ui";
import "../import/import-planche.css";
import "../ouvrages/ouvrages.css";
import "./locaux.css";

function Local({ l, surMontrer }: { l: StudioLocalMesure; surMontrer?: (id: string) => void }) {
  const nom = <span translate="no">{`${l.numero} ${l.nom}`}</span>;
  return <li data-studio-local={l.objetId} data-surface={l.surface ?? ""}>
    <span>{surMontrer ? <button type="button" className="studio-local-nom" onClick={() => surMontrer(l.objetId)}>{nom}</button> : <b>{nom}</b>}
      <small>{l.usage !== null && <><span translate="no">{l.usage}</span>, </>}{l.hauteur === null ? <span>hauteur non évaluée</span> : <><span>hauteur</span> <span translate="no">{metres(l.hauteur)}</span>, <span>{ORIGINES_HAUTEUR[l.origineHauteur!]}</span></>}</small></span>
    <span>{l.surface === null ? <span data-non-evalue>{NON_EVALUE}</span> : <b translate="no">{m2(l.surface)}</b>}
      {!!l.ecart && <small className="studio-local-ecart" data-studio-local-ecart={l.ecart}><span translate="no">{ecartM2(l.ecart)}</span> <span>par rapport à la Planche</span></small>}</span>
  </li>;
}

export function SectionLocaux({ locaux, niveaux, surMontrer }: { locaux: readonly StudioLocalMesure[]; niveaux: StudioDocument["niveaux"]; surMontrer?: (id: string) => void }) {
  if (!locaux.length) return null;
  const groupes = parNiveau(locaux), surface = groupes.reduce((s, g) => s + g.surface, 0), sansSurface = locaux.filter((l) => l.surface === null).length;
  const sansHauteur = locaux.filter((l) => l.hauteur === null).length, sansUsage = locaux.filter((l) => l.usage === null).length, ecarts = locaux.filter((l) => l.ecart).length;
  return <details className="studio-bilan studio-ouvrages studio-locaux" data-studio-locaux={locaux.length}>
    <summary><Icon name="studio-room" size={20} /><span>Locaux<small><span>{compteLocaux(locaux.length)}</span>, <span translate="no">{m2(surface)}</span>, <span>comptés à part</span>
      {sansHauteur > 0 && <><span> · </span><span>{sansHauteur > 1 ? `${sansHauteur} hauteurs non évaluées` : "1 hauteur non évaluée"}</span></>}
      {ecarts > 0 && <><span> · </span><span>{ecarts > 1 ? `${ecarts} surfaces changées` : "1 surface changée"}</span></>}</small></span><Icon name="chevron-down" size={18} /></summary>
    <div className="studio-ouvrages-corps">
      <p>Pièces venues de la Planche ; surface calculée par Studio, vides déduits. Le total général ne les contient pas.</p>
      {groupes.map((g) => { const n = niveaux?.find((x) => x.id === g.niveauId); return <details key={g.niveauId ?? ""} className="studio-locaux-niveau" data-studio-locaux-niveau={g.niveauId ?? ""}>
        <summary><span>{n ? <b translate="no">{n.nom}</b> : <b>Sans niveau</b>}<small>{compteLocaux(g.locaux.length)}</small></span><b translate="no">{m2(g.surface)}</b><Icon name="chevron-down" size={16} /></summary>
        <ul>{g.locaux.map((l) => <Local key={l.objetId} l={l} {...(surMontrer ? { surMontrer } : {})} />)}</ul>
      </details>; })}
      {sansSurface > 0 && <p role="note">{sansSurface > 1 ? `Total partiel : ${sansSurface} surfaces non évaluées.` : "Total partiel : 1 surface non évaluée."}</p>}
      {sansUsage > 0 && <p><small>{sansUsage > 1 ? `Usage non déclaré dans la Planche pour ${sansUsage} locaux.` : "Usage non déclaré dans la Planche pour 1 local."}</small></p>}
    </div>
  </details>;
}
