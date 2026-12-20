/** G11. Résultats du calcul injecté par l’hôte, sans dépendance au moteur du dessin. */
type Absence = { readonly etat: "non-evaluee"; readonly motif: string };
type Evaluation<T> = Absence | { readonly etat: "evaluee"; readonly valeur: T };
export type Visibilite = "visible" | "masque" | "nuit";
export type InstantSolaire = Evaluation<{
  readonly soleil: { readonly hauteur: number; readonly azimut: number };
  readonly visibilite: Evaluation<Visibilite>;
  readonly mode: "utc" | "solaire" | "legale";
  readonly decalageMinutes: number | null;
}>;

const absence = (motif: string): Absence => ({ etat: "non-evaluee", motif });
const mesure = <T>(valeur: T) => ({ etat: "evaluee", valeur } as const);

export interface PeriodeSolaire {
  /** Bornes explicites, en millisecondes UTC. La longueur du jour civil peut varier. */
  readonly debutUtc: number;
  readonly finUtc: number;
}

export interface SiteSolaire extends PeriodeSolaire {
  readonly lon: number;
  readonly lat: number;
}

function memeLieu(a: SiteSolaire, b: SiteSolaire): boolean {
  return Number.isFinite(a.lon) && Math.abs(a.lon) <= 180 && Number.isFinite(a.lat) && Math.abs(a.lat) <= 90
    && a.lon === b.lon && a.lat === b.lat;
}

export interface PasSolaire extends SiteSolaire {
  /** Instant réellement évalué par le calcul de position. */
  readonly instantUtc: number;
  readonly position: InstantSolaire;
}

export interface DureeSolaire {
  readonly minutes: number;
  readonly pasMaxMinutes: number;
  readonly methode: "milieux-intervalles";
}

function periodeValide(p: PeriodeSolaire): boolean {
  return Number.isFinite(new Date(p.debutUtc).getTime()) && Number.isFinite(new Date(p.finUtc).getTime())
    && Number.isSafeInteger(p.debutUtc) && Number.isSafeInteger(p.finUtc)
    && Number.isSafeInteger(p.finUtc - p.debutUtc) && p.debutUtc < p.finUtc;
}

/** Estimation au milieu de chaque intervalle. Une série discontinue ne vaut
 * jamais une journée complète. Aucun décalage n'est déduit du navigateur. */
export function dureeAuSoleil(periode: SiteSolaire, pas: readonly PasSolaire[]): Evaluation<DureeSolaire> {
  if (!periodeValide(periode)) return absence("periode-invalide");
  let prochain = periode.debutUtc;
  let visible = 0;
  let maximum = 0;
  let jourObserve = false;
  for (const p of pas) {
    if (!p || !periodeValide(p) || p.debutUtc !== prochain || p.finUtc > periode.finUtc)
      return absence("couverture-incomplete");
    if (!memeLieu(periode, p)) return absence("lieu-incoherent");
    const duree = p.finUtc - p.debutUtc;
    if (p.instantUtc !== p.debutUtc + duree / 2) return absence("instant-incoherent");
    if (p.position.etat === "non-evaluee") return p.position;
    const { soleil, visibilite } = p.position.valeur;
    if (visibilite.etat === "non-evaluee") return visibilite;
    if (!Number.isFinite(soleil.hauteur) || Math.abs(soleil.hauteur) > 90
      || !Number.isFinite(soleil.azimut) || soleil.azimut < 0 || soleil.azimut >= 360
      || !["nuit", "visible", "masque"].includes(visibilite.valeur)
      || (soleil.hauteur <= 0) !== (visibilite.valeur === "nuit")) return absence("position-incoherente");
    if (soleil.hauteur > 0) jourObserve = true;
    if (visibilite.valeur === "visible") visible += duree;
    maximum = Math.max(maximum, duree);
    prochain = p.finUtc;
  }
  if (prochain !== periode.finUtc) return absence("couverture-incomplete");
  if (!jourObserve) return absence("jour-non-verifie");
  return mesure({ minutes: visible / 60_000, pasMaxMinutes: maximum / 60_000, methode: "milieux-intervalles" });
}

export interface IrradiationLue extends SiteSolaire {
  readonly valeur: number | null;
  readonly unite: string;
  readonly sourceId: string;
  readonly versionId: string;
  readonly qualifiee: boolean;
  readonly methode: string;
  readonly methodeValidee: boolean;
}

/** Seule une mesure fournie pour le lieu et la période lus peut être
 * présentée. Il n'existe aucune conversion d'une durée en irradiation. */
export function irradiationPeriode(periode: SiteSolaire, lecture: IrradiationLue | null): Evaluation<IrradiationLue> {
  if (!lecture || !lecture.sourceId?.trim() || !lecture.versionId?.trim()) return absence("source-absente");
  if (!memeLieu(periode, lecture)) return absence("lieu-incoherent");
  if (lecture.qualifiee !== true) return absence("source-non-qualifiee");
  if (lecture.methodeValidee !== true || !lecture.methode?.trim()) return absence("methode-non-validee");
  if (!periodeValide(periode) || lecture.debutUtc !== periode.debutUtc || lecture.finUtc !== periode.finUtc)
    return absence("periode-invalide");
  if (lecture.valeur === null || !Number.isFinite(lecture.valeur) || lecture.valeur < 0 || !lecture.unite?.trim())
    return absence("mesure-absente");
  return mesure({ ...lecture });
}

/** Contrat structurel de l’hôte. Aucun accès au noyau ni au fuseau local. */
type DateSite = { annee: number; mois: number; jour: number };
type Coordonnees = { lon: number; lat: number };
type Horloge = { mode: "utc" | "solaire" } | { mode: "legale"; fuseau: string };
type Jour = DateSite & {
  latitude: number; longitude: number; nord: number; horloge: Horloge;
  masques: null | { point: { x: number; y: number; z: number };
    maillages: readonly { positions: readonly number[]; triangles: readonly number[] }[] };
};
type Diagnostic = Absence & { instant: DateSite & { heure: number } };
type Point = { heure: number; hauteur: number; azimut: number; masque: boolean };
type Courbe = { mois: number; jour: number; points: readonly Point[] };
type Courbes = Evaluation<{ courses: readonly Courbe[]; indisponibles?: readonly Diagnostic[] }> &
  { indisponibles?: readonly Diagnostic[]; instant?: Diagnostic["instant"] };

export interface SoleilSite {
  calcul: {
    position(jour: Jour, heure: number): InstantSolaire;
    course(jour: Jour): Courbes;
  };
  /** L’hôte invalide la lecture à chaque changement d’instant ou de lieu. */
  jour: Jour;
  heure: number;
  /** Pas de la course native, fourni par l’hôte. */
  pasMinutes: number;
  provenanceMasques?: { sourceId: string; versionId: string };
  /** Période exacte du jour lu et conversions civiles des milieux des intervalles. */
  periode: (SiteSolaire & DateSite) | null;
  intervalles: readonly (PeriodeSolaire & { heure: number })[];
  irradiation: IrradiationLue | null;
  /** Vérification indépendante du simple échantillonnage, bornée dans le temps et l’espace. */
  nuitPolaire: (SiteSolaire & { verifiee: boolean; methode: string }) | null;
}

export function bilanSoleil(lieu: Coordonnees, entree?: SoleilSite) {
  if (!entree) return absence("calcul-absent");
  const { calcul, jour, heure, periode, pasMinutes, nuitPolaire } = entree;
  if (jour.longitude !== lieu.lon || jour.latitude !== lieu.lat) return absence("lieu-incoherent");
  if (!Number.isFinite(heure) || heure < 0 || heure > 24) return absence("heure-invalide");
  const position = calcul.position(jour, heure);
  const resultat = calcul.course(jour);
  const courbes = resultat.etat === "evaluee" ? resultat.valeur.courses : [];
  const diagnostics = (resultat.etat === "evaluee" ? resultat.valeur.indisponibles : resultat.indisponibles) ?? [];
  const memeJour = (d: Pick<DateSite, "mois" | "jour">) => d.mois === jour.mois && d.jour === jour.jour;
  const diagnostic = diagnostics.find(d => memeJour(d.instant));
  // Sans maillage, la position astronomique demeure lisible, sans supposer un horizon libre.
  const extrait: { heure: number; position: InstantSolaire }[] = [];
  if (resultat.etat === "non-evaluee" && ["masques-absents", "masques-invalides"].includes(resultat.motif)
    && Number.isInteger(pasMinutes) && pasMinutes > 0 && pasMinutes <= 1440) {
    for (let minute = 0; minute <= 1440; minute += pasMinutes) {
      const h = minute / 60;
      const p = calcul.position(jour, h);
      if (p.etat === "non-evaluee") {
        extrait.splice(0, extrait.length, { heure: h, position: p });
        break;
      }
      if (p.valeur.soleil.hauteur > 0) extrait.push({ heure: h, position: p });
    }
  }
  const valide = periode && memeJour(periode) && periode.annee === jour.annee && periodeValide(periode) && memeLieu(periode, { ...periode, ...lieu });
  const preuve = valide && !diagnostic && nuitPolaire?.verifiee === true && nuitPolaire.methode.trim()
    && memeLieu(periode, nuitPolaire) && nuitPolaire.debutUtc === periode.debutUtc && nuitPolaire.finUtc === periode.finUtc
    && !courbes.some(c => memeJour(c) && c.points.length) && !extrait.some(e => e.position.etat === "evaluee")
    && position.etat === "evaluee" && position.valeur.soleil.hauteur <= 0 ? nuitPolaire : null;
  let milieuDiurne = false;
  function auMilieu(i: SoleilSite["intervalles"][number]): PasSolaire {
    const instantUtc = i.debutUtc + (i.finUtc - i.debutUtc) / 2;
    const p = calcul.position(jour, i.heure);
    if (p.etat === "evaluee" && p.valeur.soleil.hauteur > 0) milieuDiurne = true;
    const civil = Date.UTC(jour.annee, jour.mois - 1, jour.jour) + Math.round(i.heure * 3_600_000);
    const incoherent = p.etat === "evaluee" && p.valeur.decalageMinutes !== null
      && civil - p.valeur.decalageMinutes * 60_000 !== instantUtc;
    return { ...lieu, debutUtc: i.debutUtc, finUtc: i.finUtc, instantUtc,
      position: incoherent ? absence("instant-incoherent") : p };
  }
  const milieux = valide ? entree.intervalles.map(auMilieu) : [];
  const controle = milieuDiurne ? null : preuve;
  const duree = !valide ? absence("periode-invalide") : preuve && milieuDiurne ? absence("position-incoherente")
    : diagnostic ?? (controle
    ? mesure({ minutes: 0, methode: controle.methode, pasMaxMinutes: null })
    : resultat.etat === "non-evaluee" ? absence(resultat.motif)
    : dureeAuSoleil(periode, milieux));
  const irradiation = !entree.irradiation ? absence("source-absente")
    : valide ? irradiationPeriode(periode, entree.irradiation) : absence("periode-invalide");
  return mesure({ jour, heure, position, courbes, diagnostics, extrait, controle, duree, irradiation, periode, pasMinutes,
    erreur: resultat.etat === "non-evaluee" ? resultat : null });
}
