/** F11.5 : recherche transitoire de vides bornés entre murs natifs, sans créer de fermeture. */
import { type AnneauPlan as Anneau, EPS_RACCORD_MURS as EPS, LIMITE_SOMMETS_MURS as LIMITE_SOMMETS, airePlan as aire, aireSigneePlan as aireSignee, empriseMur, mursVisibles, pointSurSegment as surSegment, recentrer, unirScelle, versPlan as xy, videsEntreMurs, videsSurs } from "./contour-murs.js";
import { type Id, type Modele, modifierAnnotations, remplacerFaces } from "./geometrie-libre.js";
import { creerLocal, locauxTries, numeroSuivant, solDuLocal } from "./locaux.js";
import { geometrieMurIntacte } from "./murs.js";
import type { AdaptateurPlans, PointPlan, PolygonePlan } from "./outils/machine.js";
import { entitesCachees, varianteActive, varianteDe } from "./variantes.js";

const AIRE_MIN = EPS * EPS;
const EPS_NIVEAU_LOCAL = 1e-3; // Même seuil que mesurerLocal.
export type RefusRechercheLocaux = "niveau" | "altitude" | "mur" | "limite" | "perime" | "selection";

export interface CandidatLocal extends PolygonePlan {
  readonly id: string;
  readonly surface: number;
  /** Variantes qui ont déjà leur pièce à cette place : elles ne verront pas celle de la base en double. */
  readonly variantes: readonly Id[];
}
export interface RechercheLocaux {
  readonly source: Modele;
  readonly niveau: Id;
  readonly altitude: number;
  readonly murs: readonly PolygonePlan[];
  readonly ouvertures: readonly PointPlan[];
  /** Endroits où des murs en biais ne séparent pas sûrement deux pièces : aucune surface n'y est proposée. */
  readonly douteux: readonly PointPlan[];
  readonly candidats: readonly CandidatLocal[];
  /** Murs du niveau, vus, dont le pied est à une autre hauteur : écartés, et dits. */
  readonly autreHauteur: number;
}

const erreur = (motif: RefusRechercheLocaux) => ({ ok: false as const, motif });

export function rechercherLocaux(m: Modele, niveau: Id, plans: Pick<AdaptateurPlans, "union">): { ok: true; recherche: RechercheLocaux } | ReturnType<typeof erreur> {
  const n = m.annotations?.niveaux?.[niveau];
  if (!n) return erreur("niveau");
  // mesurerLocal attribue par altitude : ne jamais annoncer le mauvais niveau.
  if (Object.values(m.annotations?.niveaux ?? {}).some((autre) => autre.id !== niveau && Math.abs(autre.altitude - n.altitude) <= EPS_NIVEAU_LOCAL)) return erreur("altitude");
  // L'empreinte native représente le pied du mur, pas une section horizontale à une autre hauteur.
  // Un rattachement d'occurrence ne déplace pas son axe : exiger aussi que son pied soit à la cote recherchée.
  // Un mur ou un local d'une autre variante, ou masqué par la variante vue, n'est pas dans le dessin lu : il ne compte pas.
  const cachees = entitesCachees(m);
  const vus = mursVisibles(m).filter((w) => m.racine.occurrences[w.occurrence]?.niveau === niveau);
  const ws = vus.filter((w) => w.axe.length >= 2 && w.axe.every((p) => Math.abs(p.z - n.altitude) <= EPS_NIVEAU_LOCAL));
  if (ws.reduce((s, w) => s + w.axe.length, 0) > LIMITE_SOMMETS) return erreur("limite");
  if (ws.some((w) => !geometrieMurIntacte(m, w))) return erreur("mur");

  const points = ws.map((w) => w.axe.map(xy));
  const ouvertures: PointPlan[] = [];
  const empreintes: PolygonePlan[] = [];
  for (const [i, w] of ws.entries()) {
    const e = empriseMur(w, ws);
    if (!e.resolue) return erreur("mur");
    empreintes.push(...e.polygones);
    if (w.ferme) continue;
    const a = points[i]!;
    // Aucune projection de raccord ni recherche de « fermeture la plus proche ». Un bout libre est localisé tel quel.
    for (const [j, p] of [[0, a[0]!], [a.length - 2, a[a.length - 1]!]] as const) {
      const touche = points.some((q, k) => {
        const nb = q.length - (ws[k]?.ferme ? 0 : 1);
        return q.some((s, l) => l < nb && (k !== i || l !== j) && Math.abs(w.axe[0]!.z - ws[k]!.axe[0]!.z) <= EPS && surSegment(p, s, q[(l + 1) % q.length]!));
      });
      if (!touche && !ouvertures.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= EPS)) ouvertures.push(p);
    }
  }

  const { murs, vides, douteux } = empreintes.some(enBiais) ? reunirBiais(empreintes, plans) : reunirDroits(empreintes, plans);

  const poses = locauxTries(m).flatMap((l) => {
    // Un local importé a son sol hors des faces dessinées : il compte comme les autres.
    const p = solDuLocal(m, l);
    if (!p) return [];
    if (!p.exterieur.every((v) => Math.abs(v.z - n.altitude) <= EPS_NIVEAU_LOCAL)) return [];
    return [{ exterieur: p.exterieur.map(xy), trous: p.trous.map((t) => t.map(xy)), face: l.face }];
  });
  const recouvre = (v: PolygonePlan, d: PolygonePlan) => aire(v) + aire(d) - plans.union([v, d]).reduce((s, p) => s + aire(p), 0) > AIRE_MIN;
  const declares = poses.filter((d) => !cachees.has(d.face)), ailleurs = varianteActive(m) ? [] : poses.filter((d) => cachees.has(d.face));
  const min = (v: PolygonePlan, i: 0 | 1) => v.exterieur.reduce((a, p) => Math.min(a, p[i]), Infinity);
  const candidats = vides
    .map((v) => ({ ...v, surface: aire(v) }))
    .filter((v) => v.surface > AIRE_MIN && !declares.some((d) => recouvre(v, d)))
    .sort((a, b) => min(a, 0) - min(b, 0) || min(a, 1) - min(b, 1) || a.surface - b.surface)
    .map((v, i) => ({ ...v, id: String(i + 1), variantes: [...new Set(ailleurs.filter((d) => recouvre(v, d)).flatMap((d) => varianteDe(m, d.face)?.id ?? []))] }));
  return { ok: true, recherche: { source: m, niveau, altitude: n.altitude, murs, ouvertures, douteux, candidats, autreHauteur: vus.length - ws.length } };
}

function reunirDroits(empreintes: readonly PolygonePlan[], plans: Pick<AdaptateurPlans, "union">) {
  const murs = empreintes.length ? plans.union(empreintes) : [];
  return { murs, vides: videsEntreMurs(murs), douteux: [] as readonly PointPlan[] };
}

const enBiais = (q: PolygonePlan): boolean => [q.exterieur, ...q.trous].some((c) => c.some((a, i) => {
  const b = c[(i + 1) % c.length]!;
  return Math.abs(a[0] - b[0]) > 1e-9 && Math.abs(a[1] - b[1]) > 1e-9;
}));

/** (X-388) Murs en biais : union scellée et calculée près de l'origine, comme pour la dalle posée entre des murs. */
function reunirBiais(empreintes: readonly PolygonePlan[], plans: Pick<AdaptateurPlans, "union">) {
  const [x, y] = empreintes[0]!.exterieur[0]!, o = { x, y };
  const proches = empreintes.map((q) => recentrer(q, o, -1));
  const unis = unirScelle(plans, proches);
  const { vides, douteux } = videsSurs(plans, unis, proches);
  return { murs: unis.map((q) => recentrer(q, o, 1)), vides: vides.map((v) => recentrer(v, o, 1)), douteux: douteux.map(([a, b]): PointPlan => [a + x, b + y]) };
}

export function creerLocauxTrouves(m: Modele, recherche: RechercheLocaux, choix: ReadonlySet<string>, nom: (numero: string) => string): { ok: true; modele: Modele; locaux: Id[] } | ReturnType<typeof erreur> {
  if (m !== recherche.source) return erreur("perime");
  const selection = recherche.candidats.filter((c) => choix.has(c.id));
  if (!selection.length || selection.length !== choix.size) return erreur("selection");
  let modele = m;
  const locaux: Id[] = [];
  for (const p of selection) {
    const boucle = (c: Anneau, positive: boolean) => ((aireSignee(c) > 0) === positive ? c : [...c].reverse())
      .map(([x, y]) => ({ x, y, z: recherche.altitude }));
    const avant = modele;
    const face = remplacerFaces(avant, [], [{ boucles: [boucle(p.exterieur, true), ...p.trous.map((c) => boucle(c, false))], normale: { x: 0, y: 0, z: 1 } }], []);
    const nouvelles = Object.keys(face.modele.racine.faces).filter((id) => avant.racine.faces[id] === undefined);
    if (nouvelles.length !== 1) return erreur("selection");
    const numero = numeroSuivant(face.modele);
    const r = creerLocal(face.modele, nouvelles[0]!, { numero, nom: nom(numero) });
    if (!r.ok) return erreur("selection");
    modele = r.modele;
    locaux.push(r.id);
    if (p.variantes.length) {
      modele = modifierAnnotations(modele, (a) => {
        for (const id of p.variantes) { const v = a.variantes[id]!; a.variantes[id] = { ...v, masques: [...v.masques, nouvelles[0]!] }; }
      }).modele;
    }
  }
  return { ok: true, modele, locaux };
}
