/** Référence de provenance seule pour un contexte d'étude ; aucune donnée recopiée, aucun droit conféré. */
import { lireDroits, verifierUsage } from "./droits.js";
import { validerComposition } from "./composition.js";

export interface ReferenceAnalyseEtude {
  readonly analyseId: string;
  readonly zone: { readonly id: string; readonly revision: number };
  readonly carte: { readonly id: string; readonly revision: number };
  readonly couche: { readonly id: string; readonly versionId: string; readonly empreinte: string };
  readonly methode: { readonly id: "geodata-analyse-superficie"; readonly version: "2" };
}

type Refus = "donnees-incompletes" | "selection-modifiee" | "version-indisponible" | "qualification" | "droits";
type QualificationAnalyse = { readonly ok:true; readonly reference:ReferenceAnalyseEtude }
  | { readonly ok:false; readonly motif:Refus };
const objet=(x:unknown):Record<string,unknown> =>
  typeof x==="object" && x!==null && !Array.isArray(x) ? x as Record<string,unknown> : {};
const id=(x:unknown):x is string=>typeof x==="string" && /^[A-Za-z0-9_-]{1,64}$/.test(x);
const revision=(x:unknown):x is number=>typeof x==="number" && Number.isSafeInteger(x) && x>0;
const chaine=(x:unknown):x is string=>typeof x==="string" && x.trim().length>0;
const empreinte=(x:unknown):x is string=>typeof x==="string" && /^[a-f\d]{64}$/i.test(x);
const refuser=(motif:Refus):QualificationAnalyse=>({ok:false,motif});

/**
 * Pour un nouvel attachement seulement, à partir des réponses GeoData lues par l'hôte autorisé.
 * Une réouverture doit relire la référence figée ou annoncer qu'elle est indisponible ; ne jamais prendre la courante.
 * L'API destinataire doit contrôler acteur/projet/espace/audience et résoudre à nouveau droits et révisions : ni le
 * résultat de ce contrôle ni les réponses d'un client ne constituent une autorisation de transférer.
 */
export function qualifierAnalysePourEtude(entree:{
  readonly carte:unknown; readonly zone:unknown; readonly analyse:unknown; readonly couche:unknown;
  readonly audience:"personnelle"|"partagee";
  /** Qualification du lieu par l’hôte, indépendante du champ version.synthetique. */
  readonly contexte:"site-confirme"|"recette";
}):QualificationAnalyse{
  if ((entree.audience !== "personnelle" && entree.audience !== "partagee") ||
      (entree.contexte !== "site-confirme" && entree.contexte !== "recette")) return refuser("qualification");
  const c=objet(entree.carte), z=objet(entree.zone), a=objet(entree.analyse), l=objet(entree.couche);
  const v=objet(l.version), vue=objet(a.resultat), versionAnalytique=objet(vue.version);
  if(!id(c.id)||!id(z.id)||!id(a.id)||!id(l.id)||!id(v.id)||!revision(c.revision)||!revision(z.revision)||
    !empreinte(v.empreinte)||!chaine(v.licence)||!chaine(v.attribution)) return refuser("donnees-incompletes");
  if(c.etat!=="active"||z.nature!=="zone"||z.etat!=="active"||z.crs!=="EPSG:4326"||a.aRecalculer!==false||a.zoneId!==z.id||a.zoneRevision!==z.revision)
    return refuser("selection-modifiee");
  const composition=validerComposition(c.composition);
  if(!composition.ok) return refuser("donnees-incompletes");
  const calque=composition.composition.couches.find(x=>x.coucheId===l.id);
  if(!calque?.visible||calque.versionId!==v.id||a.coucheId!==l.id||a.versionId!==v.id||
    objet(vue.couche).id!==l.id||versionAnalytique.id!==v.id||versionAnalytique.empreinte!==v.empreinte||
    versionAnalytique.licence!==v.licence||versionAnalytique.attribution!==v.attribution)
    return refuser("selection-modifiee");
  if(objet(objet(c.disponibilite)[l.id]).etat!=="disponible"||v.etat!=="publiee")
    return refuser("version-indisponible");
  if(a.methode!=="geodata-analyse-superficie"||a.versionMethode!=="2"||
    objet(v.qualification).etat!=="qualifiee"||typeof v.synthetique!=="boolean"||
    (v.synthetique && entree.contexte!=="recette")||
    typeof vue.aireZoneM2!=="number"||!Number.isFinite(vue.aireZoneM2)||vue.aireZoneM2<=0||
    typeof vue.aireHorsCouvertureM2!=="number"||!Number.isFinite(vue.aireHorsCouvertureM2)||vue.aireHorsCouvertureM2<0||
    vue.aireHorsCouvertureM2>vue.aireZoneM2) return refuser("qualification");
  const droits=lireDroits(v.droits);
  if(!verifierUsage(droits,"consultation").ok||!verifierUsage(droits,"calcul").ok||
    (entree.audience==="partagee"&&!verifierUsage(droits,"partage").ok)) return refuser("droits");
  return {ok:true,reference:{analyseId:a.id,zone:{id:z.id,revision:z.revision},carte:{id:c.id,revision:c.revision},
    couche:{id:l.id,versionId:v.id,empreinte:v.empreinte},methode:{id:a.methode,version:a.versionMethode}}};
}
