/** Déplacement géométrique pur. L'hôte fournit la révision dérivée, ses surfaces et ses obstacles. */
export interface PointImmersif {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface LocalImmersif {
  readonly id: string;
  readonly face: string;
  readonly niveau: string;
  readonly centre: PointImmersif;
  readonly hauteur: number;
}

export interface PassageImmersif {
  readonly id: string;
  readonly source: string;
  readonly de: string;
  readonly vers: string;
  /** « libre » : deux sols contigus, sans mur ni porte entre eux. */
  readonly genre: "baie" | "escalier" | "rampe" | "libre";
  readonly chemin: readonly PointImmersif[];
  readonly hauteur: number | null;
}

export interface MondeImmersif {
  readonly locaux: readonly LocalImmersif[];
  /** Sols sans local (cage d'escalier, embrasure) : traversés, jamais proposés comme destination. */
  readonly degagements?: readonly LocalImmersif[];
  readonly liaisons: readonly PassageImmersif[];
  contient(appui: string, point: PointImmersif): boolean;
  segmentPraticable(appuis: readonly string[], depart: PointImmersif, arrivee: PointImmersif): boolean;
  trajetLocal(id: string, depart: PointImmersif, arrivee: PointImmersif): readonly PointImmersif[] | null;
  obstacle(depart: PointImmersif, arrivee: PointImmersif): string | null;
}

export interface EtatImmersif {
  /** La comparaison de référence détecte toute reconstruction du graphe après une modification. */
  readonly monde: MondeImmersif;
  readonly appui: string;
  readonly sol: PointImmersif;
  readonly hauteurOeil: number;
}

export interface TronconImmersif {
  readonly source: string;
  readonly appui: string;
  readonly points: readonly PointImmersif[];
}

export interface TrajetImmersif {
  readonly troncons: readonly TronconImmersif[];
  readonly arrivee: EtatImmersif;
}

export type MotifImmersif =
  | "revision-modifiee" | "local-indisponible" | "hauteur-indisponible"
  | "hors-circulation" | "obstacle" | "passage-indisponible" | "destination-inaccessible";

type Refus = { readonly ok: false; readonly motif: MotifImmersif; readonly obstacle?: string };
export type ResultatImmersif<T> = { readonly ok: true; readonly valeur: T } | Refus;
const refuser = (motif: MotifImmersif): Refus => ({ ok: false, motif });
const accepter = <T>(valeur: T): ResultatImmersif<T> => ({ ok: true, valeur });
const oeil = (sol: PointImmersif, hauteur: number): PointImmersif => ({ ...sol, z: sol.z + hauteur });
const hauteurPossible = (hauteur: number, plafond: number): boolean =>
  Number.isFinite(hauteur) && Number.isFinite(plafond) && hauteur > 0 && hauteur < plafond;
const trouveLocal = (m: MondeImmersif, id: string): LocalImmersif | undefined =>
  m.locaux.find((l) => l.id === id) ?? m.degagements?.find((l) => l.id === id);

function controlerTrajet(m: MondeImmersif, points: readonly PointImmersif[], hauteur: number): Refus | null {
  for (let i = 1; i < points.length; i++) {
    const obstacle = m.obstacle(oeil(points[i - 1]!, hauteur), oeil(points[i]!, hauteur));
    if (obstacle !== null) return { ok: false, motif: "obstacle", obstacle };
  }
  return null;
}

/** L'hôte choisit le local et fournit la hauteur de caméra courante. */
export function commencerVisite(m: MondeImmersif, id: string, hauteurOeil: number): ResultatImmersif<EtatImmersif> {
  const local = trouveLocal(m, id);
  if (!local || !m.contient(id, local.centre)) return refuser("local-indisponible");
  if (!hauteurPossible(hauteurOeil, local.hauteur)) return refuser("hauteur-indisponible");
  const obstacle = m.obstacle(local.centre, oeil(local.centre, hauteurOeil));
  return obstacle === null ? accepter({ monde: m, appui: id, sol: local.centre, hauteurOeil })
    : { ok: false, motif: "obstacle", obstacle };
}

function incident(l: PassageImmersif, id: string): boolean {
  return l.de === id || l.vers === id;
}

function hauteurPassage(l: PassageImmersif, hauteur: number): boolean {
  if (l.genre === "baie") return l.hauteur !== null && hauteurPossible(hauteur, l.hauteur);
  // La hauteur d'une baie est déclarée. Pour un changement de niveau, le chemin est contrôlé contre les faces réelles.
  return true;
}

/** Déplacement libre horizontal. Un refus laisse l'état au dernier point validé. */
export function avancerVisite(m: MondeImmersif, etat: EtatImmersif, arrivee: PointImmersif): ResultatImmersif<EtatImmersif> {
  if (etat.monde !== m) return refuser("revision-modifiee");
  if (!m.contient(etat.appui, etat.sol)) return refuser("hors-circulation");
  const controle = (appui: string, supports: readonly string[]) => {
    if (!m.contient(appui, arrivee) || !m.segmentPraticable(supports, etat.sol, arrivee)) return null;
    return controlerTrajet(m, [etat.sol, arrivee], etat.hauteurOeil) ?? accepter({ ...etat, appui, sol: arrivee });
  };
  const direct = controle(etat.appui, [etat.appui]);
  if (direct) return direct;
  for (const l of m.liaisons) {
    if ((l.genre !== "baie" && l.genre !== "libre") || (l.id !== etat.appui && !incident(l, etat.appui)) || !hauteurPassage(l, etat.hauteurOeil)) continue;
    const autres = etat.appui === l.id ? [l.de, l.vers] : [l.id, etat.appui === l.de ? l.vers : l.de];
    for (const cible of autres) {
      const local = trouveLocal(m, cible);
      if (local && !hauteurPossible(etat.hauteurOeil, local.hauteur)) continue;
      const supports = etat.appui === l.id || cible === l.id ? [etat.appui, cible] : [etat.appui, l.id, cible];
      const resultat = controle(cible, supports);
      if (resultat) return resultat;
    }
  }
  return refuser("hors-circulation");
}

function tronconLocal(m: MondeImmersif, local: LocalImmersif, depart: PointImmersif, arrivee: PointImmersif, hauteur: number): ResultatImmersif<TronconImmersif> {
  const points = m.trajetLocal(local.id, depart, arrivee);
  if (!points) return refuser("hors-circulation");
  return controlerTrajet(m, points, hauteur) ?? accepter({ source: local.face, appui: local.id, points });
}

/** Direction du plus long sol dégagé autour du visiteur : arrivé dans une pièce, il n'est pas face à un mur. */
export function directionDegagee({ monde: m, appui, sol, hauteurOeil }: EtatImmersif): PointImmersif {
  let direction: PointImmersif = { x: 1, y: 0, z: 0 }, loin = 0;
  for (let k = 0; k < 24; k++) {
    const d = { x: Math.cos((k * Math.PI) / 12), y: Math.sin((k * Math.PI) / 12), z: 0 };
    let l = 0;
    for (; l < 15; l += 0.5) {
      const but = { x: sol.x + d.x * (l + 0.5), y: sol.y + d.y * (l + 0.5), z: sol.z };
      if (!m.contient(appui, but) || !m.segmentPraticable([appui], sol, but) || m.obstacle(oeil(sol, hauteurOeil), oeil(but, hauteurOeil)) !== null) break;
    }
    if (l > loin) {
      loin = l;
      direction = d;
    }
  }
  return direction;
}

/** Franchit une liaison dans le sens du local courant, avec appuis et trajectoire contrôlés. */
export function franchirVisite(m: MondeImmersif, etat: EtatImmersif, id: string): ResultatImmersif<TrajetImmersif> {
  if (etat.monde !== m) return refuser("revision-modifiee");
  const l = m.liaisons.find((x) => x.id === id);
  const local = trouveLocal(m, etat.appui);
  if (!l || !local || !incident(l, local.id)) return refuser("passage-indisponible");
  const cible = trouveLocal(m, l.de === local.id ? l.vers : l.de);
  if (!cible) return refuser("local-indisponible");
  const hauteur = etat.hauteurOeil;
  if (!hauteurPossible(hauteur, local.hauteur) || !hauteurPossible(hauteur, cible.hauteur) || !hauteurPassage(l, hauteur)) {
    return refuser("hauteur-indisponible");
  }
  const points = l.de === local.id ? l.chemin : [...l.chemin].reverse();
  const entree = points[0], sortie = points.at(-1);
  if (!entree || !sortie || !m.contient(cible.id, sortie)) return refuser("passage-indisponible");
  const acces = tronconLocal(m, local, etat.sol, entree, hauteur);
  if (!acces.ok) return acces;
  const obstacle = controlerTrajet(m, points, hauteur);
  if (obstacle) return obstacle;
  return accepter({
    troncons: [acces.valeur, { source: l.source, appui: l.id, points }],
    arrivee: { ...etat, appui: cible.id, sol: sortie },
  });
}

/**
 * Prépare le guidage dans l'ordre des passages attestés. Une arrivée par une autre baie
 * du même local est un nouvel état, car un obstacle peut séparer les deux approches.
 */
export function guiderVisite(m: MondeImmersif, etat: EtatImmersif, destination: string): ResultatImmersif<TrajetImmersif> {
  if (etat.monde !== m) return refuser("revision-modifiee");
  const cible = trouveLocal(m, destination);
  if (!cible || !trouveLocal(m, etat.appui)) return refuser("local-indisponible");
  if (!hauteurPossible(etat.hauteurOeil, cible.hauteur)) return refuser("hauteur-indisponible");
  interface Etape {
    readonly etat: EtatImmersif;
    readonly precedente: Etape | null;
    readonly troncons: readonly TronconImmersif[];
  }
  const file: Etape[] = [{ etat, precedente: null, troncons: [] }];
  const atteintes = new Map<string, Set<string>>();
  for (let i = 0; i < file.length; i++) {
    const passage = file[i]!;
    const actuel = passage.etat;
    if (actuel.appui === cible.id) {
      const fin = tronconLocal(m, cible, actuel.sol, cible.centre, etat.hauteurOeil);
      if (fin.ok) {
        const morceaux = [[fin.valeur] as readonly TronconImmersif[]];
        let e: Etape | null = passage;
        while (e) {
          morceaux.push(e.troncons);
          e = e.precedente;
        }
        return accepter({ troncons: morceaux.reverse().flat(), arrivee: { ...actuel, sol: cible.centre } });
      }
    }
    for (const l of m.liaisons) {
      if (!incident(l, actuel.appui)) continue;
      const destination = l.de === actuel.appui ? l.vers : l.de;
      const passages = atteintes.get(destination) ?? new Set<string>();
      if (passages.has(l.id)) continue;
      const trajet = franchirVisite(m, actuel, l.id);
      if (!trajet.ok) continue;
      passages.add(l.id);
      atteintes.set(destination, passages);
      file.push({ etat: trajet.valeur.arrivee, precedente: passage, troncons: trajet.valeur.troncons });
    }
  }
  return refuser("destination-inaccessible");
}

/** Chaque étape reprend un trajet A12 complet depuis l'arrivée précédente. */
export interface ParcoursImmersif {
  readonly depart: EtatImmersif;
  readonly etapes: readonly TrajetImmersif[];
}

export type MotifParcoursVisite = MotifImmersif | "parcours-incomplet";

export type ResultatParcoursVisite =
  | { readonly ok: true; readonly valeur: ParcoursImmersif }
  | { readonly ok: false; readonly motif: MotifParcoursVisite; readonly etape: number };

/** L'indice de refus vise le local dans la liste d'origine. Les points validés restent séparés par tronçon. */
export function preparerParcoursVisite(m: MondeImmersif, locaux: readonly string[], hauteurOeil: number): ResultatParcoursVisite {
  if (locaux.length < 2) return { ok: false, motif: "parcours-incomplet", etape: 0 };
  const debut = commencerVisite(m, locaux[0]!, hauteurOeil);
  if (!debut.ok) return { ok: false, motif: debut.motif, etape: 0 };
  const etapes: TrajetImmersif[] = [];
  let courant = debut.valeur;
  for (let i = 1; i < locaux.length; i++) {
    const suite = guiderVisite(m, courant, locaux[i]!);
    if (!suite.ok) return { ok: false, motif: suite.motif, etape: i };
    etapes.push(suite.valeur);
    courant = suite.valeur.arrivee;
  }
  return { ok: true, valeur: { depart: debut.valeur, etapes } };
}
