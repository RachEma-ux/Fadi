import { useEffect,useId,useMemo,useRef,useState } from "react";
import { attributsRaccourci } from "./outils-planche";
import { entreeCommande, preparerEmissionC5, empreinteModele, type Jalon, type JeuJalonC5, type Modele } from "@parcours/sandbox-planche-model";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { ApiSessionsDessin, type ProjetDessin } from "./session-dessin";
import { CompositionPaquet } from "./composition-paquet";
import { ReferencesTechniques, distinguer } from "./references-techniques";
import { SectionPliable } from "./section-pliable";
import { t } from "../messages";
import { Signature } from "./signatures-emission";
import "./planche-c3-consultation.css";
import { chargerJalon } from "./versions-stockage";
import { apiEmissionC5, type DepotC5, type EtapeC5, type ListeC5, type PieceC5 } from "./planche-c3-c5-emission-client";

const motifs:Record<string,string>={
  vue:"Sans vue enregistrée avec le jalon, un jeu qui demande une image ne peut pas être préparé.",
  repere:"La référence altimétrique du jalon manque. Choisissez le repère local.",
  choixRepere:"Choisir un repère",
  base:"Le jalon ne contient aucun point de base. Choisissez le repère local.",
  perimee:"Une vue de feuille est périmée. Le jeu entier est refusé.",
  verification:"La vérification est réservée au propriétaire du projet et à ses approbateurs.",
  revoquee:"Votre accès à ce paquet a été révoqué.",
  diffusion:"Ce paquet ne vous a pas été diffusé.",
  taille:"Cette archive dépasse la limite de 5 Mio. Préparez un jeu plus léger.",
  jeu:"Nommez le jeu et choisissez ses fichiers.",
  jalon:"Le contenu du jalon manque ou ne correspond pas à son empreinte et à son indice.",
  feuilles:"Le jalon ne contient aucune feuille.",
  gabarit:"Un gabarit documentaire du jalon est incomplet.",
  hachures:"Les hachures sont trop denses pour le PDF.",
  ifc:"Le contrôle du fichier IFC a échoué.",
  pdf:"Le contrôle du PDF a échoué.",
  surfaces:"Le jalon ne contient aucune part de surface dans la catégorie choisie.",
  caracteres:"Un nom ou un texte de l'attestation contient un caractère que le PDF ne sait pas écrire.",
  debit:"Aucune ligne de débit dans ce jalon.",
  "noms-en-double":"Deux fichiers portent le même nom.",
  empreinte:"Les empreintes ne correspondent pas. Préparez de nouveau le jeu.",
  archive:"Le contrôle de l'archive a échoué.",
  droits:"Un droit du projet manque ou une réservation empêche la décision.",
  decision:"La décision précédente manque ou a été refusée.",
  conflit:"Cette étape a déjà fait l'objet d'une autre décision.",
};
type Props={
  planche:string;jalons:readonly Jalon[];options:Omit<JeuJalonC5,"date"|"georef">;
  telecharger:(blob:Blob,nom:string)=>void;
  /** Dessin ouvert : dit si l'attestation du jalon en diffère. */
  modele?:Modele;
  /** Commande du registre lancée par son raccourci (Maj+I, Y, Maj+Y ou Z), traitée une fois par le panneau. */
  demande?:{id:"preparer-jalon"|"partager-jalon"|"publier-jalon";n:number}|null;
  traitee?:()=>void;
};
const raccourciDe=(id:string)=>attributsRaccourci(entreeCommande(id).raccourci);
const picto=(id:string)=><Pictogramme picto={entreeCommande(id).pictogramme}/>;
const decisions:Record<EtapeC5,string>={verifier:"Vérification",approuver:"Approbation",publier:"Publication"};
const commandes:Record<EtapeC5,string>={verifier:"Confirmer la vérification",approuver:"Approuver la pièce",publier:"Publier le jalon"};
const ordre:EtapeC5[]=["verifier","approuver","publier"];
const attente="Non évaluée";
function etapeSuivante(piece:PieceC5){
  return piece.decisions.some(d=>!d.accord||piece.valides?.[d.etape]!==true)?undefined:ordre.find(etape=>!piece.decisions.some(d=>d.etape===etape));
}
export function EmissionJalonC5({planche,jalons,options,modele,telecharger,demande,traitee}:Props){
  const [source,choisir]=useState("");
  const jalon=jalons.find(j=>j.id===source);
  const [pret,preparer]=useState<{cle:string;demande:DepotC5;blob:Blob;nom:string}|null>(null);
  const [projets,lister]=useState<readonly ProjetDessin[]>([]);
  const [projet,ouvrir]=useState("");
  const [liste,charger]=useState<ListeC5|null>(null);
  const [id,selectionner]=useState("");
  const [erreur,signaler]=useState("");
  const [occupe,bloquer]=useState(false);
  const actif=useRef(true);
  const enCours=useRef(false);
  const piece=liste?.pieces.find(x=>x.id===id);
  const suivante=piece&&etapeSuivante(piece);
  const aSigner=!!piece&&!!suivante&&!!liste?.droits[suivante];
  const noms=distinguer((liste?.pieces??[]).map(p=>[p.nom,p.indice].filter(Boolean).join(" · ")));
  const nomJalon=piece&&piece.planche===planche?jalons.find(j=>j.id===piece.jalon)?.nom:undefined;
  const motifPublication=useId();
  const sansVerification=liste!==null&&!liste.droits.verifier;
  const [repere,choisirRepere]=useState("");
  const ifc=options.sorties.includes("ifc");
  const attestation=options.sorties.includes("surfaces");
  const depasse=useMemo(()=>attestation&&!!modele&&!!jalon&&empreinteModele(modele)!==jalon.empreinte,[attestation,modele,jalon]);
  const cle=JSON.stringify([options,repere]);
  useEffect(()=>{signaler("");preparer(null);},[cle]);
  useEffect(()=>{choisirRepere("");},[source,ifc]);
  const depot=pret&&jalon&&pret.cle===cle&&pret.demande.jalon===source&&pret.demande.empreinte===jalon.empreinte&&pret.demande.indice===jalon.indice?pret:null;
  useEffect(()=>{
    actif.current=true;
    let courant=true;
    void new ApiSessionsDessin().projets().then(r=>{
      if(courant&&r.genre==="ok")lister(r.valeur);
    }).catch(()=>undefined);
    return ()=>{courant=false;actif.current=false;};
  },[]);
  async function agir(fn:()=>Promise<void>){
    if(enCours.current)return;
    enCours.current=true;bloquer(true);signaler("");
    try{await fn();}
    catch(e){
      const code=e instanceof Error?e.message:"";
      if(!Object.hasOwn(motifs,code)||["droits","conflit","decision"].includes(code))charger(null);
      signaler((Object.hasOwn(motifs,code)?motifs[code]:null)??"Résultat indisponible. Vérifiez la connexion et actualisez les pièces.");
    }finally{enCours.current=false;bloquer(false);}
  }
  const actualiser=async(cle:string,cible:string)=>{
    charger(null);
    if(!cle)return;
    const r=await apiEmissionC5.liste(cle);
    charger(r);selectionner(r.pieces.some(x=>x.id===cible)?cible:"");
  };
  const construire=async()=>{
    preparer(null);
    if(!jalon)return;
    if(ifc&&!repere)throw Error("choixRepere");
    const jeu={...options,georef:ifc&&repere==="geo",date:new Date().toISOString()};
    const m=await chargerJalon(planche,jalon);
    if(!actif.current)return;
    const r=preparerEmissionC5(jalon,m,jeu);
    if(!r.ok)throw Error(r.motif);
    preparer({cle,nom:r.lot.archive,blob:new Blob([r.lot.octets as BlobPart],{type:"application/zip"}),
      demande:{...jeu,planche,jalon:jalon.id,empreinte:jalon.empreinte,indice:jalon.indice,sha256:r.sha256,manifeste:r.lot.empreinteManifeste}});
  };
  const partager=async()=>{
    if(!depot||!projet)return;
    const r=await apiEmissionC5.partager(projet,depot.demande,depot.blob);
    await actualiser(projet,r.id);
  };
  const decider=async(accord:boolean)=>{
    if(!piece||!suivante)return;
    await apiEmissionC5.decider(projet,piece,suivante,accord);
    await actualiser(projet,piece.id);
  };
  const preparable=!occupe&&!!jalon&&!(ifc&&!repere)&&!!options.jeu.trim()&&options.sorties.length>0&&!options.sorties.includes("png");
  const partageable=!occupe&&!!projet&&!!depot?.demande.indice.trim()&&!!liste?.droits.deposer;
  const publiable=!occupe&&suivante==="publier"&&!!liste?.droits.publier;
  useEffect(()=>{
    if(!demande)return;
    traitee?.();
    if(demande.id==="preparer-jalon"){if(preparable)void agir(construire);}
    else if(demande.id==="partager-jalon"){if(partageable)void agir(partager);}
    else if(publiable)void agir(()=>decider(true));
  // La demande est consommée une seule fois (traitee la remet à null).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[demande]);
  return <section data-emission-jalon className="c3-dossier" onKeyDown={e=>e.stopPropagation()}>
    <SectionPliable nom="preparer-jalon" titre="Préparer depuis un jalon" resultat={jalons.length>0||undefined}
      resume={jalon?<span translate="no">{jalon.nom}{jalon.indice&&` (${jalon.indice})`}</span>:"Aucun jalon choisi"}>
    <label>Jalon du dessin<select data-jalon-source disabled={occupe} value={source} onChange={e=>{
      choisir(e.target.value);preparer(null);signaler("");selectionner("");
    }}>
      <option value="">Choisir un jalon</option>
      {jalons.map(j=><option key={j.id} value={j.id} translate="no">{j.nom} ({j.indice||j.id})</option>)}
    </select></label>
    <p>Le lot reprend le dessin figé à ce jalon. Les modifications ultérieures restent dans le dessin ouvert.</p>
    <dl><dt>Indice du jalon</dt><dd>{jalon?.indice?<span translate="no">{jalon.indice}</span>:"Non évalué"}</dd></dl>
    <p>Fichiers du jeu</p><p translate="no">{options.sorties.map(s=>s==="surfaces"?t("planche.lot.sortie.surfaces"):s.toUpperCase()).join(", ")}</p>
    {ifc&&<><label>Repère IFC du jalon<select data-repere-jalon value={repere} disabled={occupe||!jalon} onChange={e=>choisirRepere(e.target.value)}>
      <option value="">Choisir un repère</option><option value="local">Repère local</option><option value="geo">Géoréférencé</option>
    </select></label><p>Le repère est choisi pour ce jalon uniquement.</p></>}
    {depasse&&jalon&&<p role="status" className="est-alerte" data-attestation-change><IconeSandbox nom="constatAttention"/>{t("planche.attestation.change",{jalon:jalon.nom})}</p>}
    {options.sorties.includes("png")&&<div role="status"><strong>Vue nécessaire pour le PNG</strong><p>{motifs.vue}</p></div>}
    <button type="button" data-preparer-jalon data-planche-commande="preparer-jalon" {...raccourciDe("preparer-jalon")} disabled={!preparable}
      onClick={()=>void agir(construire)}>{picto("preparer-jalon")}Préparer l'archive</button>
    <SectionPliable nom="controle-manifeste" titre="Contrôle du manifeste" resume="Nom et empreinte de chaque fichier">
      <p>Chaque fichier doit correspondre à son nom et à son empreinte SHA-256. Une archive de plus de 5 Mio ne peut pas être publiée. Si une pièce manque ou diffère, la préparation du jeu entier s'arrête.</p>
    </SectionPliable>
    {!depot?<p>Choisissez un jalon et les formats à inclure. La préparation ne publie aucun fichier.</p>:<>
      <p translate="no">{depot.nom}</p>
      <button type="button" onClick={()=>telecharger(depot.blob,depot.nom)}><IconeSandbox nom="menuExporter"/>Télécharger le jeu préparé</button>
      {!depot.demande.indice.trim()&&<p>Un indice est nécessaire pour partager le jalon.</p>}
    </>}
    {jalon&&<ReferencesTechniques lignes={[[t("planche.c5.empreinte.contenu"),jalon.empreinte],...(depot?[
      [t("planche.c5.empreinte.manifeste"),depot.demande.manifeste],[t("planche.c5.empreinte.archive"),depot.demande.sha256]] as const:[])]}/>}
    </SectionPliable>
    <SectionPliable nom="publier-jalon" titre="Publier le jalon" resultat={depot?.demande.sha256??(jalons.length?undefined:true)}
      resume={piece?<span translate="no">{noms[liste!.pieces.indexOf(piece)]}</span>:"Aucune pièce choisie"}>
    {!projet&&<div role="status"><IconeSandbox nom="verrou"/><strong>Émission non évaluée</strong>
      <p>Sans projet sélectionné, les droits de vérification, d'approbation et de publication ne peuvent pas être confirmés. La publication reste bloquée.</p></div>}
    <label>Projet<select data-projet-emission value={projet} disabled={occupe} onChange={e=>{
      const cle=e.target.value;ouvrir(cle);selectionner("");void agir(()=>actualiser(cle,""));
    }}>
      <option value="">Choisir un projet accessible</option>
      {projets.map(p=><option key={p.id} value={p.id} translate="no">{p.nom}</option>)}
    </select></label>
    {projet&&<>
      <button type="button" disabled={occupe} onClick={()=>void agir(()=>actualiser(projet,id))}><IconeSandbox nom="menuHistorique"/>Actualiser les pièces</button>
      <button type="button" data-partager-jalon data-planche-commande="partager-jalon" {...raccourciDe("partager-jalon")} disabled={!partageable}
        onClick={()=>void agir(partager)}>{picto("partager-jalon")}Partager le jeu avec le projet</button>
      <label>Pièce à publier<select data-piece-emission disabled={occupe||!liste} value={id} onChange={e=>{selectionner(e.target.value);signaler("");}}>
        <option value="">Choisir une pièce partagée</option>
        {liste?.pieces.map((x,i)=><option key={x.id} value={x.id} translate="no">{noms[i]}</option>)}
      </select></label>
    </>}
    <dl><div><dt>Jalon</dt><dd>{!piece?"Non évalué":nomJalon?<span translate="no">{nomJalon}</span>:"Nom non disponible"}</dd></div>
      <div><dt>Indice</dt><dd>{piece?.indice?<span translate="no">{piece.indice}</span>:piece?.indice===null?"Indice non montré":"Non évalué"}</dd></div></dl>
    {piece&&<ReferencesTechniques lignes={[[t("planche.c5.empreinte.archive"),piece.sha256],[t("planche.c5.empreinte.manifeste"),piece.manifeste],
      [t("planche.c5.jalon"),piece.jalon]]}/>}
    {piece&&<button type="button" disabled={occupe||!liste?.droits.exporter} onClick={()=>void agir(async()=>{
      const blob=await apiEmissionC5.archive(projet,piece);
      if(actif.current)telecharger(blob,piece.nom);
    })}><IconeSandbox nom="menuExporter"/>Télécharger la pièce figée</button>}
    {piece&&(liste?.droits.approuver||liste?.droits.publier)&&<CompositionPaquet piece={piece.id} exporter={liste.droits.exporter} occupe={occupe}
      lire={rendre=>void agir(async()=>{const f=await apiEmissionC5.contenu(projet,piece);if(actif.current)rendre(f);})}/>}
    <SectionPliable nom="decisions-piece" titre="Décisions sur cette pièce" resultat={aSigner?piece!.id+suivante:undefined}
      resume={!piece?"Aucune pièce choisie":aSigner?"À signer":piece.decisions.some(d=>!d.accord)?"Pièce refusée":
        ordre.every(e=>piece.valides?.[e]&&piece.decisions.some(d=>d.etape===e))?"Publication confirmée":"Signatures en attente"}>
    <dl>{ordre.map(etape=>{
      const d=piece?.decisions.find(x=>x.etape===etape);
      const statut=etape==="verifier"&&sansVerification ? attente
        : piece?.valides?.[etape]!==true ? (etape==="approuver"?"Prérequis non valides":attente)
        : d?.accord ? "Confirmée" : null;
      return <div key={etape}><dt>{decisions[etape]}</dt><dd data-etape={etape}>{d?<>{!d.accord&&<span>Refusée</span>}{!d.accord&&statut&&" · "}{statut&&<span>{statut}</span>} · <Signature d={d}/></>:attente}</dd></div>;
    })}</dl>
    <p>Les décisions restent dans l’historique. Les prérequis sont contrôlés à chaque actualisation.</p>
    </SectionPliable>
    {sansVerification&&<p id={motifPublication} role="status">{motifs.verification}</p>}
    {liste&&((suivante&&suivante!=="verifier"&&!liste.droits[suivante])||(!piece&&!liste.droits.deposer))&&<p role="status">Émission non évaluée. Le droit requis sur ce projet manque ou est suspendu.</p>}
    {piece?.decisions.some(d=>!d.accord)&&<p>Cette pièce a été refusée. La publication reste bloquée.</p>}
    {suivante&&suivante!=="publier"&&<>
      <button type="button" disabled={occupe||!liste?.droits[suivante]} onClick={()=>void agir(()=>decider(true))}><IconeSandbox nom="coche"/>{commandes[suivante]}</button>
      <button type="button" disabled={occupe||!liste?.droits[suivante]} onClick={()=>void agir(()=>decider(false))}><IconeSandbox nom="fermer"/>Refuser cette pièce</button>
    </>}
    <button type="button" data-publier-jalon data-planche-commande="publier-jalon" {...raccourciDe("publier-jalon")} aria-describedby={sansVerification?motifPublication:undefined} disabled={!publiable} onClick={()=>void agir(()=>decider(true))}>
      {suivante==="publier"&&liste?.droits.publier?picto("publier-jalon"):<IconeSandbox nom="verrou"/>}Publier le jalon</button>
    <p>La vérification et l'approbation doivent viser le même jalon et le même manifeste.</p>
    <p>Vérifier, approuver et publier sont trois gestes distincts. Un paquet modifié est une nouvelle pièce, à vérifier de nouveau.</p>
    <SectionPliable nom="visa-feuille" titre="Pourquoi le visa de feuille ne suffit pas" resume="Portée du visa"><p>Le visa porte sur le PDF d'une feuille. Il ne valide ni l'ensemble des fichiers du lot ni les droits de publication du projet.</p></SectionPliable>
    </SectionPliable>
    {erreur&&<p role="alert">{erreur}</p>}
  </section>;
}
