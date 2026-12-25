import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import { z } from "zod";
import { espacementMetrique, ligneDeVisee, isovisteHorizontale, fractionCielVisible, ligneHorizon, type ReponseVisibilite } from "@parcours/geodata-model";
import { placerAvecProfil, parametresPreuve, SQL_PREUVE } from "./contexte-3d.js";
import type { Executeur } from "./terrain/services.js";
import type { StockageTerrain } from "./terrain/stockage.js";

const nombre = z.number().finite();
const texte = z.string().trim().min(1).max(200);
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const geo = z.object({ repere: z.literal("geographic"), lon: nombre.min(-180).max(180), lat: nombre.min(-90).max(90) });
const local = z.object({ repere: z.literal("local"), x: nombre, y: nombre });
const edition = { versionId: texte, empreinte: sha };
export const requeteVisibilite = z.object({ lon: geo.shape.lon, lat: geo.shape.lat, versionId: texte }).strict();
type Requete = z.infer<typeof requeteVisibilite>;

// Extension facultative du relevé indépendant. Aucune géométrie ni attestation
// ne vient de la requête. Les cotes sont absolues dans le même repère local.
const dossier = z.object({
  objet: z.object({ ...edition, source: texte, code: texte, fiche: sha, ancre: geo,
    theme: z.enum(["bati", "routes", "vegetation", "modeles-importes"]) }),
  terrain: z.object({ ...edition, finProfil: geo, pas: nombre.min(0.05).max(10000) }),
  repere: z.object({ origine: geo, nord: nombre, zero: nombre, systemeVertical: texte,
    axes: z.literal("lon-lat"), unite: z.literal("m"), toleranceM: nombre.nonnegative(),
    emprise: z.object({ sudOuest: geo, nordEst: geo }) }),
  hauteurObservateurM: nombre, cible: local.extend({ z: nombre }), porteeM: nombre.positive(),
  couverture: z.object({ centre: geo, rayonM: nombre.positive(), exhaustive: z.literal(true),
    sansLacune: z.literal(true), reliefInclus: z.literal(true), reference: texte }),
  volumes: z.array(z.object({ id: texte, contour: z.array(local).min(3).max(64),
    bas: nombre.nullable(), haut: nombre.nullable() }).strict()).max(64),
}).strict();
const piece = z.object({ chemin: texte, empreinte: sha });
/** Relevé indépendant archivé, avec son dossier facultatif : sert la visibilité (G14) et le contexte du relief (PLA-110). */
export const archive = z.object({
  etatTerrain: sha, chemin: texte, empreinte: sha, fiche: piece, version: texte, fichierTerrain: piece,
  controles: z.array(z.object({ reference: texte, point: geo, cible: local })).min(2).max(256),
  visibilite: dossier,
});
const refus = (motif: string) => ({ etat: "non évalué", valeur: null, motif } as const);
const signature = (valeur: unknown) => createHash("sha256").update(JSON.stringify(valeur)).digest("hex");

// G10-f contrôle les deux éditions, les empreintes des pièces et les droits.
// Ici, lier aussi l'archive MNT et l'unique fiche de l'objet à la sélection.
export const sqlInventaire = (ancre: string, limite: number) => `
    SELECT r.chemin, CASE WHEN altitude.empreinte = visibilite->'terrain'->>'empreinte'
      THEN encode(sha256(convert_to(jsonb_build_array(t, altitude.cle_stockage,
      altitude.empreinte, m.droits)::text, 'UTF8')), 'hex') END AS "etatTerrain",
      r.empreinte, m.id AS version, contenu_json->'controles' AS controles,
      jsonb_build_object('chemin', f.chemin, 'empreinte', f.empreinte) AS fiche,
      jsonb_build_object('chemin', a.chemin, 'empreinte', a.empreinte) AS "fichierTerrain", visibilite
    FROM geodata_terrain_versions t
    JOIN geodata_fichiers a ON a.source_cle = t.cle AND a.role = 'donnees' AND a.empreinte = t.empreinte
      AND a.retire_le IS NULL AND encode(sha256(a.contenu),'hex') = t.empreinte
    JOIN geodata_fichiers r ON r.role = 'reference' AND r.retire_le IS NULL
      AND r.chemin LIKE 'references/%.json' AND encode(sha256(r.contenu),'hex') = r.empreinte
    JOIN geodata_sources s ON s.cle = r.source_cle AND s.espace_id IS NULL
    JOIN geodata_versions m ON m.source_id = s.id AND m.empreinte = r.empreinte AND m.etat = 'publiee'
      AND m.retiree_le IS NULL AND m.espace_id IS NULL AND m.qualification = 'qualifiee' AND NOT m.synthetique
    JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.role = 'fiche' AND f.chemin = s.cle || '.json'
      AND f.retire_le IS NULL
    CROSS JOIN LATERAL (SELECT convert_from(r.contenu, 'UTF8')::jsonb AS contenu_json) j
    CROSS JOIN LATERAL (SELECT contenu_json->'visibilite' AS visibilite) v
    LEFT JOIN geodata_terrain_fichiers altitude ON altitude.terrain_version_id = t.id
      AND altitude.role = 'derive' AND altitude.nature = 'altitude' AND altitude.cle_stockage IS NOT NULL
    CROSS JOIN selection
    WHERE t.id = selection.mnt AND t.etat = 'publie' AND t.produit = 'MNT' AND NOT t.synthetique AND NOT t.demonstration
      AND visibilite->'terrain'->>'versionId' = t.id
      AND ${ancre}
      AND (SELECT count(*) FROM geodata_fichiers o WHERE o.role = 'fiche' AND o.retire_le IS NULL
        AND o.chemin !~ '/' AND o.source_cle = visibilite->'objet'->>'source') = 1
    ORDER BY r.chemin
    LIMIT ${limite}`;
const SQL_INVENTAIRE = sqlInventaire("visibilite->'objet'->'ancre' = jsonb_build_object('repere','geographic','lon',selection.lon,'lat',selection.lat)", 2);

// Deux requêtes fixes. Les paramètres $7, $8 et $12 de G10 désignent l’ancre et le MNT.
const SQL_LECTURE = `WITH selection AS (SELECT $1::text AS mnt, $2::float8 AS lon, $3::float8 AS lat)
  ${SQL_INVENTAIRE}`;
const SQL_CONFIRMATION = `WITH selection AS (SELECT $12::text AS mnt, $7::float8 AS lon, $8::float8 AS lat),
  inventaires AS (${SQL_INVENTAIRE}), pieces AS (${SQL_PREUVE})
  SELECT i.*, (SELECT jsonb_agg(p) FROM pieces p) AS preuves FROM inventaires i`;

async function lire(ex: Executeur, stockage: StockageTerrain | null, q: Requete) {
  const { rows } = await ex.query(SQL_LECTURE, [q.versionId, q.lon, q.lat]);
  if (rows.length !== 1) return refus("inventaire");
  const preuve = archive.safeParse(rows[0]);
  if (!preuve.success) return refus("preuves");
  const { visibilite: v, chemin, empreinte, fiche, controles, version, fichierTerrain } = preuve.data;
  const { objet, terrain, couverture, cible, porteeM, volumes } = v;
  if (terrain.versionId !== q.versionId || objet.ancre.lon !== q.lon || objet.ancre.lat !== q.lat
    || couverture.centre.lon !== q.lon || couverture.centre.lat !== q.lat) return refus("reference");
  const repere = { ...v.repere, controles, releve: { chemin, empreinte, fiche } };
  if (volumes.reduce((n, v) => n + v.contour.length, 0) > 256) return refus("budget");
  const placement = await placerAvecProfil(ex, stockage, { objet, terrain, repere });
  if (!placement.valeur || placement.ligne.edition_mesure !== version) return refus("placement");
  const { x, y, z, interpolee } = placement.valeur;
  const observateur = { repere: "local" as const, x, y, z: z + v.hauteurObservateurM };
  const { sudOuest: so, nordEst: ne } = repere.emprise;
  const marge = (lon: number, lat: number) => {
    const { pasX, pasY } = espacementMetrique(repere.origine.lat, lon, lat);
    return Math.min(pasX, pasY);
  };
  const rayon = Math.max(porteeM, Math.hypot(cible.x - x, cible.y - y));
  if (rayon > couverture.rayonM || rayon > marge(q.lon - so.lon, q.lat - so.lat)
    || rayon > marge(ne.lon - q.lon, ne.lat - q.lat)) return refus("couverture");
  if (v.hauteurObservateurM < 0 || !Number.isFinite(observateur.z)) return refus("relief");
  // Le profil peut contredire le relevé, jamais prouver la couverture du disque.
  // Même hors de la visée, un sommet au-dessus de l’œil peut masquer le ciel.
  const dx = cible.x - x, dy = cible.y - y, distance = Math.hypot(dx, dy);
  // Même borne que ligneDeVisee : un milliardième de la longueur 3D du segment.
  const dz = cible.z - observateur.z;
  const longueurVisee = Math.hypot(dx, dy, dz);
  const epsilonVisee = 1e-9 * longueurVisee;
  let premiereInterception = Infinity;
  // À la verticale, seule la cote attestée à l’ancre intervient. Les deux
  // extrémités du segment ouvert sont exclues dans la bande du noyau.
  if (distance === 0 && v.hauteurObservateurM > epsilonVisee && z - cible.z > epsilonVisee) {
    premiereInterception = v.hauteurObservateurM / longueurVisee;
  }
  for (const { altitude, chainage, position } of placement.points) {
    if (altitude === null || chainage === 0) continue;
    const cote = altitude - repere.zero;
    const d = position ? Math.hypot(position.x - x, position.y - y) : chainage;
    if (!Number.isFinite(cote) || !Number.isFinite(d)) return refus("relief");
    if (d > rayon) continue;
    const surVisee = position && d < distance && Math.hypot(position.x - x - dx * (d / distance),
      position.y - y - dy * (d / distance)) <= 1e-9 * distance;
    // Comparer les dénivelés depuis l’ancre, sans soustraire le zéro aux deux altitudes MNT.
    const hauteurDepuisOeil = (altitude - placement.valeur.altitude) - v.hauteurObservateurM;
    const intercepte = surVisee && d > 0 && hauteurDepuisOeil - dz * (d / distance) >= -epsilonVisee;
    if (intercepte) premiereInterception = Math.min(premiereInterception, d / distance);
    if (cote <= observateur.z && !intercepte) continue;
    // Un volume de même hauteur ailleurs ne justifie pas ce sommet.
    if (!position || !volumes.some(({ contour, bas, haut }) => {
      if (bas === null || haut === null || bas - cote > epsilonVisee || cote - haut > epsilonVisee) return false;
      const signes = contour.map((a, i) => {
        const b = contour[(i + 1) % contour.length]!;
        return (b.x - a.x) * (position.y - a.y) - (b.y - a.y) * (position.x - a.x);
      });
      return signes.every(s => s >= 0) || signes.every(s => s <= 0);
    })) return refus("relief");
  }
  const provenance = { version, chemin, empreinte, fiche, fichierTerrain, objet: objet.versionId,
    ficheObjet: objet.fiche, empreinteObjet: objet.empreinte, terrain: terrain.versionId, derive: terrain.empreinte,
    verticale: repere.systemeVertical, interpolee, couverture: couverture.reference,
    rayonM: couverture.rayonM, porteeM, attribution: placement.objet.attribution, licence: placement.objet.licence };
  const revision = signature([preuve.data, placement]);
  const scene = { revision, observateur, volumes, rayonCouvertM: couverture.rayonM };
  if (Number.isFinite(premiereInterception)) {
    // Un prisme suspendu peut contenir le sommet sans couper la visée.
    // Le premier obstacle attesté doit couper le segment au plus tard au point connu du MNT.
    const visee = ligneDeVisee(scene, cible);
    const limite = premiereInterception * longueurVisee;
    if (!visee.valeur || visee.valeur.libre || visee.valeur.distanceM === null
      || visee.valeur.distanceM > limite + visee.provenance.epsilonM) return refus("relief");
  }
  // Une seule photographie SQL après le dernier profil et la dernière preuve.
  const confirmer = async () => {
    const { rows: finales } = await ex.query(SQL_CONFIRMATION, parametresPreuve(objet, repere, terrain.versionId));
    if (finales.length !== 1 || !isDeepStrictEqual(finales[0]?.preuves, [placement.ligne])) return false;
    const finale = archive.safeParse(finales[0]);
    return finale.success && isDeepStrictEqual(finale.data, preuve.data);
  };
  return { etat: "évalué", confirmer, valeur: { provenance, cible, porteeM, scene, nord: repere.nord } } as const;
}

type Lecture = NonNullable<Awaited<ReturnType<typeof lire>>["valeur"]>;

/** Relire les pièces et les droits après calcul, y compris pour une réponse en cache chez l'appelant. */
export async function avecPreuves<T>(ex: Executeur, stockage: StockageTerrain | null, requete: Requete,
  calcul: (lecture: Lecture) => T, signal?: AbortSignal) {
  const demande = requeteVisibilite.safeParse(requete);
  if (!demande.success) return refus("reference");
  try {
    if (signal?.aborted) return refus("annulation");
    const avant = await lire(ex, stockage, demande.data);
    if (!avant.valeur) return avant;
    if (signal?.aborted) return refus("annulation");
    const valeur = calcul(avant.valeur);
    const apres = await lire(ex, stockage, demande.data);
    if (!apres.valeur || signal?.aborted || avant.valeur.scene.revision !== apres.valeur.scene.revision) return refus("revision");
    if (!await apres.confirmer().catch(() => false) || signal?.aborted) return refus("revision");
    return { etat: "évalué", valeur } as const;
  } catch { return refus("preuves"); }
}

export async function lireVisibilite(ex: Executeur, stockage: StockageTerrain | null,
  demande: unknown, signal?: AbortSignal): Promise<ReponseVisibilite> {
  const selection = requeteVisibilite.safeParse(demande);
  if (!selection.success) return refus("reference");
  const reference = selection.data;
  const divisions = 360, algorithme = "geodata.visibilite.1-f";
  return avecPreuves(ex, stockage, reference, ({ scene, cible, porteeM, provenance, nord }) => {
    const revision = signature([algorithme, divisions, scene.revision, reference]);
    const copie = { ...scene, revision };
    const visee = ligneDeVisee(copie, cible);
    const isoviste = isovisteHorizontale(copie, porteeM, divisions);
    if (isoviste.valeur?.aireM2 === 0) isoviste.valeur.contour = [];
    const ciel = fractionCielVisible(copie, porteeM, divisions);
    const horizon = ligneHorizon(copie, porteeM, divisions, nord);
    return { reference, revision, observateur: copie.observateur, cible, visee, isoviste, ciel, horizon,
      provenance: { ...provenance, algorithme, divisions } };
  }, signal);
}
