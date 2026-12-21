import { concevoirEscalierV2, calculEscalier, contexte, modifierEscalier, longueurVolee, estContexteEscalierDroitV2, FORMAT_CONTEXTE_ESCALIER_DROIT, hauteurAFranchir, lireContexteEscalierDroit, lireEscalierNatifParOccurrence, lireNombreSaisi, type ParametresTypologieEscalierV2, type RiveGardeEscalierV2, type DemandeSaisie, type Id, type Modele, type PaquetExtension, type ValeursSaisie, v3 } from "@parcours/sandbox-planche-model";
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

/** Textes en français (D-163) : le dialogue est traduit dans le DOM de la Planche, le refus renvoyé au panneau isolé l'est ici. */
export async function poserEscalierDroitDepuisCarte(o: ContextePose): Promise<ReponseActionPanneau> {
  return traduireReponseEscalierPourCarte(await poserEscalierDroitDepuisCarteFr(o), o.langue);
}

async function poserEscalierDroitDepuisCarteFr(o: ContextePose): Promise<ReponseActionPanneau> {
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "pose_native_indisponible", detail });
  const preuveRefusee = () => refus("Le paquet Escaliers officiel actif ne peut pas être vérifié.");
  const horsContexte = () => refus("Ouvrez Escaliers sur cette Planche en édition.");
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
  if (typeof w !== "number" || !Number.isFinite(w) || w <= 0 || w > 100 || typeof n !== "number" || !Number.isInteger(n) || n < 2 || n > 200 || typeof g !== "number" || !Number.isFinite(g) || g <= 0 || g > 10) return refus("Les paramètres de la carte sont invalides.");
  const niveaux = Object.values(initial.modele.annotations?.niveaux ?? {}).filter((niveau) => niveau.solFini !== undefined).sort((a,b) => a.altitude + a.solFini! - b.altitude - b.solFini!);
  if (niveaux.length < 2 || niveaux.length > 40) return refus("Deux à quarante niveaux finis sont nécessaires pour choisir le départ et l’arrivée.");
  const choix = niveaux.map(({ id, nom }) => ({ valeur: id, libelle: nom.slice(0,60) }));
  const nombre = (id: string, libelle: string, valeur: number, min = -1e6, max = 1e6) => ({ genre:"nombre" as const, id, libelle, valeur, min, max, unite:"m" });
  const matieres = Object.values(initial.modele.annotations?.materiaux ?? {})
    .sort((a,b) => a.nom.localeCompare(b.nom, o.langue === "en" ? "en" : "fr") || a.id.localeCompare(b.id))
    .map(m => ({ valeur: m.id, libelle: m.nom.slice(0,60) }));
  const nonRenseigne = { valeur: "", libelle: "Non renseigné" };
  const choixFacultatif = (id: string, libelle: string, options: readonly (readonly [string, string])[]) =>
    ({ genre: "choix" as const, id, libelle, valeur: options.some(([k])=>k===design[id])?design[id]!:"", choix: [nonRenseigne, ...options.map(([valeur, libelle]) => ({ valeur, libelle }))] });
  const v = await o.dialoguer({ titre: "Préparer la pose d’un droit natif", champs: [
    { genre:"choix", id:"depart", libelle:"Niveau fini de départ", valeur:choix.some(x=>x.valeur===design.depart)?design.depart!:choix[0]!.valeur, choix },
    { genre:"choix", id:"arrivee", libelle:"Niveau fini d’arrivée", valeur:choix.some(x=>x.valeur===design.arrivee)?design.arrivee!:choix[1]!.valeur, choix },
    nombre("piedX","X (départ / start)",0), nombre("piedY","Y (départ / start)",0),
    nombre("arriveeX","X (arrivée / arrival)",(n-1)*g), nombre("arriveeY","Y (arrivée / arrival)",0),
    nombre("paillasse","Paillasse",0.18,0.01,10),
    { genre:"choix", id:"materiau", libelle:"Matière déclarée du projet (sans peinture)", valeur:matieres.some(x=>x.valeur===design.matiere)?design.matiere!:"", choix:[nonRenseigne, ...matieres] },
    ...(design.matiere ? [{genre:"case" as const,id:"peindreMatiere",libelle:"Appliquer la matière native à l’objet",valeur:true}]:[]),
    choixFacultatif("usage", "Usage déclaré du bâtiment", [
      ["habitation", "Habitation"], ["bureaux", "Bureaux"], ["enseignement", "Enseignement"],
      ["commerce-hotellerie", "Commerce / hôtellerie"], ["sante", "Santé"],
      ["industrie", "Industrie"], ["mixte", "Mixte"], ["autre", "Autre"],
    ]),
    choixFacultatif("exposition", "Exposition déclarée", [
      ["interieur","Intérieur"], ["exterieur-abrite","Extérieur abrité"],
      ["exterieur-expose","Extérieur exposé"],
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
    return refus("Vérifiez la matière du projet, l’usage et l’exposition déclarés.");
  const pose = creerConfirmationEscalierDroitHote(o);
  const p = pose.preparer({
    pied:v3(lireNombre(v.piedX),lireNombre(v.piedY),0), arrivee:v3(lireNombre(v.arriveeX),lireNombre(v.arriveeY),0),
    ...(v.peindreMatiere===true&&typeof materiau==="string"?{matiere:materiau}:{}),
    parametres:{ depart:String(v.depart ?? ""), arrivee:String(v.arrivee ?? ""), largeur:w, contremarches:n, paillasse:lireNombre(v.paillasse),
      ...(declare && estContexteEscalierDroitV2(contexteV2) ? { contexteV2 } : {}) },
  });
  if (!p) return refus("Pose refusée : vérifiez les niveaux, la volée et la paillasse.");
  const fmt = new Intl.NumberFormat(o.langue === "en" ? "en" : "fr", { minimumFractionDigits: 3, maximumFractionDigits: 4 });
  const mesure = (libelle: string, m: number) => `${libelle} : ${fmt.format(m)} m`;
  const hauteurSimulee = d?.hauteur;
  const recapitulatif = [
    `Départ : ${p.depart}`,
    `Arrivée : ${p.arrivee}`,
    mesure("Hauteur à franchir (niveaux finis)", p.hauteur),
    ...(typeof hauteurSimulee === "number" && Number.isFinite(hauteurSimulee) && hauteurSimulee > 0 && hauteurSimulee <= 100
      ? [mesure("Hauteur simulée dans la carte", hauteurSimulee)] : []),
    mesure("Longueur de volée", p.longueur),
    mesure("Hauteur de contremarche", p.contremarche),
    mesure("Giron", p.giron),
    mesure("Largeur", p.largeur),
    mesure("2h + g", 2 * p.contremarche + p.giron),
  ];
  try {
    const accord = await o.dialoguer({
      titre: "Confirmer la pose d’un droit natif",
      champs: [{ genre:"case", id:"confirme", libelle:"Créer un nouvel objet natif (sans percer de trémie)", valeur:false }],
    }, recapitulatif, { faces: p.faces, courant });
    if (accord === null) return { ok: true, resultat: { annule:true } };
    if (accord.confirme !== true) return refus("Cochez la confirmation de création dans la Planche.");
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
const TITRES_ETUDE = {
  courbe: "Confirmer l’étude : escalier courbe",
  helicoidal: "Confirmer l’étude : escalier hélicoïdal",
  divergent: "Confirmer l’étude : escalier à double volée divergente",
} as const;

/** Réservé à l’action nommée de la carte officielle, sans droit générique dans le SDK. */
/** Textes en français (D-163) : le dialogue est traduit dans le DOM de la Planche, le refus renvoyé au panneau isolé l'est ici. */
export async function poserEtudeEscalierDepuisCarte(o: ContextePose): Promise<ReponseActionPanneau> {
  return traduireReponseEscalierPourCarte(await poserEtudeEscalierDepuisCarteFr(o), o.langue);
}

async function poserEtudeEscalierDepuisCarteFr(o: ContextePose): Promise<ReponseActionPanneau> {
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "pose_native_indisponible", detail });
  const paquet = () => refus("Le paquet Escaliers officiel actif ne peut pas être vérifié.");
  const contexte = () => refus("Ouvrez Escaliers sur cette Planche en édition.");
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
  if (type !== "courbe" && type !== "helicoidal" && type !== "divergent") return refus("Typologie d’étude inconnue.");

  if(d?.mode==="simulation")return {ok:true,resultat:simulationEtude(type,design)};
  const niveaux = Object.values(departAction.modele.annotations?.niveaux ?? {}).filter(v => Number.isFinite(v.altitude + (v.solFini ?? NaN)))
    .sort((a,b) => a.altitude + a.solFini! - b.altitude - b.solFini!);
  if (niveaux.length < 2 || niveaux.length > 40) return refus("Deux à quarante niveaux finis sont nécessaires.");
  const niveauxChoix = niveaux.map(n => ({ valeur: n.id, libelle: n.nom.slice(0,60) }));
  const nombre = (id: string, libelle: string, valeur: number, min: number, max: number, unite = "m") =>
    ({ genre: "nombre" as const, id, libelle, valeur, min, max, unite });
  // Rien n’est prérempli par le code : une valeur non déclarée dans la carte reste vide (« non évaluée ») et le
  // dialogue refuse de rendre un nombre vide ; un choix non déclaré reste « Non renseigné » et la création est refusée.
  const declare = (id: string, min: number, max: number) => nombreConception(design, id, NaN, min, max);
  const choix = (id: string, libelle: string, options: readonly (readonly [string, string])[], declaree: string|undefined = design[id]) =>
    ({ genre: "choix" as const, id, libelle, valeur: options.some(([k])=>k===declaree)?declaree!:"",
      choix: [{ valeur: "", libelle: "Non renseigné" }, ...options.map(([valeur, libelle]) => ({ valeur, libelle }))] });
  const facultatif = (id: string, libelle: string, valeur: number) =>
    ({ genre: "texte" as const, id, libelle, valeur: Number.isFinite(valeur) ? String(valeur) : "" });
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
  const sim=simulationEtude(type,design);
  // Ne jamais remplacer silencieusement une rotation refusée par un giron de secours.
  if ("erreur" in sim && sim.erreur === "rotation") return refus("Étude non posée : corrigez la rotation dans le Calculateur-Designer, puis recalculez. Rien n’a été créé.");
  // Le giron issu de la rotation n'est repris que si le rayon est déclaré (la simulation complète un rayon absent).
  const rotationDeclaree = declare("rotation", 0, 1e4) > 0, rayonDeclare = Number.isFinite(declare("rayon", 0.01, 100));
  const gSim = "giron" in sim && typeof sim.giron === "number" && (type === "divergent" || !rotationDeclaree || rayonDeclare)
    ? sim.giron : declare("giron", 0.01, 10);
  const nContremarches = declare("nombre", 3, 150);
  const expositionDeclaree = design.exposition === "interieur" ? "interieur"
    : design.exposition === "exterieur-abrite" || design.exposition === "exterieur-expose" ? "exterieur" : undefined;
  const v = await o.dialoguer({ titre: TITRES_ETUDE[type], champs: [
    choix("depart", "Niveau fini de départ", niveauxChoix.map(x => [x.valeur, x.libelle] as const)),
    choix("arrivee", "Niveau fini d’arrivée", niveauxChoix.map(x => [x.valeur, x.libelle] as const)),
    nombre("piedX", "X du départ", declare("implantationX", -1e6, 1e6), -1e6, 1e6),
    nombre("piedY", "Y du départ", declare("implantationY", -1e6, 1e6), -1e6, 1e6),
    nombre("orientation", "Orientation", declare("implantationAngle", -360, 360), -360, 360, "°"),
    nombre("contremarches", "Contremarches", Math.round(nContremarches), 3, 150, ""),
    nombre("giron", "Giron sur l’axe médian", gSim, 0.01, 10),
    nombre("largeur", "Largeur", declare("largeur", 0.01, 100), 0.01, 100),
    nombre("epaisseur", "Épaisseur de marche (géométrie d’étude)", declare("epaisseurMarche", 0.001, 1), 0.001, 1),
    choix("materiau", "Matériau déclaré", [
      ["bois","Bois"],["beton","Béton"],["acier","Acier"],["pierre","Pierre"],["verre","Verre"],["mixte","Mixte"],["autre","Autre"],
    ]),
    choix("contexte", "Contexte déclaré", [["interieur","Intérieur"],["exterieur","Extérieur"]], expositionDeclaree),
    ...(type === "divergent" ? [
      nombre("palierRang","Contremarches jusqu’au palier",Math.round(declare("rangPalier",2,148)),2,148,""),
      nombre("palierProfondeur","Profondeur du palier",declare("profondeurPalier",0.01,100),0.01,100),
    ] : [
      nombre("rayon","Rayon intérieur", declare("rayon", 0.01, 100), 0.01, 100),
      ...(design.foulee?[nombre("foulee","Distance de foulée",declare("foulee",0.001,100),0.001,100)]:[]),
      choix("sens","Sens de montée", [["gauche","Gauche"],["droite","Droite"]]),
      ...(type === "helicoidal" ? [nombre("degagement","Dégagement demandé entre tours", declare("echappeeCible",0.01,20),0.01,20)] : []),
    ]),
    { genre: "choix" as const, id: "gardeRive", libelle: "Main courante et poteaux d’étude, sans remplissage", valeur: "aucune",
      choix: [{ valeur: "aucune", libelle: "Aucun tronçon" }, ...rives.map(r => ({ valeur: r.id, libelle: r.libelle }))] },
    // Facultatifs tant qu'aucun tronçon n'est choisi : laissés vides, ils refusent la création d'un tronçon.
    facultatif("gardeHauteur", "Si tronçon choisi : hauteur", declare("gardeHauteur", 0.01, 10)),
    facultatif("gardeRetrait", "Si tronçon choisi : retrait du bord", NaN),
    facultatif("gardeSection", "Si tronçon choisi : section carrée", NaN),
    { genre:"case", id:"confirme", libelle:"Créer une étude sans support ni garde-corps validés, sans trémie ni IFC", valeur:false },
  ] });
  if (v === null) return { ok: true, resultat: { annule: true } };
  if (v.confirme !== true) return refus("Confirmez la création de l’étude dans la Planche.");
  if (!courant()) return contexte();
  if (await o.lirePreuve() !== empreinte) return paquet();
  if (!courant()) return contexte();
  const lireNombre = (x: unknown) => typeof x === "number" && Number.isFinite(x) ? x : NaN;
  const depart = String(v.depart ?? ""), arrivee = String(v.arrivee ?? "");
  const hauteurM = hauteurAFranchir(departAction.modele, depart, arrivee);
  if (hauteurM === null || !(hauteurM > 0)) return refus("Vérifiez l’ordre des niveaux finis.");
  const materiau = v.materiau, environnement = v.contexte, sens = v.sens;
  if (materiau === "") return refus("Famille de matière non évaluée : choisissez-la avant la pose.");
  if (environnement === "") return refus("Exposition non évaluée : choisissez-la avant la pose.");
  if (type !== "divergent" && sens === "") return refus("Sens de montée non évalué : choisissez-le avant la pose.");
  if (materiau !== "bois" && materiau !== "beton" && materiau !== "acier" && materiau !== "pierre" && materiau !== "verre" && materiau !== "mixte" && materiau !== "autre")
    return refus("Matériau déclaré invalide.");
  if (environnement !== "interieur" && environnement !== "exterieur") return refus("Contexte déclaré invalide.");
  if (type !== "divergent" && sens !== "gauche" && sens !== "droite") return refus("Sens de montée invalide.");
  const garde = design.gardeCote;
  const hg=nombreConception(design,"gardeHauteur",NaN,0.001,100);
  const commun = { ...(garde==="gauche"||garde==="droite"||garde==="deux"?{gardeCorps:{cote:garde,hauteurM:hg} as const}:{}), hauteurM, contremarches:lireNombre(v.contremarches), largeurM:lireNombre(v.largeur), gironM:lireNombre(v.giron),
    epaisseurM:lireNombre(v.epaisseur), materiau, contexte:environnement } as const;
  const radial = { rayonInterieurM:lireNombre(v.rayon), ...(v.foulee!==undefined?{fouleeM:lireNombre(v.foulee)}:{}), sens: sens === "droite" ? "droite" as const : "gauche" as const };
  const parametres: ParametresTypologieEscalierV2 = type === "divergent"
    ? { ...commun, type, contremarchesAvantPalier:lireNombre(v.palierRang), profondeurPalierM:lireNombre(v.palierProfondeur) }
    : type === "helicoidal" ? { ...commun, ...radial, type, degagementEntreToursM:lireNombre(v.degagement) } : { ...commun, ...radial, type };
  const rive = rives.find(r => r.id === v.gardeRive)?.rive;
  if (v.gardeRive !== undefined && v.gardeRive !== "aucune" && !rive) return refus("Rive de tronçon invalide.");
  const lireTexte = (x: unknown) => typeof x === "string" ? lireNombreSaisi(x) ?? NaN : lireNombre(x);
  const confirmation = creerConfirmationEscalierDroitHote(o);
  const p = confirmation.preparerEtudeV2({ parametres, ...(design.matiere&&Object.hasOwn(departAction.modele.annotations?.materiaux??{},design.matiere)?{matiere:design.matiere}:{}), pose: { depart, arrivee, xM:lireNombre(v.piedX), yM:lireNombre(v.piedY),
    angleRad:lireNombre(v.orientation) * Math.PI / 180 },
    ...(rive ? { gardeEtude: { rive, parametres: {
      hauteurM: lireTexte(v.gardeHauteur), retraitM: lireTexte(v.gardeRetrait), sectionM: lireTexte(v.gardeSection),
    } } } : {}),
  });
  if(!p)return rive ? refus("Étude non posée : vérifiez les dimensions et l’appui du tronçon. Rien n’a été créé.") : refus("Étude refusée : vérifiez les niveaux, le giron, le rayon ou le palier.");
  try{
    if(d?.conception){
      const fmt=new Intl.NumberFormat(o.langue==="en"?"en":"fr",{maximumFractionDigits:3});
      const mesure=(libelle:string,x:number)=>libelle+" : "+fmt.format(x)+" m";
      const rotationReelle = parametres.type === "divergent" ? [] : [
        "Rotation réelle : " + fmt.format(
          (parametres.contremarches - 1) * parametres.gironM /
          (parametres.rayonInterieurM + (parametres.fouleeM ?? parametres.largeurM / 2)) * 180 / Math.PI,
        ) + "°",
      ];
      const accord=await o.dialoguer({titre:"Confirmer l’aperçu de l’escalier",champs:[{genre:"case",id:"confirme",libelle:"Valider l’implantation native",valeur:false}]},
        [p.depart+" / "+p.arrivee,mesure("Hauteur réelle",p.hauteur),mesure("Contremarche",p.hauteur/commun.contremarches),mesure("Giron",commun.gironM),mesure("Largeur",commun.largeurM), ...rotationReelle],
        {faces:p.faces,courant});
      if(!accord)return {ok:true,resultat:{annule:true}};
      if(accord.confirme!==true)return refus("Confirmez la pose.");
      if(!courant()||await o.lirePreuve()!==empreinte||!courant())return contexte();
    }
    if(!confirmation.confirmer(p.confirmation).ok)return contexte();
    return {ok:true,resultat:{annule:false}};
  }finally{confirmation.annuler();}
}

/** Lecture seule de la sélection courante, pas de paramètre occurrence dans la demande de la carte. */
type ContexteLecture = {
  paquet: PaquetExtension; langue: string; lire: () => EtatHote; lirePreuve: () => Promise<string | null>;
  selection: () => readonly Id[]; panneauActif: () => boolean;
};
export async function lireEtudeEscalierDepuisCarte(o: ContexteLecture): Promise<ReponseActionPanneau> {
  return traduireReponseEscalierPourCarte(await lireEtudeEscalierDepuisCarteFr(o), o.langue);
}

async function lireEtudeEscalierDepuisCarteFr(o: ContexteLecture): Promise<ReponseActionPanneau> {
  const refus = (detail: string): ReponseActionPanneau => ({ ok: false, erreur: "etude_native_indisponible", detail });
  const initial = o.lire();
  const s = o.selection();
  if (s.length !== 1 || !initial.racine || !o.panneauActif()) return refus("Sélectionnez un escalier natif à la racine.");
  const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(o.paquet), o.lirePreuve()]);
  if (!empreinte || preuve !== empreinte) return refus("Le paquet Escaliers officiel actif ne peut pas être vérifié.");
  const stale = () => refus("La sélection ou la Planche a changé. Réessayez.");
  const selectionCourante = (e: EtatHote) => {
    const ids = o.selection();
    return o.panneauActif() && e.racine && e.planche === initial.planche && e.modele === initial.modele
      && e.revision === initial.revision && ids.length === 1 && ids[0] === s[0];
  };
  const apres = o.lire();
  if (!selectionCourante(apres)) return stale();
  const r = lireEscalierNatifParOccurrence(apres.modele, s[0]!);
  if (!r || apres.modele.racine.occurrences[s[0]!]!.masquee) return refus("La sélection n’est pas un escalier natif.");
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
