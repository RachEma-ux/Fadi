import { escalierIntact, niveauFini, type Escalier } from "./escaliers.js";
/** Objet natif d'étude distinct de l'Escalier droit et de tout groupe historique. */
import type { ParametresGardeEtudeV2, RiveGardeEscalierV2 } from "./escaliers-garde-corps-v2.js";
import { construireGeometrieEscalierV2, type ImplantationEscalierV2, type ResultatGeometrieEscalierV2 } from "./escaliers-geometrie-v2.js";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { signatureGroupe } from "./murs.js";

export interface ObjetEscalierV2 {
  readonly version: 1 | 2;
  readonly id: Id;
  readonly occurrence: Id;
  readonly signature: string;
  readonly pose: ImplantationEscalierV2;
  readonly parametres: ParametresTypologieEscalierV2;
  /** Témoin d’origine, sans lien vivant : seule la géométrie locale enregistrée pilote le calcul. */
  readonly sourceCourbe?: Id;
  readonly gardeEtude?: GardeEtudeEscalierV2;
}
export interface GardeEtudeEscalierV2 {
  readonly version: 1;
  readonly occurrence: Id;
  /** Absente dans les poses de préversion : la topologie ne peut alors pas être attestée. */
  readonly signatureTopologique?: string;
  readonly rive: RiveGardeEscalierV2;
  readonly parametres: ParametresGardeEtudeV2;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const identifiant = (v: unknown): v is Id => typeof v === "string" && v.length > 0 && v.length <= 128;
const borne = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e6;
const champs = (o: Record<string, unknown>, noms: readonly string[]) => Object.keys(o).every(k => noms.includes(k));
const champsCommun = ["type", "hauteurM", "contremarches", "gironM", "largeurM", "epaisseurM", "materiau", "contexte", "gardeCorps"];

function estPoseV2(p: unknown): p is ImplantationEscalierV2 {
  return objet(p) && champs(p, ["xM", "yM", "angleRad", "depart", "arrivee"]) && borne(p.xM) && borne(p.yM) && borne(p.angleRad)
    && identifiant(p.depart) && identifiant(p.arrivee) && p.depart !== p.arrivee;
}

export function estParametresObjetEscalierV2(p: unknown): p is ParametresTypologieEscalierV2 {
  if (!objet(p)) return false;
  const garde = p.gardeCorps;
  if (garde !== undefined && (!objet(garde) || !champs(garde, ["cote", "hauteurM"]))) return false;
  const radiaux = ["rayonInterieurM", "sens", "fouleeM"];
  const trace = p.type === "courbe" && p.trajetM !== undefined;
  const historique = p.type === "palier" || p.type === "l" || p.type === "u" || p.type === "balance";
  const extras = trace ? ["trajetM", "sens", "fouleeM"] : p.type === "courbe" ? radiaux
    : p.type === "helicoidal" ? [...radiaux, "degagementEntreToursM"]
    : p.type === "divergent" ? ["contremarchesAvantPalier", "profondeurPalierM"]
    : historique ? ["sens", "contremarchesAvantPalier", "profondeurPalierM", "videCentralM"] : null;
  const option = (v: unknown) => v === undefined || borne(v);
  return extras !== null && champs(p, [...champsCommun, ...extras])
    && [p.hauteurM, p.contremarches, p.gironM, p.largeurM, p.epaisseurM].every(borne)
    && (trace ? borne(p.fouleeM) && Array.isArray(p.trajetM) && p.trajetM.length <= 512
      && p.trajetM.every(x => Array.isArray(x) && x.length === 2 && x.every(borne))
      : historique ? [p.contremarchesAvantPalier, p.profondeurPalierM, p.videCentralM].every(option)
      : p.type === "divergent" ? [p.contremarchesAvantPalier, p.profondeurPalierM].every(borne)
      : borne(p.rayonInterieurM) && option(p.fouleeM) && (p.type !== "helicoidal" || borne(p.degagementEntreToursM)))
    && concevoirEscalierV2(p as ParametresTypologieEscalierV2).ok;
}

function estGardeEtude(g: unknown, p: ParametresTypologieEscalierV2): g is GardeEtudeEscalierV2 {
  if (!objet(g) || !champs(g, ["version", "occurrence", "signatureTopologique", "rive", "parametres"]) || g.version !== 1 || !identifiant(g.occurrence)) return false;
  if (g.signatureTopologique !== undefined && (typeof g.signatureTopologique !== "string"
    || !g.signatureTopologique.startsWith("faces-v1:") || g.signatureTopologique.length > 200_000)) return false;
  const r = g.rive, m = g.parametres;
  if (!objet(r) || !objet(m) || !champs(m, ["hauteurM", "retraitM", "sectionM"])) return false;
  if (!(r.volee === "palier-arriere"
    ? p.type === "divergent" && champs(r, ["volee"])
    : champs(r, ["volee", "cote"]) && (r.cote === "gauche" || r.cote === "droite")
      && (r.volee === "principale" || (p.type === "divergent" && (r.volee === "gauche" || r.volee === "droite"))))) return false;
  const { hauteurM, retraitM, sectionM } = m;
  return borne(hauteurM) && borne(retraitM) && borne(sectionM) && sectionM > 1e-6
    && hauteurM > sectionM && hauteurM <= 10 && retraitM > sectionM/Math.sqrt(2) && retraitM < p.largeurM/2;
}

function versionCoherente(version: 1 | 2, p: ParametresTypologieEscalierV2): boolean {
  if (p.type === "divergent") return version === 1;
  if (p.type === "helicoidal") return true;
  if (p.type === "courbe") return (p.trajetM !== undefined) === (version === 2);
  return version === 2;
}

export function estObjetEscalierV2(id: Id, v: unknown): v is ObjetEscalierV2 {
  return objet(v) && champs(v, ["id", "version", "occurrence", "signature", "pose", "parametres", "gardeEtude", "sourceCourbe"])
    && identifiant(v.id) && v.id === id && (v.version === 1 || v.version === 2) && identifiant(v.occurrence)
    && typeof v.signature === "string" && v.signature.length > 0 && v.signature.length <= 200_000
    && estPoseV2(v.pose) && estParametresObjetEscalierV2(v.parametres) && versionCoherente(v.version, v.parametres)
    && (v.sourceCourbe === undefined || (v.version === 2 && v.parametres.type === "courbe" && identifiant(v.sourceCourbe)))
    && (v.gardeEtude === undefined || (estGardeEtude(v.gardeEtude, v.parametres) && v.gardeEtude.occurrence !== v.occurrence));
}

type ResultatObjetV2 = Extract<ResultatGeometrieEscalierV2, { ok: false }>
  | { readonly ok: true; readonly modele: Modele; readonly id: Id; readonly occurrence: Id };

/** Témoin local de géométrie, pas une autorisation. V2 inclut la topologie, pas seulement les positions des sommets. */
function signatureNatif(m: Modele, occurrence: Id, version: 1 | 2): string | null {
  const initiale=signatureGroupe(m,occurrence);
  const racine=m.racine.occurrences[occurrence];
  if(version===1||!initiale||!racine)return initiale;
  const trier=(x:unknown):unknown=>Array.isArray(x)?x.map(trier):
    x&&typeof x==="object"?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,trier(v)])):x;
  const visites=new Set<Id>(), pile=[racine.definition];
  let a=0x811c9dc5,b=0x9e3779b9;
  const ajouter=(texte:string)=>{for(let i=0;i<texte.length;i++){
    const x=texte.charCodeAt(i);
    a=Math.imul(a^x,0x01000193);b=Math.imul(b^x,0x85ebca77);
  }};
  ajouter(initiale);
  while(pile.length){
    const id=pile.pop()!;
    if(visites.has(id))return null;
    visites.add(id);
    const c=m.definitions[id]?.contenu;
    if(!c)return null;
    ajouter(JSON.stringify(trier(c)));
    const enfants=Object.values(c.occurrences).map(x=>x.definition).sort();
    pile.push(...enfants);
  }
  return `escalier-natif/2:${(a>>>0).toString(16).padStart(8,"0")}${(b>>>0).toString(16).padStart(8,"0")}`;
}

/** Usage réservé au contrôleur officiel après accord; pas de registre générique des extensions. */
export function poserObjetEscalierV2(m: Modele, parametres: ParametresTypologieEscalierV2, pose: ImplantationEscalierV2, version: 1 | 2 = 1, sourceCourbe?: Id): ResultatObjetV2 {
  if (!estPoseV2(pose) || (sourceCourbe !== undefined && (!identifiant(sourceCourbe) || version !== 2 || parametres.type !== "courbe"))) return { ok: false, erreur: "implantation" };
  if (!estParametresObjetEscalierV2(parametres) || !versionCoherente(version, parametres)) return { ok: false, erreur: "conception" };
  const geo = construireGeometrieEscalierV2(m, parametres, pose);
  if (!geo.ok) return geo;
  const signature = signatureNatif(geo.modele, geo.occurrence, version);
  if (!signature) return { ok: false, erreur: "construction" };
  let id!: Id;
  const r = modifierAnnotations(geo.modele, (an, nouvelId) => {
    id = nouvelId("e");
    an.escaliersV2[id] = { id, version, occurrence: geo.occurrence, signature,
      pose: { ...pose }, parametres: structuredClone(parametres), ...(sourceCourbe ? { sourceCourbe } : {}) };
  });
  return { ok: true, modele: r.modele, id, occurrence: geo.occurrence };
}

/**
 * Topologie de la seule occurrence de garde E11. Les rotations du début d'un contour et l'ordre des faces/trous
 * n'ont pas d'effet; les cycles orientés, incidences de sommets et multiplicités sont conservés.
 */
export function signatureTopologiqueGardeEtude(m: Modele, escalier: Id, garde: Id): string | null {
  const parent = m.racine.occurrences[escalier];
  const rail = parent && m.definitions[parent.definition]?.contenu.occurrences[garde];
  const contenu = rail && m.definitions[rail.definition]?.contenu;
  if (!contenu) return null;
  const faces = Object.values(contenu.faces);
  if (!faces.length) return null;
  const cycle = (ids: readonly Id[]): string | null => {
    if (ids.length < 3 || new Set(ids).size !== ids.length || ids.some(id => !Object.hasOwn(contenu.sommets, id))) return null;
    const debut = ids.reduce((min, id, i) => id < ids[min]! ? i : min, 0);
    return JSON.stringify([...ids.slice(debut), ...ids.slice(0, debut)]);
  };
  const contours = [];
  for (const face of faces) {
    const externe = cycle(face.exterieur), trous = face.trous.map(cycle);
    if (externe === null || trous.some(trou => trou === null)) return null;
    contours.push(JSON.stringify([externe, trous.sort()]));
  }
  return `faces-v1:${JSON.stringify(contours.sort())}`;
}

/** Sélection racine seulement; les marches et les axes ne sont pas des objets Escalier. */
export function ouvrirObjetEscalierV2(m: Modele, occurrence: Id): Readonly<{
  objet: ObjetEscalierV2; geometrie: "intacte" | "modifiee"; gardeEtude: "absent" | "pose-etude" | "modifiee"; supports: "non-evalues"; tremie: "non-proposee";
}> | null {
  if (!m.racine.occurrences[occurrence]) return null;
  const objets = Object.values(m.annotations?.escaliersV2 ?? {}).filter(x => x.occurrence === occurrence);
  if (objets.length !== 1 || Object.values(m.annotations?.escaliers ?? {}).some(x => x.occurrence === occurrence)) return null;
  const objet = objets[0]!;
  const occ = m.racine.occurrences[occurrence]!;
  const z0 = niveauFini(m.annotations?.niveaux?.[objet.pose.depart]);
  const z1 = niveauFini(m.annotations?.niveaux?.[objet.pose.arrivee]);
  const gardeLue = objet.gardeEtude?.occurrence;
  const signatureGarde = objet.gardeEtude?.signatureTopologique;
  const gardeValide = gardeLue === undefined || (signatureGarde !== undefined
    && signatureTopologiqueGardeEtude(m, occurrence, gardeLue) === signatureGarde);
  const intact = gardeValide && z0 !== null && z1 !== null && occ.niveau === objet.pose.depart
    && Math.abs((occ.transformation[11] ?? NaN) - z0) <= 1e-6
    && Math.abs((z1 - z0) - objet.parametres.hauteurM) <= 1e-6
    && signatureNatif(m, occurrence, objet.version) === objet.signature;
  return { objet, geometrie: intact ? "intacte" : "modifiee",
    gardeEtude: gardeLue === undefined ? "absent" : intact ? "pose-etude" : "modifiee", supports: "non-evalues", tremie: "non-proposee" };
}


/** Point de lecture unique pour les consommateurs : aucune reclassification des groupes SDK et aucun fallback ambigu. */
export function lireEscalierNatifParOccurrence(m: Modele, occurrence: Id):
  | { readonly genre: "droit"; readonly objet: Escalier; readonly geometrie: "intacte" | "modifiee" }
  | ({ readonly genre: "v2-etude" } & NonNullable<ReturnType<typeof ouvrirObjetEscalierV2>>)
  | null {
  if (!m.racine.occurrences[occurrence]) return null;
  const droits = Object.values(m.annotations?.escaliers ?? {}).filter(x => x.occurrence === occurrence);
  const v2 = Object.values(m.annotations?.escaliersV2 ?? {}).filter(x => x.occurrence === occurrence);
  if (droits.length + v2.length !== 1) return null;
  const droit = droits[0];
  if (droit) return { genre: "droit", objet: droit, geometrie: escalierIntact(m, droit) ? "intacte" : "modifiee" };
  const etude = ouvrirObjetEscalierV2(m, occurrence);
  return etude ? { genre: "v2-etude", ...etude } : null;
}

/** Relecture du graphe interne avant remplacement. Les ids de l'objet et de la définition racine ne changent jamais. */
function sousEntitesEscalier(m: Modele, definition: Id): { ids: Set<Id>; definitions: Set<Id> } | null {
  const ids = new Set<Id>(), definitions = new Set<Id>();
  const pile = [definition];
  while (pile.length) {
    const id = pile.pop()!;
    if (definitions.has(id)) return null; // pas d'instance imbriquée partagée dans un escalier régénérable
    definitions.add(id);
    const c = m.definitions[id]?.contenu;
    if (!c) return null;
    for (const table of [c.sommets, c.aretes, c.faces, c.courbes, c.occurrences]) {
      for (const enfant of Object.keys(table)) ids.add(enfant);
    }
    for (const o of Object.values(c.occurrences)) {
      if (o.verrouille || o.materiau || o.donnees || o.balise || o.masquee) return null;
      pile.push(o.definition);
    }
  }
  ids.delete(definition);
  for (const d of definitions) if (d !== definition) ids.add(d);
  return { ids, definitions };
}

function ancreInterne(v: unknown, ids: ReadonlySet<Id>): boolean {
  if (typeof v === "string") return ids.has(v);
  if (v === null || typeof v !== "object") return false;
  return Object.entries(v).some(([k, x]) => ids.has(k) || ancreInterne(x, ids));
}

/** Réédition explicite, seulement pour les formes natives posées avec le contrat version 2. */
export function modifierObjetEscalierV2(m: Modele, id: Id, parametres: ParametresTypologieEscalierV2, signatureAttendue: string): ResultatObjetV2 {
  const echec = { ok: false, erreur: "construction" } as const;
  const avant = m.annotations?.escaliersV2?.[id];
  if (!avant || avant.version !== 2 || avant.gardeEtude || avant.signature !== signatureAttendue
    || avant.parametres.type !== parametres.type || !estParametresObjetEscalierV2(parametres) || !versionCoherente(2, parametres)) return echec;
  const occurrence = avant.occurrence, o = m.racine.occurrences[occurrence];
  const lecture = ouvrirObjetEscalierV2(m, occurrence);
  if (!o || !lecture || lecture.geometrie !== "intacte" || o.verrouille || o.masquee
    || (o.balise && m.annotations?.balises[o.balise]?.verrouillee)) return echec;
  const d = m.definitions[o.definition];
  const sous = sousEntitesEscalier(m, o.definition);
  if (!d || !sous || !sous.definitions.has(d.id) || d.genre !== "groupe"
    || ancreInterne(m.annotations, sous.ids) || ancreInterne(o.donnees, sous.ids)) return echec;
  for (const autre of Object.values(m.racine.occurrences)) {
    if (autre.id !== occurrence && sous.definitions.has(autre.definition)) return echec;
  }
  for (const externe of Object.values(m.definitions)) {
    if (sous.definitions.has(externe.id)) continue;
    if (ancreInterne(externe, sous.ids) || Object.values(externe.contenu.occurrences).some(x=>sous.definitions.has(x.definition))) return echec;
  }
  if (JSON.stringify(parametres) === JSON.stringify(avant.parametres)) return { ok: true, modele: m, id, occurrence };
  const geo = construireGeometrieEscalierV2(m, parametres, avant.pose);
  if (!geo.ok) return geo;
  const temporaire = geo.modele.racine.occurrences[geo.occurrence];
  const nouvelle = temporaire && geo.modele.definitions[temporaire.definition];
  if (!nouvelle) return echec;
  const occurrences = { ...geo.modele.racine.occurrences };
  delete occurrences[geo.occurrence];
  const definitions = { ...geo.modele.definitions };
  for (const ancienne of sous.definitions) if (ancienne !== d.id) delete definitions[ancienne];
  delete definitions[nouvelle.id];
  definitions[d.id] = { ...d, contenu: nouvelle.contenu };
  const travail = { ...geo.modele, racine: { ...geo.modele.racine, occurrences }, definitions };
  const signature = signatureNatif(travail, occurrence, 2);
  if (!signature) return echec;
  const r = modifierAnnotations(travail, an => {
    an.escaliersV2[id] = { ...avant, parametres: structuredClone(parametres), signature };
  });
  return { ok: true, modele: r.modele, id, occurrence };
}
