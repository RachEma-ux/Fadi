import {useMemo,useState} from "react";
import {boiteOccurrence,controlerEnveloppe,empreintePlanche,entreeOutil,lireDossierConsultation,
  lireUrbanisme,NOM_BALISE_OMBRES,positionsFace,releverSurfaces,type Modele,type Vec3} from "@parcours/sandbox-planche-model";
import {lireContratK2,type ReferenceModele,type DroitsReferencesContrat} from "./planche-c3-c5-k2";
import {LOCALE} from "../../../lib/i18n";
import {Pictogramme} from "../pictogrammes/Pictogramme";

const absent="Non évaluée";
const valeur=(n:number|null,u:string)=>n===null?absent:n.toLocaleString(LOCALE,{maximumSignificantDigits:15})+" "+u;
type Ligne={nom:string;valeur:string;source:string;ids:string[]};
export function sourcesC5(m:Modele):Ligne[]{
  const d=lireDossierConsultation(m);
  const lignes:Ligne[]=[];
  if(!d)return lignes;
  const ajouter=(nom:string,v:string,source:string,ids:string[])=>{
    const trouve=ids.length>0&&ids.every(id=>Object.hasOwn(m.racine.faces,id)||Object.hasOwn(m.racine.occurrences,id));
    const valide=trouve&&source.trim()&&v!==absent;
    lignes.push({nom,valeur:valide?v:absent,source:source.trim()||absent,ids:valide?[...new Set(ids)]:[]});
  };
  if(d.rubriques.includes("surfaces")){
    const r=releverSurfaces(m);
    const face=(id:string)=>m.annotations?.locaux?.[id]?.face??"";
    for(const c of r?.categories??[]){
      const parts=r!.parts.filter(p=>p.categorie===c.categorie);
      ajouter(c.categorie,valeur(c.total,"m²"),parts.map(p=>p.source).join(", "),parts.map(p=>face(p.local)));
      for(const p of parts){
        const nom=[c.categorie,p.numero,p.nom].join(" · ");
        ajouter(nom,p.retenue===null?absent:[valeur(p.surface,"m²"),valeur(p.pourcentage,"%"),valeur(p.retenue,"m²")].join(" · "),p.source,[face(p.local)]);
      }
      for(const v of r!.comparaisons.filter(v=>v.categorie===c.categorie))
        ajouter(c.categorie+" · "+v.document,valeur(v.ecart,"m²"),v.source,parts.map(p=>face(p.local)));
    }
  }
  if(d.rubriques.includes("capacite")){
    // Un point de contrôle ou le nom de l’enveloppe n’identifie pas le maillage mesuré.
    for(const l of controlerEnveloppe(m).lignes)ajouter(l.libelle||l.id,absent,l.source,[]);
    // Une variante déclarative n'est pas une référence à un objet du modèle.
    for(const v of lireUrbanisme(m)?.variantes??[])ajouter(v.nom,valeur(v.mesure,v.unite),v.source,[]);
  }
  if(d.rubriques.includes("ombres")){
    const balises=new Set(Object.values(m.annotations?.balises??{}).filter(b=>b.nom===NOM_BALISE_OMBRES).map(b=>b.id));
    for(const o of Object.values(m.racine.occurrences)){
      if(!o.balise||!balises.has(o.balise))continue;
      const def=m.definitions[o.definition];
      ajouter(o.nom||def?.nom||o.id,def?.description||absent,o.id,[o.id]);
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
  return <section data-c5-sources>
    <h3><Pictogramme picto={entreeOutil("metre").pictogramme}/> Retrouver les objets sources</h3>
    <label>Chiffre du dossier<select value={choix} disabled={!lignes.length} onChange={e=>{choisir(e.target.value);reperer([]);}}>
      <option value="">Aucun chiffre sélectionné</option>
      {lignes.map((x,i)=><option key={i} value={i} translate="no">{x.nom}</option>)}
    </select></label>
    <p>Valeur · <span>{l?.valeur??absent}</span></p>
    <p>Source · <span>{l?.source??absent}</span></p>
    <p>Révision · <span translate="no">{lireDossierConsultation(modele)?.revision}</span></p>
    {!l?.ids.length&&<p>Aucun objet source identifié dans cette copie. La localisation reste indisponible.</p>}
    <button disabled={!l?.ids.length} onClick={()=>l&&reperer(l.ids)}>Repérer les objets sources</button>
    <button onClick={()=>reperer([])}>Revenir à la vue initiale</button>
  </section>;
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
  if(!capture?.lignes.length)return <p>Non évaluée, aucune capture K2 accessible pour cette révision.</p>;
  return <section data-c5-k2><p>Surface des faces · K2 / F11</p>
    {capture.lignes.map(l=><p key={l.cle}><span translate="no">{l.nom||l.cle}</span> · {valeur(l.faces,"m²")}</p>)}
    <strong>{valeur(capture.total.faces,"m²")}</strong>
    <p>Cette mesure géométrique ne définit aucune surface réglementaire.</p>
  </section>;
}
