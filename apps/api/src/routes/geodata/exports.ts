/**
 * Exports autorisés (plan GD-09, GEO 09) : la composition et les versions de la carte sont FIGÉES à la demande ; chaque
 * couche visible est contrôlée (consultable, droit `export` autorisé), le fond aussi. Un seul refus bloque l'export et le
 * motive : aucune couche ni attribution n'est omise silencieusement — l'utilisateur retire lui-même la couche, ce qui crée
 * une nouvelle révision de sa carte. Export permis : fiche de sources HTML conservée 30 jours (privée, téléchargement
 * contrôlé) et liste des attributions à porter sur l'image PNG composée par le navigateur.
 */
import { Router, type Request } from "express";
import { LIBELLES_USAGES, lireDroits, PREFIXE_FOND_NAVIGATEUR, verifierUsage, svgPlanZone, lireModeCadreDiagramme, type Composition } from "@parcours/geodata-model";
import { erreur, espacePersonnel, fondsConfigures, introuvable, journal, requete, rolesDe, VERSION_CONSULTABLE } from "../../lib/geodata/acces.js";
import { capacitesPrixDe } from "../../lib/geodata/prix/droits.js";
import { newId } from "../../lib/ids.js";
import { COLONNES_VERSION, lireVersion } from "./consultation.js";
import { db } from "../../db/client.js";
import { fondServeurPourExport } from "../../lib/fournisseurs-carte/fonds.js";

export const exportsRouter = Router();

const espaceDe = async (req: Request) => (await espacePersonnel(req.user!.id)).id;
const DUREE_EXPORT_MS = 30 * 24 * 3_600_000;

const echapper = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface LigneSource { titre: string; version: ReturnType<typeof lireVersion> }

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
    else sources.push({ titre, version: lireVersion(l) });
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

exportsRouter.post("/exports", async (req, res) => {
  const espaceId = await espaceDe(req);
  const { carteId, analyseIds, revisionAttendue, planSvg } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof carteId !== "string") return erreur(res, 400, "invalid_input", "Carte obligatoire.", { champs: ["carteId"] });
  if (!Number.isInteger(revisionAttendue)) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  const plan = planSvg === undefined ? null : lireDemandePlanSvg(planSvg);
  if (planSvg !== undefined && !plan) return erreur(res, 400, "plan_svg_invalide", "Zone, révision, cadre, couche et objet sont nécessaires au SVG.", { champs: ["planSvg"] });
  if (plan && analyseIds !== undefined && (!Array.isArray(analyseIds) || analyseIds.length !== 0))
    return erreur(res, 400, "plan_svg_analyses", "Le SVG du contour ne contient pas d’analyse jointe.");
  const [carte] = await requete(`SELECT id, nom, revision, composition FROM geodata_cartes WHERE id = $1 AND espace_id = $2 AND etat = 'active'`, [carteId, espaceId]);
  if (!carte) return introuvable(res);
  // L'export porte sur la révision affichée par le demandeur : une révision plus récente enregistrée ailleurs est refusée
  // (l'image capturée et les droits vérifiés porteraient sinon sur deux compositions différentes).
  if (carte["revision"] !== revisionAttendue) return erreur(res, 409, "revision_conflict", "La carte a été modifiée ailleurs : rechargez-la avant d'exporter.", { revisionCourante: carte["revision"] });
  const composition = carte["composition"] as Composition;
  const visibles = composition.couches.filter((c) => c.visible);
  const { fond, refus: refusFond } = await fondPourExport(String(composition.fond));
  const couches = await deciderExport(espaceId, req.user!.id, visibles);
  const sources = couches.sources;
  const ids = Array.isArray(analyseIds) ? [...new Set(analyseIds.filter((x): x is string => typeof x === "string"))].slice(0, 20) : [];
  const analyses = ids.length ? await requete<Record<string, unknown> & { id: string; couche_id: string; version_id: string }>(
    `SELECT id, couche_id, version_id, methode, version_methode, zone_revision, resultat, cree_le FROM geodata_analyses WHERE espace_id = $1 AND id = ANY($2)`, [espaceId, ids]) : [];
  const analysesJointes = analyses.map((a) => ({ id: a.id, coucheId: a.couche_id, versionId: a.version_id }));
  const refusAnalyses = (await deciderExport(espaceId, req.user!.id, analysesJointes.map((a) => ({ ...a, titre: "Analyse jointe" })))).refus;
  const refus: Refus[] = [...(refusFond ? [refusFond] : []), ...couches.refus, ...refusAnalyses];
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
  const maintenant = new Date();
  const attributions = [...new Set([...(fond?.attribution ? [fond.attribution] : []), ...sources.map((s) => s.version.attribution as string)])];
  const etat = refus.length ? "refuse" : "autorise";
  const fiche = etat === "autorise" ? ficheHtml({ nom: carte["nom"] as string, revision: carte["revision"] as number }, sources, fond!, analyses, maintenant) : null;
  await requete(`INSERT INTO geodata_exports (id, espace_id, demandeur_id, carte_id, carte_revision, composition, etat, refus, attributions, fiche_html, expire_le) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, espaceId, req.user!.id, carteId, carte["revision"], JSON.stringify({ ...composition, analysesJointes }), etat, JSON.stringify(refus), JSON.stringify(attributions), fiche, new Date(maintenant.getTime() + DUREE_EXPORT_MS)]);
  await journal(req.user!.id, etat === "autorise" ? "export.autorise" : "export.refuse", id, etat === "autorise" ? "succes" : "refus", { couches: visibles.length, refus: refus.length });
  if (plan) res.setHeader("Cache-Control", "private, no-store");
  res.status(201).json({
    ...(plan ? { planSvg: etat === "autorise" && svg ? { contenu: svg, nomFichier: `plan-contour-${id}.svg`, mediaType: "image/svg+xml" } : null } : {}),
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
  const figee = e["composition"] as Composition & { analysesJointes?: Paire[] };
  const relancer = "Les droits d'une source ont changé depuis cet export : relancez-le.";
  // Fiche émise avant que ses analyses ne soient consignées : ses droits ne peuvent plus être relus.
  if (!figee.analysesJointes && String(e["fiche_html"]).includes("<h2>Analyse ")) return erreur(res, 410, "export_expire", relancer);
  const [fond, remise] = await Promise.all([fondPourExport(String(figee.fond)),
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
