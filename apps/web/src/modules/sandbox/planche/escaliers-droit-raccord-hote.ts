import { concevoirEscalierV2, calculEscalier, contexte, modifierEscalier, longueurVolee, estContexteEscalierDroitV2, FORMAT_CONTEXTE_ESCALIER_DROIT, hauteurAFranchir, lireContexteEscalierDroit, lireEscalierNatifParOccurrence, type ParametresTypologieEscalierV2, type RiveGardeEscalierV2, type DemandeSaisie, type Id, type Modele, type PaquetExtension, type ValeursSaisie, v3 } from "@parcours/sandbox-planche-model";
import { creerConfirmationEscalierDroitHote, type EtatHote, type FacesApercuEscalier } from "./escaliers-droit-confirmation-hote";
import type { ReponseActionPanneau } from "./extensions-installees";
import { traduireReponseEscalierPourCarte } from "./escaliers-v2-i18n";
import { traduireTexteInterface } from "../../../lib/i18n";

export const ACTION_ESCALIER_DROIT_NATIF = "poser-droit-natif";
export const ACTION_POSER_ETUDE_ESCALIER = "poser-etude-native";
export const ACTION_LIRE_ETUDE_ESCALIER = "lire-etude-native";
export const ACTION_MODIFIER_DROIT_NATIF = "modifier-droit-natif";

// Même contrat JSON canonique que le registre système de livraison API, jamais un hash fourni par le Worker.
function canonique(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonique).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export async function empreinteEscaliersActifs(p: PaquetExtension): Promise<string | null> {
  try {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonique(p)));
    return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

export type PlanFouleeEscalier = Readonly<{
  marches: readonly (readonly (readonly [number, number])[])[];
  ligne: readonly (readonly [number, number])[];
  angleRad: number;
}>;
export type ApercuConfirmationEscalier = Readonly<{
  faces: FacesApercuEscalier;
  courant: () => boolean;
  planFoulee?: PlanFouleeEscalier;
}>;

export type ContextePose = {
  paquet: PaquetExtension; canalOfficiel: object; donnees: unknown; langue: string; lire: () => EtatHote;
  lirePreuve: () => Promise<string | null>;
  dialoguer: (d: DemandeSaisie, recapitulatif?: readonly string[], apercu?: ApercuConfirmationEscalier) => Promise<ValeursSaisie | null>;
  appliquerSiCourant: (attendu: EtatHote, suivant: Modele, occurrence: Id) => boolean;
};

export async function poserEscalierDroitDepuisCarte(o: ContextePose): Promise<ReponseActionPanneau> {
  const t = (fr: string, en: string) => o.langue === "en" ? en : fr;
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "pose_native_indisponible", detail });
  const preuveRefusee = () => refus(t("Le paquet Escaliers officiel actif ne peut pas être vérifié.", "The active official stairs package could not be verified."));
  const horsContexte = () => refus(t("Ouvrez Escaliers sur cette Planche en édition.", "Open Stairs on this editable drawing."));
  const initial = o.lire();
  const courant = () => {
    const e = o.lire();
    return e.canalActif === o.canalOfficiel && !e.lectureSeule && e.racine &&
      e.planche === initial.planche && e.revision === initial.revision && e.modele === initial.modele;
  };
  if (!courant()) return horsContexte();
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || empreinte !== preuve) return preuveRefusee();
  if (!courant()) return horsContexte();
  const d = o.donnees as Record<string, unknown> | null;
  const w = d?.largeur, n = d?.contremarches, g = d?.giron;
  const design=lireConceptionCarte(d?.conception);
  if (typeof w !== "number" || !Number.isFinite(w) || w <= 0 || w > 100 || typeof n !== "number" || !Number.isInteger(n) || n < 2 || n > 200 || typeof g !== "number" || !Number.isFinite(g) || g <= 0 || g > 10) return refus(t("Les paramètres de la carte sont invalides.", "The card parameters are invalid."));
  const niveaux = Object.values(initial.modele.annotations?.niveaux ?? {}).filter((niveau) => niveau.solFini !== undefined).sort((a,b) => a.altitude + a.solFini! - b.altitude - b.solFini!);
  if (niveaux.length < 2 || niveaux.length > 40) return refus(t("Deux à quarante niveaux finis sont nécessaires pour choisir le départ et l’arrivée.", "Two to forty finished levels are required to choose the start and arrival."));
  const choix = niveaux.map(({ id, nom }) => ({ valeur: id, libelle: nom.slice(0,60) }));
  const nombre = (id: string, libelle: string, valeur: number, min = -1e6, max = 1e6) => ({ genre:"nombre" as const, id, libelle, valeur, min, max, unite:"m" });
  const matieres = Object.values(initial.modele.annotations?.materiaux ?? {})
    .sort((a,b) => a.nom.localeCompare(b.nom, o.langue === "en" ? "en" : "fr") || a.id.localeCompare(b.id))
    .map(m => ({ valeur: m.id, libelle: m.nom.slice(0,60) }));
  const nonRenseigne = { valeur: "", libelle: t("Non renseigné", "Not specified") };
  const choixFacultatif = (id: string, libelle: string, options: readonly (readonly [string, string])[]) =>
    ({ genre: "choix" as const, id, libelle, valeur: options.some(([k])=>k===design[id])?design[id]!:"", choix: [nonRenseigne, ...options.map(([valeur, libelle]) => ({ valeur, libelle }))] });
  const v = await o.dialoguer({ titre: t("Préparer la pose d’un droit natif", "Prepare native straight stair placement"), champs: [
    { genre:"choix", id:"depart", libelle:t("Niveau fini de départ","Start finished level"), valeur:choix.some(x=>x.valeur===design.depart)?design.depart!:choix[0]!.valeur, choix },
    { genre:"choix", id:"arrivee", libelle:t("Niveau fini d’arrivée","Arrival finished level"), valeur:choix.some(x=>x.valeur===design.arrivee)?design.arrivee!:choix[1]!.valeur, choix },
    nombre("piedX","X (départ / start)",0), nombre("piedY","Y (départ / start)",0),
    nombre("arriveeX","X (arrivée / arrival)",(n-1)*g), nombre("arriveeY","Y (arrivée / arrival)",0),
    nombre("paillasse",t("Paillasse","Waist slab"),0.18,0.01,10),
    { genre:"choix", id:"materiau", libelle:t("Matière déclarée du projet (sans peinture)", "Declared project material (no paint)"), valeur:matieres.some(x=>x.valeur===design.matiere)?design.matiere!:"", choix:[nonRenseigne, ...matieres] },
    ...(design.matiere ? [{genre:"case" as const,id:"peindreMatiere",libelle:t("Appliquer la matière native à l’objet","Apply native material to the object"),valeur:true}]:[]),
    choixFacultatif("usage", t("Usage déclaré du bâtiment", "Declared building use"), [
      ["habitation", t("Habitation", "Residential")], ["bureaux", t("Bureaux", "Office")], ["enseignement", t("Enseignement", "Education")],
      ["commerce-hotellerie", t("Commerce / hôtellerie", "Retail / hospitality")], ["sante", t("Santé", "Healthcare")],
      ["industrie", t("Industrie", "Industrial")], ["mixte", t("Mixte", "Mixed")], ["autre", t("Autre", "Other")],
    ]),
    choixFacultatif("exposition", t("Exposition déclarée", "Declared exposure"), [
      ["interieur",t("Intérieur","Interior")], ["exterieur-abrite",t("Extérieur abrité","Sheltered exterior")],
      ["exterieur-expose",t("Extérieur exposé","Exposed exterior")],
    ]),
  ] });
  if (v === null) return { ok: true, resultat: { annule:true } };
  if (!courant()) return horsContexte();
  if (await o.lirePreuve() !== empreinte) return preuveRefusee();
  if (!courant()) return horsContexte();
  const lireNombre = (x: unknown) => typeof x === "number" && Number.isFinite(x) ? x : NaN;
  const lireDeclaration = (x: string | number | boolean | undefined) => x === "" ? undefined : x;
  const materiau = lireDeclaration(v.materiau), usage = lireDeclaration(v.usage), exposition = lireDeclaration(v.exposition);
  const declare = materiau !== undefined || usage !== undefined || exposition !== undefined;
  const contexteV2 = { format: FORMAT_CONTEXTE_ESCALIER_DROIT,
    ...(materiau !== undefined ? { materiau } : {}), ...(usage !== undefined ? { usage } : {}), ...(exposition !== undefined ? { exposition } : {}) };
  if (declare && (!estContexteEscalierDroitV2(contexteV2) || (contexteV2.materiau !== undefined && !Object.hasOwn(initial.modele.annotations?.materiaux ?? {}, contexteV2.materiau))))
    return refus(t("Vérifiez la matière du projet, l’usage et l’exposition déclarés.", "Check the declared project material, use and exposure."));
  const pose = creerConfirmationEscalierDroitHote(o);
  const p = pose.preparer({
    pied:v3(lireNombre(v.piedX),lireNombre(v.piedY),0), arrivee:v3(lireNombre(v.arriveeX),lireNombre(v.arriveeY),0),
    ...(v.peindreMatiere===true&&typeof materiau==="string"?{matiere:materiau}:{}),
    parametres:{ depart:String(v.depart ?? ""), arrivee:String(v.arrivee ?? ""), largeur:w, contremarches:n, paillasse:lireNombre(v.paillasse),
      ...(declare && estContexteEscalierDroitV2(contexteV2) ? { contexteV2 } : {}) },
  });
  if (!p) return refus(t("Pose refusée : vérifiez les niveaux, la volée et la paillasse.", "Placement declined: check the levels, flight and waist slab."));
  const fmt = new Intl.NumberFormat(o.langue === "en" ? "en" : "fr", { minimumFractionDigits: 3, maximumFractionDigits: 4 });
  const mesure = (fr: string, en: string, m: number) => `${t(fr, en)} : ${fmt.format(m)} m`;
  const hauteurSimulee = d?.hauteur;
  const recapitulatif = [
    `${t("Départ", "Start")}: ${p.depart}`,
    `${t("Arrivée", "Arrival")}: ${p.arrivee}`,
    mesure("Hauteur à franchir (niveaux finis)", "Rise (finished levels)", p.hauteur),
    ...(typeof hauteurSimulee === "number" && Number.isFinite(hauteurSimulee) && hauteurSimulee > 0 && hauteurSimulee <= 100
      ? [mesure("Hauteur simulée dans la carte", "Rise simulated in the card", hauteurSimulee)] : []),
    mesure("Longueur de volée", "Flight run", p.longueur),
    mesure("Hauteur de contremarche", "Riser height", p.contremarche),
    mesure("Giron", "Going", p.giron),
    mesure("Largeur", "Width", p.largeur),
    mesure("2h + g", "2h + g", 2 * p.contremarche + p.giron),
  ];
  try {
    const accord = await o.dialoguer({
      titre: t("Confirmer la pose d’un droit natif", "Confirm native straight stair placement"),
      champs: [{ genre:"case", id:"confirme", libelle:t("Créer un nouvel objet natif (sans percer de trémie)", "Create a new native object (without cutting an opening)"), valeur:false }],
    }, recapitulatif, { faces: p.faces, courant });
    if (accord === null) return { ok: true, resultat: { annule:true } };
    if (accord.confirme !== true) return refus(t("Cochez la confirmation de création dans la Planche.", "Confirm creation in Planche."));
    if (!courant()) return horsContexte();
    if (await o.lirePreuve() !== empreinte) return preuveRefusee();
    if (!courant() || !pose.confirmer(p.confirmation).ok) return horsContexte();
    return { ok: true, resultat: { annule:false } };
  } finally {
    pose.annuler();
  }
}


function lireConceptionCarte(v:unknown):Record<string,string>{
  if(!v||typeof v!=="object"||Array.isArray(v))return {};
  return Object.fromEntries(Object.entries(v).filter(([k,x])=>k.length<=40&&typeof x==="string"&&x.length<=120)) as Record<string,string>;
}
function nombreConception(d:Record<string,string>,k:string,defaut:number,min:number,max:number):number{
  const s=d[k];const v=s&&s.trim()?Number(s.replace(",",".")):NaN;
  return Number.isFinite(v)&&v>=min&&v<=max?v:defaut;
}
function simulationEtude(type:"courbe"|"helicoidal"|"divergent",d:Record<string,string>){
  const n=(k:string)=>nombreConception(d,k,NaN,0,1e4);
  const H=n("hauteur"),N=n("nombre"),w=n("largeur");
  const r=nombreConception(d,"rayon",type==="helicoidal"?0.35:1.5,0.01,100);
  const offset=nombreConception(d,"foulee",w/2,0.001,w);
  const angle=n("rotation");
  const g=type!=="divergent"&&angle>0?(r+offset)*angle*Math.PI/180/(N-1):n("giron");
  const famille=d.materiau;
  const materiau=famille==="beton"||famille==="bois"||famille==="acier"||famille==="pierre"||famille==="verre"||famille==="mixte"?famille:"autre";
  const contexte=d.exposition==="exterieur-abrite"||d.exposition==="exterieur-expose"?"exterieur":"interieur";
  const garde=d.gardeCote;
  const cote=garde==="gauche"||garde==="droite"||garde==="deux"?garde:undefined;
  const commun={...(cote?{gardeCorps:{cote,hauteurM:nombreConception(d,"gardeHauteur",NaN,0.001,100)} as const}:{}),hauteurM:H,contremarches:N,gironM:g,largeurM:w,epaisseurM:nombreConception(d,"epaisseurMarche",NaN,0.001,1),materiau,contexte} as const;
  const radial={rayonInterieurM:r,fouleeM:offset,sens:d.sens==="droite"?"droite" as const:"gauche" as const};
  const p:ParametresTypologieEscalierV2=type==="divergent"?{...commun,type,contremarchesAvantPalier:Math.round(nombreConception(d,"rangPalier",Math.floor(N/2),2,N-2)),profondeurPalierM:nombreConception(d,"profondeurPalier",w,w,100)}:type==="helicoidal"?{...commun,...radial,type,degagementEntreToursM:nombreConception(d,"echappeeCible",NaN,0.01,20)}:{...commun,...radial,type};
  const calc=concevoirEscalierV2(p);
  if(!calc.ok)return {erreur:calc.erreur};
  const marches=calc.conception.surfaces.map(s=>({contour:s.contourM,dessus:s.dessusM,role:s.role,volee:s.volee,rang:s.rang}));
  const aire=(s:typeof calc.conception.surfaces[number])=>Math.abs(s.contourM.reduce((a,q,i)=>{const b=s.contourM[(i+1)%s.contourM.length]!;return a+q[0]*b[1]-q[1]*b[0]},0))/2;
  const surfaceM2=calc.conception.surfaces.reduce((a,s)=>a+aire(s),0);
  // Coupe développée le long de la foulée : abscisse curviligne et altitude, pas une coupe du bâtiment.
  // Les deux volées divergentes ont le même profil ; on le trace une fois après le palier commun.
  const profil: [number, number][] = [[0, 0]];
  let abscisse = 0;
  for (const marche of calc.conception.surfaces) {
    if (marche.volee === "droite") continue;
    const longueur = p.type === "divergent" && marche.role === "palier" ? p.profondeurPalierM : p.gironM;
    profil.push([abscisse, marche.dessusM], [abscisse + longueur, marche.dessusM]);
    abscisse += longueur;
  }
  profil.push([abscisse, p.hauteurM]);
  // Le schéma de la carte refuse plus de 160 points par trait ; le dernier point est repris au raccord.
  const coupe: [number, number][][] = [];
  for (let i = 0; i < profil.length - 1; i += 149) coupe.push(profil.slice(i, i + 150));
  return {type,unite:"m",hauteur:H,nombre:N,giron:g,largeur:w,marches,surfaceM2,volumeM3:surfaceM2*commun.epaisseurM,
    coupe, coupeDeveloppee:true, voleesProfil:p.type==="divergent"?2:1,
    detail:marches.length?[[...marches[0]!.contour,marches[0]!.contour[0]!]]:[],
    tableau:calc.conception.surfaces.map(s=>({rang:s.rang,altitude:s.dessusM,surface:aire(s)}))};
}
/** Réservé à l’action nommée de la carte officielle, sans droit générique dans le SDK. */
export async function poserEtudeEscalierDepuisCarte(o: ContextePose): Promise<ReponseActionPanneau> {
  const t = (fr: string, en: string) => o.langue === "en" ? en : fr;
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "pose_native_indisponible", detail });
  const paquet = () => refus(t("Le paquet Escaliers officiel actif ne peut pas être vérifié.", "The active official stairs package could not be verified."));
  const contexte = () => refus(t("Ouvrez Escaliers sur cette Planche en édition.", "Open Stairs on this editable drawing."));
  const departAction = o.lire();
  const courant = () => {
    const e = o.lire();
    return e.planche === departAction.planche && e.revision === departAction.revision && e.modele === departAction.modele
      && e.canalActif === o.canalOfficiel && e.racine && !e.lectureSeule;
  };
  if (!courant()) return contexte();
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || preuve !== empreinte) return paquet();
  if (!courant()) return contexte();
  const d = o.donnees as { type?: unknown; conception?:unknown; mode?:unknown } | null;
  const design=lireConceptionCarte(d?.conception);
  const type = d?.type;
  if (type !== "courbe" && type !== "helicoidal" && type !== "divergent") return refus(t("Typologie d’étude inconnue.", "Unknown study type."));

  if(d?.mode==="simulation")return {ok:true,resultat:simulationEtude(type,design)};
  const niveaux = Object.values(departAction.modele.annotations?.niveaux ?? {}).filter(v => Number.isFinite(v.altitude + (v.solFini ?? NaN)))
    .sort((a,b) => a.altitude + a.solFini! - b.altitude - b.solFini!);
  if (niveaux.length < 2 || niveaux.length > 40) return refus(t("Deux à quarante niveaux finis sont nécessaires.", "Two to forty finished levels are required."));
  const niveauxChoix = niveaux.map(n => ({ valeur: n.id, libelle: n.nom.slice(0,60) }));
  const nombre = (id: string, libelle: string, valeur: number, min: number, max: number, unite = "m") =>
    ({ genre: "nombre" as const, id, libelle, valeur, min, max, unite });
  const choix = (id: string, libelle: string, options: readonly (readonly [string, string])[]) =>
    ({ genre: "choix" as const, id, libelle, valeur: options.some(([k])=>k===design[id])?design[id]!:options[0]![0], choix: options.map(([valeur, libelle]) => ({ valeur, libelle })) });
  // Choix facultatif : un seul tronçon, sans défaut de rive ni droit générique côté Worker.
  const rives: { readonly id: string; readonly libelle: string; readonly rive: RiveGardeEscalierV2 }[] = [
    { id:"principale-g", libelle:"Volée principale, côté gauche", rive:{ volee:"principale", cote:"gauche" } },
    { id:"principale-d", libelle:"Volée principale, côté droit", rive:{ volee:"principale", cote:"droite" } },
  ];
  if (type === "divergent") rives.push(
    { id:"gauche-g", libelle:"Volée gauche, côté gauche", rive:{ volee:"gauche", cote:"gauche" } },
    { id:"gauche-d", libelle:"Volée gauche, côté droit", rive:{ volee:"gauche", cote:"droite" } },
    { id:"droite-g", libelle:"Volée droite, côté gauche", rive:{ volee:"droite", cote:"gauche" } },
    { id:"droite-d", libelle:"Volée droite, côté droit", rive:{ volee:"droite", cote:"droite" } },
    { id:"palier", libelle:"Arrière du palier", rive:{ volee:"palier-arriere" } },
  );
  const typeNom = type === "courbe" ? t("courbe", "curved") : type === "helicoidal" ? t("hélicoïdal", "helical") : t("à double volée divergente", "bifurcating");
  const sim=simulationEtude(type,design);
  // Ne jamais remplacer silencieusement une rotation refusée par un giron de secours.
  if ("erreur" in sim && sim.erreur === "rotation") return refus(t(
    "Étude non posée : corrigez la rotation dans le Calculateur-Designer, puis recalculez. Rien n’a été créé.",
    "Study not placed: adjust the rotation in Calculator-Designer, then recalculate. Nothing was created.",
  ));
  const gSim="giron" in sim&&typeof sim.giron==="number"?sim.giron:type==="helicoidal"?0.32:0.30;
  const v = await o.dialoguer({ titre: t(`Confirmer l’étude : escalier ${typeNom}`, `Confirm study: ${typeNom} stair`), champs: [
    { genre:"choix", id:"depart", libelle:t("Niveau fini de départ","Start finished level"), valeur:niveauxChoix.some(x=>x.valeur===design.depart)?design.depart!:niveauxChoix[0]!.valeur, choix:niveauxChoix },
    { genre:"choix", id:"arrivee", libelle:t("Niveau fini d’arrivée","Arrival finished level"), valeur:niveauxChoix.some(x=>x.valeur===design.arrivee)?design.arrivee!:niveauxChoix[1]!.valeur, choix:niveauxChoix },
    nombre("piedX", t("X du départ", "Start X"), 0, -1e6, 1e6),
    nombre("piedY", t("Y du départ", "Start Y"), 0, -1e6, 1e6),
    nombre("orientation", t("Orientation", "Orientation"), 0, -360, 360, "°"),
    nombre("contremarches", t("Contremarches", "Risers"), Math.round(nombreConception(design,"nombre",type==="helicoidal"?24:16,3,150)), 3, 150, ""),
    nombre("giron", t("Giron sur l’axe médian", "Going at centreline"), gSim, 0.01, 10),
    nombre("largeur", t("Largeur", "Width"), nombreConception(design,"largeur",1,0.01,100), 0.01, 100),
    nombre("epaisseur", t("Épaisseur de marche (géométrie d’étude)", "Tread thickness (study geometry)"), nombreConception(design,"epaisseurMarche",0.10,0.001,1), 0.001, 1),
    choix("materiau", t("Matériau déclaré", "Declared material"), [
      ["bois",t("Bois","Timber")],["beton",t("Béton","Concrete")],["acier",t("Acier","Steel")],["pierre",t("Pierre","Stone")],["verre",t("Verre","Glass")],["mixte",t("Mixte","Mixed")],["autre",t("Autre","Other")],
    ]),
    choix("contexte", t("Contexte déclaré", "Declared context"), [["interieur",t("Intérieur","Interior")],["exterieur",t("Extérieur","Exterior")]]),
    ...(type === "divergent" ? [
      nombre("palierRang",t("Contremarches jusqu’au palier", "Risers up to the landing"),Math.round(nombreConception(design,"rangPalier",Math.max(2,Math.floor(nombreConception(design,"nombre",16,3,150)/2)),2,148)),2,148,""),
      nombre("palierProfondeur",t("Profondeur du palier", "Landing depth"),nombreConception(design,"profondeurPalier",nombreConception(design,"largeur",1.2,0.01,100),0.01,100),0.01,100),
    ] : [
      nombre("rayon",t("Rayon intérieur", "Inner radius"), nombreConception(design,"rayon",type==="helicoidal"?0.35:1.5,0.01,100), 0.01, 100),
      ...(design.foulee?[nombre("foulee",t("Distance de foulée","Walking-line offset"),nombreConception(design,"foulee",0.5,0.001,100),0.001,100)]:[]),
      choix("sens",t("Sens de montée","Direction of ascent"), [["gauche",t("Gauche","Left")],["droite",t("Droite","Right")]]),
      ...(type === "helicoidal" ? [nombre("degagement",t("Dégagement demandé entre tours", "Requested clearance between turns"), nombreConception(design,"echappeeCible",2,0.01,20),0.01,20)] : []),
    ]),
    choix("gardeRive", "Main courante et poteaux d’étude, sans remplissage",
      [["aucune","Aucun tronçon"], ...rives.map(r => [r.id,r.libelle] as const)]),
    nombre("gardeHauteur", "Si tronçon choisi : hauteur", 1, 0.01, 10),
    nombre("gardeRetrait", "Si tronçon choisi : retrait du bord", 0.10, 0.001, 5),
    nombre("gardeSection", "Si tronçon choisi : section carrée", 0.04, 0.001, 1),
    { genre:"case", id:"confirme", libelle:t("Créer une étude sans support ni garde-corps validés, sans trémie ni IFC", "Create a study without certified supports or guards, opening or IFC"), valeur:false },
  ] });
  if (v === null) return { ok: true, resultat: { annule: true } };
  if (v.confirme !== true) return refus(t("Confirmez la création de l’étude dans la Planche.", "Confirm creation of the study in Planche."));
  if (!courant()) return contexte();
  if (await o.lirePreuve() !== empreinte) return paquet();
  if (!courant()) return contexte();
  const lireNombre = (x: unknown) => typeof x === "number" && Number.isFinite(x) ? x : NaN;
  const depart = String(v.depart ?? ""), arrivee = String(v.arrivee ?? "");
  const hauteurM = hauteurAFranchir(departAction.modele, depart, arrivee);
  if (hauteurM === null || !(hauteurM > 0)) return refus(t("Vérifiez l’ordre des niveaux finis.", "Check the order of the finished levels."));
  const materiau = v.materiau, environnement = v.contexte, sens = v.sens;
  if (materiau !== "bois" && materiau !== "beton" && materiau !== "acier" && materiau !== "pierre" && materiau !== "verre" && materiau !== "mixte" && materiau !== "autre")
    return refus(t("Matériau déclaré invalide.", "Invalid declared material."));
  if (environnement !== "interieur" && environnement !== "exterieur") return refus(t("Contexte déclaré invalide.", "Invalid declared context."));
  if (type !== "divergent" && sens !== "gauche" && sens !== "droite") return refus(t("Sens de montée invalide.", "Invalid direction of ascent."));
  const garde = design.gardeCote;
  const hg=nombreConception(design,"gardeHauteur",NaN,0.001,100);
  const commun = { ...(garde==="gauche"||garde==="droite"||garde==="deux"?{gardeCorps:{cote:garde,hauteurM:hg} as const}:{}), hauteurM, contremarches:lireNombre(v.contremarches), largeurM:lireNombre(v.largeur), gironM:lireNombre(v.giron),
    epaisseurM:lireNombre(v.epaisseur), materiau, contexte:environnement } as const;
  const radial = { rayonInterieurM:lireNombre(v.rayon), ...(v.foulee!==undefined?{fouleeM:lireNombre(v.foulee)}:{}), sens: sens === "droite" ? "droite" as const : "gauche" as const };
  const parametres: ParametresTypologieEscalierV2 = type === "divergent"
    ? { ...commun, type, contremarchesAvantPalier:lireNombre(v.palierRang), profondeurPalierM:lireNombre(v.palierProfondeur) }
    : type === "helicoidal" ? { ...commun, ...radial, type, degagementEntreToursM:lireNombre(v.degagement) } : { ...commun, ...radial, type };
  const refusGarde = (detail: string) => traduireReponseEscalierPourCarte(refus(detail), o.langue);
  const rive = rives.find(r => r.id === v.gardeRive)?.rive;
  if (v.gardeRive !== undefined && v.gardeRive !== "aucune" && !rive) return refusGarde("Rive de tronçon invalide.");
  const confirmation = creerConfirmationEscalierDroitHote(o);
  const p = confirmation.preparerEtudeV2({ parametres, ...(design.matiere&&Object.hasOwn(departAction.modele.annotations?.materiaux??{},design.matiere)?{matiere:design.matiere}:{}), pose: { depart, arrivee, xM:lireNombre(v.piedX), yM:lireNombre(v.piedY),
    angleRad:lireNombre(v.orientation) * Math.PI / 180 },
    ...(rive ? { gardeEtude: { rive, parametres: {
      hauteurM: lireNombre(v.gardeHauteur), retraitM: lireNombre(v.gardeRetrait), sectionM: lireNombre(v.gardeSection),
    } } } : {}),
  });
  if(!p)return rive ? refusGarde("Étude non posée : vérifiez les dimensions et l’appui du tronçon. Rien n’a été créé.") : refus(t("Étude refusée : vérifiez les niveaux, le giron, le rayon ou le palier.","Study declined: check the levels, going, radius or landing."));
  try{
    if(d?.conception){
      const fmt=new Intl.NumberFormat(o.langue==="en"?"en":"fr",{maximumFractionDigits:3});
      const mesure=(fr:string,en:string,x:number)=>t(fr,en)+": "+fmt.format(x)+" m";
      const rotationReelle = parametres.type === "divergent" ? [] : [
        t("Rotation réelle", "Actual rotation") + ": " + fmt.format(
          (parametres.contremarches - 1) * parametres.gironM /
          (parametres.rayonInterieurM + (parametres.fouleeM ?? parametres.largeurM / 2)) * 180 / Math.PI,
        ) + "°",
      ];
      const accord=await o.dialoguer({titre:t("Confirmer l’aperçu de l’escalier","Confirm stair preview"),champs:[{genre:"case",id:"confirme",libelle:t("Valider l’implantation native","Confirm native placement"),valeur:false}]},
        [p.depart+" / "+p.arrivee,mesure("Hauteur réelle","Actual rise",p.hauteur),mesure("Contremarche","Riser",p.hauteur/commun.contremarches),mesure("Giron","Going",commun.gironM),mesure("Largeur","Width",commun.largeurM), ...rotationReelle],
        {faces:p.faces,courant});
      if(!accord)return {ok:true,resultat:{annule:true}};
      if(accord.confirme!==true)return refus(t("Confirmez la pose.","Confirm placement."));
      if(!courant()||await o.lirePreuve()!==empreinte||!courant())return contexte();
    }
    if(!confirmation.confirmer(p.confirmation).ok)return contexte();
    return {ok:true,resultat:{annule:false}};
  }finally{confirmation.annuler();}
}

/** Lecture seule de la sélection courante, pas de paramètre occurrence dans la demande de la carte. */
export async function lireEtudeEscalierDepuisCarte(o: {
  paquet: PaquetExtension; langue: string; lire: () => EtatHote; lirePreuve: () => Promise<string | null>;
  selection: () => readonly Id[]; panneauActif: () => boolean;
}): Promise<ReponseActionPanneau> {
  const t = (fr: string, en: string) => o.langue === "en" ? en : fr;
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "etude_native_indisponible", detail });
  const initial = o.lire();
  const s = o.selection();
  if (s.length !== 1 || !initial.racine || !o.panneauActif()) return refus(t("Sélectionnez un escalier natif à la racine.", "Select one native stair at the root."));
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || preuve !== empreinte) return refus(t("Le paquet Escaliers officiel actif ne peut pas être vérifié.", "The active official stairs package could not be verified."));
  const stale = () => refus(t("La sélection ou la Planche a changé. Réessayez.", "The selection or drawing changed. Try again."));
  const selectionCourante = (e: EtatHote) => {
    const ids = o.selection();
    return o.panneauActif() && e.racine && e.planche === initial.planche && e.modele === initial.modele
      && e.revision === initial.revision && ids.length === 1 && ids[0] === s[0];
  };
  const apres = o.lire();
  if (!selectionCourante(apres)) return stale();
  const r = lireEscalierNatifParOccurrence(apres.modele, s[0]!);
  if (!r || apres.modele.racine.occurrences[s[0]!]!.masquee) return refus(t("La sélection n’est pas un escalier natif.", "The selection is not a native stair."));
  if (r.genre === "droit") {
    const e = r.objet;
    const c = calculEscalier(apres.modele, e);
    // La dernière marche représente (n-1)/n de la hauteur réellement posée. Les niveaux actuels sont lus séparément.
    const zHaut = r.geometrie === "intacte" ? Object.values(contexte(apres.modele, e.occurrence).sommets)
      .reduce((z, s) => Math.max(z, s.position.z), -Infinity) : -Infinity;
    const h = (zHaut - e.a.z) / (e.contremarches - 1);
    return { ok:true, resultat:{ type:"droit", hauteurM:Number.isFinite(h) && h > 0 ? h * e.contremarches : null,
      hauteurNiveauxM:c?.hauteur ?? null, contremarches:e.contremarches,
      contremarcheM:Number.isFinite(h) && h > 0 ? h : null, longueurM:longueurVolee(e), gironM:longueurVolee(e) / (e.contremarches - 1),
      largeurM:e.largeur, paillasseM:e.paillasse, geometrie:r.geometrie, contexteDroit:lireContexteEscalierDroit(apres.modele,e),
      ...(eDroitModifiable(apres, e.occurrence) ? { cibleEdition:{ occurrence:e.occurrence, revision:apres.revision } } : {}) } };
  }
  const p = r.objet.parametres;
  const garde = r.gardeEtude === "pose-etude" ? "main courante d’étude, sans remplissage"
    : r.gardeEtude === "modifiee" ? "tronçon d’étude modifié ou absent" : "";
  const libelleGarde = garde && await traduireTexteInterface(garde, o.langue === "en" ? "en" : "fr");
  if (!selectionCourante(o.lire())) return stale();
  return { ok:true, resultat: { type:p.type, hauteurM:p.hauteurM, contremarches:p.contremarches, gironM:p.gironM, largeurM:p.largeurM,
    materiau:p.materiau, contexte:p.contexte, geometrie:r.geometrie, gardeEtude:r.gardeEtude, libelleGarde, supports:r.supports, tremie:r.tremie,
    ...(r.objet.version===2?{ formeParametrable:true, ...(r.geometrie==="intacte"&&!apres.lectureSeule?
      { cibleEditionForme:{ occurrence:r.objet.occurrence, revision:apres.revision } }:{}) }:{}), } };
}


function eDroitModifiable(e: EtatHote, occurrence: Id) {
  if (e.lectureSeule || !e.racine) return null;
  const r = lireEscalierNatifParOccurrence(e.modele, occurrence);
  const o = e.modele.racine.occurrences[occurrence];
  if (r?.genre !== "droit" || r.geometrie !== "intacte" || !o || o.verrouille || o.masquee
    || (o.balise && e.modele.annotations?.balises?.[o.balise]?.verrouillee)) return null;
  return r.objet;
}

/** Le Worker ne fournit aucune cote d’édition : le seul chemin passe par la sélection hôte et un accord natif. */
export async function modifierEscalierDroitDepuisCarte(o: ContextePose & { selection: () => readonly Id[] }): Promise<ReponseActionPanneau> {
  const refus = (detail: string) => traduireReponseEscalierPourCarte({ ok:false, erreur:"edition_native_indisponible", detail }, o.langue);
  const stale = () => refus("Relisez le droit natif sélectionné sur cette Planche en édition.");
  const preuveRefusee = () => refus("Le paquet Escaliers officiel actif ne peut pas être vérifié.");
  const initial = o.lire(), selection = o.selection(), id = selection[0];
  const demande = o.donnees as { occurrence?: unknown; revision?: unknown } | null;
  if (selection.length !== 1 || !id || demande?.occurrence !== id || demande.revision !== initial.revision) return stale();
  const cible = eDroitModifiable(initial, id);
  if (!cible) return stale();
  const courant = () => {
    const e = o.lire(), ids = o.selection();
    return e.canalActif === o.canalOfficiel && !e.lectureSeule && e.racine && e.planche === initial.planche
      && e.revision === initial.revision && e.modele === initial.modele && ids.length === 1 && ids[0] === id;
  };
  if (!courant()) return stale();
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || preuve !== empreinte) return preuveRefusee();
  if (!courant()) return stale();
  const v = await o.dialoguer({
    titre: "Modifier le droit natif sélectionné",
    champs: [
      { genre:"nombre", id:"largeur", libelle:"Largeur", valeur:cible.largeur, min:0.01, max:100, unite:"m" },
      { genre:"nombre", id:"contremarches", libelle:"Contremarches", valeur:cible.contremarches, min:2, max:200, unite:null },
      { genre:"nombre", id:"paillasse", libelle:"Paillasse", valeur:cible.paillasse, min:0.01, max:10, unite:"m" },
      { genre:"case", id:"confirme", libelle:"Modifier cet objet sans le remplacer", valeur:false },
    ],
  });
  if (!v) return { ok:true, resultat:{ annule:true } };
  if (v.confirme !== true) return refus("Confirmez la modification de l’objet.");
  if (!courant()) return stale();
  if (await o.lirePreuve() !== empreinte) return preuveRefusee();
  if (!courant()) return stale();
  const dansBornes = (x: unknown, min: number, max: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
  const { largeur, contremarches, paillasse } = v;
  if (!dansBornes(largeur,0.01,100) || !dansBornes(contremarches,2,200) || !Number.isInteger(contremarches) || !dansBornes(paillasse,0.01,10))
    return refus("Vérifiez les dimensions de l’escalier.");
  const r = modifierEscalier(initial.modele, cible.id, { largeur, contremarches, paillasse }, cible.signature);
  if (!r.ok) return refus("Édition refusée : la géométrie n’est plus modifiable ou les dimensions ne conviennent pas.");
  if (r.modele === initial.modele) return { ok:true, resultat:{ annule:false, change:false } };
  if (!o.appliquerSiCourant(initial, r.modele, cible.occurrence)) return stale();
  return { ok:true, resultat:{ annule:false, change:true } };
}
