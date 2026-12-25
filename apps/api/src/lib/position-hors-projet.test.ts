/**
 * Routes servies hors de `/projects/:projectId` qui touchent à un projet : la garde des routes du projet ne relit pas leurs
 * réponses. Chacune est relevée dans le code ; une nouvelle échoue ici avec son nom tant qu'elle n'exige pas le droit
 * d'export, ne contrôle pas ce qu'elle rend, ou ne dit pas pourquoi rien du projet ne sort.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { identitesSql, releverRoutesHorsProjet } from "../testing/routes-hors-projet.js";

/** Préfixes dont une garde relit toutes les réponses (`app.ts`, `routes/projects.ts`). */
const GARDES = ["/projects", "/auth", "/admin", "/notifications", "/reviews", "/com", "/organizations"];
const EXPORT = "export";
/** Réponse contrôlée : fonctions qui relisent ce qui vient du projet, et champs de la réponse qu'elles couvrent. */
interface Controle { readonly par: readonly string[]; readonly champs: readonly string[] }
const controle = (champs: string, ...par: string[]): Controle => ({ par, champs: champs.split(" ") });
/** `EXPORT` : le droit d'export est exigé avant de lire. Une phrase : pourquoi rien du projet ne sort. */
const ROUTES: Readonly<Record<string, string | Controle>> = {
  "POST /mcp/studio": controle("*", "pourCompte"),
  "POST /examples/:exampleId/import": "crée un projet du compte, dont il devient propriétaire",
  "GET /preferences/notifications": controle("code name", "identitesDeProjets"),
  "PUT /preferences/notifications": controle("code name", "identitesDeProjets"),
  "PUT /preferences/notifications/projets/:projectId": controle("code name", "identitesDeProjets"),
  "GET /studio/api/planches/mises-a-jour": "ne rend que les fiches des Planches du compte",
  "POST /studio/api/planches/:id/mise-a-jour/apercu": EXPORT,
  "POST /studio/api/planches/:id/mise-a-jour": EXPORT,
  "PUT /studio05/api/studies/:id": "rend le numéro de l'étude et sa révision ; le document d'une limite n'est lu qu'avec le droit d'export",
  "GET /studio05/api/studies/:id/versions/:revision/limite-emprise": "étude du compte ; les fichiers du projet ne sont nommés qu'avec le droit d'export",
  "GET /studio05/api/studies/:id/rattachement": controle("projetCode projetNom", "identiteDeProjet"),
  "PUT /studio05/api/studies/:id/rattachement": "rend l'identifiant reçu",
  "POST /studio05/api/studies/:id/publications": "étude du compte, composée de ses propres données GeoData",
  "GET /studio05/api/studies/:id/publications": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid": "étude du compte",
  "POST /studio05/api/studies/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/transmissions/:did/k5": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/envois": "étude du compte : mesures publiées et études économiques du même compte, sans nom de projet ni position",
  "POST /studio05/api/studies/:id/publications/:pid/envois": "rend le reçu de l'envoi : numéros, date et empreinte",
  "GET /studio05/api/studies/:id/publications/:pid/remises": "étude du compte : ses Planches, et les noms des dessins du projet qu'il peut modifier",
  "POST /studio05/api/studies/:id/publications/:pid/remises": "rend le reçu : numéros, dates et nom du destinataire, que ce compte peut modifier",
  "GET /sandbox/planches/:id/etudes-recues": "étude du compte dans sa propre Planche : son nom et sa question, tant qu'il a accès au projet",
  "POST /studio05/api/studies/:id/remises/:rid/retrait": "rend l'identifiant et la date du retrait",
  "POST /studio05/api/studies/:id/scenarios": EXPORT,
  "GET /studio05/api/studies/:id/scenarios": EXPORT,
  "GET /studio05/api/scenarios/sources/:producteur": EXPORT,
  "GET /studio05/api/scenarios/sources/:producteur/:id": EXPORT,
  "GET /studio05/api/decisions": controle("projetCode projetNom", "identitesDeProjets"),
  "GET /studio05/api/decisions/:did": controle("projetCode projetNom publication conclusions", "identiteDeProjet", "publicationPour"),
  "POST /studio05/api/decisions/:did": "rend l'état de la décision",
  "POST /studio05/api/decisions/:did/limite": "rend l'identifiant de la décision",
  "GET /studio06/api/etudes": "études du compte, projet désigné par son identifiant",
  "POST /studio06/api/etudes": "étude du compte",
  "GET /studio06/api/etudes/:id": controle("projet", "identiteDeProjet"),
  "GET /studio06/api/etudes/:id/versions/:revision": controle("projet", "identiteDeProjet"),
  "PUT /studio06/api/etudes/:id": "étude du compte",
  "POST /studio06/api/etudes/:id/versions/:revision/repartir": "rend le numéro de l'étude et ses révisions",
  "GET /studio06/api/etudes/:id/mesures-recues": "étude du compte : mesures publiées par ses études de site, sans nom de projet ni position",
  "POST /studio06/api/etudes/:id/archive": "étude du compte",
  "POST /studio06/api/etudes/:id/publications": "étude du compte",
  "GET /studio06/api/etudes/:id/publications": "étude du compte",
  "GET /studio06/api/etudes/:id/publications/:pid": "étude du compte",
  "POST /studio06/api/etudes/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio06/api/etudes/:id/publications/:pid/transmissions": controle("projet", "identiteDeProjet"),
  "GET /studio06/api/etudes/:id/publications/:pid/transmissions/:did/k5": "étude du compte",
  "GET /studio06/api/decisions": controle("projetCode projetNom", "identitesDeProjets"),
  "GET /studio06/api/decisions/:did": controle("projetCode projetNom publication conclusions", "identiteDeProjet", "publicationPour"),
  "POST /studio06/api/decisions/:did": "rend l'état de la décision",
};
const OU = "apps/api/src/lib/position-hors-projet.test.ts, ROUTES";
const PREUVES_EXPORT = ["exigerExport", "can_export"];

describe("routes hors d'un projet qui touchent à un projet", () => {
  const { toutes, touchent } = releverRoutesHorsProjet(fileURLToPath(new URL("../../", import.meta.url)), GARDES);
  const lues = new Map(touchent.map((r) => [r.route, r]));

  it("chacune exige l'export, contrôle ce qu'elle rend, ou dit pourquoi rien n'en sort", () => {
    expect(toutes).toBeGreaterThan(300);
    expect(touchent.filter((r) => !ROUTES[r.route]).map((r) => `« ${r.route} » (${r.fichier}, par ${r.par}) : à garder, puis à ajouter dans ${OU}`)).toEqual([]);
    expect(Object.keys(ROUTES).filter((r) => !lues.has(r)).map((r) => `à retirer de ${OU} : ${r}`)).toEqual([]);
  });

  it("ce qui est déclaré est tenu par le code de la route", () => {
    expect(touchent.flatMap((r) => {
      const d = ROUTES[r.route];
      if (d === EXPORT) return PREUVES_EXPORT.some((f) => r.fonctions.has(f)) ? [] : [`« ${r.route} » n'exige plus l'export`];
      if (typeof d !== "object") return [];
      return [...d.par.filter((f) => !r.fonctions.has(f)).map((f) => `« ${r.route} » n'appelle plus ${f}`),
        ...d.champs.filter((c) => c !== "*" && !r.champs.has(c)).map((c) => `« ${r.route} » ne sert plus « ${c} » : à retirer de ${OU}`)];
    })).toEqual([]);
  });

  it("un code ou un nom de projet ne sort que par identiteDeProjet, les deux ensemble", () => {
    expect(touchent.flatMap((r) => r.identitesNues.map((x) => `« ${r.route} » lit ${x} : à écrire « AS projet_code » ou « AS projet_nom », puis à servir par identiteDeProjet`))).toEqual([]);
    // Témoin : les routes qui nomment un projet sont bien relevées, chacune avec ses deux champs.
    const nomment = Object.values(ROUTES).filter((d): d is Controle => typeof d === "object" && d.par.some((f) => f.startsWith("identite")));
    expect(nomment).toHaveLength(11);
    for (const { champs } of nomment) expect(champs.includes("projet") || (champs.some((c) => /code$/i.test(c)) && champs.some((c) => /(?:nom|name)$/i.test(c)))).toBe(true);
  });

  it.each([
    ["SELECT p.code AS projet_code, p.name AS projet_nom FROM projects p", 0], ["SELECT d.code, x.name FROM decisions d JOIN projects p ON p.id = d.projet_id", 0],
    ["SELECT p.code FROM projects p", 1], ["SELECT d.*, pr.code AS code_projet, pr.name AS projet_nom FROM d LEFT JOIN projects pr ON pr.id = d.p", 1],
    ["SELECT code, name FROM projects WHERE id = $1", 2], ["SELECT pr.* FROM projects AS pr", 1], ["SELECT projects.name FROM projects", 1],
  ])("lecture SQL %s : %i lecture nue", (sql, nues) => { expect(identitesSql(sql)).toHaveLength(nues); });

  it("un aperçu et son application demandent le même droit", () => {
    const paires = touchent.flatMap((r) => { const suite = lues.get(r.route.replace(/\/(?:apercu|preview)$/, "")); return suite && suite !== r ? [[r.route, suite.route] as const] : []; });
    expect(paires.length).toBeGreaterThan(0);
    expect(paires.filter(([a, b]) => ROUTES[a] !== ROUTES[b])).toEqual([]);
  });
}, 60_000);
