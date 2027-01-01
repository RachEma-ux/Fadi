/**
 * Recette « Étude occupée » : une écriture longue tient le verrou du projet (gros import) — sans navigateur.
 * Le verrou est tenu pour de vrai par une connexion à part, dans la base **locale et jetable** de la recette.
 * - quatorze écritures simultanées sur ce projet, par des routes différentes : aucune erreur 500, chacune répond
 *   « étude occupée » (503, à refaire) et n'écrit rien ;
 * - pendant ce temps, un commentaire du même projet s'enregistre, une variante se copie (elle lit une photographie de
 *   l'étude, sans prendre le verrou) et un autre compte lit ses projets ;
 * - le verrou rendu, les mêmes demandes passent.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… node apps/web/e2e/atelier-verrou-concurrence.mjs
 */
import pg from "pg";
import { inscrire } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const dbUrl = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Client HTTP d'un compte, avec sa session. */
async function compte(nom) {
  let cookie = "";
  const call = async (method, chemin, corps) => {
    const debut = performance.now();
    const r = await fetch(`${BASE}${chemin}`, { method, headers: { origin: BASE, ...(corps === undefined ? {} : { "Content-Type": "application/json" }), ...(cookie ? { cookie } : {}) }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const pose = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    if (pose) cookie = pose;
    return { status: r.status, body: await r.json().catch(() => null), ms: Math.round(performance.now() - debut) };
  };
  const r = await inscrire(call, { email: `verrou-${nom}-${Date.now()}@example.com`, password: "verrou-concurrence-123" });
  if (r.status !== 201) throw new Error(`inscription : ${r.status} ${JSON.stringify(r.body)}`);
  return call;
}

const base = new pg.Client({ connectionString: dbUrl });
await base.connect();
try {
  const a = await compte("a"), b = await compte("b");
  const projet = (await a("POST", "/projects", { code: "P.V", name: "Verrou" })).body.id, p = `/projects/${projet}`;
  await b("POST", "/projects", { code: "P.B", name: "Ailleurs" });
  const niveau = (requestId, baseRevision, id, elevation) => ({ requestId, baseRevision, contract: "atelier-commands/3", label: "Niveau", commands: [{ type: "niveau.creer", params: { id, nom: id.toUpperCase(), elevation, hauteur: 3 } }] });
  const depart = await a("POST", `${p}/atelier/commands`, niveau("depart", 0, "rdc", 0));
  check("l'étude a un niveau avant l'essai", depart.status === 200, String(depart.status));

  const ecritures = [
    ["Atelier, commandes", "POST", `${p}/atelier/commands`, niveau("verrou-1", 1, "etage", 3)],
    ["Atelier, version", "POST", `${p}/atelier/versions`, { nom: "Occupée" }],
    ["Étape 1", "PATCH", `${p}/steps/1`, { fields: {} }],
    ["Verrou d'édition", "PUT", `${p}/lock`],
    ["Clôture du projet", "PUT", `${p}/participants/closure`, { closed: true }],
    // Cette route traduit toute erreur de règle en 422 : le verrou n'en est pas une.
    ["Programme, ligne", "PATCH", `${p}/programme/case/spaces/absente`, { quantity: 2 }],
  ];
  while (ecritures.length < 14) ecritures.push(["Étape 2", "PATCH", `${p}/steps/2`, { fields: {} }]);

  await base.query("BEGIN");
  await base.query("SELECT 1 FROM projects WHERE id = $1 FOR NO KEY UPDATE", [projet]);
  const commentaire = await a("POST", `${p}/collaboration/comments`, { body: "Pendant l'import" });
  check("verrou tenu : un commentaire du projet s'enregistre sans attendre", commentaire.status === 201 && commentaire.ms < 2000, `${commentaire.status} en ${commentaire.ms} ms`);
  const variante = await a("POST", `${p}/atelier/variantes`, { nom: "Pendant l'écriture" });
  check("verrou tenu : une variante se copie sans attendre", variante.status === 201 && variante.ms < 5000, `${variante.status} en ${variante.ms} ms`);
  const envois = Promise.all(ecritures.map(async ([nom, ...e]) => ({ nom, ...(await a(...e)) })));
  await new Promise((f) => setTimeout(f, 500));
  const autre = await b("GET", "/projects");
  const occupees = await envois;
  check("un autre compte lit ses projets pendant ce temps", autre.status === 200 && autre.body.length > 0, `${autre.status} en ${autre.ms} ms`);
  for (const nom of new Set(ecritures.map((e) => e[0]))) {
    const r = occupees.filter((x) => x.nom === nom);
    check(`${nom} : « étude occupée », jamais une panne`, r.every((x) => x.status === 503 && x.body?.error === "etude_occupee"), r.map((x) => `${x.status} en ${x.ms} ms`).join(", "));
  }
  check("aucune attente sans fin : 30 s au plus", occupees.every((x) => x.ms < 30_000), `${Math.max(...occupees.map((x) => x.ms))} ms au plus`);
  await base.query("ROLLBACK");

  const etat = (await base.query("SELECT model_revision AS r, closed_at AS c, editing_lock AS l, (SELECT count(*)::int FROM atelier_versions v WHERE v.project_id = p.id) AS v FROM projects p WHERE id = $1", [projet])).rows[0];
  check("rien n'a été écrit par les demandes refusées", etat.r === 1 && etat.c === null && etat.l === null && etat.v === 0, JSON.stringify(etat));
  const suite = [];
  for (const [nom, ...e] of ecritures.slice(0, 5)) suite.push(`${nom} ${(await a(...e)).status}`);
  check("verrou rendu : les mêmes demandes passent", suite.every((s) => / 20\d$/.test(s)), suite.join(", "));
} finally {
  await base.end();
}
console.log(echecs ? `\n${echecs} contrôle(s) en échec` : "\nTous les contrôles passent.");
process.exit(echecs ? 1 : 0);
