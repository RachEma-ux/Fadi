/**
 * Graphe dérivé des locaux et des passages natifs de Planche. Il vaut pour la révision
 * du modèle et la géométrie visible utilisées à la construction.
 */
import { mursVisibles, traceBaie } from "./baies.js";
import { calculEscalier, dalleDArrivee, escalierIntact, escaliersDuModele, longueurVolee, niveauFini, profilVolee, tremiePercee } from "./escaliers.js";
import { type Id, type Modele } from "./geometrie-libre.js";
import { geometrieVisible, type FaceVisible, type OptionsGeometrieVisible } from "./inference.js";
import { locauxTries, mesurerLocal, solDuLocal } from "./locaux.js";
import { dalleIntacte, dallesDuModele } from "./dalles.js";
import { triangulerFace } from "./maillage.js";
import { murIntact, mursDuModele } from "./murs.js";
import { rayonFace, type ElementScene } from "./outils/selection.js";
import { HAUTEUR_YEUX } from "./plan-de-vol.js";
import { lireRampe, rampeIntacte, rampesDuModele } from "./rampes.js";
import { construireSolVisite, tracerGrilleSol, type FaceObstacle, type GrilleSol, type SolVisite } from "./sol-visite.js";
import { lireVoleesClassees, monteesClassees } from "./volees-classees.js";
import { modeleCompte } from "./variantes-vue.js";
import { EPS, TOL, add, len, scale, sub, type Vec3 } from "./vecteur.js";

type Triangle = readonly [Vec3, Vec3, Vec3];

export interface LocalVisite {
  readonly id: Id;
  readonly niveau: Id;
  readonly face: Id;
  readonly centre: Vec3;
  readonly hauteur: number;
  readonly triangles: readonly Triangle[];
}

/** Sol d'une dalle native où aucun local n'est saisi : cage d'escalier, embrasure, circulation non nommée. */
export interface DegagementVisite {
  readonly id: string;
  readonly niveau: Id;
  /** Dalle qui porte le sol. */
  readonly face: Id;
  readonly centre: Vec3;
  /** Pas de plafond déclaré : la hauteur est contrôlée le long du trajet, contre les faces réelles. */
  readonly hauteur: number;
}

export interface LiaisonVisite {
  readonly id: string;
  readonly source: Id;
  readonly de: Id;
  readonly vers: Id;
  /** « libre » : les deux sols se touchent, rien ne les sépare. */
  readonly genre: "baie" | "escalier" | "rampe" | "libre";
  readonly chemin: readonly Vec3[];
  readonly hauteur: number | null;
  /** Les franchissements d'étage suivent leur chemin attesté, hors du déplacement libre au sol. */
  readonly triangles: readonly Triangle[];
}

type MotifVisite =
  | "contour-indisponible" | "niveau-absent" | "hauteur-absente"
  | "baie-non-traversable" | "geometrie-indisponible" | "raccord-indisponible" | "raccord-ambigu";

export interface IndisponibiliteVisite {
  readonly source: Id;
  readonly genre: "local" | "baie" | "escalier" | "rampe";
  readonly motif: MotifVisite;
}

export interface GrapheVisite {
  readonly locaux: readonly LocalVisite[];
  readonly degagements: readonly DegagementVisite[];
  readonly liaisons: readonly LiaisonVisite[];
  readonly indisponibilites: readonly IndisponibiliteVisite[];
  contient(appui: string, point: Vec3): boolean;
  segmentPraticable(appuis: readonly string[], depart: Vec3, arrivee: Vec3): boolean;
  trajetLocal(id: Id, depart: Vec3, arrivee: Vec3): readonly Vec3[] | null;
  obstacle(depart: Vec3, arrivee: Vec3): Id | null;
  /** Sol entier de chaque étage, passages des baies compris : ce qu'une copie emporte pour marcher sans le modèle. */
  grilles(): readonly GrilleEtage[];
}

export interface GrilleEtage {
  readonly niveau: Id;
  readonly grille: GrilleSol;
}

const memeAltitude = (a: number, b: number): boolean => Math.abs(a - b) <= TOL;
const fini = (p: Vec3): boolean => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const milieu = (a: Vec3, b: Vec3): Vec3 => scale(add(a, b), 1 / 2);
const planter = (p: Vec3, z: number): Vec3 => ({ x: p.x, y: p.y, z });
const aireDouble = (a: Vec3, b: Vec3, p: Vec3): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

function triangulerSol(exterieur: readonly Vec3[], trous: readonly (readonly Vec3[])[]): Triangle[] {
  if (exterieur.length < 3 || [...exterieur, ...trous.flat()].some((p) => !fini(p))) return [];
  const indices = triangulerFace(exterieur, trous, undefined, { strict: true });
  const sommets = [...exterieur, ...trous.flat()];
  const triangles: Triangle[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = sommets[indices[i]!], b = sommets[indices[i + 1]!], c = sommets[indices[i + 2]!];
    if (a && b && c && aireDouble(a, b, c) !== 0) triangles.push([a, b, c]);
  }
  return triangles;
}

/** Intervalle couvert par un triangle horizontal le long du segment demandé. */
function intervalleDans(t: Triangle, depart: Vec3, arrivee: Vec3): [number, number] | null {
  if (!memeAltitude(t[0].z, depart.z) || !memeAltitude(t[0].z, arrivee.z)) return null;
  const sens = Math.sign(aireDouble(...t));
  if (!sens) return null;
  let debut = 0, fin = 1;
  for (let i = 0; i < 3; i++) {
    const a = t[i]!, b = t[(i + 1) % 3]!;
    // L'EPS de géométrie vaut en mètres. Le produit par la longueur de l'arête l'exprime en mètres carrés.
    const precision = EPS * Math.hypot(b.x - a.x, b.y - a.y);
    const x = sens * aireDouble(a, b, depart) + precision;
    const y = sens * aireDouble(a, b, arrivee) + precision;
    if (x < 0 && y < 0) return null;
    if (x < 0) debut = Math.max(debut, x / (x - y));
    if (y < 0) fin = Math.min(fin, x / (x - y));
    if (debut > fin) return null;
  }
  return [debut, fin];
}

const contient = (triangles: readonly Triangle[], p: Vec3): boolean =>
  fini(p) && triangles.some((t) => intervalleDans(t, p, p) !== null);

function intervallesCouverts(triangles: readonly Triangle[], depart: Vec3, arrivee: Vec3): [number, number][] {
  const intervalles = triangles.flatMap((t) => {
    const i = intervalleDans(t, depart, arrivee);
    return i ? [i] : [];
  }).sort(([a], [b]) => a - b);
  const unis: [number, number][] = [];
  for (const [debut, fin] of intervalles) {
    const dernier = unis.at(-1);
    if (dernier && debut <= dernier[1]) dernier[1] = Math.max(fin, dernier[1]);
    else unis.push([debut, fin]);
  }
  return unis;
}

/** Chaque appui doit toucher le précédent sur le segment, dans l'ordre du déplacement. */
function couvreSegment(appuis: readonly (readonly Triangle[])[], depart: Vec3, arrivee: Vec3): boolean {
  if (!appuis.length || !fini(depart) || !fini(arrivee)) return false;
  let atteints: [number, number][] = [[0, 0]];
  for (const triangles of appuis) {
    const suivants: [number, number][] = [];
    for (const [debut, fin] of intervallesCouverts(triangles, depart, arrivee)) {
      const premier = atteints.find(([a, b]) => a <= fin && b >= debut);
      if (premier) suivants.push([Math.max(premier[0], debut), fin]);
    }
    if (suivants.length === 0) return false;
    atteints = suivants;
  }
  return atteints.some(([, fin]) => fin === 1);
}

/** Marche entre triangles contigus du même sol. Les milieux d'arêtes traversées restent sur le sol. */
function cheminLocal(triangles: readonly Triangle[], depart: Vec3, arrivee: Vec3): readonly Vec3[] | null {
  if (!contient(triangles, depart) || !contient(triangles, arrivee)) return null;
  if (couvreSegment([triangles], depart, arrivee)) return [depart, arrivee];
  const cibles = new Set(triangles.filter((t) => contient([t], arrivee)));
  const file = triangles.filter((t) => contient([t], depart));
  const liens = new Map<Triangle, { avant: Triangle; point: Vec3 } | null>(file.map((t) => [t, null] as const));
  // Les triangles issus de triangulerFace partagent les objets sommets de la face d'origine.
  const parSommet = new Map<Vec3, Triangle[]>();
  for (const t of triangles) for (const p of t) {
    const voisins = parSommet.get(p);
    if (voisins) voisins.push(t);
    else parSommet.set(p, [t]);
  }
  for (let i = 0; i < file.length; i++) {
    let t = file[i]!;
    if (cibles.has(t)) {
      const points = [arrivee];
      let lien = liens.get(t);
      while (lien) {
        points.push(lien.point);
        t = lien.avant;
        lien = liens.get(t);
      }
      return [depart, ...points.reverse()];
    }
    for (let j = 0; j < 3; j++) {
      const a = t[j]!, b = t[(j + 1) % 3]!;
      for (const autre of parSommet.get(a) ?? []) {
        if (liens.has(autre) || !autre.includes(b)) continue;
        liens.set(autre, { avant: t, point: milieu(a, b) });
        file.push(autre);
      }
    }
  }
  return null;
}

function escaliersAttestes(m: Modele, visibles: ReadonlySet<Id>, refuser: (source: Id, genre: IndisponibiliteVisite["genre"], motif: MotifVisite) => void) {
  return escaliersDuModele(m).flatMap((e) => {
    const calcul = calculEscalier(m, e);
    const longueur = longueurVolee(e);
    const z0 = niveauFini(m.annotations?.niveaux?.[e.depart]), z1 = niveauFini(m.annotations?.niveaux?.[e.arrivee]);
    if (!calcul || z0 === null || z1 === null) {
      refuser(e.id, "escalier", "raccord-indisponible");
      return [];
    }
    const profil = profilVolee(longueur, calcul.hauteur, e.contremarches, e.paillasse);
    if (!visibles.has(e.occurrence) || !escalierIntact(m, e) || !profil) {
      refuser(e.id, "escalier", "geometrie-indisponible");
      return [];
    }
    const d = dalleDArrivee(m, e);
    if (d && !tremiePercee(d, e)) {
      refuser(e.id, "escalier", "raccord-indisponible");
      return [];
    }
    // Le profil natif se termine par les deux points de sous-face, hors de la circulation.
    const chemin = profil.slice(0, -2).map(({ s, z }) =>
      planter(milieuSurSegment(e.a, e.b, s / longueur), z0 + z));
    chemin.push(planter(e.b, z1));
    return [{ source: e.id, genre: "escalier" as const, depart: e.depart, arrivee: e.arrivee, chemin }];
  });
}

function milieuSurSegment(a: Vec3, b: Vec3, fraction: number): Vec3 {
  return add(a, scale(sub(b, a), fraction));
}

function rampesAttestees(m: Modele, visibles: ReadonlySet<Id>, refuser: (source: Id, genre: IndisponibiliteVisite["genre"], motif: MotifVisite) => void) {
  return rampesDuModele(m).flatMap((r) => {
    const calcul = lireRampe(m, r);
    if (!calcul) {
      refuser(r.id, "rampe", "raccord-indisponible");
      return [];
    }
    if (!visibles.has(r.occurrence) || !rampeIntacte(m, r)) {
      refuser(r.id, "rampe", "geometrie-indisponible");
      return [];
    }
    const premier = calcul.morceaux[0];
    if (!premier || calcul.morceaux.some((t, i, a) => i > 0 && len(sub(t.debut, a[i - 1]!.fin)) > TOL)) {
      refuser(r.id, "rampe", "raccord-indisponible");
      return [];
    }
    return [{ source: r.id, genre: "rampe" as const, depart: r.depart, arrivee: r.arrivee,
      chemin: [premier.debut, ...calcul.morceaux.map((t) => t.fin)] }];
  });
}

interface SolNiveau {
  readonly niveau: Id;
  /** Dalle qui porte les dégagements ; absente, seuls les locaux font le sol. */
  readonly dalle: Id | null;
  readonly sol: SolVisite;
  readonly entiere: () => GrilleSol | null;
}

/** Sol libre de chaque niveau qui porte un local : ses locaux et les dalles natives intactes à son altitude. */
function solsDesNiveaux(m: Modele, locaux: readonly LocalVisite[], liaisons: readonly LiaisonVisite[], faces: readonly FaceVisible[], hauteurOeil: number): SolNiveau[] {
  const altitudes = new Map<Id, Set<number>>();
  for (const l of locaux) altitudes.set(l.niveau, (altitudes.get(l.niveau) ?? new Set()).add(l.triangles[0]![0].z));
  const affichees = new Set(faces.flatMap((f) => f.cheminOccurrence?.slice(0, 1) ?? []));
  const dalles = dallesDuModele(m).filter((d) => affichees.has(d.occurrence) && dalleIntacte(m, d));
  const obstacles = [...faces, ...fenetresFermees(m, faces)];
  const deja: number[] = [];
  return [...altitudes].flatMap(([niveau, zs]) => [...zs].flatMap((z) => {
    if (deja.some((x) => memeAltitude(x, z))) return [];
    deja.push(z);
    const brute = m.annotations?.niveaux?.[niveau]?.altitude;
    const siennes = dalles.filter((d) => memeAltitude(d.contour[0]!.z, z) || (brute !== undefined && memeAltitude(d.contour[0]!.z, brute)));
    const surfaces = [
      ...siennes.map((d) => ({ local: null, boucles: [d.contour, ...d.tremies] })),
      ...locaux.filter((l) => memeAltitude(l.triangles[0]![0].z, z)).map((l) => {
        const { exterieur, trous } = solDuLocal(m, m.annotations!.locaux![l.id]!)!;
        return { local: l.id, boucles: [exterieur, ...trous] };
      }),
    ];
    const baies = liaisons.filter((l) => l.genre === "baie" && memeAltitude(l.chemin[0]!.z, z)).flatMap((l) => l.triangles);
    const sol = construireSolVisite(z, hauteurOeil, surfaces, obstacles, baies);
    const entiere = () => tracerGrilleSol(z, hauteurOeil, [...surfaces, ...baies.map((b) => ({ local: null, boucles: [b] }))], obstacles);
    return sol ? [{ niveau, dalle: siennes[0]?.id ?? null, sol, entiere }] : [];
  }));
}

/**
 * Une fenêtre arrête le visiteur sur toute sa hauteur, même de plain-pied : son ouverture n'a pas toujours de face dans le
 * dessin. Une face verticale, dans l'axe du mur, la remplace dans le calcul du sol libre.
 */
function fenetresFermees(m: Modele, faces: readonly FaceVisible[]): FaceObstacle[] {
  const affichees = new Set(faces.flatMap((f) => f.cheminOccurrence?.slice(0, 1) ?? []));
  return mursDuModele(m).filter((w) => affichees.has(w.occurrence)).flatMap((w) => (w.baies ?? []).flatMap((b) => {
    const trou = b.genre === "fenetre" ? traceBaie(m, w, b)?.trou : undefined;
    if (trou?.length !== 4 || !trou.every(fini)) return [];
    const a = milieu(trou[0]!, trou[3]!), c = milieu(trou[1]!, trou[2]!), l = len(sub(c, a));
    if (l <= EPS) return [];
    const haut = a.z + b.hauteur;
    return [{ exterieur: [a, c, planter(c, haut), planter(a, haut)], trous: [], normale: { x: (c.y - a.y) / l, y: (a.x - c.x) / l, z: 0 } }];
  }));
}

const indexFace = (locaux: readonly LocalVisite[], id: string): Id => locaux.find((l) => l.id === id)?.face ?? id;

interface Traverse {
  readonly sol: number;
  readonly entree: Vec3;
  readonly sortie: Vec3;
}

/** Le sol libre passe d'un côté à l'autre de la baie, au milieu de l'ouverture. */
function traverseLibre(s: SolVisite, { entree, sortie }: Traverse): boolean {
  const axe = sub(sortie, entree), l = len(axe);
  if (l <= EPS) return false;
  // Une épaisseur de mur au-delà de chaque face : le visiteur est vraiment passé.
  const avant = sub(entree, axe), apres = add(sortie, axe);
  return s.morceau(avant) !== null && s.morceau(apres) !== null && s.segmentLibre(avant, apres);
}

/** Dérive les locaux, les traversées et les motifs de refus (base et variante active) sans modifier le modèle. */
export function construireGrapheVisite(m: Modele, options?: OptionsGeometrieVisible & { readonly hauteurOeil?: number }): GrapheVisite {
  m = modeleCompte(m);
  const geo = geometrieVisible(m, { ...options, avecCheminsOccurrences: true });
  const hauteurOeil = options?.hauteurOeil ?? HAUTEUR_YEUX;
  const facesRacine = new Set(geo.faces.filter((f) => !f.dansObjet).map((f) => f.id));
  const facesObjets = new Set(geo.faces.filter((f) => f.dansObjet).map((f) => f.id));
  const indisponibilites: IndisponibiliteVisite[] = [];
  const refuser = (source: Id, genre: IndisponibiliteVisite["genre"], motif: MotifVisite): void => {
    indisponibilites.push({ source, genre, motif });
  };
  const faces = geo.faces.map((f) => {
    const face: Extract<ElementScene, { genre: "face" }> =
      { genre: "face", id: f.id, exterieur: f.exterieur, trous: f.trous, normale: f.normale, chemin: [] };
    const bornes = f.exterieur.reduce((b, p) => ({
      minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x),
      minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y),
      minZ: Math.min(b.minZ, p.z), maxZ: Math.max(b.maxZ, p.z),
    }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity });
    return { face, bornes };
  });
  const premierObstacle = (depart: Vec3, arrivee: Vec3): { readonly id: Id; readonly distance: number } | null => {
    const direction = sub(arrivee, depart);
    const distance = len(direction);
    if (!Number.isFinite(distance) || distance <= EPS) return null;
    let premier: Id | null = null;
    let plusProche = distance;
    const [minX, maxX] = [Math.min(depart.x, arrivee.x), Math.max(depart.x, arrivee.x)];
    const [minY, maxY] = [Math.min(depart.y, arrivee.y), Math.max(depart.y, arrivee.y)];
    const [minZ, maxZ] = [Math.min(depart.z, arrivee.z), Math.max(depart.z, arrivee.z)];
    for (const { face, bornes: b } of faces) {
      if (maxX < b.minX || minX > b.maxX || maxY < b.minY || minY > b.maxY || maxZ < b.minZ || minZ > b.maxZ) continue;
      const t = rayonFace({ origine: depart, direction }, face);
      // Une face sous les pieds, à l'arrondi près, ne barre pas le passage.
      if (t !== null && t > TOL && t <= plusProche) {
        plusProche = t;
        premier = face.id;
      }
    }
    return premier === null ? null : { id: premier, distance: plusProche };
  };
  const obstacle = (depart: Vec3, arrivee: Vec3): Id | null => premierObstacle(depart, arrivee)?.id ?? null;
  // Le plafond d'un local peut appartenir à un objet (dalle d'une toiture) : la mesure du local ne lit que la racine.
  const plafondVu = Math.max(0, ...faces.map((f) => f.bornes.maxZ)) + 1;
  const hauteurSousObstacle = (centre: Vec3): number | null => {
    const depart = planter(centre, centre.z + TOL);
    const touche = plafondVu > depart.z ? premierObstacle(depart, planter(centre, plafondVu)) : null;
    return touche ? touche.distance + TOL : null;
  };
  const locaux: LocalVisite[] = [];
  const liaisons: LiaisonVisite[] = [];
  const appuis = new Map<string, readonly Triangle[]>();

  for (const local of locauxTries(m)) {
    const mesure = mesurerLocal(m, local);
    const sol = solDuLocal(m, local);
    const visible = local.ifc?.support ? facesObjets.has(local.face) : facesRacine.has(local.face);
    if (mesure.etat !== "ferme" || !sol || !visible || mesure.centre === null) {
      refuser(local.id, "local", "contour-indisponible");
      continue;
    }
    if (!mesure.niveau) {
      refuser(local.id, "local", "niveau-absent");
      continue;
    }
    const hauteur = mesure.hauteurLibre ?? mesure.hauteur ?? hauteurSousObstacle(mesure.centre);
    if (hauteur === null || !Number.isFinite(hauteur) || hauteur <= 0) {
      refuser(local.id, "local", "hauteur-absente");
      continue;
    }
    const { exterieur, trous } = sol;
    const altitude = niveauFini(mesure.niveau) ?? mesure.centre.z;
    const projeter = (boucle: readonly Vec3[]) => boucle.map((p) => planter(p, altitude));
    const triangles = triangulerSol(projeter(exterieur), trous.map(projeter));
    const premier = triangles[0];
    if (!premier) {
      refuser(local.id, "local", "contour-indisponible");
      continue;
    }
    const centreMesure = planter(mesure.centre, altitude);
    const centre = contient(triangles, centreMesure)
      ? centreMesure : scale(add(add(premier[0], premier[1]), premier[2]), 1 / 3);
    locaux.push({ id: local.id, niveau: mesure.niveau.id, face: local.face, centre, hauteur, triangles });
    appuis.set(local.id, triangles);
  }

  const localRaccorde = (p: Vec3, niveau?: Id): LocalVisite | null => {
    const candidats = locaux.filter((l) => (niveau === undefined || l.niveau === niveau) && contient(l.triangles, p));
    return candidats.length === 1 ? candidats[0]! : null;
  };
  const ajouter = (liaison: LiaisonVisite) => {
    liaisons.push(liaison);
    if (liaison.triangles.length) appuis.set(liaison.id, liaison.triangles);
  };
  const traverses = new Map<Id, Traverse>();
  const mursReleves = mursVisibles(m, geo);
  for (const w of mursDuModele(m)) {
    const intact = mursReleves.has(w.id) && murIntact(m, w);
    for (const b of w.baies ?? []) {
      if (b.genre === "fenetre" || b.allege !== 0 || !Number.isFinite(b.hauteur) || b.hauteur <= 0) {
        refuser(b.id, "baie", "baie-non-traversable");
        continue;
      }
      const trace = intact ? traceBaie(m, w, b) : null;
      if (!trace || trace.trou.length !== 4 || !trace.trou.every(fini)) {
        refuser(b.id, "baie", "geometrie-indisponible");
        continue;
      }
      const [a, c, d, e] = trace.trou;
      const niveau = m.racine.occurrences[w.occurrence]?.niveau;
      // Le passage se fait au sol fini des locaux voisins : la baie, tracée au pied du mur, doit l'encadrer
      // (pied au plus au sol fini, dégagement positif au-dessus) — revue Codex #839.
      const pied = a!.z;
      // Un mur sans niveau (posé sans niveau de travail, ou ancien) voit les locaux de tous les niveaux superposés : seul
      // compte celui dont la baie encadre le sol fini, la règle appliquée plus bas ; le mur n'est jamais rattaché ici (B8.4d).
      const encadre = (l: LocalVisite): boolean => {
        const z = l.triangles[0]![0].z;
        return pied <= z + TOL && pied + b.hauteur - z > TOL;
      };
      // Plusieurs locaux superposés sous un côté et pas exactement un qui encadre la baie : non évalué, jamais de choix
      // par défaut (visa du 21.12.2026).
      let ambigu = false;
      const surLocal = (p: Vec3): LocalVisite | null => {
        const sous = locaux.filter((l) => (niveau === undefined || l.niveau === niveau)
          && contient(l.triangles, planter(p, l.triangles[0]![0].z)));
        const candidats = niveau === undefined && sous.length > 1 ? sous.filter(encadre) : sous;
        if (niveau === undefined && sous.length > 1 && candidats.length !== 1) ambigu = true;
        return candidats.length === 1 ? candidats[0]! : null;
      };
      const de = surLocal(milieu(a!, c!)), vers = surLocal(milieu(d!, e!));
      if (ambigu) {
        refuser(b.id, "baie", "raccord-ambigu");
        continue;
      }
      const sol = de?.triangles[0]![0].z;
      const degagement = sol === undefined ? 0 : pied + b.hauteur - sol;
      const raccordable = !!de && !!vers && de.id !== vers.id && de.niveau === vers.niveau && sol !== undefined
        && memeAltitude(vers.triangles[0]![0].z, sol) && pied <= sol + TOL && degagement > TOL;
      const triangles = raccordable ? triangulerSol(trace.trou.map((p) => planter(p, sol!)), []) : [];
      if (!raccordable || !triangles.length) {
        const brute = niveau === undefined ? undefined : m.annotations?.niveaux?.[niveau];
        const z = niveauFini(brute) ?? brute?.altitude ?? pied;
        if (pied <= z + TOL && pied + b.hauteur - z > hauteurOeil) {
          traverses.set(b.id, { sol: z, entree: planter(milieu(a!, c!), z), sortie: planter(milieu(d!, e!), z) });
        }
        refuser(b.id, "baie", "raccord-indisponible");
        continue;
      }
      const entree = planter(milieu(a!, c!), sol!), sortie = planter(milieu(d!, e!), sol!);
      ajouter({ id: "baie:" + w.id + ":" + b.id, source: b.id, genre: "baie", de: de!.id, vers: vers!.id,
        chemin: [entree, sortie], hauteur: degagement, triangles });
    }
  }

  // L'occurrence porte la preuve native. Une pièce masquée, effacée ou retouchée n'est pas un raccord.
  const facesVisibles = new Set(geo.faces.map((f) => f.id));
  const visibles = new Set(Object.values(m.racine.occurrences).flatMap((o) => {
    const d = m.definitions[o.definition];
    return !o.masquee && d && Object.keys(d.contenu.faces).some((id) => facesVisibles.has(id)) ? [o.id] : [];
  }));
  for (const e of Object.values(m.annotations?.escaliersV2 ?? {})) {
    // Une pose d'étude V2 décrit des volées, mais aucune liaison praticable vers des locaux n'est attestée.
    refuser(e.id, "escalier", "raccord-indisponible");
  }
  for (const r of [...escaliersAttestes(m, visibles, refuser), ...rampesAttestees(m, visibles, refuser)]) {
    const a = r.chemin[0], b = r.chemin.at(-1);
    const de = a && localRaccorde(a, r.depart), vers = b && localRaccorde(b, r.arrivee);
    if (!de || !vers || de.id === vers.id || r.chemin.some((p) => !fini(p))) {
      refuser(r.source, r.genre, "raccord-indisponible");
      continue;
    }
    ajouter({ id: r.genre + ":" + r.source, source: r.source, genre: r.genre, de: de.id, vers: vers.id,
      chemin: r.chemin, hauteur: null, triangles: [] });
  }

  const sols = solsDesNiveaux(m, locaux, liaisons, geo.faces, hauteurOeil);
  const degagements: DegagementVisite[] = [];
  /** Un local garde son identifiant ; un morceau de dalle sans local devient un dégagement à la première liaison. */
  const appuiDuMorceau = (s: SolNiveau, rang: number, point: Vec3): string => {
    const morceau = s.sol.morceaux[rang]!;
    if (morceau.local !== null) return morceau.local;
    const id = "sol:" + s.niveau + ":" + rang;
    if (!degagements.some((d) => d.id === id)) {
      degagements.push({ id, niveau: s.niveau, face: s.dalle!, centre: point, hauteur: Number.MAX_VALUE });
    }
    return id;
  };
  const piedsDeVolee = new Set<string>();
  const classees = lireVoleesClassees(m, geo.faces);
  const montees = monteesClassees(classees.volees, classees.paliers);
  const raccordees = new Set<Id>();
  for (const montee of montees) {
    const premiere = montee.volees[0]!, derniere = montee.volees.at(-1)!;
    const rejoindre = (p: Vec3, marche: number) => {
      for (const s of sols) {
        if (Math.abs(s.sol.altitude - p.z) >= marche / 2) continue;
        const l = s.sol.pointLibre(p, len(sub(planter(montee.volees[0]!.marches[1]!, 0), planter(montee.volees[0]!.marches[0]!, 0))));
        if (l) piedsDeVolee.add(s.niveau + ":" + l.morceau);
        if (l) return { point: l.point, appui: appuiDuMorceau(s, l.morceau, l.point) };
      }
      return null;
    };
    const depart = rejoindre(premiere.pied, premiere.marche), arrivee = rejoindre(derniere.tete, derniere.marche);
    if (!depart || !arrivee) continue;
    for (const v of montee.volees) raccordees.add(v.occurrence);
    liaisons.push({ id: "volees:" + montee.volees.map((v) => v.occurrence).join("+"), source: premiere.occurrence, genre: "escalier",
      de: depart.appui, vers: arrivee.appui, chemin: [depart.point, ...montee.chemin.slice(1, -1), arrivee.point], hauteur: null, triangles: [] });
  }
  for (const s of sols) for (const c of s.sol.contacts) {
    // Un bout de dalle qui ne touche qu'un seul sol ne mène nulle part ; sauf s'il porte un escalier.
    const culDeSac = [c.de, c.vers].some((rang) => s.sol.morceaux[rang]!.local === null
      && s.sol.contacts.filter((x) => x.de === rang || x.vers === rang).length === 1 && !piedsDeVolee.has(s.niveau + ":" + rang));
    if (culDeSac) continue;
    const de = appuiDuMorceau(s, c.de, c.a), vers = appuiDuMorceau(s, c.vers, c.b);
    liaisons.push({ id: "libre:" + s.niveau + ":" + c.de + ":" + c.vers, source: s.dalle ?? indexFace(locaux, de), genre: "libre", de, vers,
      chemin: [c.a, c.b], hauteur: null, triangles: [] });
  }

  for (const id of classees.illisibles) refuser(id, "escalier", "geometrie-indisponible");
  for (const v of classees.volees) if (!raccordees.has(v.occurrence)) refuser(v.occurrence, "escalier", "raccord-indisponible");

  const solDe = (z: number): readonly SolVisite[] => sols.filter((s) => memeAltitude(s.sol.altitude, z)).map((s) => s.sol);
  // Une porte refusée faute de deux locaux à son contact est praticable si le sol libre la traverse.
  const restantes = indisponibilites.filter((x) => {
    const t = traverses.get(x.source);
    return !(x.genre === "baie" && x.motif === "raccord-indisponible" && t && solDe(t.sol).some((s) => traverseLibre(s, t)));
  });

  const indexLocaux = new Map(locaux.map((l) => [l.id, l]));
  // Le centre d'un local peut tomber dans un poteau, un meuble ou une gaine : la visite part du point libre le plus proche.
  const poses = locaux.map((l) => {
    for (const s of solDe(l.centre.z)) {
      const sien = s.morceaux.filter((x) => x.local === l.id).sort((a, b) => b.taille - a.taille)[0];
      if (!sien || s.morceau(l.centre) === sien.rang) continue;
      const libre = s.pointLibre(l.centre, Infinity, sien.rang);
      if (libre) return { ...l, centre: libre.point };
    }
    return l;
  });
  const estLibre = (id: string): boolean => id.startsWith("sol:") || id.startsWith("libre:");
  const contientAppui = (appui: string, point: Vec3): boolean => {
    const d = degagements.find((x) => x.id === appui);
    if (!d) {
      return contient(appuis.get(appui) ?? [], point) || solDe(point.z).some((s) => {
        const rang = s.morceau(point);
        return rang !== null && s.morceaux[rang]!.local === appui;
      });
    }
    const rang = Number(appui.slice(appui.lastIndexOf(":") + 1));
    return sols.some((s) => s.niveau === d.niveau && memeAltitude(s.sol.altitude, point.z) && s.sol.morceau(point) === rang);
  };
  return {
    locaux: poses, degagements, liaisons, indisponibilites: restantes,
    contient: contientAppui,
    segmentPraticable: (ids, depart, arrivee) => {
      if (!ids.some(estLibre)) return couvreSegment(ids.map((id) => appuis.get(id) ?? []), depart, arrivee);
      return memeAltitude(depart.z, arrivee.z) && contientAppui(ids[0]!, depart) && contientAppui(ids.at(-1)!, arrivee)
        && solDe(depart.z).some((s) => s.segmentLibre(depart, arrivee));
    },
    trajetLocal: (id, depart, arrivee) => {
      const direct = estLibre(id) ? null : cheminLocal(indexLocaux.get(id)?.triangles ?? [], depart, arrivee);
      const grilles = solDe(depart.z);
      if (direct && (!grilles.length || grilles.some((s) => direct.every((p, i) => i === 0 || s.segmentLibre(direct[i - 1]!, p))))) return direct;
      if (!memeAltitude(depart.z, arrivee.z)) return null;
      for (const s of grilles) {
        const detour = s.trajet(depart, arrivee);
        if (detour) return detour;
      }
      return direct;
    },
    obstacle,
    grilles: () => sols.flatMap((s) => { const grille = s.entiere(); return grille ? [{ niveau: s.niveau, grille }] : []; }),
  };
}
