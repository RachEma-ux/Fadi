/**
 * Sol et plinthes d'un local (famille F07, lot 6 ; maquettes `analyses/familles/F07-Architecture/maquettes/
 * f07-lot6a-pose.png` et `f07-lot6b-rouverte.png`, point 108 validé le 05.12.2026, options A). Pur : ni React, ni DOM.
 *
 * Une entrée `annotations.solsPlinthes` (préfixe « p ») est attachée à un local (`Local`, par son identifiant) et porte
 * jusqu'à deux groupes ordinaires de la racine, rattachés au niveau du local : le sol et la plinthe. Tout est lu sur le
 * local (sa face de sol : contour et trous) et sur les baies des murs qui le bordent ; l'utilisateur saisit l'épaisseur
 * du sol et la hauteur par l'épaisseur de la plinthe. Un champ laissé vide = élément non généré (sol seul ou plinthe
 * seule). Aucune valeur n'est fournie par Fadi ; l'épaisseur du sol n'écrit jamais le sol fini du niveau.
 *
 * Géométrie : le sol remplit la face du local (trous déduits) de son altitude à altitude + épaisseur. La plinthe suit
 * chaque boucle de la face (contour, puis tour des trous, poteaux compris), posée sur le sol (sur la face sans sol), vers
 * l'intérieur du local, sur l'épaisseur saisie ; les angles (saillants et rentrants) sont coupés en onglet, sur la
 * bissectrice ; elle est coupée droite au droit de chaque baie dont le bas est sous le haut de la plinthe (portes,
 * portes-fenêtres, fenêtres basses, ouvertures) et dont l'emprise en plan touche l'arête.
 *
 * Suivi : l'entrée note l'empreinte de ce qu'elle a lu ; `suivreSolsPlinthes` (dans le même pas d'historique) régénère
 * l'entrée dont l'empreinte a changé, retire celle dont le local ou sa face a disparu. Un sol ou une plinthe modifié à la
 * main (signature) fige l'entrée : elle n'est plus suivie ni régénérée.
 */
import type { Local } from "./annotations.js";
import { type FacesPolygonales, type Id, type Modele, creerGroupeDepuisFaces, effacerEntites, modifierAnnotations, positionsFace, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { mesurerLocal } from "./locaux.js";
import { baseDesBaies, decalages, mursDuModele, reprendreAttributs, segmentDeBaie, signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

export interface ParametresSolPlinthes {
  /** Épaisseur du sol (m) ; `null` = pas de sol. */
  readonly sol: number | null;
  /** Hauteur et épaisseur de la plinthe (m) ; `null` (l'une ou l'autre) = pas de plinthe. */
  readonly hauteur: number | null;
  readonly epaisseur: number | null;
}

export interface SolPlinthes extends ParametresSolPlinthes {
  readonly id: Id;
  readonly local: Id;
  readonly empreinte: string;
  readonly occurrenceSol: Id | null;
  readonly signatureSol: string | null;
  readonly occurrencePlinthe: Id | null;
  readonly signaturePlinthe: string | null;
}

export type ErreurSolPlinthes = "sol" | "hauteur" | "epaisseur" | "vide" | "local-absent" | "contour" | "trop-epaisse" | "construction" | "absent";
export type ResultatSolPlinthes = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurSolPlinthes };

const TOL = 1e-6;
/** Tolérance (m) d'appartenance d'une arête du local à l'emprise d'un mur (arête tracée au nu ou dans l'épaisseur). */
const TOL_MUR = 1e-3;

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const positifOuNul = (x: unknown): x is number | null => x === null || (fini(x) && x > 0);

/** Valeurs saisies : chaque valeur présente est positive ; la plinthe demande hauteur et épaisseur ; au moins un élément. */
export function erreurParametresSolPlinthes(p: ParametresSolPlinthes): ErreurSolPlinthes | null {
  if (!positifOuNul(p.sol)) return "sol";
  if (!positifOuNul(p.hauteur)) return "hauteur";
  if (!positifOuNul(p.epaisseur)) return "epaisseur";
  if (p.hauteur !== null && p.epaisseur === null) return "epaisseur";
  if (p.epaisseur !== null && p.hauteur === null) return "hauteur";
  if (p.sol === null && p.hauteur === null) return "vide";
  return null;
}

type P2 = { readonly x: number; readonly y: number };
const aireSignee = (b: readonly P2[]): number => {
  let a = 0;
  for (let i = 0; i < b.length; i++) {
    const p = b[i]!, q = b[(i + 1) % b.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
};

/** Coupure d'une arête de boucle : intervalle [t0, t1] le long de l'arête, et la baie qui la cause. */
export interface Coupure {
  readonly boucle: number;
  readonly arete: number;
  readonly t0: number;
  readonly t1: number;
  readonly mur: Id;
  readonly baie: Id;
  readonly repere: string;
}

/** Ce que l'entrée lit sur son local et les murs : boucles orientées (local à gauche), altitude, niveau, coupures. */
export interface LectureLocal {
  readonly local: Local;
  /** Boucles en plan : la première est le contour (sens trigonométrique), les suivantes les trous (sens horaire). */
  readonly boucles: readonly (readonly P2[])[];
  readonly altitude: number;
  readonly niveau: Id | null;
  /** Sol fini saisi au niveau du local (lu, pour comparaison) ; `null` = non saisi ou sans niveau. */
  readonly solFiniNiveau: number | null;
  readonly surface: number;
}

/** Lit le local : sa face doit exister et être horizontale (sinon `null`). */
export function lireLocal(m: Modele, localId: Id): LectureLocal | null {
  const l = m.annotations?.locaux?.[localId];
  if (!l) return null;
  const mes = mesurerLocal(m, l);
  const f = m.racine.faces[l.face];
  if (mes.etat !== "ferme" || !f || mes.altitude === null || mes.surface === null) return null;
  const pos = positionsFace(m.racine, f);
  const plan = (b: readonly Vec3[]): P2[] => b.map((p) => ({ x: p.x, y: p.y }));
  const ext = plan(pos.exterieur);
  const boucles = [aireSignee(ext) < 0 ? ext.reverse() : ext, ...pos.trous.map((t) => {
    const b = plan(t);
    return aireSignee(b) > 0 ? b.reverse() : b;
  })];
  return { local: l, boucles, altitude: mes.altitude, niveau: mes.niveau?.id ?? null, solFiniNiveau: mes.niveau?.solFini ?? null, surface: mes.surface };
}

/**
 * Coupures de la plinthe : pour chaque arête des boucles, les baies dont l'emprise en plan (le long du mur, sur toute son
 * épaisseur) touche l'arête, parallèle au mur, et dont le bas est sous le haut de la plinthe (et le haut au-dessus de sa
 * base). Intervalles fusionnés par arête, triés.
 */
export function coupuresPlinthe(m: Modele, boucles: readonly (readonly P2[])[], base: number, haut: number): Coupure[] {
  const r: Coupure[] = [];
  const murs = mursDuModele(m);
  boucles.forEach((b, ib) => {
    for (let i = 0; i < b.length; i++) {
      const p = b[i]!, q = b[(i + 1) % b.length]!;
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < TOL) continue;
      const e = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
      const ici: Coupure[] = [];
      for (const w of murs) {
        const { g, d } = decalages(w);
        const lo = Math.min(g, d) - TOL_MUR, hi = Math.max(g, d) + TOL_MUR;
        const z = baseDesBaies(m, w).z;
        for (const bb of w.baies ?? []) {
          const zb = z + bb.allege;
          if (!(zb < haut - TOL && zb + bb.hauteur > base + TOL)) continue;
          const seg = segmentDeBaie(w, bb.distance, bb.largeur);
          if (!seg) continue;
          if (Math.abs(seg.u.x * e.y - seg.u.y * e.x) > 1e-6) continue;
          const N = { x: -seg.u.y, y: seg.u.x };
          const off = (pt: P2) => (pt.x - seg.a.x) * N.x + (pt.y - seg.a.y) * N.y;
          if (off(p) < lo || off(p) > hi || off(q) < lo || off(q) > hi) continue;
          const s = (pt: P2) => (pt.x - seg.a.x) * seg.u.x + (pt.y - seg.a.y) * seg.u.y;
          // Intervalle [s0, s1] de la baie ramené en abscisse t de l'arête (t = 0 en p, t = L en q).
          const sp = s(p), sens = seg.u.x * e.x + seg.u.y * e.y > 0 ? 1 : -1;
          const ta = (seg.s0 - sp) * sens, tb = (seg.s1 - sp) * sens;
          const t0 = Math.max(0, Math.min(ta, tb)), t1 = Math.min(L, Math.max(ta, tb));
          if (t1 - t0 > TOL) ici.push({ boucle: ib, arete: i, t0, t1, mur: w.id, baie: bb.id, repere: bb.repere ?? bb.id });
        }
      }
      ici.sort((a, c) => a.t0 - c.t0 || a.t1 - c.t1);
      r.push(...ici);
    }
  });
  return r;
}

/** Morceau de plinthe en plan : contour du morceau (sens trigonométrique), longueur posée le long du mur. */
export interface MorceauPlinthe {
  /** [p0, p1, q1, q0] : p le long du mur, q côté local. */
  readonly empreinte: readonly P2[];
  readonly longueur: number;
  /** Extrémité jointe en onglet au morceau voisin (aucune face d'about) ; sinon coupe droite ou onglet libre. */
  readonly debutLie: boolean;
  readonly finLie: boolean;
}

/**
 * Calcul pur de la plinthe en plan : morceaux par arête (entre les coupures), extrémités en onglet aux angles et droites
 * aux coupures. Refus si une boucle se retourne (arête aller-retour) ou si l'épaisseur ne tient pas (morceau retourné).
 */
export function calculPlinthe(boucles: readonly (readonly P2[])[], coupures: readonly Coupure[], epaisseur: number): { readonly ok: true; readonly morceaux: MorceauPlinthe[] } | { readonly ok: false; readonly erreur: ErreurSolPlinthes } {
  const morceaux: MorceauPlinthe[] = [];
  for (let ib = 0; ib < boucles.length; ib++) {
    const ici: { arete: number; debut: boolean; fin: boolean; empreinte: P2[]; longueur: number }[] = [];
    const b = boucles[ib]!;
    const n = b.length;
    if (n < 3) return { ok: false, erreur: "contour" };
    const dir = (i: number) => {
      const p = b[i]!, q = b[(i + 1) % n]!;
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      return { L, u: { x: (q.x - p.x) / L, y: (q.y - p.y) / L } };
    };
    // Sommet décalé vers l'intérieur (à gauche) : intersection des deux arêtes décalées, sur la bissectrice.
    const onglet: P2[] = [];
    for (let i = 0; i < n; i++) {
      const a = dir((i + n - 1) % n).u, c = dir(i).u;
      const n1 = { x: -a.y, y: a.x }, n2 = { x: -c.y, y: c.x };
      const k = 1 + n1.x * n2.x + n1.y * n2.y;
      if (k < 1e-6) return { ok: false, erreur: "contour" };
      const p = b[i]!;
      onglet.push({ x: p.x + ((n1.x + n2.x) * epaisseur) / k, y: p.y + ((n1.y + n2.y) * epaisseur) / k });
    }
    for (let i = 0; i < n; i++) {
      const { L, u } = dir(i);
      if (L < TOL) continue;
      const no = { x: -u.y, y: u.x };
      const p = b[i]!;
      const coupe = coupures.filter((c) => c.boucle === ib && c.arete === i);
      const pleins: [number, number][] = [];
      let t = 0;
      for (const c of coupe) {
        if (c.t0 > t + TOL) pleins.push([t, c.t0]);
        t = Math.max(t, c.t1);
      }
      if (L > t + TOL) pleins.push([t, L]);
      for (const [t0, t1] of pleins) {
        const p0 = { x: p.x + u.x * t0, y: p.y + u.y * t0 }, p1 = { x: p.x + u.x * t1, y: p.y + u.y * t1 };
        const q0 = t0 < TOL ? onglet[i]! : { x: p0.x + no.x * epaisseur, y: p0.y + no.y * epaisseur };
        const q1 = t1 > L - TOL ? onglet[(i + 1) % n]! : { x: p1.x + no.x * epaisseur, y: p1.y + no.y * epaisseur };
        // Le bord intérieur doit garder le sens de l'arête : sinon l'épaisseur ne tient pas dans l'angle.
        const sens = (q1.x - q0.x) * u.x + (q1.y - q0.y) * u.y;
        const quad = [p0, p1, q1, q0];
        if (sens <= TOL || aireSignee(quad) <= TOL * TOL) return { ok: false, erreur: "trop-epaisse" };
        ici.push({ arete: i, debut: t0 < TOL, fin: t1 > L - TOL, empreinte: quad, longueur: t1 - t0 });
      }
    }
    // Jointures en onglet : fin d'arête à l'angle suivie du début de l'arête suivante à ce même angle.
    for (const x of ici) {
      const avant = ici.find((y) => y.arete === (x.arete + n - 1) % n && y.fin);
      const apres = ici.find((y) => y.arete === (x.arete + 1) % n && y.debut);
      morceaux.push({ empreinte: x.empreinte, longueur: x.longueur, debutLie: x.debut && !!avant && avant !== x, finLie: x.fin && !!apres && apres !== x });
    }
  }
  return { ok: true, morceaux };
}

/** Faces d'un prisme droit de base `boucles` (contour trigonométrique, trous horaires) entre z0 et z1. */
function facesPrisme(boucles: readonly (readonly P2[])[], z0: number, z1: number): FacesPolygonales {
  const a = (p: P2, z: number): Vec3 => ({ x: p.x, y: p.y, z });
  const faces: Vec3[][][] = [];
  faces.push(boucles.map((b) => b.map((p) => a(p, z1))));
  faces.push(boucles.map((b) => [...b].reverse().map((p) => a(p, z0))));
  for (const b of boucles) {
    for (let i = 0; i < b.length; i++) {
      const p = b[i]!, q = b[(i + 1) % b.length]!;
      // Arête parcourue local à gauche : la face latérale regarde à droite, hors de la matière.
      faces.push([[a(p, z0), a(q, z0), a(q, z1), a(p, z1)]]);
    }
  }
  return faces;
}

/** Faces d'un morceau de plinthe : dessus, dessous, faces vue et contre le mur, abouts seulement aux extrémités libres. */
function facesMorceau(x: MorceauPlinthe, z0: number, z1: number): FacesPolygonales {
  const [p0, p1, q1, q0] = x.empreinte as [P2, P2, P2, P2];
  const a = (p: P2, z: number): Vec3 => ({ x: p.x, y: p.y, z });
  const cote = (p: P2, q: P2): Vec3[][] => [[a(p, z0), a(q, z0), a(q, z1), a(p, z1)]];
  return [
    [[p0, p1, q1, q0].map((p) => a(p, z1))],
    [[q0, q1, p1, p0].map((p) => a(p, z0))],
    cote(p0, p1),
    cote(q1, q0),
    ...(x.finLie ? [] : [cote(p1, q1)]),
    ...(x.debutLie ? [] : [cote(q0, p0)]),
  ];
}

/** Empreinte de ce que l'entrée lit : boucles, altitude, niveau, coupures (avec la hauteur posée). */
function empreinteDe(lu: LectureLocal, coupures: readonly Coupure[]): string {
  const r = (x: number) => Math.round(x * 1e6) / 1e6;
  return JSON.stringify({ b: lu.boucles.map((b) => b.map((p) => [r(p.x), r(p.y)])), z: r(lu.altitude), n: lu.niveau, c: coupures.map((c) => [c.boucle, c.arete, r(c.t0), r(c.t1), c.mur, c.baie]) });
}

/** Ce que l'entrée génère, calculé sans toucher au modèle (pour le panneau, les tests et la génération). */
export interface CalculSolPlinthes {
  readonly lecture: LectureLocal;
  readonly coupures: readonly Coupure[];
  readonly morceaux: readonly MorceauPlinthe[];
  /** Longueur de plinthe posée (somme le long des murs) ; 0 sans plinthe. */
  readonly longueur: number;
  /** Base et haut de la plinthe (m). */
  readonly base: number;
  readonly haut: number;
  readonly empreinte: string;
}

export function calculSolPlinthes(m: Modele, localId: Id, p: ParametresSolPlinthes): { readonly ok: true; readonly calcul: CalculSolPlinthes } | { readonly ok: false; readonly erreur: ErreurSolPlinthes } {
  const e = erreurParametresSolPlinthes(p);
  if (e) return { ok: false, erreur: e };
  if (!m.annotations?.locaux?.[localId]) return { ok: false, erreur: "local-absent" };
  const lu = lireLocal(m, localId);
  if (!lu) return { ok: false, erreur: "contour" };
  const base = lu.altitude + (p.sol ?? 0);
  const haut = base + (p.hauteur ?? 0);
  const plinthe = p.hauteur !== null && p.epaisseur !== null;
  const coupures = plinthe ? coupuresPlinthe(m, lu.boucles, base, haut) : [];
  let morceaux: MorceauPlinthe[] = [];
  if (plinthe) {
    const k = calculPlinthe(lu.boucles, coupures, p.epaisseur!);
    if (!k.ok) return k;
    morceaux = k.morceaux;
  }
  // L'empreinte suit aussi les coupures possibles à la hauteur saisie : sans plinthe, seule la face compte.
  return { ok: true, calcul: { lecture: lu, coupures, morceaux, longueur: morceaux.reduce((s, x) => s + x.longueur, 0), base, haut, empreinte: empreinteDe(lu, coupures) } };
}

function groupe(m: Modele, faces: FacesPolygonales, nom: string, niveau: Id | null): { readonly modele: Modele; readonly occurrence: Id } | null {
  try {
    const g = creerGroupeDepuisFaces(m, faces, { nom, tolerance: 1e-7 });
    const modele = niveau && m.annotations?.niveaux?.[niveau] ? rattacherOccurrencesNiveau(g.modele, [g.occurrence], niveau).modele : g.modele;
    return { modele, occurrence: g.occurrence };
  } catch {
    return null;
  }
}

const parametresDe = (s: ParametresSolPlinthes): ParametresSolPlinthes => ({ sol: s.sol, hauteur: s.hauteur, epaisseur: s.epaisseur });

/**
 * Génère (ou régénère) sol et plinthe d'un local (un pas d'historique à l'appelant). Une entrée existante du local est
 * remplacée (même identifiant, attributs des groupes repris), même modifiée à la main : c'est une génération demandée.
 */
export function poserSolPlinthes(m: Modele, localId: Id, p: ParametresSolPlinthes): ResultatSolPlinthes {
  const k = calculSolPlinthes(m, localId, p);
  if (!k.ok) return k;
  const c = k.calcul;
  const ancienne = solPlinthesDuLocal(m, localId, true);
  const occs = (ancienne ? [ancienne.occurrenceSol, ancienne.occurrencePlinthe] : []).map((o) => (o ? m.racine.occurrences[o] : undefined));
  const defs = occs.map((o) => (o ? m.definitions[o.definition] : undefined));
  const effacer = occs.filter((o): o is NonNullable<typeof o> => !!o).map((o) => o.id);
  let r = effacer.length ? effacerEntites(m, effacer).modele : m;
  const numero = c.lecture.local.numero;
  let occurrenceSol: Id | null = null;
  let occurrencePlinthe: Id | null = null;
  if (p.sol !== null) {
    const g = groupe(r, facesPrisme(c.lecture.boucles, c.lecture.altitude, c.lecture.altitude + p.sol), `Sol ${numero}`, c.lecture.niveau);
    if (!g) return { ok: false, erreur: "construction" };
    r = reprendreAttributs(g.modele, g.occurrence, occs[0], defs[0]);
    occurrenceSol = g.occurrence;
  }
  if (c.morceaux.length > 0) {
    const faces = c.morceaux.flatMap((x) => facesMorceau(x, c.base, c.haut));
    const g = groupe(r, faces, `Plinthes ${numero}`, c.lecture.niveau);
    if (!g) return { ok: false, erreur: "construction" };
    r = reprendreAttributs(g.modele, g.occurrence, occs[1], defs[1]);
    occurrencePlinthe = g.occurrence;
  }
  const signatureSol = occurrenceSol ? signatureGroupe(r, occurrenceSol) : null;
  const signaturePlinthe = occurrencePlinthe ? signatureGroupe(r, occurrencePlinthe) : null;
  let id = ancienne?.id ?? "";
  const modele = modifierAnnotations(r, (an, nouvelId) => {
    if (!id) id = nouvelId("p");
    an.solsPlinthes[id] = { id, local: localId, empreinte: c.empreinte, occurrenceSol, signatureSol, occurrencePlinthe, signaturePlinthe, ...parametresDe(p) };
  }).modele;
  return { ok: true, modele, id };
}

/** Entrée du local (la première dans l'ordre des identifiants) ; `toutes` = même si ses groupes ont disparu. */
export function solPlinthesDuLocal(m: Modele, localId: Id, toutes = false): SolPlinthes | null {
  return solsPlinthesDuModele(m, toutes).find((s) => s.local === localId) ?? null;
}

const numero = (id: Id) => Number(id.replace(/\D/g, "")) || 0;
const present = (m: Modele, s: SolPlinthes) => (s.occurrenceSol !== null && !!m.racine.occurrences[s.occurrenceSol]) || (s.occurrencePlinthe !== null && !!m.racine.occurrences[s.occurrencePlinthe]);

/** Entrées du modèle (dont au moins un groupe existe encore, sauf `toutes`), dans l'ordre de génération. */
export function solsPlinthesDuModele(m: Modele, toutes = false): SolPlinthes[] {
  return Object.values(m.annotations?.solsPlinthes ?? {})
    .filter((s) => toutes || present(m, s))
    .sort((a, b) => numero(a.id) - numero(b.id));
}

export function solPlinthesDeOccurrence(m: Modele, occurrence: Id): SolPlinthes | null {
  if (!m.racine.occurrences[occurrence]) return null;
  return Object.values(m.annotations?.solsPlinthes ?? {}).find((s) => s.occurrenceSol === occurrence || s.occurrencePlinthe === occurrence) ?? null;
}

/** Intacte : chaque groupe généré existe et garde sa signature (aucune modification à la main). */
export function solPlinthesIntacte(m: Modele, s: SolPlinthes): boolean {
  const ok = (o: Id | null, sig: string | null) => o === null || (!!m.racine.occurrences[o] && signatureGroupe(m, o) === sig);
  return ok(s.occurrenceSol, s.signatureSol) && ok(s.occurrencePlinthe, s.signaturePlinthe);
}

/** Régénère avec des valeurs changées (sans changement : relit le local). Refusé si modifiée à la main. */
export function modifierSolPlinthes(m: Modele, id: Id, changement: Partial<ParametresSolPlinthes> = {}): ResultatSolPlinthes {
  const s = m.annotations?.solsPlinthes?.[id];
  if (!s || !present(m, s)) return { ok: false, erreur: "absent" };
  if (!solPlinthesIntacte(m, s)) return { ok: false, erreur: "construction" };
  const p = { ...parametresDe(s), ...changement };
  // Tout vidé : l'entrée est retirée (vider un champ retire l'élément).
  if (p.sol === null && p.hauteur === null && p.epaisseur === null) return retirerSolPlinthes(m, id);
  return poserSolPlinthes(m, s.local, p);
}

/**
 * Retire le sol ou la plinthe seul (un pas d'historique à l'appelant) : son groupe est effacé, l'autre reste tel quel
 * (même modifié à la main) ; plus rien : l'entrée est retirée.
 */
export function retirerElementSolPlinthes(m: Modele, id: Id, element: "sol" | "plinthe"): ResultatSolPlinthes {
  const s = m.annotations?.solsPlinthes?.[id];
  if (!s) return { ok: false, erreur: "absent" };
  const occ = element === "sol" ? s.occurrenceSol : s.occurrencePlinthe;
  const autre = element === "sol" ? s.occurrencePlinthe : s.occurrenceSol;
  if (autre === null || !m.racine.occurrences[autre]) return retirerSolPlinthes(m, id);
  const sans = occ && m.racine.occurrences[occ] ? effacerEntites(m, [occ]).modele : m;
  const modele = modifierAnnotations(sans, (an) => {
    an.solsPlinthes[id] = element === "sol" ? { ...s, sol: null, occurrenceSol: null, signatureSol: null } : { ...s, hauteur: null, epaisseur: null, occurrencePlinthe: null, signaturePlinthe: null };
  }).modele;
  return { ok: true, modele, id };
}

/** Retire l'entrée et ses groupes (un pas d'historique à l'appelant). */
export function retirerSolPlinthes(m: Modele, id: Id): ResultatSolPlinthes {
  const s = m.annotations?.solsPlinthes?.[id];
  if (!s) return { ok: false, erreur: "absent" };
  const occs = [s.occurrenceSol, s.occurrencePlinthe].filter((o): o is Id => o !== null && !!m.racine.occurrences[o]);
  const sans = occs.length ? effacerEntites(m, occs).modele : m;
  const modele = modifierAnnotations(sans, (an) => {
    delete an.solsPlinthes[id];
  }).modele;
  return { ok: true, modele, id };
}

/**
 * Suivi (après chaque opération, dans le même pas) : entrée sans aucun groupe = oubliée ; local supprimé ou face
 * disparue = retirée ; empreinte changée = régénérée si intacte, retirée si elle ne tient plus. Un groupe effacé à la
 * main (l'autre restant) fige l'entrée. Rend le modèle tel quel si rien ne change.
 */
export function suivreSolsPlinthes(m: Modele): Modele {
  const table = m.annotations?.solsPlinthes;
  if (!table || Object.keys(table).length === 0) return m;
  let r = m;
  for (const id of Object.keys(table).sort()) {
    const s = r.annotations?.solsPlinthes?.[id];
    if (!s) continue;
    if (!present(r, s) || !r.annotations?.locaux?.[s.local] || !lireLocal(r, s.local)) {
      const x = retirerSolPlinthes(r, id);
      if (x.ok) r = x.modele;
      continue;
    }
    const k = calculSolPlinthes(r, s.local, s);
    if (k.ok && k.calcul.empreinte === s.empreinte) continue;
    if (!solPlinthesIntacte(r, s)) continue;
    const x = k.ok ? poserSolPlinthes(r, s.local, parametresDe(s)) : null;
    const y = x?.ok ? x : retirerSolPlinthes(r, id);
    if (y.ok) r = y.modele;
  }
  return r;
}

/** Point du plan dans la face (contour moins trous), règle pair-impair. */
function dansBoucles(x: number, y: number, boucles: readonly (readonly P2[])[]): boolean {
  let dedans = false;
  for (const b of boucles) {
    for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
      const a = b[i]!, c = b[j]!;
      if (a.y > y !== c.y > y && x < ((c.x - a.x) * (y - a.y)) / (c.y - a.y) + a.x) dedans = !dedans;
    }
  }
  return dedans;
}

/**
 * Local visé : celui dont le plan de sol est traversé par le rayon dans sa face (le plus proche de l'œil) ; sinon celui
 * qui contient le point inféré en plan, à son altitude (à `tolerance` près).
 */
export function localSousRayon(m: Modele, rayon: { readonly origine: Vec3; readonly direction: Vec3 } | null, point: Vec3 | null, tolerance = 0.05, facesVisibles?: ReadonlySet<Id>): Id | null {
  let meilleur: { id: Id; score: number } | null = null;
  for (const l of Object.values(m.annotations?.locaux ?? {})) {
    // Face du local masquée (ou hors de la géométrie visible) : le local ne peut pas être visé.
    if (facesVisibles && !facesVisibles.has(l.face)) continue;
    const lu = lireLocal(m, l.id);
    if (!lu) continue;
    let score: number | null = null;
    if (rayon && Math.abs(rayon.direction.z) > 1e-9) {
      const t = (lu.altitude - rayon.origine.z) / rayon.direction.z;
      if (t > 0 && dansBoucles(rayon.origine.x + rayon.direction.x * t, rayon.origine.y + rayon.direction.y * t, lu.boucles)) score = t;
    }
    if (score === null && point && Math.abs(point.z - lu.altitude) <= tolerance && dansBoucles(point.x, point.y, lu.boucles)) score = 1e9;
    if (score !== null && (!meilleur || score < meilleur.score)) meilleur = { id: l.id, score };
  }
  return meilleur?.id ?? null;
}

/** Entrée reçue (document, delta) : jamais crue sur parole. */
export function estSolPlinthes(id: Id, v: unknown): v is SolPlinthes {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const idOuNul = (x: unknown) => x === null || (typeof x === "string" && x !== "");
  const texteOuNul = (x: unknown) => x === null || typeof x === "string";
  const nombreOuNul = (x: unknown) => x === null || fini(x);
  return (
    d["id"] === id &&
    typeof d["local"] === "string" &&
    typeof d["empreinte"] === "string" &&
    idOuNul(d["occurrenceSol"]) &&
    texteOuNul(d["signatureSol"]) &&
    idOuNul(d["occurrencePlinthe"]) &&
    texteOuNul(d["signaturePlinthe"]) &&
    nombreOuNul(d["sol"]) &&
    nombreOuNul(d["hauteur"]) &&
    nombreOuNul(d["epaisseur"]) &&
    erreurParametresSolPlinthes(d as unknown as ParametresSolPlinthes) === null
  );
}
