import { UrbanismeC3 } from "./planche-c3-urbanisme";
import { COMMANDES_LOCAUX } from "./commandes-objets";
import { Fragment, useMemo, useState } from "react";
import { ECHELLES_SERIE, MOTIFS_SURFACE, compterComparaisons, composerFeuille, composerRecalcul, hachuresTropDenses, lireNombreSaisi, lireRecalcul, motifCategories, numeroFeuilleSuivant, pdfFeuilles, planSurfaces, poserPlanSurfaces,
  releverSurfaces, relirePdf, saisirSurface, svgFeuille, tableauLocaux, type LibellesFeuille, type Modele } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { t, tn } from "../messages";
import { chargerPolicesPdf } from "./polices-pdf";
import { SectionPliable } from "./section-pliable";
import "./planche-c3-surfaces.css";

type Bilan = NonNullable<ReturnType<typeof releverSurfaces>>;
const onglets = ["Contrôle", "Règles", "Plan", "Attestation"];
export const commandesSurfaces = ["confronter-surfaces", "surfaces-regles", "plan-surfaces", "attestation-surfaces"] as const;
const afficher = (n: number | null) => n === null ? "Non évaluée" : n.toLocaleString(NOMBRES,{maximumSignificantDigits:15});
const proteger = (s: string) => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function exporter(nom: string, contenu: string | Uint8Array, type = "text/html") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([contenu as BlobPart],{type}));
  a.download = nom;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function documentSurfaces(titre: string, lignes: string[], suite: string) {
  return '<!doctype html><html lang="fr"><meta charset="utf-8"><title>'+titre+'</title>'+
    '<style>body{font:16px/1.5 sans-serif;margin:6%;overflow-wrap:anywhere}svg{width:100%;max-height:55vh}p{break-inside:avoid;border-bottom:1px solid silver}</style>'+
    '<h1>'+titre+'</h1>'+lignes.map(l=>"<p>"+proteger(l)+"</p>").join("")+suite+'</html>';
}
const detail = (p: Bilan["parts"][number]) =>
  [p.categorie,p.numero,p.nom,afficher(p.surface)+" m²",afficher(p.pourcentage)+" %",p.motif ? "Non évalué : "+MOTIFS_SURFACE[p.motif] : afficher(p.retenue)+" m²",p.source].join(" · ");

/** Vignette d'une hachure du plan, telle qu'elle sera imprimée. */
function Vignette({rang}:{rang:number|null}) {
  const motif = rang===null ? null : motifCategories([rang]);
  return <svg viewBox="0 0 18 10" className="c3-vignette" aria-hidden="true">
    {motif?.familles.map((f,i)=>{
      const periode = f.tirets.reduce((a,b)=>a+b,0) || 10;
      return <Fragment key={i}>
        <defs><pattern id={`c3-vignette-${rang}`} patternUnits="userSpaceOnUse" width={periode} height={f.dy} patternTransform={`rotate(${-f.angle})`}>
          <line x2={periode} stroke="currentColor" strokeWidth=".5" strokeDasharray={f.tirets.join(" ")}/></pattern></defs>
        <rect width="18" height="10" fill={`url(#c3-vignette-${rang})`}/>
      </Fragment>;
    })}
    <rect x=".25" y=".25" width="17.5" height="9.5" fill="none" stroke="currentColor" strokeWidth=".5"/>
  </svg>;
}

const metresCarres = (n:number|null)=>n===null ? t("planche.c3.plan.non-evaluee")
  : `${n.toLocaleString(NOMBRES,{minimumFractionDigits:2,maximumFractionDigits:2})}\u00a0m²`;

function PlanSurfaces({modele,niveaux,lecture,appliquer,libelles,projet,ouvrirFeuille}:{modele:Modele;niveaux:Map<string,string>;lecture:boolean;
  appliquer:(m:Modele)=>void;libelles:LibellesFeuille;projet:string;ouvrirFeuille?:((id:string)=>void)|undefined}) {
  const sansNiveau = tableauLocaux(modele).lignes.some(l=>!l.niveau);
  const [choix,choisir] = useState<string|null>(null);
  const niveau = choix!==null && (choix==="" || niveaux.has(choix)) ? choix : niveaux.keys().next().value ?? "";
  const [echelle,mettre] = useState(100);
  const [cible,viser] = useState("");
  const [posee,noter] = useState<{feuille:string;numero:string}|null>(null);
  const [refusPdf,refuser] = useState(false);
  const plan = useMemo(()=>planSurfaces(modele,{niveau:niveau || null}),[modele,niveau]);
  const feuilles = Object.values(modele.annotations?.feuilles ?? {});
  const feuille = feuilles.some(f=>f.id===cible) ? cible : "";
  const numero = numeroFeuilleSuivant(modele);
  const nouvelle = {numero,nom:t("planche.c3.plan.nom-feuille",{niveau:niveaux.get(niveau) ?? t("planche.c3.plan.sans-niveau")}).slice(0,80),projet};
  // L'aperçu et les exports sont la feuille elle-même : ce qui est montré est ce qui sera posé.
  const apercu = useMemo(()=>{
    const r = poserPlanSurfaces(modele,{niveau:niveau || null,echelle,feuille:nouvelle},libelles);
    return r.ok ? {ok:true as const,page:composerFeuille(r.modele,r.modele.annotations!.feuilles![r.feuille]!,libelles)} : r;
  },[modele,niveau,echelle,projet]); // eslint-disable-line react-hooks/exhaustive-deps
  const pose = useMemo(()=>feuille ? poserPlanSurfaces(modele,{niveau:niveau || null,echelle,feuille},libelles) : null,
    [modele,niveau,echelle,feuille]); // eslint-disable-line react-hooks/exhaustive-deps
  const image = useMemo(()=>{
    if (!apercu.ok) return null;
    const [w] = apercu.page.fenetres;
    const boite = [w!.x-3,w!.y-3,Math.max(w!.largeur,60)+6,w!.hauteur+18];
    return svgFeuille(apercu.page).replace(/ width="[^"]*" height="[^"]*" viewBox="[^"]*"/,` viewBox="${boite.join(" ")}"`);
  },[apercu]);
  const refus = !apercu.ok ? apercu.erreur : pose && !pose.ok ? pose.erreur : null;
  const nomFichier = `plan-surfaces-${(niveaux.get(niveau) ?? "sans-niveau").normalize("NFD").replace(/[^\w-]+/g,"-")}-1-${echelle}`;
  function poser() {
    if (lecture) return;
    const r = pose ?? poserPlanSurfaces(modele,{niveau:niveau || null,echelle,feuille:nouvelle},libelles);
    if (!r.ok) return;
    appliquer(r.modele);
    noter({feuille:r.feuille,numero:r.modele.annotations!.feuilles![r.feuille]!.numero});
  }
  async function pdf() {
    if (!apercu.ok) return;
    const polices = await chargerPolicesPdf();
    const octets = hachuresTropDenses([apercu.page]) ? null : pdfFeuilles([apercu.page],nomFichier,polices ? {polices} : {});
    const relu = octets && relirePdf(octets);
    refuser(relu?.echelles.length!==1);
    if (octets && relu?.echelles.length===1) exporter(nomFichier+".pdf",octets,"application/pdf");
  }
  return <>
    <p>{t("planche.c3.plan.aide")}</p>
    <div className="c3-plan-choix">
      <label>{t("planche.c3.plan.niveau")}<select value={niveau} onChange={e=>choisir(e.target.value)} data-c3-plan-niveau>
        {(sansNiveau || !niveaux.size) && <option value="">{t("planche.c3.plan.sans-niveau")}</option>}
        {[...niveaux].map(([id,nom])=><option key={id} value={id} translate="no">{nom}</option>)}
      </select></label>
      <label>{t("planche.c3.plan.echelle")}<select value={echelle} onChange={e=>mettre(Number(e.target.value))} data-c3-plan-echelle>
        {ECHELLES_SERIE.map(e=><option key={e} value={e} translate="no">1:{e}</option>)}
      </select></label>
    </div>
    {image && <img alt={t("planche.c3.plan.apercu")} data-c3-plan-apercu src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(image)}/>}
    {plan && plan.legende.length>0 && <table className="c3-plan-table" data-c3-plan-table>
      <thead><tr>{(["categorie","surface","locaux"] as const).map(c=><th key={c} scope="col">{t(`planche.c3.plan.${c}`)}</th>)}</tr></thead>
      <tbody>{plan.legende.map(l=><tr key={l.rang ?? "sans"}>
        <td><Vignette rang={plan.zones.some(z=>l.rang!==null && z.rangs.includes(l.rang)) ? l.rang : null}/>{l.categorie===null ? t("planche.c3.plan.sans-regle") : <span translate="no">{l.categorie}</span>}</td>
        <td className={l.surface===null?"c3-non-evalue":undefined}>{metresCarres(l.surface)}</td>
        <td translate="no">{l.locaux.map(x=>(x.numero ?? t("planche.c3.plan.local-supprime"))+(x.pourcentage===100?"":`\u00a0(${x.pourcentage.toLocaleString(NOMBRES)}\u00a0%)`)).join(", ")}</td>
      </tr>)}</tbody>
    </table>}
    {plan?.partages && <p data-c3-plan-partages>{t("planche.c3.plan.partages")}</p>}
    {plan && plan.zones.length>0 && <p role={plan.concorde && plan.complet?undefined:"alert"} data-c3-plan-concorde={plan.concorde && plan.complet}>{t(!plan.concorde?"planche.c3.plan.ecart":plan.complet?"planche.c3.plan.concorde":"planche.c3.plan.incomplet")}</p>}
    {refus && <p role="alert" data-c3-plan-refus={refus}>{t(`planche.c3.plan.refus.${refus}`)}</p>}
    <label>{t("planche.c3.plan.feuille")}<select value={feuille} disabled={lecture} onChange={e=>viser(e.target.value)} data-c3-plan-feuille>
      <option value="">{t("planche.c3.plan.nouvelle",{numero})}</option>
      {feuilles.map(f=><option key={f.id} value={f.id} translate="no">{f.numero} · {f.nom}</option>)}
    </select></label>
    <button className="est-principal" data-c3-plan-poser disabled={lecture || !!refus} onClick={poser}>{t("planche.c3.plan.poser")}</button>
    {posee && <p role="status" data-c3-plan-posee>{t("planche.c3.plan.posee",{numero:posee.numero})}</p>}
    {posee && ouvrirFeuille && <button data-c3-plan-ouvrir onClick={()=>ouvrirFeuille(posee.feuille)}>{t("planche.c3.plan.ouvrir")}</button>}
    <button data-c3-plan-svg disabled={!apercu.ok} onClick={()=>apercu.ok && exporter(nomFichier+".svg",`<?xml version="1.0" encoding="UTF-8"?>\n${svgFeuille(apercu.page,{calques:true})}`,"image/svg+xml")}>{t("planche.c3.plan.svg")}</button>
    <button data-c3-plan-pdf disabled={!apercu.ok} onClick={()=>void pdf()}>{t("planche.c3.plan.pdf")}</button>
    {refusPdf && <p role="alert">{t("planche.c3.plan.refus.pdf")}</p>}
  </>;
}

/** Fichier ouvert qu'un tiers recalcule sans compte (C3.4e). Il est relu avant d'être remis : jamais un fichier que la page refuserait. */
function Recalcul({modele,bilan}:{modele:Modele;bilan:Bilan}) {
  const [refus,refuser] = useState(false);
  const locaux = new Set(bilan.parts.map(p=>p.local)).size;
  const categories = new Set(bilan.parts.map(p=>p.categorie)).size;
  function ecrire() {
    const texte = JSON.stringify(composerRecalcul(modele,new Date().toISOString()));
    const lisible = lireRecalcul(texte).ok;
    refuser(!lisible);
    // Le nom ne reprend pas celui de la Planche : le fichier part chez un tiers.
    const jour = new Date(), deux = (n:number)=>String(n).padStart(2,"0");
    if (lisible) exporter("surfaces-"+[jour.getFullYear(),deux(jour.getMonth()+1),deux(jour.getDate())].join("-")+".json",texte,"application/json");
  }
  return <SectionPliable nom="recalcul-tiers" titre={t("recalcul.panneau.titre")}
    resume={locaux ? [tn("recalcul.panneau.locaux",locaux),tn("recalcul.panneau.categories",categories),tn("recalcul.panneau.citees",bilan.comparaisons.length)].join(", ") : t("recalcul.panneau.vide")}>
    <p>{t("recalcul.panneau.aide")}</p>
    {refus && <p role="alert">{t("recalcul.panneau.refus")}</p>}
    <button disabled={!locaux} onClick={ecrire}>{t("recalcul.panneau.exporter")}</button>
    <a className="c3-recalcul-page" href="/recalcul-surfaces" target="_blank" rel="noopener">{t("recalcul.panneau.ouvrir")}</a>
  </SectionPliable>;
}

function Attestation({bilan,modele}:{bilan:Bilan;modele:Modele}) {
  const [nom,signer] = useState("");
  const [date,dater] = useState("");
  const {parts,categories,comparaisons} = bilan;
  const sources = [...new Set(parts.map(p=>p.source))];
  const compte = compterComparaisons(comparaisons);
  const lignes = [...parts.map(detail),
    ...new Set(parts.flatMap(p=>p.texte ? ["Texte cité · "+p.source+" · « "+p.texte+" »"] : [])),...categories.map(c=>c.categorie+" · "+afficher(c.total)+" m²"),
    ...comparaisons.map(c=>[c.document,c.source,c.categorie,"Cité "+afficher(c.surface)+" m²","Maquette "+afficher(c.maquette)+" m²","Écart "+afficher(c.ecart)+" m²"].join(" · "))];
  return <>
    <SectionPliable nom="surfaces-sources" titre={t("recalcul.panneau.source-metre")} resume={tn("recalcul.panneau.sources",sources.length)}>
      <p translate="no">{sources.join(" · ") || "—"}</p>
    </SectionPliable>
    <SectionPliable nom="surfaces-comparaisons" titre={t("recalcul.panneau.comparaisons")} alerte={compte.ecarts+compte.nonEvaluees>0}
      resume={compte.nonEvaluees===comparaisons.length ? "Non évaluées" : [tn("recalcul.panneau.ecarts",compte.ecarts),...(compte.nonEvaluees ? [tn("recalcul.panneau.non-evaluees",compte.nonEvaluees)] : [])].join(", ")}>
    {comparaisons.map(c=><p key={c.cle}><span translate="no">{c.categorie} · {c.source}</span> · {afficher(c.ecart)} m²</p>)}
    {!comparaisons.length && <p>Non évaluées</p>}
    </SectionPliable>
    <Recalcul modele={modele} bilan={bilan}/>
    <label>Nom et qualité du signataire<input value={nom} onChange={e=>signer(e.target.value)}/></label>
    <label>Date<input type="date" value={date} onChange={e=>dater(e.target.value)}/></label>
    <p>Le document laisse un espace pour la signature.</p>
    <button disabled={!nom.trim() || !date || !parts.length || categories.some(c=>c.total===null)}
      onClick={()=>exporter("attestation.html",documentSurfaces("Attestation des surfaces",[...lignes,nom,date],"<h2>Signature</h2>"))}>Préparer l’attestation à signer</button>
  </>;
}

export function SurfacesC3({modele,lecture,appliquer,onglet,ouvrir,plancheId,libelles,projet="",ouvrirFeuille}:{plancheId?:string;libelles:LibellesFeuille;projet?:string;ouvrirFeuille?:(id:string)=>void;onglet:number;ouvrir:(i:number)=>void;modele:Modele;lecture:boolean;appliquer:(m:Modele)=>void}) {

  const [categorie,classer] = useState("");
  const [local,choisir] = useState("");
  const [source,citer] = useState("");
  const [regle,justifier] = useState("");
  const [surface,saisir] = useState("");
  const [part,doser] = useState("");
  const [document,designer] = useState<"notice"|"cerfa">("notice");
  const [erreur,alerter] = useState(false);
  const bilan = useMemo(()=>releverSurfaces(modele),[modele]);
  const locaux = useMemo(()=>tableauLocaux(modele).lignes,[modele]);
  const niveaux = new Map<string,string>();
  for (const l of locaux) if (l.niveau) niveaux.set(l.niveau.id,l.niveau.nom);
  if (!bilan) return <p role="alert">Relevé de surfaces illisible</p>;
  const cat = categorie.trim();
  const total = bilan.categories.find(c=>c.categorie===cat)?.total ?? null;
  const mesure = lireNombreSaisi(surface);
  const taux = lireNombreSaisi(part);
  const existante = bilan.parts.find(p=>p.local===local && p.categorie===cat);
  function enregistrer(m:Modele|null) {
    alerter(!m);
    if (m && !lecture) appliquer(m);
  }
  const retirer = (cle:string) => <button disabled={lecture} onClick={()=>enregistrer(saisirSurface(modele,cle,null))}>Supprimer</button>;
  return <div className="planche-c3 c3-surfaces">
    <h3><Pictogramme picto={COMMANDES_LOCAUX.find(c=>c.id===commandesSurfaces[onglet])!.picto}/>{t("planche.locaux.surfaces")}</h3>
    <nav>{onglets.map((nom,i)=><button key={nom} aria-pressed={i===onglet} onClick={()=>ouvrir(i)}>{nom}</button>)}</nav>
    {erreur && <p role="alert">Enregistrement impossible</p>}
    <section>
    {onglet===0 && <>
      <label>Document<select value={document} onChange={e=>designer(e.target.value==="notice"?"notice":"cerfa")}><option value="notice">Notice</option><option value="cerfa">Cerfa</option></select></label>
      <label>Pièce et page<input value={source} onChange={e=>citer(e.target.value)}/></label>
      <label>Surface à vérifier<select value={cat} onChange={e=>classer(e.target.value)}>
        <option value="">Choisir une catégorie</option>
        {bilan.categories.map(c=><option translate="no" key={c.categorie} value={c.categorie}>{c.categorie}</option>)}
      </select></label>
      <label>Surface citée (m²)<input inputMode="decimal" value={surface} onChange={e=>saisir(e.target.value)}/></label>
      <p>Maquette (m²) <strong>{afficher(total)}</strong></p>
      <p>Écart (m²) <strong>{total===null || mesure===null || mesure<0 ? "Non évalué" : afficher(total-mesure)}</strong></p>
      <p>Sans règle sourcée ou sans mesure, la comparaison reste non évaluée.</p>
      <button disabled={lecture || !source.trim() || !bilan.categories.some(c=>c.categorie===cat) || mesure===null || mesure<0}
        onClick={()=>{if (mesure!==null) enregistrer(saisirSurface(modele,"surface-"+crypto.randomUUID(),{genre:"citation",document,categorie:cat,source,surface:mesure}));}}>Enregistrer la comparaison</button>
      {bilan.comparaisons.map(c=><article key={c.cle}><span translate="no">{c.document} · {c.source} · {c.categorie}</span> · {afficher(c.surface)} m²
        <p>Écart (m²) <strong>{afficher(c.ecart)}</strong></p>{retirer(c.cle)}</article>)}
    </>}
    {onglet===1 && <>
      <label>Catégorie<input value={categorie} placeholder="SU, SUB ou catégorie saisie" onChange={e=>classer(e.target.value)}/></label>
      <label>Source de la règle<input value={regle} onChange={e=>justifier(e.target.value)}/></label>
      <label>Local<select value={local} onChange={e=>choisir(e.target.value)}>
        <option value="">{locaux.length?"Choisir un local":"Aucun local disponible"}</option>
        {locaux.map(({local:l})=><option translate="no" value={l.id} key={l.id}>{l.numero} · {l.nom}</option>)}
      </select></label>
      <label>Part de la surface à retenir (%)<input inputMode="decimal" value={part} onChange={e=>doser(e.target.value)}/></label>
      <p>Précisez les locaux et leur part pour chaque catégorie. Aucune règle n’est fournie par défaut.</p>
      <button disabled={lecture || !cat || !regle.trim() || !locaux.some(l=>l.local.id===local) || taux===null || taux<0 || taux>100}
        onClick={()=>{if (taux!==null) enregistrer(saisirSurface(modele,existante?.cle ?? "surface-"+crypto.randomUUID(),{genre:"part",local,categorie:cat,source:regle,pourcentage:taux}));}}>
        {existante?"Remplacer la règle":"Enregistrer la règle"}</button>
      {bilan.parts.map(p=><article key={p.cle}><span translate="no">{detail(p)}</span>{retirer(p.cle)}</article>)}
    </>}
    {onglet===2 && <PlanSurfaces modele={modele} niveaux={niveaux} lecture={lecture} appliquer={appliquer} libelles={libelles} projet={projet} ouvrirFeuille={ouvrirFeuille}/>}
    {onglet===3 && <Attestation bilan={bilan} modele={modele}/>}
    </section>
    {plancheId && onglet===1 && <UrbanismeC3 key={plancheId} plancheId={plancheId} modele={modele} lecture={lecture} appliquer={appliquer}/>}
  </div>;
}
