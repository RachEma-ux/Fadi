/**
 * Fiche d'un ouvrage choisi dans la vue 3D (IP-4a) : son nom, sa classe et son type tels que la Planche les déclare, son
 * niveau, son volume mesuré, et ce qui l'occupe déjà. Sa forme se modifie dans la Planche, puis « Mettre à jour ».
 */
import { useMemo } from "react";
import { studioQuantitesOuvrages, type StudioCommand, type StudioDocument } from "@parcours/atelier-model";
import { Icon } from "../../../components/Icon";
import { etendueVue, libelleClasse, m3, nonEvaluees, superpositionsDe } from "./ouvrages-ui";
import "./ouvrages.css";

export function PanneauOuvrage({ doc, id, modifiable, surCommandes, surMontrer }: {
  doc: StudioDocument;
  id: string;
  modifiable: boolean;
  surCommandes: (cs: StudioCommand[]) => boolean;
  /** Montre et choisit un autre ouvrage ; `null` : plus de sélection. */
  surMontrer: (id: string | null) => void;
}) {
  const q = useMemo(() => studioQuantitesOuvrages({ subdivisions: doc.subdivisions ?? [] }), [doc.subdivisions]);
  const o = q?.ouvrages.find((x) => x.objetId === id);
  if (!q || !o) return null;
  const niveau = doc.niveaux?.find((n) => n.id === o.niveauId), liens = superpositionsDe(q, id);
  return <section className="studio-ouvrage" aria-labelledby="studio-ouvrage-titre" data-studio-ouvrage={id}>
    <h3 id="studio-ouvrage-titre"><Icon name="studio-view-3d" size={18} />Ouvrage</h3>
    <p className="studio-ouvrage-classe" data-studio-ouvrage-classe={o.classe ?? ""}>{libelleClasse(o.classe)}</p>
    {liens.map(({ autre, s }) => {
      const x = q.ouvrages.find((y) => y.objetId === autre)!;
      return <div key={autre} className="studio-import-message" role="note" data-studio-ouvrage-superposition={s.etendue}><Icon name="studio-copy" size={20} />
        <div><p><b>{etendueVue(s, o.volume, x.volume)}</b> <span translate="no">{`« ${x.nom} »`}</span>. <span translate="no">{m3(s.volume)}</span> <span>comptés deux fois.</span></p>
          <button type="button" onClick={() => surMontrer(autre)} data-studio-ouvrage-montrer><Icon name="studio-view-3d" size={16} />Montrer l’autre ouvrage</button></div></div>;
    })}
    <dl>
      <dt>Nom dans la Planche</dt><dd translate="no">{o.nom}</dd>
      {o.type !== null && <><dt>Type déclaré</dt><dd translate="no">{o.type}</dd></>}
      <dt>Niveau</dt><dd>{niveau ? <span translate="no">{niveau.nom}</span> : "Non évalué"}</dd>
      <dt>Volume mesuré</dt><dd data-studio-ouvrage-volume={o.volume}><span translate="no">{m3(o.volume)}</span>{o.estime && <> <span>(estimé)</span></>}</dd>
      <dt>Dans les quantités</dt><dd>À part, sous « Ouvrages »</dd>
    </dl>
    {q.nonEvaluees > 0 && <p>{nonEvaluees(q.nonEvaluees)}</p>}
    <p>Volume exact copié de la Planche. Sa forme se modifie dans la Planche, puis « Mettre à jour ».</p>
    <button type="button" className="studio-ouvrage-bouton" disabled={!modifiable} data-studio-ouvrage-supprimer
      onClick={() => { if (surCommandes([{ toolId: "studio.solide.supprimer", params: { ids: [id] } }])) surMontrer(null); }}><Icon name="studio-delete" size={18} />Supprimer</button>
  </section>;
}
