/**
 * Fiche d'un ouvrage choisi dans la vue 3D (IP-4a) : son nom, sa classe et son type tels que la Planche les déclare, son
 * niveau, son volume mesuré, et ce qui l'occupe déjà. Sa forme se modifie dans la Planche, puis « Mettre à jour ».
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import { studioQuantitesOuvrages, type StudioCommand, type StudioDocument } from "@parcours/atelier-model";
import { Icon } from "../../../components/Icon";
import { CLASSE_LUE, codeClasse, entreGuillemets, etendueVue, libelleClasse, m3, nonEvaluees, superpositionsDe } from "./ouvrages-ui";
import "./ouvrages.css";

export function PanneauOuvrage({ doc, id, affiche, modifiable, surCommandes, surMontrer }: {
  doc: StudioDocument;
  id: string;
  /** Le domaine de la fiche est à l'écran : il reste monté, masqué, quand un autre est affiché. */
  affiche: boolean;
  modifiable: boolean;
  surCommandes: (cs: StudioCommand[]) => boolean;
  /** Montre et choisit un autre ouvrage ; `null` : plus de sélection. */
  surMontrer: (id: string | null) => void;
}) {
  const q = useMemo(() => studioQuantitesOuvrages({ subdivisions: doc.subdivisions ?? [] }), [doc.subdivisions]);
  const o = q?.ouvrages.find((x) => x.objetId === id), fiche = useRef<HTMLElement>(null);
  // La fiche d'un autre ouvrage s'ouvre par son début : le panneau garde sinon le défilement de ce qu'il montrait avant.
  useLayoutEffect(() => {
    if (!affiche) return;
    const e = fiche.current;
    let p = e?.parentElement ?? null;
    while (p && !(p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
    if (e && p && p !== document.documentElement && p !== document.body) p.scrollTop += e.getBoundingClientRect().top - p.getBoundingClientRect().top - 8;
  }, [id, affiche]);
  if (!q || !o) return null;
  const niveau = doc.niveaux?.find((n) => n.id === o.niveauId), liens = superpositionsDe(q, id);
  return <section ref={fiche} className="studio-ouvrage" aria-labelledby="studio-ouvrage-titre" data-studio-ouvrage={id}>
    <h3 id="studio-ouvrage-titre"><Icon name="studio-view-3d" size={18} />Ouvrage</h3>
    <p className="studio-ouvrage-classe" data-studio-ouvrage-classe={o.classe ?? ""}>{libelleClasse(o.classe)}{o.origineClasse && <>, <span data-studio-ouvrage-origine-classe>{CLASSE_LUE}</span></>}</p>
    {liens.map(({ autre, s }) => {
      const x = q.ouvrages.find((y) => y.objetId === autre)!;
      return <div key={autre} className="studio-import-message" role="note" data-studio-ouvrage-superposition={s.etendue}><Icon name="studio-copy" size={20} />
        <div><p><b>{etendueVue(s, o.volume, x.volume)}</b> <span translate="no">{entreGuillemets(x.nom)}</span>. <span translate="no">{m3(s.volume)}</span> <span>comptés deux fois.</span></p>
          <button type="button" onClick={() => surMontrer(autre)} data-studio-ouvrage-montrer><Icon name="studio-view-3d" size={16} />Montrer l’autre ouvrage</button></div></div>;
    })}
    <dl>
      <dt>Nom dans la Planche</dt><dd translate="no">{o.nom}</dd>
      {o.type !== null && <><dt>Type déclaré</dt><dd translate="no">{o.type}</dd></>}
      {codeClasse(o.classe) !== null && <><dt>Code de la classe</dt><dd translate="no" data-studio-ouvrage-code>{codeClasse(o.classe)}</dd></>}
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
