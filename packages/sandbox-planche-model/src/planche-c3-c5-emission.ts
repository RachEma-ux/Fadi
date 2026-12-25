import { sha256Hex } from "./empreinte.js";
import { lireModelePlanche } from "./delta.js";
import { type Modele } from "./geometrie-libre.js";
import { type Jalon, type SortieLot, empreinteModele, revisionDe } from "./versions-l7.js";
import { ecrireLot, nomSortie, segmentFichier, type FichierLot } from "./lot-echange.js";
import { composerFeuille, hachuresTropDenses, pdfFeuilles, relirePdf } from "./feuilles.js";
import { etatsGabaritDocumentaire } from "./gabarits-documentaires.js";
import { dxfFeuille } from "./dxf-feuilles.js";
import { detailAttestation, pdfAttestation, releverAttestation } from "./planche-c3-attestation.js";
import { csvDebit, listeDebit } from "./debit.js";
import { controlerAvantEmissionIfc, exporterIfcStructure, relireIfcStructure, type SchemaIfc } from "./ifc-structure.js";
import { lireZip } from "./zip.js";

/** Garde technique du ZIP final, rapports et manifeste compris. */
export const LIMITE_ARCHIVE_C5 = 5 * 1024 * 1024;
export const tailleArchiveC5Valide = (octets:number) => Number.isSafeInteger(octets) && octets > 0 && octets <= LIMITE_ARCHIVE_C5;
export interface JeuJalonC5 {
  readonly jeu:string;
  readonly sorties:readonly SortieLot[];
  readonly destinataire:string;
  readonly schema:SchemaIfc;
  readonly georef:boolean;
  readonly date:string;
  /** Catégorie de l'attestation, quand la sortie « surfaces » est demandée. */
  readonly categorieSurfaces?:string|undefined;
}
const libelles = {projet:"Projet",phase:"Phase",titre:"Titre",date:"Date",numero:"Numéro",indice:"Indice",
  echelles:"Échelles",vueDessus:"Dessus",echelle:"ÉCHELLE {e}",mire:"Mire"};
const refus = <T extends string>(motif:T) => ({ok:false as const,motif});

/** Le jalon est la seule source du dessin, des feuilles et du nom. Le serveur
 * reconstitue le même ZIP avant partage et compare ses deux empreintes. */
export function preparerEmissionC5(j:Jalon, dessin:Modele|null, o:JeuJalonC5) {
  try {
    const m=lireModelePlanche(dessin);
    if(!m || empreinteModele(m)!==j.empreinte || (revisionDe(m)?.indice??"")!==j.indice) return refus("jalon");
    if(!o.jeu.trim() || !o.sorties.length || new Set(o.sorties).size!==o.sorties.length) return refus("jeu");
    // Le jeu F19 ne référence aucune vue raster reproductible. Ne jamais
    // capturer le canevas ouvert à la place de cette vue.
    if(o.sorties.includes("png")) return refus("vue");
    const date=new Date(o.date);
    const fichiers:FichierLot[]=[];
    const nom=(suffixe:string)=>nomSortie(j.nom,o.jeu,suffixe);
    const texte=(s:string)=>new TextEncoder().encode(s);
    if(o.sorties.includes("ifc")){
      // L'altitude de l'index courant n'est pas figée dans le jalon.
      if(typeof o.georef!=="boolean")return refus("choixRepere");
      if(o.georef)return refus(m.annotations?.reglages?.pointDeBase?"repere":"base");
      const options={schema:o.schema,georef:false,reference:null,nom:j.nom,maintenant:date};
      if(controlerAvantEmissionIfc(m,options).some(c=>c.niveau==="bloquant"))return refus("ifc");
      const ifc=exporterIfcStructure(m,options);
      if(!relireIfcStructure(ifc,o.schema,ifc.contenu).identique)return refus("ifc");
      fichiers.push({sortie:"ifc",nom:nom("modele.ifc"),donnees:texte(ifc.contenu),details:o.schema+", repère local"});
    }
    if(o.sorties.includes("dxf")||o.sorties.includes("pdf")){
      const feuilles=Object.values(m.annotations?.feuilles??{}).sort((a,b)=>a.numero.localeCompare(b.numero,"fr",{numeric:true}));
      if(!feuilles.length)return refus("feuilles");
      const pages=feuilles.map(f=>composerFeuille(m,f,libelles));
      for(const [i,f] of feuilles.entries()){
        const page=pages[i]!;
        if(page.fenetres.some(w=>w.perimee))return refus("perimee");
        if(etatsGabaritDocumentaire(f,page.fenetres).some(r=>r.etat!=="prete"))return refus("gabarit");
        if(o.sorties.includes("dxf"))fichiers.push({sortie:"dxf",nom:nom(segmentFichier(f.nom||f.numero)+".dxf"),
          donnees:texte(dxfFeuille(page)),details:"Feuille "+f.numero});
      }
      if(o.sorties.includes("pdf")){
        if(hachuresTropDenses(pages))return refus("hachures");
        const pdf=pdfFeuilles(pages,nom("feuilles"));
        if(relirePdf(pdf)?.pages.length!==pages.length)return refus("pdf");
        fichiers.push({sortie:"pdf",nom:nom("feuilles.pdf"),donnees:pdf,details:pages.length+(pages.length>1?" feuilles":" feuille")});
      }
    }
    if(o.sorties.includes("surfaces")){
      const releve=releverAttestation(m,o.categorieSurfaces??"");
      if(!releve)return refus("surfaces");
      const pdf=pdfAttestation(releve,{jalon:j,date,empreinte:j.empreinte});
      if(!pdf.ok)return refus(pdf.motif);
      fichiers.push({sortie:"surfaces",nom:nom("attestation-surfaces.pdf"),donnees:pdf.octets,details:detailAttestation(releve)});
    }
    if(o.sorties.includes("csv")){
      const lignes=listeDebit(m,{portee:"tout"});
      if(!lignes.length)return refus("debit");
      fichiers.push({sortie:"csv",nom:nom("debit.csv"),donnees:texte(csvDebit(lignes)),details:lignes.length+(lignes.length>1?" lignes de débit":" ligne de débit")});
    }
    if(o.sorties.some(s=>!fichiers.some(f=>f.sortie===s)))return refus("jeu");
    const r=ecrireLot(fichiers,{jeu:o.jeu,planche:j.nom,date,destinataire:o.destinataire,empreinteModele:j.empreinte,
      jalon:{id:j.id,indice:j.indice}});
    if(!r.ok)return refus(r.erreur);
    if(!tailleArchiveC5Valide(r.lot.octets.length))return refus("taille");
    const lus=lireZip(r.lot.octets);
    const lignes=r.lot.manifeste.split("\n");
    if(!lus || lus.length!==r.lot.fichiers || !lus.some(e=>e.nom==="manifeste.txt"))return refus("archive");
    for(const entree of lus){
      const hash=sha256Hex(entree.donnees);
      if(entree.nom==="manifeste.txt" ? hash!==r.lot.empreinteManifeste
        :!lignes.some(l=>l.endsWith(hash)&&l.slice(0,-64).trimEnd()===entree.nom))return refus("archive");
    }
    return {ok:true as const,lot:r.lot,sha256:sha256Hex(r.lot.octets)};
  }catch{return refus("archive");}
}
