import { useState, type ReactNode } from "react";
import { bilanFluides, nomPortFluide, positionBout, rangsFluides, traceConduit, entreeOutil, ID_CONDUIT, type apercuConduit, type EtatConduit, type Fluides, type PointFluide, type ReseauFluide } from "@parcours/sandbox-planche-model";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { NOMBRES } from "../../../lib/i18n";
import { t } from "../messages";
import { nomBout, resumeReseau, section as libelleSection } from "./controle-fluides";
import { SectionPliable } from "./section-pliable";
import "./panneau-fluides.css";

type SorteFluide = "conduit" | "equipement" | "raccord";
interface Props {
  f: Fluides;
  e: EtatConduit | null;
  ap: ReturnType<typeof apercuConduit>;
  lecture: boolean;
  configurer: (option:string, valeur:string) => void;
  activer: () => void;
  creer: (r: Omit<ReseauFluide,"id">) => string | null;
  supprimer: (id:string) => void;
  retirer: (sorte:SorteFluide, id:string, nom:string) => void;
  cadrer: (points:readonly PointFluide[]) => void;
  /** Objet seul sélectionné : composant déclarable, déjà déclaré, ou autre chose. */
  composant: {readonly id:string; readonly etat:"oui"|"absent"|"deja"}|null;
  nomComposant: (instance:string) => string;
  declarer: (id:string) => void;
}
const format = (v:number) => v.toLocaleString(NOMBRES,{maximumFractionDigits:4})+" m";
const RE_COULEUR = /^#[0-9a-f]{6}$/i;

/** Éléments posés et leur suppression. Un équipement ou un raccord encore relié ne se retire pas : le motif est écrit. */
function ElementsPoses({f,lecture,retirer,cadrer,nomComposant}:Pick<Props,"f"|"lecture"|"retirer"|"cadrer"|"nomComposant">) {
  const rangs=rangsFluides(f);
  const relie=(id:string)=>f.conduits.some(c=>[c.depart,c.arrivee].some(b=>("port" in b?b.equipement:b.piquage)===id));
  const ligne=(sorte:SorteFluide,id:string,nom:string,points:readonly PointFluide[],detail:ReactNode,bloque=false)=><article key={id} data-fluide-pose={sorte}>
    <strong>{nom}</strong>
    {detail}
    {bloque&&<p>{t("planche.fluides.retirer.relie")}</p>}
    <div>
      <button type="button" onClick={()=>cadrer(points)}><Pictogramme picto={{source:"tabler",nom:"focus-2",teinte:"camera"}}/>{t("planche.fluides.controle.voir")}</button>
      <button type="button" disabled={lecture||bloque} aria-label={t("planche.fluides.retirer.nom",{nom})} onClick={()=>retirer(sorte,id,nom)}><IconeSandbox nom="menuSupprimer"/>{t("planche.fluides.supprimer")}</button>
    </div>
  </article>;
  const parNumero=(m:ReadonlyMap<string,number>)=>[...m].sort((a,b)=>a[1]-b[1]);
  return <>
    {f.conduits.length>0&&<SectionPliable nom="fluides-conduits" titre={t("planche.fluides.poses.conduits")} resume={String(f.conduits.length)}>
      {parNumero(rangs.conduits).map(([id,n])=>{
        const c=f.conduits.find(x=>x.id===id)!;
        return ligne("conduit",id,t("planche.fluides.nom.conduit",{n:String(n)}),traceConduit(f,c).chemin,<>
          <p translate="no">{f.reseaux.find(x=>x.id===c.reseau)?.nom}</p>
          <p>{t("planche.fluides.poses.trajet",{depart:nomBout(f,rangs,c.depart),arrivee:nomBout(f,rangs,c.arrivee)})}</p>
          <p>{libelleSection(c.section)}</p>
        </>);
      })}
    </SectionPliable>}
    {f.equipements.length>0&&<SectionPliable nom="fluides-equipements" titre={t("planche.fluides.poses.equipements")} resume={String(f.equipements.length)}>
      {parNumero(rangs.equipements).map(([id,n])=>{
        const eq=f.equipements.find(x=>x.id===id)!;
        return ligne("equipement",id,t("planche.fluides.nom.equipementSeul",{n:String(n)}),eq.ports,<>
          {eq.origine.genre==="composant"&&<p>{t("planche.fluides.declarer.composant")} <span translate="no">{nomComposant(eq.origine.instance)}</span></p>}
          <p>{t("planche.fluides.poses.titrePorts")} <span translate="no">{eq.ports.map(p=>nomPortFluide(f,id,p.id)).join(", ")}</span></p>
          {eq.origine.genre==="composant"&&!relie(id)&&<p>{t("planche.fluides.declarer.reste")}</p>}
        </>,relie(id));
      })}
    </SectionPliable>}
    {f.piquages.length>0&&<SectionPliable nom="fluides-raccords" titre={t("planche.fluides.poses.raccords")} resume={String(f.piquages.length)}>
      {parNumero(rangs.raccords).map(([id,n])=>{
        const p=positionBout(f,{piquage:id});
        return ligne("raccord",id,t("planche.fluides.nom.raccord",{n:String(n)}),p?[p]:[],null,relie(id));
      })}
    </SectionPliable>}
  </>;
}

/** Ports placés sur le composant : nom, section facultative, altitude lue sur le dessin. */
function Declaration({d,erreur,lecture,configurer,nomComposant}:{d:NonNullable<EtatConduit["declaration"]>;erreur:string|null}&Pick<Props,"lecture"|"configurer"|"nomComposant">) {
  const port=(rang:number,champs:object)=>configurer("port",JSON.stringify({rang,...champs}));
  return <>
    <p>{t("planche.fluides.declarer.composant")} <strong translate="no">{nomComposant(d.instance)}</strong></p>
    <p>{t("planche.fluides.declarer.cliquer")}</p>
    {d.ports.map((p,i)=><article key={i} data-port-declare={i}>
      <div><label>{t("planche.fluides.declarer.nomPort")}<input name="nomPort" disabled={lecture} value={p.id} onChange={ev=>port(i,{nom:ev.target.value})}/></label>
      <label>{t("planche.fluides.forme")}<select disabled={lecture} value={p.forme} onChange={ev=>port(i,{forme:ev.target.value})}><option value="tuyau">{t("planche.fluides.tuyau")}</option><option value="gaine">{t("planche.fluides.gaine")}</option></select></label></div>
      <div><label>{t(p.forme==="tuyau"?"planche.fluides.diametre":"planche.fluides.section")}<input name="sectionPort" disabled={lecture} value={p.section} onChange={ev=>port(i,{section:ev.target.value})}/></label>
      <button type="button" disabled={lecture} aria-label={t("planche.fluides.declarer.retirer",{nom:p.id})} onClick={()=>port(i,{retirer:true})}><IconeSandbox nom="menuSupprimer"/>{t("planche.fluides.supprimer")}</button></div>
      <p>{t("planche.fluides.declarer.altitude",{valeur:format(p.z)})}{!p.section.trim()&&<> · {t("planche.fluides.controle.absente")}</>}</p>
    </article>)}
    {erreur&&<p role="alert">{erreur}</p>}
    <div><button type="button" onClick={()=>configurer("annuler","")}><IconeSandbox nom="fermer"/>{t("planche.fluides.annuler")}</button>
    <button className="button-primary" type="button" disabled={lecture||!d.ports.length} onClick={()=>configurer("valider","")}><IconeSandbox nom="coche"/>{t("planche.fluides.declarer.valider")}</button></div>
  </>;
}

export function PanneauFluides({f,e,ap,lecture,configurer,activer,creer,supprimer,retirer,cadrer,composant,nomComposant,declarer}:Props) {
  const [teinte,setTeinte]=useState("");
  const [creation,ouvrir]=useState(false);
  const [erreur,signaler]=useState(false);
  const r=f.reseaux.find(x=>x.id===e?.reseau);
  const conduits=f.conduits.filter(c=>c.reseau===r?.id);
  const bilan=bilanFluides(f,null);
  const lignes=bilan.lignes.filter(l=>l.reseau===r?.id);
  const total=lignes.some(l=>l.longueur===null)?null:lignes.reduce((n,l)=>n+(l.longueur??0),0);
  const vue=typeof ap==="string"?null:ap;
  const debut=vue?.chemin[0]?.z, fin=vue?.chemin.at(-1)?.z;
  const section=vue?.valeur.section;
  // Le profil relatif dépend uniquement de la pente saisie. Les cotes restent inconnues sans ancrage.
  const pente=vue?.valeur.pente;
  const dy=pente==null?null:Math.max(-26,Math.min(26,110*pente/100));
  const rangs=rangsFluides(f);
  const bout=(b:EtatConduit["arrivee"])=>!b?"":("port" in b
    ?t("planche.fluides.nom.equipement",{n:String(rangs.equipements.get(b.equipement)??""),port:nomPortFluide(f,b.equipement,b.port)})
    :t("planche.fluides.te")+" · "+t("planche.fluides.nom.conduit",{n:String(rangs.conduits.get(b.cible)??"")}));
  return <section className="fadi-fluides" data-fluides="5b" onKeyDown={ev=>{
    ev.stopPropagation();
    if(ev.key==="Escape"){ouvrir(false);if(e)configurer("annuler","");}
  }}>
    {!e && <button type="button" disabled={lecture} onClick={activer}><Pictogramme picto={entreeOutil(ID_CONDUIT).pictogramme}/>{t("planche.fluides.titre")}</button>}
    {e?.element && <p><span translate="no">{e.element.nom}</span> — {t("planche.fluides.poser")}</p>}
    {e?.declaration && <Declaration d={e.declaration} erreur={e.erreur} lecture={lecture} configurer={configurer} nomComposant={nomComposant}/>}
    {e && !e.element && !e.declaration && <>
      <select aria-label={t("planche.fluides.choix")} disabled={lecture} value={r?.id??""} onChange={ev=>configurer("reseau",ev.target.value)}>
        <option value="">{t("planche.fluides.choix")}</option>
        {f.reseaux.map(x=><option key={x.id} value={x.id} translate="no">{x.nom}</option>)}
      </select>
      {r && <article>
        <strong><i style={{backgroundColor:r.couleur}}/> <span translate="no">{r.nom}</span></strong> <span translate="no">{r.nature}</span>
        <p>{t("planche.fluides.ecoulement")} {t(r.ecoulement?"planche.fluides.oui":"planche.fluides.non")}</p>
        <p>{resumeReseau(conduits.length,total)}</p>
      </article>}
      {!creation?<div>
        <button type="button" disabled={lecture} onClick={()=>{ouvrir(true);signaler(false);setTeinte("");}}><IconeSandbox nom="couleurAjouter"/>{t("planche.fluides.creer")}</button>
        {r && <button type="button" disabled={lecture||!!conduits.length} onClick={()=>supprimer(r.id)}><IconeSandbox nom="menuSupprimer"/>{t("planche.fluides.supprimer")}</button>}
      </div>:<form onSubmit={ev=>{
        ev.preventDefault();
        if (lecture) return;
        const data=new FormData(ev.currentTarget);
        const lire=(k:string)=>String(data.get(k)??"").trim();
        const nom=lire("nom"),nature=lire("nature"),couleur=lire("couleur"),sens=lire("ecoulement");
        const id=nom&&nature&&RE_COULEUR.test(couleur)&&sens&&creer({nom,nature,couleur,ecoulement:sens==="oui"});
        if(!id){signaler(true);return;}
        ouvrir(false);configurer("reseau",id);
      }}>
        {(["nom","nature"] as const).map(n=><label key={n}>{t(`planche.fluides.${n}`)}<input name={n} required/></label>)}
        <div className="fadi-fluides-couleur">
          <label>{t("planche.fluides.couleur")}<input name="couleur" required value={teinte} onChange={ev=>setTeinte(ev.target.value)}/></label>
          <input type="color" aria-label={t("planche.fluides.couleurChoisir")} value={RE_COULEUR.test(teinte)?teinte.toLowerCase():"#000000"} onChange={ev=>setTeinte(ev.target.value)}/>
        </div>
        <label>{t("planche.fluides.ecoulement")}<select required name="ecoulement"><option value="">{t("planche.fluides.choisir")}</option><option value="oui">{t("planche.fluides.oui")}</option><option value="non">{t("planche.fluides.non")}</option></select></label>
        {erreur&&<p role="alert">{t("planche.fluides.invalide")}</p>}
        <button disabled={lecture}><IconeSandbox nom="coche"/>{t("planche.fluides.creer")}</button>
        <button type="button" onClick={()=>ouvrir(false)}><IconeSandbox nom="fermer"/>{t("planche.fluides.annuler")}</button>
      </form>}
      {conduits.length>0 && <small>{t("planche.fluides.utilise")}</small>}
      <p>{t(f.equipements.length?"planche.fluides.active":"planche.fluides.sansPort")}</p>
      <div><label>{t("planche.fluides.depart")}<output>{bout(e.depart)}</output></label><label>{t("planche.fluides.arrivee")}<output>{bout(e.arrivee)}</output></label></div>
      <div><label>{t("planche.fluides.forme")}<select disabled={lecture} value={e.forme} onChange={ev=>configurer("forme",ev.target.value)}><option value="tuyau">{t("planche.fluides.tuyau")}</option><option value="gaine">{t("planche.fluides.gaine")}</option></select></label>
      <label>{t(e.forme==="tuyau"?"planche.fluides.diametre":"planche.fluides.section")}<input name="section" disabled={lecture} value={e.section} onChange={ev=>configurer("section",ev.target.value)}/></label></div>
      <div>{(["altitude","pente"] as const).map(k=><label key={k}>{t(`planche.fluides.${k}`)}<input disabled={lecture} name={k} value={e[k]} aria-describedby={k==="pente"?"fadi-fluides-pente":undefined} onChange={ev=>configurer(k,ev.target.value)}/></label>)}</div>
      <p id="fadi-fluides-pente">{t("planche.fluides.penteSens")}</p>
      {(e.erreur||typeof ap==="string")&&<p role="alert">{e.erreur??(typeof ap==="string"?ap:null)}</p>}
      {vue&&<article>
        <strong>{t("planche.fluides.coupe")}</strong>
        {section&&Object.values(section).includes(null)&&<p>{t("planche.fluides.sansSection")}</p>}
        {debut==null&&<p>{t("planche.fluides.sansAltitude")}</p>}
        {dy!==null&&<>
          <svg viewBox="0 0 240 72" role="img" aria-label={t("planche.fluides.coupe")}>
            <path stroke="currentColor" strokeWidth="3" d={`M10 ${36+dy} L230 ${36-dy}`}/>
          </svg><div><span>{debut==null?null:format(debut)}</span><span>{e.pente} %</span><span>{fin==null?null:format(fin)}</span></div>
        </>}
        <p>{t("planche.fluides.longueur")} {vue.longueur===null?t("planche.fluides.sansPente"):format(vue.longueur)}</p>
        <p>{t("planche.fluides.coudes")} {vue.coudes} / {t("planche.fluides.tes")} {e.arrivee&&"cible" in e.arrivee?1:0}</p>
      </article>}
      <div><button type="button" onClick={()=>configurer("annuler","")}><IconeSandbox nom="fermer"/>{t("planche.fluides.annuler")}</button>
      <button className="button-primary" type="button" disabled={lecture||!vue||creation} onClick={()=>configurer("valider","")}><IconeSandbox nom="coche"/>{t("planche.fluides.valider")}</button></div>
    </>}
    {!e?.element&&!e?.declaration&&<>
      <div data-fluides-declarer>
        {composant?.etat==="oui"?<p>{t("planche.fluides.declarer.choisi")} <strong translate="no">{nomComposant(composant.id)}</strong></p>
          :<p>{t(composant?.etat==="deja"?"planche.fluides.declarer.deja":"planche.fluides.declarer.choisir")}</p>}
        <button type="button" disabled={lecture||composant?.etat!=="oui"} onClick={()=>composant&&declarer(composant.id)}><IconeSandbox nom="typeComposant"/>{t("planche.fluides.declarer.titre")}</button>
      </div>
      <ElementsPoses f={f} lecture={lecture} retirer={retirer} cadrer={cadrer} nomComposant={nomComposant}/>
    </>}
  </section>;
}
