import { ChampNombre } from "./champ-nombre";
import { t } from "../messages";
import { useState, type FormEvent } from "react";
import { empreintePlanche, lireNombreSaisi, lireUrbanisme, saisirUrbanisme,
  type EntreeUrba, type EtatControleLocal, type Modele, type RepereDeclare, type RepereUrba } from "@parcours/sandbox-planche-model";
import { apiAgentsPlanche, type PropositionAgentLue } from "./agents-client";
import { LOCALE, NOMBRES } from "../../../lib/i18n";

type Props = {modele:Modele;lecture:boolean;appliquer:(m:Modele)=>void;plancheId:string};
const etat:Record<EtatControleLocal,string> = {satisfait:"Satisfait",ecart:"Critère non satisfait","non-evalue":"Non évalué"};
const nombre = (v:number|null)=>v===null?"Non évaluée":v.toLocaleString(NOMBRES,{maximumSignificantDigits:15});
/** Nombre d'un bloc `translate="no"` (règle et sa source) : la langue de l'écran, la traduction n'y passe pas. */
const nombreBloc = (v:number|null)=>v===null?"Non évaluée":v.toLocaleString(LOCALE,{maximumSignificantDigits:15});
const symboles = {minimum:t("planche.c3.minimum"),maximum:t("planche.c3.maximum"),egal:t("planche.c3.egal")};
const champ = (nom:string,label:string,decimal=false,obligatoire=true)=>
  <label>{label}<ChampNombre name={nom} inputMode={decimal?"decimal":"text"} required={obligatoire}/></label>;

export function CapacitesC3({modele}:{modele:Modele}) {
  const d = lireUrbanisme(modele);
  if (!d?.variantes.length) return <p>Capacité · Non évaluée</p>;
  return <>{d.variantes.map(v=>{
    const r = d.regles.get(v.regle);
    return <article key={v.cle}>
      <strong translate="no">{v.nom}</strong> · {etat[v.etat]}
      <p><span translate="no">{v.grandeur}</span> · {nombre(v.mesure)} <span translate="no">{v.unite} · {v.source}</span></p>
      {r && <p translate="no">{symboles[r.sens]} {nombreBloc(r.valeur)} {r.unite} · {r.source}</p>}
    </article>;
  })}</>;
}

function identification(prefixe:string,titre:string) {
  return <fieldset><legend>{titre}</legend>
    <label>Repère<select name={prefixe+"repere"} required defaultValue="">
      <option value="">Choisir le repère</option>
      {["local","cadastral","geographic"].map(r=><option key={r} value={r} translate="no">{r}</option>)}
    </select></label>
    {champ(prefixe+"reference","Référence du repère")}{champ(prefixe+"unite","Unité")}
  </fieldset>;
}

export function UrbanismeC3({modele,lecture,appliquer,plancheId}:Props) {
  const [onglet,ouvrir] = useState(0);
  const [erreur,alerter] = useState(false);
  const [attente,charger] = useState(false);
  const [propositions,afficher] = useState<PropositionAgentLue[]>([]);
  // Plusieurs hypothèses d'une même lecture peuvent être examinées successivement.
  // Toute autre opération sur le dessin invalide cette continuité.
  const [serie,suivre] = useState<{base:string;apres:Modele}|null>(null);
  const [refus,ecarter] = useState<string[]>([]);
  const d = lireUrbanisme(modele);
  if (!d) return <p role="alert">Données d’urbanisme illisibles</p>;
  const regles = [...d.regles];
  const hypotheses = propositions.flatMap(p=>p.demande.proposition.hypotheses.map((h,i)=>({
    id:p.id+"-"+i,extrait:h.texte,motif:h.motif,proposition:p,
  }))).filter(h=>!refus.includes(h.id) && !regles.some(([,r])=>r.proposition?.id===h.id));
  async function consulter() {
    charger(true); alerter(false); suivre(null);
    try { afficher(await apiAgentsPlanche.propositions(plancheId)); }
    catch { alerter(true); }
    finally { charger(false); }
  }
  function changer(cle:string,e:EntreeUrba|null) {
    if (lecture) return false;
    const m = saisirUrbanisme(modele,cle,e);
    alerter(!m);
    if (m) {
      if (e?.genre==="regle" && e.proposition) {
        suivre({base:serie?.apres===modele ? serie.base : empreintePlanche(modele),apres:m});
      } else suivre(null);
      appliquer(m);
    }
    return !!m;
  }
  const retirer = (cle:string)=><button type="button" disabled={lecture} onClick={()=>changer(cle,null)}>Supprimer</button>;
  function soumettre(event:FormEvent<HTMLFormElement>,h?:typeof hypotheses[number]) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const texte = (k:string)=>String(data.get(k) ?? "").trim();
    const lire = (k:string)=>lireNombreSaisi(texte(k));
    const repere = (p:string):RepereDeclare=>({repere:texte(p+"repere") as RepereUrba,reference:texte(p+"reference"),unite:texte(p+"unite")});
    const source = texte("source");
    const cle = "urba-"+crypto.randomUUID();
    let e:EntreeUrba;
    if (onglet===0) {
      const r = regles.find(([id])=>id===texte("regle"))?.[1];
      if (!r || (texte("mesure") && lire("mesure")===null)) return alerter(true);
      e={genre:"variante",nom:texte("nom"),grandeur:r.grandeur,unite:r.unite,mesure:lire("mesure"),source,regle:texte("regle")};
    } else if (onglet===3) {
      if (["autorise","realise","conversion","tolerance"].some(k=>texte(k) && lire(k)===null)) return alerter(true);
      const valeur = lire("conversion");
      e={genre:"permis",permis:texte("permis"),point:texte("point"),commun:repere("c"),origine:repere("o"),
        autorise:lire("autorise"),realise:lire("realise"),source,conversion:valeur===null?null:{valeur,source:texte("methode")},
        tolerance:lire("tolerance"),sourceTolerance:texte("justification")};
    } else {
      const valeur = lire("valeur");
      const sens = texte("sens");
      if (valeur===null || !["minimum","maximum","egal"].includes(sens)) return alerter(true);
      if (h && (h.proposition.perimee || h.proposition.indeterminee || Date.now()>=h.proposition.expiration ||
        h.proposition.base!==(serie?.apres===modele ? serie.base : empreintePlanche(modele)))) return alerter(true);
      e={genre:"regle",grandeur:texte("grandeur"),unite:texte("unite"),source,sens:sens as keyof typeof symboles,valeur,
        ...(h?{proposition:{id:h.id,article:source,extrait:h.extrait}}:{})};
    }
    if (changer(cle,e)) form.reset();
  }
  const champsRegle = <>
    {champ("grandeur","Grandeur")}{champ("unite","Unité")}
    <label>Critère<select required defaultValue="" name="sens"><option value="">Choisir le sens</option>
      <option value="minimum">Minimum</option><option value="maximum">Maximum</option><option value="egal">Égalité</option>
    </select></label>
    {champ("valeur","Valeur",true)}{champ("source","Règlement, article et version")}
  </>;
  return <details className="c3-urbanisme" onKeyDown={e=>e.stopPropagation()}>
    <summary>Capacité et urbanisme</summary>
    <nav>{["Variantes","Règles","IA","Permis"].map((nom,i)=><button type="button" key={i} aria-pressed={onglet===i}
      onClick={()=>{ouvrir(i);alerter(false);}}>{nom}</button>)}</nav>
    {erreur && <p role="alert">Vérifiez les saisies et la validité de la proposition.</p>}
    {onglet===0 && <>
      <form onSubmit={e=>soumettre(e)}>
        {champ("nom","Nom de la variante")}
        <label>Règle applicable<select name="regle" required defaultValue=""><option value="">Choisir une règle</option>
          {regles.map(([id,r])=><option key={id} value={id} translate="no">{r.grandeur} {symboles[r.sens]} {nombreBloc(r.valeur)} {r.unite} · {r.source}</option>)}
        </select></label>
        {champ("mesure","Mesure dans l’unité de la règle",true,false)}{champ("source","Source de la mesure")}
        <button disabled={lecture || !regles.length}>Comparer les variantes</button>
      </form>
      <CapacitesC3 modele={modele}/>
      {d.variantes.map(v=><div key={v.cle}><span translate="no">{v.nom}</span>{retirer(v.cle)}</div>)}
    </>}
    {onglet===1 && <><form onSubmit={e=>soumettre(e)}>{champsRegle}<button disabled={lecture}>Enregistrer la règle</button></form>
      {regles.map(([cle,r])=><article key={cle}><span translate="no">{r.grandeur} {symboles[r.sens]} {nombreBloc(r.valeur)} {r.unite} · {r.source}</span>
        {r.proposition && <p translate="no">{r.proposition.extrait}</p>}{retirer(cle)}</article>)}</>}
    {onglet===2 && <>
      <p>Seules les hypothèses des propositions existantes sont disponibles. L’extraction automatique du règlement est indisponible.</p>
      <button type="button" disabled={attente} onClick={()=>void consulter()}>Lire les propositions</button>
      {!hypotheses.length && <p>Aucune proposition à examiner</p>}
      {hypotheses.map(h=><form key={h.id} onSubmit={e=>soumettre(e,h)}>
        <p translate="no">{h.extrait} · {h.motif}</p>
        <p>Sans article source, la règle reste non évaluée. L’acceptation porte uniquement sur cette règle.</p>
        {champsRegle}
        <button disabled={lecture || h.proposition.perimee || !!h.proposition.indeterminee}>Accepter cette règle</button>
        <button type="button" onClick={()=>ecarter([...refus,h.id])}>Écarter pour cette session</button>
      </form>)}
    </>}
    {onglet===3 && <>
      <form onSubmit={e=>soumettre(e)}>
        {champ("permis","Référence du permis")}{champ("point","Point ou cote à contrôler")}
        {identification("c","Repère commun du permis")}{champ("autorise","Valeur autorisée",true,false)}
        {identification("o","Repère du relevé")}{champ("realise","Valeur réalisée",true,false)}{champ("source","Source du relevé")}
        <p>Si les repères ou unités diffèrent, indiquez la valeur convertie et la méthode utilisée.</p>
        {champ("conversion","Valeur réalisée dans le repère commun",true,false)}{champ("methode","Méthode et source de conversion",false,false)}
        {champ("tolerance","Tolérance dans le repère commun",true,false)}{champ("justification","Source de la tolérance",false,false)}
        <button disabled={lecture}>Contrôler l’implantation</button>
      </form>
      {d.permis.map(p=><article key={p.cle}><strong translate="no">{p.permis} · {p.point}</strong>
        <p translate="no">{p.origine.repere} · {p.origine.reference} · {nombreBloc(p.realise)} {p.origine.unite} · {p.source}</p>
        <p translate="no">{p.commun.repere} · {p.commun.reference} · {nombreBloc(p.autorise)} {p.commun.unite}</p>
        {p.conversion && <p translate="no">{nombreBloc(p.conversion.valeur)} {p.commun.unite} · {p.conversion.source}</p>}
        <p>{t("planche.c3.tolerance")} · {nombre(p.tolerance)} <span translate="no">{p.sourceTolerance}</span></p>
        <p>{t("planche.c3.ecart")} · {nombre(p.ecart)} <span translate="no">{p.commun.unite}</span> · {etat[p.etat]}</p>{retirer(p.cle)}</article>)}
    </>}
  </details>;
}
