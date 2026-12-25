/**
 * Volume composé (famille F04 « Solides et booléens », lot 0 ; catalogue D2-F1-015) — booléen non destructif. Pur : ni
 * React, ni DOM, ni moteur booléen (injecté : `AdaptateurBooleens`).
 *
 * Un volume composé est un groupe dont la définition porte `volumeCompose` : la liste ordonnée de ses volumes sources
 * (définitions de groupes solides, placées dans le repère du volume), chacun avec son opération (unir, retirer,
 * intersecter) et son état actif. La première source active est la base. Deux états :
 *
 * - **fermé** : le contenu de la définition est le résultat (faces planes), le seul que lisent l'affichage, les exports,
 *   les coupes et les métrés ; les sources ne sont posées nulle part et restent gardées par la définition ;
 * - **ouvert** (`ouvrirVolume`) : le contenu montre les sources comme des groupes ordinaires (un par source, même
 *   identifiant), modifiables par tous les outils ; le dernier résultat est rangé dans la définition `resultat`.
 *   `fermerVolume` relit les sources, recalcule et remet le résultat.
 *
 * Un recalcul qui échoue (source qui n'est plus un solide, résultat vide) ne change rien en silence : le dernier résultat
 * reste, le motif est noté (`motif`). Chaque opération rend un seul modèle : un seul pas d'annulation.
 * Retouche directe du résultat (décision de Roch du 29.11.2026) : refusée par `Travail.ouvrir` ; on ouvre le volume ou on
 * le finalise (`finaliserVolume`, le résultat devient un groupe ordinaire).
 * Les définitions sources ne sont jamais purgées tant qu'un volume les cite (`Travail.fermer`, `definitionsCitees`).
 */
import { avecOrigines, objetsDuSiteDesignes, originesObjet, unirOrigines } from "./origine-objets.js";
import { type Contexte, type Definition, type FacesPolygonales, type Id, type Matrice4, type Modele, type Occurrence, appliquer, creerGroupeDepuisFaces, IDENTITE, matriceChemin } from "./geometrie-libre.js";
import type { Vec3 } from "./vecteur.js";
import { type Maillage, PasUnSolide, facesDuMaillage, maillageDuSolide, motifNonSolide, volumeDuMaillage } from "./maillage.js";
import { segmentsAretesSolide, type MotifAreteSolide } from "./reparation-solide.js";
import { booleenRecentre, plansOrigine, recalerFaces } from "./modelisation-l8.js";
import type { AdaptateurBooleens } from "./outils/machine.js";
import { facesOrigine, materiauxDuResultat } from "./outils/report-matieres.js";
import { definitionsCitees, volumeEnBoucle } from "./volume-compose-refs.js";

export { definitionsCitees, estVolumeCompose, MOTIF_RETOUCHE_VOLUME, OPERATIONS_VOLUME, volumeEnBoucle, volumesCoherents } from "./volume-compose-refs.js";

import type { OperationVolume } from "./volume-compose-refs.js";
export type { OperationVolume } from "./volume-compose-refs.js";

/** Un volume source : sa définition (groupe solide), sa place dans le repère du volume, son opération, son état. */
export interface SourceVolume {
  readonly id: Id;
  readonly definition: Id;
  readonly transformation: Matrice4;
  /** Ignorée pour la base (première source active). */
  readonly operation: OperationVolume;
  readonly active: boolean;
}

export interface VolumeCompose {
  readonly sources: readonly SourceVolume[];
  readonly ouvert: boolean;
  /** Ouvert seulement : définition qui garde le dernier résultat pendant l'édition des sources. */
  readonly resultat?: Id;
  /** Motif du dernier recalcul refusé ; absent = résultat à jour. */
  readonly motif?: string;
}

const MESSAGES = {
  "deux-solides": "Choisissez deux solides différents.",
  "non-solide": "Cet objet n'est pas un solide : {motif}.",
  "mur": "Un mur se régénère lui-même : il ne peut pas devenir un volume source.",
  "verrouille": "Cet objet est verrouillé.",
  "inconnu": "Objet introuvable dans ce contexte.",
  "pas-volume": "Cet objet n'est pas un volume composé.",
  "deja-ouvert": "Ce volume composé est déjà ouvert.",
  "ferme": "Ce volume composé est fermé : ouvrez-le d'abord.",
  "geometrie-libre": "Le volume contient de la géométrie libre : groupez-la ou effacez-la avant de fermer.",
  "sans-base": "Il faut au moins un volume source actif.",
  "vide": "Le résultat est vide : les volumes ne se recouvrent pas comme il faut.",
  "source-inconnue": "Volume source introuvable : {source}.",
  "ouvert-finaliser": "Fermez le volume composé avant de le finaliser.",
  "boucle": "Un volume composé ne peut pas se contenir lui-même.",
} as const;
export type CleVolume = keyof typeof MESSAGES;
/**
 * Clé et paramètres d'un motif noté (texte français du modèle), pour l'afficher dans la langue de l'interface ;
 * `null` si le motif ne vient pas de ce module (le motif brut est alors seul disponible).
 */
export function lireMotifVolume(motif: string): { readonly cle: CleVolume; readonly args: Readonly<Record<string, string>> } | null {
  for (const [cle, gabarit] of Object.entries(MESSAGES) as [CleVolume, string][]) {
    const motifRe = new RegExp(`^${gabarit.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, "(?<$1>.*)")}$`, "su");
    const r = motifRe.exec(motif);
    if (r) return { cle, args: { ...(r.groups ?? {}) } };
  }
  return null;
}
/** Diagnostic transitoire, transmissible par le Worker ; les segments sont dans le repère du volume. */
export interface DiagnosticAretesVolume {
  readonly source: Id;
  readonly rang: number;
  readonly nom: string;
  readonly aretes: readonly { readonly id: Id; readonly motif: MotifAreteSolide; readonly segment: readonly [Vec3, Vec3] }[];
}

export class ErreurVolume extends Error {
  constructor(
    readonly cle: CleVolume,
    readonly args: Readonly<Record<string, string>> = {},
    readonly diagnosticAretes?: DiagnosticAretesVolume,
  ) {
    super(Object.entries(args).reduce<string>((t, [k, v]) => t.replace(`{${k}}`, v), MESSAGES[cle]));
    this.name = "ErreurVolume";
  }
}


const CTX_VIDE: Contexte = Object.freeze({ sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} });

// ————————————————————————————————————————————————————————————— Lecture

/** Définition et volume composé portés par une occurrence, ou null. */
export function volumeDe(m: Modele, occ: Id): { readonly definition: Definition; readonly volume: VolumeCompose } | null {
  const o = trouver(m, occ)?.occurrence;
  const d = o ? m.definitions[o.definition] : undefined;
  return d?.volumeCompose ? { definition: d, volume: d.volumeCompose } : null;
}

// ————————————————————————————————————————————————————————————— Recalcul

/** Modèle réduit à des occurrences posées à la racine : sert à lire les maillages et les faces des sources. */
function scene(m: Modele, poses: readonly { readonly id: Id; readonly definition: Id; readonly transformation: Matrice4 }[]): Modele {
  const occurrences: Record<Id, Occurrence> = {};
  for (const p of poses) occurrences[p.id] = { id: p.id, definition: p.definition, transformation: p.transformation };
  return { racine: { ...CTX_VIDE, occurrences }, definitions: m.definitions, prochainId: m.prochainId };
}

/** Résultat calculé des sources actives, dans le repère du volume : contenu prêt et prochain identifiant. */
function calculer(m: Modele, moteur: AdaptateurBooleens, sources: readonly SourceVolume[], nom: string): { contenu: Contexte; prochainId: number } {
  const actives = sources.filter((s) => s.active);
  if (!actives.length) throw new ErreurVolume("sans-base");
  for (const s of actives) if (!m.definitions[s.definition]) throw new ErreurVolume("source-inconnue", { source: s.id });
  const sc = scene(m, actives);
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i]!;
    if (!s.active) continue;
    const motif = motifNonSolide(sc, s.id);
    if (motif) {
      const aretes = segmentsAretesSolide(sc, s.id).map(({ id, motif, segment }) => ({
        id, motif, segment: [appliquer(s.transformation, segment[0]), appliquer(s.transformation, segment[1])] as const,
      }));
      const diagnostic = aretes.length
        ? { source: s.id, rang: i + 1, nom: m.definitions[s.definition]!.nom, aretes }
        : undefined;
      throw new ErreurVolume("non-solide", { motif }, diagnostic);
    }
  }
  let mesh: Maillage | null = null;
  for (const s of actives) {
    const x = maillageDuSolide(sc, s.id);
    if (!mesh) mesh = x;
    else if (s.operation === "union") mesh = booleenRecentre((p, q) => moteur.union(p, q), mesh, x);
    else if (s.operation === "soustraction") mesh = booleenRecentre((p, q) => moteur.difference(p, q), mesh, x);
    else mesh = booleenRecentre((p, q) => moteur.intersection(p, q), mesh, x);
  }
  if (!mesh || mesh.triangles.length === 0 || Math.abs(volumeDuMaillage(mesh)) < 1e-12) throw new ErreurVolume("vide");
  const ids = actives.map((s) => s.id);
  const faces: FacesPolygonales = recalerFaces(facesDuMaillage(mesh).faces, plansOrigine(sc, ids));
  if (!faces.length) throw new ErreurVolume("vide");
  const r = creerGroupeDepuisFaces({ ...sc, racine: CTX_VIDE }, faces, { nom, materiauxFaces: materiauxDuResultat(faces, facesOrigine(sc, ids)) });
  const contenu = r.modele.definitions[r.definition]!.contenu;
  return { contenu, prochainId: r.modele.prochainId };
}

function avecDefinition(m: Modele, d: Definition, prochainId = m.prochainId): Modele {
  return { ...m, definitions: { ...m.definitions, [d.id]: d }, prochainId };
}

function motifDe(e: unknown): string {
  if (e instanceof ErreurVolume || e instanceof PasUnSolide) return e.message;
  return e instanceof Error ? e.message : String(e);
}

/** Références et identifiants sont figés avant l’envoi au travailleur. */
export interface TravailRecalculVolume {
  readonly modele:Modele;
  readonly sources:readonly SourceVolume[];
  readonly nom:string;
}
export interface RecalculVolumePrepare {
  readonly base:Modele;
  readonly modele:Modele;
  readonly definition:Id;
  readonly sources:readonly SourceVolume[];
  readonly travail:TravailRecalculVolume;
  readonly fermeture?:{readonly resultat?:Id; readonly dernier:Contexte};
}
export type IssueRecalculVolume =
  | {readonly ok:true;readonly contenu:Contexte;readonly prochainId:number}
  | {readonly ok:false;readonly motif:string;readonly diagnosticAretes?:DiagnosticAretesVolume};

/**
 * Préparation sans calcul booléen : le travailleur ne reçoit que les définitions utiles au résultat.
 * Les historiques de volumes imbriqués ne font pas partie des entrées : seule leur géométrie de résultat compte.
 */
export function preparerRecalculVolume(m0:Modele,occ:Id,sources?:readonly SourceVolume[],
  options:{readonly composantPartage?:boolean}={}):RecalculVolumePrepare{
  const avant=volumeDe(m0,occ);
  if(!avant)throw new ErreurVolume("pas-volume");
  if(avant.volume.ouvert)throw new ErreurVolume("deja-ouvert");
  const verrou=(o:Occurrence)=>o.verrouille===true||!!(o.balise&&m0.annotations?.balises?.[o.balise]?.verrouillee);
  const choisie=trouver(m0,occ)?.occurrence;
  if(!choisie)throw new ErreurVolume("inconnu");
  if(verrou(choisie))throw new ErreurVolume("verrouille");
  const partage=options.composantPartage&&avant.definition.genre==="composant";
  if(partage&&[m0.racine,...Object.values(m0.definitions).map(d=>d.contenu)]
    .some(c=>Object.values(c.occurrences).some(o=>o.definition===avant.definition.id&&verrou(o))))
    throw new ErreurVolume("verrouille");
  const m=partage?m0:volumePrive(m0,occ);
  const v=volumeDe(m,occ)!;
  const d=v.definition;
  const copies=new Map(avant.volume.sources.map((s,i)=>[s.id,v.volume.sources[i]] as const));
  const liste=(sources??v.volume.sources).map(s=>{
    const c=m!==m0?copies.get(s.id):undefined;
    return c?{...s,id:c.id,definition:c.definition}:s;
  });
  verifierSansBoucle(m,d.id,liste);
  return {base:m0,modele:m,definition:d.id,sources:liste,travail:travailPourVolume(m,liste,d.nom)};
}

function travailPourVolume(m:Modele,sources:readonly SourceVolume[],nom:string):TravailRecalculVolume{
  const definitions:Record<Id,Definition>={};
  const aVisiter=sources.filter(s=>s.active).map(s=>s.definition);
  const vus=new Set<Id>();
  for(let i=0;i<aVisiter.length;i++){
    const k=aVisiter[i]!;
    if(vus.has(k))continue;
    vus.add(k);
    const definition=m.definitions[k];
    if(!definition)continue;
    const {volumeCompose:historique,...resultat}=definition;
    const contenu=historique?.ouvert&&historique.resultat
      ?m.definitions[historique.resultat]?.contenu??CTX_VIDE
      :definition.contenu;
    definitions[k]={...resultat,contenu};
    for(const o of Object.values(contenu.occurrences))aVisiter.push(o.definition);
  }
  return {modele:{racine:CTX_VIDE,definitions,prochainId:m.prochainId},sources,nom};
}

/** Effectif des faces à évaluer, occurrences imbriquées comprises ; sature tôt pour rester peu coûteux. */
export function facesRecalculVolume(t:TravailRecalculVolume,plafond:number):number{
  let total=0;
  const pile=t.sources.filter(s=>s.active).map(s=>s.definition);
  let visites=0;
  while(pile.length){
    if(++visites>=plafond)return plafond; // Beaucoup de références, y compris un cycle imputable à un modèle invalide.
    const d=t.modele.definitions[pile.pop()!];
    if(!d)continue;
    for(const _f in d.contenu.faces){void _f;if(++total>=plafond)return plafond;}
    for(const o of Object.values(d.contenu.occurrences))pile.push(o.definition);
  }
  return total;
}

export function calculerRecalculVolume(t:TravailRecalculVolume,moteur:AdaptateurBooleens):IssueRecalculVolume{
  try{return {ok:true,...calculer(t.modele,moteur,t.sources,t.nom)};}
  catch (e) {
    if (e instanceof ErreurVolume && e.cle === "boucle") throw e;
    const diagnosticAretes = e instanceof ErreurVolume ? e.diagnosticAretes : undefined;
    return { ok: false, motif: motifDe(e), ...(diagnosticAretes ? { diagnosticAretes } : {}) };
  }
}

/** Installe le résultat sur la base qui a été préparée. Sur refus, le contenu géométrique ne change pas. */
export function poserRecalculVolume(p:RecalculVolumePrepare,r:IssueRecalculVolume):{readonly modele:Modele;readonly ok:boolean;readonly motif?:string}{
  const d=p.modele.definitions[p.definition]!;
  const {motif:_m,...vc}=d.volumeCompose!;
  void _m;
  let m=p.modele;
  let volume:VolumeCompose={...vc,sources:p.sources};
  if(p.fermeture){
    volume={sources:p.sources,ouvert:false};
    if(p.fermeture.resultat){
      const definitions={...m.definitions};
      delete definitions[p.fermeture.resultat];
      m={...m,definitions};
    }
  }
  if(r.ok)return {modele:avecDefinition(m,{...d,contenu:r.contenu,volumeCompose:volume},r.prochainId),ok:true};
  return {modele:avecDefinition(m,{...d,contenu:p.fermeture?.dernier??d.contenu,volumeCompose:{...volume,motif:r.motif}}),ok:false,motif:r.motif};
}

/** Même calcul pour les petits volumes et pour le travailleur. Les autres appelants gardent la règle historique. */
export function recalculerVolume(m:Modele,moteur:AdaptateurBooleens,occ:Id,sources?:readonly SourceVolume[],
  options:{readonly composantPartage?:boolean}={}):{readonly modele:Modele;readonly ok:boolean;readonly motif?:string}{
  const p=preparerRecalculVolume(m,occ,sources,options);
  return poserRecalculVolume(p,calculerRecalculVolume(p.travail,moteur));
}

function verifierSansBoucle(m: Modele, definition: Id, sources: readonly SourceVolume[]): void {
  const defs = { ...m.definitions, [definition]: { volumeCompose: { sources, ouvert: false } } };
  if (volumeEnBoucle(defs, definition)) throw new ErreurVolume("boucle");
}

// ————————————————————————————————————————————————————————————— Composer

interface Trouvee {
  readonly occurrence: Occurrence;
  /** Définition qui porte le contexte ; absent = racine. */
  readonly porteur?: Id;
}

function trouver(m: Modele, occ: Id): Trouvee | null {
  const r = m.racine.occurrences[occ];
  if (r) return { occurrence: r };
  for (const d of Object.values(m.definitions)) {
    const o = d.contenu.occurrences[occ];
    if (o) return { occurrence: o, porteur: d.id };
  }
  return null;
}

function contexteDe(m: Modele, dans: Id | undefined): { readonly contexte: Contexte; readonly porteur?: Id } {
  if (dans === undefined) return { contexte: m.racine };
  const t = trouver(m, dans);
  const d = t ? m.definitions[t.occurrence.definition] : undefined;
  if (!d) throw new ErreurVolume("inconnu");
  return { contexte: d.contenu, porteur: d.id };
}

function avecContexte(m: Modele, porteur: Id | undefined, c: Contexte): Modele {
  if (porteur === undefined) return { ...m, racine: c };
  return { ...m, definitions: { ...m.definitions, [porteur]: { ...m.definitions[porteur]!, contenu: c } } };
}

const prefixe = (id: Id): string => id.replace(/\d+$/, "");

/**
 * Copie privée d'une définition (nouveaux identifiants partout), en profondeur pour un volume composé : sources,
 * résultat rangé et identifiants des sources compris (un volume ouvert garde ses groupes sources alignés sur ses
 * sources). `memo` : une définition rencontrée deux fois n'est copiée qu'une fois. Une source n'est ainsi jamais
 * partagée avec un autre objet posé, et aucun identifiant n'est dupliqué dans le modèle.
 */
function copierDefinition(defs: Record<Id, Definition>, id: Id, prochain: { n: number }, memo: Map<Id, Id> = new Map()): Id {
  const deja = memo.get(id);
  if (deja) return deja;
  const d = defs[id]!;
  const nouvelId = `d${prochain.n++}`;
  memo.set(id, nouvelId);
  const neuf = (x: Id): Id => `${prefixe(x)}${prochain.n++}`;
  const map = new Map<Id, Id>();
  const nid = (x: Id): Id => map.get(x) ?? (map.set(x, neuf(x)), map.get(x)!);
  const copie = (x: Id): Id => copierDefinition(defs, x, prochain, memo);
  const c = d.contenu;
  const contenu: Contexte = {
    sommets: Object.fromEntries(Object.values(c.sommets).map((s) => [nid(s.id), { ...s, id: nid(s.id) }])),
    aretes: Object.fromEntries(Object.values(c.aretes).map((a) => [nid(a.id), { ...a, id: nid(a.id), a: nid(a.a), b: nid(a.b), ...(a.courbe ? { courbe: nid(a.courbe) } : {}) }])),
    faces: Object.fromEntries(Object.values(c.faces).map((f) => [nid(f.id), { ...f, id: nid(f.id), exterieur: f.exterieur.map(nid), trous: f.trous.map((b) => b.map(nid)) }])),
    courbes: Object.fromEntries(Object.values(c.courbes).map((k) => [nid(k.id), { ...k, id: nid(k.id), aretes: k.aretes.map(nid) }])),
    occurrences: Object.fromEntries(Object.values(c.occurrences).map((o) => [nid(o.id), { ...o, id: nid(o.id), definition: copie(o.definition) }])),
  };
  const vc = d.volumeCompose;
  const volumeCompose: VolumeCompose | undefined = vc
    ? {
        sources: vc.sources.map((s) => ({ ...s, id: nid(s.id), definition: copie(s.definition) })),
        ouvert: vc.ouvert,
        ...(vc.resultat ? { resultat: copie(vc.resultat) } : {}),
        ...(vc.motif ? { motif: vc.motif } : {}),
      }
    : undefined;
  defs[nouvelId] = { ...d, id: nouvelId, genre: "groupe", contenu, ...(volumeCompose ? { volumeCompose } : {}) };
  return nouvelId;
}

/**
 * Rend privé le volume composé de `occ` avant de changer son état : un volume posé plusieurs fois (copié) reçoit sa
 * propre définition, sources comprises, comme un groupe partagé qu'on édite (`Travail.ouvrir`). Les autres copies ne
 * changent pas.
 */
function volumePrive(m: Modele, occ: Id): Modele {
  const t = trouver(m, occ);
  if (!t) throw new ErreurVolume("inconnu");
  const def = t.occurrence.definition;
  if (nombrePoses(m, def) <= 1) return m;
  const defs: Record<Id, Definition> = { ...m.definitions };
  const prochain = { n: m.prochainId };
  const nouvelle = copierDefinition(defs, def, prochain);
  const m1: Modele = { ...m, definitions: defs, prochainId: prochain.n };
  const c = t.porteur === undefined ? m1.racine : m1.definitions[t.porteur]!.contenu;
  return avecContexte(m1, t.porteur, { ...c, occurrences: { ...c.occurrences, [occ]: { ...t.occurrence, definition: nouvelle } } });
}

function nombrePoses(m: Modele, def: Id): number {
  let n = Object.values(m.racine.occurrences).filter((o) => o.definition === def).length;
  for (const d of Object.values(m.definitions)) n += Object.values(d.contenu.occurrences).filter((o) => o.definition === def).length;
  return n;
}

const estMur = (m: Modele, occ: Id): boolean => Object.values(m.annotations?.murs ?? {}).some((w) => w.occurrence === occ);

/**
 * Booléen qui garde ses volumes : les deux solides `a` puis `b` (ordre des outils de solides) deviennent les sources d'un
 * nouveau volume composé posé dans le même contexte. Soustraction : `a` est retiré de `b` (comme l'outil Soustraction),
 * donc `b` est la base ; union et intersection : `a` est la base. Les deux occurrences disparaissent ; une définition
 * posée ailleurs ou un composant est copié pour que la source reste privée.
 */
export function composerVolume(
  m: Modele,
  moteur: AdaptateurBooleens,
  operation: OperationVolume,
  a: Id,
  b: Id,
  o: { readonly dans?: Id; readonly nom?: string } = {},
): { readonly modele: Modele; readonly occurrence: Id; readonly definition: Id } {
  if (a === b) throw new ErreurVolume("deux-solides");
  const { contexte: c, porteur } = contexteDe(m, o.dans);
  for (const x of [a, b]) {
    const occ = c.occurrences[x];
    if (!occ) throw new ErreurVolume("inconnu");
    if (occ.verrouille) throw new ErreurVolume("verrouille");
    if (estMur(m, x)) throw new ErreurVolume("mur");
    const motif = motifNonSolide(m, x);
    if (motif) throw new ErreurVolume("non-solide", { motif });
  }
  const [base, operateur] = operation === "soustraction" ? [b, a] : [a, b];
  const defs: Record<Id, Definition> = { ...m.definitions };
  const prochain = { n: m.prochainId };
  const source = (occ: Id, op: OperationVolume): SourceVolume => {
    const oc = c.occurrences[occ]!;
    const d = m.definitions[oc.definition]!;
    const privee = d.genre === "groupe" && nombrePoses(m, d.id) === 1;
    const definition = privee ? d.id : copierDefinition(defs, d.id, prochain);
    return { id: `o${prochain.n++}`, definition, transformation: oc.transformation, operation: op, active: true };
  };
  const sources = [source(base, "union"), source(operateur, operation)];
  const m1: Modele = { ...m, definitions: defs, prochainId: prochain.n };
  const nom = o.nom ?? "Volume composé";
  // Le résultat garde l'origine de ses sources (fichier IFC, site), aussi une fois finalisé.
  const designes = objetsDuSiteDesignes(m);
  const donnees = avecOrigines(undefined, "objet", unirOrigines(...[base, operateur].map((id) => originesObjet(c.occurrences[id]!, m.definitions[c.occurrences[id]!.definition], designes))));
  let calc: { contenu: Contexte; prochainId: number };
  try {
    calc = calculer(m1, moteur, sources, nom);
  } catch (e) {
    if (e instanceof ErreurVolume) throw e;
    throw new ErreurVolume("non-solide", { motif: motifDe(e) });
  }
  const definition = `d${calc.prochainId}`;
  const occurrence = `o${calc.prochainId + 1}`;
  const occs = { ...c.occurrences };
  delete occs[a];
  delete occs[b];
  occs[occurrence] = { id: occurrence, definition, transformation: IDENTITE };
  const m2: Modele = {
    ...m1,
    definitions: { ...defs, [definition]: { id: definition, nom, genre: "groupe", contenu: calc.contenu, ...(donnees ? { donnees } : {}), volumeCompose: { sources, ouvert: false } } },
    prochainId: calc.prochainId + 2,
  };
  const m3 = avecContexte(m2, porteur, { ...c, occurrences: occs });
  return { modele: retirerDefinitionsOrphelines(m3, [m.racine.occurrences[a]?.definition, m.racine.occurrences[b]?.definition, c.occurrences[a]!.definition, c.occurrences[b]!.definition]), occurrence, definition };
}

/** Retire celles des définitions données qui ne sont plus posées ni citées par un volume composé. */
function retirerDefinitionsOrphelines(m: Modele, candidates: readonly (Id | undefined)[]): Modele {
  const poses = new Set<Id>();
  for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)]) for (const o of Object.values(c.occurrences)) poses.add(o.definition);
  const gardees = new Set([...poses, ...definitionsCitees(m.definitions, poses)]);
  const defs = { ...m.definitions };
  let change = false;
  for (const id of candidates) {
    if (!id || gardees.has(id) || !defs[id]) continue;
    for (const x of definitionsCitees(defs, [id])) if (!gardees.has(x)) delete defs[x];
    delete defs[id];
    change = true;
  }
  return change ? { ...m, definitions: defs } : m;
}

// ————————————————————————————————————————————————————————————— Ouvrir, fermer, finaliser

/**
 * Ouvre un volume composé : les sources deviennent des groupes ordinaires de son contenu (identifiants des sources),
 * le résultat est rangé dans une définition `resultat`. L'appelant entre ensuite dans l'occurrence pour éditer.
 */
export function ouvrirVolume(m0: Modele, occ: Id): Modele {
  if (trouver(m0, occ)?.occurrence.verrouille) throw new ErreurVolume("verrouille");
  const m = volumePrive(m0, occ);
  const v = volumeDe(m, occ);
  if (!v) throw new ErreurVolume("pas-volume");
  if (v.volume.ouvert) throw new ErreurVolume("deja-ouvert");
  const d = v.definition;
  const resultat = `d${m.prochainId}`;
  const occurrences: Record<Id, Occurrence> = {};
  for (const s of v.volume.sources) occurrences[s.id] = { id: s.id, definition: s.definition, transformation: s.transformation };
  return {
    ...m,
    definitions: {
      ...m.definitions,
      [resultat]: { id: resultat, nom: d.nom, genre: "groupe", contenu: d.contenu },
      [d.id]: { ...d, contenu: { ...CTX_VIDE, occurrences }, volumeCompose: { ...v.volume, ouvert: true, resultat } },
    },
    prochainId: m.prochainId + 1,
  };
}

/**
 * Ferme un volume composé ouvert : relit ses groupes (place et définition de chaque source ; un groupe ajouté devient une
 * source à unir, un groupe effacé n'est plus une source), recalcule et remet le résultat. Refus si de la géométrie libre
 * est restée dans le volume. Échec du calcul : le dernier résultat revient et le motif est noté.
 */
export function preparerFermetureVolume(m0:Modele,occ:Id):RecalculVolumePrepare {
  const m = volumePrive(m0, occ);
  const v = volumeDe(m, occ);
  if (!v) throw new ErreurVolume("pas-volume");
  if (!v.volume.ouvert) throw new ErreurVolume("ferme");
  const d = v.definition;
  const c = d.contenu;
  if (Object.keys(c.faces).length || Object.keys(c.aretes).length) throw new ErreurVolume("geometrie-libre");
  const connues = new Map(v.volume.sources.map((s) => [s.id, s]));
  const sources: SourceVolume[] = [];
  for (const s of v.volume.sources) {
    const o = c.occurrences[s.id];
    if (o) sources.push({ ...s, definition: o.definition, transformation: o.transformation });
  }
  for (const o of Object.values(c.occurrences)) if (!connues.has(o.id)) sources.push({ id: o.id, definition: o.definition, transformation: o.transformation, operation: "union", active: true });
  verifierSansBoucle(m, d.id, sources);
  const dernier=v.volume.resultat?m.definitions[v.volume.resultat]?.contenu:undefined;
  return {
    base:m0,modele:m,definition:d.id,sources,travail:travailPourVolume(m,sources,d.nom),
    fermeture:{dernier:dernier??CTX_VIDE,...(v.volume.resultat?{resultat:v.volume.resultat}:{})},
  };
}

export function fermerVolume(m:Modele,moteur:AdaptateurBooleens,occ:Id):{readonly modele:Modele;readonly ok:boolean;readonly motif?:string}{
  const p=preparerFermetureVolume(m,occ);
  return poserRecalculVolume(p,calculerRecalculVolume(p.travail,moteur));
}

/** Finalise un volume composé fermé : il devient un groupe ordinaire (son résultat) ; les sources sont retirées. */
export function finaliserVolume(m0: Modele, occ: Id): Modele {
  if (trouver(m0, occ)?.occurrence.verrouille) throw new ErreurVolume("verrouille");
  const m = volumePrive(m0, occ);
  const v = volumeDe(m, occ);
  if (!v) throw new ErreurVolume("pas-volume");
  if (v.volume.ouvert) throw new ErreurVolume("ouvert-finaliser");
  const { volumeCompose: _v, ...d } = v.definition;
  void _v;
  const m1: Modele = { ...m, definitions: { ...m.definitions, [d.id]: d } };
  return retirerDefinitionsOrphelines(m1, [...definitionsCitees(m.definitions, [d.id])]);
}

// ————————————————————————————————————————————————————————————— Interface (lot 1)

/**
 * Chemin (racine → volume) du volume composé ouvert le plus profond, ou null. Sert après une annulation, un
 * rétablissement ou un chargement : le contexte d'édition revient sur le volume resté ouvert dans le modèle.
 */
export function cheminVolumeOuvert(m: Modele): Id[] | null {
  let meilleur: Id[] | null = null;
  const visiter = (c: Contexte, ch: readonly Id[], prof: number): void => {
    if (prof > 32) return;
    for (const o of Object.values(c.occurrences)) {
      const d = m.definitions[o.definition];
      if (!d) continue;
      const ici = [...ch, o.id];
      if (d.volumeCompose?.ouvert && (!meilleur || ici.length > meilleur.length)) meilleur = ici;
      visiter(d.contenu, ici, prof + 1);
    }
  };
  visiter(m.racine, [], 0);
  return meilleur;
}

/** Arêtes monde du dernier résultat d'un volume ouvert (chemin racine → volume), tracées estompées pendant l'édition. */
export function aretesDernierResultat(m: Modele, chemin: readonly Id[]): [Vec3, Vec3][] {
  const occ = chemin[chemin.length - 1];
  const v = occ ? volumeDe(m, occ) : null;
  const r = v?.volume.ouvert && v.volume.resultat ? m.definitions[v.volume.resultat] : undefined;
  if (!r) return [];
  const M = matriceChemin(m, chemin) ?? IDENTITE;
  const out: [Vec3, Vec3][] = [];
  for (const a of Object.values(r.contenu.aretes)) {
    const A = r.contenu.sommets[a.a];
    const B = r.contenu.sommets[a.b];
    if (A && B && !a.adoucie) out.push([appliquer(M, A.position), appliquer(M, B.position)]);
  }
  return out;
}

/** Volumes sources d'un volume, dans l'ordre, avec leur nom et leur rôle (base, unie, retirée, intersectée). */
export function sourcesAffichees(m: Modele, occ: Id): { readonly id: Id; readonly nom: string; readonly role: "base" | OperationVolume; readonly active: boolean }[] {
  const v = volumeDe(m, occ);
  if (!v) return [];
  const base = v.volume.sources.find((s) => s.active)?.id;
  return v.volume.sources.map((s) => ({ id: s.id, nom: m.definitions[s.definition]?.nom ?? s.id, role: s.id === base ? "base" : s.operation, active: s.active }));
}

/** F04.2 : gestes bornés de la liste dans Info entité. Aucun maillage n’est fabriqué ici. */
export type EditionSourceVolume =
  | {readonly type:"deplacer"; readonly id:Id; readonly sens:-1|1}
  | {readonly type:"activer"; readonly id:Id; readonly actif:boolean}
  | {readonly type:"operation"; readonly id:Id; readonly operation:OperationVolume};

export type EditionSourcePreparee =
  | {readonly ok:true; readonly sources:readonly SourceVolume[]}
  | {readonly ok:false; readonly motif:"base"|"source"|"bord"|"identique"|"operation"};

/** La première source active est la base : on ne la déplace ni ne la désactive depuis la liste. */
export function preparerEditionSourceVolume(sources:readonly SourceVolume[], action:EditionSourceVolume):EditionSourcePreparee {
  const i=sources.findIndex(s=>s.id===action.id), base=sources.findIndex(s=>s.active);
  const s=sources[i];
  if(!s)return {ok:false,motif:"source"};
  if(i===base)return {ok:false,motif:"base"};
  const liste=[...sources];
  if(action.type==="deplacer"){
    if(action.sens!==-1&&action.sens!==1)return {ok:false,motif:"bord"};
    const j=i+action.sens, cible=liste[j];
    if(j===base||!cible)return {ok:false,motif:"bord"};
    liste[i]=cible;liste[j]=s;
  }else if(action.type==="activer"){
    if(s.active===action.actif)return {ok:false,motif:"identique"};
    if(action.actif&&i<base)return {ok:false,motif:"base"};
    liste[i]={...s,active:action.actif};
  }else{
    if(action.operation!=="union"&&action.operation!=="soustraction"&&action.operation!=="intersection")return {ok:false,motif:"operation"};
    if(s.operation===action.operation)return {ok:false,motif:"identique"};
    liste[i]={...s,operation:action.operation};
  }
  return {ok:true,sources:liste};
}

export function lireListeOperationsVolume(m:Modele,occ:Id){
  const v=volumeDe(m,occ);
  if(!v)return null;
  const base=v.volume.sources.findIndex(x=>x.active);
  const sources=v.volume.sources.map((s,i)=>({
    id:s.id,nom:m.definitions[s.definition]?.nom??s.id,base:i===base,operation:s.operation,
    active:s.active,compose:!!m.definitions[s.definition]?.volumeCompose,
    monter:i>0&&i!==base&&i-1!==base,descendre:i+1<v.volume.sources.length&&i!==base&&i+1!==base,
    basculer:i>base || (base<0 && v.volume.sources.length>0),
  }));
  return {sources,ouvert:v.volume.ouvert,motif:v.volume.motif};
}
