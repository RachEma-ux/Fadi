import { beforeEach, describe, expect, it, vi } from "vitest";
/**
 * X.2-02 — matrice rôle × route Studio × attendu, exécutée de bout en bout sur le routeur Express réel
 * (`routes/studio.ts` et ses sous-routeurs), sans base ni serveur (garde DB fermée) : la base est simulée en mémoire
 * (`testing/studio-base-simulee.ts` : lignes par table, conditions drizzle évaluées, jointures, transactions par un `tx`
 * distinct, unicités et déclencheurs relus dans `db/init.sql` ; ses limites sont déclarées dans son en-tête). Le rôle
 * est lu dans la base simulée (`projects.ownerId`, `project_members`) ; le contrôle d'accès (`projectAccessRefusal`) est
 * le vrai, enveloppé d'un espion qui relève chaque verdict.
 *
 * Acteurs : non-membre, lecteur, éditeur, éditeur pendant le verrou d'édition d'un autre compte, propriétaire,
 * propriétaire pendant le verrou d'édition d'un autre compte, propriétaire d'un projet de référence protégé. Attendus
 * (`attendu`) : `404` (non-membre : aucune fuite), `403` (rôle insuffisant), `403-reference` (projet de référence
 * protégé), `423` (édition réservée par un autre compte), `admis` (aucun refus de droit : le traitement suit — 2xx, ou
 * refus métier 400 / 404 / 409 d'une ressource). Une cellule « à arbitrer » est exécutée et épinglée telle quelle (le
 * comportement observé n'est pas changé) mais attend une décision du maître d'ouvrage. Chaque refus est vérifié sans
 * écriture. La liste des routes est comparée aux déclarations des routeurs (aucune route Studio hors matrice ; une forme
 * de déclaration non reconnue — appel chaîné, `.route()`, `.all()` — fait échouer l'inventaire), les routes hors Studio
 * qui touchent des données Studio sont déclarées « non couvertes » (liste vérifiée), et la matrice publiée
 * (`docs/ai-team/reports/claude-v9-x2/PERMISSIONS.md`) est régénérée et comparée à l'octet près
 * (`STUDIO_TRACABILITE_ECRIRE=1` la réécrit). Rangée sous `routes/` et non sous `testing/` : supertest
 * ouvre une socket de boucle locale, que les sentinelles réseau de `vitest.guard.config.ts` refusent à juste titre ; la
 * suite ne touche aucune base (client simulé) et tourne avec les suites API ordinaires (`check-api-tests-db3.mjs`).
 */
vi.mock("../db/client.js", async () => ({ db: (await import("../testing/studio-base-simulee.js")).baseSimulee() }));
vi.mock("../middleware/require-auth.js", async () => (await import("../testing/studio-base-simulee.js")).authSimulee());
vi.mock("../lib/owned-project.js", async (original) => (await import("../testing/studio-base-simulee.js")).accesSimule(await original<typeof import("../lib/owned-project.js")>()));
vi.mock("../lib/step-rows.js", () => ({ lockProject: vi.fn(async () => undefined) }));
vi.mock("../lib/atelier-exact.js", () => ({ TYPE_CREER_EXACT: "solideExact.creer", revaliderSolidesExacts: vi.fn() }));
vi.mock("../lib/atelier-events.js", () => ({ EVENEMENT_COMMANDE_VALIDEE: "atelier.commande.validee", enregistrerEvenement: vi.fn() }));
vi.mock("../lib/atelier-modele.js", () => ({ chargerModele: vi.fn(), creerModeleVide: vi.fn(), persisterDifferentiel: vi.fn() }));
vi.mock("../lib/atelier-refexterne.js", () => ({ controlerRattachements: vi.fn() }));
// Site de l'étude : l'étude studio05 et le contrôle de ses sources au registre GeoData relèvent du SQL brut (non simulé).
vi.mock("../lib/studio05-reference.js", async () => {
  const { assemblerLectureSite, constituerReferenceSite } = await import("@parcours/geodata-model");
  const date = new Date("2026-12-21T10:00:00Z");
  const referenceSite = constituerReferenceSite(assemblerLectureSite({
    entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: -12, lat: 30 } },
    maintenant: date, unites: null, fiche: null, prix: null, terrain: null, services: null,
  }), [], date);
  const etude = { id: "41", nom: "Étude témoin", revision: 3, referenceSite };
  return {
    couplesDeReference: vi.fn(() => []), verifierSources: vi.fn(async () => true),
    etudesStudio05Reprenables: vi.fn(async () => [etude]), etudeStudio05Reprenable: vi.fn(async () => etude),
  };
});

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import request from "supertest";
import { STUDIO_CONTRACT, studioExporterBcf, studioSujetsBcf } from "@parcours/atelier-model";
import { studioProvenanceRendu } from "@parcours/atelier-model";
import { creerJetonAgent, proposerCommandes } from "../lib/studio-agents.js";
import { ecrirePng } from "../lib/studio-png.js";
import { studioRouter } from "./studio.js";
import { ACTEURS, banc, initialiserProjet, MOT_DE_PASSE_ESSAI, verdicts, type Acteur } from "../testing/studio-base-simulee.js";

const app = express();
app.use("/projects/:projectId/studio", studioRouter);
app.use((err: unknown, _req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }, _next: unknown) => {
  res.status(500).json({ error: "erreur", message: String((err as Error)?.message ?? err) });
});

const LIBELLE_ACTEUR: Record<Acteur, string> = {
  etranger: "non-membre", lecteur: "lecteur", editeur: "éditeur", "editeur-verrou": "éditeur (verrou d'un autre)",
  proprietaire: "propriétaire", "proprietaire-verrou": "propriétaire (verrou d'un autre)", "proprietaire-reference": "propriétaire (projet de référence)",
};

const initialiser = initialiserProjet;
beforeEach(initialiser);

type Methode = "get" | "post" | "put" | "patch" | "delete";
/** Besoin de droit déclaré par la route (commentaires des routeurs et règles des `lib/studio-*.ts`). */
type Besoin = "lecture" | "commentaire" | "ecriture" | "modification" | "proprietaire" | "acteur";
type Attendu = "admis" | "404" | "403" | "403-reference" | "423";
type Contexte = Record<string, string>;
interface Route {
  /** Route telle que déclarée par le routeur (sous `/projects/:projectId/studio`). */
  route: string;
  besoin: Besoin;
  url: (c: Contexte) => string;
  body?: unknown;
  /** Préparation faite par le propriétaire (ressource à créer d'abord) ; rend les identifiants des URL. */
  preparer?: () => Promise<Contexte>;
  /** Attendus par acteur pour une règle d'acteur (auteur, responsable) au-delà du rôle. */
  acteurs?: Partial<Record<Acteur, Attendu>>;
  /** Cellules exécutées telles quelles mais « à arbitrer » (décision du maître d'ouvrage attendue). */
  arbitrer?: Acteur[];
  /** Corps calculé d'après la préparation (sinon `body`). */
  corps?: (c: Contexte) => unknown;
  note?: string;
}

const S = "/projects/p/studio";
const V = `${S}/studies/s/variants/v`;
const comme = (acteur: Acteur) => (r: request.Test) => r.set("x-acteur", acteur);
async function creer(url: string, body: unknown, lireId: (b: Record<string, any>) => unknown = (b) => b?.id): Promise<string> {
  const res = await comme("proprietaire")(request(app).post(url)).send(body as object);
  const id = lireId(res.body);
  if (res.status >= 300 || typeof id !== "string") throw new Error(`préparation ${url} : ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  return id;
}
const exigence = { id: "e1", libelle: "Exigence e1", metrique: { type: "nombre" }, comparaison: "<=", valeur: 10, unite: "u", source: "Programme saisi (essai)" };
const publication = async () => ({ pub: await creer(`${V}/publications`, { title: "Dossier d'essai", contenu: "dessin-2d" }) });
const ESSAI = { contractVersion: STUDIO_CONTRACT, requestId: "essai-1", baseRevisionId: "r1", commands: [{ toolId: "studio.dessin.ligne", params: { id: "e", type: "line", start: { x: 0, y: 2 }, end: { x: 1, y: 2 } } }] };
const essai = async () => ({ job: await creer(`${V}/essais`, ESSAI) });
// Lot W3-D (X.1-06) : variante dérivée de v (r1) avec une ligne de plus, puis aperçu de sa fusion dans v (préparés par le propriétaire).
const fusionPreparee = async () => {
  const v2 = await creer(`${S}/studies/s/variants`, { name: "Variante dérivée", fromVariantId: "v", fromRevisionId: "r1" }, (b) => b?.variant?.id);
  const tete = await creer(`${S}/studies/s/variants/${v2}/commands`, { contractVersion: STUDIO_CONTRACT, requestId: "fu-1", baseRevisionId: await lireTete(v2), commands: [{ toolId: "studio.dessin.ligne", params: { id: "fu", type: "line", start: { x: 0, y: 4 }, end: { x: 1, y: 4 } } }] }, (b) => b?.revision?.id);
  const a = await comme("proprietaire")(request(app).post(`${V}/fusion/apercu`)).send({ sourceVariantId: v2 });
  if (a.status !== 200) throw new Error(`préparation aperçu : ${a.status}`);
  return { v2, sourceRevisionId: tete, baseRevisionId: a.body.cible.revisionId as string, empreinte: a.body.apercu.empreinte as string };
};
const lireTete = async (variantId: string): Promise<string> => (await comme("proprietaire")(request(app).get(`${S}/studies/s/variants/${variantId}`))).body.revision.id;
const corpsFusion = (c: Contexte) => ({ requestId: "fusion-1", sourceVariantId: c["v2"], sourceRevisionId: c["sourceRevisionId"], baseRevisionId: c["baseRevisionId"], empreinte: c["empreinte"] });
const fusionAppliquee = async () => {
  const c = await fusionPreparee();
  return { ...c, fusionne: await creer(`${V}/fusion`, corpsFusion(c), (b) => b?.revision?.id) };
};
const migration = async () => ({ mig: await creer(`${S}/studies/s/migrations`, { cible: "studio-document/2" }) });
const migrationAppliquee = async () => {
  const { mig } = await migration();
  for (const passage of ["accorder", "appliquer"]) {
    const r = await comme("proprietaire")(request(app).post(`${S}/studies/s/migrations/${mig}/${passage}`)).send({});
    if (r.status !== 200) throw new Error(`préparation ${passage} : ${r.status}`);
  }
  return { mig };
};
// Audience « projet » (écart E1) : le lecteur voit l'observation, les cellules jugent donc son rôle (403), pas son audience (404).
const observation = async () => ({ obs: await creer(`${V}/observations`, { body: "Observation d'essai", responsableId: "editeur", audience: "projet" }) });
/** Délégation d'approbation (EX-085) du propriétaire à l'éditeur, portée projet, période en cours. */
const DELEGATION = { delegateId: "editeur", scopeType: "projet", startsAt: new Date(Date.now() - 3_600_000).toISOString(), endsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), reason: "Absence du propriétaire (essai)" };
const delegation = async () => ({ dl: await creer(`${S}/delegations`, DELEGATION) });
const feuille = async () => ({ f: await creer(`${V}/sheets`, { number: "A-01", title: "Plan", format: "A3", orientation: "paysage", scale: "ajuster" }) });
/** Site de l'étude repris par le propriétaire (révision 1), pour le retrait. */
const siteRepris = async () => {
  const res = await comme("proprietaire")(request(app).put(`${S}/studies/s/site`)).send({ etudeAnalyseId: "41", revisionAnalyse: 3, expectedRevision: 0 });
  if (res.status !== 200) throw new Error(`préparation site : ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  return {};
};
const dossier = async () => { const { f } = await feuille(); return { f, d: await creer(`${S}/studies/s/dossiers`, { title: "Dossier", sheetIds: [f] }) }; };
/** Modèle externe (lot F3, TR-EX-066) : fixture IFC écrite à la main, reçue par le propriétaire. */
const IFC_RECETTE = readFileSync(new URL("../../../../packages/atelier-model/src/studio/import-ifc/fixtures/recette-ifc2x3.ifc", import.meta.url), "utf8");
const receptionModele = { reference: "Architecte — bâtiment A", auteur: "Cabinet partenaire", discipline: "architecture", format: "ifc", version: "B", uniteDeclaree: "mm", transformation: null, nomFichier: "recette.ifc", contenu: IFC_RECETTE };
const modeleExterne = async () => ({ mx: await creer(`${V}/modeles-externes`, receptionModele) });
const MX = "/studies/:studyId/variants/:variantId/modeles-externes";
// Lot F : rendu du modèle portant sa provenance, illustration, jeton et proposition d'agent (préparés par le propriétaire).
const IL = "/studies/:studyId/variants/:variantId/illustrations";
const corpsIllustration = () => {
  const prov = studioProvenanceRendu({ etude: { id: "s", nom: "Étude" }, variante: { id: "v", nom: "Variante" }, revisionId: "r1", scene: null, date: new Date("2026-10-25T09:00:00Z"), camera: { projection: "perspective", position: { x: 5, y: -5, z: 4 }, target: { x: 0, y: 0, z: 0 }, fov: 45 } , auteur: { id: "proprietaire", email: null } });
  return { requestId: "illu-p", fournisseur: "local-derive", image: ecrirePng({ largeur: 4, hauteur: 4, rgba: new Uint8Array(64).fill(180) }, { "fadi:rendu": JSON.stringify(prov) }).toString("base64"), parametres: { style: "trait", intensite: 0.5 } };
};
const illustration = async () => ({ il: await creer(`${V}/illustrations`, corpsIllustration()) });
const jetonAgent = async () => ({ jt: (await creerJetonAgent("p", "proprietaire", "Agent")).id });
const propositionAgent = async () => {
  const j = await creerJetonAgent("p", "proprietaire", "Agent");
  const r = await proposerCommandes({ projectId: "p", userId: "proprietaire", tokenId: j.id }, { studyId: "s", variantId: "v", requestId: "agent-p", baseRevisionId: "r1", commands: [{ toolId: "studio.dessin.ligne", params: { id: "ag", type: "line", start: { x: 0, y: 3 }, end: { x: 1, y: 3 } } }] });
  return { pr: r.proposition.id };
};
// Lot PUB : vue de coupe (EX-075), observation avec pièce justificative (IF-010), fichier BCF d'essai.
const VUE_COUPE = { nom: "Coupe AA", niveau: { repere: "local-3d", z: 1 }, cadrage: { xMin: -1, yMin: -1, xMax: 5, yMax: 5 }, echelle: 50, styles: { trait: "fort", hachure: "diagonale" }, annotations: [] };
const vueCoupe = async () => ({ vc: await creer(`${V}/section-views`, { definition: VUE_COUPE }) });
const observationPiece = async () => {
  const res = await comme("proprietaire")(request(app).post(`${V}/observations`)).send({ body: "Observation avec pièce", responsableId: "editeur", audience: "projet", pieces: [{ name: "releve.png", mime: "image/png", contentBase64: "iVBORw0KGgo=" }] });
  if (res.status !== 201) throw new Error(`préparation observation : ${res.status}`);
  return { obs: res.body.id as string, sha: res.body.pieces[0].sha256 as string };
};
const BCF = Buffer.from(studioExporterBcf(studioSujetsBcf([{ issueId: "x1", titre: "Sujet", description: "", statut: "Open", categorie: null, gravite: null, creeLe: "2026-10-25T08:00:00.000Z", auteur: "a@x", responsable: null, objets: [], journal: [] }]), { id: "partenaire", nom: "Partenaire" })).toString("base64");

/**
 * Règles d'acteur des observations (`lib/studio-observations.ts`), l'observation étant ouverte par le propriétaire
 * avec l'éditeur pour responsable : elles se jugent sur l'identité et le rôle (`roleAllows`), pas sur le verrou
 * d'édition ; « éditeur (verrou d'un autre) » est un autre compte éditeur, ni auteur ni responsable.
 */
const RESPONSABLE: Partial<Record<Acteur, Attendu>> = { etranger: "404", lecteur: "403", editeur: "admis", "editeur-verrou": "403", proprietaire: "403", "proprietaire-verrou": "403", "proprietaire-reference": "403" };
const AUTEUR_RESPONSABLE_PROPRIETAIRE: Partial<Record<Acteur, Attendu>> = { etranger: "404", lecteur: "403", editeur: "admis", "editeur-verrou": "403", proprietaire: "admis", "proprietaire-verrou": "admis", "proprietaire-reference": "admis" };
const PUB = "/studies/:studyId/publications/:publicationId";
const OBS = "/studies/:studyId/variants/:variantId/observations";
const COM = "/studies/:studyId/variants/:variantId/comments";
export const ROUTES: Route[] = [
  { route: "GET /studies", besoin: "lecture", url: () => `${S}/studies` },
  { route: "POST /studies", besoin: "modification", url: () => `${S}/studies`, body: { name: "Nouvelle" } },
  { route: "GET /studies/:studyId", besoin: "lecture", url: () => `${S}/studies/s` },
  { route: "PATCH /studies/:studyId", besoin: "modification", url: () => `${S}/studies/s`, body: { name: "Renommée" } },
  { route: "PATCH /studies/:studyId/workflow", besoin: "modification", url: () => `${S}/studies/s/workflow`, body: { phase: "controler" }, note: "phase déclarée du workflow (REF-01 §06) : propriétaire ou éditeur ; aucune donnée de conception modifiée" },
  {
    route: "POST /exemple", besoin: "proprietaire", url: () => `${S}/exemple`, acteurs: { "proprietaire-verrou": "admis" },
    note: "étude exemple P.118 : écriture système du propriétaire, admise dans la référence protégée ; projet hors exemple → 409 exemple_indisponible avant tout verrou ; le verrou d'édition d'un autre compte (423) ne s'oppose qu'à une installation qui écrit, jamais à la lecture d'une étude exemple complète (lib/studio-exemple.test.ts)",
  },
  { route: "POST /studies/:studyId/archive", besoin: "modification", url: () => `${S}/studies/s/archive` },
  { route: "POST /studies/:studyId/unarchive", besoin: "modification", url: () => `${S}/studies/s/unarchive` },
  { route: "GET /studies/:studyId/compare", besoin: "lecture", url: () => `${S}/studies/s/compare?from=v&to=v` },
  { route: "GET /studies/:studyId/variants", besoin: "lecture", url: () => `${S}/studies/s/variants` },
  { route: "POST /studies/:studyId/variants", besoin: "modification", url: () => `${S}/studies/s/variants`, body: { name: "Variante 2" } },
  { route: "PATCH /studies/:studyId/variants/:variantId", besoin: "modification", url: () => V, body: { name: "Renommée" } },
  { route: "POST /studies/:studyId/variants/:variantId/archive", besoin: "modification", url: () => `${V}/archive`, note: "variante initiale : 400 initial_variant après le contrôle de droit" },
  { route: "POST /studies/:studyId/variants/:variantId/unarchive", besoin: "modification", url: () => `${V}/unarchive` },
  { route: "GET /studies/:studyId/variants/:variantId", besoin: "lecture", url: () => V },
  { route: "GET /studies/:studyId/variants/:variantId/revisions", besoin: "lecture", url: () => `${V}/revisions` },
  { route: "GET /studies/:studyId/variants/:variantId/revisions/:revisionId", besoin: "lecture", url: () => `${V}/revisions/r1` },
  { route: "GET /studies/:studyId/variants/:variantId/revisions/:revisionId/changes", besoin: "lecture", url: () => `${V}/revisions/r1/changes` },
  { route: "GET /studies/:studyId/variants/:variantId/export", besoin: "lecture", url: () => `${V}/export?format=svg` },
  { route: "GET /studies/:studyId/variants/:variantId/export/rapport", besoin: "lecture", url: () => `${V}/export/rapport?format=svg` },
  {
    route: "POST /studies/:studyId/variants/:variantId/commands", besoin: "modification", url: () => `${V}/commands`,
    body: { contractVersion: STUDIO_CONTRACT, requestId: "q1", baseRevisionId: "r1", commands: [{ toolId: "studio.dessin.ligne", params: { id: "b", type: "line", start: { x: 0, y: 1 }, end: { x: 1, y: 1 } } }] },
  },
  { route: `GET ${COM}`, besoin: "lecture", url: () => `${V}/comments` },
  { route: `POST ${COM}`, besoin: "commentaire", url: () => `${V}/comments`, body: { body: "Texte" } },
  {
    route: `DELETE ${COM}/:commentId`, besoin: "acteur", url: () => `${V}/comments/c1`, note: "auteur seul (c1 : éditeur)",
    acteurs: { etranger: "404", lecteur: "403", editeur: "admis", "editeur-verrou": "403", proprietaire: "403", "proprietaire-verrou": "403", "proprietaire-reference": "403" },
  },
  {
    route: `PATCH ${COM}/:commentId`, besoin: "acteur", url: () => `${V}/comments/c1`, body: { audience: "projet" },
    note: "audience du fil (écart E1) : son auteur (c1 : éditeur) ou le propriétaire, tous deux de l'équipe ; le verrou d'édition ne s'y applique pas",
    acteurs: { etranger: "404", lecteur: "403", editeur: "admis", "editeur-verrou": "403", proprietaire: "admis", "proprietaire-verrou": "admis", "proprietaire-reference": "admis" },
  },
  {
    route: `POST ${COM}/:commentId/observation`, besoin: "acteur", url: () => `${V}/comments/c1/observation`, body: { responsableId: "editeur" },
    note: "auteur du commentaire (c1 : éditeur) ou propriétaire",
    acteurs: { etranger: "404", lecteur: "403", editeur: "admis", "editeur-verrou": "403", proprietaire: "admis", "proprietaire-verrou": "admis", "proprietaire-reference": "admis" },
  },
  {
    route: `POST ${COM}/:commentId/observation/transitions`, besoin: "acteur", url: () => `${V}/comments/c1/observation/transitions`, body: { action: "corriger", revisionId: "r1" },
    preparer: async () => { await creer(`${V}/comments/c1/observation`, { responsableId: "editeur" }); return {}; },
    note: "corriger : le responsable (éditeur) avec le droit d'écrire, seul", acteurs: RESPONSABLE,
  },
  { route: "GET /studies/:studyId/steps", besoin: "lecture", url: () => `${S}/studies/s/steps` },
  { route: "PUT /studies/:studyId/steps", besoin: "modification", url: () => `${S}/studies/s/steps`, body: { steps: [] } },
  { route: "GET /steps/:stepNumber/studies", besoin: "lecture", url: () => `${S}/steps/1/studies` },
  { route: "GET /studies/:studyId/site", besoin: "lecture", url: () => `${S}/studies/s/site` },
  { route: "PUT /studies/:studyId/site", besoin: "modification", url: () => `${S}/studies/s/site`, body: { etudeAnalyseId: "41", revisionAnalyse: 3, expectedRevision: 0 } },
  { route: "DELETE /studies/:studyId/site", besoin: "modification", preparer: siteRepris, url: () => `${S}/studies/s/site`, body: { expectedRevision: 1 } },
  { route: "GET /preferences/outils", besoin: "lecture", url: () => `${S}/preferences/outils`, note: "préférences du compte : aucune écriture du projet" },
  { route: "PUT /preferences/outils", besoin: "lecture", url: () => `${S}/preferences/outils`, body: { profil: "standard", favoris: ["studio.dessin.ligne"], personnel: [] }, note: "préférences du compte (INV-009) : lecture du projet suffit" },
  { route: "GET /preferences/outils/export", besoin: "lecture", url: () => `${S}/preferences/outils/export`, note: "profil du compte (EX-034) : 404 tant qu'aucun profil n'est enregistré" },
  {
    route: "POST /preferences/outils/import", besoin: "lecture", url: () => `${S}/preferences/outils/import`,
    body: { profil: { format: "fadi-studio-profil/1", profileId: "p-1", version: 1, profil: "standard", favoris: [], personnel: [], groupes: [], ordre: ["studio.dessin.ligne"], raccourcis: {} } },
    note: "profil du compte (EX-033, INV-009) : lecture du projet suffit ; une capacité exigeant un droit absent est refusée (403 permission_non_conferee)",
  },
  { route: "GET /preferences/catalogue", besoin: "lecture", url: () => `${S}/preferences/catalogue` },
  { route: "GET /publications", besoin: "lecture", url: () => `${S}/publications` },
  { route: "GET /delegations", besoin: "lecture", url: () => `${S}/delegations`, note: "délégations d'approbation (EX-085) : toutes pour le propriétaire, sinon celles dont on est délégant ou délégué" },
  {
    route: "POST /delegations", besoin: "proprietaire", url: () => `${S}/delegations`, body: DELEGATION, acteurs: { "proprietaire-verrou": "admis" },
    note: "délégation d'approbation (EX-085) : qui détient le droit d'approuver sur la portée ; elle ne modifie aucun contenu, la réservation d'édition ne s'y oppose pas (elle s'oppose à son emploi)",
  },
  {
    route: "POST /delegations/:delegationId/revoquer", besoin: "acteur", preparer: delegation, url: (c) => `${S}/delegations/${c["dl"]}/revoquer`, body: { reason: "Retour du propriétaire" },
    note: "révocation motivée : le délégant (propriétaire) ou le propriétaire du projet ; le délégué ne révoque pas",
    acteurs: { etranger: "404", lecteur: "403", editeur: "403", "editeur-verrou": "403", proprietaire: "admis", "proprietaire-verrou": "admis", "proprietaire-reference": "admis" },
  },
  { route: "GET /studies/:studyId/publications", besoin: "lecture", url: () => `${S}/studies/s/publications` },
  { route: "POST /studies/:studyId/variants/:variantId/publications", besoin: "ecriture", url: () => `${V}/publications`, body: { title: "Dossier", contenu: "dessin-2d" } },
  { route: `GET ${PUB}`, besoin: "lecture", preparer: publication, url: (c) => `${S}/studies/s/publications/${c["pub"]}` },
  { route: `GET ${PUB}/verification`, besoin: "lecture", preparer: publication, url: (c) => `${S}/studies/s/publications/${c["pub"]}/verification` },
  { route: `GET ${PUB}/files/:format`, besoin: "lecture", preparer: publication, url: (c) => `${S}/studies/s/publications/${c["pub"]}/files/svg` },
  {
    route: `GET ${PUB}/controle-approbation`, besoin: "proprietaire", preparer: publication, url: (c) => `${S}/studies/s/publications/${c["pub"]}/controle-approbation`,
    note: "aperçu de l'auto-contrôle (OP-6) : même accès que l'approbation (rôle, puis réservation d'édition d'un autre compte) ; lecture seule",
  },
  ...([["soumettre", "ecriture"], ["actualiser", "ecriture"], ["approuver", "proprietaire"], ["refuser", "proprietaire"], ["diffuser", "proprietaire"], ["retirer", "proprietaire"]] as const).map(([action, besoin]): Route => ({
    route: `POST ${PUB}/:action`, besoin, preparer: publication, url: (c) => `${S}/studies/s/publications/${c["pub"]}/${action}`, body: { comment: "Motif" }, note: `action ${action}`,
  })),
  {
    // Transition sur un état valide : publication soumise, ensemble présenté exact → 200 pour le propriétaire.
    route: `POST ${PUB}/:action`, besoin: "proprietaire", note: "action approuver (publication soumise)",
    preparer: async () => {
      const pub = await creer(`${V}/publications`, { title: "Dossier d'essai", contenu: "dessin-2d" });
      const v = await comme("proprietaire")(request(app).post(`${S}/studies/s/publications/${pub}/soumettre`)).send({});
      if (v.status !== 200) throw new Error(`préparation soumettre : ${v.status}`);
      return { pub, manifestHash: v.body.manifestHash, revisionId: v.body.revisionId, documentHash: v.body.documentHash };
    },
    url: (c) => `${S}/studies/s/publications/${c["pub"]}/approuver`,
    corps: (c) => ({ manifestHash: c["manifestHash"], revisionId: c["revisionId"], documentHash: c["documentHash"] }),
  },
  { route: "GET /studies/:studyId/exigences", besoin: "lecture", url: () => `${S}/studies/s/exigences` },
  {
    route: "GET /studies/:studyId/exigences/versions/:version", besoin: "lecture", url: () => `${S}/studies/s/exigences/versions/1`,
    preparer: async () => { await creer(`${S}/studies/s/exigences`, { baseVersion: 0, exigences: [exigence] }).catch(() => ""); return {}; },
  },
  { route: "POST /studies/:studyId/exigences", besoin: "modification", url: () => `${S}/studies/s/exigences`, body: { baseVersion: 0, exigences: [exigence] } },
  {
    route: "POST /studies/:studyId/exigences/acceptations", besoin: "proprietaire", url: () => `${S}/studies/s/exigences/acceptations`, body: { baseVersion: 1, exigenceId: "e1" },
    acteurs: { "proprietaire-reference": "403-reference" },
    note: "X.2-02 (ADR-STUDIO-PILOTE-01 P-12) : propriétaire seul ; refusée sous le verrou d'édition d'un autre compte (423) et sur le projet de référence protégé (403 réf.)",
  },
  { route: "GET /studies/:studyId/variants/:variantId/controles", besoin: "lecture", url: () => `${V}/controles` },
  {
    route: "GET /studies/:studyId/variants/:variantId/controles/:checkId", besoin: "lecture", url: (c) => `${V}/controles/${c["k"]}`,
    preparer: async () => { await creer(`${S}/studies/s/exigences`, { baseVersion: 0, exigences: [exigence] }).catch(() => ""); return { k: await creer(`${V}/controles`, {}) }; },
  },
  { route: "POST /studies/:studyId/variants/:variantId/controles", besoin: "ecriture", url: () => `${V}/controles`, body: {} },
  { route: "GET /studies/:studyId/variants/:variantId/ajustements-quantites", besoin: "lecture", url: () => `${V}/ajustements-quantites` },
  {
    route: "POST /studies/:studyId/variants/:variantId/ajustements-quantites", besoin: "modification", url: () => `${V}/ajustements-quantites`,
    body: { baseSequence: 0, revisionId: "r1", cible: { type: "objet", id: "a" }, grandeur: "longueur", unite: "m", valeur: 4.05, motif: "Relevé sur place (essai)" },
  },
  { route: `GET ${OBS}`, besoin: "lecture", url: () => `${V}/observations` },
  { route: `POST ${OBS}`, besoin: "commentaire", url: () => `${V}/observations`, body: { body: "Observation", responsableId: "editeur" } },
  { route: `GET ${OBS}/:observationId`, besoin: "lecture", preparer: observation, url: (c) => `${V}/observations/${c["obs"]}` },
  { route: `GET ${OBS}/rapprochements`, besoin: "lecture", preparer: observation, url: () => `${V}/observations/rapprochements`, note: "rapprochements consignés (EX-086), audience du fil respectée" },
  {
    route: `POST ${OBS}/rapprochements`, besoin: "ecriture", preparer: observation, url: () => `${V}/observations/rapprochements`, body: {},
    note: "rapprochement sur demande avec la tête (EX-086) : propriétaire ou éditeur ; aucun statut d'observation modifié",
  },
  {
    route: `POST ${OBS}/:observationId/transitions`, besoin: "acteur", preparer: observation, url: (c) => `${V}/observations/${c["obs"]}/transitions`, body: { action: "corriger", revisionId: "r1" },
    note: "corriger : le responsable (éditeur) avec le droit d'écrire, seul", acteurs: RESPONSABLE,
  },
  {
    route: `POST ${OBS}/:observationId/liens`, besoin: "acteur", preparer: observation, url: (c) => `${V}/observations/${c["obs"]}/liens`, body: { domaine: "objet", ref: "a", revisionId: "r1" },
    note: "droit d'écrire et auteur (propriétaire), responsable (éditeur) ou propriétaire", acteurs: AUTEUR_RESPONSABLE_PROPRIETAIRE,
  },
  {
    route: `POST ${OBS}/:observationId/taches`, besoin: "acteur", preparer: observation, url: (c) => `${V}/observations/${c["obs"]}/taches`, body: { libelle: "Reprendre", assigneeId: "editeur" },
    note: "propriétaire, ou responsable (éditeur) avec le droit d'écrire", acteurs: AUTEUR_RESPONSABLE_PROPRIETAIRE,
  },
  {
    route: `POST ${OBS}/:observationId/taches/:taskId/transitions`, besoin: "acteur", url: (c) => `${V}/observations/${c["obs"]}/taches/${c["t"]}/transitions`, body: { action: "terminer" },
    preparer: async () => { const { obs } = await observation(); return { obs, t: await creer(`${V}/observations/${obs}/taches`, { libelle: "Reprendre", assigneeId: "editeur" }, (b) => b?.taches?.at(-1)?.id) }; },
    note: "terminer : personne chargée (éditeur) avec le droit d'écrire, ou propriétaire", acteurs: AUTEUR_RESPONSABLE_PROPRIETAIRE,
  },
  {
    route: `POST ${OBS}/:observationId/decisions`, besoin: "acteur", preparer: observation, url: (c) => `${V}/observations/${c["obs"]}/decisions`, body: { nature: "proposition", portee: "autre", texte: "Proposition" },
    note: "proposition : droit d'écrire (rôle ; le verrou d'édition ne s'y applique pas)", acteurs: { etranger: "404", lecteur: "403" },
  },
  { route: `GET ${OBS}/bcf`, besoin: "lecture", preparer: observation, url: () => `${V}/observations/bcf`, note: "export BCF 2.1 minimal (IF-010), audience du fil respectée" },
  { route: `POST ${OBS}/bcf`, besoin: "ecriture", url: () => `${V}/observations/bcf`, body: { fichierBase64: BCF }, note: "import BCF : sujets nouveaux dans leur contexte (IF-010)" },
  { route: `GET ${OBS}/:observationId/pieces/:sha256`, besoin: "lecture", preparer: observationPiece, url: (c) => `${V}/observations/${c["obs"]}/pieces/${c["sha"]}` },
  { route: "GET /studies/:studyId/variants/:variantId/resultats-quantitatifs", besoin: "lecture", url: () => `${V}/resultats-quantitatifs` },
  { route: "GET /studies/:studyId/section-views", besoin: "lecture", url: () => `${S}/studies/s/section-views` },
  { route: "POST /studies/:studyId/variants/:variantId/section-views", besoin: "modification", url: () => `${V}/section-views`, body: { definition: VUE_COUPE } },
  { route: "GET /studies/:studyId/section-views/:viewId", besoin: "lecture", preparer: vueCoupe, url: (c) => `${S}/studies/s/section-views/${c["vc"]}` },
  { route: "PATCH /studies/:studyId/section-views/:viewId", besoin: "modification", preparer: vueCoupe, url: (c) => `${S}/studies/s/section-views/${c["vc"]}`, body: { definition: { ...VUE_COUPE, nom: "Coupe BB" } } },
  { route: "DELETE /studies/:studyId/section-views/:viewId", besoin: "modification", preparer: vueCoupe, url: (c) => `${S}/studies/s/section-views/${c["vc"]}` },
  { route: "GET /dossiers", besoin: "lecture", url: () => `${S}/dossiers` },
  { route: "GET /studies/:studyId/sheets", besoin: "lecture", url: () => `${S}/studies/s/sheets` },
  { route: "POST /studies/:studyId/variants/:variantId/sheets", besoin: "modification", url: () => `${V}/sheets`, body: { number: "A-02", title: "Plan", format: "A3", orientation: "paysage", scale: "ajuster" } },
  { route: "PATCH /studies/:studyId/sheets/:sheetId", besoin: "modification", preparer: feuille, url: (c) => `${S}/studies/s/sheets/${c["f"]}`, body: { title: "Plan 2" } },
  { route: "DELETE /studies/:studyId/sheets/:sheetId", besoin: "modification", preparer: feuille, url: (c) => `${S}/studies/s/sheets/${c["f"]}` },
  { route: "GET /studies/:studyId/sheets/:sheetId/files/:format", besoin: "lecture", preparer: feuille, url: (c) => `${S}/studies/s/sheets/${c["f"]}/files/svg` },
  { route: "GET /studies/:studyId/dossiers", besoin: "lecture", url: () => `${S}/studies/s/dossiers` },
  { route: "POST /studies/:studyId/dossiers", besoin: "modification", preparer: feuille, url: () => `${S}/studies/s/dossiers`, body: undefined },
  { route: "GET /studies/:studyId/dossiers/:dossierId", besoin: "lecture", preparer: dossier, url: (c) => `${S}/studies/s/dossiers/${c["d"]}` },
  { route: "PATCH /studies/:studyId/dossiers/:dossierId", besoin: "modification", preparer: dossier, url: (c) => `${S}/studies/s/dossiers/${c["d"]}`, body: { title: "Dossier 2" } },
  { route: "GET /studies/:studyId/dossiers/:dossierId/files/:format", besoin: "lecture", preparer: dossier, url: (c) => `${S}/studies/s/dossiers/${c["d"]}/files/json` },
  // Modèles externes (lot F3, TR-EX-066) : recevoir et comparer (modification), accepter ou refuser (rôle habilité).
  { route: `GET ${MX}`, besoin: "lecture", url: () => `${V}/modeles-externes` },
  { route: `POST ${MX}`, besoin: "modification", url: () => `${V}/modeles-externes`, body: receptionModele, note: "fichier relu et comparé par le serveur ; la variante n'est pas modifiée" },
  { route: `GET ${MX}/:modelId`, besoin: "lecture", preparer: modeleExterne, url: (c) => `${V}/modeles-externes/${c["mx"]}` },
  { route: `GET ${MX}/:modelId/contenu`, besoin: "lecture", preparer: modeleExterne, url: (c) => `${V}/modeles-externes/${c["mx"]}/contenu`, note: "fichier reçu tel quel : droit export (lecteur compris, jamais l'accès support)" },
  // EX-014 : provenance exportée (déclarations et lectures), droit export comme le fichier reçu.
  { route: `GET ${MX}/:modelId/provenance`, besoin: "lecture", preparer: modeleExterne, url: (c) => `${V}/modeles-externes/${c["mx"]}/provenance`, note: "provenance exportée : droit export (lecteur compris, jamais l'accès support)" },
  { route: `POST ${MX}/:modelId/:action`, besoin: "modification", preparer: modeleExterne, url: (c) => `${V}/modeles-externes/${c["mx"]}/comparer`, body: {}, note: "action comparer" },
  ...(["accepter", "refuser"] as const).map((action): Route => ({
    route: `POST ${MX}/:modelId/:action`, besoin: "proprietaire", preparer: modeleExterne, url: (c) => `${V}/modeles-externes/${c["mx"]}/${action}`, body: { motif: "Motif d'essai" }, note: `action ${action}`,
  })),
  // Lot F (décision P-12) : illustrations, agents (MCP) et extensions.
  { route: `GET ${IL}/fournisseurs`, besoin: "lecture", url: () => `${V}/illustrations/fournisseurs` },
  { route: `GET ${IL}`, besoin: "lecture", url: () => `${V}/illustrations` },
  { route: `POST ${IL}`, besoin: "modification", url: () => `${V}/illustrations`, body: corpsIllustration(), note: "image séparée tirée du rendu ; aucune révision écrite, le modèle n'est pas modifié" },
  { route: `GET ${IL}/:illustrationId/image`, besoin: "lecture", preparer: illustration, url: (c) => `${V}/illustrations/${c["il"]}/image`, note: "téléchargement : droit d'export exigé (lecteur sans export et accès support refusés)" },
  { route: "GET /agents/jetons", besoin: "lecture", url: () => `${S}/agents/jetons`, note: "jetons du compte seulement" },
  { route: "POST /agents/jetons", besoin: "lecture", url: () => `${S}/agents/jetons`, body: { nom: "Agent", motDePasse: MOT_DE_PASSE_ESSAI }, note: "tout membre : l'agent n'a que les droits de son titulaire, revérifiés à chaque appel" },
  { route: "POST /agents/jetons/:tokenId/revoquer", besoin: "acteur", preparer: jetonAgent, url: (c) => `${S}/agents/jetons/${c["jt"]}/revoquer`, note: "titulaire du jeton seulement ; un autre compte : 404" },
  { route: "GET /agents/propositions", besoin: "lecture", url: () => `${S}/agents/propositions`, note: "propositions du compte seulement" },
  { route: "POST /agents/propositions/:proposalId/confirmer", besoin: "acteur", preparer: propositionAgent, url: (c) => `${S}/agents/propositions/${c["pr"]}/confirmer`, note: "titulaire seulement (un autre compte : 404) ; l'écriture passe par le point d'entrée commun (droits, verrou, référence)" },
  { route: "POST /agents/propositions/:proposalId/refuser", besoin: "acteur", preparer: propositionAgent, url: (c) => `${S}/agents/propositions/${c["pr"]}/refuser`, note: "titulaire seulement ; un autre compte : 404" },
  { route: "GET /agents/journal", besoin: "lecture", url: () => `${S}/agents/journal`, note: "journal du compte seulement" },
  { route: "GET /extensions", besoin: "lecture", url: () => `${S}/extensions` },
  { route: "POST /extensions/evaluer", besoin: "lecture", url: () => `${S}/extensions/evaluer`, body: { declaration: { schema: "studio-extension/1", id: "x" } }, note: "évaluation sans écriture ni chargement" },
  // Lot CMD : contexte d'étude (IF-001), essais (EX-045), jobs (EX-088), journal (IF-011), migrations (EX-091), bascule (MIG-COEX-06).
  { route: "GET /studies/:studyId/contexte", besoin: "lecture", url: () => `${S}/studies/s/contexte` },
  { route: "POST /studies/:studyId/variants/:variantId/essais", besoin: "modification", url: () => `${V}/essais`, body: ESSAI, note: "essai à portée de révision : aucune révision écrite" },
  { route: "POST /studies/:studyId/variants/:variantId/essais/:jobId/abandon", besoin: "modification", preparer: essai, url: (c) => `${V}/essais/${c["job"]}/abandon` },
  { route: "POST /studies/:studyId/variants/:variantId/essais/:jobId/confirmer", besoin: "modification", preparer: essai, url: (c) => `${V}/essais/${c["job"]}/confirmer`, note: "l'enveloppe de l'essai passe par le point d'entrée des écritures" },
  // Lot W3-D (X.1-06) : fusion de variantes — aperçu en lecture, application et annulation sur la variante cible.
  { route: "POST /studies/:studyId/variants/:variantId/fusion/apercu", besoin: "lecture", preparer: fusionPreparee, url: () => `${V}/fusion/apercu`, corps: (c) => ({ sourceVariantId: c["v2"] }), note: "aperçu : rien n'est écrit" },
  { route: "POST /studies/:studyId/variants/:variantId/fusion", besoin: "modification", preparer: fusionPreparee, url: () => `${V}/fusion`, corps: corpsFusion, note: "révision `variant-merge` de la cible ; la source n'est que lue" },
  { route: "POST /studies/:studyId/variants/:variantId/fusion/annulation", besoin: "modification", preparer: fusionAppliquee, url: () => `${V}/fusion/annulation`, corps: (c) => ({ requestId: "annule-1", revisionId: c["fusionne"] }), note: "révision `variant-merge-undo` (document d'avant la fusion)" },
  { route: "GET /jobs/:jobId", besoin: "lecture", preparer: essai, url: (c) => `${S}/jobs/${c["job"]}`, note: "résultat de job sous l'autorisation de l'étude source" },
  { route: "GET /studies/:studyId/variants/:variantId/journal", besoin: "lecture", url: () => `${V}/journal` },
  { route: "POST /studies/:studyId/migrations", besoin: "modification", url: () => `${S}/studies/s/migrations`, body: { cible: "studio-document/2" }, note: "simulation : rien n'est écrit dans les révisions" },
  { route: "GET /studies/:studyId/migrations", besoin: "lecture", url: () => `${S}/studies/s/migrations` },
  { route: "GET /studies/:studyId/migrations/:migrationId", besoin: "lecture", preparer: migration, url: (c) => `${S}/studies/s/migrations/${c["mig"]}` },
  ...(["accorder", "appliquer", "retour-arriere"] as const).map((passage): Route => ({
    route: `POST /studies/:studyId/migrations/:migrationId/${passage}`, besoin: "proprietaire", preparer: migration, url: (c) => `${S}/studies/s/migrations/${c["mig"]}/${passage}`,
    ...(passage === "accorder" ? { note: "procédure d’accord : propriétaire seul, la réservation d’édition d’un autre compte s’y oppose" } : {}),
  })),
  { route: "GET /studies/:studyId/migrations/:migrationId/documents/:revisionId", besoin: "lecture", preparer: migrationAppliquee, url: (c) => `${S}/studies/s/migrations/${c["mig"]}/documents/r1` },
  { route: "GET /bascule", besoin: "lecture", url: () => `${S}/bascule` },
  { route: "POST /bascule/preparer", besoin: "proprietaire", url: () => `${S}/bascule/preparer`, body: { studyId: "s" }, note: "bascule Atelier → Studio : une seule chaîne d'écriture" },
  ...(["basculer", "retour-arriere"] as const).map((action): Route => ({ route: `POST /bascule/${action}`, besoin: "proprietaire", url: () => `${S}/bascule/${action}` })),
];

/**
 * Réponse du propriétaire (statut et code d'erreur métier), épinglée : le traitement après le contrôle de droit.
 * Clé : route, suivie de l'action d'une transition de publication ; absente : 200.
 */
const REPONSES: Readonly<Record<string, string>> = {
  "POST /studies": "201", "POST /studies/:studyId/variants": "201",
  "POST /exemple": "409 exemple_indisponible",
  "GET /preferences/outils/export": "404 not_found",
  "POST /studies/:studyId/variants/:variantId/archive": "400 initial_variant",
  "POST /studies/:studyId/variants/:variantId/comments": "201", "POST /studies/:studyId/variants/:variantId/comments/:commentId/observation": "201",
  "POST /studies/:studyId/variants/:variantId/comments/:commentId/observation/transitions": "403 forbidden",
  "DELETE /studies/:studyId/variants/:variantId/comments/:commentId": "403 forbidden",
  "POST /studies/:studyId/variants/:variantId/publications": "201",
  "POST /delegations": "201",
  "GET /studies/:studyId/publications/:publicationId/verification": "404 not_found",
  "GET /studies/:studyId/publications/:publicationId/files/:format": "404 not_found",
  "POST /studies/:studyId/publications/:publicationId/:action actualiser": "409 manifest_current",
  "POST /studies/:studyId/publications/:publicationId/:action approuver": "409 invalid_transition",
  "POST /studies/:studyId/publications/:publicationId/:action refuser": "409 invalid_transition",
  "POST /studies/:studyId/publications/:publicationId/:action diffuser": "409 invalid_transition",
  "POST /studies/:studyId/exigences": "201", "POST /studies/:studyId/exigences/acceptations": "409 version_perimee",
  "POST /studies/:studyId/variants/:variantId/controles": "201", "POST /studies/:studyId/variants/:variantId/ajustements-quantites": "201",
  "POST /studies/:studyId/variants/:variantId/observations": "201",
  "POST /studies/:studyId/variants/:variantId/observations/:observationId/transitions": "403 forbidden",
  "POST /studies/:studyId/variants/:variantId/observations/:observationId/liens": "201",
  "POST /studies/:studyId/variants/:variantId/observations/:observationId/taches": "201",
  "POST /studies/:studyId/variants/:variantId/observations/:observationId/decisions": "201",
  "POST /studies/:studyId/variants/:variantId/sheets": "201", "POST /studies/:studyId/dossiers": "201",
  "POST /studies/:studyId/variants/:variantId/modeles-externes": "201",
  "POST /studies/:studyId/variants/:variantId/illustrations": "201", "POST /agents/jetons": "201",
  "POST /studies/:studyId/variants/:variantId/essais": "201", "POST /studies/:studyId/migrations": "201",
  "POST /studies/:studyId/migrations/:migrationId/appliquer": "409 migration_etat", "POST /studies/:studyId/migrations/:migrationId/retour-arriere": "409 migration_etat",
  "POST /bascule/basculer": "409 bascule_absente", "POST /bascule/retour-arriere": "409 bascule_absente",
  "POST /studies/:studyId/variants/:variantId/section-views": "201",
};
const cleReponse = (r: Route) => `${r.route}${r.note?.startsWith("action ") ? ` ${r.note.slice(7)}` : ""}`;
export const reponseProprietaire = (r: Route): string => REPONSES[cleReponse(r)] ?? "200";

/** Attendu d'une cellule d'après le besoin de la route (`projectAccessRefusal` : 404 / 403 / 423, référence protégée). */
export function attendu(r: Pick<Route, "besoin" | "acteurs">, a: Acteur): Attendu {
  if (r.acteurs?.[a]) return r.acteurs[a]!;
  if (a === "etranger") return "404";
  const verrou = a === "editeur-verrou" || a === "proprietaire-verrou";
  switch (r.besoin) {
    case "lecture": case "commentaire": case "acteur": return "admis";
    case "ecriture": return a === "lecteur" ? "403" : verrou ? "423" : "admis";
    case "modification": return a === "lecteur" ? "403" : verrou ? "423" : a === "proprietaire-reference" ? "403-reference" : "admis";
    // Actions du propriétaire : rôle d'abord (403), puis verrou d'édition d'un autre compte (423).
    case "proprietaire": return a === "proprietaire" || a === "proprietaire-reference" ? "admis" : a === "proprietaire-verrou" ? "423" : "403";
  }
}

interface Observe { status: number; error: unknown; motif: unknown; refus404: boolean; ecrit: boolean; message: unknown }
async function executer(r: Route, a: Acteur, contexte: Contexte, corps: unknown): Promise<Observe> {
  verdicts.length = 0;
  const ecritesAvant = banc.ecritures;
  const m = r.route.split(" ")[0]!.toLowerCase() as Methode;
  let req = comme(a)(request(app)[m](r.url(contexte)));
  if (corps !== undefined) req = req.send(corps as object);
  const res = await req;
  return {
    status: res.status, error: res.body?.error, motif: res.body?.motif, message: res.body?.message,
    refus404: verdicts.some((x) => x.status === 404), ecrit: banc.ecritures > ecritesAvant,
  };
}
function conforme(o: Observe, att: Attendu): boolean {
  switch (att) {
    case "404": return o.status === 404 && o.error === "not_found" && !o.ecrit;
    case "403": return o.status === 403 && o.error === "forbidden" && o.motif !== "reference-protegee" && !o.ecrit;
    case "403-reference": return o.status === 403 && o.motif === "reference-protegee" && !o.ecrit;
    case "423": return o.status === 423 && o.error === "locked" && !o.ecrit;
    case "admis": return o.status < 500 && o.status !== 401 && o.status !== 403 && o.status !== 423 && !(o.status === 404 && o.refus404);
  }
}

/** Corps d'un POST de dossier : la feuille préparée. */
const corpsDe = (r: Route, c: Contexte): unknown => (r.corps ? r.corps(c) : r.route === "POST /studies/:studyId/dossiers" ? { title: "Dossier", sheetIds: [c["f"]] } : r.body);

describe("X.2-02 — matrice rôle × route Studio × attendu (routeur réel, base simulée)", () => {
  it("chaque route déclarée par les routeurs Studio figure dans la matrice, et réciproquement", () => {
    expect(new Set(ROUTES.map((r) => r.route))).toEqual(new Set(routesDeclarees()));
  });

  it("une déclaration de route hors de la forme reconnue (chaînée, .route(), .all(), autre routeur) fait échouer l'inventaire", () => {
    expect(declarationsNonReconnues(`studioRouter.get("/a", h);\nstudioRouter.post(\`\${base}/b\`, h);`)).toBeNull();
    expect(declarationsNonReconnues(`studioRouter.get("/a", h).post("/b", h);`)).toMatch(/1 appel/);
    expect(declarationsNonReconnues(`studioRouter\n  .get("/a", h);`)).toMatch(/1 appel/);
    expect(declarationsNonReconnues(`studioRouter.route("/a").get(h);`)).toMatch(/route/);
    expect(declarationsNonReconnues(`studioRouter.all("/a", h);`)).toMatch(/all/);
    expect(declarationsNonReconnues(`autreRouter.get("/a", h);`)).toMatch(/1 appel/);
  });

  it("les routes hors Studio qui touchent des données Studio sont toutes déclarées « non couvertes »", () => {
    expect(routesHorsStudioTouchantStudio()).toEqual(HORS_MATRICE.map((h) => h.fichier).sort());
  });

  it("chaque cellule rend l'attendu ; aucun refus n'écrit quoi que ce soit", async () => {
    const ecarts: string[] = [];
    for (const r of ROUTES) {
      for (const a of ACTEURS) {
        initialiser();
        const contexte = r.preparer ? await r.preparer() : {};
        const o = await executer(r, a, contexte, corpsDe(r, contexte));
        const att = attendu(r, a);
        const vu = `${o.status}${o.status >= 300 && o.error ? ` ${String(o.error)}` : ""}`;
        if (a === "proprietaire" && vu !== reponseProprietaire(r)) ecarts.push(`${cleReponse(r)} × proprietaire : réponse attendue ${reponseProprietaire(r)}, observée ${vu}`);
        if (!conforme(o, att)) ecarts.push(`${r.route}${r.note ? ` (${r.note})` : ""} × ${a} : attendu ${att}, observé ${o.status} ${String(o.error ?? "")} ${String(o.motif ?? "")} ${o.status >= 500 ? String(o.message) : ""}`);
      }
    }
    expect(ecarts).toEqual([]);
  }, 120_000);

  it("sans session : 401 sur toute route Studio, avant tout accès", async () => {
    for (const r of ROUTES.filter((x) => !x.preparer)) {
      verdicts.length = 0;
      const res = await request(app)[r.route.split(" ")[0]!.toLowerCase() as Methode](r.url({}));
      expect(res.status, r.route).toBe(401);
      expect(verdicts).toEqual([]);
    }
  });

  it("phase déclarée du workflow : une phase inconnue, un champ en plus ou une valeur absente sont refusés (400) avant tout accès", async () => {
    for (const corps of [{ phase: "inconnue" }, { phase: "Contrôler" }, { phase: "controler", autre: 1 }, {}, { phase: 3 }]) {
      verdicts.length = 0;
      const res = await comme("proprietaire")(request(app).patch(`${S}/studies/s/workflow`)).send(corps);
      expect(res.status, JSON.stringify(corps)).toBe(400);
      expect(res.body.error).toBe("invalid_input");
      expect(verdicts).toEqual([]);
    }
  });

  it("la matrice publiée est celle que ce test vérifie (régénérée, comparée à l'octet près)", () => {
    const md = matriceMarkdown();
    if (process.env["STUDIO_TRACABILITE_ECRIRE"] === "1") writeFileSync(FICHIER_MATRICE, md);
    expect(readFileSync(FICHIER_MATRICE, "utf8")).toBe(md);
  });
});

// --- Inventaire des routes déclarées ------------------------------------------------------------------------------

const RACINE = fileURLToPath(new URL("../../../../", import.meta.url));
const FICHIER_MATRICE = `${RACINE}docs/ai-team/reports/claude-v9-x2/PERMISSIONS.md`;

/**
 * Routes déclarées par `routes/studio*.ts` : `<routeur>.<méthode>(chemin, …)`, constantes de chemin du fichier
 * substituées, boucle archive / désarchive de `studio.ts` développée, préférences montées sous `/preferences`.
 */
export function routesDeclarees(): string[] {
  return routesDeclareesDans(fileURLToPath(new URL("../routes/", import.meta.url)));
}
const sansCommentairesTs = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
/**
 * Toute forme de déclaration autre que `studioXRouter.méthode(chemin, …)` en début de ligne (`.route()`, `.all()`,
 * appel chaîné, routeur d'un autre nom) ferait échapper une route à la matrice : elle est signalée (texte du motif),
 * et l'inventaire échoue plutôt que de l'ignorer. Null si toutes les déclarations sont reconnues.
 */
export function declarationsNonReconnues(source: string): string | null {
  const reconnues = [...source.matchAll(/^\s*studio\w*Router\.(get|post|put|patch|delete)\(/gm)].length;
  const appels = [...source.matchAll(/\.\s*(get|post|put|patch|delete|all)\(\s*(?:["'`]\/|`\$\{|\w+\s*,)/g)].length;
  const formes = [...source.matchAll(/\.\s*route\(/g), ...source.matchAll(/\.\s*all\(/g)].map((m) => m[0]);
  if (formes.length) return formes.join(", ");
  return appels !== reconnues ? `${appels - reconnues} appel(s) hors forme \`studioXRouter.méthode(chemin, …)\`` : null;
}
function routesDeclareesDans(dossier: string): string[] {
  const out: string[] = [];
  for (const nom of readdirSync(dossier).filter((f) => /^studio.*\.ts$/.test(f) && !f.endsWith(".test.ts"))) {
    const source = readFileSync(`${dossier}${nom}`, "utf8");
    const constantes = new Map([...source.matchAll(/^const (\w+) = ["`]([^"`$]*)["`];/gm)].map((m) => [m[1]!, m[2]!]));
    const prefixe = nom === "studio-preferences.ts" ? "/preferences" : "";
    const sansCommentaires = sansCommentairesTs(source);
    const ecart = declarationsNonReconnues(sansCommentaires);
    if (ecart) throw new Error(`routes/${nom} : déclaration de route non reconnue par l'inventaire (${ecart})`);
    for (const m of sansCommentaires.matchAll(/^\s*studio\w*Router\.(get|post|put|patch|delete)\((?:(["`])(.*?)\2|(\w+))\s*,/gm)) {
      let chemin = m[4] ? constantes.get(m[4]) ?? `?${m[4]}` : m[3]!;
      chemin = chemin.replace(/\$\{(\w+)\}/g, (_x, k: string) => constantes.get(k) ?? `\${${k}}`);
      const chemins = chemin.includes("${action}") ? ["archive", "unarchive"].map((a) => chemin.replace("${action}", a)) : [chemin];
      for (const c of chemins) out.push(`${m[1]!.toUpperCase()} ${prefixe}${c}`);
    }
  }
  return out;
}

/**
 * Routes HORS Studio qui lisent ou écrivent des données Studio : non couvertes par cette matrice (leurs droits sont ceux
 * de leur routeur, contrôlés par leurs propres suites, base réelle) — suites DB-3. La liste des fichiers est vérifiée.
 */
export const HORS_MATRICE: { fichier: string; routes: string; donnees: string }[] = [
  { fichier: "routes/atelier-commands.ts", routes: "GET /atelier/solides-exacts/:objetId/export.step, POST /atelier/import-step", donnees: "aucune donnée Studio : mesure de la consommation du noyau exact (surveillanceStudio, R.5-03 / OPS-08), compteurs en mémoire du processus" },
  { fichier: "routes/auth.ts", routes: "GET /auth/me/export", donnees: "commentaires Studio rédigés par le compte, dans l'export de ses données personnelles (D-5, gestion des comptes) — lecture de ses propres lignes seulement" },
  { fichier: "routes/examples.ts", routes: "POST /examples/:exampleId/import", donnees: "étude exemple Studio du P.118 installée après l'import validé (`lib/studio-exemple.ts`, contrat de commandes ; un échec n'annule pas l'import)" },
  { fichier: "routes/com.ts", routes: "POST /projects/:projectId/com/messages/:messageId/actions (type observation-studio) ; GET /projects/:projectId/com/plan ; POST …/com/conversations/:conversationId/messages (épingle) ; GET …/com/activite, …/com/revues", donnees: "observation Studio ouverte depuis un message par `openStudioObservation` (mêmes droits et refus que la route Studio d'ouverture directe, révision et objets de l'épingle repris) ; plan SVG et validation d'une épingle par `readStudioContext` (droit `read` de Studio) ; activité et revues relues sans écriture. La Communication ne garde que des liens (COM-R7, Issue #280, lot COM-13)" },
  { fichier: "routes/documents.ts", routes: "GET /projects/:projectId/documents", donnees: "`studioPackages` (paquets diffusés ou retirés), `studioDossiers` (dossiers de conception)" },
  { fichier: "routes/notifications.ts", routes: "GET /notifications", donnees: "commentaires Studio des projets du compte, passages des observations, tâches et décisions" },
  { fichier: "routes/reviews.ts", routes: "/reviews/* (destinataire), /projects/:projectId/reviews/* (équipe)", donnees: "revue externe (phase 4) : publication Studio candidate figée dans un paquet, constats = observations Studio d'audience `revue`, approbation par un approbateur nommé via les transitions Studio — garde `loadReviewAccess` (destinataire) ou droits de l'équipe, jamais la matrice des rôles Studio" },
  { fichier: "routes/mcp-studio.ts", routes: "POST /mcp/studio (serveur MCP, lot F)", donnees: "lectures de Studio et propositions d'agent par jeton d'agent (jamais la session) : mêmes droits du compte titulaire (`readStudioContext`, `modify`), aucune écriture de révision avant la confirmation humaine par `POST /agents/propositions/:proposalId/confirmer` (matrice ci-dessus) ; `routes/studio-agents.test.ts`" },
  { fichier: "routes/planches-studio.ts", routes: "GET /studio/api/planches, GET …/:id/import, GET …/mises-a-jour, POST …/:id/mise-a-jour (et /apercu)", donnees: "liste et import : aucune donnée Studio, les Planches du compte lues par leur seul propriétaire (404 pour tout autre) ; mise à jour : variante lue avec les droits Studio du compte (`readStudioContext`), révision écrite par `ecrireRevisionFusionStudio` seulement" },
  { fichier: "routes/projects.ts", routes: "GET /projects/:projectId/archive, POST /projects/import, POST /projects/:projectId/copies, DELETE /projects/:projectId", donnees: "section Studio de l'archive (export, import validé), copie sans Studio, suppression refusée si une publication est diffusée ou retirée" },
  { fichier: "routes/sandbox-assistant.ts", routes: "GET/PUT /projects/:projectId/sandbox/assistant, /sandbox/agents/assistant/* (réglages admin, état, aperçu, refus, génération)", donnees: "aucune donnée Studio lue ni écrite : la politique de transfert externe des agents Studio (`politiqueTransfert`, EX-094) décide si le texte de la demande peut partir vers un service externe ; transferts interdits par défaut, aucun port relié (`ASSISTANT_PORTS` vide)" },
];
/** Fichiers `routes/*.ts` hors Studio qui citent une table, une bibliothèque ou un routeur Studio. */
export function routesHorsStudioTouchantStudio(): string[] {
  const dossier = fileURLToPath(new URL("../routes/", import.meta.url));
  return readdirSync(dossier).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !/^studio/.test(f))
    .filter((f) => /\bstudio[A-Z]\w*|lib\/studio-|from "\.\/studio/.test(readFileSync(`${dossier}${f}`, "utf8"))).map((f) => `routes/${f}`).sort();
}

const SYMBOLE: Record<Attendu, string> = { admis: "admis", "404": "404", "403": "403", "403-reference": "403 réf.", "423": "423" };
const symbole = (r: Route, a: Acteur) => `${SYMBOLE[attendu(r, a)]}${r.arbitrer?.includes(a) ? " (à arbitrer)" : ""}`;
export function matriceMarkdown(): string {
  const lignes = [
    "# Matrice rôle × route Studio × attendu (X.2-02)",
    "",
    "Fichier **généré et vérifié** par `apps/api/src/routes/studio-permissions.test.ts` (ne pas éditer à la main : le test",
    "échoue si ce fichier diffère de la matrice qu'il exécute ; `STUDIO_TRACABILITE_ECRIRE=1` le régénère). Chaque cellule",
    "est exécutée sur le routeur Express réel, base simulée en mémoire (garde DB fermée, aucune base ni serveur).",
    "",
    "Attendus : `404` non-membre, aucune fuite (même réponse qu'une ressource absente) ; `403` rôle insuffisant ;",
    "`403 réf.` projet de référence protégé (`motif: reference-protegee`) ; `423` édition réservée par un autre compte ;",
    "`admis` aucun refus de droit (le traitement suit : 2xx ou refus métier 400 / 404 / 409). Chaque refus est vérifié sans",
    "aucune écriture. Sans session : 401 sur toute route, avant tout accès.",
    "",
    "Besoins : `lecture` (tout membre), `commentaire` (tout membre, verrou sans effet), `ecriture` (propriétaire, éditeur ;",
    "verrou → 423 ; la référence protégée ne s'applique qu'à `modification`), `modification` (propriétaire, éditeur ;",
    "verrou → 423 ; référence → 403), `proprietaire` (propriétaire seul), `acteur` (règle d'acteur : auteur, responsable,",
    "chargé de tâche — rôle vérifié ensuite par `lib/studio-observations.ts`, testé par `studio-observations.test.ts`).",
    "",
    `| Route | Besoin | ${ACTEURS.map((a) => LIBELLE_ACTEUR[a]).join(" | ")} | Réponse du propriétaire | Note |`,
    `|---|---|${ACTEURS.map(() => "---").join("|")}|---|---|`,
  ];
  for (const r of ROUTES) lignes.push(`| \`${r.route}\` | ${r.besoin} | ${ACTEURS.map((a) => symbole(r, a)).join(" | ")} | ${reponseProprietaire(r)} | ${r.note ?? ""} |`);
  if (ROUTES.some((r) => r.arbitrer?.length)) lignes.push(
    "",
    "« (à arbitrer) » : cellule exécutée et épinglée telle que le serveur répond aujourd'hui, sans changement de",
    "comportement ; la règle attend une décision du maître d'ouvrage.",
  );
  else lignes.push("", "Aucune cellule « à arbitrer » : la dernière (acceptation des exigences) est tranchée par X.2-02, ADR-STUDIO-PILOTE-01 P-12.");
  lignes.push(
    "",
    "## Routes hors Studio touchant des données Studio — non couvertes par la matrice (suites DB-3)",
    "",
    "Leurs droits sont ceux de leur routeur (propriétaire ou membre du projet), contrôlés par leurs propres suites sur base",
    "réelle ; la liste des fichiers est vérifiée par ce test (tout nouveau fichier de `routes/` citant Studio la fait échouer).",
    "",
    "| Fichier | Routes | Données Studio |",
    "|---|---|---|",
    ...HORS_MATRICE.map((h) => `| \`${h.fichier}\` | ${h.routes} | ${h.donnees} |`),
    "",
  );
  return lignes.join("\n");
}
