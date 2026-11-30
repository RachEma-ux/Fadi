/**
 * Volume vers bâtiment (cas 4, lot C1, suite point 5a : D4-F5-023 ; maquette `cas-4/maquettes/c1-suite-5a-volume.png`).
 * Pur : ni React, ni DOM.
 *
 * Un volume d'esquisse (groupe ou composant de la racine : une emprise plane extrudée verticalement, sans trou) devient un
 * bâtiment en niveaux : un niveau par étage, une dalle par niveau sur l'emprise (dessus à l'altitude du niveau plus son
 * épaisseur), des murs sur chaque côté du contour, posés sur la dalle jusqu'au niveau suivant. Si la hauteur du volume
 * n'est pas un multiple de la hauteur d'étage, le dernier étage prend le reste (point 20c proposé). Le volume est gardé,
 * masqué (point 20a proposé). La surface brute affichée (emprise × étages) est indicative, jamais une surface de plancher
 * réglementaire. Un seul pas d'historique à l'appelant.
 */
import { type Id, type Modele, appliquer, contexte, masquerEntites, matriceMonde, positionsFace, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { ajouterNiveau, niveauxTries } from "./niveaux.js";
import { aireSignee, poserDalle } from "./dalles.js";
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
}

export type ErreurVolumeBatiment = "absent" | "verrouille" | "pas-un-volume" | "trous" | "face-percee" | "reglage" | "trop-bas" | "nom-pris" | "construction";

export interface EtageVolume {
  readonly nom: string;
  readonly altitude: number;
  readonly hauteur: number;
  readonly murs: number;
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
  const n = Math.floor(hauteur / hauteurEtage + 1e-6);
  if (n === 0) return [hauteur];
  const reste = hauteur - n * hauteurEtage;
  const r = Array.from({ length: n }, () => hauteurEtage);
  if (reste > 1e-3) r[n - 1] = hauteurEtage + reste;
  return r.map((x) => Math.round(x * 1e6) / 1e6);
}

/** Aperçu : étages, altitudes, murs et surfaces indicatives ; rien n'est modifié. */
export function apercuVolumeBatiment(m: Modele, occurrence: Id, p: ParametresVolumeBatiment): { readonly ok: true; readonly volume: VolumeLu; readonly etages: readonly EtageVolume[] } | { readonly ok: false; readonly erreur: ErreurVolumeBatiment } {
  const v = lireVolume(m, occurrence);
  if ("erreur" in v) return { ok: false, erreur: v.erreur };
  const fini = (x: number) => Number.isFinite(x);
  if (!(fini(p.hauteurEtage) && p.hauteurEtage > 0 && fini(p.epaisseurMurs) && p.epaisseurMurs > 0 && fini(p.epaisseurDalles) && p.epaisseurDalles > 0 && fini(p.premiereAltitude)) || !p.premierNom.trim()) return { ok: false, erreur: "reglage" };
  const hs = etagesDuVolume(v.haut - v.bas, p.hauteurEtage);
  if (hs.some((h) => h <= p.epaisseurDalles + 1e-3)) return { ok: false, erreur: "trop-bas" };
  const surface = Math.abs(aireSignee(v.contour));
  let z = p.premiereAltitude;
  const etages = hs.map((h, k) => {
    const e: EtageVolume = { nom: nomDuNiveau(p.premierNom, k), altitude: Math.round(z * 1e6) / 1e6, hauteur: h, murs: v.contour.length, surface };
    z += h;
    return e;
  });
  const pris = new Set(niveauxTries(m).map((n) => n.nom.trim().toLocaleLowerCase("fr")));
  if (etages.some((e) => pris.has(e.nom.toLocaleLowerCase("fr")))) return { ok: false, erreur: "nom-pris" };
  return { ok: true, volume: v, etages };
}

/**
 * Crée le bâtiment : niveaux, dalles (rattachées), murs (rattachés) sur chaque côté du contour ; le volume est masqué.
 * Renvoie les identifiants créés. Rien n'est créé si une étape échoue.
 */
export function creerBatimentDepuisVolume(m: Modele, occurrence: Id, p: ParametresVolumeBatiment): { readonly ok: true; readonly modele: Modele; readonly niveaux: readonly Id[]; readonly dalles: readonly Id[]; readonly murs: readonly Id[]; readonly etages: readonly EtageVolume[] } | { readonly ok: false; readonly erreur: ErreurVolumeBatiment } {
  const a = apercuVolumeBatiment(m, occurrence, p);
  if (!a.ok) return a;
  // Contour trigonométrique : « à gauche » = intérieur. Référence des murs : la ligne tracée est leur face extérieure
  // (« exterieur » : mur à gauche) pour des murs à l'intérieur du contour ; « interieur » (mur à droite) pour l'extérieur.
  const reference = p.coteMurs === "interieur" ? "exterieur" : p.coteMurs === "exterieur" ? "interieur" : "axe";
  let modele = m;
  const niveaux: Id[] = [];
  const dalles: Id[] = [];
  const murs: Id[] = [];
  for (const e of a.etages) {
    const n = ajouterNiveau(modele, { nom: e.nom, altitude: e.altitude, hauteur: e.hauteur });
    if (!n.ok) return { ok: false, erreur: n.erreur === "nom-pris" ? "nom-pris" : "construction" };
    modele = n.modele;
    niveaux.push(n.id);
    const niveau = modele.annotations!.niveaux![n.id]!;
    const contour = a.volume.contour.map((q) => ({ x: q.x, y: q.y, z: e.altitude }));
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
  }
  modele = masquerEntites(modele, [occurrence]).modele;
  return { ok: true, modele, niveaux, dalles, murs, etages: a.etages };
}
