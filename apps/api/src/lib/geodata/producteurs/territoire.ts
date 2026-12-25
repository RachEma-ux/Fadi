/**
 * E17 · Fiche « occupation du sol » : part de chaque classe de l'occupation du sol publiée (WorldCover) dans la zone, comptée
 * sur les centres de cellules qui tombent dans le contour exact. Rien n'est interpolé ; la part couverte est toujours donnée,
 * une zone partielle le dit. La légende des classes est lue en base, jamais écrite ici. Résultat non réglementaire.
 */
import { rubrique, type ResultatAnalyse, type RubriqueAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import { grilleLue } from "../grilles-lues.js";
import type { GrilleRaster } from "../raster.js";
import { ferme, surLaZone, type Declaration, type Lecture, type Producteur } from "./contrat.js";
import type { ZoneAnalyse } from "./zone.js";

/** Cellules lues au plus pour une fiche : au-delà, la zone est trop grande pour un calcul à la demande. */
export const CELLULES_OCCUPATION = 10_000_000;
export const MOTIFS_OCCUPATION = {
  aucune: "Aucune édition de l’occupation du sol publiée, qualifiée, archivée et autorisée.",
  plusieurs: "Plusieurs éditions de l’occupation du sol sont publiées : aucune n’est choisie à votre place.",
  hors: "La zone est hors de l’emprise de l’occupation du sol publiée.",
  petite: "La zone est plus petite que le pas de la grille : aucune cellule n’a son centre dans la zone.",
  vide: "L’occupation du sol n’a aucune valeur dans cette zone.",
  legende: "Classe absente ou ambiguë dans la légende publiée.",
  taille: "La zone est trop grande pour être mesurée à la demande.",
  lecture: "L’occupation du sol publiée n’a pas pu être relue.",
} as const;

const OCCUPATION = { analyse: "occupation du sol", methode: { id: "worldcover-parts-zone", version: "1" }, droits: ["calcul", "stockage"] } as const satisfies Declaration;
const CLE_OCCUPATION_SOL = "esa-worldcover-mar-occupation-sol";

export interface ComptageClasses {
  /** Cellules dont le centre est dans la zone, et parmi elles celles qui ont une valeur, par code de classe. */
  readonly cellulesZone: number;
  readonly parClasse: ReadonlyMap<number, number>;
}

/**
 * Compte, ligne par ligne, les cellules de la grille dont le centre est dans le contour (anneau extérieur puis trous, règle
 * pair-impair). `null` quand la boîte de la zone dépasse le budget de cellules. Pur.
 */
export function compterClasses(g: GrilleRaster, anneaux: ZoneAnalyse["anneaux"], budget = CELLULES_OCCUPATION): ComptageClasses | null {
  const [ouest, sud, est, nord] = g.emprise;
  const pasX = (est - ouest) / g.largeur, pasY = (nord - sud) / g.hauteur;
  const points = anneaux.flat();
  const lons = points.map((p) => p[0]), lats = points.map((p) => p[1]);
  const col0 = Math.max(0, Math.floor((Math.min(...lons) - ouest) / pasX)), col1 = Math.min(g.largeur - 1, Math.ceil((Math.max(...lons) - ouest) / pasX));
  const lig0 = Math.max(0, Math.floor((nord - Math.max(...lats)) / pasY)), lig1 = Math.min(g.hauteur - 1, Math.ceil((nord - Math.min(...lats)) / pasY));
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
  periode: string | null; licence: string; attribution: string; classes: { valeur?: unknown; libelle?: unknown }[] | null;
}

/** Éditions communes candidates : mêmes conditions que la classe au point (G16), sans en choisir une parmi plusieurs. */
async function editions({ ex }: Lecture): Promise<EditionOccupation[]> {
  const { rows } = await ex.query<EditionOccupation>(`
    SELECT v.id AS version, c.id AS couche, s.titre AS nom, nullif(btrim(v.libelle), '') AS edition, v.publiee_le, f.empreinte,
      v.periode, v.licence, v.attribution, r.description->'classes' AS classes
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

const date = (d: Date | string | null) => { const t = d === null ? NaN : new Date(d).getTime(); return Number.isFinite(t) ? new Date(t).toISOString() : ""; };
const pourCent = (part: number) => (part > 1 - 1e-6 ? 100 : part * 100);

export const occupationSol: Producteur = { ...OCCUPATION, lire: async (l): Promise<ResultatAnalyse> => {
  const fermee = (motif: string) => ({ ...ferme(OCCUPATION.analyse, motif), mention: "non réglementaire" as const });
  try {
    const candidates = await editions(l);
    if (!candidates.length) return fermee(MOTIFS_OCCUPATION.aucune);
    if (candidates.length > 1) return fermee(MOTIFS_OCCUPATION.plusieurs);
    const ed = candidates[0]!;
    const lue = await grilleLue(l.ex, ed.couche);
    if (!lue) return fermee(MOTIFS_OCCUPATION.lecture);
    const compte = compterClasses(lue.grille, l.zone.anneaux);
    if (!compte) return fermee(MOTIFS_OCCUPATION.taille);
    const dansEmprise = await partDansEmprise(l, lue.grille.emprise);
    if (!compte.cellulesZone) return fermee(dansEmprise ? MOTIFS_OCCUPATION.petite : MOTIFS_OCCUPATION.hors);
    const valides = [...compte.parClasse.values()].reduce((a, b) => a + b, 0);
    if (!valides) return fermee(MOTIFS_OCCUPATION.vide);
    const legende = Array.isArray(ed.classes) ? ed.classes : [];
    const libelle = (code: number) => {
      const c = legende.filter((x) => x?.valeur === code);
      return c.length === 1 && typeof c[0]!.libelle === "string" && c[0]!.libelle.trim() ? c[0]!.libelle : null;
    };
    if ([...compte.parClasse.keys()].some((code) => libelle(code) === null)) return fermee(MOTIFS_OCCUPATION.legende);
    const source: SourceAnalyse = { nom: ed.nom ?? "", edition: ed.edition, publieeLe: date(ed.publiee_le), version: ed.version,
      empreinte: ed.empreinte, periode: ed.periode, licence: ed.licence, attribution: ed.attribution };
    const v = MOTIFS_OCCUPATION.vide;
    // Classes de la plus étendue à la moins étendue ; chacune nommée par la légende publiée (`lieu`).
    const classes: RubriqueAnalyse[] = [...compte.parClasse].sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .map(([code, n]) => ({ ...rubrique("part-classe", (n / valides) * 100, "%", [source], v), lieu: libelle(code)! }));
    const couverte = (dansEmprise ?? 1) * (valides / compte.cellulesZone);
    const [o, s, e, n] = lue.grille.emprise;
    const pasX = (e - o) / lue.grille.largeur, pasY = (n - s) / lue.grille.hauteur;
    const metres = await pasEnMetres(l, pasX, pasY);
    return { ...surLaZone(OCCUPATION, l.zone, [
      ...classes,
      rubrique("part-couverte", pourCent(couverte), "%", [source], v),
      // En secondes d'arc : une grille fine (WorldCover, 0,000083°) s'écrirait « 0° » au centième de degré.
      rubrique("pas-de-la-grille", Math.max(pasX, pasY) * 3600, "″", [source], v),
      // Son équivalent au point de la zone, écrit « environ » à côté du pas.
      rubrique("pas-de-la-grille-metres", metres, "m", [source], "Le pas n’a pas pu être mesuré au point de la zone."),
    ]), mention: "non réglementaire" };
  } catch {
    return fermee(MOTIFS_OCCUPATION.lecture);
  }
} };
