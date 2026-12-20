/**
 * Quantités reproductibles depuis une révision (DA-16-10, recette B.17) : surfaces de pièces (calculées et
 * déclarées, écart signalé), murs (effectif, longueur d'axe, surface axe × hauteur quand la hauteur est connue),
 * ouvertures par classe, dalles (aire brute et nette), poteaux, escaliers, solides. Ordre déterministe par
 * identifiant : deux appels sur le même état donnent la même sortie.
 */
import { aire, aireNette, distance, intersectionSegments, longueurAxeMur, pointDansPolygone, projectionSurSegment, type Vec } from "./geometrie.js";
import type { ModeleAtelier } from "./modele.js";
import { niveauxOrdonnes, objetsDeClasse } from "./modele.js";
import { espacesTraversant, etendueEspace, niveauxTraverses, type EspaceTraversant } from "./espaces-volume.js";
import { preuvePourContour } from "./preuves-tremie.js";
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
  /** Motifs observés sur le périmètre de l’hôte, sans correction des points ni du métré de référence. */
  motifsHote?: MotifContourHote[];
  trous: {
    /** Rang à la lecture, pas identité persistante. À lire avec la dalle et l’empreinte du contour. */
    rang: number;
    empreinteContour: string;
    aireProjetee: number | null;
    anomalies: AnomalieTrouDalle[];
    /** Aucune qualification sans provenance native unique et contour valide. */
    fonction: "tremie-escalier" | null;
    escalierRetire?: true;
  }[];
}

export type AnomalieTrouDalle = "hote-invalide" | "contour-invalide" | "hors-dalle" | "recouvrement";

export type MotifContourHote = "sommets-insuffisants-ou-invalides" | "aire-invalide" | "segment-sous-tolerance"
  | "auto-croisement" | "contact-non-adjacent";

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

/** Explicite le refus déjà décidé par contourSimple, à partir de la même tolérance et du même périmètre. */
function motifsContourHote(contour: readonly Vec[], segments: readonly Cote[]): MotifContourHote[] {
  if (contour.length < 3 || contour.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    return ["sommets-insuffisants-ou-invalides"];
  }
  const motifs = new Set<MotifContourHote>();
  const surface = aire(contour);
  if (!Number.isFinite(surface) || surface <= 0) motifs.add("aire-invalide");
  if (segments.some(([a, b]) => distance(a, b) <= TOLERANCE_REDUCTEUR)) motifs.add("segment-sous-tolerance");
  for (const [i, c] of segments.entries()) for (let j = i + 2; j < segments.length; j++) {
    if (i === 0 && j === segments.length - 1) continue;
    const d = segments[j]!;
    if (!cotesEnContact(c, d)) continue;
    const croisement = intersectionSegments(c[0], c[1], d[0], d[1]);
    if (croisement !== null) {
      // Une intersection à l'intérieur des deux segments est un croisement, un bout commun un contact.
      const interieur = croisement.t > 0 && croisement.t < 1 && croisement.u > 0 && croisement.u < 1;
      motifs.add(interieur ? "auto-croisement" : "contact-non-adjacent");
    } else motifs.add("contact-non-adjacent");
  }
  return [...motifs];
}

/** Détail de lecture en plan : aucune réparation, aucun impact sur le net historique. */
export function detailsTrousDalles(etat: ModeleAtelier): DetailTrousDalle[] {
  return niveauxOrdonnes(etat).flatMap((niveau) => objetsDeClasse(etat, "dalle", niveau.id).sort(parId).flatMap((dalle) => {
    const { contour, trous } = dalle.params;
    if (!trous.length) return [];
    const exterieur = cotes(contour);
    const hoteValide = contourSimple(contour, exterieur);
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
    const details = candidats.map(({ trou, anomalies }, i): DetailTrousDalle["trous"][number] => {
      const preuve = anomalies.length ? undefined : preuvePourContour(dalle, trou);
      return {
        rang: i + 1, empreinteContour: empreinteDe(trou), aireProjetee: anomalies.length ? null : aire(trou), anomalies,
        fonction: preuve ? "tremie-escalier" : null,
        ...(preuve && (preuve.escalierRetire || etat.objets[preuve.escalierId]?.classe !== "escalier") ? { escalierRetire: true as const } : {}),
      };
    });
    const decompositionValide = details.every((d) => !d.anomalies.length);
    return [{
      dalleId: dalle.id,
      dalleNom: dalle.params.nom ?? dalle.id,
      niveauId: niveau.id,
      niveauNom: niveau.nom,
      aireBrute: hoteValide ? aire(contour) : null,
      aireVides: decompositionValide ? details.reduce((somme, trou) => somme + (trou.aireProjetee ?? 0), 0) : null,
      aireNette: decompositionValide ? aireNette(contour, trous) : null,
      ...(!hoteValide ? { motifsHote: motifsContourHote(contour, exterieur) } : {}),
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

export function quantites(etat: ModeleAtelier): Quantites {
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
      escaliers: objetsDeClasse(etat, "escalier", n.id).length,
      solides: objetsDeClasse(etat, "solide", n.id).length,
      solidesExacts: (() => { const se = objetsDeClasse(etat, "solide-exact", n.id); return { nombre: se.length, volume: arrondi(se.reduce((s, o) => s + o.params.volume, 0)) }; })(),
      ...espacesDuNiveau(etat, n.id),
    };
  });
  const somme = (f: (q: QuantitesNiveau) => number) => arrondi(niveaux.reduce((s, q) => s + f(q), 0));
  return {
    niveaux,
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
