/** Trémies d'escalier. Aucune dalle n'est choisie par proximité ni par ordre des niveaux. */
import { pointsCote } from "./cotes.js";
import { dalleIntacte, modifierDalle, nettoyerContour, poserDalle, type Dalle } from "./dalles.js";
import { trianglesSeRecouvrent, type TrianglePatron } from "./deplier-recouvrement.js";
import { triangulerFace } from "./maillage.js";
import { differencePlanche, empreintePlanche, serialisationStable, type DeltaPlanche } from "./delta.js";
import { empreinteEscalier, niveauFini } from "./escaliers.js";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { appliquer, boiteOccurrence, contexte, estSolide, modeleVide, modifierAnnotations, positionsFace, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { lireEscalierNatifParOccurrence } from "./objet-escalier-v2.js";
import type { AdaptateurPlans, PointPlan } from "./outils/machine.js";
import { TOL, v3, type Vec3 } from "./vecteur.js";

type Plans = Pick<AdaptateurPlans, "union">;

/** Même projection que F07.4, quel que soit le niveau cible. */
export function empreinteForme(parametres: ParametresTypologieEscalierV2, transformation: Matrice4,
  plans: Plans, z: number): Vec3[] | null {
  const plan = concevoirEscalierV2(parametres);
  if (!plan.ok) return null;
  const formes = plan.conception.surfaces.map(s => ({ trous: [], exterieur: s.contourM.map(([x,y]) => {
    const p = appliquer(transformation, v3(x,y,0));
    return [p.x,p.y] as PointPlan;
  }) }));
  // Recentrage de précision uniquement. Aucun décalage n'est laissé dans le modèle.
  const [x0,y0] = formes[0]!.exterieur[0]!;
  const unions = plans.union(formes.map(f => ({ ...f, exterieur: f.exterieur.map(([x,y]) => [x-x0,y-y0] as PointPlan) })));
  if (unions.length !== 1 || unions[0]!.trous.length || unions[0]!.exterieur.length < 3) return null;
  return unions[0]!.exterieur.map(([x,y]) => v3(x+x0,y+y0,z));
}

export function memeContour(a: readonly Vec3[], b: readonly Vec3[]): boolean {
  const proche = (p: Vec3, q: Vec3) => Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z) < TOL;
  return a.length === b.length && a.some((p,k) => proche(p,b[0]!) &&
    [1,-1].some(s => b.every((q,i) => proche(q,a[(k+s*i+a.length)%a.length]!))));
}

export type CibleTremie = { readonly dalle: Id } & (
  | { readonly action: "percer" }
  /** Indice à partir de zéro et contour lu lors de la sélection, en mètres monde. */
  | { readonly action: "reediter"; readonly rang: number; readonly ancien: readonly Vec3[] }
) & (
  | { readonly trace: "empreinte" }
  | { readonly trace: "declare"; readonly contour: readonly Vec3[] }
);
export interface DemandeTremies {
  readonly occurrence: Id;
  readonly cibles: readonly CibleTremie[];
}
interface Ouverture {
  readonly dalle: Id;
  readonly niveau: Id;
  readonly rang: number;
  readonly contour: readonly Vec3[];
}
export interface ApercuTremies {
  readonly demande: DemandeTremies;
  readonly escalier: Id;
  readonly avant: string;
  readonly ouvertures: readonly Ouverture[];
}
type Refus = { readonly ok: false; readonly erreur: "non-evaluee"; readonly motif: string };
const refus = (motif: string): Refus => ({ ok: false, erreur: "non-evaluee", motif });

function accessible(m: Modele, id: Id) {
  const o = m.racine.occurrences[id];
  if (!o || o.verrouille || o.masquee) return false;
  const b = o.balise && m.annotations?.balises?.[o.balise];
  return !o.balise || (b && b.visible && !b.verrouillee);
}

function triangles(points: readonly Vec3[]): TrianglePatron[] {
  const indices = triangulerFace(points, [], v3(0,0,1), { strict: true });
  const resultat: TrianglePatron[] = [];
  for (let i = 0; i < indices.length; i += 3)
    resultat.push([points[indices[i]!]!, points[indices[i+1]!]!, points[indices[i+2]!]!]);
  return resultat;
}

/** Une ouverture étrangère à la volée ne peut pas être réaffectée par erreur. */
function recouvre(empreinte: readonly Vec3[], trace: readonly Vec3[]): boolean {
  const cible = triangles(trace);
  return triangles(empreinte).some(t => cible.some(u => trianglesSeRecouvrent(t,u,TOL)));
}

/** La signature historique ne couvre pas les faces. Comparer leurs boucles orientées
 * au solide de référence, indépendamment des identifiants alloués par le noyau. */
function topologie(m: Modele, occurrence: Id): string[] {
  const c = contexte(m,occurrence);
  const boucle = (points: readonly Vec3[]) => {
    const cles = points.map(p => JSON.stringify([p.x,p.y,p.z]));
    const debut = cles.reduce((k,x,i) => x < cles[k]! ? i : k,0);
    return [...cles.slice(debut),...cles.slice(0,debut)].join(";");
  };
  return Object.values(c.faces).map(f => {
    const b = positionsFace(c,f);
    return JSON.stringify([boucle(b.exterieur),b.trous.map(boucle).sort()]);
  }).sort();
}

export function topologieIntacte(m: Modele, d: Dalle): boolean {
  if (!estSolide(m,d.occurrence)) return false;
  const ref = poserDalle(modeleVide(),d.contour,d.tremies,{ epaisseur: d.epaisseur, usage: d.usage, decalage: 0 },null);
  if (!ref.ok) return false;
  const attendu = topologie(ref.modele,ref.modele.annotations!.dalles![ref.id]!.occurrence);
  const actuel = topologie(m,d.occurrence);
  return attendu.length === actuel.length && attendu.every((x,i) => x === actuel[i]);
}

/** Le modèle de travail reste privé, même si une cible tardive échoue. */
function preparer(m: Modele, demande: DemandeTremies, plans?: Plans):
  Refus | { ok: true; apercu: ApercuTremies; modele: Modele } {
  try {
    const { occurrence } = demande;
    const cibles: readonly CibleTremie[] = demande.cibles;
    if (!Array.isArray(cibles) || !cibles.length || new Set(cibles.map(c => c.dalle)).size !== cibles.length)
      return refus("sélection de dalles vide ou dupliquée");
    const lu = lireEscalierNatifParOccurrence(m, occurrence);
    const racine = m.racine.occurrences[occurrence];
    if (!racine || !lu || lu.geometrie !== "intacte" || !accessible(m, occurrence) ||
        (lu.genre === "v2-etude" && lu.objet.version !== 2)) return refus("escalier absent, ambigu, protégé ou modifié");
    const { depart, arrivee } = lu.genre === "droit" ? lu.objet : lu.objet.pose;
    const niveaux = m.annotations?.niveaux;
    const bas = niveauFini(niveaux?.[depart]), haut = niveauFini(niveaux?.[arrivee]);
    if (racine.niveau !== depart || bas === null || haut === null || !(haut > bas)) return refus("niveaux finis absents ou incohérents");
    if (lu.genre === "droit") {
      const e = lu.objet, boite = boiteOccurrence(m, occurrence);
      const nez = bas + (haut - bas) * (e.contremarches - 1) / e.contremarches;
      if (!boite || Math.abs(e.a.z - bas) > TOL || Math.abs(boite.max.z - nez) > TOL)
        return refus("niveaux différents de la pose");
    }
    let modele = m;
    const ouvertures: Ouverture[] = [];
    for (const cible of demande.cibles) {
      const d = m.annotations?.dalles?.[cible.dalle];
      if (!d || d.id !== cible.dalle || !accessible(m,d.occurrence) || !dalleIntacte(m,d) ||
          Object.values(m.annotations?.dalles ?? {}).filter(x => x.occurrence === d.occurrence).length !== 1)
        return refus("dalle absente, ambiguë, protégée ou modifiée");
      if (!topologieIntacte(m,d)) return refus("topologie des faces de la dalle modifiée");
      // modifierDalle remplace les sommets sans fournir de correspondance persistante.
      if (Object.values(m.annotations?.cotes ?? {}).some(c => c.chemin?.[0] === d.occurrence &&
          pointsCote(m,c).association === "associee")) return refus("remplacement impossible sans rompre une cote associée à la dalle");
      if (Object.values(m.annotations?.textes ?? {}).some(t => t.genre === "repere" && t.entite &&
          (t.chemin?.[0] === d.occurrence || t.entite === d.occurrence)))
        return refus("remplacement impossible sans rompre l’ancrage d’un texte à repère de la dalle");
      const niveau = m.racine.occurrences[d.occurrence]?.niveau;
      const n = niveau && niveaux?.[niveau];
      const z = d.contour[0]?.z;
      if (!niveau || !n || z === undefined || !Number.isFinite(z) || Math.abs(n.altitude + d.decalage - z) > TOL ||
          niveau === depart || (niveau !== arrivee && !(z > bas && z < haut)) || z <= bas || z - d.epaisseur >= haut)
        return refus("dalle sans niveau cohérent dans la hauteur franchie");
      const ts = [...d.tremies];
      let rang = ts.length;
      if (cible.action === "reediter") {
        rang = cible.rang;
        if (!Number.isSafeInteger(rang) || !ts[rang] || !memeContour(ts[rang]!,cible.ancien))
          return refus("ouverture sélectionnée absente ou périmée");
        // Seule une ouverture déjà liée à cet escalier se réédite (LOD-1) : une ouverture liée à un autre escalier n'est
        // jamais réaffectée, et un ancien trou sans lien n'est jamais repris ni attribué (percer une trémie liée).
        const lie = d.escaliersTremies?.[rang];
        if (lie !== occurrence) return refus(lie ? "ouverture liée à un autre escalier" : "ouverture sans escalier lié");
      } else if (cible.action !== "percer") return refus("action absente");
      const empreinte = lu.genre === "droit" ? empreinteEscalier(lu.objet,z) :
        plans ? empreinteForme(lu.objet.parametres,racine.transformation,plans,z) : null;
      if (!empreinte) return refus("empreinte non disponible");
      const points = cible.trace === "declare" ? cible.contour : cible.trace === "empreinte" ? empreinte : null;
      if (!points || !points.every(p => p.z === z)) return refus("contour ou altitude du dessus absent ou incompatible");
      const contour = nettoyerContour(points);
      if (!contour || ts.some(t => memeContour(t,contour))) return refus("trémie invalide, inchangée ou déjà percée");
      if ((cible.trace === "declare" && !recouvre(empreinte,contour)) ||
          (cible.action === "reediter" && !recouvre(empreinte,ts[rang]!)))
        return refus("ouverture sans recouvrement de la volée");
      ts[rang] = contour;
      const r = modifierDalle(modele,d.id,{ tremies: ts });
      if (!r.ok) return refus("trémie refusée par la dalle");
      modele = modifierAnnotations(r.modele,an => {
        const hote = an.dalles[d.id]!;
        const escaliersTremies = hote.tremies.map((_,i) => i === rang ? occurrence : hote.escaliersTremies?.[i] ?? null);
        an.dalles[d.id] = { ...hote, escaliersTremies };
      }).modele;
      ouvertures.push({ dalle: d.id, niveau, rang, contour });
    }
    const apercu = structuredClone({ demande, escalier: lu.objet.id, avant: empreintePlanche(m), ouvertures });
    return { ok: true, apercu, modele };
  } catch {
    return refus("sélection ou géométrie inexploitable");
  }
}

/**
 * Geste « Percer » de la carte F07.4 : ajoute la trémie confirmée à la dalle **et** la lie à l'escalier qui l'a demandée,
 * comme la pose des trémies confirmées ; sans escalier désigné, l'ouverture est refusée (jamais une trémie orpheline).
 */
export function percerTremieLiee(m: Modele, dalle: Id, contour: readonly Vec3[], occurrence: Id):
  { ok: true; modele: Modele } | Refus {
  const d = m.annotations?.dalles?.[dalle];
  if (!d || !occurrence || !m.racine.occurrences[occurrence]) return refus("trémie sans escalier lié");
  const rang = d.tremies.length;
  const r = modifierDalle(m, dalle, { tremies: [...d.tremies, contour] });
  if (!r.ok) return refus("trémie refusée par la dalle");
  const modele = modifierAnnotations(r.modele, an => {
    const hote = an.dalles[dalle]!;
    if (hote.tremies.length !== rang + 1) return;
    an.dalles[dalle] = { ...hote, escaliersTremies: hote.tremies.map((_, i) => i === rang ? occurrence : hote.escaliersTremies?.[i] ?? null) };
  }).modele;
  return modele.annotations?.dalles?.[dalle]?.escaliersTremies?.[rang] === occurrence ? { ok: true, modele } : refus("trémie sans escalier lié");
}

export function previsualiserTremiesEscalier(m: Modele, demande: DemandeTremies, plans?: Plans):
  Refus | { ok: true; apercu: ApercuTremies } {
  const r = preparer(m, demande, plans);
  return r.ok ? { ok: true, apercu: r.apercu } : r;
}

/** Rejouer la demande sur la version confirmée, sans appliquer de modèle fourni par l'aperçu. */
export function appliquerTremiesEscalier(m: Modele, apercu: ApercuTremies, confirme: boolean, plans?: Plans):
  Refus | { ok: true; modele: Modele; delta: DeltaPlanche; annulation: DeltaPlanche } {
  if (confirme !== true) return refus("confirmation absente");
  if (apercu?.avant !== empreintePlanche(m)) return refus("aperçu périmé");
  const r = preparer(m, apercu.demande, plans);
  if (!r.ok) return r;
  if (serialisationStable(r.apercu) !== serialisationStable(apercu)) return refus("aperçu différent du résultat");
  const delta = differencePlanche(m,r.modele), annulation = differencePlanche(r.modele,m);
  return delta && annulation ? { ok: true, modele: r.modele, delta, annulation } : refus("opération sans différence");
}
