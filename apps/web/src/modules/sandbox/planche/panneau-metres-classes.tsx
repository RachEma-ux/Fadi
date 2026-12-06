import { useEffect, useMemo, useState } from "react";
import {
  CHAMPS_METRE_CLASSE, GENRES_METRE_CLASSE, UNITES_METRE_CLASSE, LIMITES_METRE_CLASSE, configMetreClasse,
  estConfigurationMetreClasse, tableauMetreClasse, csvMetreClasse, formatQuantiteMetreClasse,
  type AttributionMetreClasse, type CategorieMetreClasse, type ChampMetreClasse, type ConfigurationMetreClasse,
  type Modele, type RegleMetreClasse, type UniteMetreClasse,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import type { InventaireVisible } from "./panneau-nomenclatures";

export type CouleursMetreClasse = readonly { readonly face?: string; readonly occurrence?: string; readonly couleur: string }[];
type BrouillonCategorie = Omit<CategorieMetreClasse,"id"> & { readonly id?: string };
type BrouillonRegle = Omit<RegleMetreClasse,"id"> & { readonly id?: string };
const videCategorie: BrouillonCategorie = { lot:"",code:"",libelle:"",unite:"u",couleur:"#237c82" };
const videRegle: BrouillonRegle = { champ:"nom",valeur:"",categorie:"" };
const ch = (v:number|null) => v === null ? t("planche.f11.classe.non-mesurable") : formatQuantiteMetreClasse.format(v);
const nb = (v:number) => ({ nombre:String(v) });
function ListeMetreClasse({libelle, objets, rendre, ouverte=false}:{
  libelle:string; objets:readonly AttributionMetreClasse[]; rendre:(o:AttributionMetreClasse)=>React.ReactNode; ouverte?:boolean;
}) {
  const [ouvert,setOuvert]=useState(ouverte), [maximum,setMaximum]=useState(50);
  return <details open={ouvert} onToggle={ev=>setOuvert(ev.currentTarget.open)}>
    <summary>{libelle}</summary>
    {ouvert && <><ul>{objets.slice(0,maximum).map(rendre)}</ul>
      {objets.length>maximum && <button type="button" onClick={()=>setMaximum(x=>x+50)}>{t("planche.f11.classe.plus-objets")}</button>}</>}
  </details>;
}
export function PanneauMetresClasses({modele,portee,selection,chemin,lecture,visible,onPortee,onModifier,onMontrer,onCouleurs,onExporter}: {
  readonly modele:Modele; readonly portee:"tout"|"selection"; readonly selection:readonly string[]; readonly chemin:readonly string[];
  readonly lecture:boolean; readonly visible?:InventaireVisible|undefined; readonly onPortee:(v:"tout"|"selection")=>void;
  readonly onModifier:(c:ConfigurationMetreClasse)=>boolean;
  readonly onMontrer:(faces?:readonly string[],occurrences?:readonly string[])=>void;
  readonly onCouleurs:(couleurs?:CouleursMetreClasse)=>void; readonly onExporter:(csv:string)=>void;
}) {
  const [categorie, setCategorie] = useState<BrouillonCategorie>(videCategorie);
  const [regle,setRegle] = useState<BrouillonRegle>(videRegle);
  const [erreur,setErreur] = useState(false);
  const [couleurs, setCouleurs] = useState(false);
  const [visibles, setVisibles] = useState(false);
  const [surbrillance,setSurbrillance] = useState<string|null>(null);
  const c=configMetreClasse(modele);
  const tableau=useMemo(()=>tableauMetreClasse(modele,{portee:portee==="tout"?{portee}:{portee,ids:selection,chemin},
    ...(visibles&&visible?{visible}:{})}),[modele,portee,selection,chemin,visibles,visible]);
  useEffect(() => {
    onCouleurs(couleurs ? tableau.lignes.flatMap(l=>l.objets.filter(o=>o.objet.couleurPossible!==false).map(o=>({...o.objet.cible,couleur:l.categorie.couleur}))) : undefined);
    return () => onCouleurs();
  },[couleurs,onCouleurs,tableau]);
  useEffect(()=>{setSurbrillance(null);onMontrer();return ()=>onMontrer();},[modele,portee,selection,chemin,visibles,onMontrer]);
  function modifier(x:ConfigurationMetreClasse) {
    if (lecture) return false;
    const ok = estConfigurationMetreClasse(x) && onModifier(x);
    setErreur(!ok);
    return ok;
  }
  const sauverCategorie=()=>{
    const id=categorie.id ?? crypto.randomUUID();
    const nouv={...categorie,id,lot:categorie.lot.trim(),code:categorie.code.trim(),libelle:categorie.libelle.trim()};
    const categories=categorie.id ? c.categories.map(x=>x.id===id?nouv:x) : [...c.categories,nouv];
    if (modifier({...c,categories})) setCategorie(videCategorie);
  };
  const sauverRegle=()=>{
    const id=regle.id ?? crypto.randomUUID(), nouv={...regle,id,valeur:regle.valeur.trim()};
    const regles=regle.id ? c.regles.map(x=>x.id===id?nouv:x) : [...c.regles,nouv];
    if (modifier({...c,regles})) setRegle(videRegle);
  };
  function changerOrdre(i:number,delta:-1|1) {
    const regles=[...c.regles], j=i+delta;
    if(j<0||j>=regles.length)return;
    [regles[i],regles[j]]=[regles[j]!,regles[i]!];
    modifier({...c,regles});
  }
  const montrer=(id:string,list:readonly AttributionMetreClasse[])=>{
    if (surbrillance===id) {setSurbrillance(null);onMontrer();return;}
    setSurbrillance(id);
    onMontrer(list.flatMap(o=>"face" in o.objet.cible?[o.objet.cible.face]:[]),
      list.flatMap(o=>"occurrence" in o.objet.cible?[o.objet.cible.occurrence]:[]));
  };
  const categoriesOptions=c.categories.map(x=><option key={x.id} value={x.id}>{x.lot} / {x.code} : {x.libelle}</option>);
  const balises=Object.values(modele.annotations?.balises ?? {});
  const matieres=Object.values(modele.annotations?.materiaux ?? {});
  const valeursRegles=regle.champ==="genre" ? GENRES_METRE_CLASSE.map(v=>({id:v,nom:t(`planche.f11.classe.genre.${v}`)}))
    : regle.champ==="balise" ? balises : regle.champ==="matiere" ? matieres : [];
  const destination=(r:RegleMetreClasse)=>c.categories.find(x=>x.id===r.categorie)?.libelle ?? "";
  const valeur=(r:RegleMetreClasse): string=>r.champ==="balise" ? balises.find(x=>x.id===r.valeur)?.nom ?? r.valeur
    : r.champ==="matiere" ? matieres.find(x=>x.id===r.valeur)?.nom ?? r.valeur
    : r.champ==="genre" ? t(`planche.f11.classe.genre.${r.valeur as (typeof GENRES_METRE_CLASSE)[number]}`) : r.valeur;
  const manuelles=useMemo(()=>new Map(c.affectations.map(a=>[a.objet,a.categorie])),[c.affectations]);
  const rendreObjet=(o:AttributionMetreClasse) => {
    const manuelle=manuelles.get(o.objet.cle);
    return <li key={o.objet.cle} data-planche-metre-classe-objet={o.objet.cle}>
      <button type="button" aria-pressed={surbrillance===o.objet.cle} onClick={()=>montrer(o.objet.cle,[o])}>{o.objet.nom}</button>{" "}
      <small>{t(`planche.f11.classe.genre.${o.objet.genre}`)}{o.categorie && <> : {ch(o.quantite)} {o.quantite!==null && o.categorie.unite}</>}</small>{" "}
      {o.source==="manuelle" && <small>{t("planche.f11.classe.manuelle")}</small>}
      {o.source==="regle" && o.regles[0] && <small>{t("planche.f11.classe.regle-retenue",{rang:String(c.regles.indexOf(o.regles[0])+1)})}{o.regles.length>1 && <> ({t("planche.f11.classe.plusieurs",nb(o.regles.length))})</>}</small>}
      {!lecture && <label>{t("planche.f11.classe.affectation")}{" "}<select value={manuelle ?? ""} onChange={e=>{
        const cat=e.target.value, autres=c.affectations.filter(x=>x.objet!==o.objet.cle);
        modifier({...c,affectations:cat?[...autres,{objet:o.objet.cle,categorie:cat}]:autres});
      }} data-planche-metre-classe-affectation>
        <option value="">{t("planche.f11.classe.automatique")}</option>{categoriesOptions}
      </select></label>}
    </li>;
  };
  return <section className="planche-metres planche-nomenclatures" data-planche-metre-classe>
    <div className="planche-debit-reglages">
      <label>{t("planche.metres.portee")}{" "}<select value={portee} onChange={e=>onPortee(e.target.value==="tout"?"tout":"selection")}>
        <option value="selection">{t("planche.metres.portee.selection",nb(selection.length))}</option>
        <option value="tout">{t("planche.metres.portee.tout")}</option>
      </select></label>
      <label><input type="checkbox" checked={visibles} onChange={e=>setVisibles(e.target.checked)} /> {t("planche.f11.lot.visibles")}</label>
      <label><input type="checkbox" data-planche-metre-classe-couleurs checked={couleurs} onChange={e=>setCouleurs(e.target.checked)} /> {t("planche.f11.classe.couleurs")}</label>
    </div>
    {erreur && <p role="alert">{t("planche.f11.classe.forme-invalide")}</p>}
    {tableau.tronque && <p role="status">{t("planche.f11.lot.partiel")}</p>}
    <details>
      <summary>{t("planche.f11.classe.categories")}</summary>
      {c.categories.length===0 && <p>{t("planche.f11.classe.vide")}</p>}
      {!!c.categories.length && <ul>{c.categories.map(x=><li key={x.id} data-planche-metre-classe-categorie={x.id}>
        {x.lot} / {x.code} : {x.libelle} ({x.unite}){" "}
        {!lecture && <><button type="button" onClick={()=>setCategorie(x)}>{t("planche.f11.classe.modifier")}</button>{" "}
          <button type="button" onClick={()=>{
            if(modifier({categories:c.categories.filter(y=>y.id!==x.id),regles:c.regles.filter(y=>y.categorie!==x.id),affectations:c.affectations.filter(y=>y.categorie!==x.id)})
              && categorie.id===x.id) setCategorie(videCategorie);
          }}>{t("planche.f11.classe.supprimer-categorie")}</button></>}
      </li>)}</ul>}
      {!lecture && <form onSubmit={e=>{e.preventDefault();sauverCategorie();}}>
        <label>{t("planche.f11.classe.lot")} <input value={categorie.lot} required maxLength={80} onChange={e=>setCategorie({...categorie,lot:e.target.value})} /></label>
        <label>{t("planche.f11.classe.code")} <input value={categorie.code} required maxLength={80} onChange={e=>setCategorie({...categorie,code:e.target.value})} /></label>
        <label>{t("planche.f11.classe.libelle")} <input value={categorie.libelle} required maxLength={160} onChange={e=>setCategorie({...categorie,libelle:e.target.value})} /></label>
        <label>{t("planche.f11.classe.unite")} <select value={categorie.unite} onChange={e=>setCategorie({...categorie,unite:e.target.value as UniteMetreClasse})}>{UNITES_METRE_CLASSE.map(u=><option key={u}>{u}</option>)}</select></label>
        <label>{t("planche.f11.classe.couleur")} <input type="color" value={categorie.couleur} onChange={e=>setCategorie({...categorie,couleur:e.target.value})} /></label>
        <button type="submit" disabled={!categorie.id && c.categories.length>=LIMITES_METRE_CLASSE.categories}>{t(categorie.id?"planche.f11.classe.enregistrer":"planche.f11.classe.ajouter-categorie")}</button>
        {categorie.id && <button type="button" onClick={()=>setCategorie(videCategorie)}>{t("planche.f11.classe.abandonner")}</button>}
      </form>}
    </details>
    <details>
      <summary>{t("planche.f11.classe.regles")}</summary>
      <p>{t("planche.f11.classe.priorite")}</p>
      {!!c.regles.length && <ol>{c.regles.map((r,i)=><li key={r.id}>{t(`planche.f11.classe.champ.${r.champ}`)} : {valeur(r)} / {destination(r)}{" "}
        {!lecture && <><button type="button" onClick={()=>setRegle(r)}>{t("planche.f11.classe.modifier")}</button>{" "}
          <button type="button" disabled={i===0} onClick={()=>changerOrdre(i,-1)}>{t("planche.f11.classe.monter")}</button>{" "}
          <button type="button" disabled={i===c.regles.length-1} onClick={()=>changerOrdre(i,1)}>{t("planche.f11.classe.descendre")}</button>{" "}
          <button type="button" onClick={()=>{if(modifier({...c,regles:c.regles.filter(x=>x.id!==r.id)})&&regle.id===r.id)setRegle(videRegle);}}>{t("planche.supprimer")}</button></>}
      </li>)}</ol>}
      {!lecture && c.categories.length>0 && <form onSubmit={e=>{e.preventDefault();sauverRegle();}}>
        <label>{t("planche.f11.classe.champ")} <select value={regle.champ} onChange={e=>setRegle({...regle,champ:e.target.value as ChampMetreClasse,valeur:""})}>
          {CHAMPS_METRE_CLASSE.map(v=><option key={v} value={v}>{t(`planche.f11.classe.champ.${v}`)}</option>)}
        </select></label>
        <label>{t("planche.f11.classe.valeur")} {regle.champ==="nom"
          ? <input value={regle.valeur} required maxLength={160} onChange={e=>setRegle({...regle,valeur:e.target.value})} />
          : <select value={regle.valeur} required onChange={e=>setRegle({...regle,valeur:e.target.value})}>
            <option value="">{t("planche.f11.classe.choisir")}</option>{valeursRegles.map(v=><option key={v.id} value={v.id}>{v.nom}</option>)}
          </select>}
        </label>
        <label>{t("planche.f11.classe.affectation")} <select value={regle.categorie} required onChange={e=>setRegle({...regle,categorie:e.target.value})}>
          <option value="">{t("planche.f11.classe.choisir")}</option>{categoriesOptions}
        </select></label>
        <button type="submit" disabled={!regle.id && c.regles.length>=LIMITES_METRE_CLASSE.regles}>{t(regle.id?"planche.f11.classe.enregistrer":"planche.f11.classe.ajouter-regle")}</button>
        {regle.id && <button type="button" onClick={()=>setRegle(videRegle)}>{t("planche.f11.classe.abandonner")}</button>}
      </form>}
    </details>
    {!!tableau.lignes.length && <div className="planche-table-nomenclature" tabIndex={0} role="region" aria-label={t("planche.f11.lot.onglet.classe")}>
      <table className="planche-debit-table planche-locaux-table">
        <thead><tr>{[t("planche.f11.classe.lot"),t("planche.f11.classe.code"),t("planche.f11.classe.libelle"),t("planche.f11.classe.unite"),t("planche.f11.classe.quantite"),t("planche.f11.lot.objets")].map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
        <tbody>{tableau.lignes.map(l=><tr key={l.categorie.id}>
          <td>{l.categorie.lot}</td><td>{l.categorie.code}</td>
          <th scope="row"><button type="button" aria-pressed={surbrillance===l.categorie.id} onClick={()=>montrer(l.categorie.id,l.objets)}>
            <span className="planche-nomenclature-pastille" aria-hidden="true" style={{background:l.categorie.couleur}} /> {l.categorie.libelle}</button></th>
          <td>{l.categorie.unite}</td><td>{ch(l.quantite)}{l.nonMesurables>0 && <small> ({t("planche.f11.classe.partiel",nb(l.nonMesurables))})</small>}</td>
          <td><ListeMetreClasse libelle={String(l.objets.length)} objets={l.objets} rendre={rendreObjet} /></td>
        </tr>)}</tbody>
        <tfoot>{tableau.sousTotaux.map(s=><tr key={JSON.stringify([s.lot,s.unite])}>
          <th scope="row" colSpan={3}>{t("planche.f11.classe.sous-total",{lot:s.lot})}</th><td>{s.unite}</td>
          <td>{ch(s.quantite)}{s.nonMesurables>0 && <small> ({t("planche.f11.classe.partiel",nb(s.nonMesurables))})</small>}</td><td />
        </tr>)}</tfoot>
      </table>
    </div>}
    <ListeMetreClasse ouverte libelle={t("planche.f11.classe.non-classes",nb(tableau.nonClasses.length))} objets={tableau.nonClasses} rendre={rendreObjet} />
    <button type="button" data-planche-metre-classe-csv disabled={tableau.tronque || !(tableau.lignes.length||tableau.nonClasses.length)}
      onClick={()=>{const csv=csvMetreClasse(tableau);if(csv)onExporter(csv);}}>{t("planche.metres.csv")}</button>
  </section>;
}
