import { t } from "../messages";
import { useEffect, useMemo, useRef, useState } from "react";
import { csvHauteurs, lireNombreSaisi, lireExigences, saisirExigence, tableauLocaux, verifierProgramme,
  type MesureLocal, type Modele, type Vec3, type LigneProgramme, type CritereLocal, type EtatControleLocal } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_LOCAUX } from "./commandes-objets";
import { SectionPliable } from "./section-pliable";

export type CommandeProgramme = "hauteurs-libres" | "fiche-programme";
interface Props {
  modele: Modele;
  lecture: boolean;
  commande: CommandeProgramme;
  ouvrir: (c:CommandeProgramme)=>void;
  appliquer: (m:Modele)=>void;
  /** Marque un point dans la vue ; `cadrer` y amène la vue. `null` retire la marque. */
  montrer?: (marque:{point:Vec3;titre:string}|null,cadrer:boolean)=>void;
  exporter?: (csv:string,nom:string)=>void;
}
type Grandeur = LigneProgramme["grandeur"];
const libelles = {hauteur:"Hauteur sous plafond (m)",hauteurLibre:"Hauteur libre (m)",surface:"Surface (m²)",volume:"Volume (m³)"};
const unites = {hauteur:"m",hauteurLibre:"m",surface:"m²",volume:"m³"};
const sensCritere = {minimum:t("planche.c3.minimum"),maximum:t("planche.c3.maximum"),egal:t("planche.c3.egal")};
const resultat:Record<EtatControleLocal,string> = {satisfait:"Satisfait",ecart:"Critère non satisfait", "non-evalue":"Non évalué"};
const resultatCsv:Record<EtatControleLocal,string> = {satisfait:t("planche.c3.resultat.satisfait"),ecart:t("planche.c3.resultat.ecart"),"non-evalue":t("planche.c3.absent")};
const nombre = (n:number|null|undefined)=>n==null?"Non évaluée":n.toLocaleString(NOMBRES,{maximumSignificantDigits:15});

const sansAccents = (s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** « Poutre P1 » dit déjà que c'est une poutre : la nature n'est écrite devant le nom que si elle y manque. */
function Sous({ligne}:{ligne:MesureLocal}) {
  const nature = obstacleDe(ligne);
  const nom = ligne.plusBasse.nom;
  if (!nom) return <>{nature}</>;
  // Conduit de fluide sans repère : son numéro d'usage suit la nature (« gaine 3 »).
  if (/^\d+$/.test(nom)) return <>{nature} <span translate="no">{nom}</span></>;
  const dit = sansAccents(nom).split(/[^a-z0-9]+/).includes(sansAccents(nature));
  return <>{!dit && `${nature} · `}<span translate="no">{nom}</span></>;
}
const metres = (n:number)=>n.toLocaleString(NOMBRES,{minimumFractionDigits:2,maximumFractionDigits:3});
const signe = (n:number)=>(n>0?"+":n<0?"−":"")+metres(Math.abs(n));
/** Ce qui limite la hauteur d'un local, ou pourquoi elle n'est pas évaluée (l'objet en cause est nommé à part, jamais traduit). */
export const obstacleDe = ({plusBasse:b}:MesureLocal)=>b.etat==="evaluee"?t(`planche.c3.obstacle.${b.nature}`):"";
export const motifDe = ({plusBasse:b}:MesureLocal)=>b.etat==="evaluee"?"":t(`planche.c3.motif.${b.motif}`);

function RelevePlusBasses({locaux,choisi,choisir,montrer,exporter}:{locaux:readonly MesureLocal[];choisi:string;choisir:(id:string)=>void;montrer:Props["montrer"];exporter:(()=>void)|undefined}) {
  const bas = locaux.find(l=>l.local.id===choisi)?.plusBasse;
  const marque = useMemo(()=>{
    const l = locaux.find(l=>l.local.id===choisi);
    if (!l?.plusBasse.point) return null;
    return {point:l.plusBasse.point,titre:l.plusBasse.etat==="evaluee"
      ? t("planche.c3.hauteurs.marque",{hauteur:metres(l.plusBasse.hauteur),obstacle:obstacleDe(l)}) : t("planche.c3.hauteurs.marque-verifier")};
  },[locaux,choisi]);
  const montrerRef = useRef(montrer);
  montrerRef.current = montrer;
  useEffect(()=>{ montrerRef.current?.(marque,false); },[marque]);
  useEffect(()=>()=>montrerRef.current?.(null,false),[]);
  return <>
    <p>{t("planche.c3.hauteurs.aide")}</p>
    <table className="c3-hauteurs" data-c3-hauteurs>
      <thead><tr>{(["local","plus-basse","sous"] as const).map(c=><th key={c} scope="col">{t(`planche.c3.hauteurs.${c}`)}</th>)}</tr></thead>
      <tbody>{locaux.map(l=><tr key={l.local.id} data-c3-hauteur-local={l.local.numero} aria-current={l.local.id===choisi || undefined}>
        <td><button type="button" aria-pressed={l.local.id===choisi} onClick={()=>choisir(l.local.id)} translate="no">{l.local.numero} · {l.local.nom}</button></td>
        {l.plusBasse.etat==="evaluee"
          ? <><td className="c3-valeur">{metres(l.plusBasse.hauteur)} m</td><td><Sous ligne={l}/></td></>
          : <td colSpan={2} className="c3-non-evalue">{t("planche.c3.hauteurs.non-evalue",{motif:motifDe(l)})}{l.plusBasse.nom && <> · <span translate="no">{l.plusBasse.nom}</span></>}</td>}
      </tr>)}</tbody>
    </table>
    {montrer && <button type="button" className="est-principal" data-c3-hauteur-aller disabled={!marque} onClick={()=>montrer(marque,true)}>
      {t(bas?.etat==="non-evaluee" && marque?"planche.c3.hauteurs.verifier":"planche.c3.hauteurs.aller")}</button>}
    {exporter && <button type="button" data-c3-hauteurs-csv disabled={locaux.length===0} onClick={exporter}>{t("planche.c3.hauteurs.exporter")}</button>}
  </>;
}

export function ProgrammeC3(props:Props) {
  return <div className="planche-c3 c3-programme">
    <nav>{(["hauteurs-libres","fiche-programme"] as const).map(id=>{
      const c = COMMANDES_LOCAUX.find(c=>c.id===id)!;
      return <button key={id} aria-pressed={props.commande===id} onClick={()=>props.ouvrir(id)}>
        <Pictogramme picto={c.picto}/>{id==="hauteurs-libres"?"Hauteurs":"Fiche programme"}
        <kbd>{c.raccourci.split(", ").at(-1)}</kbd></button>;
    })}</nav>
    <Fiche key={props.commande} {...props}/>
  </div>;
}

function Fiche({modele,lecture,commande,appliquer,montrer,exporter}:Props) {
  const hauteurs = commande==="hauteurs-libres";
  const fiche = hauteurs?"hauteurs":"programme";
  const grandeurs:Grandeur[] = hauteurs?["hauteurLibre","hauteur"]:["surface","hauteurLibre","volume"];
  const [local,choisir] = useState("");
  const [grandeur,mesurer] = useState<Grandeur>(grandeurs[0]!);
  const [libelle,nommer] = useState("");
  const [sens,orienter] = useState<CritereLocal["sens"]|"">("");
  const [texte,saisir] = useState("");
  const [source,citer] = useState("");
  const [erreur,alerter] = useState(false);
  const locaux = useMemo(()=>tableauLocaux(modele).lignes,[modele]);
  const ligne = locaux.find(l=>l.local.id===local);
  const entrees = useMemo(()=>lireExigences(modele)?.filter(e=>e.fiche===fiche),[modele,fiche]);
  const valeur = lireNombreSaisi(texte);
  const nom = hauteurs?libelles[grandeur]:libelle.trim();
  const exigence:LigneProgramme|null = ligne && nom && sens && valeur!==null && source.trim()
    ? {local,grandeur,libelle:nom,fiche,critere:{sens,valeur,source:source.trim()}} : null;
  if (!entrees) return <p role="alert">Exigences illisibles</p>;
  const bilans = verifierProgramme(modele,exigence?[...entrees,exigence]:entrees);
  function enregistrer(cle:string,e:LigneProgramme|null) {
    if (lecture) return;
    const m = saisirExigence(modele,cle,e);
    alerter(!m);
    if (m) {
      appliquer(m);
      if (e) { nommer(""); saisir(""); citer(""); orienter(""); }
    }
  }
  const exporterReleve = exporter && (()=>exporter(csvHauteurs(modele,entrees,{
    entetes:(["numero","local","niveau","hauteur","sous","motif","source","seuil","marge","surface","etat"] as const).map(c=>c==="local"||c==="sous"?t(`planche.c3.hauteurs.${c}`):t(`planche.c3.csv.${c}`)),
    obstacle:obstacleDe,motif:motifDe,nonEvalue:t("planche.c3.absent"),
    etats:resultatCsv,
  }),t("planche.c3.hauteurs.fichier")));
  const enregistres = <>
    {entrees.length>0 && <h4>{hauteurs?"Critères enregistrés":"Exigences enregistrées"}</h4>}
    {entrees.map((e,i)=>{
      const b = bilans[i]!;
      return <article key={e.cle}>
        <strong>{b.numero ?? "Local absent"} · <span translate="no">{e.libelle}</span></strong>
        <p>{libelles[e.grandeur]} · {nombre(b.mesure)} {sensCritere[e.critere.sens]} {nombre(e.critere.valeur)} · {resultat[b.etat]}</p>
        {b.marge!==null && <p data-c3-marge={b.marge}>{t("planche.c3.hauteurs.marge",{marge:signe(b.marge)})}{b.sousSeuil!==null && b.sousSeuil>0 &&
          ` · ${t("planche.c3.hauteurs.sous-seuil",{surface:metres(b.sousSeuil),seuil:metres(e.critere.valeur!)})}`}</p>}
        {b.reserve && <p data-c3-reserve>{t(`planche.c3.reserve.${b.reserve}`)}</p>}
        <p translate="no">{e.critere.source}</p>
        <button disabled={lecture} onClick={()=>enregistrer(e.cle,null)}>Supprimer</button>
      </article>;
    })}
  </>;
  const controle = <>
    {enregistres}
    <h4>{hauteurs?"Ajouter un critère":"Ajouter une exigence"}</h4>
    <label>Local<select value={local} onChange={e=>choisir(e.target.value)}>
      <option value="">Choisir un local</option>
      {locaux.map(({local:l})=><option key={l.id} value={l.id} translate="no">{l.numero} · {l.nom}</option>)}
    </select></label>
    {hauteurs ? <>
      <div>Hauteur sous plafond (m)<span>{nombre(ligne?.hauteur)}{ligne?.origineHauteur && ` · ${t(ligne.origineHauteur==="mesuree"?"planche.c3.hauteurs.au-centre":"planche.c3.hauteurs.declaree")}`}</span></div>
      <div>Hauteur libre (m)<span>{nombre(ligne?.hauteurLibre)}</span></div>
    </> : <label>Exigence du programme<input value={libelle} onChange={e=>nommer(e.target.value)}/></label>}
    <label>Grandeur à contrôler<select value={grandeur} onChange={e=>mesurer(e.target.value as Grandeur)}>
      {grandeurs.map(g=><option key={g} value={g}>{libelles[g]}</option>)}
    </select></label>
    <label>Critère<select value={sens} onChange={e=>orienter(e.target.value as typeof sens)}>
      <option value="">Choisir le sens</option>
      <option value="minimum">Minimum</option><option value="maximum">Maximum</option><option value="egal">Égalité</option>
    </select></label>
    <label>{t("planche.c3.valeur",{unite:unites[grandeur]})}<input inputMode="decimal" value={texte} onChange={e=>saisir(e.target.value)}/></label>
    <label>Source du critère<input value={source} onChange={e=>citer(e.target.value)} placeholder={hauteurs?"Pièce et référence":"Fiche programme et version"}/></label>
    <div>Mesure / résultat<span>{nombre(ligne?.[grandeur])} · {exigence?resultat[bilans[entrees.length]!.etat]:"critère à compléter"}</span></div>
    {bilans[entrees.length]?.reserve && <p data-c3-reserve>{t(`planche.c3.reserve.${bilans[entrees.length]!.reserve!}`)}</p>}
    <p>Une mesure ou une source manquante laisse le contrôle non évalué.</p>
    <button data-c3-enregistrer disabled={lecture || !exigence} onClick={()=>exigence && enregistrer("exigence-"+crypto.randomUUID(),exigence)}>
      {hauteurs?"Contrôler les hauteurs":"Ajouter l’exigence"}</button>
    {erreur && <p role="alert">Enregistrement impossible</p>}
  </>;
  if (!hauteurs) return <section><h3>Fiche programme du local</h3>{controle}</section>;
  const lues = locaux.flatMap(l=>l.plusBasse.etat==="evaluee"?[l.plusBasse.hauteur]:[]);
  const bilansGardes = bilans.slice(0,entrees.length);
  const compte = (e:EtatControleLocal)=>bilansGardes.filter(b=>b.etat===e).length;
  const [seul] = entrees;
  const resumeReleve = locaux.length===0 ? t("planche.c3.hauteurs.resume.vide") : [
    t(locaux.length>1?"planche.c3.hauteurs.resume.locaux":"planche.c3.hauteurs.resume.local",{nombre:String(locaux.length)}),
    ...(lues.length?[t("planche.c3.hauteurs.resume.bas",{hauteur:metres(Math.min(...lues))})]:[]),
    ...(lues.length<locaux.length?[t(locaux.length-lues.length>1?"planche.c3.hauteurs.resume.non-evalues":"planche.c3.hauteurs.resume.non-evalue",{nombre:String(locaux.length-lues.length)})]:[]),
  ].join(", ");
  const resumeControle = !seul ? t("planche.c3.hauteurs.resume.sans-critere")
    : entrees.length===1 ? `${bilansGardes[0]!.numero ?? "—"} · ${sensCritere[seul.critere.sens]} ${metres(seul.critere.valeur!)} m · ${resultatCsv[bilansGardes[0]!.etat]}`
    : t("planche.c3.hauteurs.resume.criteres",{nombre:String(entrees.length),ecarts:String(compte("ecart")),inconnus:String(compte("non-evalue"))});
  return <section>
    <h3>Hauteurs libres</h3>
    <SectionPliable nom="hauteurs-releve" titre={t("planche.c3.hauteurs.releve")} resume={<span>{resumeReleve}</span>}>
      <RelevePlusBasses locaux={locaux} choisi={local} choisir={choisir} montrer={montrer} exporter={exporterReleve}/>
    </SectionPliable>
    <SectionPliable nom="hauteurs-controle" titre={t("planche.c3.hauteurs.controle")} resume={<span>{resumeControle}</span>} alerte={compte("ecart")>0}>{controle}</SectionPliable>
  </section>;
}
