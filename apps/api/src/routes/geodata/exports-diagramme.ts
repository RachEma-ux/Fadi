/**
 * GDE-L05 et L11 · Exports d'une révision enregistrée (SVG, PDF, DXF, GLB) sous verdict serveur.
 *
 * La révision est relue par le même chemin que la réouverture (`charger` : droits de consultation, versions,
 * empreinte) ; une révision périmée est « indisponible », jamais exportée. Puis chaque calque visible (ou le seul
 * calque demandé) doit avoir le droit `export` autorisé ; un calque matriciel est refusé (pas de capture déguisée en
 * vectoriel). Un seul refus bloque l'export, avec un motif par calque. Aucun fichier n'est stocké : la remise relit
 * les droits, régénère le fichier et compare son empreinte à celle du verdict.
 *
 * GDE-L05-R3 : les lectures (verrous `FOR SHARE` de `charger`) se font dans une transaction courte ; la composition du
 * plan et l'encodage du fichier ont lieu après, hors transaction, verrous relâchés. Une version publiée est immuable et
 * la remise recompose et compare l'empreinte : un changement entre lecture et inscription est donc toujours rattrapé.
 * Débit limité par compte sur la demande et la remise ; les exports expirés sont effacés au fil des demandes.
 */
import { createHash } from "node:crypto";
import { Router, type Request } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import {
  classer, composerPlanDiagramme, COULEUR_ABSENTE, couleurCategorie, encoderExportDiagramme, FORMATS_EXPORT_DIAGRAMME, legende,
  lireDroits, POINTS_MAX_EXPORT, projectionDiagramme, verifierUsage, type CalqueExport, type Composition, type DemandePlanDiagramme, type FormatExportDiagramme,
  type FeuillePlan, type GeometrieExport, type LectureAxonometrie, type ReliefExport, type RepereExport,
} from "@parcours/geodata-model";
import { erreur, espacePersonnel, journal, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { newId } from "../../lib/ids.js";
import { exporterGlbDiagramme, preparerSceneGlb, SurfaceGlbInrepresentable, type SourceGlbDiagramme } from "../../lib/geodata/glb-diagramme.js";
import { lireGeometriesQualifiees, MOTIFS_GEOMETRIE } from "../../lib/geodata/lecture-axonometrie.js";
import { sourcesPubliees, type SourceTerrain } from "../../lib/geodata/terrain/services.js";
import { categoriesDeCouche } from "./consultation.js";
import {
  charger, chargerAvecContexte, FeuilleIndisponible, MESSAGE_PREUVE_ALTEREE, PreuveInvalide, Refus, transactionDiagramme, type Portee,
} from "./diagrammes.js";
import { attributionAvecMentions } from "../../lib/geodata/mentions-licence.js";

export const exportsDiagrammeRouter = Router();

const DUREE_MS = 30 * 24 * 3_600_000;
/** Borne des objets lus par calque dans le cadre ; au-delà, refus motivé (aucun objet omis en silence). */
export const OBJETS_MAX_EXPORT = 5000;
const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const demande = z.discriminatedUnion("format", [
  z.strictObject({ format: z.enum(FORMATS_EXPORT_DIAGRAMME), calque: identifiant.nullable().optional(), langue: z.enum(["fr", "en"]).optional() }),
  z.strictObject({ format: z.literal("glb"), espacementM: z.number().nonnegative() }),
]);
type DemandeExport = z.infer<typeof demande>;

/** Entrées de légende par calque catégorisé dans le cartouche. */
const LEGENDE_MAX = 12;
export const MOTIFS_EXPORT = {
  matriciel: "Calque matriciel : il ne s'exporte pas en vectoriel. Masquez-le pour exporter le reste, ce qui crée une nouvelle révision.",
  volume: `Trop d'objets dans le cadre pour un export vectoriel (plus de ${OBJETS_MAX_EXPORT}).`,
  legende: "La légende ne tient pas sur la feuille : changez l’orientation ou la place de la légende, ou masquez des couches.",
  volumeCourbes: "Trop de courbes de niveau dans le cadre pour un export vectoriel : choisissez une équidistance plus grande.",
  dessin: "Le dessin de ce diagramme ne peut pas être exporté (zone ou volume hors des bornes de l'export).",
  geometrie: MOTIFS_GEOMETRIE.preuve,
  precisionGlb: "Certaines faces ne peuvent pas être représentées à la précision du format GLB.",
} as const;

interface RefusCalque { coucheId: string | null; titre: string; motif: string }
type Verdict =
  | { etat: "indisponible" }
  | { etat: "preuve_alteree" }
  | { etat: "calque-inconnu" }
  | { etat: "refuse"; refus: RefusCalque[]; attributions: string[] }
  | { etat: "autorise"; octets: Uint8Array; mediaType: string; extension: string; empreinte: string; attributions: string[];
      sources: { coucheId: string; titre: string; licence: string; attribution: string }[]; nom: string };

/** Entrées lues d'un export autorisé à ce stade (droits vérifiés, objets lus), à composer hors transaction. */
interface Entrees { etat: "entrees"; format: FormatExportDiagramme; demande: DemandePlanDiagramme; calques: CalqueExport[]; attributions: string[]; nom: string }
interface EntreesGlb {
  etat: "entrees-glb"; lecture: LectureAxonometrie; sources: readonly SourceGlbDiagramme[];
  espacementM: number; attributions: string[]; nom: string;
}
type Lecture = Exclude<Verdict, { etat: "autorise" }> | Entrees | EntreesGlb;

/** Composition du plan et encodage du fichier, hors transaction (aucun verrou tenu pendant le calcul). */
function composer(e: Lecture): Verdict {
  if (e.etat === "entrees-glb") {
    const refuser = (motif: string): Verdict =>
      ({ etat: "refuse", refus: [{ coucheId: null, titre: e.nom, motif }], attributions: e.attributions });
    const scene = preparerSceneGlb(e.lecture, e.sources, e.espacementM);
    if (!scene) return refuser(MOTIFS_EXPORT.geometrie);
    try {
      const octets = exporterGlbDiagramme(scene);
      return {
        etat: "autorise", octets, mediaType: "model/gltf-binary", extension: "glb",
        empreinte: createHash("sha256").update(octets).digest("hex"), attributions: e.attributions, nom: e.nom,
        sources: scene.calques.map(c => ({ coucheId: c.source.coucheId, titre: c.titreCalque, licence: c.licence, attribution: c.attribution })),
      };
    } catch (incident) {
      if (incident instanceof SurfaceGlbInrepresentable) return refuser(MOTIFS_EXPORT.precisionGlb);
      if (incident instanceof RangeError) return refuser(MOTIFS_GEOMETRIE.triangulation);
      throw incident;
    }
  }
  if (e.etat !== "entrees") return e;
  const plan = composerPlanDiagramme(e.demande);
  if (!plan.ok) return { etat: "refuse", refus: [{ coucheId: e.demande.calqueSeul, titre: e.nom, motif: plan.motif === "legende" ? MOTIFS_EXPORT.legende : MOTIFS_EXPORT.dessin }], attributions: e.attributions };
  const fichier = encoderExportDiagramme(plan.plan, e.format);
  return {
    etat: "autorise", ...fichier, empreinte: createHash("sha256").update(fichier.octets).digest("hex"), attributions: e.attributions, nom: e.nom,
    sources: e.calques.map((c) => ({ coucheId: c.coucheId, titre: c.titre, licence: c.licence, attribution: c.attribution })),
  };
}

/**
 * Remise : la langue de la feuille n'est pas rangée avec le verdict, l'empreinte désigne la version française ou
 * anglaise. L'anglais est essayé aussi quand la légende française ne tient pas : les deux n'ont pas la même longueur.
 */
export function composerRemise(l: Lecture, empreinte: string): Verdict {
  const v = composer(l);
  if (l.etat !== "entrees" || !l.demande.feuille || (v.etat === "autorise" && v.empreinte === empreinte)) return v;
  const anglais = composer({ ...l, demande: { ...l.demande, feuille: { ...l.demande.feuille, langue: "en" } } });
  return anglais.etat === "autorise" && anglais.empreinte === empreinte ? anglais : v;
}

/** Crédits du terrain d'une feuille, comme à l'écran (`CreditsPlan`). */
export function reliefExport(s: Pick<SourceTerrain, "id" | "titre" | "produit" | "niveau" | "etiquette" | "attribution" | "licence" | "pas" | "referenceVerticale">,
  equidistance: number, courbes: ReliefExport["courbes"]): ReliefExport {
  return {
    versionId: s.id, equidistance, courbes, pas: s.pas, titre: `${s.produit} / ${s.niveau}`,
    credits: [
      `${s.etiquette ? `${s.etiquette} / ` : ""}${s.titre} / ${s.id} / ${s.attribution} / ${s.licence.nom}`,
    ],
    reference: s.referenceVerticale.statut === "declaree" ? s.referenceVerticale.libelle : null,
  };
}

/** Lectures d'une révision (droits, zone, objets), identiques à la demande et à la remise ; dans une transaction. */
async function lire(db: Executeur, p: Portee, id: string, numero: number, requete: DemandeExport, exportId: string): Promise<Lecture> {
  let lu: Awaited<ReturnType<typeof charger>>;
  let lectureGlb: Awaited<ReturnType<typeof chargerAvecContexte>> | undefined;
  try {
    if (requete.format === "glb") lectureGlb = await chargerAvecContexte(db, p, id, numero);
    lu = lectureGlb?.diagramme ?? await charger(db, p, id, numero);
  } catch (e) {
    if (e instanceof Refus || e instanceof FeuilleIndisponible) return { etat: "indisponible" };
    if (e instanceof PreuveInvalide) return { etat: e.motif };
    throw e;
  }
  const calque = requete.format === "glb" ? null : requete.calque ?? null;
  const carte = lu.carte as Composition;
  const visibles = carte.couches.filter((k) => k.visible && (requete.format !== "glb" || k.opacite > 0));
  if (calque !== null && !visibles.some((k) => k.coucheId === calque)) return { etat: "calque-inconnu" };
  const cibles = calque === null ? visibles : visibles.filter((k) => k.coucheId === calque);
  const { rows } = await db.query(`SELECT c.id, c.titre, c.version_id, v.droits, v.attribution, v.licence
    FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id WHERE c.id = ANY($1::text[])`, [cibles.map((k) => k.coucheId)]);
  const refus: RefusCalque[] = [];
  // Feuille L04 avec terrain : ses courbes partent avec tout le diagramme, sous le droit d'export du terrain.
  const terrain = requete.format !== "glb" && calque === null ? lu.feuille?.terrain ?? null : null;
  const source = terrain && (await sourcesPubliees(db)).find((s) => s.id === terrain.versionId);
  if (terrain && !source) return { etat: "indisponible" };
  if (source) {
    const d = verifierUsage(source.droits, "export");
    if (!d.ok) refus.push({ coucheId: null, titre: source.titre, motif: d.motif });
  }
  for (const k of cibles) {
    const r = rows.find((x) => x.id === k.coucheId && x.version_id === k.versionId);
    if (!r) { refus.push({ coucheId: k.coucheId, titre: k.coucheId, motif: "Couche indisponible." }); continue; }
    if (k.style.mode === "raster") {
      refus.push({ coucheId: k.coucheId, titre: r.titre, motif: requete.format === "glb" ? MOTIFS_GEOMETRIE.surface : MOTIFS_EXPORT.matriciel });
      continue;
    }
    const d = verifierUsage(lireDroits(r.droits), "export");
    if (!d.ok) refus.push({ coucheId: k.coucheId, titre: r.titre, motif: d.motif });
  }
  const attributions = [...new Set([...rows.map((r) => String(r.attribution)), ...(source ? [source.attribution] : [])].map(attributionAvecMentions))];
  if (refus.length) return { etat: "refuse", refus, attributions };
  if (requete.format === "glb") {
    if (!lectureGlb) return { etat: "indisponible" };
    const { definition, contexte, resultatLocal } = lectureGlb;
    const lecture = await lireGeometriesQualifiees(db, definition, contexte, resultatLocal, lu.nom, p.triangulations);
    if (lecture.etat === "indisponible") return { etat: "refuse", refus: lecture.refus, attributions };
    return {
      etat: "entrees-glb", lecture: { definition, contexte, geometries: lecture.geometries }, sources: lecture.sources,
      espacementM: requete.espacementM, attributions, nom: lu.nom,
    };
  }

  const { rows: [z0] } = await db.query(`SELECT ST_AsGeoJSON(geom, 7) AS g FROM geodata_zones WHERE id = $1 AND espace_id = $2 AND revision = $3`,
    [lu.zoneId, p.espaceId, lu.revisionZone]);
  const zoneGeometrie = z0 ? (JSON.parse(z0.g as string) as GeometrieExport) : null;
  const projection = zoneGeometrie && projectionDiagramme(zoneGeometrie);
  if (!zoneGeometrie || !projection) return { etat: "refuse", refus: [{ coucheId: null, titre: lu.nom, motif: MOTIFS_EXPORT.dessin }], attributions };
  const [ouest, sud, est, nord] = projection.empriseVue;
  const calques: CalqueExport[] = [];
  for (const k of cibles) {
    const r = rows.find((x) => x.id === k.coucheId)!;
    // La propriété, l'opérateur et la valeur restent des paramètres, y compris pour une clé JSON.
    const { rows: objets } = await db.query(`SELECT code,
        ST_AsGeoJSON(ST_ClipByBox2D(geom, ST_MakeEnvelope($2, $3, $4, $5, 4326)), 7) AS g
      FROM (
        SELECT o.code, o.geom, CASE $7::text
          WHEN 'nom' THEN coalesce(o.nom, '')
          WHEN 'code' THEN o.code
          ELSE coalesce(o.proprietes ->> $7::text, '')
        END AS attribut
        FROM geodata_objets o WHERE o.couche_id = $1 AND o.geom && ST_MakeEnvelope($2, $3, $4, $5, 4326)
      ) AS candidats
      WHERE $7::text IS NULL
         OR ($8::text = 'egal' AND lower(attribut) = lower($9::text))
         OR ($8::text = 'contient' AND lower(attribut) LIKE '%' || lower($9::text) || '%')
      ORDER BY code LIMIT $6`,
    [k.coucheId, ouest, sud, est, nord, OBJETS_MAX_EXPORT + 1,
      k.filtre?.propriete ?? null, k.filtre?.operateur ?? null, k.filtre?.valeur ?? null]);
    if (objets.length > OBJETS_MAX_EXPORT) return { etat: "refuse", refus: [{ coucheId: k.coucheId, titre: r.titre, motif: MOTIFS_EXPORT.volume }], attributions };
    const style = k.style;
    let couleur: (code: string) => string = () => COULEUR_ABSENTE;
    let entrees: { libelle: string; couleur: string }[] = [];
    if (style.mode === "simple") {
      couleur = () => style.couleur;
      entrees = [{ libelle: r.titre, couleur: style.couleur }];
    } else if (style.mode === "categories") {
      const categories = await categoriesDeCouche(k.coucheId);
      const rangs = new Map(categories.map((c) => [c.code, couleurCategorie(c.rang)]));
      couleur = (code) => rangs.get(code) ?? COULEUR_ABSENTE;
      // Légende : les catégories présentes dans le cadre (au plus 12), le reste compté, jamais omis en silence.
      const presentes = categories.filter((c) => objets.some((o) => String(o.code) === c.code));
      entrees = presentes.slice(0, LEGENDE_MAX).map((c) => ({ libelle: c.nom ?? c.code, couleur: couleurCategorie(c.rang) }));
      if (presentes.length > LEGENDE_MAX) entrees.push({ libelle: `Autres catégories : ${presentes.length - LEGENDE_MAX}`, couleur: COULEUR_ABSENTE });
      if (objets.some((o) => !rangs.has(String(o.code)))) entrees.push({ libelle: "Catégorie non évaluée", couleur: COULEUR_ABSENTE });
    } else if (style.mode === "thematique") {
      const { rows: [indicateur] } = await db.query(`SELECT unite FROM geodata_indicateurs WHERE id = $1 AND couche_id = $2`, [style.indicateurId, k.coucheId]);
      const { rows: valeurs } = await db.query(`SELECT code, valeur, motif_absence FROM geodata_valeurs WHERE indicateur_id = $1`, [style.indicateurId]);
      const parCode = new Map(valeurs.map((v) => [String(v.code), v.valeur === null ? { valeur: null, motifAbsence: v.motif_absence } : { valeur: Number(v.valeur), motifAbsence: null }]));
      couleur = (code) => {
        const v = parCode.get(code);
        const rang = v ? classer(v, style.seuils) : "absente";
        return rang === "absente" ? COULEUR_ABSENTE : style.couleurs[rang] ?? COULEUR_ABSENTE;
      };
      const presents = objets.flatMap((o) => { const v = parCode.get(String(o.code)); return v ? [v] : []; });
      entrees = legende(presents, style.seuils, style.couleurs, (n) => `${n} ${indicateur?.unite ?? ""}`.trim())
        .map((e) => ({ libelle: e.libelle, couleur: e.couleur }));
    }
    calques.push({
      coucheId: k.coucheId, versionId: k.versionId, titre: r.titre, opacite: k.opacite, legende: entrees,
      attribution: attributionAvecMentions(r.attribution as string), licence: r.licence,
      objets: objets.filter((o) => o.g).map((o) => ({ code: String(o.code), geometrie: JSON.parse(o.g as string) as GeometrieExport, couleur: couleur(String(o.code)) })),
    });
  }
  let relief: ReliefExport | null = null;
  if (terrain && source) {
    const filtre = [source.id, terrain.equidistance, ouest, sud, est, nord];
    // Une ligne par altitude couvre tout le terrain : seuls les points du cadre comptent.
    const { rows: [volume] } = await db.query(`SELECT coalesce(sum(ST_NPoints(ST_ClipByBox2D(geom, ST_MakeEnvelope($3, $4, $5, $6, 4326)))), 0)::float8 AS n FROM geodata_terrain_courbes
      WHERE terrain_version_id = $1 AND equidistance = $2 AND geom && ST_MakeEnvelope($3, $4, $5, $6, 4326)`, filtre);
    if (Number(volume!.n) > POINTS_MAX_EXPORT) return { etat: "refuse", refus: [{ coucheId: null, titre: source.titre, motif: MOTIFS_EXPORT.volumeCourbes }], attributions };
    const { rows: courbes } = await db.query(`SELECT altitude, maitresse, ST_AsGeoJSON(ST_ClipByBox2D(geom, ST_MakeEnvelope($3, $4, $5, $6, 4326)), 7) AS g
      FROM geodata_terrain_courbes WHERE terrain_version_id = $1 AND equidistance = $2 AND geom && ST_MakeEnvelope($3, $4, $5, $6, 4326)
      ORDER BY altitude, id`, filtre);
    relief = reliefExport(source, terrain.equidistance, courbes.filter((c) => c.g)
      .map((c) => ({ altitude: Number(c.altitude), maitresse: c.maitresse === true, geometrie: JSON.parse(c.g as string) as GeometrieExport })));
  }
  const feuille: FeuillePlan | undefined = lu.feuille;
  // Même légende qu'à l'écran : le statut, puis la valeur prouvée, sauf pour un repère illustratif ou sans preuve.
  const reperes: RepereExport[] = (lu.annotations ?? []).filter((a) => cibles.some((k) => k.coucheId === a.coucheId)).map((a) => {
    const p = a.repere.preuve;
    return {
      coucheId: a.coucheId, texte: a.texte, statut: p?.statut ?? "absent", valeur: p && p.statut !== "illustratif" ? `${p.valeur} ${p.unite}` : null,
      position: a.position, couleur: a.repere.couleur, angle: a.repere.angle, taille: a.repere.taille,
    };
  });
  const demande: DemandePlanDiagramme = {
    diagramme: { id, revision: numero, nom: lu.nom }, zone: { id: lu.zoneId, revision: lu.revisionZone, geometrie: zoneGeometrie },
    cadre: lu.mode ?? "rectangle", traces: lu.traces as never, calques, decisionExportId: exportId, calqueSeul: calque,
    ...(feuille ? { feuille: { gabarit: feuille.gabarit, orientation: feuille.orientation, legende: feuille.legende, relief, langue: requete.langue ?? "fr", reperes } } : {}),
  };
  return { etat: "entrees", format: requete.format, demande, calques, attributions, nom: lu.nom };
}

/** Verdict final : lectures dans une transaction courte, composition après, verrous relâchés. */
async function verdict(p: Portee, id: string, numero: number, requete: DemandeExport, exportId: string): Promise<Verdict> {
  const l = await transactionDiagramme(p, (db, porteeLue) => lire(db, porteeLue, id, numero, requete, exportId));
  return composer(l);
}

/** Débit par compte (GDE-L05-R3), en plus de la limite par adresse de l'API ; réglable par l'environnement. */
const MESSAGE_DEBIT = "Trop d'exports demandés : réessayez dans une minute.";
const debitParCompte = (nom: string, variable: string, parDefaut: number) => rateLimit({
  windowMs: 60_000,
  limit: Number(process.env[variable] ?? parDefaut),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${nom}:${req.user?.id ?? ""}`,
  handler: (_req, res) => erreur(res, 429, "trop_de_demandes", MESSAGE_DEBIT),
});
const debitDemandes = debitParCompte("gde-export", "GEODATA_EXPORT_DIAGRAMME_RATE_LIMIT", 20);
const debitRemises = debitParCompte("gde-export-fichier", "GEODATA_EXPORT_DIAGRAMME_FICHIER_RATE_LIMIT", 60);
/** Exports expirés effacés au fil des demandes, par lots bornés (aucune tâche de fond). */
const PURGE_PAR_DEMANDE = 100;

const portee = async (req: Request): Promise<Portee> => ({ espaceId: (await espacePersonnel(req.user!.id)).id, auteur: req.user!.id });
const INDISPONIBLE = "Diagramme indisponible : une source ou la zone a changé de révision. Actualisez le diagramme avant d'exporter.";

exportsDiagrammeRouter.post("/diagrammes/:id/:numero/exports", debitDemandes, async (req, res) => {
  const id = identifiant.safeParse(req.params["id"]);
  const numero = z.coerce.number().int().positive().safeParse(req.params["numero"]);
  const corps = demande.safeParse(req.body ?? {});
  if (!id.success || !numero.success || !corps.success) {
    if (req.body?.format === "glb")
      return erreur(res, 400, "invalid_input", "Espacement de présentation attendu pour le GLB.", { champs: ["format", "espacementM"] });
    return erreur(res, 400, "invalid_input", "Format (svg, pdf ou dxf) et calque facultatif attendus.", { champs: ["format", "calque"] });
  }
  const requete = corps.data;
  const p = await portee(req);
  const calque = requete.format === "glb" ? null : requete.calque ?? null;
  const espacementM = requete.format === "glb" ? requete.espacementM : null;
  const exportId = newId("gdxd");
  const lu = await verdict(p, id.data, numero.data, requete, exportId);
  if (lu.etat === "preuve_alteree") {
    await journal(p.auteur, "diagramme.export.indisponible", id.data, "refus", { revision: numero.data, motif: lu.etat });
    return erreur(res, 422, "resultat_indisponible", MESSAGE_PREUVE_ALTEREE, { motif: lu.etat });
  }
  const resultat = lu.etat === "indisponible" || lu.etat === "calque-inconnu" ? { v: lu, expireLe: null } : await transaction(async (db) => {
    const v = lu;
    await db.query(`DELETE FROM geodata_exports_diagramme WHERE id IN (SELECT id FROM geodata_exports_diagramme WHERE expire_le < now() LIMIT $1)`, [PURGE_PAR_DEMANDE]);
    const maintenant = new Date();
    const expireLe = new Date(maintenant.getTime() + DUREE_MS);
    await db.query(`INSERT INTO geodata_exports_diagramme (id, espace_id, demandeur_id, diagramme_id, diagramme_revision, format, calque, etat, refus, attributions, empreinte, cree_le, expire_le, espacement_m)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12, $13, $14)`,
    [exportId, p.espaceId, p.auteur, id.data, numero.data, requete.format, calque, v.etat, JSON.stringify(v.etat === "refuse" ? v.refus : []),
      JSON.stringify(v.attributions), v.etat === "autorise" ? v.empreinte : null, maintenant, expireLe, espacementM]);
    return { v, expireLe };
  }).catch((e: unknown): { v: { etat: "indisponible" }; expireLe: null } => {
    // 23503 : la révision a disparu entre la lecture et l'inscription (deux transactions) : « indisponible », jamais 500.
    if ((e as { code?: unknown } | null)?.code === "23503") return { v: { etat: "indisponible" }, expireLe: null };
    throw e;
  });
  const { v, expireLe } = resultat;
  if (v.etat === "calque-inconnu") return erreur(res, 400, "invalid_input", "Ce calque n'est pas visible dans cette révision.", { champs: ["calque"] });
  if (v.etat === "indisponible") {
    await journal(p.auteur, "diagramme.export.indisponible", id.data, "refus", { revision: numero.data });
    return erreur(res, 409, "indisponible", INDISPONIBLE, { actualisationVolontaire: true });
  }
  await journal(p.auteur, v.etat === "autorise" ? "diagramme.export.autorise" : "diagramme.export.refuse", exportId, v.etat === "autorise" ? "succes" : "refus",
    { format: requete.format, portee: calque === null ? "diagramme" : "calque", refus: v.etat === "refuse" ? v.refus.length : 0 });
  res.status(201).json({
    id: exportId, etat: v.etat, format: requete.format, calque, diagrammeId: id.data, revision: numero.data,
    ...(espacementM === null ? {} : { espacementM }),
    refus: v.etat === "refuse" ? v.refus : [], attributions: v.attributions, sources: v.etat === "autorise" ? v.sources : [],
    fichier: v.etat === "autorise" ? `/geodata/api/diagrammes/exports/${exportId}/fichier` : null,
    nomFichier: v.etat === "autorise" ? `diagramme-${id.data}-r${numero.data}${calque ? `-${calque}` : ""}.${v.extension}` : null,
    expireLe,
  });
});

/** Remise : propriétaire seul, avant expiration, révision relue et fichier régénéré identique au verdict. */
exportsDiagrammeRouter.get("/diagrammes/exports/:exportId/fichier", debitRemises, async (req, res) => {
  const exportId = identifiant.safeParse(req.params["exportId"]);
  if (!exportId.success) return erreur(res, 404, "not_found", "Ressource introuvable.");
  const p = await portee(req);
  const resultat = await transactionDiagramme(p, async (db, porteeLue) => {
    const { rows: [e] } = await db.query(`SELECT diagramme_id, diagramme_revision, format, calque, empreinte, expire_le, espacement_m FROM geodata_exports_diagramme
      WHERE id = $1 AND espace_id = $2 AND demandeur_id = $3 AND etat = 'autorise'`, [exportId.data, p.espaceId, p.auteur]);
    if (!e) return { statut: 404 as const };
    if (new Date(e.expire_le as string) < new Date()) return { statut: 410 as const };
    const requete = demande.safeParse(e.format === "glb" ? { format: e.format, espacementM: e.espacement_m } : { format: e.format, calque: e.calque });
    const l = requete.success ? await lire(db, porteeLue, e.diagramme_id, e.diagramme_revision, requete.data, exportId.data) : { etat: "indisponible" as const };
    return { statut: 200 as const, l, e };
  });
  if (resultat.statut === 404) return erreur(res, 404, "not_found", "Ressource introuvable.");
  if (resultat.statut === 410) return erreur(res, 410, "export_expire", "Export expiré : relancez l'export.");
  const { l, e } = resultat;
  // Composition et encodage hors transaction : les verrous de lecture sont déjà relâchés.
  const v = composerRemise(l, String(e.empreinte));
  // Droits, styles et objets d'une version publiée sont figés (geodata_version_immuable) : un verdict autorisé ne peut
  // changer à la remise que par un retrait, une zone révisée ou une version effacée, qui rendent la révision indisponible.
  // Tout écart répond donc 409 « relancer » ; un refus recalculé (défense) porte ses motifs.
  if (v.etat !== "autorise" || v.empreinte !== e.empreinte) {
    await journal(p.auteur, "diagramme.export.remise", exportId.data, "refus", { motif: v.etat === "autorise" ? "empreinte" : v.etat });
    if (v.etat === "preuve_alteree") return erreur(res, 409, "relancer", MESSAGE_PREUVE_ALTEREE, { motif: v.etat });
    return erreur(res, 409, "relancer", "Le diagramme ou ses sources ont changé depuis le verdict. Relancez l'export.",
      v.etat === "refuse" ? { refus: v.refus } : {});
  }
  await journal(p.auteur, "diagramme.export.remise", exportId.data, "succes", { format: e.format });
  res.setHeader("Content-Type", v.mediaType);
  res.setHeader("Content-Disposition", `attachment; filename="diagramme-${e.diagramme_id}-r${e.diagramme_revision}${e.calque ? `-${e.calque}` : ""}.${v.extension}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(Buffer.from(v.octets));
});
