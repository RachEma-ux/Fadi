import { t } from "../messages";
import { CapacitesC3 } from "./planche-c3-urbanisme";
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  controlerEnveloppe, exporterAvisSurfaces, lireAvisSurfaces, lireDossierConsultation, lireModelePlanche,
  rattacherAvisSurfaces, releverSurfaces, tracesSolairesDe, verifierAvisSurfaces,
  type Modele, type RubriqueConsultation,
} from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { lireConsultation, type LienConsultation } from "./consultations-client";
import "./planche-c3-consultation.css";

const titres = {visite:"Visite virtuelle",surfaces:"Surfaces et sources du métré",capacite:"Gabarit et capacité",ombres:"Étude d’ombres"};
const avertissement = "Décision déclarative, sans garantie d'identité numérique.";
const mesure = (n:number|null,unite:string)=>n===null?"Non évaluée":n.toLocaleString(NOMBRES,{maximumSignificantDigits:15})+" "+unite;
const libelle = (v:"valider"|"corriger")=>v==="valider"?"Valider":"Demander une correction";

export interface ChoixDossier {
  nom:string;
  rubriques:RubriqueConsultation[];
  /** Inclure la position du site ; décochée au départ, accordée par le serveur. */
  position:boolean;
}
export const DOSSIER_VIDE:ChoixDossier = {nom:"",rubriques:[],position:false};
export interface PartageDossier {
  choix:ChoixDossier;
  changer:(choix:ChoixDossier)=>void;
  modele:Modele;
  lecture:boolean;
  appliquer:(m:Modele)=>void;
}

export function ChoisirDossier({choix,changer}:PartageDossier) {
  return <section className="c3-dossier" onKeyDown={e=>e.stopPropagation()}>
    <h3>Dossier de consultation</h3>
    <p>Le lien montre le dessin, ses matières et leurs noms, ses cotes, ses textes et ses scènes. Il n’envoie que les rubriques cochées, et jamais la position du site sans la case dédiée.</p>
    {(Object.keys(titres) as RubriqueConsultation[]).map(r=><Fragment key={r}><label className="c3-case">
      <input type="checkbox" checked={choix.rubriques.includes(r) && (r!=="ombres" || choix.position)} disabled={r==="ombres" && !choix.position} data-planche-consultation-rubrique={r} onChange={e=>changer({...choix,
        rubriques:e.target.checked?[...choix.rubriques,r]:choix.rubriques.filter(x=>x!==r)})}/><span>{titres[r]}</span>
    </label>{r==="visite" && <p data-planche-consultation-visite>Ajoute les sols, les passages et les noms des niveaux et des locaux. Le client verra ces noms, et les matières du dessin.</p>}
      {r==="ombres" && choix.position && choix.rubriques.includes(r) && <p data-planche-consultation-heures>Les dates et heures des ombres de vos vues partent avec ce lien.</p>}</Fragment>)}
    <label className="c3-case"><input type="checkbox" checked={choix.position} data-planche-consultation-position onChange={e=>changer({...choix,position:e.target.checked,
      rubriques:e.target.checked?choix.rubriques:choix.rubriques.filter(r=>r!=="ombres")})}/><span>Inclure la position du site</span></label>
    <p>Montre à toute personne qui a le lien l’emplacement et le nord du projet, le terrain, la parcelle et les coordonnées écrites. L’étude d’ombres en dépend. Demande le droit d’export sur chaque projet où la Planche a été rattachée ; ce droit est relu à chaque ouverture du lien.</p>
    <label>Nom de la copie<input value={choix.nom} onChange={e=>changer({...choix,nom:e.target.value})}/></label>
  </section>;
}

function SurfacesLues({modele}:{modele:Modele}) {
  const r = releverSurfaces(modele);
  if (!r?.categories.length) return <p>Non évaluées</p>;
  return <>{r.categories.map(c=><article key={c.categorie}>
    <strong translate="no">{c.categorie}</strong> · {mesure(c.total,"m²")}
    {r.parts.filter(p=>p.categorie===c.categorie).map(p=><p key={p.cle}>
      <span translate="no">{p.numero} {p.nom} · {p.source}</span> · {mesure(p.surface,"m²")} · {mesure(p.pourcentage,"%")} · {mesure(p.retenue,"m²")}
    </p>)}
    {r.comparaisons.filter(v=>v.categorie===c.categorie).map(v=><p key={v.cle}>
      <span translate="no">{v.document} · {v.source}</span> · {mesure(v.surface,"m²")} · Écart (m²) {mesure(v.ecart,"")}
    </p>)}
  </article>)}</>;
}

function GabaritLu({modele}:{modele:Modele}) {
  const lignes = useMemo(()=>controlerEnveloppe(modele).lignes,[modele]);
  return <>{lignes.map(l=><article key={l.id}>
    <span translate="no">{l.libelle} · {l.source}</span>
    <p>{l.etat==="non-evaluee" || (l.genre==="hauteur" && !l.source.trim())?"Non évaluée":
      l.etat==="verifiee"?"Satisfait":"Critère non satisfait"}</p>
    <p>Mesure · {mesure(l.valeur,"m")}</p>
    {l.genre==="hauteur" && <p>Valeur du critère · {mesure(l.seuil,"m")}</p>}
  </article>)}<CapacitesC3 modele={modele}/></>;
}

function OmbresLues({modele}:{modele:Modele}) {
  const ombres = Object.values(modele.racine.occurrences).filter(tracesSolairesDe(modele).ombre);
  return ombres.length ? <>{ombres.map(o=>{
    const d = modele.definitions[o.definition];
    return <article key={o.id}><strong translate="no">{o.nom ?? d?.nom}</strong>
      {d?.description?<p translate="no">{d.description}</p>:<p>Non évaluée</p>}
    </article>;
  })}</>:<p>Non évaluée</p>;
}

function Decision({modele,creeLe}:{modele:Modele;creeLe:string}) {
  const [nom,signer] = useState("");
  const [date,dater] = useState("");
  const [choix,choisir] = useState("");
  const [observation,annoter] = useState("");
  const fichier = choix==="valider" || choix==="corriger"
    ? exporterAvisSurfaces(modele,creeLe,{signataire:nom,date,decision:choix,observation}) : null;
  function exporter() {
    if (!fichier) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(fichier,null,2)],{type:"application/json"}));
    a.download = "decision-surfaces.json";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  return <section>
    <h3>Décision du maître d’ouvrage</h3>
    <p>{avertissement}</p>
    <label>Nom et qualité<input value={nom} onChange={e=>signer(e.target.value)}/></label>
    <label>Date de la décision<input type="date" value={date} onChange={e=>dater(e.target.value)}/></label>
    <label>Surfaces de cette copie<select value={choix} onChange={e=>choisir(e.target.value)}>
      <option value="">Choisir la décision</option><option value="valider">Valider</option><option value="corriger">Demander une correction</option>
    </select></label>
    <label>Observation<input value={observation} onChange={e=>annoter(e.target.value)}/></label>
    <p>Le fichier est à transmettre au destinataire. Aucun envoi automatique.</p>
    <button type="button" disabled={!fichier} onClick={exporter}>Exporter la décision à transmettre</button>
  </section>;
}

export function DossierPublic({modele,creeLe}:{modele:Modele;creeLe:string}) {
  const d = lireDossierConsultation(modele);
  const [ouvert,ouvrir] = useState(false);
  const lues = d?.rubriques.filter(r=>r!=="visite") ?? [];
  // La visite a son bouton sur la vue : seule, elle n'a rien à lire ici.
  if (!d || (!lues.length && !d.position && d.rubriques.length)) return null;
  return <details className="c3-dossier c3-public" onToggle={e=>ouvrir(e.currentTarget.open)}>
    <summary>Dossier de consultation</summary>
    {ouvert && <>
      <p>{t("planche.c3.copie")} · <span translate="no">{d.revision}</span></p>
      {d.position && <p>La position du site est incluse.</p>}
      {lues.map(r=><section key={r}><h3>{titres[r]}</h3>
        {r==="surfaces"?<SurfacesLues modele={modele}/>:r==="capacite"?<GabaritLu modele={modele}/>:<OmbresLues modele={modele}/>}
      </section>)}
      {d.rubriques.includes("surfaces") && <Decision modele={modele} creeLe={creeLe}/>}
    </>}
  </details>;
}

interface ImportAvis { copie:Modele; fichier:unknown; creeLe:string }
export function RetourDossier({modele,lecture,appliquer,lien}:PartageDossier & {lien:LienConsultation|null}) {
  const [retour,recevoir] = useState<ImportAvis|null>(null);
  const [occupe,charger] = useState(false);
  const [erreur,alerter] = useState(false);
  const version=useRef(0);
  useLayoutEffect(()=>{
    recevoir(null); charger(false); alerter(false);
    return ()=>{version.current++;};
  },[lien?.jeton]);
  const historique = lireAvisSurfaces(modele);
  const avis = retour && verifierAvisSurfaces(retour.copie,retour.creeLe,modele,retour.fichier);
  async function importer(f:File) {
    if (!lien || lecture) return;
    const lectureCourante=++version.current;
    charger(true); alerter(false); recevoir(null);
    try {
      const fichier:unknown = JSON.parse(await f.text());
      if(lectureCourante!==version.current)return;
      const c = await lireConsultation(lien.jeton);
      if(lectureCourante!==version.current)return;
      const copie = lireModelePlanche(c.modele);
      if (copie && c.creeLe===lien.creeLe) recevoir({copie,creeLe:c.creeLe,fichier});
      else alerter(true);
    } catch { if(lectureCourante===version.current)alerter(true); }
    finally { if(lectureCourante===version.current)charger(false); }
  }
  return <section className="c3-dossier" onKeyDown={e=>e.stopPropagation()}>
    <h3>Rapprocher une décision</h3>
    <p>{avertissement}</p>
    {!lien && <p>Choisissez un lien actif.</p>}
    <label>Fichier de décision<input type="file" accept=".json,application/json" disabled={lecture || !lien || occupe}
      onChange={e=>{const f=e.target.files?.[0]; e.target.value=""; if(f) void importer(f);}}/></label>
    {erreur && <p role="alert">Lecture de la copie ou du fichier impossible</p>}
    {typeof avis==="string" && <p role="alert">{avis==="copie"?"Autre copie":avis==="releve"?"Relevé différent ou non évalué":"Fichier de décision invalide"}</p>}
    {avis && typeof avis!=="string" && retour && <>
      <p>Copie correspondante · Surfaces inchangées</p>
      <strong>{libelle(avis.decision)}</strong>
      <p translate="no">{avis.signataire} · {avis.date} · {avis.observation}</p>
      <button type="button" disabled={lecture || !lien} onClick={()=>{
        const resultat = rattacherAvisSurfaces(retour.copie,retour.creeLe,modele,retour.fichier);
        if (resultat && !lecture && lien) { appliquer(resultat); recevoir(null); }
        else alerter(true);
      }}>Rattacher au dossier</button>
    </>}
    {historique.map(a=><article key={a.revision}><strong>{libelle(a.decision)}</strong>
      <p translate="no">{a.revision} · {a.signataire} · {a.date} · {a.observation}</p>
    </article>)}
  </section>;
}
