import {
  constituerEnveloppeSite, lireDroits, provenanceDe, QUALIFIEE, rayonProximiteValide, reconstituerReferenceSite, verifierUsage,
  type EnveloppeSiteGeoData, type Provenance,
} from "@parcours/geodata-model";
import { requete, rolesDe, transaction, VERSION_SOURCE_PRIX_AUTORISEE } from "./acces.js";
import { capacitesPrixDe } from "./prix/droits.js";

interface SiteRelu {
  revision: number;
  origine: string;
  geometrie: { type: string; coordinates: unknown };
}

interface VersionRelue {
  id: string;
  libelle: string;
  empreinte: string;
  periode: string | null;
  publiee_le: Date | null;
  licence: string;
  attribution: string;
  url_source: string | null;
  precision_donnees: string | null;
  qualification: unknown;
  droits: unknown;
  source_id: string;
  titre: string;
  producteur: string;
  couverture: string;
  indicateurs: boolean;
  services: boolean;
  grilles: boolean;
}

type Motif =
  | "demande-invalide" | "reference-invalide" | "site-inaccessible" | "revision-perimee"
  | "origine-non-declaree" | "origine-non-concordante" | "lecture-non-attestee"
  | "rayon-proximite-invalide"
  | "version-inaccessible" | "qualification-absente" | "droits-inconnus" | "droits-refuses" | "capacite-prix-absente";

type Resultat =
  | { etat: "non-evalue"; motif: Motif }
  | {
    etat: "evalue";
    revision: number;
    enveloppe: EnveloppeSiteGeoData;
    /** Champs apportés par la lecture initiale du client. Le rayon des services a passé le contrôle natif. */
    compteRenduClient: {
      constitueeLe: string;
      rayonM: number | null;
      exclusions: EnveloppeSiteGeoData["reference"]["exclusions"];
    };
    portee: {
      empreinteSite: string;
      versionsAutorisees: readonly { versionId: string; empreinteVersion: string }[];
    };
  };

const nonEvalue = (motif: Motif) => ({ etat: "non-evalue" as const, motif });

// Qualification des références, sans relever ni transmettre de valeur numérique.
// Le fragment de consultation des prix est commun aux lectures GeoData. Les seules entrées passent par $1 à $3.
const VERSIONS_K1 = `WITH point AS (SELECT ST_SetSRID(ST_MakePoint($2, $3), 4326) AS geom)
  SELECT v.id, v.libelle, v.empreinte, v.periode, v.publiee_le, v.licence, v.attribution,
         v.url_source, v.precision_donnees, v.qualification, v.droits,
         s.id AS source_id, s.titre, s.producteur, s.couverture,
         EXISTS (SELECT 1 FROM geodata_couches c JOIN geodata_objets o ON o.couche_id = c.id
           JOIN geodata_indicateurs i ON i.couche_id = c.id, point p
           WHERE c.version_id = v.id AND ST_Intersects(o.geom, p.geom)) AS indicateurs,
         EXISTS (SELECT 1 FROM geodata_couches c WHERE c.version_id = v.id
           AND c.type_geometrie IN ('point', 'mixte')) AS services,
         EXISTS (SELECT 1 FROM geodata_couches c JOIN geodata_rasters r ON r.couche_id = c.id
           WHERE c.version_id = v.id AND $2 BETWEEN r.ouest AND r.est AND $3 BETWEEN r.sud AND r.nord) AS grilles
    FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id
   WHERE v.id = ANY($1::text[]) AND v.etat = 'publiee' AND v.espace_id IS NULL AND s.espace_id IS NULL AND `
    + VERSION_SOURCE_PRIX_AUTORISEE("v") + " ORDER BY v.id";

function lireDemande(brut: unknown) {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return null;
  const corps = brut as Record<string, unknown>;
  if (Object.keys(corps).length !== 2 || !Object.hasOwn(corps, "reference") || !Object.hasOwn(corps, "revision")
    || !Number.isSafeInteger(corps["revision"]) || Number(corps["revision"]) < 1) return null;
  return { revision: Number(corps["revision"]), reference: corps["reference"] };
}

/** Produit une enveloppe éphémère dans la seule portée GeoData du demandeur. */
export async function produireEnveloppeSiteK1(utilisateurId: string, siteId: string, brut: unknown): Promise<Resultat> {
  const demande = lireDemande(brut);
  if (!demande) return nonEvalue("demande-invalide");
  const candidat = constituerEnveloppeSite(demande.reference as EnveloppeSiteGeoData["reference"]);
  if (!candidat.ok) return nonEvalue("reference-invalide");
  const reference = candidat.enveloppe.reference;

  return transaction(async (client) => {
    const [site] = await requete<SiteRelu>(
      `SELECT s.revision, s.origine, ST_AsGeoJSON(s.geom, 9)::jsonb AS geometrie
         FROM geodata_sites s JOIN geodata_espaces e ON e.id = s.espace_id
        WHERE s.id = $1 AND e.proprietaire_id = $2 AND e.type = 'personnel'`,
      [siteId, utilisateurId], client,
    );
    if (!site) return nonEvalue("site-inaccessible");
    if (site.revision !== demande.revision) return nonEvalue("revision-perimee");
    const { point, nature, unite, zoneId } = reference.entree;
    const { type, coordinates } = site.geometrie;
    if (site.origine !== "emplacement" || type !== "Point" || !Array.isArray(coordinates) || !point)
      return nonEvalue("origine-non-declaree");
    if (nature !== "point" || unite !== undefined || zoneId !== undefined) return nonEvalue("reference-invalide");
    if (point.lon !== coordinates[0] || point.lat !== coordinates[1]) return nonEvalue("origine-non-concordante");
    if (reference.lectures.some(({ rubrique }) => rubrique === "services") && !rayonProximiteValide(reference.entree.rayonM))
      return nonEvalue("rayon-proximite-invalide");

    if (reference.lectures.some(({ rubrique }) => rubrique === "prix")
      && !capacitesPrixDe(await rolesDe(utilisateurId, client)).has("prix-exporter")) return nonEvalue("capacite-prix-absente");

    const ids = [...new Set(reference.lectures.map(({ versionId }) => versionId))];
    const versions = ids.length ? await requete<VersionRelue>(VERSIONS_K1, [ids, point.lon, point.lat], client) : [];
    const parVersion = new Map(versions.map(v => [v.id, v]));
    const provenances = new Map<string, Provenance>();
    for (const { rubrique, versionId, empreinteVersion } of reference.lectures) {
      const version = parVersion.get(versionId);
      if (version?.empreinte !== empreinteVersion) return nonEvalue("version-inaccessible");
      const droits = lireDroits(version.droits);
      if (!verifierUsage(droits, "consultation").ok) return nonEvalue("version-inaccessible");
      if (droits.partage === "refuse" || droits.export === "refuse") return nonEvalue("droits-refuses");
      if (droits.partage === "inconnu" || droits.export === "inconnu") return nonEvalue("droits-inconnus");
      if (version.qualification !== "qualifiee") return nonEvalue("qualification-absente");
      // La lecture ordinaire ne fournit pas de provenance V1 transmissible pour les unités, les prix et le terrain.
      if ((rubrique !== "indicateurs" && rubrique !== "services" && rubrique !== "grilles") || !version[rubrique])
        return nonEvalue("lecture-non-attestee");

      provenances.set(version.id, provenanceDe({
        id: version.id, libelle: version.libelle, empreinte: version.empreinte, periode: version.periode,
        publieeLe: version.publiee_le?.toISOString() ?? null, licence: version.licence, attribution: version.attribution,
        urlSource: version.url_source, precision: version.precision_donnees, qualification: QUALIFIEE, droits, privee: false,
        source: { id: version.source_id, titre: version.titre, producteur: version.producteur, couverture: version.couverture },
      }));
    }
    const reconstruite = reconstituerReferenceSite(reference, provenances, []);
    if (!reconstruite) return nonEvalue("reference-invalide");
    const produit = constituerEnveloppeSite(reconstruite);
    if (!produit.ok) return nonEvalue("reference-invalide");
    const versionsAutorisees = versions.map(({ id, empreinte }) => ({ versionId: id, empreinteVersion: empreinte }));
    return {
      etat: "evalue", revision: site.revision, enveloppe: produit.enveloppe,
      compteRenduClient: { constitueeLe: reference.constitueeLe, rayonM: reference.entree.rayonM ?? null, exclusions: reference.exclusions },
      portee: { empreinteSite: produit.enveloppe.empreinte, versionsAutorisees },
    };
  }, { lectureRepetable: true });
}
