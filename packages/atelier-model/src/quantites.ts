/**
 * Quantités reproductibles depuis une révision (DA-16-10, recette B.17) : surfaces de pièces (calculées et
 * déclarées, écart signalé), murs (effectif, longueur d'axe, surface axe × hauteur quand la hauteur est connue),
 * ouvertures par classe, dalles (aire brute et nette), poteaux, escaliers, solides. Ordre déterministe par
 * identifiant : deux appels sur le même état donnent la même sortie.
 */
import { aire, aireNette, distance, intersectionSegments, longueurAxeMur, pointDansPolygone, projectionSurSegment, type Vec } from "./geometrie.js";
import { modeleAMetrer, type BlocNonEvalue } from "./quantites-blocs.js";
import { escalierEnVolume } from "./escaliers-volume.js";
import type { ModeleAtelier } from "./modele.js";
import { niveauxOrdonnes, objetsDeClasse } from "./modele.js";
import { espacesTraversant, etendueEspace, niveauxTraverses, type EspaceTraversant } from "./espaces-volume.js";
import { empreinteDe } from "./documents/empreinte.js";
import { TOLERANCE_AIRE_ABS, TOLERANCE_AIRE_REL, TOLERANCE_REDUCTEUR } from "./unites.js";

export interface QuantitePiece {
  id: string;
  code: string | null;
  nom: string;
  categorie: string | null;
  aireCalculee: number;
  aireDeclaree: number | null;
  /** Écart au-delà de la tolérance (D-012) : à signaler, jamais corrigé en silence. */
  ecartSignale: boolean;
  /** Hauteur propre déclarée et volume (aire calculée × hauteur), D-059 ; absents si la hauteur ne l'est pas. */
  hauteur?: number;
  volume?: number;
}

export interface QuantitesNiveau {
  niveauId: string;
  nom: string;
  elevation: number;
  pieces: QuantitePiece[];
  airePieces: number;
  murs: { nombre: number; longueurAxe: number; surfaceAxeHauteur: number; sansHauteur: number };
  ouvertures: { portes: number; fenetres: number; ouvertures: number };
  dalles: { nombre: number; aireBrute: number; aireNette: number; parUsage?: Record<string, { nombre: number; aireNette: number }> };
  toitures: { nombre: number; aire: number };
  poteaux: number;
  escaliers: number;
  /** Escaliers sans volume (référence de plan) : absents de la 3D, donc hors de `escaliers` (X-054) ; clé absente sans aucun. */
  escaliersNonComptes?: number;
  solides: number;
  /** Solides exacts (P2-1) : nombre et volume annoncé par le noyau (m³, arrondi). */
  solidesExacts: { nombre: number; volume: number };
  /**
   * Espaces du niveau (D-142) : aire calculée, étendue et volume quand la hauteur ou le niveau haut est connu,
   * niveaux traversés ; clé absente sans espace.
   */
  espaces?: { id: string; nom: string; aire: number; hauteur?: number; volume?: number; niveauxTraverses?: string[] }[];
  /** Espaces d'autres niveaux qui traversent celui-ci (vides, gaines) : signalés, aucune surface déduite. */
  traversants?: EspaceTraversant[];
}

export interface Quantites {
  niveaux: QuantitesNiveau[];
  /** Blocs dont le contenu ne se compte pas, ou pas en entier : les totaux ne les contiennent pas ; clé absente sinon. */
  blocsNonEvalues?: BlocNonEvalue[];
  totaux: { airePieces: number; murs: number; longueurMurs: number; portes: number; fenetres: number; ouvertures: number; dalles: number; aireDalles: number; poteaux: number; escaliers: number; pieces: number };
}

const arrondi = (v: number) => Math.round(v * 1e6) / 1e6;
const parId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export interface DetailTrousDalle {
  dalleId: string;
  dalleNom: string;
  niveauId: string;
  niveauNom: string;
  aireBrute: number | null;
  aireVides: number | null;
  aireNette: number | null;
  /** Sommets du contour répétés à la suite dans la source, lus une seule fois ; absent : aucun. */
  sommetsRepetes?: number;
  trous: {
    /** Rang à la lecture, pas identité persistante. À lire avec la dalle et l’empreinte du contour. */
    rang: number;
    empreinteContour: string;
    aireProjetee: number | null;
    anomalies: AnomalieTrouDalle[];
    /** LOD-4b : seule une déclaration persistée (trémie d'escalier, même contour) qualifie un trou ; sinon null, non évalué. */
    fonction: FonctionTrou | null;
  }[];
}

export interface FonctionTrou {
  nature: "tremie-escalier";
  escalierId: string;
}

export type AnomalieTrouDalle = "hote-invalide" | "contour-invalide" | "hors-dalle" | "recouvrement";

type Cote = readonly [Vec, Vec];
const cotes = (poly: readonly Vec[]): Cote[] => poly.map((q, i) => [q, poly[(i + 1) % poly.length]!] as const);

function cotesEnContact([a, b]: Cote, [c, d]: Cote): boolean {
  const tol = TOLERANCE_REDUCTEUR;
  if (Math.max(a.x, b.x) + tol < Math.min(c.x, d.x) || Math.max(c.x, d.x) + tol < Math.min(a.x, b.x)
    || Math.max(a.y, b.y) + tol < Math.min(c.y, d.y) || Math.max(c.y, d.y) + tol < Math.min(a.y, b.y)) return false;
  return intersectionSegments(a, b, c, d) !== null
    || projectionSurSegment(a, c, d).distance <= tol || projectionSurSegment(b, c, d).distance <= tol
    || projectionSurSegment(c, a, b).distance <= tol || projectionSurSegment(d, a, b).distance <= tol;
}

function contourSimple(poly: readonly Vec[], segments: Cote[]): boolean {
  if (poly.length < 3 || poly.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return false;
  const a = aire(poly);
  if (!Number.isFinite(a) || a <= 0 || segments.some(([p, q]) => distance(p, q) <= TOLERANCE_REDUCTEUR)) return false;
  return segments.every((c, i) => segments.every((d, j) => j <= i + 1 || (i === 0 && j === segments.length - 1) || !cotesEnContact(c, d)));
}

/**
 * Défaut du contour extérieur d'une dalle, celui qui fait `hote-invalide` ; `null` si le contour est lisible. Un sommet
 * répété à l'identique se retire sans changer ni la forme ni la surface ; les autres défauts se corrigent dans le plan.
 */
export type DefautContourDalle = "sommet-repete" | "sommets-confondus" | "croisement" | "sans-surface";

export function defautContourDalle(contour: readonly Vec[]): DefautContourDalle | null {
  if (contourSimple(contour, cotes(contour))) return null;
  const sans = sansSommetRepete(contour);
  if (sans.length < contour.length && contourSimple(sans, cotes(sans))) return "sommet-repete";
  // Un huit peut avoir une aire algébrique nulle : « sans surface » veut dire que tous les sommets sont sur une même ligne.
  const plat = (p: Vec, q: Vec) => sans.every((r) => Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)) <= TOLERANCE_REDUCTEUR * distance(p, q));
  if (sans.length < 3 || plat(sans[0]!, sans.reduce((loin, r) => (distance(sans[0]!, r) > distance(sans[0]!, loin) ? r : loin)))) return "sans-surface";
  return cotes(sans).some(([p, q]) => distance(p, q) <= TOLERANCE_REDUCTEUR) ? "sommets-confondus" : "croisement";
}

/** Contour sans ses sommets répétés à l'identique l'un après l'autre (le dernier et le premier se suivent aussi). */
export function sansSommetRepete<P extends Vec>(contour: readonly P[]): P[] {
  return contour.filter((q, i) => {
    const precedent = contour[(i + contour.length - 1) % contour.length]!;
    return contour.length < 2 || q.x !== precedent.x || q.y !== precedent.y;
  });
}

/** Détail de lecture en plan : aucune qualification d’usage, aucune réparation, aucun impact sur le net historique. */
export function detailsTrousDalles(etat: ModeleAtelier): DetailTrousDalle[] {
  return niveauxOrdonnes(etat).flatMap((niveau) => objetsDeClasse(etat, "dalle", niveau.id).sort(parId).flatMap((dalle) => {
    const { contour, trous } = dalle.params;
    if (!trous.length) return [];
    // Un sommet répété à la suite se lit une seule fois (décision du 25.12.2026), si l'aire reste exactement la même.
    const sansRepete = contour.filter((p, i) => { const q = contour[(i + 1) % contour.length]!; return p.x !== q.x || p.y !== q.y; });
    const lu = sansRepete.length >= 3 && aire(sansRepete) === aire(contour) ? sansRepete : contour;
    const exterieur = cotes(lu), sommetsRepetes = contour.length - lu.length;
    const hoteValide = contourSimple(lu, exterieur);
    const candidats = trous.map((trou) => {
      const segments = cotes(trou);
      const valide = contourSimple(trou, segments);
      const anomalies: AnomalieTrouDalle[] = [];
      if (!hoteValide) anomalies.push("hote-invalide");
      if (!valide) anomalies.push("contour-invalide");
      else if (hoteValide && (!trou.every((p) => pointDansPolygone(p, contour))
        || segments.some((c) => exterieur.some((d) => cotesEnContact(c, d))))) anomalies.push("hors-dalle");
      return { trou, segments, valide, anomalies };
    });
    for (const [i, a] of candidats.entries()) {
      if (!a.valide) continue;
      for (let j = i + 1; j < candidats.length; j++) {
        const b = candidats[j]!;
        if (!b.valide) continue;
        if (pointDansPolygone(a.trou[0]!, b.trou) || pointDansPolygone(b.trou[0]!, a.trou)
          || a.segments.some((c) => b.segments.some((d) => cotesEnContact(c, d)))) {
          if (!a.anomalies.includes("recouvrement")) a.anomalies.push("recouvrement");
          if (!b.anomalies.includes("recouvrement")) b.anomalies.push("recouvrement");
        }
      }
    }
    const empreintes = trous.map((trou) => empreinteDe(trou));
    // Une déclaration ne qualifie qu'un contour unique dans la dalle, déclaré une seule fois : rien n'est déduit.
    const fonctionDe = (e: string): FonctionTrou | null => {
      const decl = (dalle.params.fonctionsTrous ?? []).filter((f) => f.empreinteContour === e);
      return decl.length === 1 && etat.objets[decl[0]!.escalierId]?.classe === "escalier" && empreintes.filter((x) => x === e).length === 1 ? { nature: decl[0]!.nature, escalierId: decl[0]!.escalierId } : null;
    };
    const details = candidats.map(({ trou, anomalies }, i) => ({
      rang: i + 1, empreinteContour: empreintes[i]!, aireProjetee: anomalies.length ? null : aire(trou), anomalies, fonction: fonctionDe(empreintes[i]!),
    }));
    const decompositionValide = details.every((d) => !d.anomalies.length);
    return [{
      dalleId: dalle.id,
      dalleNom: dalle.params.nom ?? dalle.id,
      niveauId: niveau.id,
      niveauNom: niveau.nom,
      aireBrute: hoteValide ? aire(contour) : null,
      aireVides: decompositionValide ? details.reduce((somme, trou) => somme + (trou.aireProjetee ?? 0), 0) : null,
      aireNette: decompositionValide ? aireNette(contour, trous) : null,
      ...(sommetsRepetes ? { sommetsRepetes } : {}),
      trous: details,
    }];
  }));
}

function espacesDuNiveau(etat: ModeleAtelier, niveauId: string): Pick<QuantitesNiveau, "espaces" | "traversants"> {
  const espaces = objetsDeClasse(etat, "espace", niveauId)
    .sort(parId)
    .map((e) => {
      const a = arrondi(e.params.polygones.reduce((s, c) => s + aireNette(c.contour, c.trous), 0));
      const ext = etendueEspace(etat, e);
      const traverses = niveauxTraverses(etat, e);
      return { id: e.id, nom: e.params.nom, aire: a, ...(ext ? { hauteur: arrondi(ext[1] - ext[0]), volume: arrondi(a * (ext[1] - ext[0])) } : {}), ...(traverses.length ? { niveauxTraverses: traverses } : {}) };
    });
  const traversants = espacesTraversant(etat, niveauId);
  return { ...(espaces.length ? { espaces } : {}), ...(traversants.length ? { traversants } : {}) };
}

export function quantites(source: ModeleAtelier): Quantites {
  // Murs, ouvertures, dalles, poteaux et solides placés par un bloc : un par occurrence, à son échelle (X-073).
  const { modele: etat, nonEvalues } = modeleAMetrer(source);
  const niveaux: QuantitesNiveau[] = niveauxOrdonnes(etat).map((n) => {
    const pieces = objetsDeClasse(etat, "piece", n.id)
      .sort(parId)
      .map((p) => {
        const aireCalculee = arrondi(aireNette(p.params.contour, p.params.trous));
        const aireDeclaree = p.params.aireDeclaree?.value ?? null;
        const ecart = aireDeclaree === null ? 0 : Math.abs(aireDeclaree - aireCalculee);
        return {
          id: p.id,
          code: p.params.code,
          nom: p.params.nom,
          categorie: p.params.categorie,
          aireCalculee,
          aireDeclaree,
          ecartSignale: aireDeclaree !== null && ecart > Math.max(TOLERANCE_AIRE_ABS, TOLERANCE_AIRE_REL * Math.max(aireDeclaree, aireCalculee)),
          ...(p.params.hauteur ? { hauteur: p.params.hauteur.value, volume: arrondi(aireCalculee * p.params.hauteur.value) } : {}),
        };
      });
    const murs = objetsDeClasse(etat, "mur", n.id).sort(parId);
    let longueurAxe = 0;
    let surfaceAxeHauteur = 0;
    let sansHauteur = 0;
    for (const m of murs) {
      const l = longueurAxeMur(m.params); // mur courbe : longueur de l'arc (D-086)
      longueurAxe += l;
      if (m.params.hauteur) surfaceAxeHauteur += l * m.params.hauteur.value;
      else sansHauteur++;
    }
    const dalles = objetsDeClasse(etat, "dalle", n.id);
    const toitures = objetsDeClasse(etat, "toiture", n.id);
    const escaliers = objetsDeClasse(etat, "escalier", n.id);
    const construits = escaliers.filter(escalierEnVolume).length;
    return {
      niveauId: n.id,
      nom: n.nom,
      elevation: n.elevation,
      pieces,
      airePieces: arrondi(pieces.reduce((s, p) => s + p.aireCalculee, 0)),
      murs: { nombre: murs.length, longueurAxe: arrondi(longueurAxe), surfaceAxeHauteur: arrondi(surfaceAxeHauteur), sansHauteur },
      ouvertures: {
        portes: objetsDeClasse(etat, "porte", n.id).length,
        fenetres: objetsDeClasse(etat, "fenetre", n.id).length,
        ouvertures: objetsDeClasse(etat, "ouverture", n.id).length,
      },
      dalles: {
        nombre: dalles.length,
        aireBrute: arrondi(dalles.reduce((s, d) => s + aire(d.params.contour), 0)),
        aireNette: arrondi(dalles.reduce((s, d) => s + aireNette(d.params.contour, d.params.trous), 0)),
        // Par usage déclaré (D-059), seulement si au moins une dalle en porte un ; « non-renseigne » pour les autres.
        ...(dalles.some((d) => d.params.usage)
          ? {
              parUsage: Object.fromEntries(
                Object.entries(
                  [...dalles].sort(parId).reduce<Record<string, { nombre: number; aireNette: number }>>((acc, d) => {
                    const k = d.params.usage ?? "non-renseigne";
                    const q = acc[k] ?? { nombre: 0, aireNette: 0 };
                    acc[k] = { nombre: q.nombre + 1, aireNette: arrondi(q.aireNette + aireNette(d.params.contour, d.params.trous)) };
                    return acc;
                  }, {}),
                ).sort(([a], [b]) => (a < b ? -1 : 1)),
              ),
            }
          : {}),
      },
      toitures: { nombre: toitures.length, aire: arrondi(toitures.reduce((s, t) => s + aireNette(t.params.contour, t.params.trous), 0)) },
      poteaux: objetsDeClasse(etat, "poteau", n.id).length,
      escaliers: construits,
      ...(construits < escaliers.length ? { escaliersNonComptes: escaliers.length - construits } : {}),
      solides: objetsDeClasse(etat, "solide", n.id).length,
      solidesExacts: (() => { const se = objetsDeClasse(etat, "solide-exact", n.id); return { nombre: se.length, volume: arrondi(se.reduce((s, o) => s + o.params.volume, 0)) }; })(),
      ...espacesDuNiveau(etat, n.id),
    };
  });
  const somme = (f: (q: QuantitesNiveau) => number) => arrondi(niveaux.reduce((s, q) => s + f(q), 0));
  return {
    niveaux,
    ...(nonEvalues.length ? { blocsNonEvalues: nonEvalues } : {}),
    totaux: {
      airePieces: somme((q) => q.airePieces),
      murs: somme((q) => q.murs.nombre),
      longueurMurs: somme((q) => q.murs.longueurAxe),
      portes: somme((q) => q.ouvertures.portes),
      fenetres: somme((q) => q.ouvertures.fenetres),
      ouvertures: somme((q) => q.ouvertures.ouvertures),
      dalles: somme((q) => q.dalles.nombre),
      aireDalles: somme((q) => q.dalles.aireNette),
      poteaux: somme((q) => q.poteaux),
      escaliers: somme((q) => q.escaliers),
      pieces: somme((q) => q.pieces.length),
    },
  };
}
