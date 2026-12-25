/**
 * Visite virtuelle d'un lien de consultation : ce que la copie emporte pour marcher dans le dessin sans en recevoir les
 * locaux, les murs ni les escaliers. Le serveur dérive ces données du dessin de l'auteur, une fois, quand le lien est créé ;
 * la page du client les relit et n'a aucun calcul de géométrie à refaire.
 *
 * N'y figurent que les sols praticables, les montées, et les noms des niveaux et des locaux. Les coordonnées sont celles
 * du dessin montré : ni nord, ni altitude du site, ni voisinage.
 */
import type { Id, Modele } from "./geometrie-libre.js";
import { construireGrapheVisite } from "./graphe-visite.js";
import { cellulesDuSol } from "./plan-visite-client.js";
import { HAUTEUR_YEUX } from "./plan-de-vol.js";
import { celluleLibre, grilleDepuisCellules, PAS, solDepuisGrille, type SolVisite } from "./sol-visite.js";
import { TOL, type Vec3 } from "./vecteur.js";

export interface SolVisiteClient {
  readonly niveau: Id;
  readonly altitude: number;
  readonly x0: number;
  readonly y0: number;
  readonly nx: number;
  readonly ny: number;
  /** Suites [valeur, longueur, …] : 0 rien, 1 sol encombré, 2 sol libre sans local, 3 et plus sol libre de `locaux[valeur - 3]`. */
  readonly suites: readonly number[];
}
export interface MonteeClient {
  /** Rangs des sols de départ et d'arrivée. */
  readonly de: number;
  readonly vers: number;
  /** Du pied à l'arrivée, sur les marches ; contrôlé dans le dessin d'origine, à hauteur d'œil. */
  readonly chemin: readonly Vec3[];
}
export interface VisiteClient {
  readonly hauteurOeil: number;
  readonly niveaux: readonly { readonly id: Id; readonly nom: string }[];
  readonly locaux: readonly { readonly nom: string }[];
  readonly sols: readonly SolVisiteClient[];
  readonly montees: readonly MonteeClient[];
  readonly depart: PlaceVisite;
}

export interface PlaceVisite {
  /** Rang du sol dans `sols`. */
  readonly sol: number;
  readonly point: Vec3;
}

const SOLS_MAX = 200, CELLULES_MAX = 4_000_000, LISTE_MAX = 10_000, TEXTE_MAX = 1_000;
/** Écart toléré entre le bout d'un escalier et le sol libre le plus proche, en mètres. */
const RACCORD = 1;
const millimetre = (n: number): number => Math.round(n * 1000) / 1000;

/** Données de visite d'un dessin ; `null` si aucun local n'y est praticable. */
export function deriverVisiteClient(m: Modele, hauteurOeil = HAUTEUR_YEUX): VisiteClient | null {
  const graphe = construireGrapheVisite(m, { hauteurOeil });
  const rangs = new Map<Id, number>();
  const locaux: { nom: string }[] = [];
  const lus: SolVisite[] = [];
  const sols: SolVisiteClient[] = [];
  for (const { niveau, grille } of graphe.grilles()) {
    const valeur = (i: number): number => {
      if (!celluleLibre(grille, i)) return grille.sol[i] === 0 ? 0 : 1;
      const id = grille.locaux[grille.sol[i]! - 2];
      if (id === undefined) return 2;
      let rang = rangs.get(id);
      if (rang === undefined) {
        const l = m.annotations?.locaux?.[id];
        rang = locaux.push({ nom: (l?.nom.trim() || l?.numero.trim() || "").slice(0, TEXTE_MAX) }) - 1;
        rangs.set(id, rang);
      }
      return rang + 3;
    };
    const suites: number[] = [];
    for (let i = 0; i < grille.sol.length; i++) {
      const v = valeur(i);
      if (suites.at(-2) === v) suites[suites.length - 1]!++;
      else suites.push(v, 1);
    }
    sols.push({ niveau, altitude: grille.altitude, x0: grille.x0, y0: grille.y0, nx: grille.nx, ny: grille.ny, suites });
    lus.push(solDepuisGrille(grille));
  }
  // Départ : premier local du parcours de l'auteur, sinon premier local de l'étage le plus proche du ±0,00 du dessin.
  const premier = m.annotations?.parcoursVisite?.locaux[0];
  const depart = [...graphe.locaux].sort((a, b) => Number(b.id === premier) - Number(a.id === premier) || Math.abs(a.centre.z) - Math.abs(b.centre.z))
    .flatMap((l): PlaceVisite[] => {
      const sol = lus.findIndex((s) => Math.abs(s.altitude - l.centre.z) <= TOL);
      const point = lus[sol]?.pointLibre(l.centre, RACCORD)?.point;
      return point ? [{ sol, point }] : [];
    })[0];
  if (!locaux.length || !depart) return null;

  const poser = (p: Vec3): { readonly sol: number; readonly point: Vec3 } | null => {
    let choix: { sol: number; point: Vec3; ecart: number } | null = null;
    lus.forEach((s, sol) => {
      if (Math.abs(s.altitude - p.z) > RACCORD / 2) return;
      const point = s.pointLibre(p, RACCORD)?.point;
      const ecart = point ? Math.hypot(point.x - p.x, point.y - p.y, point.z - p.z) : Infinity;
      if (point && (!choix || ecart < choix.ecart)) choix = { sol, point, ecart };
    });
    return choix;
  };
  const oeil = (p: Vec3): Vec3 => ({ ...p, z: p.z + hauteurOeil });
  const montees = graphe.liaisons.flatMap((l): MonteeClient[] => {
    if (l.genre !== "escalier" && l.genre !== "rampe") return [];
    const de = poser(l.chemin[0]!), vers = poser(l.chemin.at(-1)!);
    if (!de || !vers || de.sol === vers.sol) return [];
    const monte = lus[de.sol]!.altitude <= lus[vers.sol]!.altitude;
    const [bas, haut] = monte ? [de, vers] : [vers, de];
    const milieu = monte ? l.chemin.slice(1, -1) : l.chemin.slice(1, -1).reverse();
    const chemin = [bas.point, ...milieu, haut.point];
    // Une montée barrée dans un sens ou dans l'autre n'est pas proposée au client.
    if (chemin.some((p, i) => i > 0 && (graphe.obstacle(oeil(chemin[i - 1]!), oeil(p)) !== null || graphe.obstacle(oeil(p), oeil(chemin[i - 1]!)) !== null))) return [];
    return [{ de: bas.sol, vers: haut.sol, chemin: chemin.map((p) => ({ x: millimetre(p.x), y: millimetre(p.y), z: millimetre(p.z) })) }];
  });
  const cites = new Set(sols.map((s) => s.niveau));
  const niveaux = [...cites].map((id) => ({ id, nom: (m.annotations?.niveaux?.[id]?.nom ?? "").slice(0, TEXTE_MAX) }));
  return { hauteurOeil, niveaux, locaux, sols, montees, depart };
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const entier = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const texte = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const point = (v: unknown): v is Vec3 => objet(v) && nombre(v["x"]) && nombre(v["y"]) && nombre(v["z"]);
const liste = (v: unknown, max: number): v is unknown[] => Array.isArray(v) && v.length <= max;

/** Relit des données de visite et n'en garde que les champs connus ; `null` si une valeur manque ou sort des bornes. */
export function lireVisiteClient(v: unknown): VisiteClient | null {
  if (!objet(v)) return null;
  const { hauteurOeil, niveaux, locaux, sols, montees, depart } = v;
  if (!nombre(hauteurOeil) || hauteurOeil <= 0 || hauteurOeil > 3 || !liste(niveaux, SOLS_MAX) || !liste(locaux, LISTE_MAX) || !liste(sols, SOLS_MAX) || !liste(montees, LISTE_MAX)) return null;
  if (!sols.length || !locaux.length || !objet(depart) || !entier(depart["sol"], sols.length - 1) || !point(depart["point"])) return null;
  const relu: { niveaux: { id: Id; nom: string }[]; locaux: { nom: string }[]; sols: SolVisiteClient[]; montees: MonteeClient[] } = { niveaux: [], locaux: [], sols: [], montees: [] };
  for (const n of niveaux) {
    if (!objet(n) || !texte(n["id"], 64) || !texte(n["nom"], TEXTE_MAX)) return null;
    relu.niveaux.push({ id: n["id"], nom: n["nom"] });
  }
  for (const l of locaux) {
    if (!objet(l) || !texte(l["nom"], TEXTE_MAX)) return null;
    relu.locaux.push({ nom: l["nom"] });
  }
  let cellules = 0;
  for (const s of sols) {
    if (!objet(s)) return null;
    const { niveau, altitude, x0, y0, nx, ny, suites } = s;
    if (!relu.niveaux.some((n) => n.id === niveau) || !nombre(altitude) || !nombre(x0) || !nombre(y0) || !entier(nx, CELLULES_MAX) || !entier(ny, CELLULES_MAX)) return null;
    cellules += nx * ny;
    if (!nx || !ny || cellules > 2 * CELLULES_MAX || !liste(suites, 2 * nx * ny) || suites.length % 2) return null;
    let total = 0;
    for (let i = 0; i < suites.length; i += 2) {
      if (!entier(suites[i], locaux.length + 2) || !entier(suites[i + 1], nx * ny)) return null;
      total += suites[i + 1] as number;
    }
    if (total !== nx * ny) return null;
    relu.sols.push({ niveau: niveau as Id, altitude, x0, y0, nx, ny, suites: [...suites] as number[] });
  }
  for (const e of montees) {
    if (!objet(e) || !entier(e["de"], sols.length - 1) || !entier(e["vers"], sols.length - 1) || !liste(e["chemin"], LISTE_MAX) || e["chemin"].length < 2 || !e["chemin"].every(point)) return null;
    relu.montees.push({ de: e["de"], vers: e["vers"], chemin: e["chemin"].map(({ x, y, z }) => ({ x, y, z })) });
  }
  const { x, y, z } = depart["point"];
  return { hauteurOeil, ...relu, depart: { sol: depart["sol"], point: { x, y, z } } };
}

/** Rayon où chercher la pièce d'un point autour de lui, en mètres : un mur, un meuble ou une petite gaine l'en séparent. */
const PIECE = 5;
/**
 * Pièce de chaque point, retrouvée dans les sols de la copie : la plus proche qui porte son nom, à son étage. Deux pièces de
 * même nom ne se confondent pas. `local` nul : le point n'a pas de pièce ; `sol` nul : son étage n'est pas visité.
 */
export function piecesDesPoints(v: VisiteClient, points: readonly { readonly position: Vec3; readonly local: string | null; readonly niveau: string | null }[]): { readonly sol: number | null; readonly local: number | null }[] {
  const cellules = v.sols.map(() => null as Int32Array | null);
  return points.map((p) => {
    const etages = v.sols.map((s, sol) => ({ s, sol })).filter(({ s }) => s.altitude <= p.position.z + PIECE && (p.niveau === null || v.niveaux.find((n) => n.id === s.niveau)?.nom === p.niveau))
      .sort((a, b) => Math.abs(p.position.z - a.s.altitude) - Math.abs(p.position.z - b.s.altitude));
    for (const { s, sol } of p.local === null ? [] : etages) {
      const valeurs = (cellules[sol] ??= cellulesDuSol(s)), i0 = Math.floor((p.position.x - s.x0) / PAS), j0 = Math.floor((p.position.y - s.y0) / PAS), r = Math.round(PIECE / PAS);
      let local: number | null = null, proche = r * r;
      for (let j = Math.max(0, j0 - r); j <= Math.min(s.ny - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(s.nx - 1, i0 + r); i++) {
        const rang = valeurs[j * s.nx + i]! - 3, d = (i - i0) ** 2 + (j - j0) ** 2;
        if (rang >= 0 && d <= proche && v.locaux[rang]!.nom === p.local) { proche = d; local = rang; }
      }
      if (local !== null) return { sol, local };
    }
    return { sol: etages[0]?.sol ?? null, local: null };
  });
}

export interface EscalierProche {
  readonly id: number;
  readonly sens: "monter" | "descendre";
  /** Nom du niveau d'arrivée. */
  readonly niveau: string;
}
export interface MarcheClient {
  readonly depart: PlaceVisite & { readonly direction: Vec3 };
  /** Direction du plus long sol libre : le visiteur ne se retrouve pas face à un mur en arrivant. */
  degagement(place: PlaceVisite): Vec3;
  /** Un pas ; le long d'un obstacle, le visiteur glisse. `null` : rien ne laisse passer. */
  avancer(place: PlaceVisite, pas: { readonly x: number; readonly y: number }): PlaceVisite | null;
  nomNiveau(place: PlaceVisite): string;
  nomLocal(place: PlaceVisite): string | null;
  /** Rang du local dans `locaux`, `null` sur un sol sans local. */
  local(place: PlaceVisite): number | null;
  /** Arrivée directe dans un local, au point libre le plus proche de `pres` ; `null` s'il n'a pas de sol libre. */
  entrer(local: number, pres: { readonly x: number; readonly y: number }): PlaceVisite | null;
  /** Trajet à pied jusqu'à une place, par les montées s'il le faut ; `null` : aucun chemin. */
  rejoindre(place: PlaceVisite, but: PlaceVisite): TrajetClient | null;
  escaliers(place: PlaceVisite): readonly EscalierProche[];
  /** Trajet complet : jusqu'à l'escalier, puis sur les marches. */
  franchir(place: PlaceVisite, id: number): TrajetClient | null;
}
export interface TrajetClient {
  readonly points: readonly Vec3[];
  readonly arrivee: PlaceVisite;
}

/** Distance, en mètres, à laquelle le bouton d'un escalier apparaît. */
const PRES = 4;
/** Rayon où chercher le sol libre d'un local choisi sur le plan, en mètres. */
const RECHERCHE = 2;
/** Angles essayés le long d'un obstacle. */
const GLISSES = [0, 20, -20, 40, -40, 60, -60, 75, -75].map((d) => (d * Math.PI) / 180);

/** Prépare la marche ; `null` si le départ n'est pas sur un sol libre. */
export function ouvrirMarcheClient(v: VisiteClient): MarcheClient | null {
  const sols = v.sols.map(({ altitude, x0, y0, nx, ny, suites }) => {
    const valeurs = cellulesDuSol({ nx, ny, suites });
    const sol = valeurs.map((x) => (x > 2 ? x - 1 : x > 0 ? 1 : 0));
    const lu = solDepuisGrille(grilleDepuisCellules({ altitude, x0, y0, nx, ny, sol, locaux: v.locaux.map((_, k) => String(k)) }, (i) => valeurs[i]! >= 2));
    // Morceaux qui se touchent : un trajet existe toujours entre deux points du même ensemble.
    const ensemble = lu.morceaux.map((_, k) => k);
    const tete = (k: number): number => (ensemble[k] === k ? k : (ensemble[k] = tete(ensemble[k]!)));
    for (const c of lu.contacts) ensemble[tete(c.de)] = tete(c.vers);
    return { lu, ensemble: (p: Vec3) => { const r = lu.morceau(p); return r === null ? null : tete(r); } };
  });
  const nomDuSol = (rang: number): string => v.niveaux.find((n) => n.id === v.sols[rang]!.niveau)?.nom ?? "";

  const { sol: rangDepart, point: depart } = v.depart, sien = sols[rangDepart]?.lu;
  if (!sien || sien.morceau(depart) === null) return null;
  const degagement = ({ sol, point: p }: PlaceVisite): Vec3 => {
    const s = sols[sol]!.lu;
    let direction: Vec3 = { x: 1, y: 0, z: 0 }, loin = -1;
    for (let k = 0; k < 24; k++) {
      const d = { x: Math.cos((k * Math.PI) / 12), y: Math.sin((k * Math.PI) / 12), z: 0 };
      let l = 0;
      while (l < 30 && s.segmentLibre(p, { x: p.x + d.x * (l + 0.25), y: p.y + d.y * (l + 0.25) })) l += 0.25;
      if (l > loin) { loin = l; direction = d; }
    }
    return direction;
  };

  const bout = (e: MonteeClient, sol: number): Vec3 | null => (e.de === sol ? e.chemin[0]! : e.vers === sol ? e.chemin.at(-1)! : null);
  const franchir: MarcheClient["franchir"] = ({ sol, point: p }, id) => {
    const e = v.montees[id], b = e && bout(e, sol);
    const acces = b && sols[sol]!.lu.trajet(p, b, true);
    if (!acces) return null;
    const monte = e.de === sol, marches = monte ? e.chemin : [...e.chemin].reverse();
    const points = [...acces, ...marches].filter((q, i, t) => i === 0 || Math.hypot(q.x - t[i - 1]!.x, q.y - t[i - 1]!.y, q.z - t[i - 1]!.z) > TOL);
    return { points, arrivee: { sol: monte ? e.vers : e.de, point: marches.at(-1)! } };
  };
  const localDe: MarcheClient["local"] = ({ sol, point: p }) => {
    const rang = sols[sol]!.lu.morceau(p), local = rang === null ? null : sols[sol]!.lu.morceaux[rang]!.local;
    return local === null ? null : Number(local);
  };
  return {
    depart: { sol: rangDepart, point: depart, direction: degagement(v.depart) },
    degagement,
    avancer: ({ sol, point: p }, pas) => {
      const s = sols[sol]!.lu;
      for (const a of GLISSES) {
        const c = Math.cos(a), n = Math.sin(a);
        const q = { x: p.x + (pas.x * c - pas.y * n) * c, y: p.y + (pas.x * n + pas.y * c) * c, z: p.z };
        if (s.morceau(q) !== null && s.segmentLibre(p, q)) return { sol, point: q };
      }
      return null;
    },
    nomNiveau: ({ sol }) => nomDuSol(sol),
    nomLocal: (place) => {
      const l = localDe(place);
      return l === null ? null : v.locaux[l]!.nom || null;
    },
    local: localDe,
    entrer: (local, pres) => {
      let choix: PlaceVisite | null = null, proche = Infinity;
      sols.forEach(({ lu }, sol) => {
        for (const m of lu.morceaux) {
          if (m.local !== String(local)) continue;
          const point = lu.pointLibre(pres, RECHERCHE, m.rang)?.point, ecart = point ? Math.hypot(point.x - pres.x, point.y - pres.y) : Infinity;
          if (point && ecart < proche) { proche = ecart; choix = { sol, point }; }
        }
      });
      return choix;
    },
    rejoindre: (place, but) => {
      // Montées à prendre, au plus court à vol d'oiseau entre elles ; le trajet exact n'est calculé qu'une fois choisies.
      const ensemble = ({ sol, point: p }: PlaceVisite) => `${sol}:${sols[sol]!.ensemble(p)}`;
      const fin = ensemble(but), a = (p: Vec3, q: Vec3) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      const attente = [{ place, cout: 0, ids: [] as number[] }], faites = new Set<string>();
      let choix: { ids: number[]; cout: number } | null = null;
      while (attente.length) {
        attente.sort((x, y) => y.cout - x.cout);
        const ici = attente.pop()!;
        if (choix && ici.cout >= choix.cout) break;
        const zone = ensemble(ici.place);
        if (zone === fin) {
          const cout = ici.cout + a(ici.place.point, but.point);
          if (!choix || cout < choix.cout) choix = { ids: ici.ids, cout };
        }
        v.montees.forEach((e, id) => {
          const b = bout(e, ici.place.sol), sens = `${id}:${e.de === ici.place.sol}`;
          if (!b || faites.has(sens) || ensemble({ sol: ici.place.sol, point: b }) !== zone) return;
          faites.add(sens);
          const arrivee = e.de === ici.place.sol ? { sol: e.vers, point: e.chemin.at(-1)! } : { sol: e.de, point: e.chemin[0]! };
          const montee = e.chemin.reduce((l, p, k) => (k ? l + a(e.chemin[k - 1]!, p) : 0), 0);
          attente.push({ place: arrivee, cout: ici.cout + a(ici.place.point, b) + montee, ids: [...ici.ids, id] });
        });
      }
      if (!choix) return null;
      const points: Vec3[] = [place.point];
      let ici = place;
      for (const id of choix.ids) {
        const t = franchir(ici, id);
        if (!t) return null;
        points.push(...t.points.slice(1));
        ici = t.arrivee;
      }
      const reste = sols[ici.sol]!.lu.trajet(ici.point, but.point, true);
      return reste && { points: [...points, ...reste.slice(1)], arrivee: but };
    },
    escaliers: ({ sol, point: p }) => v.montees.flatMap((e, id) => {
      const b = bout(e, sol), ici = sols[sol]!.ensemble(p);
      if (!b || Math.hypot(b.x - p.x, b.y - p.y) > PRES || ici === null || sols[sol]!.ensemble(b) !== ici) return [];
      const autre = e.de === sol ? e.vers : e.de;
      return [{ id, sens: autre === e.vers ? "monter" as const : "descendre" as const, niveau: nomDuSol(autre) }];
    }),
    franchir,
  };
}
