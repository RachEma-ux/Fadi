/**
 * Exports autorisés (plan GD-09, GEO 09) : la composition et les versions de la carte sont FIGÉES à la demande ; chaque
 * couche visible est contrôlée (consultable, droit `export` autorisé), le fond aussi. Un seul refus bloque l'export et le
 * motive : aucune couche ni attribution n'est omise silencieusement — l'utilisateur retire lui-même la couche, ce qui crée
 * une nouvelle révision de sa carte. Export permis : fiche de sources HTML conservée 30 jours (privée, téléchargement
 * contrôlé) et liste des attributions à porter sur l'image PNG composée par le navigateur.
 */
import { siteDansExport, type SiteDansExport } from "../../lib/geodata/site-export.js";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { LIBELLES_USAGES, lireDroits, PREFIXE_FOND_NAVIGATEUR, verifierUsage, svgPlanZone, lireModeCadreDiagramme, centreArrondi, centreVue, composerFeuilleCarte, ECHELLE_MIN, empriseFeuille, FORMATS_FEUILLE_CARTE, lignesImagesFeuille, mesurerFeuille, miseEnPageCarte, pdfFeuilleCarte, svgFeuilleCarte, type CadrageFeuille, type CalqueExport, type Composition, type GeometrieExport, type LigneImage } from "@parcours/geodata-model";
import { debitParCompte } from "../../lib/geodata/debit-compte.js";
import { policeExport } from "../../lib/geodata/police-export.js";
import { lireCalqueExport } from "./calques-export.js";
import { erreur, espacePersonnel, fondsConfigures, introuvable, journal, requete, rolesDe, VERSION_CONSULTABLE } from "../../lib/geodata/acces.js";
import { capacitesPrixDe } from "../../lib/geodata/prix/droits.js";
import { newId } from "../../lib/ids.js";
import { COLONNES_VERSION, lireVersion } from "./consultation.js";
import { db, pool } from "../../db/client.js";
import { fondServeurPourExport } from "../../lib/fournisseurs-carte/fonds.js";

export const exportsRouter = Router();

const espaceDe = async (req: Request) => (await espacePersonnel(req.user!.id)).id;
const DUREE_EXPORT_MS = 30 * 24 * 3_600_000;

const echapper = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface LigneSource { coucheId: string; titre: string; version: ReturnType<typeof lireVersion> }

function ficheHtml(carte: { nom: string; revision: number }, sources: LigneSource[], fond: { libelle: string; attribution: string }, analyses: Record<string, unknown>[], date: Date): string {
  const lignes = sources.map(({ titre, version: v }) => `<section><h2>${echapper(titre)}</h2><dl>
<dt>Source</dt><dd>${echapper(v.source.titre)} — ${echapper(v.source.producteur)}</dd>
<dt>Version</dt><dd>${echapper(v.libelle)} (${echapper(v.id)})</dd>
<dt>Période</dt><dd>${echapper(v.periode ?? "Non renseignée")}</dd>
<dt>Licence</dt><dd>${echapper(v.licence)}</dd>
<dt>Attribution</dt><dd>${echapper(v.attribution)}</dd>
<dt>Adresse source</dt><dd>${echapper(v.urlSource ?? "Non applicable")}</dd>
<dt>Récupérée le</dt><dd>${echapper(v.recupereLe ?? "Non renseigné")}</dd>
<dt>Système source</dt><dd>${echapper(v.crsSource)}</dd>
<dt>Empreinte SHA-256</dt><dd><code>${echapper(v.empreinte)}</code></dd>
<dt>Transformations</dt><dd>${(v.transformations as string[] | null)?.map(echapper).join("<br>") || "Aucune"}</dd>
<dt>Droits</dt><dd>${Object.entries(v.droits).map(([u, e]) => `${echapper(LIBELLES_USAGES[u as keyof typeof LIBELLES_USAGES])} : ${echapper(e)}`).join(" · ")}</dd>
${v.synthetique ? "<dt>Nature</dt><dd><strong>Jeu synthétique de test — aucune donnée réelle</strong></dd>" : ""}
</dl></section>`).join("\n");
  const ana = analyses.map((a) => {
    const r = a["resultat"] as Record<string, unknown>;
    const ver = r["version"] as Record<string, unknown>;
    return `<section><h2>Analyse ${echapper(a["id"])}</h2><p>${echapper(r["methode"])}</p><p>Méthode ${echapper(a["methode"])} v${echapper(a["version_methode"])} · zone révision ${echapper(a["zone_revision"])} · version ${echapper(ver["libelle"])} (${echapper(ver["id"])}) · calculée le ${echapper(new Date(a["cree_le"] as string).toISOString())}</p><p>${echapper(r["limites"])}</p></section>`;
  }).join("\n");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Fiche de sources — ${echapper(carte.nom)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;margin:24px;max-width:900px}dt{font-weight:600}dd{margin:0 0 6px 0}section{border-top:1px solid #ccc;padding-top:8px;margin-top:12px}code{word-break:break-all}</style></head>
<body><h1>Fiche de sources — ${echapper(carte.nom)}</h1>
<p>Carte GeoData, révision ${carte.revision}, composition figée le ${echapper(date.toISOString())}. Fond : ${echapper(fond.libelle)}${fond.attribution ? ` (${echapper(fond.attribution)})` : ""}.</p>
<p>Les mesures et analyses sont indicatives : elles ne valent ni document cadastral, ni relevé topographique, ni conclusion réglementaire.</p>
${lignes || "<p>Aucune couche visible.</p>"}
${ana}
</body></html>`;
}

/** Mention du fond dans la fiche d'une feuille vectorielle. */
const FOND_NON_INCLUS = { libelle: "non inclus dans la feuille", attribution: "" };

interface Paire { readonly coucheId: string; readonly versionId: string; readonly titre?: string }
/** `titreInterface` : le titre est un texte de Fadi (traduit), pas le nom d'une couche. */
type Refus = { coucheId: string | null; titre: string; titreInterface?: true; motif: string };

/** Fond d'un export : `null` s'il est exportable, sinon son refus (T11-4, D-GD-15). */
async function fondPourExport(idFond: string) {
  // Un fond fourni par la plateforme (`serveur:*`) n'est exportable que si ses conditions déclarées l'autorisent.
  const fond = fondsConfigures().find((f) => f.id === idFond) ?? (await fondServeurPourExport(db, idFond)) ?? undefined;
  let refus: Refus | null = null;
  // Fond d'un fournisseur réglé dans le navigateur : conditions d'export non établies, jamais exportable.
  if (!fond && idFond.startsWith(PREFIXE_FOND_NAVIGATEUR)) refus = { coucheId: null, titre: "Fond de fournisseur", motif: "Fond d'un fournisseur réglé dans Paramètres : ses conditions d'export ne sont pas établies ; choisissez le fond neutre pour exporter." };
  else if (!fond) refus = { coucheId: null, titre: "Fond cartographique", motif: "Fond non configuré sur ce serveur." };
  else if (!fond.export) refus = { coucheId: null, titre: fond.libelle, motif: "Les conditions de ce fond n'autorisent pas l'export ; choisissez le fond neutre." };
  return { fond, refus };
}

/**
 * Décision d'export, la même pour une couche visible, pour une analyse jointe et à la remise de la fiche : la version est
 * consultable, son droit « export » est accordé, et une couche de prix demande en plus la capacité `prix-exporter`.
 */
async function deciderExport(espaceId: string, userId: string, paires: readonly Paire[]): Promise<{ refus: Refus[]; sources: LigneSource[] }> {
  const refus: Refus[] = [], sources: LigneSource[] = [];
  if (!paires.length) return { refus, sources };
  const lignes = await requete(
    `SELECT c.id AS couche_id, c.titre AS couche_titre, c.version_id, ${COLONNES_VERSION},
            ${VERSION_CONSULTABLE("v", "$1")} AS consultable,
            EXISTS (SELECT 1 FROM geodata_prix_sources ps WHERE ps.fiche_geodata = s.cle AND s.espace_id IS NULL) AS source_prix
       FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id JOIN geodata_sources s ON s.id = v.source_id
      WHERE c.id = ANY($2)`, [espaceId, [...new Set(paires.map((p) => p.coucheId))]]);
  // Même règle que `/prix/export` (choix documenté dans docs/geodata/README.md).
  const peutExporterPrix = lignes.some((l) => l["source_prix"]) ? capacitesPrixDe(await rolesDe(userId)).has("prix-exporter") : true;
  for (const [i, { coucheId, versionId, titre: prefixe }] of paires.entries()) {
    const l = lignes.find((x) => x["couche_id"] === coucheId && x["version_id"] === versionId);
    if (!l?.["consultable"]) {
      // Ni identifiant interne ni titre d'une couche fermée au compte : l'état, et son rang tel que le panneau des couches
      // le montre (la dernière de la composition en haut).
      const existe = lignes.some((x) => x["couche_id"] === coucheId);
      refus.push({ coucheId, titreInterface: true, ...(prefixe
        ? { titre: prefixe, motif: existe ? "Couche de l'analyse non accessible : retirez cette analyse avant d'exporter." : "Couche de l'analyse supprimée : retirez cette analyse avant d'exporter." }
        : { titre: `Couche visible n° ${paires.length - i} en partant du haut`,
            motif: existe ? "Couche non accessible : retirez-la de la carte avant d'exporter." : "Couche supprimée : retirez-la de la carte avant d'exporter." }) });
      continue;
    }
    const titre = [prefixe, l["couche_titre"] as string].filter(Boolean).join(" : ");
    if (l["source_prix"] && !peutExporterPrix) { refus.push({ coucheId, titre, motif: "Couche de prix immobiliers : export réservé aux rôles GeoData autorisés à exporter les prix." }); continue; }
    const d = verifierUsage(lireDroits(l["droits"]), "export");
    if (!d.ok) refus.push({ coucheId, titre, motif: d.motif });
    else sources.push({ coucheId, titre, version: lireVersion(l) });
  }
  return { refus, sources };
}

function lireDemandePlanSvg(v: unknown) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { zoneId, revision, cadre, coucheId, objetCode } = v as Record<string, unknown>;
  const mode = lireModeCadreDiagramme(cadre);
  if (typeof zoneId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(zoneId) ||
      typeof coucheId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(coucheId) ||
      typeof objetCode !== "string" || !objetCode.trim() || objetCode.length > 128 ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1 || !mode) return null;
  return { zoneId, revision, cadre: mode, coucheId, objetCode };
}

/** Carte entière sur une feuille (GEO-107, GEO-108) : papier, échelle et vue affichée, plus ce que l'écran seul connaît. */
const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const demandeFeuille = z.strictObject({
  format: z.enum(FORMATS_FEUILLE_CARTE), papier: z.enum(["A4", "A3"]), orientation: z.enum(["portrait", "paysage"]), langue: z.enum(["fr", "en"]),
  echelle: z.number().finite().min(ECHELLE_MIN).max(1e9),
  vue: z.tuple([z.number().min(-180).max(180), z.number().min(-85.06).max(85.06), z.number().min(-180).max(180), z.number().min(-85.06).max(85.06)]).refine(([o, s, e, n]) => o < e && s < n),
  /** Indicateur qui colore chaque couche à l'écran (D-GD-55). */
  indicateurs: z.record(identifiant, identifiant).optional(),
  /** Codes que montre l'écran pour une couche filtrée (zone d'étude, découpage). */
  codes: z.record(identifiant, z.array(z.string().max(128)).max(20_000)).refine((c) => Object.keys(c).length <= 200).optional(),
  etiquettes: z.boolean().optional(),
  colorgram: z.boolean().optional(),
});
type DemandeFeuille = z.infer<typeof demandeFeuille>;
const MOTIF_ZONE_DU_SITE = "Le filtre suit une zone de même étendue que votre site privé : retirez ce filtre avant d'exporter.";
const MOTIFS_FEUILLE = {
  legende: "La légende ne tient pas sur la feuille : choisissez le papier A3 ou masquez des couches.",
  volume: "Trop d'objets dans le cadre pour un export vectoriel : choisissez une échelle plus grande ou masquez des couches.",
  emprise: "La vue est trop large pour une feuille : rapprochez la carte.",
  entree: "Cette carte ne peut pas être mise sur une feuille.",
  matriciel: "Couche matricielle : elle ne s'exporte pas en vectoriel. Masquez-la ou exportez l'image PNG.",
} as const;

interface FichierFeuille { contenu: string; nomFichier: string; mediaType: string; echelle: number; largeurMm: number; hauteurMm: number; ecart: number; /** Lignes du PDF que la police ne sait pas écrire : le navigateur les dessine et les met à leur place. */ lignesImages: LigneImage[] }
/** Feuille composée après le verdict des droits, relue pour en mesurer l'échelle ; sinon le motif du refus. */
async function produireFeuille(d: DemandeFeuille, espaceId: string, carte: { id: string; revision: number; nom: string }, couches: Composition["couches"], sources: ReadonlyMap<string, LigneSource>, exportId: string, site: SiteDansExport | null):
Promise<FichierFeuille | { refus: { coucheId: string | null; titre: string; motif: string } }> {
  const refuser = (motif: string, coucheId: string | null = null, titre: string = carte.nom) => ({ refus: { coucheId, titre, motif } });
  // Site privé actif : cadrage arrondi, dans le dessin comme dans les métadonnées du fichier.
  const { plan } = miseEnPageCarte(d);
  const centre = site ? centreArrondi(centreVue(d.vue), (Math.min(plan.largeur, plan.hauteur) / 1000) * d.echelle) : centreVue(d.vue);
  const cadrage: CadrageFeuille = { papier: d.papier, orientation: d.orientation, centre, echelle: d.echelle };
  const emprise = empriseFeuille(cadrage);
  if (!emprise) return refuser(MOTIFS_FEUILLE.emprise);
  // Deux centièmes de millimètre du papier, en degrés : un détail plus fin ne se voit ni ne s'imprime.
  const tolerance = (0.02 / 1000) * d.echelle / 111_320;
  const calques: CalqueExport[] = [];
  for (const k of couches) {
    const { titre, version } = sources.get(k.coucheId)!;
    const lu = await lireCalqueExport(pool, k, { titre, attribution: String(version.attribution ?? ""), licence: String(version.licence ?? "") }, emprise,
      { indicateurId: d.indicateurs?.[k.coucheId] ?? null, langue: d.langue, tolerance, codes: d.codes?.[k.coucheId] ?? null });
    if (!lu) return refuser(MOTIFS_FEUILLE.volume, k.coucheId, titre);
    calques.push(lu);
  }
  const zones = await requete<{ id: string; nature: "zone" | "annotation"; nom: string; g: string }>(`SELECT id, nature, nom, ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom, $6), 10) AS g FROM geodata_zones
    WHERE espace_id = $1 AND etat = 'active' AND geom && ST_MakeEnvelope($2, $3, $4, $5, 4326) AND id <> ALL($7) ORDER BY cree_le, id LIMIT 501`, [espaceId, ...emprise, tolerance, site?.zonesMasquees ?? []]);
  if (zones.length > 500) return refuser(MOTIFS_FEUILLE.volume);
  const composee = composerFeuilleCarte({
    ...cadrage, carte, langue: d.langue, calques, zones: zones.map((x) => ({ id: x.id, nature: x.nature, nom: x.nom.trim() || (d.langue === "en" ? "Unnamed zone" : "Zone sans nom"), geometrie: JSON.parse(x.g) as GeometrieExport })),
    etiquettes: d.etiquettes === true || couches.some((k) => k.etiquettes), filtre: Object.keys(d.codes ?? {}).some((c) => couches.some((k) => k.coucheId === c)), colorgram: d.colorgram === true, decisionExportId: exportId,
  });
  if (!composee.ok) return refuser(MOTIFS_FEUILLE[composee.motif]);
  const octets = d.format === "pdf" ? pdfFeuilleCarte(composee.feuille, policeExport()) : new TextEncoder().encode(svgFeuilleCarte(composee.feuille));
  const mesure = mesurerFeuille(octets, d.format, cadrage);
  if (!mesure) throw new Error("Feuille produite illisible : échelle non mesurée.");
  return {
    contenu: Buffer.from(octets).toString("base64"), nomFichier: `geodata-${carte.nom.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 60)}-r${carte.revision}-${d.papier}.${d.format}`, mediaType: d.format === "pdf" ? "application/pdf" : "image/svg+xml",
    echelle: d.echelle, ...mesure, lignesImages: d.format === "pdf" ? lignesImagesFeuille(composee.feuille, policeExport()) : [],
  };
}

/** Débit des feuilles par compte : la composition lit et dessine tous les objets du cadre. */
const debitFeuilles = debitParCompte("gd-feuille", "GEODATA_EXPORT_FEUILLE_RATE_LIMIT", 20, "Trop d'exports demandés : réessayez dans une minute.");
const limiterFeuilles = (req: Request, res: Response, suite: NextFunction) =>
  (req.body as Record<string, unknown> | undefined)?.["feuille"] === undefined ? suite() : debitFeuilles(req, res, suite);

exportsRouter.post("/exports", limiterFeuilles, async (req, res) => {
  const espaceId = await espaceDe(req);
  const { carteId, analyseIds, revisionAttendue, planSvg, feuille, zoneFiltre } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof carteId !== "string") return erreur(res, 400, "invalid_input", "Carte obligatoire.", { champs: ["carteId"] });
  if (!Number.isInteger(revisionAttendue)) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  const plan = planSvg === undefined ? null : lireDemandePlanSvg(planSvg);
  if (planSvg !== undefined && !plan) return erreur(res, 400, "plan_svg_invalide", "Zone, révision, cadre, couche et objet sont nécessaires au SVG.", { champs: ["planSvg"] });
  if (plan && analyseIds !== undefined && (!Array.isArray(analyseIds) || analyseIds.length !== 0))
    return erreur(res, 400, "plan_svg_analyses", "Le SVG du contour ne contient pas d’analyse jointe.");
  const lueFeuille = feuille === undefined ? null : demandeFeuille.safeParse(feuille);
  if (lueFeuille && (!lueFeuille.success || plan)) return erreur(res, 400, "feuille_invalide", "Format, papier, orientation, échelle et vue sont nécessaires à la feuille.", { champs: ["feuille"] });
  const surFeuille = lueFeuille?.data ?? null;
  const [carte] = await requete(`SELECT id, nom, revision, composition FROM geodata_cartes WHERE id = $1 AND espace_id = $2 AND etat = 'active'`, [carteId, espaceId]);
  if (!carte) return introuvable(res);
  // L'export porte sur la révision affichée par le demandeur : une révision plus récente enregistrée ailleurs est refusée
  // (l'image capturée et les droits vérifiés porteraient sinon sur deux compositions différentes).
  if (carte["revision"] !== revisionAttendue) return erreur(res, 409, "revision_conflict", "La carte a été modifiée ailleurs : rechargez-la avant d'exporter.", { revisionCourante: carte["revision"] });
  const composition = carte["composition"] as Composition;
  const visibles = composition.couches.filter((c) => c.visible);
  // Une feuille SVG ou PDF ne porte pas le fond (elle le dit) : ses conditions d'export ne la concernent pas.
  const { fond, refus: refusFond } = surFeuille ? { fond: FOND_NON_INCLUS, refus: null } : await fondPourExport(String(composition.fond));
  const couches = await deciderExport(espaceId, req.user!.id, visibles);
  const sources = couches.sources;
  const ids = Array.isArray(analyseIds) ? [...new Set(analyseIds.filter((x): x is string => typeof x === "string"))].slice(0, 20) : [];
  const analyses = ids.length ? await requete<Record<string, unknown> & { id: string; couche_id: string; version_id: string }>(
    `SELECT id, couche_id, version_id, methode, version_methode, zone_revision, resultat, cree_le FROM geodata_analyses WHERE espace_id = $1 AND id = ANY($2)`, [espaceId, ids]) : [];
  const analysesJointes = analyses.map((a) => ({ id: a.id, coucheId: a.couche_id, versionId: a.version_id }));
  const refusAnalyses = (await deciderExport(espaceId, req.user!.id, analysesJointes.map((a) => ({ ...a, titre: "Analyse jointe" })))).refus
    .map((r) => r.motif.startsWith("Couche indisponible") ? { ...r, motif: "Couche de l'analyse indisponible (retirée ou inaccessible) : retirez cette analyse avant d'exporter." } : r);
  // Une couche matricielle ne tient pas dans une feuille vectorielle : refusée par son nom, jamais omise.
  const matricielles: Refus[] = surFeuille ? visibles.filter((c) => c.style.mode === "raster").flatMap((c) => {
    const source = sources.find((s) => s.coucheId === c.coucheId);
    return source ? [{ coucheId: c.coucheId, titre: source.titre, motif: MOTIFS_FEUILLE.matriciel }] : [];
  }) : [];
  const refus: Refus[] = [...(refusFond ? [refusFond] : []), ...couches.refus, ...matricielles, ...refusAnalyses];
  // Le contour choisi par la personne (plan SVG) est l'objet même de cet export : la règle vaut pour la carte.
  const site = plan ? null : await siteDansExport(espaceId);
  if (site && typeof zoneFiltre === "string" && site.zonesMasquees.includes(zoneFiltre)) refus.push({ coucheId: null, titre: "Zone d'étude", motif: MOTIF_ZONE_DU_SITE });
  const id = newId("gdexp");
  let svg: string | null = null;
  if (plan && refus.length === 0) {
    // Aucun calque ni filtre ne peut être omis en silence. Le SVG pilote est un plan de contour, non une capture stylée.
    const couche = visibles[0];
    const source = sources[0];
    if (composition.fond !== "neutre" || visibles.length !== 1 || !couche || couche.coucheId !== plan.coucheId || !source || couche.filtre !== null || couche.opacite !== 1 || couche.style.mode !== "simple" || couche.etiquettes || couche.regrouper) {
      refus.push({ coucheId: plan.coucheId, titre: "Plan SVG", motif: "Le plan SVG nécessite le fond neutre et un seul calque de contour, simple, sans filtre, étiquette ni transparence." });
    } else {
      const [l] = await requete(
        `SELECT z.nom AS plan_nom, ST_AsGeoJSON(z.geom, 7) AS plan_geometrie
           FROM geodata_zones z
           JOIN geodata_objets o ON o.couche_id = $2 AND o.code = $5
           JOIN geodata_cartes ca ON ca.id = $6 AND ca.espace_id = $1
          WHERE z.id = $3 AND z.revision = $4 AND z.espace_id = $1 AND z.etat = 'active' AND z.nature = 'zone'
            AND ca.revision = $7 AND ca.etat = 'active' AND ST_Equals(z.geom, o.geom)`,
        [espaceId, plan.coucheId, plan.zoneId, plan.revision, plan.objetCode, carteId, revisionAttendue]);
      if (typeof l?.["plan_geometrie"] === "string" && typeof l?.["plan_nom"] === "string") {
        svg = svgPlanZone({ id: plan.zoneId, revision: plan.revision, geometrie: JSON.parse(l["plan_geometrie"]) }, l["plan_nom"], plan.cadre, {
          zoneId: plan.zoneId, revision: plan.revision, coucheId: couche.coucheId, versionId: couche.versionId,
          attribution: String(source.version.attribution ?? ""), licence: String(source.version.licence ?? ""),
          exportAutorise: true, decisionExportId: id,
        });
      }
      if (!svg) refus.push({ coucheId: plan.coucheId, titre: "Plan SVG", motif: "Le contour source ou la révision demandée ne sont plus disponibles pour cet export." });
    }
  }
  let fichier: FichierFeuille | null = null;
  if (surFeuille && refus.length === 0) {
    const parCouche = new Map(sources.map((s) => [s.coucheId, s]));
    const produite = await produireFeuille(surFeuille, espaceId, { id: carteId, revision: carte["revision"] as number, nom: carte["nom"] as string }, visibles, parCouche, id, site);
    if ("refus" in produite) refus.push(produite.refus); else fichier = produite;
  }
  const maintenant = new Date();
  const attributions = [...new Set([...(fond?.attribution ? [fond.attribution] : []), ...sources.map((s) => s.version.attribution as string)])];
  const etat = refus.length ? "refuse" : "autorise";
  const fiche = etat === "autorise" ? ficheHtml({ nom: carte["nom"] as string, revision: carte["revision"] as number }, sources, fond!, analyses, maintenant) : null;
  await requete(`INSERT INTO geodata_exports (id, espace_id, demandeur_id, carte_id, carte_revision, composition, etat, refus, attributions, fiche_html, expire_le) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, espaceId, req.user!.id, carteId, carte["revision"], JSON.stringify({ ...composition, analysesJointes, ...(surFeuille ? { sansFond: true } : {}) }), etat, JSON.stringify(refus), JSON.stringify(attributions), fiche, new Date(maintenant.getTime() + DUREE_EXPORT_MS)]);
  await journal(req.user!.id, etat === "autorise" ? "export.autorise" : "export.refuse", id, etat === "autorise" ? "succes" : "refus", { couches: visibles.length, refus: refus.length });
  if (plan || surFeuille) res.setHeader("Cache-Control", "private, no-store");
  res.status(201).json({
    ...(plan ? { planSvg: etat === "autorise" && svg ? { contenu: svg, nomFichier: `plan-contour-${id}.svg`, mediaType: "image/svg+xml" } : null } : {}),
    ...(surFeuille ? { feuille: etat === "autorise" ? fichier : null } : {}),
    ...(site ? { sitePrive: site } : {}),
    id, etat, carteId, carteRevision: carte["revision"], refus, attributions,
    sources: sources.map((s) => ({ titre: s.titre, version: s.version.libelle, licence: s.version.licence, attribution: s.version.attribution, periode: s.version.periode })),
    fiche: etat === "autorise" ? `/geodata/api/exports/${id}/fiche` : null, expireLe: new Date(maintenant.getTime() + DUREE_EXPORT_MS),
  });
});

/** Téléchargement de la fiche : propriétaire seul, avant expiration (contrôle à la remise, pas seulement au lancement). */
exportsRouter.get("/exports/:id/fiche", async (req, res) => {
  const espaceId = await espaceDe(req);
  const [e] = await requete(`SELECT fiche_html, expire_le, composition FROM geodata_exports WHERE id = $1 AND espace_id = $2 AND etat = 'autorise'`, [req.params.id, espaceId]);
  if (!e || !e["fiche_html"]) return introuvable(res);
  if (new Date(e["expire_le"] as string) < new Date()) return erreur(res, 410, "export_expire", "Fiche expirée : relancez l'export.");
  // Les droits se relisent à la remise : une version retirée ou un droit perdu depuis la demande ferme la fiche.
  const figee = e["composition"] as Composition & { analysesJointes?: Paire[]; sansFond?: true };
  const relancer = "Les droits d'une source ont changé depuis cet export : relancez-le.";
  // Fiche émise avant que ses analyses ne soient consignées : ses droits ne peuvent plus être relus.
  if (!figee.analysesJointes && String(e["fiche_html"]).includes("<h2>Analyse ")) return erreur(res, 410, "export_expire", relancer);
  const [fond, remise] = await Promise.all([figee.sansFond ? { refus: null } : fondPourExport(String(figee.fond)),
    deciderExport(espaceId, req.user!.id, [...figee.couches.filter((c) => c.visible), ...(figee.analysesJointes ?? [])])]);
  if (fond.refus || remise.refus.length) {
    await journal(req.user!.id, "export.remise.refusee", req.params.id, "refus", { refus: remise.refus.length + (fond.refus ? 1 : 0) });
    return erreur(res, 410, "export_expire", relancer);
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="fiche-sources-${req.params.id}.html"`);
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.send(e["fiche_html"]);
});
