/**
 * B9 — façade pure. Le noyau de soleil-l5 et les candidats UTC de F17 sont
 * fournis par l'hôte. Aucun accès à l'horloge, au réseau ou au fuseau local.
 */
import { auPole, azimutDeDirection } from "@parcours/core-geometry";

export type NoyauSoleil = Pick<typeof import("@parcours/core-geometry"),
  "positionSoleil" | "silhouetteMasques" | "estMasque" | "courseSolaire">;

type Point = Parameters<NoyauSoleil["silhouetteMasques"]>[0];
type Maillages = Parameters<NoyauSoleil["silhouetteMasques"]>[1];
export type MasquesSoleil = {
  /** Point et sommets en mètres dans le même repère. [] signifie horizon vérifié dégagé. */
  readonly point: Point;
  readonly maillages: Maillages;
};
export type HorlogeSoleil =
  | { readonly mode: "solaire" | "utc" }
  | { readonly mode: "legale"; readonly fuseau: string };
export type JourSoleil = {
  readonly annee: number; readonly mois: number; readonly jour: number;
  readonly latitude: number; readonly longitude: number;
  /** Angle horaire du nord vrai depuis +Y, en degrés. */
  readonly nord: number;
  readonly horloge: HorlogeSoleil;
  readonly masques: MasquesSoleil | null;
};

export type InstantsSolaires = (fuseau: string, annee: number, mois: number, jour: number, heure: number) =>
  readonly { readonly utc: number; readonly minutes: number }[] | null | undefined;
export type MotifSoleil = "date-invalide" | "heure-invalide" | "repere-invalide" | "zone-inconnue"
  | "heure-sautee" | "heure-repetee" | "decalage-indisponible" | "masques-absents" | "masques-invalides" | "azimut-indefini";
type InstantCivil = { readonly annee: number; readonly mois: number; readonly jour: number; readonly heure: number };
type Absence = { readonly etat: "non-evaluee"; readonly motif: MotifSoleil; readonly instant?: InstantCivil };
export type DiagnosticCourse = Absence & { readonly instant: InstantCivil };
type Course = ReturnType<NoyauSoleil["courseSolaire"]> & { readonly indisponibles?: readonly DiagnosticCourse[] };
export type EvaluationSoleil<T> = { readonly etat: "evaluee"; readonly valeur: T } | Absence;
const absence = (motif: MotifSoleil): Absence => ({ etat: "non-evaluee", motif });
const mesure = <T>(valeur: T) => ({ etat: "evaluee", valeur } as const);

function verifierJour(d: JourSoleil): Absence | null {
  const date = new Date(Date.UTC(d.annee, d.mois - 1, d.jour));
  if (date.getUTCFullYear() !== d.annee || date.getUTCMonth() + 1 !== d.mois || date.getUTCDate() !== d.jour)
    return absence("date-invalide");
  if (![d.longitude, d.latitude, d.nord].every(Number.isFinite) || Math.abs(d.longitude) > 180
    || Math.abs(d.latitude) > 90 || d.nord < 0 || d.nord >= 360) return absence("repere-invalide");
  return null;
}

// Double aire divisée par le carré de la plus longue arête, sans unité.
// Marge de 16 epsilon machine pour les soustractions et produits arrondis.
const TOLERANCE_ALIGNEMENT = 16 * Number.EPSILON;

function verifierMasques(m: MasquesSoleil | null): Absence | null {
  if (!m) return absence("masques-absents");
  if (![m.point.x, m.point.y, m.point.z].every(Number.isFinite)) return absence("repere-invalide");
  for (const { positions, triangles } of m.maillages) {
    if (positions.length % 3 || !triangles.length || triangles.length % 3) return absence("masques-invalides");
    for (const x of positions) if (!Number.isFinite(x)) return absence("masques-invalides");
    for (const i of triangles) {
      if (!Number.isSafeInteger(i) || i < 0 || i >= positions.length / 3) return absence("masques-invalides");
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i]! * 3, b = triangles[i + 1]! * 3, c = triangles[i + 2]! * 3;
      if (a === b || a === c || b === c) return absence("masques-invalides");
      const ux = positions[b]! - positions[a]!, uy = positions[b + 1]! - positions[a + 1]!, uz = positions[b + 2]! - positions[a + 2]!;
      const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
      const doubleAire = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      const echelle = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(vx - ux, vy - uy, vz - uz));
      if (!Number.isFinite(doubleAire) || !Number.isFinite(echelle) || echelle === 0
        || doubleAire / echelle / echelle <= TOLERANCE_ALIGNEMENT) return absence("masques-invalides");
    }
  }
  return null;
}

function decalage(h: HorlogeSoleil, instants: InstantsSolaires | null, annee: number,
  mois: number, jour: number, heure: number): EvaluationSoleil<number | null> {
  if (!Number.isFinite(heure) || heure < 0 || heure > 24) return absence("heure-invalide");
  if (h.mode === "solaire") return mesure(null);
  if (h.mode === "utc") return mesure(0);
  if (h.mode !== "legale" || !h.fuseau?.trim() || !instants) return absence("zone-inconnue");
  const choix = instants(h.fuseau, annee, mois, jour, heure);
  if (choix === undefined) return absence("zone-inconnue");
  if (!choix) return absence("decalage-indisponible");
  if (!choix.length) return absence("heure-sautee");
  if (choix.length !== 1) return absence("heure-repetee");
  const { minutes, utc } = choix[0]!;
  const civil = Date.UTC(annee, mois - 1, jour) + Math.round(heure * 3_600_000);
  if (!Number.isInteger(minutes) || Math.abs(minutes) > 840 || utc !== civil - minutes * 60_000)
    return absence("decalage-indisponible");
  return mesure(minutes);
}

export function creerCalculSoleil(noyau: NoyauSoleil, instants: InstantsSolaires | null) {
  function position(d: JourSoleil, heure: number) {
    const invalide = verifierJour(d);
    if (invalide) return invalide;
    const { annee, mois, jour, latitude, longitude, nord } = d;
    const dec = decalage(d.horloge, instants, annee, mois, jour, heure);
    if (dec.etat === "non-evaluee") return { ...dec, instant: { annee, mois, jour, heure } };
    const soleil = noyau.positionSoleil({ annee, mois, jour, latitude, longitude, nord, heure, decalageMinutes: dec.valeur });
    // La position astronomique reste exploitable même sans maillage.
    const m = d.masques;
    const erreur = verifierMasques(m);
    const visibilite = soleil.hauteur <= 0 ? mesure("nuit" as const)
      : erreur ?? mesure(noyau.estMasque(noyau.silhouetteMasques(m!.point, m!.maillages, nord),
        // Au pôle et au zénith, l'azimut n'est pas évalué : la silhouette se lit dans la direction du soleil.
        soleil.azimut ?? azimutDeDirection(soleil.direction, nord), soleil.hauteur) ? "masque" as const : "visible" as const);
    return mesure({ soleil, visibilite, mode: d.horloge.mode, decalageMinutes: dec.valeur });
  }

  function course(d: JourSoleil): EvaluationSoleil<Course> & { readonly indisponibles?: readonly DiagnosticCourse[] } {
    const invalide = verifierJour(d) ?? verifierMasques(d.masques);
    if (invalide) return invalide;
    // Une course se trace par azimut : à un pôle, il n'existe pas. Le dire, plutôt que rendre une course vide.
    if (auPole(d.latitude)) return absence("azimut-indefini");
    const { annee, mois, jour, latitude, longitude, nord } = d;
    // L5 parcourt toutes les dates en un appel. Une courbe dont un seul pas
    // est irrésolu est entièrement exclue, y compris ses périodes masquées.
    const indisponibles: DiagnosticCourse[] = [];
    const resultat = noyau.courseSolaire({
      point: d.masques!.point, maillages: d.masques!.maillages,
      annee, latitude, longitude, nord, journee: { mois, jour },
      decalage: (m, j, heure) => {
        const dec = decalage(d.horloge, instants, annee, m, j, heure);
        if (dec.etat === "evaluee") return dec.valeur;
        if (!indisponibles.some(d => d.instant.mois === m && d.instant.jour === j))
          indisponibles.push({ ...dec, instant: { annee, mois: m, jour: j, heure } });
        // L5 ne propose pas de saut de date. Son résultat intermédiaire
        // pour cette date ne doit en aucun cas sortir de la façade.
        return null;
      },
    });
    if (!indisponibles.length) return mesure(resultat);
    const courses = resultat.courses.filter(c =>
      !indisponibles.some(d => d.instant.mois === c.mois && d.instant.jour === c.jour));
    if (!courses.length) {
      // Course vide sans diagnostic pour le jour demandé : le premier jour
      // irrésolu porte l’état, jamais un objet sans `etat`.
      const cause = indisponibles.find(d => d.instant.mois === mois && d.instant.jour === jour) ?? indisponibles[0]!;
      return { ...cause, indisponibles };
    }
    return mesure({ ...resultat, courses, indisponibles });
  }
  return { position, course };
}
