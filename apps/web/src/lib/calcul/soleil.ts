/**
 * B9 — façade pure. Le noyau de soleil-l5 et les candidats UTC de F17 sont
 * fournis par l'hôte. Aucun accès à l'horloge, au réseau ou au fuseau local.
 */
export type NoyauSoleil = Pick<typeof import("@parcours/sandbox-planche-model"),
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
  | "heure-sautee" | "heure-repetee" | "decalage-indisponible" | "masques-absents" | "masques-invalides";
type Absence = { readonly etat: "non-evaluee"; readonly motif: MotifSoleil };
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

function verifierMasques(m: MasquesSoleil | null): Absence | null {
  if (!m) return absence("masques-absents");
  if (![m.point.x, m.point.y, m.point.z].every(Number.isFinite)) return absence("repere-invalide");
  for (const { positions, triangles } of m.maillages) {
    if (positions.length % 3 || !triangles.length || triangles.length % 3) return absence("masques-invalides");
    for (const x of positions) if (!Number.isFinite(x)) return absence("masques-invalides");
    for (const i of triangles) {
      if (!Number.isSafeInteger(i) || i < 0 || i >= positions.length / 3) return absence("masques-invalides");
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
    if (dec.etat === "non-evaluee") return dec;
    const soleil = noyau.positionSoleil({ annee, mois, jour, latitude, longitude, nord, heure, decalageMinutes: dec.valeur });
    // La position astronomique reste exploitable même sans maillage.
    const m = d.masques;
    const erreur = verifierMasques(m);
    const visibilite = soleil.hauteur <= 0 ? mesure("nuit" as const)
      : erreur ?? mesure(noyau.estMasque(noyau.silhouetteMasques(m!.point, m!.maillages, nord),
        soleil.azimut, soleil.hauteur) ? "masque" as const : "visible" as const);
    return mesure({ soleil, visibilite, mode: d.horloge.mode, decalageMinutes: dec.valeur });
  }

  function course(d: JourSoleil): EvaluationSoleil<ReturnType<NoyauSoleil["courseSolaire"]>> {
    const invalide = verifierJour(d) ?? verifierMasques(d.masques);
    if (invalide) return invalide;
    const { annee, mois, jour, latitude, longitude, nord } = d;
    // Le noyau traite null comme une heure solaire. Interrompre avant tout
    // repli en cas d'ambiguïté sur un seul pas de la course légale.
    const interruption = {};
    let erreur: Absence | undefined;
    try {
      return mesure(noyau.courseSolaire({
        point: d.masques!.point, maillages: d.masques!.maillages,
        annee, latitude, longitude, nord, journee: { mois, jour },
        decalage: (m, j, heure) => {
          const dec = decalage(d.horloge, instants, annee, m, j, heure);
          if (dec.etat === "non-evaluee") {
            erreur = dec;
            throw interruption;
          }
          return dec.valeur;
        },
      }));
    } catch (e) {
      if (e === interruption && erreur) return erreur;
      throw e;
    }
  }
  return { position, course };
}
