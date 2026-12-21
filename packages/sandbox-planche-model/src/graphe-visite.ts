/**
 * Graphe dérivé des locaux et des passages natifs de Planche. Il vaut pour la révision
 * du modèle et la géométrie visible utilisées à la construction.
 */
import { mursVisibles, traceBaie } from "./baies.js";
import { calculEscalier, dalleDArrivee, escalierIntact, escaliersDuModele, longueurVolee, niveauFini, profilVolee, tremiePercee } from "./escaliers.js";
import { positionsFace, type Id, type Modele } from "./geometrie-libre.js";
import { geometrieVisible, type OptionsGeometrieVisible } from "./inference.js";
import { locauxTries, memoireMesuresLocaux, mesurerLocal } from "./locaux.js";
import { triangulerFace } from "./maillage.js";
import { murIntact, mursDuModele } from "./murs.js";
import { rayonFace, type ElementScene } from "./outils/selection.js";
import { lireRampe, rampeIntacte, rampesDuModele } from "./rampes.js";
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

export interface LiaisonVisite {
  readonly id: string;
  readonly source: Id;
  readonly de: Id;
  readonly vers: Id;
  readonly genre: "baie" | "escalier" | "rampe";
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
  readonly genre: "local" | LiaisonVisite["genre"];
  readonly motif: MotifVisite;
}

export interface GrapheVisite {
  readonly locaux: readonly LocalVisite[];
  readonly liaisons: readonly LiaisonVisite[];
  readonly indisponibilites: readonly IndisponibiliteVisite[];
  contient(appui: string, point: Vec3): boolean;
  segmentPraticable(appuis: readonly string[], depart: Vec3, arrivee: Vec3): boolean;
  trajetLocal(id: Id, depart: Vec3, arrivee: Vec3): readonly Vec3[] | null;
  obstacle(depart: Vec3, arrivee: Vec3): Id | null;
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

function escaliersAttestes(m: Modele, visibles: ReadonlySet<Id>, refuser: (source: Id, genre: LiaisonVisite["genre"], motif: MotifVisite) => void) {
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

function rampesAttestees(m: Modele, visibles: ReadonlySet<Id>, refuser: (source: Id, genre: LiaisonVisite["genre"], motif: MotifVisite) => void) {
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

/** Dérive les locaux, les traversées et les motifs de refus sans modifier le modèle. */
export function construireGrapheVisite(m: Modele, options?: OptionsGeometrieVisible): GrapheVisite {
  const geo = geometrieVisible(m, options);
  const facesRacine = new Set(geo.faces.filter((f) => !f.dansObjet).map((f) => f.id));
  const indisponibilites: IndisponibiliteVisite[] = [];
  const refuser = (source: Id, genre: IndisponibiliteVisite["genre"], motif: MotifVisite): void => {
    indisponibilites.push({ source, genre, motif });
  };
  const locaux: LocalVisite[] = [];
  const liaisons: LiaisonVisite[] = [];
  const appuis = new Map<string, readonly Triangle[]>();

  // B8.4b : boîtes des occurrences et scène mesurées une fois pour tout le calcul, pas une fois par local.
  const memoire = memoireMesuresLocaux();
  for (const local of locauxTries(m)) {
    const mesure = mesurerLocal(m, local, memoire);
    const face = m.racine.faces[local.face];
    if (mesure.etat !== "ferme" || !face || !facesRacine.has(face.id) || mesure.centre === null) {
      refuser(local.id, "local", "contour-indisponible");
      continue;
    }
    if (!mesure.niveau) {
      refuser(local.id, "local", "niveau-absent");
      continue;
    }
    const hauteur = mesure.hauteurLibre ?? mesure.hauteur;
    if (hauteur === null || !Number.isFinite(hauteur) || hauteur <= 0) {
      refuser(local.id, "local", "hauteur-absente");
      continue;
    }
    const { exterieur, trous } = positionsFace(m.racine, face);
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
    locaux.push({ id: local.id, niveau: mesure.niveau.id, face: face.id, centre, hauteur, triangles });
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
  const indexLocaux = new Map(locaux.map((l) => [l.id, l]));
  return {
    locaux, liaisons, indisponibilites,
    contient: (appui, point) => contient(appuis.get(appui) ?? [], point),
    segmentPraticable: (ids, depart, arrivee) => couvreSegment(ids.map((id) => appuis.get(id) ?? []), depart, arrivee),
    trajetLocal: (id, depart, arrivee) => cheminLocal(indexLocaux.get(id)?.triangles ?? [], depart, arrivee),
    obstacle(depart, arrivee) {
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
        if (t !== null && t <= plusProche) {
          plusProche = t;
          premier = face.id;
        }
      }
      return premier;
    },
  };
}
