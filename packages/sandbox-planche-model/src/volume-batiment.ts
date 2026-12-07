/**
 * Volume vers bâtiment (cas 4, lot C1, suite point 5a : D4-F5-023 ; maquette `cas-4/maquettes/c1-suite-5a-volume.png`).
 * Pur : ni React, ni DOM.
 *
 * Un volume d'esquisse (groupe ou composant de la racine : une emprise plane extrudée verticalement, sans trou) devient un
 * bâtiment en niveaux : un niveau par étage, une dalle par niveau sur l'emprise (dessus à l'altitude du niveau plus son
 * épaisseur), des murs sur chaque côté du contour, posés sur la dalle jusqu'au niveau suivant. Si la hauteur du volume
 * n'est pas un multiple de la hauteur d'étage, le dernier étage prend le reste (point 20c proposé). Le volume est gardé,
 * masqué (point 20a proposé). La surface brute affichée (emprise × étages) est indicative, jamais une surface de plancher
 * réglementaire. Un instantané par étage à l'appelant, après prévalidation du bâtiment entier.
 */
import { type Id, type Modele, appliquer, contexte, creerGroupeDepuisFaces, masquerEntites, matriceChemin, matriceMonde, positionsFace, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { ajouterNiveau, niveauxTries } from "./niveaux.js";
import { aireSignee, nettoyerContour, poserDalle } from "./dalles.js";
import { classerObjetIfc } from "./ifc-structure.js";
import { poserMurs } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

/** Côté des murs par rapport au contour du volume : à l'intérieur (le contour est leur face extérieure), sur l'axe, ou à l'extérieur. */
export type CoteMursVolume = "interieur" | "axe" | "exterieur";

export interface ParametresVolumeBatiment {
  readonly hauteurEtage: number;
  readonly epaisseurMurs: number;
  readonly coteMurs: CoteMursVolume;
  readonly epaisseurDalles: number;
  /** Nom du premier niveau (les suivants en découlent : « R » → « R+1 », « R+2 »… ; sinon « nom +1 »…). */
  readonly premierNom: string;
  /** Altitude du premier niveau (m) ; les niveaux suivants s'empilent depuis elle. */
  readonly premiereAltitude: number;
  /** Groupes natifs ou issus d'un calque DXF, affectés explicitement à un étage proposé. */
  readonly sourcesPoteaux?: readonly SourcePoteauVolume[];
}

export interface SourcePoteauVolume {
  readonly groupe: Id;
  /** Nom exact du niveau dans l'aperçu actuel (aucune correspondance implicite par altitude). */
  readonly niveau: string;
}

export type MotifPoteauVolume = "source" | "niveau" | "ouvert" | "hors-plan" | "contour" | "hors-emprise" | "conflit" | "limite";

export interface SignalPoteauVolume {
  readonly source: SourcePoteauVolume;
  readonly id: Id;
  readonly calque: string | null;
  readonly motif: MotifPoteauVolume;
  readonly position?: Vec3;
}

export interface PropositionPoteauVolume {
  readonly source: SourcePoteauVolume;
  readonly id: Id;
  readonly calque: string | null;
  /** Pied déjà transposé à l'altitude du dessus de la dalle. */
  readonly contour: readonly Vec3[];
  readonly hauteur: number;
}

export type ErreurVolumeBatiment = "absent" | "verrouille" | "pas-un-volume" | "trous" | "face-percee" | "reglage" | "trop-bas" | "nom-pris" | "construction" | "source-poteaux";

export interface EtageVolume {
  readonly nom: string;
  readonly altitude: number;
  readonly hauteur: number;
  readonly murs: number;
  readonly dalles: number;
  readonly poteaux: number;
  readonly contour: readonly Vec3[];
  readonly propositionsPoteaux: readonly PropositionPoteauVolume[];
  /** Surface brute indicative de l'emprise (m²). */
  readonly surface: number;
}

export interface VolumeLu {
  /** Contour de l'emprise, sens trigonométrique, à l'altitude du pied du volume (repère du dessin). */
  readonly contour: readonly Vec3[];
  readonly bas: number;
  readonly haut: number;
}

const EPS = 1e-6;
// Un aperçu ne doit pas créer des milliers d'étages ou bloquer sur un calque de relevé trop dense.
const MAX_ETAGES = 100;
const MAX_SOURCES_POTEAUX = 64;
const MAX_ARETES_SOURCE = 1024;
const MAX_SOMMETS_POTEAU = 128;
const MAX_POTEAUX = 256;

type P2 = Pick<Vec3, "x" | "y">;
function segments(poly: readonly P2[]): readonly (readonly [P2, P2])[] {
  return poly.map((v, i) => [v, poly[(i + 1) % poly.length]!] as const);
}
function distanceSegment(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function dedans(p: P2, poly: readonly P2[]): boolean {
  let oui = false;
  for (const [a, b] of segments(poly)) {
    if (distanceSegment(p, a, b) <= EPS) return false;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) oui = !oui;
  }
  return oui;
}
function distanceSegments(a: P2, b: P2, c: P2, d: P2): number {
  const cote = (v: P2, w: P2, p: P2) => (w.x - v.x) * (p.y - v.y) - (w.y - v.y) * (p.x - v.x);
  if (Math.sign(cote(a, b, c)) * Math.sign(cote(a, b, d)) < 0 && Math.sign(cote(c, d, a)) * Math.sign(cote(c, d, b)) < 0) return 0;
  return Math.min(distanceSegment(a, c, d), distanceSegment(b, c, d), distanceSegment(c, a, b), distanceSegment(d, a, b));
}
function bornesContour(c: readonly P2[]) {
  return { minX: Math.min(...c.map((p) => p.x)), maxX: Math.max(...c.map((p) => p.x)),
    minY: Math.min(...c.map((p) => p.y)), maxY: Math.max(...c.map((p) => p.y)) };
}
function distanceContours(a: readonly P2[], b: readonly P2[]): number {
  let d = Infinity;
  const bs = segments(b);
  for (const [u, v] of segments(a)) {
    for (const [x, y] of bs) {
      d = Math.min(d, distanceSegments(u, v, x, y));
      if (d <= EPS) return 0;
    }
  }
  return d;
}

function contourAutoTouche(points: readonly P2[]): boolean {
  const ss = segments(points);
  return ss.some(([a, b], i) => ss.some(([c, d], j) => j > i + 1 && !(i === 0 && j === ss.length - 1) && distanceSegments(a, b, c, d) <= EPS));
}

/** Composantes d'arêtes d'un calque natif ; un cycle fermé n'a que des sommets de degré deux. */
function releverPoteaux(
  m: Modele, occurrence: Id, p: ParametresVolumeBatiment, etages: readonly EtageVolume[],
): { propositions: readonly PropositionPoteauVolume[]; rapport: readonly SignalPoteauVolume[]; bloque: boolean } {
  const propositions: PropositionPoteauVolume[] = [];
  const rapport: SignalPoteauVolume[] = [];
  const sources = p.sourcesPoteaux ?? [];
  let bloque = false;
  const groupes = new Set<Id>();
  if (sources.length > MAX_SOURCES_POTEAUX) {
    const source = sources[MAX_SOURCES_POTEAUX]!;
    return { propositions, rapport: [{ source, id: source.groupe, calque: null, motif: "limite" }], bloque: true };
  }
  for (const source of sources) {
    const o = m.racine.occurrences[source.groupe];
    const def = o ? m.definitions[o.definition] : undefined;
    const calque = (o?.balise && m.annotations?.balises[o.balise]?.nom) || o?.nom || def?.nom || null;
    const signaler = (id: Id, motif: MotifPoteauVolume, position?: Vec3) => {
      rapport.push({ source, id, calque, motif, ...(position ? { position } : {}) });
    };
    if (!o || !def || o.masquee || o.niveau !== undefined || source.groupe === occurrence || groupes.has(source.groupe)) {
      signaler(source.groupe, "source");
      bloque = true;
      continue;
    }
    groupes.add(source.groupe);
    const e = etages.find((etage) => etage.nom === source.niveau);
    if (!e) {
      signaler(source.groupe, "niveau");
      bloque = true;
      continue;
    }
    const chemins: Id[][] = [[source.groupe]];
    let groupesLus = 0;
    let aretesLues = 0;
    while (chemins.length) {
      const chemin = chemins.pop()!;
      const groupe = chemin.at(-1)!;
      const M = matriceChemin(m, chemin);
      if (++groupesLus > MAX_POTEAUX || chemin.length > 16) {
        signaler(source.groupe, "limite");
        bloque = true;
        break;
      }
      if (!M) {
        signaler(chemin.join("/"), "source");
        bloque = true;
        continue;
      }
      const c = contexte(m, groupe);
      for (const o of Object.values(c.occurrences).reverse()) {
        if (o.masquee || o.niveau !== undefined) {
          signaler([...chemin, o.id].join("/"), "source");
        } else {
          chemins.push([...chemin, o.id]);
        }
      }
      const point = (id: Id): Vec3 | undefined => {
        const v = c.sommets[id]?.position;
        return v === undefined ? undefined : appliquer(M, v);
      };
      const as = Object.values(c.aretes).filter((a) => !a.masquee);
      aretesLues += as.length;
      if (aretesLues > MAX_ARETES_SOURCE) {
        signaler(source.groupe, "limite");
        bloque = true;
        break;
      }
      if (!as.length && !Object.keys(c.occurrences).length) signaler(chemin.join("/"), "ouvert");
      const adj = new Map<Id, typeof as>();
      for (const a of as) for (const id of new Set([a.a, a.b])) adj.set(id, [...(adj.get(id) ?? []), a]);
      const vus = new Set<Id>();
      for (const a of as) {
        if (vus.has(a.id)) continue;
        const id = [...chemin, a.id].join("/");
        const position = point(a.a);
        const composante = new Set<Id>();
        const ouverts = [a.a];
        while (ouverts.length) {
          const id = ouverts.pop()!;
          if (composante.has(id)) continue;
          composante.add(id);
          for (const aa of adj.get(id) ?? []) {
            vus.add(aa.id);
            ouverts.push(aa.a === id ? aa.b : aa.a);
          }
        }
        if (composante.size < 3 || [...composante].some((id) => adj.get(id)?.length !== 2)) {
          signaler(id, "ouvert", position);
          continue;
        }
        if (composante.size > MAX_SOMMETS_POTEAU) {
          signaler(id, "limite", position);
          continue;
        }
        const points: Vec3[] = [];
        let suivant = a.a;
        let precedent: Id | undefined;
        do {
          const pt = point(suivant);
          if (!pt) break;
          points.push(pt);
          const ar = adj.get(suivant)!.find((b) => b.id !== precedent)!;
          precedent = ar.id;
          suivant = ar.a === suivant ? ar.b : ar.a;
        } while (suivant !== a.a && points.length < composante.size);
        if (points.length !== composante.size || !position || points.some((v) => Math.abs(v.z - position.z) > EPS)) {
          signaler(id, "hors-plan", position);
          continue;
        }
        const net = nettoyerContour(points);
        if (!net || net.length !== points.length || contourAutoTouche(net)) {
          signaler(id, "contour", position);
          continue;
        }
        const recul = p.coteMurs === "interieur" ? p.epaisseurMurs : p.coteMurs === "axe" ? p.epaisseurMurs / 2 : 0;
        if (!net.every((v) => dedans(v, e.contour)) || distanceContours(net, e.contour) <= recul + EPS) {
          signaler(id, "hors-emprise", position);
          continue;
        }
        if (propositions.length >= MAX_POTEAUX) {
          signaler(id, "limite", position);
          bloque = true;
          continue;
        }
        const contour = (aireSignee(net) < 0 ? net.reverse() : net).map((v) => ({ x: v.x, y: v.y, z: e.altitude + p.epaisseurDalles }));
        propositions.push({ source, id, calque, contour, hauteur: e.hauteur - p.epaisseurDalles });
      }
    }
  }
  const conflits = new Set<PropositionPoteauVolume>();
  const bornes = propositions.map((a) => bornesContour(a.contour));
  for (const [i, a] of propositions.entries()) for (let j = i + 1; j < propositions.length; j++) {
    const b = propositions[j]!;
    if (a.source.niveau !== b.source.niveau) continue;
    const A = bornes[i]!;
    const B = bornes[j]!;
    if (A.maxX + EPS < B.minX || B.maxX + EPS < A.minX || A.maxY + EPS < B.minY || B.maxY + EPS < A.minY) continue;
    if (
      distanceContours(a.contour, b.contour) <= EPS || dedans(a.contour[0]!, b.contour) || dedans(b.contour[0]!, a.contour)
    ) {
      conflits.add(a);
      conflits.add(b);
    }
  }
  for (const { source, id, calque, contour } of conflits) rapport.push({ source, id, calque, motif: "conflit", position: contour[0]! });
  return { propositions: propositions.filter((a) => !conflits.has(a)), rapport, bloque };
}

function extruderPoteauVolume(m: Modele, p: PropositionPoteauVolume, niveau: Id): { readonly modele: Modele; readonly occurrence: Id } | null {
  const bas = p.contour;
  const haut = bas.map((v) => ({ ...v, z: v.z + p.hauteur }));
  const faces = [
    [[...bas].reverse()], [haut],
    ...bas.map((a, i) => {
      const j = (i + 1) % bas.length;
      return [[a, bas[j]!, haut[j]!, haut[i]!]];
    }),
  ];
  const g = creerGroupeDepuisFaces(m, faces, { nom: "Poteau" });
  const attendu = Math.abs(aireSignee(bas)) * p.hauteur;
  const v = volume(g.modele, g.occurrence);
  if (v === null || Math.abs(v - attendu) > EPS * Math.max(1, attendu)) return null;
  const r = classerObjetIfc(g.modele, g.occurrence, "IfcColumn", "");
  if (!r.ok) return null;
  return { modele: rattacherOccurrencesNiveau(r.modele, [g.occurrence], niveau).modele, occurrence: g.occurrence };
}

/** Emprise et hauteur d'un volume d'esquisse : prisme droit vertical (faces horizontales en bas et en haut, autres verticales). */
export function lireVolume(m: Modele, occurrence: Id): VolumeLu | { readonly erreur: ErreurVolumeBatiment } {
  const occ = m.racine.occurrences[occurrence];
  const def = occ ? m.definitions[occ.definition] : undefined;
  if (!occ || !def) return { erreur: "absent" };
  if (occ.verrouille) return { erreur: "verrouille" };
  const c = contexte(m, occurrence);
  if (Object.keys(c.occurrences).length) return { erreur: "pas-un-volume" };
  const M = matriceMonde(m, occurrence);
  const T = (p: Vec3): Vec3 => (M ? appliquer(M, p) : p);
  const faces = Object.values(c.faces).map((f) => {
    const p = positionsFace(c, f);
    return { ext: p.exterieur.map(T), trous: p.trous.length };
  });
  if (faces.length < 5) return { erreur: "pas-un-volume" };
  const zs = faces.flatMap((f) => f.ext.map((q) => q.z));
  const bas = Math.min(...zs);
  const haut = Math.max(...zs);
  if (haut - bas < EPS) return { erreur: "pas-un-volume" };
  const plate = (f: { ext: Vec3[] }, z: number) => f.ext.every((q) => Math.abs(q.z - z) < 1e-6);
  const dessous = faces.filter((f) => plate(f, bas));
  const dessus = faces.filter((f) => plate(f, haut));
  if (dessous.length !== 1 || dessus.length !== 1) return { erreur: "pas-un-volume" };
  if (dessous[0]!.trous || dessus[0]!.trous) return { erreur: "trous" };
  // Une face latérale percée (ouverture) serait perdue par la conversion : refus dit plutôt qu'une reconstruction infidèle.
  if (faces.some((f) => f.trous)) return { erreur: "face-percee" };
  // Les autres faces sont verticales : chacune ne touche que les altitudes du bas et du haut, ou s'étend entre elles.
  for (const f of faces) {
    if (f === dessous[0] || f === dessus[0]) continue;
    // Composante verticale de la normale de Newell nulle : face verticale.
    let nz = 0;
    for (let i = 0; i < f.ext.length; i++) {
      const u = f.ext[i]!, w = f.ext[(i + 1) % f.ext.length]!;
      nz += (u.x - w.x) * (u.y + w.y);
    }
    if (Math.abs(nz) > 1e-6) return { erreur: "pas-un-volume" };
  }
  let contour = dessous[0]!.ext.map((q) => ({ x: q.x, y: q.y, z: bas }));
  if (aireSignee(contour) < 0) contour = contour.reverse();
  // Le dessus doit avoir la même emprise (prisme droit).
  const memeEmprise = dessus[0]!.ext.length === contour.length && dessus[0]!.ext.every((q) => contour.some((p) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6));
  if (!memeEmprise) return { erreur: "pas-un-volume" };
  return { contour, bas, haut };
}

/** Nom du k-ième niveau depuis le premier : « R »/« RDC » → « R+k » ; « R+n » → « R+(n+k) » ; sinon « nom +k ». */
export function nomDuNiveau(premier: string, k: number): string {
  const p = premier.trim();
  if (k === 0) return p;
  if (/^(r|rdc|rez-de-chauss[ée]e)$/i.test(p)) return `R+${k}`;
  const r = /^R\+(\d+)$/i.exec(p);
  if (r) return `R+${Number(r[1]) + k}`;
  return `${p} +${k}`;
}

/** Étages d'un volume : hauteur d'étage répétée, le dernier prend le reste (20c). */
export function etagesDuVolume(hauteur: number, hauteurEtage: number): number[] {
  if (!Number.isFinite(hauteur) || !Number.isFinite(hauteurEtage) || hauteur <= 0 || hauteurEtage <= 0) return [];
  const n = Math.floor(hauteur / hauteurEtage + 1e-6);
  if (n > MAX_ETAGES) return [];
  if (n === 0) return [hauteur];
  const reste = hauteur - n * hauteurEtage;
  const r = Array.from({ length: n }, () => hauteurEtage);
  if (reste > 1e-3) r[n - 1] = hauteurEtage + reste;
  return r.map((x) => Math.round(x * 1e6) / 1e6);
}

/** Aperçu : étages, altitudes, murs et surfaces indicatives ; rien n'est modifié. */
export function apercuVolumeBatiment(m: Modele, occurrence: Id, p: ParametresVolumeBatiment):
  | { readonly ok: true; readonly volume: VolumeLu; readonly etages: readonly EtageVolume[]; readonly rapportPoteaux: readonly SignalPoteauVolume[]; readonly poteauxBloquants: boolean }
  | { readonly ok: false; readonly erreur: ErreurVolumeBatiment } {
  const v = lireVolume(m, occurrence);
  if ("erreur" in v) return { ok: false, erreur: v.erreur };
  const fini = (x: number) => Number.isFinite(x);
  if (!(fini(p.hauteurEtage) && p.hauteurEtage > 0 && fini(p.epaisseurMurs) && p.epaisseurMurs > 0 && fini(p.epaisseurDalles) && p.epaisseurDalles > 0 && fini(p.premiereAltitude)) || !p.premierNom.trim()) return { ok: false, erreur: "reglage" };
  const hs = etagesDuVolume(v.haut - v.bas, p.hauteurEtage);
  if (!hs.length) return { ok: false, erreur: "reglage" };
  if (hs.some((h) => h <= p.epaisseurDalles + 1e-3)) return { ok: false, erreur: "trop-bas" };
  const surface = Math.abs(aireSignee(v.contour));
  let z = p.premiereAltitude;
  const etages = hs.map((h, k) => {
    const altitude = Math.round(z * 1e6) / 1e6;
    const e: EtageVolume = { nom: nomDuNiveau(p.premierNom, k), altitude, hauteur: h, murs: v.contour.length, dalles: 1,
      poteaux: 0, propositionsPoteaux: [], contour: v.contour.map((q) => ({ x: q.x, y: q.y, z: altitude })), surface };
    z += h;
    return e;
  });
  const pris = new Set(niveauxTries(m).map((n) => n.nom.trim().toLocaleLowerCase("fr")));
  if (etages.some((e) => pris.has(e.nom.toLocaleLowerCase("fr")))) return { ok: false, erreur: "nom-pris" };
  const r = releverPoteaux(m, occurrence, p, etages);
  return { ok: true, volume: v, rapportPoteaux: r.rapport, poteauxBloquants: r.bloque, etages: etages.map((e) => {
    const propositionsPoteaux = r.propositions.filter((pr) => pr.source.niveau === e.nom);
    return { ...e, propositionsPoteaux, poteaux: propositionsPoteaux.length };
  }) };
}

/**
 * Crée le bâtiment : niveaux, dalles (rattachées), murs (rattachés) sur chaque côté du contour ; le volume est masqué.
 * Renvoie les identifiants créés. Rien n'est créé si une étape échoue.
 */
export function creerBatimentDepuisVolume(m: Modele, occurrence: Id, p: ParametresVolumeBatiment):
  | { readonly ok: true; readonly modele: Modele; readonly niveaux: readonly Id[]; readonly dalles: readonly Id[]; readonly murs: readonly Id[];
      readonly etages: readonly EtageVolume[]; readonly poteaux: readonly Id[]; readonly rapportPoteaux: readonly SignalPoteauVolume[];
      readonly etapes: readonly { readonly niveau: Id; readonly modele: Modele }[] }
  | { readonly ok: false; readonly erreur: ErreurVolumeBatiment } {
  const a = apercuVolumeBatiment(m, occurrence, p);
  if (!a.ok) return a;
  if (a.poteauxBloquants) return { ok: false, erreur: "source-poteaux" };
  // Contour trigonométrique : « à gauche » = intérieur. Référence des murs : la ligne tracée est leur face extérieure
  // (« exterieur » : mur à gauche) pour des murs à l'intérieur du contour ; « interieur » (mur à droite) pour l'extérieur.
  const reference = p.coteMurs === "interieur" ? "exterieur" : p.coteMurs === "exterieur" ? "interieur" : "axe";
  let modele = m;
  const niveaux: Id[] = [];
  const dalles: Id[] = [];
  const murs: Id[] = [];
  const poteaux: Id[] = [];
  const etapes: { niveau: Id; modele: Modele }[] = [];
  for (const [i, e] of a.etages.entries()) {
    const n = ajouterNiveau(modele, { nom: e.nom, altitude: e.altitude, hauteur: e.hauteur });
    if (!n.ok) return { ok: false, erreur: n.erreur === "nom-pris" ? "nom-pris" : "construction" };
    modele = n.modele;
    niveaux.push(n.id);
    const niveau = modele.annotations!.niveaux![n.id]!;
    const contour = e.contour;
    const d = poserDalle(modele, contour, [], { epaisseur: p.epaisseurDalles, usage: "plancher", decalage: p.epaisseurDalles }, niveau);
    if (!d.ok) return { ok: false, erreur: "construction" };
    modele = d.modele;
    dalles.push(d.id);
    const z = e.altitude + p.epaisseurDalles;
    const traces = contour.map((q, i) => {
      const r = contour[(i + 1) % contour.length]!;
      return [
        { x: q.x, y: q.y, z },
        { x: r.x, y: r.y, z },
      ];
    });
    const w = poserMurs(modele, traces, { epaisseur: p.epaisseurMurs, hauteur: e.hauteur - p.epaisseurDalles, reference });
    if (!w.ok) return { ok: false, erreur: "construction" };
    modele = w.modele;
    murs.push(...w.ids);
    const occs = w.ids.map((id) => modele.annotations!.murs![id]!.occurrence);
    modele = rattacherOccurrencesNiveau(modele, occs, n.id).modele;
    for (const p of e.propositionsPoteaux) {
      const r = extruderPoteauVolume(modele, p, n.id);
      if (!r) return { ok: false, erreur: "construction" };
      modele = r.modele;
      poteaux.push(r.occurrence);
    }
    if (i === a.etages.length - 1) modele = masquerEntites(modele, [occurrence]).modele;
    etapes.push({ niveau: n.id, modele });
  }
  return { ok: true, modele, niveaux, dalles, murs, poteaux, rapportPoteaux: a.rapportPoteaux, etages: a.etages, etapes };
}
