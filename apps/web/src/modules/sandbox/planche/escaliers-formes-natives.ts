/** Point d'entrée nommé de la carte officielle : pas une capacité générique du SDK. */
import { concevoirEscalierV2, courbeLibreDeLaSelection, echantillonner, hauteurAFranchir, niveauFini, lireEscalierNatifParOccurrence, repartirTrajetEscalier,
  type Id, type ParametresTypologieEscalierV2, type ImplantationEscalierV2 } from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs, type ContextePose } from "./escaliers-droit-raccord-hote";
import { creerConfirmationEscalierDroitHote } from "./escaliers-droit-confirmation-hote";
import type { ReponseActionPanneau } from "./extensions-installees";

export const ACTION_FORME_NATIF = "poser-forme-escalier-native";
export const ACTION_EDITER_FORME_NATIF = "modifier-forme-escalier-native";
const formes = ["palier","l","u","balance","helicoidal","courbe"] as const;
type Forme = typeof formes[number];

export async function poserOuModifierFormeNative(o: ContextePose & { selection: () => readonly Id[] }, edition: boolean): Promise<ReponseActionPanneau> {
  const t=(fr:string,en:string)=>o.langue==="en"?en:fr;
  const refus=(detail:string):ReponseActionPanneau=>({ok:false,erreur:"pose_native_indisponible",detail});
  const contexte=()=>refus(t("La sélection ou la Planche a changé. Relisez l’objet ou le tracé.","The selection or drawing has changed. Reselect the object or path."));
  const initial=o.lire(), selection=[...o.selection()], m=initial.modele;
  const courant=()=>{
    const e=o.lire(), ids=o.selection();
    return e.racine&&!e.lectureSeule&&e.canalActif===o.canalOfficiel&&e.planche===initial.planche&&e.revision===initial.revision&&e.modele===m
      && ids.length===selection.length&&ids.every((id,i)=>id===selection[i]);
  };
  if(!courant())return contexte();
  const data=o.donnees as { occurrence?:unknown; revision?:unknown; conception?:unknown }|null;
  const champs=new Map<string,string>();
  if(data?.conception&&typeof data.conception==="object"&&!Array.isArray(data.conception))
    for(const [k,v] of Object.entries(data.conception)) if(k.length<=40&&typeof v==="string"&&v.length<=120)champs.set(k,v);
  const champ=(k:string)=>champs.get(k)??"";
  const nombre=(k:string, defaut=NaN)=>{
    const s=champ(k).trim();
    return s ? Number(s.replace(",",".")) : defaut;
  };
  const cible=edition&&selection.length===1&&data?.occurrence===selection[0]&&data?.revision===initial.revision
    ?lireEscalierNatifParOccurrence(m,selection[0]!):null;
  if(edition&&(cible?.genre!=="v2-etude"||cible.objet.version!==2||cible.geometrie!=="intacte"))return contexte();
  const avant=cible?.genre==="v2-etude"?cible.objet:undefined;
  const type=(avant?.parametres.type??champ("type")) as Forme;
  if(!formes.includes(type))return refus(t("Choisissez une forme native.","Choose a native stair shape."));
  const [empreinte,preuve]=await Promise.all([empreinteEscaliersActifs(o.paquet),o.lirePreuve()]);
  if(!empreinte||preuve!==empreinte)return refus(t("Le paquet Escaliers officiel ne peut pas être vérifié.","The official Stairs package could not be verified."));
  if(!courant())return contexte();
  if (avant) {
    const p = avant.parametres;
    const n=(id:string, libelle:string, valeur:number,min:number,max:number,unite="m")=>({id,libelle,valeur,min,max,unite,genre:"nombre" as const});
    const champsEdition=[
      n("largeur",t("Largeur","Width"),p.largeurM,.001,100),
      n("nombre",t("Contremarches","Risers"),p.contremarches,3,150,""),
      n("epaisseurMarche",t("Épaisseur de marche","Tread thickness"),p.epaisseurM,.001,10),
      ...(p.type==="courbe"?[]:[n("giron",t("Giron","Going"),p.gironM,.001,100)]),
      ...((p.type==="helicoidal"||p.type==="courbe")?[n("foulee",t("Distance de foulée","Walking-line offset"),p.fouleeM??p.largeurM/2,.001,100)]:[]),
      ...(p.type==="helicoidal"?[
        n("rayon",t("Rayon intérieur","Inner radius"),p.rayonInterieurM,.001,100),
        n("echappeeCible",t("Dégagement entre tours","Clearance between turns"),p.degagementEntreToursM,.001,100),
      ]:[]),
      ...((p.type==="palier"||p.type==="l"||p.type==="u"||p.type==="balance")?[
        n("rangPalier",t("Rang du tournant ou palier","Turn or landing rank"),p.contremarchesAvantPalier??Math.floor((p.contremarches-1-(p.type==="balance"?3:1))/2)+1,2,149,""),
        ...(p.type==="palier"||p.type==="u"?[n("profondeurPalier",t("Profondeur du palier","Landing depth"),p.profondeurPalierM??p.largeurM,.001,100)]:[]),
        ...(p.type==="u"?[n("videCentral",t("Vide central","Free well"),p.videCentralM??0,0,100)]:[]),
      ]:[]),
    ];
    const v=await o.dialoguer({titre:t("Modifier l’escalier natif","Edit native stair"),champs:champsEdition});
    if(!v)return {ok:true,resultat:{annule:true}};
    if(!courant())return contexte();
    champs.clear();
    if("sens" in p)champs.set("sens",p.sens);
    for(const c of champsEdition)if(typeof v[c.id]==="number")champs.set(c.id,String(v[c.id]));
  }
  const depart=avant?.pose.depart??champ("depart"), arrivee=avant?.pose.arrivee??champ("arrivee");
  const hauteurM=hauteurAFranchir(m,depart,arrivee);
  if(hauteurM===null||hauteurM<=0)return refus(t("Choisissez les deux niveaux finis, dans l’ordre.","Choose two finished levels in order."));
  const sens=champ("sens")==="droite"?"droite" as const:"gauche" as const;
  const largeurM=nombre("largeur",avant?.parametres.largeurM), contremarches=nombre("nombre",avant?.parametres.contremarches);
  // Matière, exposition et orientation ne sont jamais complétées par défaut : laissées vides à la pose, elles restent
  // « non évaluées » et la pose est refusée (un zéro explicite d'orientation est une saisie).
  const mat=champ("materiau"), expo=champ("exposition");
  const materiauSaisi=mat==="bois"||mat==="beton"||mat==="acier"||mat==="pierre"||mat==="verre"||mat==="mixte"||mat==="autre"?mat:undefined;
  const contexteSaisi=expo==="interieur"?"interieur" as const:expo==="exterieur-abrite"||expo==="exterieur-expose"?"exterieur" as const:undefined;
  const materiau=materiauSaisi??avant?.parametres.materiau, exposition=contexteSaisi??avant?.parametres.contexte;
  if(materiau===undefined)return refus(t("Famille de matière non évaluée : choisissez-la avant la pose.","Material family not evaluated: choose it before placing."));
  if(exposition===undefined)return refus(t("Exposition non évaluée : choisissez-la avant la pose.","Exposure not evaluated: choose it before placing."));
  const commun={ hauteurM, largeurM, contremarches, gironM:nombre("giron",avant?.parametres.gironM), epaisseurM:nombre("epaisseurMarche",avant?.parametres.epaisseurM),
    materiau, contexte:exposition };
  if(!avant&&type!=="courbe"&&!Number.isFinite(nombre("implantationAngle")))
    return refus(t("Orientation de pose non évaluée : saisissez-la (0° compris) avant la pose.","Placement angle not evaluated: enter it (0° included) before placing."));
  let pose:ImplantationEscalierV2=avant?.pose??{depart,arrivee,xM:nombre("implantationX"),yM:nombre("implantationY"),angleRad:nombre("implantationAngle")*Math.PI/180};
  let parametres:ParametresTypologieEscalierV2, sourceCourbe:Id|undefined;
  const a=avant?.parametres;
  if(type==="courbe"){
    let trajetM=a?.type==="courbe"?a.trajetM:undefined;
    if(!avant){
      const id=courbeLibreDeLaSelection(m,selection);
      const controle=id?m.racine.courbes[id]?.controle:undefined;
      const sol=niveauFini(m.annotations?.niveaux?.[depart]);
      if(!id||!controle||controle.fermee||sol===null)return refus(t("Sélectionnez une courbe libre ouverte du niveau de départ.","Select an open free curve on the starting level."));
      const pointsControle=controle.type==="points"?controle.points:controle.ancres.flatMap(x=>[x.point,...(x.entree?[x.entree]:[]),...(x.sortie?[x.sortie]:[])]);
      if(pointsControle.length>500||pointsControle.some(p=>Math.abs(p.z-sol)>1e-5))return refus(t("Le tracé doit être plan et à l’altitude du niveau fini de départ.","The path must be horizontal and lie on the finished starting level."));
      const points=echantillonner(controle,Math.max(96,pointsControle.length));
      if(champ("inverserTrajet")==="oui")points.reverse();
      const origine=points[0];
      if(!origine)return contexte();
      trajetM=points.map(p=>[p.x-origine.x,p.y-origine.y] as const);
      pose={depart,arrivee,xM:origine.x,yM:origine.y,angleRad:0};
      sourceCourbe=id;
    }
    const fouleeM=nombre("foulee",a?.type==="courbe"?a.fouleeM:NaN);
    const trajet=trajetM&&repartirTrajetEscalier({pointsM:trajetM,largeurM,fouleeM,contremarches,coteInterieur:sens});
    if(!trajet||!trajetM)return refus(t("Tracé ou ligne de foulée non qualifiés. Rien n’a été posé.","The path or walking line is not valid. Nothing was placed."));
    parametres={...commun,type,sens,fouleeM,trajetM,gironM:trajet.gironM};
  }else if(type==="helicoidal"){
    const rayonInterieurM=nombre("rayon",a?.type==="helicoidal"?a.rayonInterieurM:NaN);
    const fouleeM=nombre("foulee",a?.type==="helicoidal"?a.fouleeM:NaN);
    const rotation=nombre("rotation");
    const gironM=Number.isFinite(rotation)?(rayonInterieurM+fouleeM)*rotation*Math.PI/180/(contremarches-1):commun.gironM;
    parametres={...commun,type,sens,rayonInterieurM,fouleeM,gironM,degagementEntreToursM:nombre("echappeeCible",a?.type==="helicoidal"?a.degagementEntreToursM:NaN)};
  }else{
    const avantPalier=a?.type==="palier"||a?.type==="l"||a?.type==="u"||a?.type==="balance"?a:undefined;
    parametres={...commun,type,sens,
      ...(champ("rangPalier")?{contremarchesAvantPalier:nombre("rangPalier")}:avantPalier?.contremarchesAvantPalier===undefined?{}:{contremarchesAvantPalier:avantPalier.contremarchesAvantPalier}),
      ...(champ("profondeurPalier")?{profondeurPalierM:nombre("profondeurPalier")}:avantPalier?.profondeurPalierM===undefined?{}:{profondeurPalierM:avantPalier.profondeurPalierM}),
      ...(champ("videCentral")?{videCentralM:nombre("videCentral")}:avantPalier?.videCentralM===undefined?{}:{videCentralM:avantPalier.videCentralM})};
  }
  const calcul=concevoirEscalierV2(parametres);
  if(!calcul.ok)return refus(t("Paramètres d’escalier incompatibles. Rien n’a changé.","Incompatible stair parameters. Nothing changed."));
  const c=creerConfirmationEscalierDroitHote(o);
  const matiere=champ("matiere");
  const q=c.preparerEtudeV2({pose,parametres,natif:true,...(matiere?{matiere}:{}),...(sourceCourbe?{sourceCourbe}:{}),...(avant?{edition:{id:avant.id,signature:avant.signature}}:{})});
  if(!q)return refus(t("Implantation ou réédition refusée. Vérifiez les niveaux, la pose et les références.","Placement or edit declined. Check levels, placement and references."));
  const { surfaces, ligneFouleeM } = calcul.conception;
  const planFoulee = ligneFouleeM ? {
    ligne: ligneFouleeM, marches: surfaces.map(s => s.contourM), angleRad: pose.angleRad,
  } : undefined;
  const fmt=new Intl.NumberFormat(o.langue==="en"?"en":"fr",{maximumFractionDigits:3});
  try{
    const v=await o.dialoguer({titre:edition?t("Confirmer la réédition native","Confirm native edit"):t("Confirmer l’escalier natif","Confirm native stair"),
      champs:[{id:"confirme",genre:"case",libelle:edition?t("Appliquer à cet objet","Apply to this object"):t("Poser dans la Planche","Place in Planche"),valeur:false}]},
      [q.depart+" / "+q.arrivee,t("Hauteur à franchir","Rise")+": "+fmt.format(q.hauteur)+" m",
        t("Giron sur foulée","Going on walking line")+": "+fmt.format(calcul.conception.gironFouleeM??parametres.gironM)+" m"],{faces:q.faces,courant,...(planFoulee ? { planFoulee } : {})});
    if(!v)return {ok:true,resultat:{annule:true}};
    if(v.confirme!==true)return refus(t("Cochez la confirmation explicite.","Confirm explicitly."));
    if(!courant()||await o.lirePreuve()!==empreinte||!courant()||!c.confirmer(q.confirmation).ok)return contexte();
    return {ok:true,resultat:{annule:false,change:true}};
  }finally{c.annuler();}
}
