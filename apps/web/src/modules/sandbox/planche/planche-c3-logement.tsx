import { t } from "../messages";
import { useMemo, useState } from "react";
import { lireAccessibilite, lireNombreSaisi, releverUnites, saisirAccessibilite, tableauLocaux, verifierChemin,
  type CritereLocal, type EntreeAccessibilite, type EtatControleLocal, type Modele, type PassageDeclare, type Vec3 } from "@parcours/sandbox-planche-model";
import { COMMANDES_LOCAUX } from "./commandes-objets";
import { GabaritsUnite, type GabaritMontre } from "./planche-c3-gabarits";
import { Pictogramme } from "../pictogrammes/Pictogramme";

export type CommandeLogement = "unite-de-vie" | "cheminement-accessible";
const etats:Record<EtatControleLocal,string> = {satisfait:"Satisfait",ecart:"Critère non satisfait","non-evalue":"Non évalué"};
const sens = {minimum:t("planche.c3.minimum"),maximum:t("planche.c3.maximum"),egal:t("planche.c3.egal")};
interface Props {
  modele:Modele;
  lecture:boolean;
  appliquer:(m:Modele)=>void;
  commande:CommandeLogement;
  ouvrir:(c:CommandeLogement)=>void;
  montrer?:(gabarits:readonly GabaritMontre[],cadrer:readonly Vec3[]|null)=>void;
  exporter?:(csv:string,nom:string)=>void;
}

export function LogementC3({modele,lecture,appliquer,commande,ouvrir,montrer,exporter}:Props) {
  const donnees = useMemo(()=>lireAccessibilite(modele),[modele]);
  const unites = useMemo(()=>releverUnites(modele),[modele]);
  const locaux = useMemo(()=>tableauLocaux(modele).lignes.map(l=>l.local),[modele]);
  const [erreur,alerter] = useState(false);
  const [logement,nommer] = useState("");
  const [fonction,demander] = useState("");
  const [source,citer] = useState("");
  const [entree,entrer] = useState("");
  const [local,associer] = useState("");
  const [parcours,lier] = useState("");
  const [nom,identifier] = useState("");
  const [depart,partir] = useState("");
  const [arrivee,arriver] = useState("");
  const [de,depuis] = useState("");
  const [a,vers] = useState("");
  const [repere,reperer] = useState("");
  const [grandeur,preciser] = useState("");
  const [unite,unitesMesure] = useState("");
  const [mesure,mesurer] = useState("");
  const [origine,documenter] = useState("");
  const [limite,saisir] = useState("");
  const [direction,orienter] = useState<CritereLocal["sens"]|"">("");
  const [reference,justifier] = useState("");
  const [passages,tracer] = useState<PassageDeclare[]>([]);
  const [edition,modifier] = useState("");
  if (!donnees || !unites) return <p role="alert">Données de desserte illisibles</p>;
  const chemins = [...donnees.chemins];
  const choix = (titre:string,id:string,changer:(v:string)=>void)=><label>{titre}
    <select value={id} onChange={e=>changer(e.target.value)}><option value="">Choisir un local</option>
      {locaux.map(l=><option key={l.id} value={l.id} translate="no">{l.numero} · {l.nom}</option>)}
    </select></label>;
  const champ = (titre:string,v:string,changer:(v:string)=>void,decimal=false)=>
    <label>{titre}<input value={v} inputMode={decimal?"decimal":"text"} onChange={e=>changer(e.target.value)}/></label>;
  function enregistrer(cle:string,e:EntreeAccessibilite|null) {
    if (lecture) return false;
    const m = saisirAccessibilite(modele,cle,e);
    alerter(!m);
    if (m) appliquer(m);
    return !!m;
  }
  const retirer = (cle:string)=><button disabled={lecture} onClick={()=>enregistrer(cle,null)}>Supprimer</button>;
  const trajet = {depart,arrivee,passages};
  const resultat = verifierChemin(modele,trajet);
  const valeur = lireNombreSaisi(limite);
  const lu = lireNombreSaisi(mesure);
  const complet = de && a && repere.trim() && grandeur.trim() && unite.trim() && direction && reference.trim()
    && (!limite.trim() || valeur!==null) && (!mesure.trim() || (lu!==null && origine.trim()));
  const compatibles = chemins.filter(([,v])=>v.chemin.depart===entree && v.chemin.arrivee===local);
  const chemin = compatibles.find(([cle])=>cle===parcours)?.[1].chemin;
  const numero = (id:string)=>locaux.find(l=>l.id===id)?.numero ?? "—";
  return <div className="planche-c3 c3-logement">
    <nav>{(["unite-de-vie","cheminement-accessible"] as const).map(id=>{
      const c = COMMANDES_LOCAUX.find(c=>c.id===id)!;
      return <button key={id} aria-pressed={commande===id} onClick={()=>ouvrir(id)}>
        <Pictogramme picto={c.picto}/>{id==="unite-de-vie"?"Unité de vie":"Cheminement"}<kbd>{c.raccourci.split(", ").at(-1)}</kbd>
      </button>;
    })}</nav>
    {erreur && <p role="alert">Enregistrement impossible</p>}
    {commande==="unite-de-vie" && <GabaritsUnite modele={modele} lecture={lecture} appliquer={appliquer} montrer={montrer} exporter={exporter}/>}
    {commande==="unite-de-vie" ? <section>
      <h3>Unité de vie accessible</h3>
      {champ("Logement",logement,nommer)}
      {choix("Entrée du logement",entree,v=>{entrer(v);lier("");})}
      {champ("Fonction requise",fonction,demander)}
      {choix("Local associé",local,v=>{associer(v);lier("");})}
      {champ("Source de l’exigence",source,citer)}
      <label>Cheminement accessible<select value={chemin?parcours:""} onChange={e=>lier(e.target.value)}>
        <option value="">Non évalué</option>
        {compatibles.map(([cle,v])=><option translate="no" key={cle} value={cle}>{v.nom}</option>)}
      </select></label>
      <div>Desserte accessible<span>{chemin && source.trim() && fonction.trim()?etats[verifierChemin(modele,chemin).etat]:"Non évaluée"}</span></div>
      <p>Associez chaque fonction demandée à un local. Le contrôle reprend les cheminements vérifiés.</p>
      <button disabled={lecture || !logement.trim() || !fonction.trim() || !local || !entree || !source.trim()}
        onClick={()=>{
          if (enregistrer("fonction-"+crypto.randomUUID(),{genre:"fonction",logement:logement.trim(),fonction:fonction.trim(),source:source.trim(),local,entree,parcours:chemin?parcours:""})) {
            demander(""); associer(""); lier("");
          }
        }}>Vérifier l’unité de vie</button>
      {unites.map(u=><article key={u.logement}><h4><span translate="no">{u.logement}</span> · {etats[u.etat]}</h4>
        {u.lignes.map(f=><div key={f.cle}><span translate="no">{f.fonction} · {numero(f.local)} · {f.source} · {donnees.chemins.get(f.parcours)?.nom ?? "—"}</span>
          <strong> · {etats[f.etat]}</strong>{retirer(f.cle)}</div>)}
      </article>)}
    </section> : <section>
      <h3>Cheminement accessible</h3>
      {champ("Nom du cheminement",nom,identifier)}
      {choix("Départ",depart,v=>{partir(v);if (!passages.length) depuis(v);})}
      {choix("Arrivée",arrivee,arriver)}
      <h4>Passage</h4>
      {choix("Depuis",de,depuis)}{choix("Vers",a,vers)}
      {champ("Repère du passage",repere,reperer)}
      {champ("Grandeur à contrôler",grandeur,preciser)}
      {champ("Unité de mesure",unite,unitesMesure)}
      {champ("Mesure",mesure,mesurer,true)}
      {champ("Source de la mesure",origine,documenter)}
      <label>Critère<select value={direction} onChange={e=>orienter(e.target.value as typeof direction)}>
        <option value="">Choisir le sens</option><option value="minimum">Minimum</option><option value="maximum">Maximum</option><option value="egal">Égalité</option>
      </select></label>
      {champ("Valeur du critère",limite,saisir,true)}
      {champ("Source du critère",reference,justifier)}
      <button disabled={lecture || !complet} onClick={()=>{
        if (!direction || !complet) return;
        tracer([...passages,{depart:de,arrivee:a,repere,grandeur,unite,mesure:lu,sourceMesure:origine,critere:{sens:direction,valeur,source:reference}}]);
        depuis(a); vers(""); reperer(""); mesurer(""); documenter("");
      }}>Ajouter le passage</button>
      <table><thead><tr><th>Passage</th><th>Mesure</th><th>Contrôle</th></tr></thead><tbody>
        {!passages.length && <tr><td colSpan={3}>Aucun passage renseigné</td></tr>}
        {resultat.lignes.map((p,i)=><tr key={i}>
          <td translate="no">{p.repere} · {numero(p.depart)} / {numero(p.arrivee)}</td>
          <td><span translate="no">{p.grandeur} · {p.mesure ?? "—"} {p.unite} · {p.sourceMesure}</span></td>
          <td><span translate="no">{sens[p.critere.sens]} {p.critere.valeur ?? "—"} · {p.critere.source}</span> · {etats[p.etat]}
            <button disabled={lecture} onClick={()=>tracer(passages.filter((_,j)=>j!==i))}>Supprimer</button></td>
        </tr>)}
      </tbody></table>
      <div>Premier obstacle<span>{resultat.premierObstacle!==null?passages[resultat.premierObstacle]?.repere:
        resultat.ruptureFinale?"Arrivée non desservie":resultat.etat==="satisfait"?"Aucun obstacle":"Non évalué"}</span></div>
      <p>La chaîne doit être continue. Une mesure manquante ne valide jamais le passage.</p>
      <button disabled={lecture || !depart || !arrivee || !nom.trim() || !passages.length} onClick={()=>{
        if (enregistrer(edition || "voie-"+crypto.randomUUID(),{genre:"chemin",nom:nom.trim(),chemin:trajet})) {
          modifier(""); identifier(""); partir(""); arriver(""); depuis(""); tracer([]);
        }
      }}>Vérifier le cheminement</button>
      {chemins.map(([cle,v])=><article key={cle}><h4><span translate="no">{v.nom}</span> · {etats[verifierChemin(modele,v.chemin).etat]}</h4>
        <button onClick={()=>{modifier(cle); identifier(v.nom); partir(v.chemin.depart); arriver(v.chemin.arrivee);
          tracer([...v.chemin.passages]); depuis(v.chemin.passages.at(-1)?.arrivee ?? "");}}>Examiner le cheminement</button>
        {retirer(cle)}</article>)}
    </section>}
  </div>;
}
