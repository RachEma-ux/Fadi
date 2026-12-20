import { espacementMetrique, lireDroits, type DroitsVersion } from "@parcours/geodata-model";
import { empreinteAttendue, type EmpreintesFiche } from "./empreinte-fiche.js";
import { profilTerrain, ServiceRefuse, type Executeur } from "./terrain/services.js";
import type { StockageTerrain } from "./terrain/stockage.js";

type Point = readonly [number, number];
interface Edition { versionId: string; empreinte: string }

export interface DemandePlacement {
  /** Sommet explicite de la géométrie de référence, jamais un centroïde supposé. */
  objet: Edition & {
    source: string; fiche: string; code: string; ancre: Point;
    theme: "bati" | "routes" | "vegetation" | "modeles-importes";
  };
  terrain: Edition & { finProfil: Point; pas: number };
  repere: {
    origine: Point; nord: number; zero: number | null; systemeVertical: string;
    axes: "lon-lat"; unite: "m"; emprise: readonly [number, number, number, number];
    toleranceM: number; controles: readonly { point: Point; x: number; y: number; reference: string }[];
  };
}

const bloquer = (motif: string) => ({ etat: "blocage qualifié", valeur: null, motif } as const);
const texte = (s: string) => typeof s === "string" && s.trim().length > 0;
const sha = (s: string) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
const permis = (d: DroitsVersion) => d.consultation === "autorise" && d.stockage === "autorise"
  && d.calcul === "autorise" && d.commercial === "autorise";

function controler({ objet, terrain, repere: r }: DemandePlacement) {
  if (!r || r.axes !== "lon-lat" || r.unite !== "m" || !texte(r.systemeVertical) || !Number.isFinite(r.zero)
    || !Number.isFinite(r.nord) || r.nord < 0 || r.nord >= 360 || !Number.isFinite(r.toleranceM) || r.toleranceM < 0
    || !Array.isArray(r.emprise) || r.emprise.length !== 4 || !r.emprise.every(Number.isFinite)) return null;
  const [o, s, e, n] = r.emprise;
  const dedans = (p: Point) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
    && p[0] >= o && p[0] <= e && p[1] >= s && p[1] <= n;
  if (o < -180 || e > 180 || s <= -90 || n >= 90 || o >= e || s >= n || e - o >= 180
    || !dedans(r.origine) || !dedans(objet.ancre) || !dedans(terrain.finProfil)
    || (objet.ancre[0] === terrain.finProfil[0] && objet.ancre[1] === terrain.finProfil[1])
    || !Array.isArray(r.controles) || r.controles.length < 2) return null;
  // Plan tangent WGS 84 de l’origine, tourné du nord vrai comme dans le repère A10.
  const angle = r.nord * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const projeter = ([lon, lat]: Point) => {
    const { pasX: est, pasY: nord } = espacementMetrique(r.origine[1], lon - r.origine[0], lat - r.origine[1]);
    return { x: est * cos + nord * sin, y: -est * sin + nord * cos };
  };
  const distincts = new Set<string>();
  const cibles = new Set<string>();
  let ecartMax = 0;
  for (const c of r.controles) {
    if (!c || !dedans(c.point) || !texte(c.reference) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return null;
    distincts.add(c.point.join(","));
    cibles.add([c.x, c.y].join(","));
    const p = projeter(c.point);
    ecartMax = Math.max(ecartMax, Math.hypot(p.x - c.x, p.y - c.y));
  }
  if (distincts.size < 2 || cibles.size < 2 || !(ecartMax <= r.toleranceM)) return null;
  return { ...projeter(objet.ancre), ecartMax };
}

/** Une fiche et son fichier primaire, actifs et intègres, pour la même édition publique. */
async function preuveObjet(ex: Executeur, o: DemandePlacement["objet"]) {
  const { rows } = await ex.query<{ pieces: EmpreintesFiche; fichier: string; archive: string; licence: string; attribution: string; droits: DroitsVersion }>(`
    SELECT fiche AS pieces, d.chemin AS fichier, d.empreinte AS archive, v.licence, v.attribution, v.droits
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_objets g ON g.couche_id = c.id
    JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.role = 'fiche' AND f.empreinte = $4
    JOIN geodata_fichiers d ON d.source_cle = s.cle AND d.role = 'donnees'
      AND d.empreinte = v.controles->'empreinte'->>'calculee'
    CROSS JOIN LATERAL (SELECT convert_from(f.contenu, 'UTF8')::jsonb AS fiche) q
    WHERE s.cle = $1 AND v.id = $2 AND v.empreinte = $3 AND s.theme = $5 AND g.code = $6
      AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee' AND NOT v.synthetique
      AND v.qualification = 'qualifiee' AND v.controles->>'ok' = 'true' AND v.retiree_le IS NULL
      AND f.retire_le IS NULL AND d.retire_le IS NULL AND encode(sha256(f.contenu),'hex') = f.empreinte
      AND encode(sha256(d.contenu),'hex') = d.empreinte AND fiche->>'cle' = s.cle AND fiche->>'theme' = s.theme
      AND fiche->'version'->>'synthetique' = 'false' AND v.controles->'empreinte'->>'conforme' = 'true'
      AND fiche->'version'->>'fichier' = d.chemin AND fiche->'version'->>'empreinte' = d.empreinte
      AND fiche->'version'->'droits' = v.droits AND fiche->'version'->>'licence' = v.licence
      AND fiche->'version'->>'attribution' = v.attribution AND fiche->'version'->>'libelle' = v.libelle
      AND EXISTS (SELECT 1 FROM ST_DumpPoints(g.geom) p WHERE ST_X(p.geom) = $7 AND ST_Y(p.geom) = $8)
    LIMIT 2`, [o.source, o.versionId, o.empreinte, o.fiche, o.theme, o.code, ...o.ancre]);
  if (rows.length !== 1 || !rows[0]) return null;
  const { pieces, ...preuve } = rows[0];
  return empreinteAttendue(pieces) === o.empreinte && texte(preuve.licence) && texte(preuve.attribution)
    && permis(lireDroits(preuve.droits)) ? preuve : null;
}

/** Placement d'une ancre, sans extrusion, translation verticale corrective ni repli sur un autre terrain. */
export async function placerContexte(ex: Executeur, stockage: StockageTerrain | null, demande: DemandePlacement) {
  const { objet, terrain, repere } = demande;
  if (!objet || !terrain || !texte(objet.source) || !texte(objet.code) || !texte(objet.versionId)
    || !["bati", "routes", "vegetation", "modeles-importes"].includes(objet.theme)
    || !sha(objet.empreinte) || !sha(objet.fiche) || !texte(terrain.versionId) || !sha(terrain.empreinte)) {
    return bloquer("Source, fiche ou édition non identifiée.");
  }
  const position = controler(demande);
  if (!position || repere.zero === null) return bloquer("Repère, emprise ou points de contrôle non validés.");
  try {
    const preuve = await preuveObjet(ex, objet);
    if (!preuve) return bloquer("Objet, fiche qualifiée, archive, ancre ou droits non vérifiés.");
    const lecture = await profilTerrain(ex, stockage, [objet.ancre, terrain.finProfil], terrain.pas, "MNT",
      { versionId: terrain.versionId, empreinte: terrain.empreinte });
    const { recu, sources } = lecture;
    const source = sources[0];
    if (!recu || recu.versionId !== terrain.versionId || recu.empreinte !== terrain.empreinte
      || !permis(lireDroits(recu.droits)) || sources.length !== 1 || source?.versionId !== terrain.versionId) {
      return bloquer("Reçu terrain ou droits non vérifiés.");
    }
    const ref = source.referenceVerticale;
    if (ref.statut !== "declaree" || (ref.code ?? ref.libelle) !== repere.systemeVertical) {
      return bloquer("Référence verticale absente ou différente.");
    }
    const p = lecture.profil.points[0];
    if (!p || !Number.isFinite(p.altitude) || p.chainage !== 0 || p.source !== recu.versionId || p.altitude === null || !Number.isFinite(p.altitude - repere.zero)) {
      return bloquer("Aucune altitude attestée à l’ancre.");
    }
    if (!await preuveObjet(ex, objet)) return bloquer("Preuves de l’objet retirées pendant la lecture.");
    return { etat: "évalué", valeur: { ...position, z: p.altitude - repere.zero, altitude: p.altitude, interpolee: p.interpolee },
      objet: { ...objet, ...preuve }, terrain: { ...recu, source }, repere } as const;
  } catch (e) {
    return bloquer(e instanceof ServiceRefuse ? e.message : "Impossible de vérifier les archives ou le terrain.");
  }
}
