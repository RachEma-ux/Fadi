/**
 * Fiche « ensoleillement » (STU-071, PLA-113) : irradiation du site lue dans la climatologie NASA POWER archivée, et effet du
 * relief publié sur le soleil du site. Le calcul se fait en un point toujours à l'intérieur de la zone. Chaque moitié se
 * ferme seule : sans relief probant, l'irradiation reste ; sans source d'irradiation, les heures de soleil restent.
 */
import { fromArrayBuffer } from "geotiff";
import { FORME_ANALYSE, nonEvalue, rubrique, type RubriqueAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import { altitudesFenetre, projectionLocale, reliefsProbants, ServiceRefuse, transformer, type Executeur, type SourceTerrain } from "../terrain/services.js";
import type { Lecture, Producteur } from "./contrat.js";
import { deriveConforme, manques, MOTIFS_TERRAIN } from "./relief.js";
import { distancesHorizon, energieParMois, horizon, jourSoleil, perteRelief, pointsHorizon, RAYON_MAX, type Horizon, type Lieu, type RayonnementHoraire, type ReliefLu } from "./soleil-site.js";

const CLE = "nasa-power-mar-irradiation";
/** Bandes du fichier (scripts/geodata/preparer_irradiation.py) : annuel, puis 12 × 24 global, puis 12 × 24 diffus. */
const HEURES = 288, BANDES = 1 + 2 * HEURES;
/** Cellules de relief lues au plus loin du site, dans une direction : la fenêtre reste sous le budget d'une fiche. */
const CELLULES_RAYON = 1_400;
const CELLULES_FENETRE = 16_000_000;
const KM_PAR_DEGRE = 111.195;

export const MOTIFS_SOLEIL = {
  source: "Aucune source d’irradiation publiée et autorisée.",
  hors: "La zone est hors de la source d’irradiation.",
  trou: "Le relief publié a un trou autour du site.",
  court: "Le relief publié s’arrête à moins de 1 km du site.",
  limite: "Le relief publié est trop fin pour être lu jusqu’à 1 km du site, et aucun relief moins fin ne le prolonge.",
} as const;
const LECTURE_BORNEE = "Horizon lu à cette distance seulement : le relief est trop fin pour être lu plus loin.";

interface Maille { readonly r: RayonnementHoraire; readonly fuseau: number; readonly coteKm: number; readonly source: SourceAnalyse }

/** Maille de la source au point : version unique, qualifiée, autorisée, et fichier archivé conforme à son empreinte. */
async function lireMaille(ex: Executeur, lieu: Lieu): Promise<Maille | string> {
  const { rows } = await ex.query<{ nom: string; edition: string; publieeLe: Date; version: string; empreinte: string; periode: string; licence: string; attribution: string; contenu: Buffer }>(`
    SELECT s.titre AS nom, v.libelle AS edition, v.publiee_le AS "publieeLe", v.id AS version, f.empreinte, v.periode, v.licence, v.attribution, f.contenu
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.empreinte = v.controles->'empreinte'->>'calculee'
    WHERE s.cle = $1 AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee' AND v.publiee_le IS NOT NULL AND v.qualification = 'qualifiee'
      AND NOT v.synthetique AND v.controles->>'ok' = 'true' AND f.role = 'donnees' AND f.retire_le IS NULL
      AND encode(sha256(f.contenu), 'hex') = f.empreinte
      AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise'`, [CLE]);
  const l = rows[0];
  if (rows.length !== 1 || !l) return MOTIFS_SOLEIL.source;
  const { contenu, ...preuve } = l;
  const image = await (await fromArrayBuffer(new Uint8Array(contenu).buffer)).getImage();
  if (image.getSamplesPerPixel() !== BANDES) return MOTIFS_SOLEIL.source;
  const [ouest, sud, est, nord] = image.getBoundingBox() as [number, number, number, number];
  if (!(lieu.lon >= ouest && lieu.lon < est && lieu.lat > sud && lieu.lat <= nord)) return MOTIFS_SOLEIL.hors;
  const pas = (est - ouest) / image.getWidth();
  const pasLat = (nord - sud) / image.getHeight();
  const c = Math.floor((lieu.lon - ouest) / pas), k = Math.floor((nord - lieu.lat) / pasLat);
  const valeurs = ((await image.readRasters({ window: [c, k, c + 1, k + 1], interleave: false })) as unknown as ArrayLike<number>[]).map((b) => b[0]!);
  if (valeurs.length !== BANDES || !valeurs.every((v) => Number.isFinite(v) && v >= 0)) return MOTIFS_SOLEIL.source;
  return {
    r: { global: valeurs.slice(1, 1 + HEURES), diffus: valeurs.slice(1 + HEURES) },
    // La source compte ses heures dans le fuseau nautique de la maille.
    fuseau: Math.floor((ouest + (c + 0.5) * pas + 7.5) / 15),
    coteKm: Math.sqrt(pas * pasLat * Math.cos(lieu.lat * Math.PI / 180)) * KM_PAR_DEGRE,
    source: { ...preuve, publieeLe: preuve.publieeLe.toISOString() },
  };
}

/** Un relief autour du site, sources vérifiées ; `null` : aucune valeur au site. */
async function lireRelief({ ex, stockage }: Lecture, s: SourceTerrain, lieu: Lieu, distances: readonly number[]): Promise<(ReliefLu & { sources: SourceAnalyse[] }) | null> {
  const points = await transformer(ex, [[0, 0], ...pointsHorizon(distances)], projectionLocale(lieu.lon, lieu.lat), s.srid);
  const { lu: [site, ...altitudes], sources } = await deriveConforme({ ex, stockage }, s, "altitude", () => altitudesFenetre(stockage, s, points, CELLULES_FENETRE));
  return site === null || site === undefined ? null : { site, distances, altitudes, limite: CELLULES_RAYON * s.pas < RAYON_MAX, sources };
}

/**
 * Horizon des reliefs publiés autour du site, avec la preuve de ceux qui ont servi ; sinon le motif. Un relief moins bon n'est lu
 * que s'il va plus loin que ce qui est déjà lu : un relevé très fin garde le proche, le relief d'ensemble donne le lointain.
 */
async function lireHorizon(l: Lecture, lieu: Lieu): Promise<{ h: Extract<Horizon, { etat: "lu" }>; sources: SourceAnalyse[]; manques: string[] } | string> {
  const publies = await reliefsProbants(l.ex, l.zone.geo, ["calcul"]);
  if (!publies.length) return MOTIFS_TERRAIN.relief;
  try {
    const lus: (ReliefLu & { sources: SourceAnalyse[]; manques: string[] })[] = [];
    let h: Horizon | null = null;
    for (const s of publies) {
      const distances = distancesHorizon(s.pas, Math.min(RAYON_MAX, CELLULES_RAYON * s.pas));
      if (h && (distances.at(-1) ?? 0) <= h.distanceMin) continue;
      const lu = await lireRelief(l, s, lieu, distances);
      if (!lu) continue;
      lus.push({ ...lu, manques: manques(s) });
      h = horizon(lus);
    }
    if (!h) return MOTIFS_TERRAIN.valeur;
    if (h.etat !== "lu") return MOTIFS_SOLEIL[h.etat];
    const servis = h.utilises.map((rang) => lus[rang]!);
    return { h, sources: servis.flatMap((r) => r.sources), manques: [...new Set([...servis.flatMap((r) => r.manques), ...(h.limite ? [LECTURE_BORNEE] : [])])] };
  } catch (e) {
    if (e instanceof ServiceRefuse) return MOTIFS_TERRAIN.lecture;
    throw e;
  }
}

/** Dates usuelles des diagrammes solaires : équinoxe de mars et solstices. */
const DATES = [["mars", 3], ["juin", 6], ["decembre", 12]] as const;
const DECLARATION = { analyse: "ensoleillement", methode: { id: "soleil-site-noaa-power", version: "1" }, droits: ["calcul"] } as const satisfies Omit<Producteur, "lire">;

export const ensoleillement: Producteur = {
  ...DECLARATION,
  lire: async (l) => {
    const { rows: [lieu] } = await l.ex.query<Lieu>("SELECT ST_X(p) AS lon, ST_Y(p) AS lat FROM (SELECT ST_PointOnSurface(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)) AS p) t", [l.zone.geo]);
    if (!lieu) throw new Error("Zone sans point intérieur.");
    const maille = await lireMaille(l.ex, lieu), relief = await lireHorizon(l, lieu);
    const annee = new Date().getUTCFullYear();
    const rubriques: RubriqueAnalyse[] = [];
    if (typeof maille === "string") rubriques.push(nonEvalue("irradiation-annuelle", maille));
    else {
      const mois = energieParMois(maille.r.global), sources = [maille.source];
      const ajouter = (id: string, v: number, unite: string) => rubriques.push(rubrique(id, v, unite, sources, MOTIFS_SOLEIL.source));
      ajouter("irradiation-annuelle", mois.reduce((a, b) => a + b, 0), "kWh/m²/an");
      ajouter("irradiation-diffuse", energieParMois(maille.r.diffus).reduce((a, b) => a + b, 0), "kWh/m²/an");
      mois.forEach((v, i) => ajouter(`irradiation-mois-${i + 1}`, v, "kWh/m²"));
      ajouter("maille", maille.coteKm, "km");
    }
    if (typeof relief === "string") rubriques.push(nonEvalue("relief", relief));
    else {
      const { h, sources } = relief;
      const ajouter = (id: string, v: number | string | null, unite: string | null, s = sources) => rubriques.push(rubrique(id, v, unite, s, MOTIFS_TERRAIN.valeur));
      if (typeof maille !== "string") ajouter("irradiation-perdue-relief", perteRelief(lieu, h.silhouette, maille.r, maille.fuseau, annee), "kWh/m²/an", [maille.source, ...sources]);
      for (const [nom, m] of DATES) {
        const j = jourSoleil(lieu, h.silhouette, annee, m, 21);
        ajouter(`soleil-${nom}`, j.minutes, "min");
        // Minutes sans soleil entre le premier et le dernier rayon : un sommet peut couper la journée.
        const cache = j.debut && j.fin ? Math.round((j.fin.utc - j.debut.utc) / 60_000) + 1 - j.minutes : 0;
        if (cache > 0) ajouter(`soleil-${nom}-cache`, cache, "min");
        for (const [bord, x] of [["debut", j.debut], ["fin", j.fin]] as const) if (x) {
          ajouter(`soleil-${nom}-${bord}`, new Date(x.utc).toISOString(), null);
          ajouter(`soleil-${nom}-${bord}-solaire`, Math.floor(x.solaire * 60), "min");
        }
      }
      rubriques.push(rubrique("relief-lu-min", h.distanceMin, "m", sources, MOTIFS_TERRAIN.valeur, relief.manques));
      ajouter("relief-lu-max", h.distanceMax, "m");
    }
    return { forme: FORME_ANALYSE, analyse: DECLARATION.analyse, mention: null, methode: DECLARATION.methode, portee: { genre: "point", lon: lieu.lon, lat: lieu.lat }, rubriques };
  },
};
