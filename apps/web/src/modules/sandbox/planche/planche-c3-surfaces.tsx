import { UrbanismeC3 } from "./planche-c3-urbanisme";
import { COMMANDES_LOCAUX } from "./commandes-objets";
import { useMemo, useState } from "react";
import { MOTIFS_SURFACE, compterComparaisons, composerRecalcul, lireNombreSaisi, lireRecalcul, releverSurfaces, saisirSurface, tableauLocaux, type Modele } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { t, tn } from "../messages";
import { SectionPliable } from "./section-pliable";
import "./planche-c3-surfaces.css";

type Bilan = NonNullable<ReturnType<typeof releverSurfaces>>;
const onglets = ["Contrôle", "Règles", "Plan", "Attestation"];
export const commandesSurfaces = ["confronter-surfaces", "surfaces-regles", "plan-surfaces", "attestation-surfaces"] as const;
const afficher = (n: number | null) => n === null ? "Non évaluée" : n.toLocaleString(NOMBRES,{maximumSignificantDigits:15});
const proteger = (s: string) => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function exporter(nom: string, contenu: string, type = "text/html") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([contenu],{type}));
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

function PlanSurfaces({parts,niveaux}:{parts:Bilan["parts"]; niveaux:Map<string,string>}) {
  const [niveau,choisir] = useState("");
  const lignes = parts.filter(p=>(p.niveau ?? "")===niveau);
  const categories = [...new Set(lignes.map(p=>p.categorie))];
  const points = lignes.flatMap(p=>p.contour?.exterieur ?? []);
  const xs = points.map(v=>v.x), ys = points.map(v=>-v.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  const largeur = Math.max(...xs)-x, hauteur = Math.max(...ys)-y;
  const pas = Math.max(largeur,hauteur)/40;
  const nom = niveaux.get(niveau) ?? "Sans niveau";
  // Chaque catégorie est dessinée séparément afin de conserver les superpositions.
  const dessins = categories.map((categorie,i)=>{
    const groupe = lignes.filter(p=>p.categorie===categorie);
    const chemins = groupe.map(p=>{
      if (!p.contour) return "";
      const d = [p.contour.exterieur,...p.contour.trous].map(b=>"M"+b.map(v=>v.x+" "+(-v.y)).join("L")+"Z").join("");
      return '<path d="'+d+'" fill-rule="evenodd" stroke="currentColor" stroke-width="'+pas/7+'" fill="url(#metre'+i+')"><title>'+proteger(detail(p))+'</title></path>';
    }).join("");
    const svg = chemins && '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x-pas,y-pas,largeur+2*pas,hauteur+2*pas].join(" ")+'"><defs><pattern id="metre'+i+'" patternUnits="userSpaceOnUse" width="'+pas+'" height="'+pas+'" patternTransform="rotate('+(30+i*137.5)+')"><path d="M0 0V'+pas+'" stroke="currentColor" stroke-width="'+pas/3+'"/></pattern></defs>'+chemins+'</svg>';
    return {categorie,groupe,svg};
  });
  const contenu = dessins.map(d=>'<h2>'+proteger(d.categorie)+'</h2>'+d.svg+d.groupe.map(p=>'<p>'+proteger(detail(p))+'</p>').join("")).join("");
  return <>
    <label>Niveau<select value={niveau} onChange={e=>choisir(e.target.value)}>
      <option value="">Sans niveau</option>
      {[...niveaux].map(([id,nom])=><option key={id} value={id}>{nom}</option>)}
    </select></label>
    <h3>Hachures par catégorie</h3>
    {!lignes.length && <p>Aucune part à ce niveau</p>}
    {dessins.map(d=><article key={d.categorie}>
      <strong translate="no">{d.categorie}</strong>
      {d.svg && <img alt="Plan des surfaces" src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(d.svg)}/>}
      {d.groupe.map(p=><p key={p.cle} translate="no">{detail(p)}</p>)}
    </article>)}
    <button disabled={!points.length} onClick={()=>exporter("surfaces.html",documentSurfaces("Plan des surfaces",[nom],contenu))}>Exporter le plan des surfaces</button>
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

export function SurfacesC3({modele,lecture,appliquer,onglet,ouvrir,plancheId}:{plancheId?:string;onglet:number;ouvrir:(i:number)=>void;modele:Modele;lecture:boolean;appliquer:(m:Modele)=>void}) {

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
    {onglet===2 && <PlanSurfaces parts={bilan.parts} niveaux={niveaux}/>}
    {onglet===3 && <Attestation bilan={bilan} modele={modele}/>}
    </section>
    {plancheId && onglet===1 && <UrbanismeC3 key={plancheId} plancheId={plancheId} modele={modele} lecture={lecture} appliquer={appliquer}/>}
  </div>;
}
