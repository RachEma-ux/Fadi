/**
 * Lecture d'un AUTRE projet que celui de l'adresse : reprise, fusion, référence, étude rattachée. Son contenu entrerait dans
 * un projet dont le compte est propriétaire, hors de toute garde : l'export est exigé sur la source. Chaque lecture est
 * relevée dans le code ; une nouvelle échoue ici avec son nom tant qu'elle n'exige pas l'export ou n'est pas justifiée.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { releverLectures } from "../testing/lectures-projets.js";
import { loadProjectAccess } from "./owned-project.js";
import { requeteDeProjet } from "./requete-projet.js";

vi.mock("../db/client.js", () => ({ db: {}, pool: {} }));

const EXPORT = "export";
/** `EXPORT` : la fonction exige l'export de la source. Sinon, la raison pour laquelle rien de son contenu ne sort. */
const LECTURES: Readonly<Record<string, string>> = {
  "lib/atelier-refexterne.ts chaineRevientA": "rend un seul oui ou non : la chaîne revient au projet",
  "lib/atelier-refexterne.ts controlerRattachements": EXPORT,
  "lib/atelier-refexterne.ts etatReferences": EXPORT,
  "lib/atelier-refexterne.ts modelesPourMiseAJour": EXPORT,
  "lib/autorite-portfolio-studio05.ts autoritePortfolioStudio05": EXPORT,
  "lib/autorite-portfolio-studio05.ts peutLire": "projet de l'adresse, reçu en paramètre",
  "lib/autorite-portfolio-studio06.ts peutLire": "projet de l'adresse, reçu en paramètre",
  "lib/dessin-sessions.ts droitDansSession": EXPORT,
  "lib/planche-c3-c5-emission.ts validite": "projet de l'adresse, droit de l'auteur de la signature",
  "lib/planche-c3-c5-emission.ts traiter": EXPORT,
  "lib/sandbox-assistant-stockage.ts fixerPolitiqueProjetAssistant": "réglage du propriétaire, rend un refus ou rien",
  "lib/sandbox-assistant-stockage.ts situation": EXPORT,
  "lib/sites/ouvrir-dans-projet.ts ouvrirSiteDansProjet": "projet de l'adresse, relu sous verrou ; la route demande l'écriture et l'export",
  "lib/sites/ouvrir-dans-projet.ts retourDepuis": "projet de l'adresse ; rend la date, le nom, des clés de champ et une empreinte ; la lecture masquée ne l'appelle pas",
  "lib/sites/ouvrir-dans-projet.ts revenirAvantOuverture": "projet de l'adresse, relu sous verrou ; la route demande l'écriture et l'export",
  "lib/studio-delegations.ts delegationEmployable": "droit du délégant sur le projet de sa délégation",
  "lib/studio-delegations.ts delegationsUtilisables": "droit du délégant sur le projet de sa délégation",
  "lib/studio-planche-maj.ts exigerExport": EXPORT,
  "lib/studio05-limite-emprise.ts projetPermis05": "rend un droit ; l'étude appartient au compte, le nom du projet est contrôlé",
  "routes/analyse-economique-etudes.ts projetPermis": "rend un droit ; l'étude appartient au compte, le nom du projet est contrôlé",
  "routes/atelier-versions.ts GET /variantes": "existence et nom contrôlé des variantes et du tronc",
  "routes/atelier-versions.ts POST /variantes": "projet de l'adresse, relu sous verrou ; la route demande l'écriture",
  "routes/atelier-versions.ts contexteFusion": EXPORT,
  "routes/atelier-versions.ts GET /variantes/:varianteId/fusion": EXPORT,
  "routes/atelier-versions.ts GET /variantes/:varianteId/mise-a-jour": EXPORT,
  "routes/atelier-versions.ts planDeReprise": EXPORT,
  "routes/com.ts mesProjets": "boîte du compte, filtrée projet par projet à l'envoi",
  "routes/organizations.ts visibleProjectNames": "noms, filtrés projet par projet à l'envoi",
  "routes/organizations.ts applicationContext": "réservé au propriétaire du projet",
  "routes/preferences.ts vuePreferences": "nom contrôlé des projets en sourdine",
  "routes/sandbox-chiffrage-estimatifs.ts POST /": "projet de l'adresse, relu sous verrou",
  "routes/sandbox-chiffrage-estimatifs.ts GET /:id/csv": EXPORT,
  "routes/sandbox-chiffrage-estimatifs.ts POST /comparer": "projet de l'adresse, relu sous verrou",
  "routes/sandbox-chiffrage-estimatifs.ts DELETE /:id": "projet de l'adresse, relu sous verrou",
};
/** Fichiers qui lisent un nom de projet en base et le servent par une garde qui contrôle la réponse, ou à son propriétaire. */
const NOMS: Readonly<Record<string, string>> = {
  "lib/journal.ts": "servi sous /notifications, /admin et /auth",
  "lib/mandate-invitations-db.ts": "servi sous /organizations et au propriétaire",
  "lib/project-invitations-db.ts": "servi sous /notifications et /auth",
  "lib/reviews-core.ts": "servi sous /reviews",
  "lib/reviews-recipient.ts": "servi sous /reviews",
  "routes/auth.ts": "servi sous /auth",
  "routes/history.ts": "servi sous /projects/history",
  "routes/notifications.ts": "servi sous /notifications",
  "routes/organizations.ts": "servi sous /organizations",
  "routes/admin/index.ts": "servi sous /admin",
};
const OU = "apps/api/src/lib/position-lectures.test.ts";
const EXIGE = /"export"|\bsourceExportable\(|\bcontexteFusion\(/, CONTROLE = /\b(nomSansPosition|identiteDeProjet|identitesDeProjets)\(/;

describe("lecture d'un autre projet", () => {
  const { autres, noms } = releverLectures(fileURLToPath(new URL("../", import.meta.url)));

  it("chaque lecture exige l'export de la source, ou dit pourquoi rien n'en sort", () => {
    const lues = new Set(autres.map((l) => l.ou));
    expect(autres.filter((l) => !LECTURES[l.ou]).map((l) => `« ${l.ou} » lit le projet « ${l.projet} » : exiger l'export de cette source, puis l'ajouter dans ${OU}, LECTURES`)).toEqual([]);
    expect(autres.filter((l) => LECTURES[l.ou] === EXPORT && !EXIGE.test(l.corps)).map((l) => `« ${l.ou} » n'exige plus l'export de la source`)).toEqual([]);
    expect(Object.keys(LECTURES).filter((l) => !lues.has(l)).map((l) => `à retirer de ${OU}, LECTURES : ${l}`)).toEqual([]);
  });

  it("chaque nom de projet lu en base est contrôlé, sur place ou par la garde de sa réponse", () => {
    expect([...noms].filter(([f, texte]) => !CONTROLE.test(texte) && !NOMS[f]).map(([f]) => `${f} : passer le nom par nomDeProjetPour, ou le déclarer dans ${OU}, NOMS`)).toEqual([]);
    expect(Object.keys(NOMS).filter((f) => !noms.has(f))).toEqual([]);
  });
});

describe("requête d'un projet : contenu d'un autre projet du même compte", () => {
  const executeur = (role: string, canExport: boolean) => {
    const q = { from: () => q, leftJoin: () => q, where: () => q, limit: async () => [{ project: { id: "autre" }, role, canExport, canApprove: false, canPublish: false, portees: [] }] };
    return { select: vi.fn(() => q) } as unknown as Parameters<typeof loadProjectAccess>[2];
  };
  const lire = (role: string, canExport: boolean, projet = "autre", compte = "u", usage?: "existence") =>
    requeteDeProjet.run({ projet: "mien", compte: "u" }, () => loadProjectAccess(projet, compte, executeur(role, canExport), usage));

  it("un lecteur sans export ne l'ouvre pas ; avec l'export, éditeur ou propriétaire, oui", async () => {
    expect(await lire("lecteur", false)).toBeNull();
    expect(await lire("lecteur", true)).not.toBeNull();
    expect(await lire("editeur", false)).not.toBeNull();
    expect(await lire("proprietaire", false)).not.toBeNull();
  });

  it("le projet de l'adresse, le droit d'un autre compte et la seule existence restent lisibles", async () => {
    expect(await lire("lecteur", false, "mien")).not.toBeNull();
    expect(await lire("lecteur", false, "autre", "v")).not.toBeNull();
    expect(await lire("lecteur", false, "autre", "u", "existence")).not.toBeNull();
    expect(await loadProjectAccess("autre", "u", executeur("lecteur", false))).not.toBeNull();
  });
});
