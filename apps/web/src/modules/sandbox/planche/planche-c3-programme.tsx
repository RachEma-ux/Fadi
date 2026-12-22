import { ChampNombre } from "./champ-nombre";
import { t } from "../messages";
import { useMemo, useState } from "react";
import { lireNombreSaisi, lireExigences, saisirExigence, tableauLocaux, verifierProgramme,
  type Modele, type LigneProgramme, type CritereLocal, type EtatControleLocal } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_LOCAUX } from "./commandes-objets";

export type CommandeProgramme = "hauteurs-libres" | "fiche-programme";
interface Props {
  modele: Modele;
  lecture: boolean;
  commande: CommandeProgramme;
  ouvrir: (c:CommandeProgramme)=>void;
  appliquer: (m:Modele)=>void;
}
type Grandeur = LigneProgramme["grandeur"];
const libelles = {hauteur:"Hauteur sous plafond (m)",hauteurLibre:"Hauteur libre (m)",surface:"Surface (m²)",volume:"Volume (m³)"};
const unites = {hauteur:"m",hauteurLibre:"m",surface:"m²",volume:"m³"};
const sensCritere = {minimum:t("planche.c3.minimum"),maximum:t("planche.c3.maximum"),egal:t("planche.c3.egal")};
const resultat:Record<EtatControleLocal,string> = {satisfait:"Satisfait",ecart:"Critère non satisfait", "non-evalue":"Non évalué"};
const nombre = (n:number|null|undefined)=>n==null?"Non évaluée":n.toLocaleString(NOMBRES,{maximumSignificantDigits:15});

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

function Fiche({modele,lecture,commande,appliquer}:Props) {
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
  return <section>
    <h3>{hauteurs?"Hauteurs libres":"Fiche programme du local"}</h3>
    <label>Local<select value={local} onChange={e=>choisir(e.target.value)}>
      <option value="">Choisir un local</option>
      {locaux.map(({local:l})=><option key={l.id} value={l.id} translate="no">{l.numero} · {l.nom}</option>)}
    </select></label>
    {hauteurs ? <>
      <div>Hauteur sous plafond (m)<span>{nombre(ligne?.hauteur)}</span></div>
      <div>Hauteur libre (m)<span>{nombre(ligne?.hauteurLibre)}</span></div>
    </> : <label>Exigence du programme<input value={libelle} onChange={e=>nommer(e.target.value)}/></label>}
    <label>Grandeur à contrôler<select value={grandeur} onChange={e=>mesurer(e.target.value as Grandeur)}>
      {grandeurs.map(g=><option key={g} value={g}>{libelles[g]}</option>)}
    </select></label>
    <label>Critère<select value={sens} onChange={e=>orienter(e.target.value as typeof sens)}>
      <option value="">Choisir le sens</option>
      <option value="minimum">Minimum</option><option value="maximum">Maximum</option><option value="egal">Égalité</option>
    </select></label>
    <label>{t("planche.c3.valeur",{unite:unites[grandeur]})}<ChampNombre inputMode="decimal" value={texte} onChange={e=>saisir(e.target.value)}/></label>
    <label>Source du critère<input value={source} onChange={e=>citer(e.target.value)} placeholder={hauteurs?"Pièce et référence":"Fiche programme et version"}/></label>
    <div>Mesure / résultat<span>{nombre(ligne?.[grandeur])} · {resultat[bilans[entrees.length]?.etat ?? "non-evalue"]}</span></div>
    <p>Une mesure ou une source manquante laisse le contrôle non évalué.</p>
    <button disabled={lecture || !exigence} onClick={()=>exigence && enregistrer("exigence-"+crypto.randomUUID(),exigence)}>
      {hauteurs?"Contrôler les hauteurs":"Ajouter l’exigence"}</button>
    {erreur && <p role="alert">Enregistrement impossible</p>}
    {entrees.map((e,i)=>{
      const b = bilans[i]!;
      return <article key={e.cle}>
        <strong>{b.numero ?? "Local absent"} · <span translate="no">{e.libelle}</span></strong>
        <p>{libelles[e.grandeur]} · {nombre(b.mesure)} {sensCritere[e.critere.sens]} {nombre(e.critere.valeur)} · {resultat[b.etat]}</p>
        <p translate="no">{e.critere.source}</p>
        <button disabled={lecture} onClick={()=>enregistrer(e.cle,null)}>Supprimer</button>
      </article>;
    })}
  </section>;
}
