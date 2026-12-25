import type { BilanEnvironnement, BlocageEnvironnement, ClasseRaster } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { grilleLue } from "./grilles-lues.js";
import { dansGrille, valeurAuPoint, type GrilleRaster } from "./raster.js";

const blocage = (motif: string): BlocageEnvironnement => ({ etat: "blocage qualifié", valeur: null, motif });

interface Ligne {
  version: string; empreinte: string; periode: string; attribution: string; licence: string; precision: string;
  couche: string; classes: ClasseRaster[] | null;
}

/** Ce qui manque au bruit et aux risques : aucune source lue, donc le même motif quelle que soit l'issue des lectures. */
export const MANQUE_BRUIT = "Mesures acoustiques datées, durée, récepteur, étalonnage et droits à qualifier.";
export const MANQUE_RISQUES = "Aléa, scénario, exposition et vulnérabilité à qualifier sur la même emprise.";

/** Consultation du catalogue commun. Aucun report du droit de consultation vers l'export. */
export async function bilanEnvironnement(
  ex: Executeur, version: string, longitude: number, latitude: number,
): Promise<BilanEnvironnement> {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) {
    throw new RangeError("Coordonnées WGS 84 invalides");
  }
  const { rows } = await ex.query<Ligne>(`
    SELECT v.id AS version, f.empreinte, v.periode, v.attribution, v.licence, v.precision_donnees AS precision,
      c.id AS couche, r.description->'classes' AS classes
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_rasters r ON r.couche_id = c.id
    JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.empreinte = v.controles->'empreinte'->>'calculee'
    WHERE s.cle = 'esa-worldcover-mar-occupation-sol' AND s.espace_id IS NULL AND v.espace_id IS NULL
      AND v.id = $1 AND v.etat = 'publiee' AND v.qualification = 'qualifiee' AND NOT v.synthetique
      AND v.controles->>'ok' = 'true' AND f.role = 'donnees' AND f.retire_le IS NULL
      AND encode(sha256(f.contenu), 'hex') = f.empreinte
      AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise'
      AND v.droits->>'stockage' = 'autorise' AND btrim(v.licence) <> '' AND btrim(v.attribution) <> ''
      AND btrim(v.periode) <> '' AND btrim(v.precision_donnees) <> ''`, [version]);
  // Droits, qualification et archive viennent d'être relus ; seule la grille figée peut venir de la mémoire.
  const lue = rows.length === 1 ? await grilleLue(ex, rows[0]!.couche) : null;
  return {
    mention: "non réglementaire", longitude, latitude,
    bruit: blocage(MANQUE_BRUIT),
    risques: blocage(MANQUE_RISQUES),
    couvertureVegetale: blocage("Une classe dominante ne donne pas la fraction de surface végétalisée."),
    occupationSol: lue ? classeAuPoint(rows[0]!, lue.grille, longitude, latitude)
      : blocage("Version WorldCover unique, publiée, qualifiée, archivée et autorisée requise."),
  };
}

function classeAuPoint(ligne: Ligne, grille: GrilleRaster, lon: number, lat: number): BilanEnvironnement["occupationSol"] {
  const { couche, classes, ...preuve } = ligne;
  const { largeur, hauteur, emprise } = grille;
  const [ouest, sud, est, nord] = emprise;
  const code = valeurAuPoint(grille, lon, lat);
  if (code === null) return blocage(dansGrille(emprise, lon, lat) ? "Cellule sans donnée à cet endroit." : "Lieu hors de l’emprise de la source.");
  const choix = Array.isArray(classes) ? classes.filter(c => c?.valeur === code) : [];
  const libelle = choix[0]?.libelle;
  if (choix.length !== 1 || typeof libelle !== "string" || !libelle.trim()) return blocage("Classe absente ou ambiguë.");
  return {
    etat: "classe dominante", valeur: { code, libelle },
    source: { ...preuve, pasDegres: [(est - ouest) / largeur, (nord - sud) / hauteur] },
  };
}
