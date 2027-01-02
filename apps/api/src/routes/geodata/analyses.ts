/**
 * X-228. Routes des analyses du territoire : chaque calcul déjà écrit et testé (G08, G13, G12, G15, G16, G24) est lu
 * tel quel et rendu dans la forme commune `geodata.analyse/1` (packages/geodata-model/src/analyses-territoire.ts),
 * partagée avec le catalogue Studio 05. Aucun calcul n'est refait ici, aucune valeur n'est fournie par le code : sans
 * donnée qualifiée, la rubrique est « non évalué » avec le motif et les pièces manquantes du calcul.
 */
import { Router } from "express";
import { z } from "zod";
import {
  MOTIFS_ABSENCE,
  FORME_ANALYSE, nonEvalue, rubrique, type NomAnalyse, type PorteeAnalyse, type ResultatAnalyse, type RubriqueAnalyse,
  type SourceAnalyse, type BilanVentG12, type BilanEnvironnement,
} from "@parcours/geodata-model";
import { espacePersonnel, introuvable, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { coucheConsultable } from "./consultation.js";
import { blocagesClimat, CLE_PLUIE } from "../../lib/geodata/climat.js";
import { blocagesEconomiques, lireBarometre } from "../../lib/geodata/prix/barometre.js";
import { bilanEnvironnement } from "../../lib/geodata/environnement.js";
import { blocagesMobilite } from "../../lib/geodata/mobilite.js";
import { bilanVentG12 } from "../../lib/geodata/vent.js";
import { statistiqueTerritoriale, type CauseCalcul, type Contour, type DemandeTerritoriale } from "../../lib/geodata/statistiques-territoriales.js";

export const analysesRouter = Router();

const resultat = (analyse: NomAnalyse, methode: ResultatAnalyse["methode"], portee: PorteeAnalyse | null,
  rubriques: readonly RubriqueAnalyse[]): ResultatAnalyse =>
  ({ forme: FORME_ANALYSE, analyse, mention: analyse === "environnement" ? "non réglementaire" : null, methode, portee, rubriques });

/** Source citée par un calcul ; nom, édition et date de publication sont complétés par `citerSources`, depuis la base. */
const src = (version: string, empreinte: string, periode: string | null, licence: string, attribution: string): SourceAnalyse =>
  ({ nom: "", edition: null, publieeLe: "", version, empreinte, periode, licence, attribution });

/** Complète chaque source par le titre de sa source, le libellé et la date de publication de sa version, lus en base.
 * Une version sans date de publication garde une date vide : la source n'est alors pas une preuve complète. */
export async function citerSources(ex: Executeur, r: ResultatAnalyse): Promise<ResultatAnalyse> {
  const ids = [...new Set(r.rubriques.flatMap(x => x.sources.map(s => s.version)).filter(Boolean))];
  if (!ids.length) return r;
  const { rows } = await ex.query<{ version: string; nom: string; edition: string | null; publiee_le: Date | string | null }>(`
    SELECT v.id AS version, s.titre AS nom, nullif(btrim(v.libelle), '') AS edition, v.publiee_le
    FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id WHERE v.id = ANY($1::text[])`, [ids]);
  const lues = new Map(rows.map(l => [l.version, l]));
  const date = (d: Date | string | null) => { const t = d === null ? NaN : new Date(d).getTime(); return Number.isFinite(t) ? new Date(t).toISOString() : ""; };
  return { ...r, rubriques: r.rubriques.map(x => ({ ...x, sources: x.sources.map(s => {
    const l = lues.get(s.version);
    return l ? { ...s, nom: l.nom ?? "", edition: l.edition, publieeLe: date(l.publiee_le) } : s;
  }) })) };
}

// ——— G08 statistiques territoriales ———

const id = z.string().trim().min(1).max(200);
const unite = z.strictObject({ versionId: id, coucheId: id, code: id });
const observation = unite.extend({ indicateurId: id });
const demandeStatistique = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("surface-m2"), zone: unite }),
  z.strictObject({ operation: z.literal("densite-km2"), zone: observation }),
  z.strictObject({ operation: z.enum(["ratio", "evolution-pourcent"]), zone: observation, reference: observation }),
]);

/** Motifs d'absence de G08 : ceux de la valeur publiée (valeurs.ts) et ceux du calcul ; jamais remplacés par un zéro.
 * Le secret statistique est la règle de la source : une valeur qu'elle marque secrète, ou qu'elle ne diffuse pas, n'est ni
 * lue ni recalculée ; aucun seuil n'est fixé ici. */
const MOTIF_STATISTIQUE: Record<string, string> = {
  ...MOTIFS_ABSENCE,
  "secret-statistique": "Valeur couverte par le secret statistique de la source : non diffusée.",
  "non-publiee": "Valeur non diffusée par la source.",
  "hors-couverture": "Territoire hors de la couverture de la source.",
  "non-comparable": "Mesures non comparables : emprise, période, définition ou unité différentes.",
  "non-evaluee": "Mesure absente ou incomplète dans la version lue.",
  "periode-non-reconnue": "Période de la mesure absente ou non reconnue : calcul non fait.",
  "denominateur-nul": "Dénominateur nul : calcul non fait.",
};
/** « Contour incomplet » est réservé à un objet que la source dit incomplet ; une valeur que la source déclare elle-même
 * hors de sa couverture, sur un contour complet, le dit autrement. */
const motifStatistique = (m: string | null, contour: Contour, cause: CauseCalcul | null = null) => {
  if (cause) return MOTIF_STATISTIQUE[cause]!;
  if (m === "hors-couverture" && contour.incomplet) {
    const n = contour.sansContour;
    const entites = n === null || n <= 0 ? "" : n === 1 ? "1 entité publiée sans contour ; " : `${n} entités publiées sans contour ; `;
    return `Contour incomplet : ${entites}la valeur publiée pour l'unité ne décrit pas son seul contour disponible.`;
  }
  return MOTIF_STATISTIQUE[m ?? "non-evaluee"] ?? MOTIF_STATISTIQUE["non-evaluee"]!;
};

interface Citation { rang: number; version: string; licence: string; attribution: string; nom: string | null; niveau: string | null }

export type Statistique = NonNullable<Awaited<ReturnType<typeof statistiqueTerritoriale>>>;

/** Rend G08 dans la forme commune. La portée est l'unité entière publiée (jamais un prorata d'intersection). */
export function resultatStatistique(s: Statistique, citations: readonly Citation[]): ResultatAnalyse {
  const sources: SourceAnalyse[] = s.entrees.map((e, rang) => {
    const c = citations.find(x => x.rang === rang);
    return src(e.version, e.empreinte, e.periode, c?.licence ?? "", c?.attribution ?? "");
  });
  const zone = s.entrees[0]!;
  const c0 = citations.find(x => x.rang === 0);
  const portee: PorteeAnalyse | null = c0?.nom && c0.niveau
    ? { genre: "territoire", code: zone.code, nom: c0.nom, niveau: c0.niveau } : null;
  const motif = motifStatistique(s.mesure.motifAbsence, s.contour, s.cause);
  // Le résultat, puis ses termes : numérateur et dénominateur, chacun avec sa source et sa période.
  const termes = s.operandes.map((o, i) => rubrique(i === 0 ? "numerateur" : "denominateur", o.mesure.valeur, o.unite,
    o.mesure.valeur === null || !sources[o.rang] ? [] : [sources[o.rang]!], motifStatistique(o.mesure.motifAbsence, o.contour)));
  return resultat("statistiques", { id: `g08.${s.operation}`, version: "1" }, portee,
    [rubrique(s.operation, s.mesure.valeur, s.unite, s.mesure.valeur === null ? [] : sources, motif), ...termes]);
}

async function citations(ex: Executeur, s: Statistique): Promise<Citation[]> {
  const { rows } = await ex.query<Citation>(`
    SELECT cible.rang, v.id AS version, v.licence, v.attribution, o.nom, coalesce(o.niveau, c.niveau) AS niveau
    FROM jsonb_to_recordset($1::jsonb) cible(rang int, version text, couche text, code text)
    JOIN geodata_versions v ON v.id = cible.version
    JOIN geodata_couches c ON c.version_id = v.id AND c.id = cible.couche
    JOIN geodata_objets o ON o.couche_id = c.id AND o.code = cible.code
    ORDER BY cible.rang`, [JSON.stringify(s.entrees.map((e, rang) => ({ rang, ...e })))]);
  return rows;
}

analysesRouter.post("/analyses-territoire/statistiques", async (req, res) => {
  const saisie = demandeStatistique.safeParse(req.body);
  if (!saisie.success) { res.status(400).json({ motif: "parametres-invalides" }); return; }
  const espace = (await espacePersonnel(req.user!.id)).id;
  const lu = await transaction(async (c) => {
    const s = await statistiqueTerritoriale(c, espace, saisie.data as DemandeTerritoriale);
    return s ? citerSources(c, resultatStatistique(s, await citations(c, s))) : null;
  }, "lecture-coherente");
  // L'absence ne distingue pas une référence inexistante d'une référence interdite (G08).
  if (!lu) return introuvable(res);
  res.json(lu);
});

// ——— Lecture commune des blocages documentaires (G13, G12, G15) ———

/** Pièce rattachée à sa source du registre : « <id> : <pièce> », ou la pièce seule. */
export const manque = (source: string | null, piece: string) => (source ? `${source} : ${piece}` : piece);

/** Éditions communes publiées et qualifiées d'une source (ou de la source d'un registre des prix), avec leur période :
 * le calcul vérifie ensuite tout le reste. */
export interface EditionCandidate { version: string; libelle: string; periode: string | null }
export async function editionsCandidates(ex: Executeur, cle: string, prix = false): Promise<EditionCandidate[]> {
  const { rows } = await ex.query<EditionCandidate>(`
    SELECT v.id AS version, v.libelle, nullif(btrim(v.periode), '') AS periode
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    WHERE s.cle = CASE WHEN $2 THEN (SELECT p.fiche_geodata FROM geodata_prix_sources p WHERE p.cle = $1) ELSE $1 END
      AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee'
      AND v.qualification = 'qualifiee' AND NOT v.synthetique
    ORDER BY v.periode DESC NULLS LAST, v.id LIMIT 50`, [cle, prix]);
  return rows;
}

/** Édition retenue : celle que l'utilisateur a choisie parmi les candidates, sinon la seule candidate. Plusieurs
 * éditions ne sont jamais départagées ici (aucune « dernière » choisie à sa place) : l'écran les propose au choix.
 * Chaque cas sans édition lue a son propre motif : aucune, plusieurs à choisir, ou une édition demandée hors liste. */
export type ChoixEdition = { etat: "retenue"; version: string } | { etat: "aucune" | "plusieurs" | "hors-liste" };
export const MOTIF_EDITION: Record<Exclude<ChoixEdition["etat"], "retenue">, string> = {
  "aucune": "Aucune édition publiée et qualifiée.",
  "plusieurs": "Plusieurs éditions publiées : choisissez-en une.",
  "hors-liste": "Édition demandée absente des éditions publiées et qualifiées.",
};
export async function editionRetenue(ex: Executeur, cle: string, choisie: unknown, prix = false): Promise<ChoixEdition> {
  const candidates = await editionsCandidates(ex, cle, prix);
  if (typeof choisie === "string" && choisie) {
    return candidates.some(c => c.version === choisie) ? { etat: "retenue", version: choisie } : { etat: "hors-liste" };
  }
  if (candidates.length === 1) return { etat: "retenue", version: candidates[0]!.version };
  return { etat: candidates.length ? "plusieurs" : "aucune" };
}
const versionLue = (e: ChoixEdition) => (e.etat === "retenue" ? e.version : null);
/** Rubrique lue dans une édition datée : sans édition retenue, son motif devient celui du choix d'édition. */
const motifEdition = (r: ResultatAnalyse, e: ChoixEdition, id: string): ResultatAnalyse => e.etat === "retenue" ? r
  : { ...r, rubriques: r.rubriques.map(x => (x.id === id && x.etat === "non évalué" ? { ...x, motif: MOTIF_EDITION[e.etat] } : x)) };

/** Remplace l'identifiant de registre en tête d'une pièce (« GL-CHIRPS : … ») par le nom du jeu tel qu'au registre
 * (`jeu_ou_service`, lu en base) ; un identifiant sans fiche active reste tel quel. */
export async function nommerSources(ex: Executeur, r: ResultatAnalyse): Promise<ResultatAnalyse> {
  const tete = /^([A-Z][A-Z0-9-]+) : /;
  const ids = [...new Set(r.rubriques.flatMap(x => x.manques.map(m => tete.exec(m)?.[1]).filter((x): x is string => !!x)))];
  if (!ids.length) return r;
  const { rows } = await ex.query<{ id: string; nom: string }>(`
    SELECT id, jeu_ou_service AS nom FROM geodata_registre_sources
    WHERE id = ANY($1::text[]) AND retire_le IS NULL AND btrim(jeu_ou_service) <> ''`, [ids]);
  const noms = new Map(rows.map(x => [x.id, x.nom]));
  return { ...r, rubriques: r.rubriques.map(x => ({ ...x, manques: x.manques.map(m => {
    const id = tete.exec(m)?.[1];
    const nom = id ? noms.get(id) : undefined;
    return id && typeof nom === "string" && nom.trim() ? `${nom} : ${m.slice(id.length + 3)}` : m;
  }) })) };
}

// ——— G13 climat ———

type Climat = Awaited<ReturnType<typeof blocagesClimat>>;
type SortieClimat = Climat["profils"];

function manquesProduits(sortie: SortieClimat): string[] {
  return sortie.produits.flatMap(({ id, manquants: m }) => [
    ...[m.produit, m.edition, m.resolution, m.couverture, m.validation].map(p => manque(id, p)),
    ...(m.registre ? [manque(id, m.registre)] : []),
    ...(m.droits.length ? [manque(id, m.droits[0]!.piece)] : []),
  ]);
}

/** G13 : aucune sortie n'est calculée ; la pluie archivée, si elle est lue, reste un contexte documentaire cité. */
export function resultatClimat(c: Climat): ResultatAnalyse {
  const pluie: SourceAnalyse[] = c.contextePluie ? [src(c.contextePluie.version, c.contextePluie.empreinte,
    c.contextePluie.periode, c.contextePluie.licence, c.contextePluie.attribution)] : [];
  const bloquee = (id: string, s: SortieClimat, sources: SourceAnalyse[] = []): RubriqueAnalyse =>
    ({ ...nonEvalue(id, s.motif, manquesProduits(s)), sources });
  return resultat("climat", null, null,
    [bloquee("profils", c.profils, pluie), bloquee("utci", c.utci), bloquee("ilots", c.ilots)]);
}

analysesRouter.get("/analyses-territoire/climat", async (req, res) => {
  res.json(await transaction(async (c) => citerSources(c, await nommerSources(c,
    resultatClimat(await blocagesClimat(c, versionLue(await editionRetenue(c, CLE_PLUIE, req.query.version)))))), "lecture-coherente"));
});

// ——— G12 vent ———

/** G12 : rose, zones exposées et simulation restent « non évalué » ; la vitesse moyenne archivée, si elle est
 * prouvée, est citée en contexte de la rose (sans attribution en base : la source reste incomplète, donc non probante). */
export function resultatVent(v: BilanVentG12): ResultatAnalyse {
  const scalaire = v.roseDesVents.preuves.vitesseMoyenne;
  const rose: SourceAnalyse[] = scalaire
    ? [src(scalaire.versionId, scalaire.empreinte, scalaire.periode, scalaire.licenceDeclaree, "")] : [];
  return resultat("vent", null, null, [
    { ...nonEvalue("rose-des-vents", v.roseDesVents.motif, v.roseDesVents.piecesManquantes.map(p => manque(null, p))), sources: rose },
    nonEvalue("zones-exposees", v.zonesExposees.motif, [
      ...v.zonesExposees.piecesManquantes.map(p => manque(null, p)),
      ...v.zonesExposees.sources.flatMap(s => s.piecesManquantes.map(p => manque(s.id, p))),
    ]),
    nonEvalue("simulation-lbm-cfd", v.simulationLbmCfd.motif, v.simulationLbmCfd.piecesManquantes.map(p => manque(null, p))),
  ]);
}

analysesRouter.get("/analyses-territoire/vent", async (_req, res) => {
  res.json(await transaction(async (c) => citerSources(c, await nommerSources(c, resultatVent(await bilanVentG12(c)))), "lecture-coherente"));
});

// ——— G15 mobilité ———

type BlocageMobilite = Awaited<ReturnType<typeof blocagesMobilite>>[number];

/** G15 : réseau routable et horaires restent « non évalué » ; chaque source candidate du registre dit ce qui lui manque.
 * Le calcul d'isochrone (isochroneNoeuds) n'est pas lancé : aucun graphe qualifié n'est lu. */
export function resultatMobilite(blocages: readonly BlocageMobilite[]): ResultatAnalyse {
  const groupes = new Map<string, BlocageMobilite[]>();
  for (const b of blocages) groupes.set(b.piece, [...(groupes.get(b.piece) ?? []), b]);
  // Rubrique nommée par la nature de la pièce : graphe routable (MA-ROAD, GL-OSM) ou courses datées (les autres).
  const rubriqueDe = (bs: BlocageMobilite[]) => (bs.some(b => b.id === "MA-ROAD" || b.id === "GL-OSM") ? "reseau" : "horaires");
  return resultat("mobilite", null, null, [...groupes].map(([piece, bs]) =>
    nonEvalue(rubriqueDe(bs), piece, bs.map(b => manque(b.id, b.motif)))));
}

analysesRouter.get("/analyses-territoire/mobilite", async (_req, res) => {
  res.json(await transaction(async (c) => nommerSources(c, resultatMobilite(await blocagesMobilite(c))), "lecture-coherente"));
});

// ——— G16 environnement (mention « non réglementaire », PLA-121) ———

const CLE_OCCUPATION_SOL = "esa-worldcover-mar-occupation-sol";
/** L'objet est désigné par sa version, sa couche et son code : le serveur lit son point intérieur avec les droits de
 * l'espace. */
const demandeEnvironnement = z.strictObject({ zone: unite, version: z.string().trim().min(1).max(200).optional() });

/** G16 : bruit, risques et couverture végétale « non évalué » ; l'occupation du sol est la classe au point, lue dans
 * la seule édition WorldCover qualifiée. La mention « non réglementaire » accompagne toujours le résultat. */
export function resultatEnvironnement(b: BilanEnvironnement): ResultatAnalyse {
  const sol = b.occupationSol;
  const occupation: RubriqueAnalyse = sol.etat === "classe dominante"
    ? rubrique("occupation-sol", sol.valeur.libelle, null, [src(sol.source.version, sol.source.empreinte,
      sol.source.periode, sol.source.licence, sol.source.attribution)], "Classe absente ou ambiguë.")
    : nonEvalue("occupation-sol", sol.motif);
  return resultat("environnement", sol.etat === "classe dominante" ? { id: "g16.classe-au-point", version: "1" } : null,
    { genre: "point", lon: b.longitude, lat: b.latitude }, [
      nonEvalue("bruit", b.bruit.motif), nonEvalue("risques", b.risques.motif),
      nonEvalue("couverture-vegetale", b.couvertureVegetale.motif), occupation,
    ]);
}

analysesRouter.post("/analyses-territoire/environnement", async (req, res) => {
  const saisie = demandeEnvironnement.safeParse(req.body);
  if (!saisie.success) { res.status(400).json({ motif: "parametres-invalides" }); return; }
  const { zone, version } = saisie.data;
  const espace = (await espacePersonnel(req.user!.id)).id;
  const lu = await transaction(async (c) => {
    const couche = await coucheConsultable(espace, zone.coucheId, c);
    if (!couche || couche["version_id"] !== zone.versionId) return null;
    const { rows: [o] } = await c.query<{ lon: number; lat: number }>(`
      SELECT ST_X(p) AS lon, ST_Y(p) AS lat FROM (SELECT ST_PointOnSurface(geom) AS p FROM geodata_objets
      WHERE couche_id = $1 AND code = $2) q WHERE p IS NOT NULL`, [zone.coucheId, zone.code]);
    if (!o) return null;
    const e = await editionRetenue(c, CLE_OCCUPATION_SOL, version);
    return citerSources(c, motifEdition(resultatEnvironnement(
      await bilanEnvironnement(c, versionLue(e) ?? "", Number(o.lon), Number(o.lat))), e, "occupation-sol"));
  }, "lecture-coherente");
  // Objet absent, couche privée d'un tiers ou retirée : même réponse.
  if (!lu) return introuvable(res);
  res.json(lu);
});

// ——— G24 baromètre des prix affichés et blocages économiques ———

const CLE_BAROMETRE = "feenway-barometre";
/** Refus de verifierBarometre / lireBarometre, repris en clair : aucun chiffre n'est montré sans édition qualifiée. */
const MOTIF_BAROMETRE: Record<string, string> = {
  "source": "Source du baromètre absente ou inactive au registre des prix.",
  "droits": "Droits de la version ou du registre non autorisés pour cet usage.",
  "edition": "Fiche ou annexe de l'édition non concordante avec l'archive.",
  "annexe": "Annexe des prix publiés illisible ou vide.",
  "ecart-archive": "Les agrégats en base diffèrent de l'annexe archivée.",
  "archive-invalide": "Archive de l'édition illisible.",
  "correspondances": "Les tables de correspondance du baromètre ne sont pas chargées en base.",
  "version-indisponible": "Aucune édition publiée, qualifiée et en cours de revue.",
};

type Barometre = Awaited<ReturnType<typeof lireBarometre>>;
type BlocageEconomique = Awaited<ReturnType<typeof blocagesEconomiques>>[number];

/** G24 : lecture interne d'un agrégat publié (prix affichés dans des annonces, jamais des prix de transaction) ; les
 * autres sources économiques gardent leur statut et leur prochaine action, telles qu'au registre. */
export function resultatBarometre(b: Barometre, autres: readonly BlocageEconomique[]): ResultatAnalyse {
  const lu = b.etat === "qualifie"
    ? rubrique("barometre", b.lignes.length, "lignes publiées", [src(b.version, b.empreinte, null, b.licence, b.attribution)], MOTIF_BAROMETRE["annexe"]!)
    : nonEvalue("barometre", MOTIF_BAROMETRE[b.motif] ?? b.motif);
  return resultat("barometre", b.etat === "qualifie" ? { id: "g24.lecture-barometre", version: "1" } : null, null, [
    lu, ...autres.map(a => nonEvalue(`source:${a.cle}`, a.motif ?? `Statut du registre : ${a.statut}`,
      a.prochaine_action ? [a.prochaine_action] : [])),
  ]);
}

analysesRouter.get("/analyses-territoire/barometre", async (req, res) => {
  res.json(await transaction(async (c) => {
    const e = await editionRetenue(c, CLE_BAROMETRE, req.query.version, true);
    return citerSources(c, motifEdition(resultatBarometre(await lireBarometre(c, versionLue(e) ?? "", "consultation"),
      await blocagesEconomiques(c)), e, "barometre"));
  }, "lecture-coherente"));
});

// ——— Éditions au choix ———

/** Éditions candidates d'une analyse qui lit une édition datée (climat : pluie ; environnement : occupation du sol ;
 * baromètre) ; les autres analyses n'en lisent aucune et répondent une liste vide. */
const SOURCE_EDITION: Partial<Record<NomAnalyse, [string, boolean]>> = {
  climat: [CLE_PLUIE, false], environnement: [CLE_OCCUPATION_SOL, false], barometre: [CLE_BAROMETRE, true],
};
analysesRouter.get("/analyses-territoire/:analyse/editions", async (req, res) => {
  const cle = SOURCE_EDITION[req.params.analyse as NomAnalyse];
  res.json({ editions: cle ? await transaction(c => editionsCandidates(c, cle[0], cle[1]), "lecture-coherente") : [] });
});
