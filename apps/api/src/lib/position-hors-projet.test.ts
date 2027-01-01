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
  "GET /sandbox/presentations": "publications du compte ; dit seulement si l'auteur en montre une dans un projet, sans le nommer",
  "POST /sandbox/presentations/:jeton/audience": "publication du compte ; dit seulement si l'auteur la montre dans un projet, sans le nommer",
  "POST /sandbox/presentations/:jeton/abords": "publication du compte ; dit seulement si l'auteur la montre dans un projet, sans le nommer",
  "POST /examples/:exampleId/import": "crée un projet du compte, dont il devient propriétaire",
  "GET /preferences/notifications": controle("code name", "identitesDeProjets"),
  "PUT /preferences/notifications": controle("code name", "identitesDeProjets"),
  "PUT /preferences/notifications/projets/:projectId": controle("code name", "identitesDeProjets"),
  "GET /studio/api/planches/mises-a-jour": "ne rend que les fiches des Planches du compte",
  "POST /studio/api/planches/:id/mise-a-jour/apercu": EXPORT,
  "POST /studio/api/planches/:id/mise-a-jour": EXPORT,
  "PUT /studio05/api/studies/:id": "rend le numéro de l'étude et sa révision ; le document d'une limite n'est lu qu'avec le droit d'export",
  "GET /studio05/api/studies/:id": "étude du compte ; le document d'une limite n'est nommé qu'avec le droit d'export",
  "GET /studio05/api/studies/:id/versions/:revision": "étude du compte ; le document d'une limite n'est nommé qu'avec le droit d'export",
  "GET /studio05/api/studies/:id/versions/:revision/export": "étude du compte ; le document d'une limite n'est nommé qu'avec le droit d'export",
  "GET /studio05/api/studies/:id/versions/:revision/limite-emprise": "étude du compte ; les fichiers du projet ne sont nommés qu'avec le droit d'export",
  "GET /studio05/api/studies/:id/rattachement": controle("projetCode projetNom", "identiteDeProjet"),
  "PUT /studio05/api/studies/:id/rattachement": "rend l'identifiant reçu",
  "POST /studio05/api/studies/:id/publications": "étude du compte, composée de ses propres données GeoData",
  "GET /studio05/api/studies/:id/publications": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid": "étude du compte ; le document d'une limite n'est nommé qu'avec le droit d'export",
  "DELETE /studio05/api/studies/:id/publications/:pid/forme": "étude du compte : rend la seule date du retrait",
  "POST /studio05/api/studies/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/transmissions": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/transmissions/:did/k5": "étude du compte",
  "GET /studio05/api/studies/:id/publications/:pid/envois": "étude du compte : mesures publiées et études économiques du même compte, sans nom de projet ni position",
  "POST /studio05/api/studies/:id/publications/:pid/envois": "rend le reçu de l'envoi : numéros, date et empreinte",
  "GET /studio05/api/studies/:id/publications/:pid/remises": "étude du compte : ses Planches, et les noms des dessins et des dossiers du projet qu'il peut modifier",
  "POST /studio05/api/studies/:id/publications/:pid/remises": "rend le reçu : numéros, dates et nom du destinataire, que ce compte peut modifier",
  "GET /sandbox/planches/:id/etudes-recues": "étude du compte dans sa propre Planche : son nom et sa question, tant qu'il a accès au projet",
  "GET /sandbox/planches/:id/etudes-recues/:remise/contours": "étude du compte dans sa propre Planche : contours de ses variantes en mètres du dessin, sans coordonnée",
  "POST /studio05/api/studies/:id/remises/:rid/retrait": "rend l'identifiant et la date du retrait",
  "POST /studio05/api/studies/:id/scenarios": EXPORT,
  "GET /studio05/api/studies/:id/scenarios": EXPORT,
  "GET /studio05/api/scenarios/sources/:producteur": EXPORT,
  "GET /studio05/api/scenarios/sources/:producteur/:id": EXPORT,
  "GET /studio05/api/scenarios/sources/:producteur/:id/contours": EXPORT,
  "GET /studio05/api/decisions": controle("projetCode projetNom", "identitesDeProjets"),
  "GET /studio05/api/decisions/:did": controle("projetCode projetNom publication conclusions", "identiteDeProjet", "publicationPour"),
  "POST /studio05/api/decisions/:did": "rend l'état de la décision",
  "POST /sandbox/consultations": "Planche du compte ; ses projets décident seulement si sa position peut être incluse, aucun n'est nommé",
  "PUT /sandbox/planches/:id": "les projets du site ne servent qu'à la trace des Planches ; aucun n'est nommé",
  "GET /consultation/api/:jeton": "copie d'une Planche ; ses projets décident seulement si sa position est servie, aucun n'est nommé",
  "GET /consultation/api/:jeton/fuseau-solaire": "heures légales d'une année au lieu de la copie servie ; ses projets décident seulement si elles le sont, aucun n'est nommé",
  "GET /consultation/api/:jeton/textures/:empreinte": "image d'une matière de la copie servie, sans son nom de fichier",
  "GET /consultation/api/:jeton/textures/:empreinte/original": "image d'une matière de la copie servie, sans ses métadonnées",
  "GET /consultation/api/:jeton/textures/:empreinte/derives/:fichier": "image d'une matière de la copie servie, sans ses métadonnées",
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
/** Routes qui rendent un projet entier à son seul propriétaire. */
const A_SON_PROPRIETAIRE = new Set(["POST /examples/:exampleId/import"]);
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
    expect(touchent.filter((r) => !A_SON_PROPRIETAIRE.has(r.route)).flatMap((r) => r.identitesNues.map((x) => `« ${r.route} » lit ${x} : à écrire « AS projet_code » ou « AS projet_nom », puis à servir par identiteDeProjet`))).toEqual([]);
    // Témoin : les routes qui nomment un projet sont bien relevées, chacune avec ses deux champs.
    const nomment = Object.values(ROUTES).filter((d): d is Controle => typeof d === "object" && d.par.some((f) => f.startsWith("identite")));
    expect(nomment).toHaveLength(11);
    for (const { champs } of nomment) expect(champs.includes("projet") || (champs.some((c) => /code$/i.test(c)) && champs.some((c) => /(?:nom|name)$/i.test(c)))).toBe(true);
  });

  it("témoin : des lectures ajoutées à des routes contrôlées sont toutes relevées, chacune avec sa route", () => {
    const AJOUTS: readonly (readonly [string, string, string])[] = [
      ["revision: d.revision, empreinte: d.empreinte, creeLe", "ligne: d, revision: d.revision, empreinte: d.empreinte, creeLe", "GET /studio06/api/decisions"],
      ["projetNom: identite.nom, creeLe: d.cree_le,", 'projetNom: identite.nom, brut: d["projet_code"], creeLe: d.cree_le,', "GET /studio06/api/decisions/:did"],
      ["SELECT pr.id, pr.code AS projet_code,", "SELECT pr.id, row_to_json(pr) AS x, pr.code AS projet_code,", "GET /studio06/api/etudes/:id/publications/:pid/transmissions"],
      ["pr.name AS projet_nom FROM studio06_etudes e JOIN projects pr", `pr.name AS projet_nom, pr.\${"co" + "de"} AS c FROM studio06_etudes e JOIN projects pr`, "GET /studio06/api/etudes/:id/publications/:pid/transmissions"],
      ["p.name AS projet_nom\n      FROM", 'p.name AS projet_nom, q.code AS c\n      FROM "projects" q,', "GET /studio06/api/etudes/:id"],
    ];
    const poses = new Set<string>();
    const essai = releverRoutesHorsProjet(fileURLToPath(new URL("../../", import.meta.url)), GARDES, (f, t) => (/\/routes\/analyse-economique-(?:transmissions|etudes)\.ts$/.test(f)
      ? AJOUTS.reduce((x, [avant, apres]) => (x.includes(avant) ? (poses.add(avant), x.replace(avant, apres)) : x), t) : t));
    expect(poses.size).toBe(AJOUTS.length);
    const nues = new Map(essai.touchent.map((r) => [r.route, r.identitesNues]));
    for (const [, , route] of AJOUTS) expect(nues.get(route), route).not.toEqual([]);
  });

  it.each([
    ["SELECT p.code AS projet_code, p.name AS projet_nom FROM projects p", 0], ["SELECT d.code, x.name FROM decisions d JOIN projects p ON p.id = d.projet_id", 0],
    ["SELECT p.code FROM projects p", 1], ["SELECT d.*, pr.code AS code_projet, pr.name AS projet_nom FROM d LEFT JOIN projects pr ON pr.id = d.p", 1],
    ["SELECT code, name FROM projects WHERE id = $1", 2], ["SELECT pr.* FROM projects AS pr", 1], ["SELECT projects.name FROM projects", 1],
    ["SELECT row_to_json(pr) AS x FROM d JOIN projects pr ON pr.id = d.p", 1], ["SELECT (pr).id FROM projects pr", 1], ["SELECT pr FROM projects pr", 1],
    ["SELECT pr.code AS c FROM \"projects\" pr", 1], ["SELECT \"pr\".\"code\" FROM d, \"public\".\"projects\" \"pr\"", 1], ["SELECT p.id FROM projects p WHERE p.id = $1", 0],
    ["SELECT x FROM (TABLE projects) x", 1], ["SELECT q.code FROM d JOIN/**/projects q ON true", 1], ["SELECT p.code FROM projects --x\n p", 1], ["SELECT pr . code FROM projects pr", 1],
    ["SELECT q.c FROM projects AS q(i, o, c)", 1], ["SELECT pr.\u25a1 FROM projects pr", 1], ["SELECT q.code AS c FROM \u25a1 q", 1], ["SELECT \u25a1 FROM projects p", 1], ["SELECT P.CODE FROM projects p", 1],
    ["SELECT p.code AS projet_code -- p.code\n FROM projects p", 0], ["SELECT p.code\tAS projet_code FROM projects p WHERE \u25a1", 0],
    ["SELECT q.id FROM d JOIN projects* q ON true", 1], ["SELECT x.projet_code AS c FROM (SELECT p.code AS projet_code FROM projects p) x", 1],
    ["WITH w(i, c) AS (SELECT p.id, p.code AS projet_code FROM projects p) SELECT w.c FROM w", 1], ["UPDATE projects SET status = 'x' WHERE id = $1 RETURNING code", 1], ["DELETE FROM projects WHERE id = $1 RETURNING name", 1],
    ["SELECT q.code FROM U&\"proj\\0065cts\" q", 1], ["SELECT p.site_observations FROM projects p", 1], ["UPDATE projects SET status = 'x' WHERE id = $1", 0],
    ["SELECT e.id, name FROM e JOIN projects pr ON pr.id = e.p", 1], ["SELECT E'\\'' UNION SELECT code FROM projects q --'", 1],
  ])("lecture SQL %s : %i lecture nue", (sql, nues) => { expect(identitesSql(sql).length > 0).toBe(nues > 0); });

  it("un aperçu et son application demandent le même droit", () => {
    const paires = touchent.flatMap((r) => { const suite = lues.get(r.route.replace(/\/(?:apercu|preview)$/, "")); return suite && suite !== r ? [[r.route, suite.route] as const] : []; });
    expect(paires.length).toBeGreaterThan(0);
    expect(paires.filter(([a, b]) => ROUTES[a] !== ROUTES[b])).toEqual([]);
  });
}, 60_000);
