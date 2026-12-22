import { CALQUES_MINIMUM, type CalqueADecouper, type PreparationVue3D } from "../../etat/preparer-vue-3d";
import { IconeTabler } from "../IconeTabler";
import { MESSAGES_PREPARATION as texte } from "./messages";
import { SectionPliable, type SectionsOuvertes } from "./SectionPliable";

/** Axonométrie demandée sans découpage enregistré : ce qui manque, ce que le geste enregistre, et le geste (GDE-L06). */
export function PreparerVue3D({ calques, nomDe, nomCarte, superposition, fige, occupe, preparation, sections, preparer, ouvrirCalques }: {
  calques: readonly CalqueADecouper[]; nomDe(id: string): string; nomCarte: string;
  superposition: boolean; fige: boolean; occupe: boolean; preparation: PreparationVue3D | undefined;
  sections: SectionsOuvertes; preparer(): void; ouvrirCalques(): void;
}) {
  const prets = calques.filter(c => !c.motif).length, insuffisant = calques.length < CALQUES_MINIMUM, bloque = insuffisant || prets < calques.length;
  if (fige) return <section className="gd-preparer-3d" data-gd-preparer-3d="fige"><p role="status">{texte.fige}</p></section>;
  const calcul = preparation?.etat === "calcul";
  const essai = preparation && !calcul ? preparation : undefined;
  const incertaine = essai?.etat === "echec" ? essai.incertaine : undefined;
  const reprise = essai?.etat === "echec" || essai?.etat === "inconnu";
  return <section className="gd-preparer-3d" aria-label={texte.titre} aria-busy={calcul} data-gd-preparer-3d={bloque ? "bloque" : "pret"}>
    <h4>{texte.titre}</h4>
    {bloque ? <p>{insuffisant ? texte.insuffisant : texte.blocage}</p> : <>
      <p>{texte.annonce}</p>
      <p><span>{texte.carte}</span> <q translate="no">{nomCarte}</q></p>
      {superposition && <p>{texte.superposition}</p>}
    </>}
    <SectionPliable nom="calques-a-decouper" sections={sections} avant={<IconeTabler nom="stack-2" />} titre={texte.aDecouper}
      resume={`${prets} ${prets > 1 ? "prêts" : "prêt"} sur ${calques.length}`}>
      <ul>{calques.map(c => <li key={c.coucheId}><span translate="no">{nomDe(c.coucheId)}</span>
        {c.motif && <span className="gd-discret">{texte.calques[c.motif]}</span>}</li>)}</ul>
    </SectionPliable>
    {essai?.etat === "inconnu" && <p role="alert">{texte.inconnu}</p>}
    {essai && essai.etat !== "inconnu" && <div role="alert">
      {essai.etat === "echec" && <p>{texte.echecs[essai.motif]}</p>}
      <p>{essai.carte || incertaine ? texte.inchange : texte.rien}</p>
      {incertaine && <p><span>{texte.carteIncertaine}</span> <q translate="no">{incertaine}</q></p>}
      {essai.carte && <p><span>{texte.carteGardee}</span> <q translate="no">{essai.carte}</q></p>}
    </div>}
    {calcul && <p role="status">{texte.calcul}</p>}
    <div className="gd-diagramme-actions">
      {bloque && <button type="button" onClick={ouvrirCalques}><IconeTabler nom="stack-2" /> {texte.ouvrirCalques}</button>}
      <button type="button" className="gd-preparer-3d-geste" disabled={occupe || bloque} onClick={preparer}>
        <IconeTabler nom={reprise ? "rotate-clockwise" : "stack-2"} /> {reprise ? texte.reessayer : texte.preparer}</button>
    </div>
  </section>;
}
