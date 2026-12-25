/** F21.5.3 · même calcul face contre face que la commande de Coordination.
 * Seule une qualification explicite du porteur autorise le contrôle.
 */
import { triangulerFace } from "./maillage.js";
import { distancePointTriangle } from "./references.js";
import { plusProchesSegments, type Modele } from "./geometrie-libre.js";
import { scene } from "./outils/selection.js";
import { collisionsEntreObjets, MAX_PAIRES_FACES, TOL_TRAVERSEE, normaleNewell, type FacePlacee } from "./intersections-extensions.js";
import { add, sub, scale, cross, normalize, AXE_Z, type Vec3 } from "./vecteur.js";
import { bilanFluides, type SectionFluide, type Fluides, type BoutFluide } from "./fluides.js";

import { positionBout, traceConduit } from "./trace-conduits.js";
import { fluidesDuModele } from "./commandes-fluides.js";
import { portsHorsComposant } from "./port-composant.js";

const FACETTES_TUYAU = 48;

/** Faces des conduits à leur section saisie, et conduits que la saisie ne permet pas de placer. Un conduit est nommé par `chemin[0]`. */
export function facesFluides(f: Fluides) {
  const faces: FacePlacee[] = [];
  const nonEvalues: string[] = [];
  /** Faces de chaque tronçon droit, qui forme un volume fermé. */
  const troncons: { readonly conduit: string; readonly faces: readonly FacePlacee[] }[] = [];
  const fleches = new Map<string, number>();
  for (const c of f.conduits) {
    const points = traceConduit(f, c).chemin;
    const s = c.section;
    const l = s.forme === "tuyau" ? s.diametre : s.largeur;
    const h = s.forme === "tuyau" ? s.diametre : s.hauteur;
    if (!l || !h || points.some(p => p.z === null)) {
      nonEvalues.push(c.id);
      continue;
    }
    // Flèche maximale entre le cercle et une corde du polygone inscrit, en mètres.
    if (s.forme === "tuyau") fleches.set(c.id, (l / 2000) * (1 - Math.cos(Math.PI / FACETTES_TUYAU)));
    const face = (exterieur: Vec3[]) => faces.push({
      id: c.id + "/" + faces.length, chemin: [c.id], exterieur, trous: [], normale: normaleNewell(exterieur),
    });
    for (let i = 1; i < points.length; ++i) {
      const a = points[i - 1]!, b = points[i]!;
      if (a.z === null || b.z === null) continue;
      const debut = { ...a, z: a.z }, fin = { ...b, z: b.z };
      const axe = normalize(sub(fin, debut));
      const largeur = normalize(cross(AXE_Z, axe)), hauteur = normalize(cross(axe, largeur));
      // Tessellation du cercle pour le noyau polygonal. Les dimensions viennent exclusivement de la saisie.
      const contour = s.forme === "tuyau"
        ? Array.from({length: FACETTES_TUYAU}, (_, j) => {
          const angle = 2 * Math.PI * j / FACETTES_TUYAU;
          return [Math.cos(angle), Math.sin(angle)] as const;
        })
        : [[1,1], [-1,1], [-1,-1], [1,-1]] as const;
      const section = (point: Vec3) => contour.map(([x,y]) => add(point, add(scale(largeur,x*l/2000), scale(hauteur,y*h/2000))));
      const u = section(debut), v = section(fin);
      const debutTroncon = faces.length;
      face([...u].reverse());
      face(v);
      for (let j = 0; j < u.length; ++j) {
        const k = (j + 1) % u.length;
        face([u[j]!, u[k]!, v[k]!, v[j]!]);
      }
      troncons.push({ conduit: c.id, faces: faces.slice(debutTroncon) });
    }
  }
  return { faces, troncons, nonEvalues, fleches };
}

// Le noyau ne retient que les traversées franches. Pour les autres couples,
// mesurer les distances sommet-face et arête-arête, trous compris.
function surface(face: FacePlacee, fleche: number) {
  const contours = [face.exterieur, ...face.trous];
  const points = contours.flat();
  const axes = (["x","y","z"] as const).map(k => {
    const valeurs = points.map(p => p[k]);
    return { min: Math.min(...valeurs) - fleche, max: Math.max(...valeurs) + fleche };
  });
  const sommets = points.map(p => [p.x,p.y,p.z] as const);
  let indices: number[] | undefined;
  const touche = (autre: typeof sommets, tolerance: number) => {
    indices ??= triangulerFace(face.exterieur, face.trous, face.normale);
    for (let i = 0; i < indices.length; i += 3) {
      const a = sommets[indices[i]!]!, b = sommets[indices[i+1]!]!, c = sommets[indices[i+2]!]!;
      if (autre.some(p => distancePointTriangle(p,a,b,c) <= tolerance)) return true;
    }
    return false;
  };
  const aretes = contours.flatMap(l => l.map((p,i) => [p,l[(i+1)%l.length]!] as const));
  return { axes, sommets, touche, aretes, face, fleche };
}

type Surface = ReturnType<typeof surface>;
function contact(a: Surface, b: Surface) {
  if (a.axes.some(({ min,max },i) => min > b.axes[i]!.max + TOL_TRAVERSEE || max < b.axes[i]!.min - TOL_TRAVERSEE)) return false;
  const tolerance = TOL_TRAVERSEE + a.fleche + b.fleche;
  if (a.touche(b.sommets, tolerance) || b.touche(a.sommets, tolerance)) return true;
  return a.aretes.some(([p,q]) => b.aretes.some(([r,s]) =>
    (plusProchesSegments(p,q,r,s)?.d ?? Infinity) <= tolerance));
}

export function coordinationFluides(m: Modele, porteurs: ReadonlySet<string>) {
  const f = m.annotations?.fluides;
  if (!f || !porteurs.size) return null;
  const { faces, nonEvalues, fleches } = facesFluides(f);
  const conduits = new Set(faces);
  for (const el of scene(m)) {
    if (el.genre === "face" && el.chemin.some(id => porteurs.has(id))) {
      faces.push({ id:el.id, chemin:el.chemin, exterieur:el.exterieur, trous:el.trous, normale:el.normale });
    }
  }
  if (conduits.size === faces.length) return null;
  const r = collisionsEntreObjets(faces, x => conduits.has(x) ? "conduit/" + x.chemin[0]! : null,
    x => conduits.has(x) ? null : x.chemin.find(id => porteurs.has(id)) ?? null);
  const traversees = r.collisions.map(c => ({conduit:c.a.slice("conduit/".length),porteur:c.b}));
  const contacts: typeof traversees = [];
  const connus = new Set(traversees.map(t => JSON.stringify([t.conduit,t.porteur])));
  const incomplets = [...nonEvalues];
  const absents = new Set(incomplets);
  let paires = 0, tronque = r.tronque;
  // Même balayage en x que le noyau pour ne pas épuiser le budget sur des objets distants.
  // Élargir les boîtes avant le tri pour conserver les contacts possibles aussi en x.
  const surfaces = tronque ? [] : faces
    .map(face => surface(face, conduits.has(face) ? fleches.get(face.chemin[0]!) ?? 0 : 0))
    .sort((a,b) => a.axes[0]!.min - b.axes[0]!.min);
  const actifs = { conduits: [] as Surface[], porteurs: [] as Surface[] };
  parcours: for (const a of surfaces) {
    const fluide = conduits.has(a.face);
    const autres = fluide ? "porteurs" : "conduits";
    actifs[autres] = actifs[autres].filter(b => b.axes[0]!.max >= a.axes[0]!.min - TOL_TRAVERSEE);
    actifs[fluide ? "conduits" : "porteurs"].push(a);
    for (const b of actifs[autres]) {
      if (++paires > MAX_PAIRES_FACES) {
        tronque = true;
        break parcours;
      }
      const conduit = (fluide ? a : b).face.chemin[0]!;
      const porteur = (fluide ? b : a).face.chemin.find(id => porteurs.has(id))!;
      const cle = JSON.stringify([conduit,porteur]);
      if (connus.has(cle) || !contact(a,b)) continue;
      connus.add(cle);
      contacts.push({ conduit, porteur });
      absents.add(conduit);
    }
  }
  return { traversees, contacts, incomplets, nonEvalues:[...absents], tronque };

}

/** Seuls les composants explicitement déclarés porteurs sont retenus.
 * Aucune déduction à partir du nom, de la forme ou de la famille. */
export function porteursDeclares(m: Modele): Set<string> {
  const ids = new Set<string>();
  for (const contexte of [m.racine, ...Object.values(m.definitions).map(d => d.contenu)]) {
    for (const o of Object.values(contexte.occurrences)) {
      const jeux = m.definitions[o.definition]?.proprietesIfc;
      if (jeux?.some(j => j.proprietes.some(p => p.nom === "LoadBearing" && p.genre === "booleen" && p.valeur === true))) ids.add(o.id);
    }
  }
  return ids;
}

/** Altitude constatée à un raccord : celle du port (`conduit` nul), ou celle d'un conduit qui y arrive ou en part. */
export interface AltitudeRaccord { conduit: string | null; z: number | null }

/** Écart d'altitude retenu, en mètres : le millimètre, précision des cotes affichées. */
const ECART_ALTITUDE = 0.001;

type Controle =
  | { genre: "altitudes-differentes" | "altitude-inconnue"; bout: BoutFluide; altitudes: AltitudeRaccord[] }
  | { genre: "raccord-incomplet"; bout: BoutFluide; conduits: number }
  | { genre: "port-libre" | "port-hors-composant"; bout: BoutFluide }
  | { genre: "sections-differentes" | "section-inconnue"; bout: BoutFluide; sections: SectionFluide[] }
  | { genre: "contre-pente" | "pente-inconnue" | "geometrie-incomplete"; conduit: string }
  | { genre: "traversee" | "contact-ambigu"; conduit: string; porteur: string }
  | { genre: "coordination-absente" | "coordination-tronquee" };

function dimensionsConnues(s: SectionFluide) {
  return s.forme === "tuyau" ? s.diametre !== null : s.largeur !== null && s.hauteur !== null;
}

/** Conduits dont la coordination avec les porteurs déclarés n'est pas évaluée (géométrie incomplète ou contact ambigu). */
export function conduitsNonEvalues(m: Modele): number {
  const f = fluidesDuModele(m);
  return f.conduits.length ? coordinationFluides(m, porteursDeclares(m))?.nonEvalues.length ?? 0 : 0;
}

/** Les contrôles portent seulement sur les raccords explicites, jamais sur les croisements en plan. */
export function controleFluides(m: Modele) {
  const f = fluidesDuModele(m);
  const coordination = f.conduits.length ? coordinationFluides(m, porteursDeclares(m)) : null;
  const bilan = bilanFluides(f, coordination?.traversees ?? null);
  const constats: Controle[] = [];
  const raccords = new Map<string, { bout: BoutFluide; sections: SectionFluide[]; altitudes: AltitudeRaccord[] }>();
  const cle = (b: BoutFluide) => "port" in b ? JSON.stringify([b.equipement,b.port]) : JSON.stringify([b.piquage]);
  const ecoulement = new Set(f.reseaux.filter(r => r.ecoulement).map(r => r.id));
  for (const c of f.conduits) {
    const { chemin } = traceConduit(f, c);
    for (const [bout, point] of [[c.depart, chemin[0]!], [c.arrivee, chemin.at(-1)!]] as const) {
      const id = cle(bout);
      if (!raccords.has(id)) {
        const p = positionBout(f, bout);
        raccords.set(id, {
          bout, sections: p && "section" in p && p.section ? [p.section] : [],
          altitudes: p && "section" in p ? [{ conduit: null, z: p.z ?? null }] : [],
        });
      }
      raccords.get(id)!.sections.push(c.section);
      raccords.get(id)!.altitudes.push({ conduit: c.id, z: point.z });
    }
    if (ecoulement.has(c.reseau) && c.pente === null) constats.push({ genre: "pente-inconnue", conduit: c.id });
  }
  for (const bout of portsHorsComposant(m)) constats.push({ genre: "port-hors-composant", bout });
  for (const constat of bilan.constats) {
    if (constat.genre === "port-libre") constats.push({ genre: constat.genre, bout: constat });
    else if (constat.genre === "sections-differentes") {
      const id = cle(constat.bout);
      constats.push({ ...constat, sections: raccords.get(id)!.sections.filter(dimensionsConnues) });
    } else constats.push(constat);
  }
  for (const { bout, sections, altitudes } of raccords.values()) {
    const cotes = altitudes.flatMap(a => a.z === null ? [] : [a.z]);
    if (cotes.length > 1 && Math.max(...cotes) - Math.min(...cotes) > ECART_ALTITUDE) constats.push({ genre: "altitudes-differentes", bout, altitudes });
    if (altitudes.length > 1 && cotes.length < altitudes.length) constats.push({ genre: "altitude-inconnue", bout, altitudes });
    if (sections.length < 2 || !sections.every(dimensionsConnues)) {
      constats.push({ genre: "section-inconnue", bout, sections });
    }
  }
  if (!coordination && f.conduits.length) constats.push({ genre: "coordination-absente" });
  if (coordination?.tronque) constats.push({ genre: "coordination-tronquee" });
  for (const c of coordination?.contacts ?? []) constats.push({ genre: "contact-ambigu", ...c });
  for (const conduit of coordination?.incomplets ?? []) constats.push({ genre: "geometrie-incomplete", conduit });
  return constats;
}
