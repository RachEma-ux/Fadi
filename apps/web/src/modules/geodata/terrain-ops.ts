/**
 * Logique pure de l'interface du terrain haute résolution (plan v1.0, lot TER-05, Issue #381) : arrondi d'une altitude à la
 * précision que la source permet, portée de la légende (verrouillée sur la version ou adaptée à la vue, toujours dite),
 * équidistances proposées (jamais sous le seuil TER-D17), pas d'un profil, tracé SVG d'un profil (lacunes jamais
 * comblées, points interpolés distingués). Aucun DOM, aucun appel serveur.
 *
 * Une valeur absente reste absente (« non évaluée », jamais zéro) ; aucune précision n'est inventée : sans précision
 * mesurée ni déclarée, l'altitude est donnée au mètre.
 */
import { EQUIDISTANCES, secteurOrientation, verifierEquidistance, type AbsenceRelief, type LangueNombres, type ReferenceVerticale } from "@parcours/geodata-model";
import type { JeuTerrainRecu, ProfilRecu, SourceTerrainRecue } from "./client";

export type NaturePrecision = "mesuree" | "declaree" | "non-evaluee";

/** Précision verticale retenue : RMSEz mesurée d'abord, sinon précision déclarée par le producteur, sinon non évaluée. */
export function precisionSupportee(s: Pick<SourceTerrainRecue, "qualite" | "precisionDeclaree">): { valeur: number | null; nature: NaturePrecision } {
  if (s.qualite.rmsez !== null && Number.isFinite(s.qualite.rmsez)) return { valeur: s.qualite.rmsez, nature: "mesuree" };
  const d = s.precisionDeclaree?.verticaleM ?? null;
  if (d !== null && Number.isFinite(d)) return { valeur: d, nature: "declaree" };
  return { valeur: null, nature: "non-evaluee" };
}

/** Décimales qu'une précision autorise : jamais plus fine que la source (au mètre si elle n'est pas évaluée). */
export function decimalesPour(precision: number | null): number {
  if (precision === null || !(precision > 0)) return 0;
  if (precision < 0.05) return 2;
  if (precision < 0.5) return 1;
  return 0;
}

/** Nombre au format français (virgule décimale, espace fine pour les milliers), ou anglais sous `translate="no"` (`langueNombres`). */
export function nombreFr(v: number, decimales: number, langue: LangueNombres = "fr"): string {
  const [ent, dec] = Math.abs(v).toFixed(decimales).split(".");
  const groupe = ent!.replace(/\B(?=(\d{3})+(?!\d))/g, langue === "en" ? "," : " ");
  return `${v < 0 && Number(Math.abs(v).toFixed(decimales)) !== 0 ? "−" : ""}${groupe}${dec ? `${langue === "en" ? "." : ","}${dec}` : ""}`;
}

/** Altitude arrondie à la précision de sa source, avec l'unité ; null → « non évaluée ». */
export function formaterAltitude(v: number | null, s: Pick<SourceTerrainRecue, "qualite" | "precisionDeclaree">, langue: LangueNombres = "fr"): string {
  if (v === null || !Number.isFinite(v)) return "non évaluée";
  return `${nombreFr(v, decimalesPour(precisionSupportee(s).valeur), langue)} m`;
}

/** Hauteur au-dessus du sol, arrondie à la moins précise des deux sources (GEO-245) ; null → « non évaluée ». */
export function formaterHauteur(h: number | null, mnt: Pick<SourceTerrainRecue, "qualite" | "precisionDeclaree">, mns: Pick<SourceTerrainRecue, "qualite" | "precisionDeclaree">, langue: LangueNombres = "fr"): string {
  if (h === null || !Number.isFinite(h)) return "non évaluée";
  return `${nombreFr(h, Math.min(...[mnt, mns].map((s) => decimalesPour(precisionSupportee(s).valeur))), langue)} m`;
}

/** Écart entre deux jeux, signe toujours écrit : « +2 m », « −1 m » ; nul une fois arrondi, il n'a pas de signe. */
export function formaterEcart(e: number | null, a: Pick<SourceTerrainRecue, "qualite" | "precisionDeclaree">, b: Pick<SourceTerrainRecue, "qualite" | "precisionDeclaree">, langue: LangueNombres = "fr"): string {
  if (e === null || !Number.isFinite(e)) return "non évalué";
  const n = nombreFr(e, Math.min(...[a, b].map((s) => decimalesPour(precisionSupportee(s).valeur))), langue);
  return /[1-9]/.test(n) ? `${e > 0 ? "+" : ""}${n} m` : `${n.replace("−", "")} m`;
}

/** Jeux publiés qui couvrent le centre de la vue, hors le jeu affiché, une seule fois chacun : ceux qu'on peut lui comparer. */
export function jeuxComparables<T extends Pick<JeuTerrainRecu, "versionId" | "couverture">>(jeux: readonly T[], vue: readonly [number, number, number, number] | null, affiche: string): T[] {
  if (!vue) return [];
  const [lon, lat] = [(vue[0] + vue[2]) / 2, (vue[1] + vue[3]) / 2], vus = new Set([affiche]);
  return jeux.filter((j) => {
    const e = empriseGeometrie(j.couverture);
    if (vus.has(j.versionId) || !e || lon < e[0] || lon > e[2] || lat < e[1] || lat > e[3]) return false;
    vus.add(j.versionId);
    return true;
  });
}

/** Part d'une zone en pour cent ; une part non nulle ne se lit jamais « 0 % », ni une part incomplète « 100 % ». */
export function partFr(n: number, total: number): string {
  if (!(total > 0)) return "non évaluée";
  const p = (n / total) * 100;
  if (n > 0 && p < 0.1) return "moins de 0,1 %";
  return `${nombreFr(n < total && p > 99.9 ? 99.9 : p, p < 10 || p > 99 ? 1 : 0).replace(/,0$/, "")} %`;
}

/** Référence verticale lisible ; une référence non déclarée est dite telle quelle (aucune n'est supposée). */
export function texteReference(r: ReferenceVerticale): string {
  if (r.statut !== "declaree") return "non déclarée";
  return r.code ? `${r.libelle} (${r.code})` : r.libelle;
}

export const LIBELLES_QUALITE: Record<SourceTerrainRecue["qualite"]["etat"], string> = {
  "non-evaluee": "non évaluée",
  conforme: "conforme aux cibles",
  "non-conforme": "non conforme aux cibles",
  "sans-cible": "mesurée, sans cible",
};

/** Lignes « Sources et précision » (libellé, valeur) d'une source ; une valeur absente est « non évaluée » ou « non déclarée ». */
export function lignesSource(s: SourceTerrainRecue): [string, string][] {
  const m = (v: number | null) => (v === null ? "non évaluée" : `${nombreFr(v, 3)} m`);
  // Une seule ligne « Précision » (TER-09) : mesurée si un contrôle existe, sinon celle du producteur, sinon non évaluée ;
  // l'état du contrôle n'est ajouté que s'il en existe un (jamais « non évaluée » répété).
  const precision = s.qualite.n > 0
    ? `RMSEz ${m(s.qualite.rmsez)} · P95 ${m(s.qualite.p95)} · ${s.qualite.n} points`
    : s.precisionDeclaree ? s.precisionDeclaree.texte : "non évaluée (aucun point de contrôle)";
  return [
    ["Jeu", s.titre],
    ["Produit", s.produit === "MNT" ? "MNT (terrain nu)" : "MNS (surface, bâtiments et végétation compris)"],
    ["Date des données", s.date ?? "non déclarée"],
    ["Pas de la grille", `${nombreFr(s.pas.metres, s.pas.metres < 1 ? 2 : 1)} m`],
    ["Référence verticale", texteReference(s.referenceVerticale)],
    [s.qualite.n > 0 ? "Précision mesurée" : s.precisionDeclaree ? "Précision du producteur" : "Précision", precision],
    ...(s.qualite.n > 0 ? [["Contrôle", LIBELLES_QUALITE[s.qualite.etat]] as [string, string]] : []),
    ["Publiée le", s.publieeLe.slice(0, 10)],
    ["Attribution", s.attribution],
    ["Licence", s.licence.nom],
    ...(s.doi ? [["DOI", s.doi] as [string, string]] : []),
    ...(s.acces === "a-la-demande" ? [["Accès", "fond mondial lu à la demande (emprise affichée seulement)"] as [string, string]] : []),
  ];
}

/**
 * Résumé lisible d'une source en une ligne (TER-09) : « GEDTM30 v1.2 · 30 m · précision de plusieurs mètres ». Le nom
 * court est le titre avant son tiret ; la précision est la mesurée, sinon celle du producteur, sinon celle de l'étiquette
 * d'un modèle mondial, sinon « précision non évaluée ».
 */
export function partiesResumeSource(s: SourceTerrainRecue): { nom: string; pas: string; precision: string } {
  const nom = s.titre.split(" — ")[0]!.trim();
  const pas = `${nombreFr(s.pas.metres, s.pas.metres < 1 ? 2 : 0)} m`;
  const p = precisionSupportee(s);
  const precision = p.nature === "mesuree" && p.valeur !== null ? `précision mesurée ${nombreFr(p.valeur, 2)} m`
    : s.niveau === "mondial" ? "précision de plusieurs mètres"
    : p.nature === "declaree" && p.valeur !== null ? `précision déclarée ${nombreFr(p.valeur, 2)} m` : "précision non évaluée";
  return { nom, pas, precision };
}
export const resumeSource = (s: SourceTerrainRecue): string => { const r = partiesResumeSource(s); return `${r.nom} · ${r.pas} · ${r.precision}`; };

/** Compte ce que le profil reçu permet de contrôler, pas la précision du relief ni une couverture surfacique. */
export function bilanControleProfil(points: ProfilRecu["points"]): { natifs: number; interpoles: number; sansAltitude: number } | null {
  if (points.length === 0) return null;
  const bilan = { natifs: 0, interpoles: 0, sansAltitude: 0 };
  for (const p of points) {
    if (p.altitude === null || !Number.isFinite(p.altitude)) bilan.sansAltitude += 1;
    else if (p.interpolee) bilan.interpoles += 1;
    else bilan.natifs += 1;
  }
  return bilan;
}

export interface LacuneProfil { readonly cause: AbsenceRelief | null; readonly debut: number; readonly fin: number }

/** Suites de points sans altitude, séparées dès que la cause change ; une cause non reçue reste null, jamais devinée. */
export function lacunesParCause(points: ProfilRecu["points"]): LacuneProfil[] {
  const suites: { cause: AbsenceRelief | null; debut: number; fin: number }[] = [];
  let suivie = false;
  for (const p of points) {
    if (p.altitude !== null) { suivie = false; continue; }
    const cause = p.absence ?? null, derniere = suites.at(-1);
    if (suivie && derniere?.cause === cause) derniere.fin = p.chainage;
    else suites.push({ cause, debut: p.chainage, fin: p.chainage });
    suivie = true;
  }
  return suites;
}

export type ModeLegende = "verrouillee" | "adaptee";
export interface PorteeLegende {
  readonly mode: ModeLegende;
  readonly plage: readonly [number, number] | null;
  readonly libelle: string;
  /** Zone d'étude dont les altitudes fixent la légende (portée « zone ») ; null pour la vue ou la version. */
  readonly zone: string | null;
}

/**
 * Portée de la légende d'altitude, toujours dite : verrouillée sur la plage de la version (comparable d'une vue à l'autre),
 * ou adaptée aux altitudes de la vue courante ou d'une zone d'étude (contraste local, non comparable). Sans plage connue :
 * « non évaluée ».
 */
export function porteeLegende(mode: ModeLegende, plageJeu: readonly [number, number] | null, adaptee: { readonly plage: readonly [number, number]; readonly zone: string | null } | null): PorteeLegende {
  if (mode === "adaptee" && adaptee && adaptee.plage[1] > adaptee.plage[0]) {
    return adaptee.zone
      ? { mode, plage: adaptee.plage, zone: adaptee.zone, libelle: "Légende adaptée à la zone d'étude (couleurs non comparables d'une zone à l'autre) :" }
      : { mode, plage: adaptee.plage, zone: null, libelle: "Légende adaptée à la vue courante : couleurs non comparables d'une vue à l'autre" };
  }
  if (mode === "adaptee") return { mode, plage: plageJeu, zone: null, libelle: "Adaptation indisponible : légende verrouillée sur la version" };
  return { mode, plage: plageJeu, zone: null, libelle: plageJeu ? "Légende verrouillée sur la plage complète de la version" : "Plage de la version non évaluée" };
}

/** Graduations régulières d'une légende (bornes comprises). */
export function graduations(min: number, max: number, n = 5): number[] {
  if (!(max > min) || n < 2) return [min];
  return Array.from({ length: n }, (_, i) => min + ((max - min) * i) / (n - 1));
}

/** Dégradé CSS d'une palette continue (légende). */
export const degrade = (palette: readonly string[]) => `linear-gradient(to right, ${palette.join(", ")})`;

/**
 * Équidistances proposées pour une version : celles de la liste qui respectent le seuil de précision (TER-D17) et qu'une
 * équidistance calculée divise ; le seuil lui-même s'il est hors liste et calculé. Jamais une valeur sous le seuil.
 */
export function equidistancesProposees(minimum: number, calculees: readonly number[]): number[] {
  const divisible = (e: number) => calculees.some((b) => b > 0 && b <= e + 1e-9 && Math.abs(e / b - Math.round(e / b)) < 1e-6);
  const candidats = new Set<number>([...EQUIDISTANCES, minimum, ...calculees]);
  return [...candidats].filter((e) => verifierEquidistance(e, minimum).ok && divisible(e)).sort((a, b) => a - b);
}

/** Longueur approchée d'une polyligne WGS 84 (haversine, rayon moyen), en mètres : seulement pour choisir un pas. */
export function longueurApprochee(sommets: readonly (readonly [number, number])[]): number {
  const R = 6_371_008.8, rad = Math.PI / 180;
  let l = 0;
  for (let i = 1; i < sommets.length; i++) {
    const [a, b] = [sommets[i - 1]!, sommets[i]!];
    const dl = (b[1] - a[1]) * rad, dg = (b[0] - a[0]) * rad;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dg / 2) ** 2;
    l += 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return l;
}

/**
 * Pas d'échantillonnage d'un profil : le pas natif le plus fin des jeux (jamais plus serré : ce serait de l'interpolation
 * présentée comme mesure), élargi pour rester sous `maxPoints` points ; arrondi à une valeur lisible (1, 2, 2,5, 5 × 10ⁿ).
 */
export function pasProfil(longueurM: number, pasNatifMin: number | null, maxPoints = 2000): number {
  const base = Math.max(pasNatifMin ?? 1, longueurM / maxPoints, 0.05);
  const p = 10 ** Math.floor(Math.log10(base));
  for (const f of [1, 2, 2.5, 5, 10]) if (f * p >= base - 1e-12) return Number((f * p).toPrecision(6));
  return base;
}

export interface TraceProfil {
  /** Segments continus du tracé ; `interpolee` : tous leurs points sont plus serrés que le pas natif (trait pointillé). */
  readonly segments: readonly { readonly d: string; readonly interpolee: boolean }[];
  readonly min: number | null;
  readonly max: number | null;
  readonly longueur: number;
  /** Abscisse SVG d'un chaînage (repères de transitions et de lacunes). */
  x(chainage: number): number;
  y(altitude: number): number;
}

/** Altitudes la plus basse et la plus haute d'une coupe ; vide quand aucune n'est mesurée. */
export function bornesAltitude(points: ProfilRecu["points"]): number[] {
  const valeurs = points.filter((p) => p.altitude !== null).map((p) => p.altitude!);
  return valeurs.length ? [Math.min(...valeurs), Math.max(...valeurs)] : [];
}

/**
 * Tracé SVG d'un profil dans un cadre (marges comprises) : une lacune (altitude absente) coupe le trait, jamais comblée ;
 * un changement d'interpolation commence un nouveau segment.
 */
export function traceProfil(points: ProfilRecu["points"], cadre: { largeur: number; hauteur: number; marge: number; gauche?: number }): TraceProfil {
  const [min = null, max = null] = bornesAltitude(points);
  const longueur = points.length ? points[points.length - 1]!.chainage : 0;
  const { largeur, hauteur, marge, gauche = marge } = cadre;
  const etendue = min !== null && max !== null && max > min ? max - min : 1;
  const bas = min !== null && max !== null && max > min ? min : (min ?? 0) - 0.5;
  const x = (c: number) => gauche + (longueur > 0 ? (c / longueur) * (largeur - gauche - marge) : 0);
  const y = (a: number) => hauteur - marge - ((a - bas) / etendue) * (hauteur - 2 * marge);
  const segments: { d: string; interpolee: boolean }[] = [];
  let courant: { pts: string[]; interpolee: boolean } | null = null;
  let precedent: (typeof points)[number] | null = null;
  const fermer = () => { if (courant && courant.pts.length >= 2) segments.push({ d: `M${courant.pts.join("L")}`, interpolee: courant.interpolee }); courant = null; };
  for (const p of points) {
    if (p.altitude === null) { fermer(); precedent = null; continue; }
    const q = `${x(p.chainage).toFixed(1)},${y(p.altitude).toFixed(1)}`;
    if (courant && courant.interpolee !== p.interpolee) {
      // Nouveau segment raccordé au point précédent : le trait reste continu, seul son style change.
      fermer();
      courant = { pts: precedent ? [`${x(precedent.chainage).toFixed(1)},${y(precedent.altitude!).toFixed(1)}`] : [], interpolee: p.interpolee };
    }
    if (!courant) courant = { pts: [], interpolee: p.interpolee };
    courant.pts.push(q);
    precedent = p;
  }
  fermer();
  return { segments, min, max, longueur, x, y };
}

/** Emprise [ouest, sud, est, nord] d'une géométrie GeoJSON (Polygon / MultiPolygon), ou null. */
export function empriseGeometrie(g: JeuTerrainRecu["couverture"]): [number, number, number, number] | null {
  if (!g) return null;
  const pts: number[][] = [];
  const parcourir = (c: unknown) => { if (Array.isArray(c) && typeof c[0] === "number") pts.push(c as number[]); else if (Array.isArray(c)) c.forEach(parcourir); };
  parcourir(g.coordinates);
  if (!pts.length) return null;
  return [Math.min(...pts.map((p) => p[0]!)), Math.min(...pts.map((p) => p[1]!)), Math.max(...pts.map((p) => p[0]!)), Math.max(...pts.map((p) => p[1]!))];
}

/** Intersection de deux emprises, ou null si elles ne se recoupent pas. */
export function intersectionEmprises(a: readonly [number, number, number, number], b: readonly [number, number, number, number]): [number, number, number, number] | null {
  const r: [number, number, number, number] = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  return r[2] > r[0] && r[3] > r[1] ? r : null;
}

/** Polygone GeoJSON d'une emprise (anneau fermé). */
export const polygoneEmprise = (e: readonly [number, number, number, number]) => ({
  type: "Polygon" as const,
  coordinates: [[[e[0], e[1]], [e[2], e[1]], [e[2], e[3]], [e[0], e[3]], [e[0], e[1]]]] as [number, number][][],
});

/** Distance au format français (m sous 1 km, km au-delà). */
export const distanceFr = (m: number, langue: LangueNombres = "fr") => (m < 1000 ? `${nombreFr(m, m < 10 ? 1 : 0, langue)} m` : `${nombreFr(m / 1000, 2, langue)} km`);

/** Étendue « début – fin » : une seule unité et la même précision aux deux bouts, celles de la fin. */
export function etendueFr(debut: number, fin: number): string {
  if (debut === fin) return distanceFr(fin);
  const [facteur, unite] = fin < 1000 ? [1, "m"] as const : [1000, "km"] as const;
  const ecrire = (d: number) => [debut, fin].map((x) => `${nombreFr(x / facteur, d)} ${unite}`) as [string, string];
  const [a, b] = ecrire(fin < 10 ? 1 : fin < 1000 ? 0 : 2);
  return a === b ? ecrire(fin < 1000 ? 1 : 3).join(" – ") : `${a} – ${b}`;
}

/**
 * Message de couverture de la vue (plan TER-05) : aucun jeu publié, ou seulement un modèle régional / mondial (aucun levé
 * local) ; null quand un levé local recoupe la vue. Lecture par l'emprise des couvertures (indicative, jamais une valeur).
 */
export function messageCouverture(jeux: readonly Pick<JeuTerrainRecu, "couverture" | "niveau">[], vue: readonly [number, number, number, number] | null): string | null {
  if (!vue) return null;
  const dansVue = jeux.filter((j) => { const e = empriseGeometrie(j.couverture); return !!e && !!intersectionEmprises(e, vue); });
  if (!dansVue.length) return "Aucun jeu publié ne couvre la vue : centrez la carte sur une couverture disponible.";
  if (!dansVue.some((j) => j.niveau === "leve-local")) return "Seul un modèle régional ou mondial couvre la vue : aucun levé local ici (précision limitée).";
  return null;
}

/**
 * Jeu à afficher pour une vue (TER-09, « comme une carte normale ») : parmi les jeux dont la couverture contient le centre
 * de la vue, le plus fin (le levé local sur son emprise, sinon le fond mondial) ; le jeu courant est gardé s'il est aussi
 * fin. Un seul jeu est affiché à la fois : le jeu courant reste si aucun ne contient le centre.
 */
export function jeuPourVue(jeux: readonly Pick<JeuTerrainRecu, "versionId" | "couverture" | "pas">[], vue: readonly [number, number, number, number] | null, courant: string | null): string | null {
  if (!vue) return courant;
  const [lon, lat] = [(vue[0] + vue[2]) / 2, (vue[1] + vue[3]) / 2];
  const dans = jeux.filter((j) => { const e = empriseGeometrie(j.couverture); return !!e && lon >= e[0] && lon <= e[2] && lat >= e[1] && lat <= e[3]; });
  if (!dans.length) return courant;
  const fin = Math.min(...dans.map((j) => j.pas.metres));
  const meilleurs = dans.filter((j) => j.pas.metres === fin);
  return meilleurs.some((j) => j.versionId === courant) ? courant : meilleurs[0]!.versionId;
}

/** Noms des huit secteurs d'orientation, du nord au nord-ouest (GEO-242), dans l'ordre de `PALETTE_ORIENTATION`. */
export const NOMS_SECTEURS = ["Nord", "Nord-est", "Est", "Sud-est", "Sud", "Sud-ouest", "Ouest", "Nord-ouest"] as const;

/** Seuil de pente saisi pour l'orientation : vide = aucun seuil ; refusé hors de 0 à 90°. */
export function lireSeuilPente(saisie: string): { readonly ok: true; readonly seuil: number | null } | { readonly ok: false } {
  const s = saisie.trim().replace(",", ".");
  if (s === "") return { ok: true, seuil: null };
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 90 ? { ok: true, seuil: n } : { ok: false };
}

/** Orientation au point : le secteur ne se dit que si la pente n'est ni nulle ni sous le seuil choisi. */
export function direOrientation(o: { readonly azimut: number | null; readonly pente: number } | null | undefined, seuil: number | null):
  { readonly etat: "non-evaluee" | "pente-nulle" | "sous-seuil" } | { readonly etat: "orientee"; readonly secteur: number; readonly azimut: number } {
  if (!o) return { etat: "non-evaluee" };
  if (o.azimut === null) return { etat: "pente-nulle" };
  if (seuil !== null && o.pente < seuil) return { etat: "sous-seuil" };
  // Arrondi au degré : 359,6° se lit 0°, au nord.
  return { etat: "orientee", secteur: secteurOrientation(o.azimut), azimut: Math.round(o.azimut) % 360 };
}
