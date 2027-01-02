/**
 * E17 · Fiche « occupation du sol » : part de chaque classe de l'occupation du sol publiée (WorldCover) dans la zone, comptée
 * sur les centres de cellules qui tombent dans le contour exact. Rien n'est interpolé ; la part couverte est toujours donnée,
 * une zone partielle le dit. La légende des classes est lue en base, jamais écrite ici. Résultat non réglementaire.
 *
 * Deux grilles du même produit, comptées de la même façon. Jusqu'à 4 millions de cellules, les tuiles d'origine à 10 m,
 * lues à la source autour de la zone : l'édition publiée en garde les droits et la légende, et la retirer ferme aussi cette
 * lecture. Au-delà, la grille publiée de 1,1 km. Une source qui ne répond pas ferme la fiche avec son motif : passer à la
 * grille publiée changerait le résultat sans le dire.
 */
import { MOTIF_SITE_PRIVE_ACTIF, OCCUPATION_DISTANTE, rubrique, type ResultatAnalyse, type RubriqueAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import { sortieRefusee } from "../confidentialite.js";
import { grilleLue } from "../grilles-lues.js";
import { lireOccupation, occupationLisible, type Emprise } from "../occupation-distante.js";
import type { GrilleRaster } from "../raster.js";
import { ErreurDistante, serviceSansLaSource } from "../terrain/distant.js";
import { avecDelai } from "../terrain/fond-mondial.js";
import { ferme, surLaZone, type Declaration, type Lecture, type Producteur } from "./contrat.js";
import type { ZoneAnalyse } from "./zone.js";

/** Cellules lues au plus pour une fiche : au-delà, la zone est trop grande pour un calcul à la demande. */
export const CELLULES_OCCUPATION = 10_000_000;
/** Seuil d'affichage (décision du 25.12, proposé par ce lot) : sous 25 cellules avec une valeur, une cellule pèserait plus
 * de 4 % ; aucune part n'est donnée, le nombre de cellules l'est. */
export const CELLULES_MIN_PART = 25;
export const MOTIFS_OCCUPATION = {
  aucune: "Aucune édition de l’occupation du sol publiée, qualifiée, archivée et autorisée.",
  plusieurs: "Plusieurs éditions de l’occupation du sol sont publiées : aucune n’est choisie à votre place.",
  hors: "La zone est hors de l’emprise de l’occupation du sol publiée.",
  vide: "L’occupation du sol n’a aucune valeur dans cette zone.",
  legende: "Classe absente ou ambiguë dans la légende publiée.",
  taille: "La zone est trop grande pour être mesurée à la demande.",
  lecture: "L’occupation du sol publiée n’a pas pu être relue.",
  muette: "La source de l’occupation du sol à 10 m n’a pas répondu. Rouvrez la fiche dans un instant.",
  modifiee: "La source de l’occupation du sol à 10 m a changé : ses valeurs sont refusées.",
  privee: MOTIF_SITE_PRIVE_ACTIF,
} as const;

const OCCUPATION = { analyse: "occupation du sol", methode: { id: "worldcover-parts-zone", version: "1" }, droits: ["calcul", "stockage"] } as const satisfies Declaration;
const CLE_OCCUPATION_SOL = OCCUPATION_DISTANTE.clePubliee;
/** Attente d'une lecture à la source ; au-delà, elle continue et remplit le cache pour la demande suivante. */
const DELAI_SOURCE_MS = 12_000;

export interface ComptageClasses {
  /** Cellules dont le centre est dans la zone, et parmi elles celles qui ont une valeur, par code de classe. */
  readonly cellulesZone: number;
  readonly parClasse: ReadonlyMap<number, number>;
}

/** Boîte d'un contour, sans limite de sommets : déplier la liste en arguments échoue au-delà d'environ 100 000. */
function empriseDe(anneaux: ZoneAnalyse["anneaux"]): Emprise {
  let ouest = Infinity, sud = Infinity, est = -Infinity, nord = -Infinity;
  for (const anneau of anneaux) for (const [x, y] of anneau) {
    if (x < ouest) ouest = x;
    if (x > est) est = x;
    if (y < sud) sud = y;
    if (y > nord) nord = y;
  }
  return [ouest, sud, est, nord];
}

/**
 * Compte, ligne par ligne, les cellules de la grille dont le centre est dans le contour (anneau extérieur puis trous, règle
 * pair-impair). `null` quand la boîte de la zone dépasse le budget de cellules. Pur.
 */
export function compterClasses(g: GrilleRaster, anneaux: ZoneAnalyse["anneaux"], budget = CELLULES_OCCUPATION): ComptageClasses | null {
  const [ouest, sud, est, nord] = g.emprise;
  const pasX = (est - ouest) / g.largeur, pasY = (nord - sud) / g.hauteur;
  const [zoneOuest, zoneSud, zoneEst, zoneNord] = empriseDe(anneaux);
  const col0 = Math.max(0, Math.floor((zoneOuest - ouest) / pasX)), col1 = Math.min(g.largeur - 1, Math.ceil((zoneEst - ouest) / pasX));
  const lig0 = Math.max(0, Math.floor((nord - zoneNord) / pasY)), lig1 = Math.min(g.hauteur - 1, Math.ceil((nord - zoneSud) / pasY));
  if (col1 < col0 || lig1 < lig0) return { cellulesZone: 0, parClasse: new Map() };
  if ((col1 - col0 + 1) * (lig1 - lig0 + 1) > budget) return null;
  const parClasse = new Map<number, number>();
  let cellulesZone = 0;
  for (let lig = lig0; lig <= lig1; lig++) {
    const y = nord - (lig + 0.5) * pasY;
    const xs: number[] = [];
    for (const anneau of anneaux) {
      for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
        const [xa, ya] = anneau[i]!, [xb, yb] = anneau[j]!;
        if ((ya > y) !== (yb > y)) xs.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const debut = Math.max(col0, Math.ceil((xs[k]! - ouest) / pasX - 0.5)), fin = Math.min(col1, Math.ceil((xs[k + 1]! - ouest) / pasX - 0.5) - 1);
      for (let col = debut; col <= fin; col++) {
        cellulesZone++;
        const v = g.valeurs[lig * g.largeur + col]!;
        if (Number.isFinite(v) && (g.nodata === null || v !== g.nodata)) parClasse.set(v, (parClasse.get(v) ?? 0) + 1);
      }
    }
  }
  return { cellulesZone, parClasse };
}

interface EditionOccupation {
  version: string; couche: string; nom: string; edition: string | null; publiee_le: Date | string | null; empreinte: string;
  periode: string | null; licence: string; attribution: string; precision: string | null; classes: { valeur?: unknown; libelle?: unknown }[] | null;
}

/** Éditions communes candidates : mêmes conditions que la classe au point (G16), sans en choisir une parmi plusieurs. */
async function editions({ ex }: Lecture): Promise<EditionOccupation[]> {
  const { rows } = await ex.query<EditionOccupation>(`
    SELECT v.id AS version, c.id AS couche, s.titre AS nom, nullif(btrim(v.libelle), '') AS edition, v.publiee_le, f.empreinte,
      v.periode, v.licence, v.attribution, v.precision_donnees AS precision, r.description->'classes' AS classes
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_rasters r ON r.couche_id = c.id
    JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.empreinte = v.controles->'empreinte'->>'calculee'
    WHERE s.cle = $1 AND s.espace_id IS NULL AND v.espace_id IS NULL
      AND v.etat = 'publiee' AND v.qualification = 'qualifiee' AND NOT v.synthetique
      AND v.controles->>'ok' = 'true' AND f.role = 'donnees' AND f.retire_le IS NULL
      AND encode(sha256(f.contenu), 'hex') = f.empreinte
      AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise' AND v.droits->>'stockage' = 'autorise'
      AND btrim(v.licence) <> '' AND btrim(v.attribution) <> '' AND btrim(v.periode) <> ''
    ORDER BY v.id LIMIT 2`, [CLE_OCCUPATION_SOL]);
  return rows;
}

/** Part de la zone dans l'emprise de la grille, mesurée sur l'ellipsoïde. */
async function partDansEmprise({ ex, zone }: Lecture, [o, s, e, n]: GrilleRaster["emprise"]): Promise<number | null> {
  const { rows: [r] } = await ex.query<{ part: number | null }>(`SELECT ST_Area(ST_Intersection(z.g, ST_MakeEnvelope($2, $3, $4, $5, 4326))::geography)
    / nullif(ST_Area(z.g::geography), 0) AS part FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g) z`, [zone.geo, o, s, e, n]);
  return r?.part ?? null;
}

/** Plus grand côté d'une cellule, en mètres sur l'ellipsoïde, au point de la zone (équivalent lisible du pas en degrés). */
async function pasEnMetres({ ex, zone }: Lecture, pasX: number, pasY: number): Promise<number | null> {
  const { rows: [r] } = await ex.query<{ m: number | null }>(`SELECT greatest(
      ST_Distance(ST_SetSRID(ST_MakePoint(x, y), 4326)::geography, ST_SetSRID(ST_MakePoint(x + $2, y), 4326)::geography),
      ST_Distance(ST_SetSRID(ST_MakePoint(x, y), 4326)::geography, ST_SetSRID(ST_MakePoint(x, y + $3), 4326)::geography)) AS m
    FROM (SELECT ST_X(p) AS x, ST_Y(p) AS y FROM (SELECT ST_PointOnSurface(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)) AS p) a) b`,
  [zone.geo, pasX, pasY]);
  return typeof r?.m === "number" && Number.isFinite(r.m) ? r.m : null;
}

/** Comptage d'une zone, avec ce qui le prouve. `part` : part de la zone dans l'emprise de la grille. */
interface Mesure { readonly compte: ComptageClasses; readonly part: number | null; readonly pasX: number; readonly pasY: number; readonly source: SourceAnalyse;
  /** Chaque cellule porte la classe majoritaire de la carte d'origine (grille publiée, si sa fiche le déclare). */
  readonly majoritaire: boolean }

const source = (ed: EditionOccupation): SourceAnalyse => ({ nom: ed.nom ?? "", edition: ed.edition, publieeLe: date(ed.publiee_le), version: ed.version,
  empreinte: ed.empreinte, periode: ed.periode, licence: ed.licence, attribution: ed.attribution });

/**
 * Comptages déjà faits à 10 m, par contour : la source est figée (une édition ne change jamais), un comptage ne contient ni
 * compte ni nom. Les droits et la légende, eux, sont relus en base à chaque demande.
 */
const gardes = new Map<string, Pick<Mesure, "compte"> & { readonly tuiles: readonly string[]; readonly empreinte: string }>();
const COMPTAGES_GARDES = 200;
const SANS_SERVICE = Symbol("lecture à 10 m sans service");
export const oublierComptages = () => gardes.clear();

/**
 * La zone à 10 m : `null` si la grille publiée doit servir (aucun service configuré, autre millésime, zone trop grande),
 * `SANS_SERVICE` si elle sert faute d'un service en marche qui connaisse la source (arrêté, ou resté sur une version
 * antérieure), ou un motif. Rien n'est retenu de ce cas : dès que le service est relancé, la zone se lit à 10 m.
 */
async function mesurerALaSource({ zone }: Lecture, ed: EditionOccupation): Promise<Mesure | typeof SANS_SERVICE | string | null> {
  const emprise = empriseDe(zone.anneaux);
  if (ed.periode?.trim() !== OCCUPATION_DISTANTE.periode || !occupationLisible(emprise)) return null;
  let garde = gardes.get(zone.geo);
  if (!garde) {
    if (sortieRefusee("terrain-distant")) return MOTIFS_OCCUPATION.privee;
    try {
      const { grille, tuiles, empreinte } = await avecDelai(lireOccupation(emprise), DELAI_SOURCE_MS);
      garde = { compte: compterClasses(grille, zone.anneaux)!, tuiles, empreinte };
    } catch (e) {
      if (serviceSansLaSource(e)) return SANS_SERVICE;
      return e instanceof ErreurDistante && e.etat === "source-modifiee" ? MOTIFS_OCCUPATION.modifiee : MOTIFS_OCCUPATION.muette;
    }
    if (gardes.size >= COMPTAGES_GARDES) gardes.delete(gardes.keys().next().value!);
    gardes.set(zone.geo, garde);
  }
  const { edition, periode, licence, produit, cellulesParDegre } = OCCUPATION_DISTANTE;
  return { compte: garde.compte, part: 1, pasX: 1 / cellulesParDegre, pasY: 1 / cellulesParDegre, majoritaire: false,
    source: { ...source(ed), edition, periode, licence, empreinte: garde.empreinte, version: [ed.version, produit, ...garde.tuiles].join(" ") } };
}

/** La zone sur la grille publiée, ou un motif. */
async function mesurerPubliee(l: Lecture, ed: EditionOccupation): Promise<Mesure | string> {
  const lue = await grilleLue(l.ex, ed.couche);
  if (!lue) return MOTIFS_OCCUPATION.lecture;
  const compte = compterClasses(lue.grille, l.zone.anneaux);
  if (!compte) return MOTIFS_OCCUPATION.taille;
  const [o, s, e, n] = lue.grille.emprise;
  return { compte, part: await partDansEmprise(l, lue.grille.emprise), pasX: (e - o) / lue.grille.largeur, pasY: (n - s) / lue.grille.hauteur, source: source(ed),
    majoritaire: majoritaire(ed.precision) };
}

const date = (d: Date | string | null) => { const t = d === null ? NaN : new Date(d).getTime(); return Number.isFinite(t) ? new Date(t).toISOString() : ""; };
const pourCent = (part: number) => (part > 1 - 1e-6 ? 100 : part * 100);

/** Nombres des textes : écrits à la française, l'interface anglaise les convertit (motifs du dictionnaire). */
const fr = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const metresLus = (m: number) => fr.format(Math.round(m));
export const motifPetite = (pasSecondes: number, metres: number | null) => metres === null
  ? `La zone est plus petite que le pas de la grille (${fr.format(pasSecondes)}″) : aucune cellule n’a son centre dans la zone.`
  : `La zone est plus petite que le pas de la grille (${fr.format(pasSecondes)}″, environ ${metresLus(metres)} m) : aucune cellule n’a son centre dans la zone.`;
export const motifRepli = (metres: number | null) => metres === null
  ? "Lecture à 10 m indisponible : valeurs lues sur la grille publiée."
  : `Lecture à 10 m indisponible : valeurs lues sur la grille publiée, cellules d’environ ${metresLus(metres)} m.`;
export const motifPeuDeCellules = (n: number) => n === 1
  ? `Trop peu de cellules pour une part : 1 cellule comptée, il en faut au moins ${CELLULES_MIN_PART}.`
  : `Trop peu de cellules pour une part : ${fr.format(n)} cellules comptées, il en faut au moins ${CELLULES_MIN_PART}.`;
/** L'édition déclare-t-elle (sa précision, écrite par sa fiche de source) que chaque cellule garde la classe majoritaire ? */
const majoritaire = (precision: string | null) => !!precision && /classe majoritaire/i.test(precision);
export const MANQUE_MAJORITAIRE = "Chaque cellule porte la classe majoritaire de la carte d’origine (déclaré par la fiche de source) : une surface plus petite qu’une cellule n’y apparaît pas.";

export const occupationSol: Producteur = { ...OCCUPATION, lire: async (l): Promise<ResultatAnalyse> => {
  const fermee = (motif: string) => ({ ...ferme(OCCUPATION.analyse, motif), mention: "non réglementaire" as const });
  try {
    const candidates = await editions(l);
    if (!candidates.length) return fermee(MOTIFS_OCCUPATION.aucune);
    if (candidates.length > 1) return fermee(MOTIFS_OCCUPATION.plusieurs);
    const ed = candidates[0]!;
    let mesure = await mesurerALaSource(l, ed);
    const sansService = mesure === SANS_SERVICE;
    if (mesure === null || mesure === SANS_SERVICE) mesure = await mesurerPubliee(l, ed);
    else if (mesure === MOTIFS_OCCUPATION.privee) {
      // Rien ne sort pour un site privé : la grille publiée, lue ici, sert si elle a des cellules dans la zone.
      const publiee = await mesurerPubliee(l, ed);
      if (typeof publiee !== "string" && publiee.compte.cellulesZone) mesure = publiee;
    }
    if (typeof mesure === "string") return fermee(mesure);
    const { compte, part: dansEmprise, pasX, pasY } = mesure, sources = [mesure.source];
    // En secondes d'arc : au centième de degré, un pas de 0,01° (≈ 1,1 km) s'écrirait déjà « 0,01° » et un pas plus fin « 0° ».
    const pasSecondes = Math.max(pasX, pasY) * 3600;
    if (!compte.cellulesZone) return fermee(dansEmprise ? motifPetite(pasSecondes, await pasEnMetres(l, pasX, pasY)) : MOTIFS_OCCUPATION.hors);
    const valides = [...compte.parClasse.values()].reduce((a, b) => a + b, 0);
    if (!valides) return fermee(MOTIFS_OCCUPATION.vide);
    const legende = Array.isArray(ed.classes) ? ed.classes : [];
    const libelle = (code: number) => {
      const c = legende.filter((x) => x?.valeur === code);
      return c.length === 1 && typeof c[0]!.libelle === "string" && c[0]!.libelle.trim() ? c[0]!.libelle : null;
    };
    if ([...compte.parClasse.keys()].some((code) => libelle(code) === null)) return fermee(MOTIFS_OCCUPATION.legende);
    const metres = await pasEnMetres(l, pasX, pasY);
    const v = MOTIFS_OCCUPATION.vide;
    // La grille publiée porte la classe majoritaire de chaque cellule (déclaré par sa fiche) ; la carte d'origine à 10 m, non.
    // La grille publiée lue à la place du 10 m le dit en clair, avec la taille de ses cellules, sans la comparer.
    const replis = sansService ? [motifRepli(metres)] : [];
    const manques = mesure.majoritaire ? [...replis, MANQUE_MAJORITAIRE] : replis;
    // Classes de la plus étendue à la moins étendue ; chacune nommée par la légende publiée (`lieu`). Le dénominateur est le
    // nombre de cellules avec une valeur (les cellules sans valeur sont hors du calcul) ; en dessous du seuil, aucune part.
    const classes: RubriqueAnalyse[] = valides < CELLULES_MIN_PART
      ? [rubrique("part-classe", null, "%", [], motifPeuDeCellules(valides))]
      : [...compte.parClasse].sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .map(([code, k]) => ({ ...rubrique("part-classe", (k / valides) * 100, "%", sources, v, manques), lieu: libelle(code)! }));
    const couverte = (dansEmprise ?? 1) * (valides / compte.cellulesZone);
    return { ...surLaZone(OCCUPATION, l.zone, [
      ...classes,
      rubrique("cellules-comptees", valides, null, sources, v, replis),
      rubrique("part-couverte", pourCent(couverte), "%", sources, v),
      rubrique("pas-de-la-grille", pasSecondes, "″", sources, v),
      // Son équivalent au point de la zone, écrit « environ » à côté du pas.
      rubrique("pas-de-la-grille-metres", metres, "m", sources, "Le pas n’a pas pu être mesuré au point de la zone."),
    ]), mention: "non réglementaire" };
  } catch {
    return fermee(MOTIFS_OCCUPATION.lecture);
  }
} };
