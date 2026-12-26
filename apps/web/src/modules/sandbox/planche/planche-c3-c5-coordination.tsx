import { t } from "../messages";
import { useEffect, useMemo, useState } from "react";
import {
  entreeCommande, comparerSeancesC5, confirmerLocalC5, conserverSeanceC5, deciderSeanceC5, grilleVisiteC5,
  descriptionVariante, lireNombreSaisi, observerLocalC5, pieceVisaC5, referencesDe, releverSeanceC5, seancesC5, varianteComptee,
  type Modele, type Reference, type ConflitC5,
} from "@parcours/sandbox-planche-model";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import "./planche-c3-site.css";

interface Projet { modele:Modele; lecture:boolean; appliquer:(m:Modele)=>void }
interface Props extends Projet {
  reference:Reference|null;
  choisir:(id:string)=>void;
  positions?:Float32Array|undefined;
  reperer:(piece:NonNullable<ReturnType<typeof pieceVisaC5>>|null)=>void;
  /** Commande du registre lancée par son raccourci (Maj+I, J ou Q), traitée une fois par le panneau. */
  demande?:{id:"reperer-ecarts-visa"|"piece-visa";n:number}|null;
  traitee?:()=>void;
}
const toucheDe=(id:string)=>entreeCommande(id).raccourci?.split(", ").at(-1) ?? "";
const absent=t("planche.c3.absent");
const echec="Enregistrement impossible. Vérifier les données et la capacité du dessin.";
function exporter(nom:string,x:unknown) {
  const a=document.createElement("a");
  a.download=nom+".json";
  a.href=URL.createObjectURL(new Blob([JSON.stringify(x,null,2)],{type:"application/json"}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function Visa({modele,reference,positions,reperer,choisir,demande,traitee}:Props) {
  const [texte,saisir]=useState(reference?.tolerance?.toString()??"");
  const [source,citer]=useState("");
  const [controle,poser]=useState<{modele:Modele;piece:ReturnType<typeof pieceVisaC5>}|null>(null);
  const piece=controle?.modele===modele?controle.piece:null;
  const seuil=lireNombreSaisi(texte);
  function effacer() { poser(null);reperer(null); }
  function verifier() {
    if (!reference || !positions) return;
    const resultat=pieceVisaC5(modele,reference,positions,seuil,source);
    poser({modele,piece:resultat});
    reperer(resultat);
  }
  const reperable=!!positions && !!reference && !reference.nuage;
  useEffect(()=>{
    if (!demande) return;
    traitee?.();
    if (demande.id==="reperer-ecarts-visa") { if (reperable) verifier(); }
    else if (piece) exporter("visa",piece);
  // La demande est consommée une seule fois (traitee la remet à null).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[demande]);
  return <section>
    <h4>Écarts pour le visa</h4>
    <label>Maquette partenaire<select disabled={!reference} value={reference?.id??""} onChange={e=>{effacer();choisir(e.target.value);}}>
      {!reference && <option value="">Aucune référence chargée</option>}
      {referencesDe(modele).map(r=><option translate="no" key={r.id} value={r.id}>{r.nom}</option>)}
    </select></label>
    <div>Version et empreinte<span translate="no">{reference?reference.version+" / "+reference.fichier.empreinte:absent}</span></div>
    <div>Placement local (m)<span>{reference?[reference.placement.x,reference.placement.y,reference.placement.z].join(" / "):absent}</span></div>
    <label>Tolérance (m)<input inputMode="decimal" value={texte} onChange={e=>{effacer();saisir(e.target.value);}}/></label>
    <label>Source de la tolérance<input value={source} onChange={e=>{effacer();citer(e.target.value);}}/></label>
    <div>Écart maximal (m)<span>{piece?.max??absent}</span></div>
    <div>Points hors tolérance<span>{piece?.horsTolerance?.length??absent}</span></div>
    <p>Sans tolérance sourcée, aucun dépassement n’est jugé.</p>
    {reference && (!positions || reference.nuage) && <p>Maillage de référence indisponible</p>}
    {controle && !piece && <p role="status">{controle.modele!==modele?"Dessin modifié, refaire le contrôle":"Aucun point ou triangle exploitable"}</p>}
    <button type="button" data-planche-commande="reperer-ecarts-visa" disabled={!reperable} onClick={verifier}>
      <Pictogramme picto={entreeCommande("reperer-ecarts-visa").pictogramme}/>Repérer les écarts<kbd>{toucheDe("reperer-ecarts-visa")}</kbd></button>
    <button type="button" data-planche-commande="piece-visa" disabled={!piece} onClick={()=>piece && exporter("visa",piece)}>
      <Pictogramme picto={entreeCommande("piece-visa").pictogramme}/>Préparer la pièce de visa<kbd>{toucheDe("piece-visa")}</kbd></button>
    {piece && <details><summary>Distances par point</summary>
      {piece.distances.map(d=><p key={d.point}>{d.local.join(", ")} m / {d.distance} m / {d.depassement===null?absent:d.depassement?"Hors tolérance":"Dans la tolérance"}</p>)}
    </details>}
  </section>;
}
const etats={retrouve:"Retrouvé",nouveau:"Nouveau","non-retrouve":"Non retrouvé, à vérifier","a-verifier":"À vérifier"};
function detail(c:ConflitC5) { return [c.a??absent,c.b??absent,c.longueur+" m"].join(" / "); }

function Synthese({modele,lecture,appliquer}:Projet) {
  const [a,familleA]=useState(""),[b,familleB]=useState("");
  const [ancien,preceder]=useState(""),[courant,examiner]=useState("");
  const [decision,noter]=useState(""),[erreur,signaler]=useState("");
  const balises=Object.values(modele.annotations?.balises??{});
  const seances=useMemo(()=>seancesC5(modele),[modele]);
  const avant=seances.find(s=>s.id===ancien),apres=seances.find(s=>s.id===courant);
  const rapport=avant && apres && avant.id!==apres.id ? comparerSeancesC5(avant,apres):null;
  function relever() {
    const s=releverSeanceC5(modele,a,b,new Date().toISOString(),"s"+crypto.randomUUID());
    if (!s) return signaler("Aucune famille exploitable ou profondeur de dessin incompatible");
    const m=conserverSeanceC5(modele,s);
    if (!m) return signaler(echec);
    appliquer(m);preceder(courant);examiner(s.id);noter("");signaler("");
  }
  function consigner() {
    const m=deciderSeanceC5(modele,courant,decision);
    if (!m) return signaler(echec);
    appliquer(m);noter("");signaler("");
  }
  return <section><h4>Suivi entre séances</h4>
    {(["Famille à contrôler","Famille en regard"] as const).map((titre,i)=><label key={titre}>{titre}
      <select value={i?b:a} onChange={e=>(i?familleB:familleA)(e.target.value)}>
        <option value="">{i?"Dans la même famille":"Choisir les balises"}</option>
        {balises.map(x=><option translate="no" key={x.id} value={x.id}>{x.nom}</option>)}
      </select></label>)}
    <button type="button" disabled={lecture || !a} onClick={relever}>Relever les conflits de la séance</button>
    {erreur && <p role="alert">{erreur}</p>}
    {["Séance précédente","Séance à examiner"].map((titre,i)=><label key={titre}>{titre}
      <select value={i?courant:ancien} onChange={e=>{(i?examiner:preceder)(e.target.value);noter("");signaler("");}}>
        <option value="">{absent}</option>
        {seances.map(s=><option key={s.id} value={s.id} disabled={s.id===(i?ancien:courant)}>{s.date} / {s.revision}</option>)}
      </select></label>)}
    <div>Conflits retrouvés<span>{rapport?.lignes.filter(l=>l.etat==="retrouve").length??absent}</span></div>
    <div>À rapprocher<span>{rapport?.lignes.filter(l=>l.etat==="a-verifier" || l.etat==="non-retrouve").length??absent}</span></div>
    <p>Un conflit absent du relevé suivant reste à vérifier. Une identité manquante ou ambiguë empêche le rapprochement automatique.</p>
    {apres && <article>
      <strong>Objets IFC par GlobalId</strong>
      {apres.tronque && <p role="alert">Relevé tronqué</p>}
      {rapport && !rapport.comparable && <p>Portées différentes ou relevé incomplet</p>}
      {rapport?rapport.lignes.map((l,i)=><p key={i}>{etats[l.etat]} / {detail((l.apres??l.avant)!)}</p>):
        apres.conflits.map((c,i)=><p key={i}>{detail(c)}</p>)}
      {!apres.tronque && !apres.conflits.length && <p>Aucune traversée relevée</p>}
      <p>{apres.decision??absent}</p>
    </article>}
    <label>Décision de séance<input disabled={lecture || !apres} value={decision} onChange={e=>noter(e.target.value)}/></label>
    <button type="button" disabled={lecture || !apres || !decision.trim()} onClick={consigner}>Consigner la décision</button>
    <button type="button" disabled={!apres} onClick={()=>exporter("rapport-conflits",{avant,apres,rapport})}>Exporter le rapport</button>
    <button type="button" disabled={!apres || !!decision.trim()} onClick={()=>exporter("compte-rendu",{seances:[avant,apres].filter(Boolean),rapport})}>Préparer le compte rendu</button>
  </section>;
}
export function CoordinationC5(p:Props) {
  const [conflits,ouvrir]=useState(false);
  return <div className="planche-c3 c5-coordination">
    <nav>
      <button type="button" aria-pressed={!conflits} onClick={()=>ouvrir(false)}><Pictogramme picto={entreeCommande("references").pictogramme}/>Référence</button>
      <button type="button" aria-pressed={conflits} onClick={()=>ouvrir(true)}><Pictogramme picto={entreeCommande("comparer").pictogramme}/>Conflits</button>
    </nav>
    <div hidden={conflits}><Visa key={p.reference?.id} {...p}/></div>
    <div hidden={!conflits}><Synthese {...p}/></div>
  </div>;
}

type Ligne=ReturnType<typeof grilleVisiteC5>["sansLocal"][number];
const texteReserve=(r:Ligne)=>[r.numero,r.lot??absent,r.entreprise??absent,r.description??absent,
  r.statut==="ouverte"?"Ouverte":"Levée",r.echeance??absent].join(" / ");
export function VisiteC5({modele,lecture,appliquer}:Projet) {
  const grille=useMemo(()=>grilleVisiteC5(modele),[modele]);
  const [local,choisir]=useState(""),[reserve,viser]=useState("");
  const [observation,saisir]=useState(""),[erreur,signaler]=useState(false);
  const [voir,montrer]=useState(false);
  const ligne=grille.locaux.find(l=>l.id===local);
  const libres=grille.sansLocal;
  function enregistrer(m:Modele|null) {
    signaler(!m);
    if (m) appliquer(m);
  }
  function imprimer() {
    const win=window.open("","_blank");
    if (!win) return signaler(true);
    const doc=win.document;
    const ajouter=(tag:string,texte:string)=>{
      const el=doc.createElement(tag);
      el.textContent=texte;
      doc.body.appendChild(el);
    };
    ajouter("h1","Visite par local");
    const variante=varianteComptee(modele);
    if (variante!==undefined) ajouter("p",descriptionVariante(variante));
    ajouter("p","Numéro / Lot / Entreprise / Description / État / Échéance");
    for (const l of grille.locaux) {
      ajouter("h2",[l.numero,l.nom,l.niveau??absent].join(" / "));
      for (const r of l.reserves) ajouter("p",texteReserve(r));
      ajouter("p",l.observation??absent);
    }
    ajouter("h2","Sans rattachement");
    for (const r of libres) ajouter("p",texteReserve(r));
    if (grille.autreVariante.length) {
      ajouter("h2","Rattachées à une autre variante");
      for (const r of grille.autreVariante) ajouter("p",texteReserve(r));
    }
    win.print();
  }
  return <div className="planche-c3 c5-opr"><section>
    <h4><Pictogramme picto={entreeCommande("reserves").pictogramme}/> Visite par local</h4>
    <label>Local<select value={local} onChange={e=>{choisir(e.target.value);viser("");saisir("");}}>
      <option value="">{grille.locaux.length?"Choisir le local":"Aucun local chargé"}</option>
      {grille.locaux.map(l=><option translate="no" key={l.id} value={l.id}>{l.numero} / {l.nom}</option>)}
    </select></label>
    <div>Niveau<span>{ligne?.niveau??absent}</span></div>
    <div>Réserves ouvertes<span>{ligne?.reserves.filter(r=>r.statut==="ouverte").length??absent}</span></div>
    <div>Réserves levées<span>{ligne?.reserves.filter(r=>r.statut==="levee").length??absent}</span></div>
    <div>Sans rattachement<span>{libres.length}</span></div>
    {grille.autreVariante.length>0 && <div data-c5-autre-variante>Rattachées à une autre variante<span>{grille.autreVariante.length}</span></div>}
    {ligne?.reserves.map(r=><p key={r.id}>{texteReserve(r)}</p>)}
    <p>Les rattachements incertains restent à confirmer.</p>
    <label>Réserve à rattacher<select value={reserve} disabled={lecture || !ligne} onChange={e=>viser(e.target.value)}>
      <option value="">{absent}</option>
      {libres.map(r=><option translate="no" key={r.id} value={r.id}>{texteReserve(r)}</option>)}
    </select></label>
    <button type="button" disabled={lecture || !ligne || !libres.some(r=>r.id===reserve)}
      onClick={()=>{enregistrer(confirmerLocalC5(modele,reserve,local));viser("");}}>Confirmer le rattachement au local</button>
    {ligne?.observation && <p>{ligne.observation}</p>}
    <label>Observation de visite<input value={observation} disabled={lecture || !ligne} onChange={e=>saisir(e.target.value)}/></label>
    <button type="button" disabled={lecture || !ligne || !observation.trim()} onClick={()=>{
      const m=observerLocalC5(modele,local,observation);
      enregistrer(m);if (m) saisir("");
    }}>Consigner l’observation</button>
    {erreur && <p role="alert">{echec}</p>}
    <button type="button" aria-expanded={voir} disabled={!libres.length} onClick={()=>montrer(!voir)}>Examiner les réserves sans local</button>
    {voir && libres.map(r=><p key={r.id}>{texteReserve(r)}</p>)}
    <button type="button" disabled={!grille.locaux.length || !!observation.trim()} onClick={imprimer}>Préparer la grille de visite</button>
  </section></div>;
}
