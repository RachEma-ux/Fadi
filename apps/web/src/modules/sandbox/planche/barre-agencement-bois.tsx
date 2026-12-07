/** Barre native F08.5/6, sans fenêtre flottante. Les accessoires et pièces continues sont optionnels. */
import { entreeOutil, outilParId, type EntreeCatalogueBois, type Materiau, type ParametresOutilAgencement } from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { afficherRaccourci, nomOutil } from "./outils-planche";

export const LIBELLES_AGENCEMENT={
  mode:["Opération","Operation"], facades:["Façades","Fronts"], tiroir:["Tiroir","Drawer"], lineaire:["Linéaire","Run"],
  matiere:["Matière dans la Planche","Planche material"], profil:["Profil de façade sourcé","Sourced front profile"],
  source:["Matière-panneau sourcée","Sourced board material"], coulisses:["Coulisses sourcées","Sourced drawer slides"],
  quincaillerie:["Poignée sourcée","Sourced handle"], largeur:["Largeur","Width"], hauteur:["Hauteur","Height"],
  profondeur:["Profondeur","Depth"], epaisseur:["Épaisseur du panneau","Panel thickness"], fond:["Épaisseur du fond","Back thickness"],
  rows:["Poids des rangées (séparés par ;)","Row weights (separated by ;)"], cols:["Poids des colonnes (séparés par ;)","Column weights (separated by ;)"],
  gauche:["Jeu gauche","Left gap"], droite:["Jeu droit","Right gap"], bas:["Jeu bas","Bottom gap"], haut:["Jeu haut","Top gap"],
  horizontal:["Jeu entre colonnes","Column gap"], vertical:["Jeu entre rangées","Row gap"],
  recouvrir:["Recouvrement aux quatre rives","Overlap on four edges"], recGauche:["Recouvrement gauche","Left overlap"], recDroite:["Recouvrement droit","Right overlap"],
  recBas:["Recouvrement bas","Bottom overlap"], recHaut:["Recouvrement haut","Top overlap"], cadre:["Façade à cadre","Framed front"],
  montant:["Largeur des montants","Stile width"], traverse:["Largeur des traverses","Rail width"], remplissage:["Épaisseur du remplissage (facultative)","Centre thickness (optional)"],
  poignee:["Poser une poignée","Add a handle"], hautPoignee:["Position haute","High position"], basPoignee:["Position basse","Low position"], centrePoignee:["Centrée","Centred"],
  entraxe:["Entraxe de la poignée","Handle hole spacing"], retrait:["Retrait de la poignée","Handle setback"],
  largeurPied:["Largeur du pied de poignée","Handle foot width"], hauteurPied:["Hauteur du pied de poignée","Handle foot height"],
  projection:["Projection de poignée","Handle projection"], hauteurBarre:["Hauteur de barre de poignée","Handle bar height"],
  epaisseurBarre:["Épaisseur de barre de poignée","Handle bar thickness"], jeuLateral:["Jeu latéral de coulisse","Slide side clearance"],
  jeuHaut:["Jeu haut du tiroir","Top drawer clearance"], recul:["Recul du tiroir","Drawer setback"],
  longueurCoulisse:["Longueur de coulisse","Slide length"], epaisseurCoulisse:["Épaisseur de coulisse","Slide thickness"],
  hauteurCoulisse:["Hauteur de coulisse","Slide height"], altitudeCoulisse:["Altitude de coulisse","Slide elevation"],
  jeu:["Jeu entre caissons","Gap between cabinets"], seuilFileur:["Seuil minimal de fileur","Minimum filler width"],
  epaisseurFileur:["Épaisseur des fileurs","Filler thickness"], niche:["Niche hors d’équerre","Out-of-square recess"],
  largeurArriere:["Largeur arrière de la niche","Rear width of recess"], deport:["Déport de la rive arrière gauche","Rear left offset"],
  profondeurNiche:["Profondeur de niche","Recess depth"], plateau:["Plan de travail","Worktop"],
  profondeurPlateau:["Profondeur du plan de travail","Worktop depth"], epaisseurPlateau:["Épaisseur du plan de travail","Worktop thickness"],
  reserves:["Réservations : x ; y ; largeur ; profondeur, une ligne par ouverture","Openings: x; y; width; depth, one line per opening"],
  plinthe:["Plinthe continue","Continuous toe kick"], epaisseurPlinthe:["Épaisseur de plinthe","Toe kick thickness"], hauteurPlinthe:["Hauteur de plinthe","Toe kick height"],
  corniche:["Corniche continue","Continuous cornice"], epaisseurCorniche:["Épaisseur de corniche","Cornice thickness"], hauteurCorniche:["Hauteur de corniche","Cornice height"],
  credence:["Crédence continue","Continuous backsplash"], epaisseurCredence:["Épaisseur de crédence","Backsplash thickness"],
  hauteurCredence:["Hauteur de crédence","Backsplash height"], socle:["Socle continu","Continuous base"],
  profondeurSocle:["Profondeur de socle","Base depth"], epaisseurSocle:["Épaisseur de socle","Base thickness"],
  confirma:["Confirmer l’agencement","Confirm arrangement"], manque:["Non évalué","Not evaluated"],
  charger:["Le catalogue bois est absent ou vide.","The woodworking catalogue is unavailable or empty."],
} as const;
type K=keyof typeof LIBELLES_AGENCEMENT;
const t=(k:K)=>LIBELLES_AGENCEMENT[k][LANGUE_INTERFACE==="en"?1:0];
type Mode="facades"|"tiroir"|"lineaire";
export interface SaisieAgencement {
  readonly mode:Mode; readonly chiffres:Readonly<Partial<Record<K,string>>>;
  readonly oui:Readonly<Partial<Record<K,boolean>>>;
  readonly matiere:string; readonly profil:string; readonly accessoire:string;
  readonly position:"haute"|"basse"|"centree";
}
export const saisieAgencementVide=():SaisieAgencement=>({mode:"facades",chiffres:{},oui:{},matiere:"",profil:"",accessoire:"",position:"centree"});
const cle=(r:EntreeCatalogueBois)=>`${r.id}@${r.version}`;
const ref=(r:EntreeCatalogueBois)=>({id:r.id,version:r.version,source:r.source});
function mesure(v:string|undefined,signe=false):number|null{
  const r=/^([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(m|cm|mm)?$/i.exec(v?.trim()??"");
  if(!r)return null;
  const x=Number(r[1]!.replace(",",".")) / (r[2]?.toLowerCase()==="mm"?1000:r[2]?.toLowerCase()==="cm"?100:1);
  return Number.isFinite(x)&&(signe||x>=0)?x:null;
}
function lire<K extends string>(m:Partial<Record<K,string>>,keys:readonly K[]):Record<K,number>|null{
  const v={} as Record<K,number>;
  for(const k of keys){const n=mesure(m[k],k==="deport");if(n===null)return null;v[k]=n;}
  return v;
}
function poids(s:string|undefined):readonly number[]|null{
  if(!s)return null;
  const n=s.split(";").map(x=>mesure(x));
  return n.length>0&&n.length<=20&&n.every((v):v is number=>v!==null&&v>0)?n:null;
}

export function lireAgencement(s:SaisieAgencement, catalogue:readonly EntreeCatalogueBois[]|null, id:string):ParametresOutilAgencement|null {
  if(!catalogue||!s.matiere)return null;
  const mode:Mode=id==="lineaire-niche"?"lineaire":s.mode==="tiroir"?"tiroir":"facades";
  const r=catalogue.find(x=>cle(x)===s.profil);
  if(!r||r.genre!==(mode==="facades"?"profil-facade":mode==="tiroir"?"quincaillerie":"matiere-panneau"))return null;
  const c=s.chiffres, accessoires=s.oui;
  const e=mesure(c.epaisseur);
  if(e===null||e<=0)return null;
  if(mode==="tiroir"){
    const rC=lire(c,["jeuLateral","jeuHaut","recul","longueurCoulisse","epaisseurCoulisse","hauteurCoulisse","altitudeCoulisse"] as const);
    const fond=mesure(c.fond);
    if(!rC||fond===null)return null;
    return {mode,valeurs:{matiere:s.matiere,matiereCoulisses:s.matiere,epaisseurParois:e,epaisseurFond:fond,
      coulisse:{reference:ref(r),jeuLateral:rC.jeuLateral,jeuHaut:rC.jeuHaut,recul:rC.recul,longueur:rC.longueurCoulisse,
        epaisseur:rC.epaisseurCoulisse,hauteur:rC.hauteurCoulisse,altitude:rC.altitudeCoulisse}}};
  }
  if(mode==="facades"){
    const rangs=poids(c.rows),colonnes=poids(c.cols);
    const jeux=lire(c,["gauche","droite","bas","haut","horizontal","vertical"] as const);
    const rec=accessoires.recouvrir?lire(c,["recGauche","recDroite","recBas","recHaut"] as const):null;
    if(!jeux||!rangs||!colonnes||(accessoires.recouvrir&&!rec))return null;
    const recouvrement=rec?{gauche:rec.recGauche,droite:rec.recDroite,bas:rec.recBas,haut:rec.recHaut}:{gauche:0,droite:0,bas:0,haut:0};
    const cadre=accessoires.cadre?lire(c,["montant","traverse"] as const):null;
    const remp=mesure(c.remplissage);
    if(accessoires.cadre&&(!cadre||(c.remplissage?.trim()&&remp===null)))return null;
    const poign=accessoires.poignee?lire(c,["entraxe","retrait","largeurPied","hauteurPied","projection","hauteurBarre","epaisseurBarre"] as const):null;
    const q=accessoires.poignee?catalogue.find(x=>x.genre==="quincaillerie"&&cle(x)===s.accessoire):null;
    if(accessoires.poignee&&(!poign||!q))return null;
    return {mode,valeurs:{profil:ref(r),matiere:s.matiere,epaisseur:e,rangs,colonnes,jeux,recouvrement,
      ...(cadre?{cadre:{...cadre,...(remp!==null?{panneauCentral:remp}:{})}}:{}),
      ...(poign&&q?{poignee:{...poign,reference:ref(q),position:s.position,matiere:s.matiere}}:{})}};
  }
  const L=lire(c,["hauteur","profondeur","fond","jeu","seuilFileur","epaisseurFileur"] as const);
  const R=poids(c.rows), C=poids(c.cols);
  if(!L||!R||!C)return null;
  const plateau=accessoires.plateau?lire(c,["profondeurPlateau","epaisseurPlateau"] as const):null;
  const plinthe=accessoires.plinthe?lire(c,["hauteurPlinthe","epaisseurPlinthe"] as const):null;
  const corniche=accessoires.corniche?lire(c,["hauteurCorniche","epaisseurCorniche"] as const):null;
  const credence=accessoires.credence?lire(c,["hauteurCredence","epaisseurCredence"] as const):null;
  const socle=accessoires.socle?lire(c,["profondeurSocle","epaisseurSocle"] as const):null;
  const niche=accessoires.niche?lire(c,["largeurArriere","deport","profondeurNiche"] as const):null;
  if((accessoires.plateau&&!plateau)||(accessoires.plinthe&&!plinthe)||(accessoires.corniche&&!corniche)||(accessoires.credence&&!credence)||(accessoires.socle&&!socle)||(accessoires.niche&&!niche))return null;
  const table = plateau && c.reserves?.trim() ? c.reserves.trim().split(/\n/).map(l=>l.split(";").map(x=>mesure(x))) : [];
  if(table.some(l=>l.length!==4||l.some(x=>x===null)))return null;
  const reserves=table.map(([x,y,largeur,profondeur])=>({x:x!,y:y!,largeur:largeur!,profondeur:profondeur!}));
  const refs=catalogue.flatMap(x=>x.genre==="largeur-caisson"&&x.dimensions.largeur!==undefined?[{largeur:x.dimensions.largeur, ref:ref(x)}]:[]);
  if(!refs.length)return null;
  return {mode,valeurs:{cotes:{jeu:L.jeu,seuilFileur:L.seuilFileur},refs,epaisseurFileur:L.epaisseurFileur,
    module:{hauteur:L.hauteur,profondeur:L.profondeur,epaisseur:e,fond:{mode:"rapporte",epaisseur:L.fond},
      colonnes:{mode:"pourcentages",valeurs:C.map(x=>x/C.reduce((a,b)=>a+b,0)*100)},
      rangees:{mode:"pourcentages",valeurs:R.map(x=>x/R.reduce((a,b)=>a+b,0)*100)}},
    matiere:{id:s.matiere,catalogueId:r.id,version:r.version,reference:r.reference,source:r.source},
    pieces:{...(plateau?{plateau:{profondeur:plateau.profondeurPlateau,epaisseur:plateau.epaisseurPlateau,reserves}}:{}),
      ...(plinthe?{plinthe:{hauteur:plinthe.hauteurPlinthe,epaisseur:plinthe.epaisseurPlinthe}}:{}),
      ...(corniche?{corniche:{hauteur:corniche.hauteurCorniche,epaisseur:corniche.epaisseurCorniche}}:{}),
      ...(credence?{credence:{hauteur:credence.hauteurCredence,epaisseur:credence.epaisseurCredence}}:{}),
      ...(socle?{socle:{profondeur:socle.profondeurSocle,epaisseur:socle.epaisseurSocle}}:{})},
    ...(niche?{niche:{largeurArriere:niche.largeurArriere,deportGaucheArriere:niche.deport,profondeur:niche.profondeurNiche}}:{})}};
}

interface Props {
  readonly id:"facades-tiroirs"|"lineaire-niche"; readonly s:SaisieAgencement; readonly modifier:(s:SaisieAgencement)=>void;
  readonly catalogue:readonly EntreeCatalogueBois[]|null; readonly matieres:readonly Materiau[]; readonly lecture:boolean;
  readonly valide:boolean; readonly confirmer:()=>void;
}
export function BarreAgencementBois({id,s,modifier,catalogue,matieres,lecture,valide,confirmer}:Props){
  const mode:Mode=id==="lineaire-niche"?"lineaire":s.mode==="tiroir"?"tiroir":"facades";
  const outil=entreeOutil(id), stop=(e:{stopPropagation():void})=>e.stopPropagation();
  const x=(k:K)=><label key={k} className="planche-mur-champ"><span>{t(k)}</span><input aria-label={t(k)} inputMode="decimal" value={s.chiffres[k]??""} disabled={lecture} onKeyDown={stop}
    onChange={e=>modifier({...s,chiffres:{...s.chiffres,[k]:e.target.value}})} data-planche-agencement-champ={k}/></label>;
  const quelques=(...keys:K[])=>keys.map(x);
  const option=(k:K, children:React.ReactNode)=><div className="planche-mur-champ" key={k}><label>
    <input type="checkbox" data-planche-agencement-option={k} disabled={lecture} checked={!!s.oui[k]} onChange={e=>modifier({...s,oui:{...s.oui,[k]:e.target.checked}})} onKeyDown={stop}/> {t(k)}
    </label>{s.oui[k]&&children}</div>;
  const liste=(k:K, champ:"profil"|"accessoire", elements:readonly EntreeCatalogueBois[])=><label className="planche-mur-champ"><span>{t(k)}</span>
    <select value={s[champ]} disabled={lecture} onKeyDown={stop} data-planche-agencement-choix={champ} onChange={e=>modifier({...s,[champ]:e.target.value})}>
    <option value="">{t("manque")}</option>{elements.map(e=><option key={cle(e)} value={cle(e)}>{e.nom} · {e.reference} · {e.source} · v{e.version}</option>)}</select></label>;
  return <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={nomOutil(outilParId(id)!)} data-planche-agencement-barre={id}>
    <b className="planche-mur-nom"><Pictogramme picto={outil.pictogramme}/><span>{nomOutil(outilParId(id)!)} ({afficherRaccourci(outil.raccourci??"")})</span></b>
    {id==="facades-tiroirs"&&<label className="planche-mur-champ"><span>{t("mode")}</span><select value={mode} disabled={lecture} onKeyDown={stop} onChange={e=>modifier({...s,mode:e.target.value as Mode,profil:""})}>
      <option value="facades">{t("facades")}</option><option value="tiroir">{t("tiroir")}</option></select></label>}
    <label className="planche-mur-champ"><span>{t("matiere")}</span><select value={s.matiere} disabled={lecture} onKeyDown={stop} onChange={e=>modifier({...s,matiere:e.target.value})}>
      <option value="">{t("manque")}</option>{matieres.map(m=><option key={m.id} value={m.id}>{m.nom}</option>)}</select></label>
    {liste(mode==="facades"?"profil":mode==="tiroir"?"coulisses":"source","profil",(catalogue??[]).filter(x=>x.genre===(mode==="facades"?"profil-facade":mode==="tiroir"?"quincaillerie":"matiere-panneau")))}
    {x("epaisseur")}
    {mode==="facades"&&<>
      {quelques("rows","cols","gauche","droite","bas","haut","horizontal","vertical")}
      {option("recouvrir",quelques("recGauche","recDroite","recBas","recHaut"))}
      {option("cadre",quelques("montant","traverse","remplissage"))}
      {option("poignee",<>
        {liste("quincaillerie","accessoire",(catalogue??[]).filter(x=>x.genre==="quincaillerie"))}
        <select value={s.position} disabled={lecture} onKeyDown={stop} aria-label={t("poignee")} onChange={e=>modifier({...s,position:e.target.value as SaisieAgencement["position"]})}>
          <option value="haute">{t("hautPoignee")}</option><option value="basse">{t("basPoignee")}</option><option value="centree">{t("centrePoignee")}</option></select>
        {quelques("entraxe","retrait","largeurPied","hauteurPied","projection","hauteurBarre","epaisseurBarre")}
      </>)}
    </>}
    {mode==="tiroir"&&quelques("fond","jeuLateral","jeuHaut","recul","longueurCoulisse","epaisseurCoulisse","hauteurCoulisse","altitudeCoulisse")}
    {mode==="lineaire"&&<>
      {quelques("hauteur","profondeur","fond","rows","cols","jeu","seuilFileur","epaisseurFileur")}
      {option("niche",quelques("largeurArriere","deport","profondeurNiche"))}
      {option("plateau",<>{quelques("profondeurPlateau","epaisseurPlateau")}<textarea aria-label={t("reserves")} placeholder={t("reserves")} value={s.chiffres.reserves??""} disabled={lecture} onKeyDown={stop}
        onChange={e=>modifier({...s,chiffres:{...s.chiffres,reserves:e.target.value}})}/></>)}
      {option("plinthe",quelques("hauteurPlinthe","epaisseurPlinthe"))}
      {option("corniche",quelques("hauteurCorniche","epaisseurCorniche"))}
      {option("credence",quelques("hauteurCredence","epaisseurCredence"))}
      {option("socle",quelques("profondeurSocle","epaisseurSocle"))}
    </>}
    {!catalogue?.length&&<span role="status">{t("charger")}</span>}
    <button type="button" disabled={lecture||!valide} onClick={confirmer} data-planche-agencement-confirmer>{t("confirma")}</button>
  </div>;
}
