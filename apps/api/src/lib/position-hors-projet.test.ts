/**
 * Routes servies hors de `/projects/:projectId` qui touchent à un projet : la garde des routes du projet ne relit pas leurs
 * réponses. Chacune est relevée dans le code ; une nouvelle échoue ici avec son nom tant qu'elle n'exige pas le droit
 * d'export, ne contrôle pas ce qu'elle rend, ou ne dit pas pourquoi rien du projet ne sort.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { releverRoutesHorsProjet } from "../testing/routes-hors-projet.js";

/** Préfixes dont une garde relit toutes les réponses (`app.ts`, `routes/projects.ts`). */
const GARDES = ["/projects", "/auth", "/admin", "/notifications", "/reviews", "/com", "/organizations"];
const EXPORT = "export", CONTROLE = "contrôle";
/** `EXPORT` : le droit d'export est exigé avant de lire. `CONTROLE` : ce qui vient du projet est contrôlé avant l'envoi. */
const ROUTES: Readonly<Record<string, string>> = {
  "POST /mcp/studio": CONTROLE,
  "POST /examples/:exampleId/import": "crée un projet du compte, dont il devient propriétaire",
  "GET /preferences/notifications": CONTROLE,
  "PUT /preferences/notifications": CONTROLE,
  "PUT /preferences/notifications/projets/:projectId": CONTROLE,
  "GET /studio/api/planches/mises-a-jour": "ne rend que les fiches des Planches du compte",
  "POST /studio/api/planches/:id/mise-a-jour/apercu": EXPORT,
  "POST /studio/api/planches/:id/mise-a-jour": EXPORT,
  "GET /studio05/api/studies/:id/rattachement": CONTROLE,
  "PUT /studio05/api/studies/:id/rattachement": "rend l'identifiant reçu",
  "POST /studio05/api/studies/:id/publications": "étude du compte, composée de ses propres données GeoData",
  "GET /studio05/api/studies/:id/publications": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid": "étude du compte",
  "POST /studio05/api/studies/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/transmissions/:did/k5": "étude du compte",
  "POST /studio05/api/studies/:id/scenarios": EXPORT,
  "GET /studio05/api/studies/:id/scenarios": EXPORT,
  "GET /studio05/api/scenarios/sources/:producteur": EXPORT,
  "GET /studio05/api/scenarios/sources/:producteur/:id": EXPORT,
  "GET /studio05/api/decisions/:did": CONTROLE,
  "POST /studio05/api/decisions/:did": "rend l'état de la décision",
  "GET /studio06/api/etudes": "études du compte, projet désigné par son identifiant",
  "POST /studio06/api/etudes": "étude du compte",
  "GET /studio06/api/etudes/:id": CONTROLE,
  "GET /studio06/api/etudes/:id/versions/:revision": CONTROLE,
  "PUT /studio06/api/etudes/:id": "étude du compte",
  "POST /studio06/api/etudes/:id/archive": "étude du compte",
  "POST /studio06/api/etudes/:id/publications": "étude du compte",
  "GET /studio06/api/etudes/:id/publications": "étude du compte",
  "GET /studio06/api/etudes/:id/publications/:pid": "étude du compte",
  "POST /studio06/api/etudes/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio06/api/etudes/:id/publications/:pid/transmissions": CONTROLE,
  "GET /studio06/api/etudes/:id/publications/:pid/transmissions/:did/k5": "étude du compte",
  "GET /studio06/api/decisions": CONTROLE,
  "GET /studio06/api/decisions/:did": CONTROLE,
  "POST /studio06/api/decisions/:did": "rend l'état de la décision",
};
const OU = "apps/api/src/lib/position-hors-projet.test.ts, ROUTES";
const PREUVES: Readonly<Record<string, readonly string[]>> = { [EXPORT]: ["exigerExport", "can_export"], [CONTROLE]: ["pourCompte", "publicationPour", "nomDeProjetPour", "nomsDeProjetsPour", "nomSansPosition"] };

describe("routes hors d'un projet qui touchent à un projet", () => {
  const { toutes, touchent } = releverRoutesHorsProjet(fileURLToPath(new URL("../../", import.meta.url)), GARDES);
  const lues = new Map(touchent.map((r) => [r.route, r]));

  it("chacune exige l'export, contrôle ce qu'elle rend, ou dit pourquoi rien n'en sort", () => {
    expect(toutes).toBeGreaterThan(300);
    expect(touchent.filter((r) => !ROUTES[r.route]).map((r) => `« ${r.route} » (${r.fichier}, par ${r.par}) : à garder, puis à ajouter dans ${OU}`)).toEqual([]);
    expect(Object.keys(ROUTES).filter((r) => !lues.has(r)).map((r) => `à retirer de ${OU} : ${r}`)).toEqual([]);
  });

  it("ce qui est déclaré est tenu par le code de la route", () => {
    expect(touchent.filter((r) => { const p = PREUVES[ROUTES[r.route]!]; return p && !p.some((f) => r.fonctions.has(f)); }).map((r) => `« ${r.route} » n'appelle plus ${PREUVES[ROUTES[r.route]!]!.join(" ni ")}`)).toEqual([]);
  });

  it("un aperçu et son application demandent le même droit", () => {
    const paires = touchent.flatMap((r) => { const suite = lues.get(r.route.replace(/\/(?:apercu|preview)$/, "")); return suite && suite !== r ? [[r.route, suite.route] as const] : []; });
    expect(paires.length).toBeGreaterThan(0);
    expect(paires.filter(([a, b]) => ROUTES[a] !== ROUTES[b])).toEqual([]);
  });
}, 60_000);
