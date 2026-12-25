import {useMemo,useState} from "react";
import {boiteOccurrence,designerObjets,controlerEnveloppe,empreintePlanche,entreeOutil,lireDossierConsultation,
  lireUrbanisme,NOM_BALISE_OMBRES,positionsFace,releverSurfaces,type Modele,type Vec3} from "@parcours/sandbox-planche-model";
import {lireContratK2,type ReferenceModele,type DroitsReferencesContrat} from "./planche-c3-c5-k2";
import {NOMBRES} from "../../../lib/i18n";
import {t} from "../messages";
import {Pictogramme} from "../pictogrammes/Pictogramme";
import {libelleObjet} from "./libelle-objet";
import {SectionPliable} from "./section-pliable";
import {ReferencesTechniques,distinguer} from "./references-techniques";

const absent="Non évaluée";
const valeur=(n:number|null,u:string)=>n===null?absent:n.toLocaleString(NOMBRES,{maximumSignificantDigits:15})+" "+u;
/** `taux` : pourcentage de prise en compte déclaré pour la surface, absent quand la ligne n'en porte pas. */
type Ligne={nom:string;valeur:string;source:string;taux?:string;ids:string[]};
export function sourcesC5(m:Modele):Ligne[]{
  const d=lireDossierConsultation(m);
  const lignes:Ligne[]=[];
  if(!d)return lignes;
  const ajouter=(nom:string,v:string,source:string,ids:string[],taux?:string)=>{
    const trouve=ids.length>0&&ids.every(id=>Object.hasOwn(m.racine.faces,id)||Object.hasOwn(m.racine.occurrences,id));
    const valide=trouve&&source.trim()&&v!==absent;
    lignes.push({nom,valeur:valide?v:absent,source:source.trim()||absent,ids:valide?[...new Set(ids)]:[],...(valide&&taux?{taux}:{})});
  };
  if(d.rubriques.includes("surfaces")){
    const r=releverSurfaces(m);
    const face=(id:string)=>m.annotations?.locaux?.[id]?.face??"";
    for(const c of r?.categories??[]){
      const parts=r!.parts.filter(p=>p.categorie===c.categorie);
      ajouter(c.categorie,valeur(c.total,"m²"),[...new Set(parts.map(p=>p.source))].join(", "),parts.map(p=>face(p.local)),[...new Set(parts.map(p=>valeur(p.pourcentage,"%")))].join(", "));
      for(const p of parts){
        const nom=[c.categorie,p.numero,p.nom].join(" · ");
        ajouter(nom,p.retenue===null?absent:valeur(p.retenue,"m²"),p.source,[face(p.local)],valeur(p.pourcentage,"%"));
      }
      for(const v of r!.comparaisons.filter(v=>v.categorie===c.categorie))
        ajouter(c.categorie+" · "+v.document,valeur(v.ecart,"m²"),v.source,parts.map(p=>face(p.local)));
    }
  }
  if(d.rubriques.includes("capacite")){
    // Un point de contrôle ou le nom de l’enveloppe n’identifie pas le maillage mesuré.
    for(const l of controlerEnveloppe(m).lignes)ajouter(l.libelle||"Contrôle sans nom",absent,l.source,[]);
    // Une variante déclarative n'est pas une référence à un objet du modèle.
    for(const v of lireUrbanisme(m)?.variantes??[])ajouter(v.nom,valeur(v.mesure,v.unite),v.source,[]);
  }
  if(d.rubriques.includes("ombres")){
    const nommer=designerObjets(m);
    const balises=new Set(Object.values(m.annotations?.balises??{}).filter(b=>b.nom===NOM_BALISE_OMBRES).map(b=>b.id));
    for(const o of Object.values(m.racine.occurrences)){
      if(!o.balise||!balises.has(o.balise))continue;
      const def=m.definitions[o.definition];
      ajouter(libelleObjet(nommer(o.id)),def?.description||absent,libelleObjet(nommer(o.id)),[o.id]);
    }
  }
  return lignes;
}
export function boiteSourcesC5(m:Modele,ids:string[]){
  const min={x:Infinity,y:Infinity,z:Infinity},max={x:-Infinity,y:-Infinity,z:-Infinity};
  function inclure(p:Vec3){
    for(const k of ["x","y","z"] as const){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}
  }
  for(const id of ids){
    const f=m.racine.faces[id];
    if(f){positionsFace(m.racine,f).exterieur.forEach(inclure);continue;}
    const b=boiteOccurrence(m,id);
    if(!b)return null;
    inclure(b.min);inclure(b.max);
  }
  return Number.isFinite(min.x)?{min,max}:null;
}
export function SourcesC5({modele,reperer}:{modele:Modele;reperer:(ids:string[])=>void}){
  const lignes=useMemo(()=>sourcesC5(modele),[modele]);
  const [choix,choisir]=useState("");
  const l=choix?lignes[Number(choix)]:null;
  const noms=distinguer(lignes.map(x=>x.nom));
  return <>
    <QuestionsC5 modele={modele} reperer={reperer}/>
    <div data-c5-sources><SectionPliable nom="objets-sources" titre={<><Pictogramme picto={entreeOutil("metre").pictogramme}/><span>Retrouver les objets sources</span></>}
      resume={t(lignes.length===1?"planche.c5.chiffres.un":"planche.c5.chiffres.plusieurs",{n:String(lignes.length)})}>
    <label>Chiffre du dossier<select value={choix} disabled={!lignes.length} onChange={e=>{choisir(e.target.value);reperer([]);}}>
      <option value="">Aucun chiffre sélectionné</option>
      {lignes.map((_,i)=><option key={i} value={i} translate="no">{noms[i]}</option>)}
    </select></label>
    <p>Valeur · <span>{l?.valeur??absent}</span></p>
    <p>Source · <span translate={l&&l.source!==absent?"no":undefined}>{l?.source??absent}</span></p>
    {l?.taux&&<p>{t("planche.c5.taux")} · <span translate="no">{l.taux}</span></p>}
    {!l?.ids.length&&<p>Aucun objet source identifié dans cette copie. La localisation reste indisponible.</p>}
    <button disabled={!l?.ids.length} onClick={()=>l&&reperer(l.ids)}>Repérer les objets sources</button>
    <button onClick={()=>reperer([])}>Revenir à la vue initiale</button>
    <ReferencesTechniques lignes={[[t("planche.c5.revision"),lireDossierConsultation(modele)?.revision??""],...(l?.ids??[]).map(id=>[libelleObjet(designerObjets(modele)(id)),id] as const)]}/>
  </SectionPliable></div></>;
}

export function surfacesK2C5(brut:unknown,ref:ReferenceModele,droits:DroitsReferencesContrat<ReferenceModele>|null){
  const lu=lireContratK2(brut,droits);
  if(!lu.ok)return null;
  const meme=(r:ReferenceModele)=>r.origine==="planche"&&ref.origine===r.origine&&r.id===ref.id&&r.revision===ref.revision;
  if(!meme(lu.contrat.modele))return null;
  return lu.contrat.metres.find(c=>meme(c.modele))?.mesure??null;
}

/** La frontière d'échange fournit la capture et les deux résolveurs. Le modèle ouvert
 * identifie la révision attendue, il ne donne aucun droit sur le métré. */
export function SurfacesK2C5({modele,id,echange}:{modele:Modele;id?:string;
  echange?:{brut:unknown;droits:DroitsReferencesContrat<ReferenceModele>}}){
  const capture=id&&echange?surfacesK2C5(echange.brut,
    {origine:"planche",id,revision:empreintePlanche(modele)},echange.droits):null;
  if(!capture)return <p>Non évaluée, aucune capture K2 accessible pour cette révision.</p>;
  return <section data-c5-k2><p>Surface des faces · K2 / F11</p>
    {capture.lignes.map(l=><p key={l.cle}><span translate="no">{l.nom||"—"}</span> · {valeur(l.faces,"m²")}</p>)}
    <strong>{valeur(capture.total.faces,"m²")}</strong>
    <p>Cette mesure géométrique ne définit aucune surface réglementaire.</p>
  </section>;
}

type SourceCopie={id:string;libelle:string;detail:string};
export function questionsC5(m:Modele){
  const d=lireDossierConsultation(m);
  if(!d?.revision.trim()||!d.rubriques.includes("surfaces"))return null;
  const locaux:SourceCopie[]=[],matieres:SourceCopie[]=[];
  const faces=new Set<string>(),numeros=new Set<string>(),references=new Set<string>();
  let incoherent=false,inconnu=false;
  for(const [id,l] of Object.entries(m.annotations?.locaux??{})){
    const numero=l.numero.trim();
    if(l.id!==id||!numero||!l.nom.trim()||faces.has(l.face)||numeros.has(numero)||m.racine.faces[l.face]?.id!==l.face){
      incoherent=true;
      continue;
    }
    faces.add(l.face);
    numeros.add(numero);
    locaux.push({id:l.face,libelle:"Local",detail:[numero,l.nom,l.usage].filter(Boolean).join(" · ")});
  }
  function affectation(id:string,libelle:string,ref?:string){
    if(ref===undefined)return;
    const mat=m.annotations?.materiaux[ref];
    if(!mat?.nom.trim()||mat.id!==ref){inconnu=true;return;}
    references.add(ref);
    matieres.push({id,libelle,detail:mat.nom});
  }
  for(const f of Object.values(m.racine.faces)){
    affectation(f.id,"Face recto",f.materiauRecto);
    affectation(f.id,"Face verso",f.materiauVerso);
  }
  for(const o of Object.values(m.racine.occurrences)){
    if(o.materiau!==undefined&&!m.definitions[o.definition])inconnu=true;
    affectation(o.id,"Objet",o.materiau);
  }
  const surfaces=(releverSurfaces(m)?.parts??[]).flatMap(p=>{
    const id=m.annotations?.locaux?.[p.local]?.face;
    if(!id||!faces.has(id)||!p.source.trim()||p.retenue===null)return [];
    return [{id,libelle:"Surface retenue",detail:[p.categorie,p.numero,p.nom,p.source,valeur(p.pourcentage,"%"),valeur(p.retenue,"m²")].join(" · ")}];
  });
  return {revision:d.revision,locaux:incoherent?[]:locaux,surfaces:incoherent?[]:surfaces,
    matieres:inconnu?[]:matieres,nombre:inconnu?null:references.size,incoherent,inconnu};
}

function QuestionsC5({modele,reperer}:{modele:Modele;reperer:(ids:string[])=>void}){
  const q=useMemo(()=>questionsC5(modele),[modele]);
  const [choix,choisir]=useState<"locaux"|"matieres"|"surfaces">("locaux");
  if(!q)return null;
  const lignes=q[choix];
  const ids=[...new Set(lignes.map(l=>l.id))];
  const designer=designerObjets(modele);
  const motif=choix==="matieres"?(q.inconnu?"Référence de matière incomplète.":"Aucune matière affectée à la racine."):
    q.incoherent?"Référence de local absente ou ambiguë.":choix==="locaux"?"Aucun local documenté.":"Aucune surface retenue avec source.";
  const decrits=q.locaux.length;
  return <div data-c5-questions><SectionPliable nom="questions-copie" titre={<><Pictogramme picto={{...entreeOutil("metre").pictogramme,source:"tabler",nom:"eye"}}/><span>Questions sur la copie</span></>}
    resume={decrits?<>{decrits} <span>{decrits===1?"local documenté":"locaux documentés"}</span></>:"Non évaluée"}>
    <label>Question<select style={{minHeight:44}} value={choix} onChange={e=>{
      choisir(e.target.value as typeof choix);reperer([]);
    }}>
      <option value="locaux">Combien de locaux sont décrits ?</option>
      <option value="surfaces">Quelle surface est retenue ?</option>
      <option value="matieres">Quelle matière est renseignée ?</option>
    </select></label>
    <output aria-live="polite">{!lignes.length?<><span>Non évaluée</span> · <span>{motif}</span></>:
      choix==="locaux"?<>{lignes.length} <span>{lignes.length===1?"local documenté":"locaux documentés"}</span></>:
      choix==="matieres"?<>{q.nombre} <span>{q.nombre===1?"matière à la racine":"matières à la racine"}</span></>:
      <span>Surfaces par convention</span>}</output>
    {lignes.map(l=><p key={JSON.stringify(l)}><span>{l.libelle}</span> · <span translate="no">{choix==="matieres"?libelleObjet(designer(l.id))+" · "+l.detail:l.detail}</span></p>)}
    <button disabled={!ids.length||!boiteSourcesC5(modele,ids)} onClick={()=>reperer(ids)}>Repérer les objets sources</button>
    {choix==="locaux"&&<><p>Nombre de pièces habitables non évalué.</p>
      <p>Le nombre de locaux décrits ne permet pas de déduire le nombre de pièces habitables.</p></>}
    <ReferencesTechniques lignes={[[t("planche.c5.revision"),q.revision],...ids.map(id=>[libelleObjet(designer(id)),id] as const)]}/>
  </SectionPliable></div>;
}
