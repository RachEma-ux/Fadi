import { t } from "../messages";
import { useEffect, useMemo, useRef, useState } from "react";
import { OBSTACLE_BAS, OBSTACLE_BAS_MAX, csvHauteurs, obstacleBasDe, reglerObstacleBas, lireNombreSaisi, lireExigences, saisirExigence, tableauLocauxGarde, verifierProgramme,
  type MesureLocal, type Modele, type Vec3, type LigneProgramme, type CritereLocal, type EtatControleLocal } from "@parcours/sandbox-planche-model";
import { NOMBRES, nombreEcran } from "../../../lib/i18n";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_LOCAUX } from "./commandes-objets";
import { useHauteurs } from "./hauteurs-progressives";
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
const noms = {hauteur:"Hauteur sous plafond",hauteurLibre:"Hauteur libre",surface:"Surface",volume:"Volume"};
const unites = {hauteur:"m",hauteurLibre:"m",surface:"m²",volume:"m³"};
const sensCritere = {minimum:t("planche.c3.minimum"),maximum:t("planche.c3.maximum"),egal:t("planche.c3.egal")};
const resultat:Record<EtatControleLocal,string> = {satisfait:"Satisfait",ecart:"Critère non satisfait", "non-evalue":"Non évalué"};
const resultatCsv:Record<EtatControleLocal,string> = {satisfait:t("planche.c3.resultat.satisfait"),ecart:t("planche.c3.resultat.ecart"),"non-evalue":t("planche.c3.absent")};
const mesure = (n:number|null|undefined)=>n==null?"Non évaluée":metres(n);
/** Mesure ou seuil avec son unité ; un seuil saisi n'est jamais arrondi. */
const avecUnite = (n:number|null|undefined,g:Grandeur,decimales=3)=>n==null?"Non évaluée":`${metres(n,decimales)} ${unites[g]}`;
const seuil = (e:LigneProgramme)=>avecUnite(e.critere.valeur,e.grandeur,15);

/** Dans l'onglet Hauteurs, l'intitulé vient de Fadi et se traduit ; celui d'une fiche programme est saisi, il reste tel quel. */
const intituleDeFadi = (e:LigneProgramme)=>e.fiche==="hauteurs" && e.libelle===libelles[e.grandeur];
const sansAccents = (s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** « Poutre P1 » dit déjà que c'est une poutre : la nature n'est écrite devant le nom que si elle y manque. */
function Sous({ligne}:{ligne:MesureLocal}) {
  const brute = obstacleDe(ligne);
  const nature = brute.charAt(0).toUpperCase()+brute.slice(1);
  const nom = ligne.plusBasse.nom;
  const dessus = ligne.plusBasse.etat==="evaluee" && ligne.plusBasse.auSol && ` · ${t("planche.c3.hauteurs.au-dessus")}`;
  if (!nom) return <>{nature}{dessus}</>;
  // Conduit de fluide sans repère : son numéro d'usage suit la nature (« Gaine 3 »).
  if (/^\d+$/.test(nom)) return <>{nature} <span translate="no">{nom}</span>{dessus}</>;
  const dit = sansAccents(nom).split(/[^a-z0-9]+/).includes(sansAccents(nature));
  return <>{!dit && `${nature} · `}<span translate="no">{nom}</span>{dessus}</>;
}
const metres = (n:number,decimales=3)=>n.toLocaleString(NOMBRES,{minimumFractionDigits:2,maximumFractionDigits:decimales});
const signe = (n:number)=>(n>0?"+":n<0?"−":"")+metres(Math.abs(n));
/** Ce qui limite la hauteur d'un local, ou pourquoi elle n'est pas évaluée (l'objet en cause est nommé à part, jamais traduit). */
export const obstacleDe = ({plusBasse:b}:MesureLocal)=>b.etat==="evaluee"?t(`planche.c3.obstacle.${b.nature}`):"";
const obstacleCsv = (l:MesureLocal)=>obstacleDe(l)+(l.plusBasse.etat==="evaluee" && l.plusBasse.auSol?` · ${t("planche.c3.hauteurs.au-dessus")}`:"");
export const motifDe = ({plusBasse:b}:MesureLocal)=>b.etat==="evaluee"?"":t(`planche.c3.motif.${b.motif}`);

/** Réglage du projet : jusqu'où un obstacle est « bas ». Vide, il revient à la valeur de départ de Fadi. */
function ReglageObstacleBas({modele,lecture,appliquer}:Pick<Props,"modele"|"lecture"|"appliquer">) {
  const {hauteur,choisi} = obstacleBasDe(modele);
  const ecrit = nombreEcran(metres(hauteur,15));
  const [texte,saisir] = useState<string|null>(null);
  const [refus,refuser] = useState(false);
  function valider() {
    if (texte===null) return;
    const v = texte.trim()===""?null:lireNombreSaisi(texte);
    const m = texte.trim()!=="" && v===null ? null : v===hauteur ? modele : reglerObstacleBas(modele,v);
    refuser(!m);
    if (!m) return;
    saisir(null);
    if (m!==modele) appliquer(m);
  }
  return <>
    <label>{t("planche.c3.obstacle-bas.champ")}<input data-c3-obstacle-bas inputMode="decimal" disabled={lecture} value={texte ?? ecrit}
      onChange={e=>{ saisir(e.target.value); refuser(false); }} onBlur={valider} onKeyDown={e=>{ if (e.key==="Enter") valider(); }}/></label>
    <p data-c3-obstacle-bas-origine={choisi?"projet":"fadi"}>{t("planche.c3.obstacle-bas.aide")} {t(choisi?"planche.c3.obstacle-bas.projet":"planche.c3.obstacle-bas.fadi",{hauteur:metres(OBSTACLE_BAS)})}</p>
    {refus && <p role="alert">{t("planche.c3.obstacle-bas.refus",{max:metres(OBSTACLE_BAS_MAX)})}</p>}
  </>;
}

function RelevePlusBasses({locaux,choisi,choisir,montrer,exporter,lu}:{lu:(l:MesureLocal)=>boolean;locaux:readonly MesureLocal[];choisi:string;choisir:(id:string)=>void;montrer:Props["montrer"];exporter:(()=>void)|undefined}) {
  const ligneChoisie = locaux.find(l=>l.local.id===choisi && lu(l));
  const bas = ligneChoisie?.plusBasse;
  const marque = useMemo(()=>{
    const l = ligneChoisie;
    if (!l?.plusBasse.point) return null;
    return {point:l.plusBasse.point,titre:l.plusBasse.etat==="evaluee"
      ? t("planche.c3.hauteurs.marque",{hauteur:metres(l.plusBasse.hauteur),obstacle:obstacleDe(l)}) : t("planche.c3.hauteurs.marque-verifier")};
  },[ligneChoisie]);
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
        {!lu(l) ? <td colSpan={2}>{t("planche.c3.hauteurs.a-lire")}</td> : l.plusBasse.etat==="evaluee"
          ? <><td className="c3-valeur">{metres(l.plusBasse.hauteur)} m</td><td><Sous ligne={l}/></td></>
          : <td colSpan={2} className="c3-non-evalue">{t("planche.c3.hauteurs.non-evalue",{motif:motifDe(l)})}{l.plusBasse.nom && <> · <span translate="no">{l.plusBasse.nom}</span></>}</td>}
      </tr>)}</tbody>
    </table>
    {montrer && <button type="button" className="est-principal" data-c3-hauteur-aller disabled={!marque} onClick={()=>montrer(marque,true)}>
      {t(bas?.etat==="non-evaluee" && marque?"planche.c3.hauteurs.verifier":"planche.c3.hauteurs.aller")}</button>}
    {<button type="button" data-c3-hauteurs-csv disabled={locaux.length===0 || !exporter} onClick={exporter}>{t("planche.c3.hauteurs.exporter")}</button>}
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
  const locaux = tableauLocauxGarde(modele).lignes;
  const {lu,lus,pret} = useHauteurs(modele,locaux);
  const ligne = locaux.find(l=>l.local.id===local);
  const entrees = useMemo(()=>lireExigences(modele)?.filter(e=>e.fiche===fiche),[modele,fiche]);
  const valeur = lireNombreSaisi(texte);
  const nom = hauteurs?libelles[grandeur]:libelle.trim();
  const exigence:LigneProgramme|null = ligne && nom && sens && valeur!==null && source.trim()
    ? {local,grandeur,libelle:nom,fiche,critere:{sens,valeur,source:source.trim()}} : null;
  // Les contrôles attendent les hauteurs : jamais un résultat sur un relevé incomplet.
  const gardes = useMemo(()=>pret && entrees?verifierProgramme(modele,entrees):null,[modele,entrees,pret]);
  if (!entrees) return <p role="alert">Exigences illisibles</p>;
  const calcul = t("planche.c3.hauteurs.calcul",{lus:String(lus),nombre:String(locaux.length)});
  const essai = pret && exigence ? verifierProgramme(modele,[exigence])[0]! : null;
  function enregistrer(cle:string,e:LigneProgramme|null) {
    if (lecture) return;
    const m = saisirExigence(modele,cle,e);
    alerter(!m);
    if (m) {
      appliquer(m);
      if (e) { nommer(""); saisir(""); citer(""); orienter(""); }
    }
  }
  const exporterReleve = exporter && pret ? ()=>exporter(csvHauteurs(modele,entrees,{
    entetes:(["numero","local","niveau","hauteur","sous","motif","source","seuil","marge","surface","etat"] as const).map(c=>c==="local"||c==="sous"?t(`planche.c3.hauteurs.${c}`):t(`planche.c3.csv.${c}`)),
    obstacle:obstacleCsv,motif:motifDe,nonEvalue:t("planche.c3.absent"),
    etats:resultatCsv,
  }),t("planche.c3.hauteurs.fichier")) : undefined;
  const enregistres = <>
    {entrees.length>0 && <h4>{hauteurs?"Critères enregistrés":"Exigences enregistrées"}</h4>}
    {!gardes && <p data-c3-calcul>{calcul}</p>}
    {gardes && entrees.map((e,i)=>{
      const b = gardes[i]!;
      return <article key={e.cle}>
        <strong>{b.numero ?? "Local absent"} · {intituleDeFadi(e)?<span>{e.libelle}</span>:<span translate="no">{e.libelle}</span>}</strong>
        <p>{!intituleDeFadi(e) && <><span>{noms[e.grandeur]}</span> · </>}<span>{avecUnite(b.mesure,e.grandeur)}</span> · {sensCritere[e.critere.sens]} {seuil(e)} · <span>{resultat[b.etat]}</span></p>
        {b.marge!==null && <p data-c3-marge={b.marge}>{t("planche.c3.hauteurs.marge",{marge:signe(b.marge)})}{b.sousSeuil!==null && b.sousSeuil>0 &&
          ` · ${t("planche.c3.hauteurs.sous-seuil",{surface:metres(b.sousSeuil),seuil:metres(e.critere.valeur!,15)})}`}</p>}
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
      <div>Hauteur sous plafond (m)<span>{mesure(ligne?.hauteur)}{ligne?.origineHauteur && ` · ${t(ligne.origineHauteur==="mesuree"?"planche.c3.hauteurs.au-centre":"planche.c3.hauteurs.declaree")}`}</span></div>
      <div>Hauteur libre (m)<span>{ligne && !lu(ligne)?calcul:mesure(ligne?.hauteurLibre)}</span></div>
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
    <div>Mesure / résultat<span>{ligne && !lu(ligne)?calcul:avecUnite(ligne?.[grandeur],grandeur)} · {essai?resultat[essai.etat]:exigence?calcul:"critère à compléter"}</span></div>
    {essai?.reserve && <p data-c3-reserve>{t(`planche.c3.reserve.${essai.reserve}`)}</p>}
    <p>Une mesure ou une source manquante laisse le contrôle non évalué.</p>
    <button data-c3-enregistrer disabled={lecture || !exigence} onClick={()=>exigence && enregistrer("exigence-"+crypto.randomUUID(),exigence)}>
      {hauteurs?"Contrôler les hauteurs":"Ajouter l’exigence"}</button>
    {erreur && <p role="alert">Enregistrement impossible</p>}
  </>;
  if (!hauteurs) return <section><h3>Fiche programme du local</h3>{controle}</section>;
  const lues = !pret?[]:locaux.flatMap(l=>l.plusBasse.etat==="evaluee"?[l.plusBasse.hauteur]:[]);
  const bilansGardes = gardes ?? [];
  const compte = (e:EtatControleLocal)=>bilansGardes.filter(b=>b.etat===e).length;
  const [seul] = entrees;
  const resumeReleve = !pret ? calcul : locaux.length===0 ? t("planche.c3.hauteurs.resume.vide") : [
    t(locaux.length>1?"planche.c3.hauteurs.resume.locaux":"planche.c3.hauteurs.resume.local",{nombre:String(locaux.length)}),
    ...(lues.length?[t("planche.c3.hauteurs.resume.bas",{hauteur:metres(Math.min(...lues))})]:[]),
    ...(lues.length<locaux.length?[t(locaux.length-lues.length>1?"planche.c3.hauteurs.resume.non-evalues":"planche.c3.hauteurs.resume.non-evalue",{nombre:String(locaux.length-lues.length)})]:[]),
  ].join(", ");
  const resumeControle = seul && !gardes ? calcul : !seul ? t("planche.c3.hauteurs.resume.sans-critere")
    : entrees.length===1 ? `${bilansGardes[0]!.numero ?? "—"} · ${sensCritere[seul.critere.sens]} ${seuil(seul)} · ${resultatCsv[bilansGardes[0]!.etat]}`
    : t("planche.c3.hauteurs.resume.criteres",{nombre:String(entrees.length),ecarts:String(compte("ecart")),inconnus:String(compte("non-evalue"))});
  return <section>
    <h3>Hauteurs libres</h3>
    <SectionPliable nom="hauteurs-releve" titre={t("planche.c3.hauteurs.releve")} resume={<span>{resumeReleve}</span>}>
      <RelevePlusBasses lu={lu} locaux={locaux} choisi={local} choisir={choisir} montrer={montrer} exporter={exporterReleve}/>
      <ReglageObstacleBas modele={modele} lecture={lecture} appliquer={appliquer}/>
    </SectionPliable>
    <SectionPliable nom="hauteurs-controle" titre={t("planche.c3.hauteurs.controle")} resume={<span>{resumeControle}</span>} alerte={compte("ecart")>0}>{controle}</SectionPliable>
  </section>;
}
