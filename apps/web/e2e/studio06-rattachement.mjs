// Recette ECO-L08d (Studio 06, onglet Cadrer) : rattachement de l'étude à un projet, lu seulement à la demande, choisi parmi
// les projets modifiables, annoncé définitif, refusé en 422 sans droit d'écriture, puis relu en lecture après réouverture.
// Serveur d'études simulé ; la preuve du serveur réel est dans apps/api/src/routes/analyse-economique-transmissions.test.ts
// et analyse-economique-etudes.test.ts (DB-3 : project_not_accessible, attachment_immutable).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { ouvrirSectionsStudio06 } from "./lib-studio06-sections.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const url = "/studio/analyse-economique";
const captures = process.env.STUDIO06_CAPTURES;
const L = {
  fr: {
    question: "Question étudiée", perimetre: "Périmètre de l’étude", enregistrer: "Enregistrer l’étude", revision: "Enregistrer une révision",
    enregistree: (n) => `Étude enregistrée, révision ${n}`, ouvrir: "Ouvrir", cadrer: "Cadrer",
    rattacher: "Rattacher à un projet", rester: "Rester autonome", projet: "Projet de rattachement", autonome: "Étude autonome, sans projet",
    avis: (p) => `À l’enregistrement, l’étude sera rattachée au projet ${p}. Ce rattachement ne pourra plus changer.`,
    refus: "Le projet choisi n’est pas modifiable par ce compte : l’étude n’est pas rattachée. Choisissez un autre projet ou restez autonome.",
    rattachee: "Projet R-01, Maison de recette", definitif: (n) => `Rattachement définitif, enregistré à la révision ${n}.`,
  },
  en: {
    question: "Question studied", perimetre: "Study scope", enregistrer: "Save study", revision: "Save a revision",
    enregistree: (n) => `Saved study, revision ${n}`, ouvrir: "Open", cadrer: "Scope",
    rattacher: "Attach to a project", rester: "Stay standalone", projet: "Project to attach to", autonome: "Standalone study, no project",
    avis: (p) => `On saving, the study will be attached to project ${p}. This attachment can no longer change.`,
    refus: "The chosen project cannot be edited by this account: the study is not attached. Choose another project or stay standalone.",
    rattachee: "Project R-01, Maison de recette", definitif: (n) => `Permanent attachment, saved at revision ${n}.`,
  },
};

async function capturer(page, nom) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: true });
}

// Projets fictifs du compte de recette : R-02 est modifiable selon la liste mais refusé par le serveur (droit retiré entre-temps).
const PROJETS = [
  { id: "r01", code: "R-01", name: "Maison de recette", role: "proprietaire" },
  { id: "r02", code: "R-02", name: "Immeuble de recette", role: "editeur" },
  { id: "r03", code: "R-03", name: "Projet lu seulement", role: "lecteur" },
];

const projetDe = (etude) => {
  const p = etude.rattachement.type === "projet" ? PROJETS.find((q) => q.id === etude.rattachement.projectId) : null;
  return p ? { id: p.id, code: p.code, nom: p.name } : null;
};

async function intercepter(context, appels, etat) {
  await context.route("**/*", async (route) => {
    const requete = route.request();
    const u = new URL(requete.url());
    if (u.origin !== base.origin) return route.abort();
    const { pathname } = u;
    const methode = requete.method();
    if (methode === "GET" && ((requete.isNavigationRequest() && /^\/studio(?:\/|$)/.test(pathname)) ||
      (/^(?:script|stylesheet|font|image|media|manifest)$/.test(requete.resourceType()) &&
        (/^\/(?:assets|polices|images|icons)\//.test(pathname) || /^\/[^/]+\.(?:ico|svg|png|webmanifest)$/.test(pathname))))) {
      return route.continue();
    }
    appels.push({ methode, pathname });
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    if (pathname === "/auth/me") return json({ id: "compte-recette-eco-l08d", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === "/projects" && methode === "GET") return json(PROJETS);
    const p = /^\/projects\/([^/]+)$/.exec(pathname);
    if (p && methode === "GET") { const x = PROJETS.find((q) => q.id === p[1]); return x ? json(x) : json({ error: "not_found" }, 404); }
    if (pathname === "/studio06/api/etudes/donnees-retenues") return json({ donnees: [] });
    if (pathname === "/studio06/api/etudes" && methode === "GET") {
      return json({ etudes: etat.versions.length ? [{ id: "1", revision: etat.versions.length, question: etat.versions.at(-1).question, enregistre_le: "2026-12-21T14:00:00Z" }] : [] });
    }
    const ecrire = (corps) => {
      const r = corps.etude.rattachement;
      const actuel = etat.versions.at(-1)?.rattachement;
      if (r.type === "projet" && r.projectId === "r02") return json({ error: "project_not_accessible", message: "Le projet de rattachement n’est pas modifiable par ce compte." }, 422);
      if (actuel?.type === "projet" && (r.type !== "projet" || r.projectId !== actuel.projectId)) return json({ error: "attachment_immutable", message: "Une étude rattachée à un projet le reste." }, 422);
      etat.versions.push({ ...corps.etude, responsable: "compte-recette-eco-l08d" });
      etat.ecrits.push(corps.etude);
      return json({ id: "1", revision: etat.versions.length }, etat.versions.length === 1 ? 201 : 200);
    };
    if (pathname === "/studio06/api/etudes" && methode === "POST") return ecrire(requete.postDataJSON());
    const v = /^\/studio06\/api\/etudes\/1\/versions\/(\d+)$/.exec(pathname);
    if (v && methode === "GET") return json({ id: "1", revision: Number(v[1]), etude: etat.versions[Number(v[1]) - 1] });
    if (pathname === "/studio06/api/etudes/1" && methode === "GET") {
      return json({ id: "1", revision: etat.versions.length, tete: etat.versions.length, enregistreLe: "2026-12-21T14:00:00Z", etude: etat.versions.at(-1),
        revisions: etat.versions.map((_, i) => ({ revision: i + 1, enregistre_le: "2026-12-21T14:00:00Z" })).reverse(), sources: [],
        // Projet de rattachement relu par le serveur avec l'étude (code et nom), comme la route réelle (L08c).
        projet: projetDe(etat.versions.at(-1)) });
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "PUT") {
      const corps = requete.postDataJSON();
      if (corps.expectedRevision !== etat.versions.length) return json({ error: "revision_conflict", message: "Conflit.", revision: etat.versions.length }, 409);
      return ecrire(corps);
    }
    return json({ error: "not_found" }, 404);
  });
}

async function verifier(page, appels, etat, langue) {
  const T = L[langue];
  const largeur = page.viewportSize().width;
  const projetsLus = () => appels.filter((a) => /^\/projects(?:\/|$)/.test(a.pathname));
  await page.goto(new URL(url, base).href);
  const bloc = page.locator("[data-studio-cadre-etude]");
  await bloc.locator('[data-studio-rattachement="autonome"]').waitFor();
  await bloc.getByText(T.autonome, { exact: true }).waitFor();
  await bloc.getByLabel(T.question, { exact: true }).fill("Chiffrer la variante de recette");
  await bloc.getByLabel(T.perimetre, { exact: true }).fill("Investissement initial");
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.getByText(T.enregistree(1), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).rattachement, { type: "autonome" });
  // ECO-A01 : aucun projet n'est lu tant que l'utilisateur ne le demande pas.
  assert.deepEqual(projetsLus(), []);
  await capturer(page, `eco-l08d-rattachement-autonome-${langue}-${largeur}`);

  // Choix : seuls les projets modifiables sont proposés ; l'avis annonce un rattachement définitif.
  await bloc.getByRole("button", { name: T.rattacher, exact: true }).click();
  const liste = bloc.getByLabel(T.projet, { exact: true });
  await liste.locator("option", { hasText: "R-01, Maison de recette" }).waitFor({ state: "attached" });
  assert.deepEqual(await liste.locator("option").allInnerTexts(), [langue === "fr" ? "Choisir un projet" : "Choose a project", "R-01, Maison de recette", "R-02, Immeuble de recette"]);
  assert.deepEqual(projetsLus().map((a) => a.pathname), ["/projects"]);
  await liste.selectOption("r02");
  await bloc.getByText(T.avis("R-02, Immeuble de recette"), { exact: true }).waitFor();

  // Refus 422 project_not_accessible : alerte dans le bloc, aucune révision écrite.
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await bloc.getByRole("alert").filter({ hasText: T.refus }).waitFor();
  assert.equal(etat.versions.length, 1);
  await capturer(page, `eco-l08d-rattachement-refus-${langue}-${largeur}`);

  // Un autre projet efface le refus ; « Rester autonome » ramène l'état initial sans requête.
  await liste.selectOption("r01");
  await bloc.getByText(T.avis("R-01, Maison de recette"), { exact: true }).waitFor();
  assert.equal(await bloc.getByRole("alert").count(), 0);
  await capturer(page, `eco-l08d-rattachement-choix-${langue}-${largeur}`);
  await bloc.getByRole("button", { name: T.rester, exact: true }).click();
  await bloc.locator('[data-studio-rattachement="autonome"]').waitFor();
  await bloc.getByRole("button", { name: T.rattacher, exact: true }).click();
  await liste.selectOption("r01");

  // Rattachement enregistré : relu en lecture « Projet code, nom » avec la révision où il a été enregistré.
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(2), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).rattachement, { type: "projet", projectId: "r01" });
  await bloc.getByText(T.rattachee, { exact: true }).waitFor();
  await bloc.getByText(T.definitif(2), { exact: true }).waitFor();
  assert.equal(await bloc.locator("[data-studio-rattachement-proposer], [data-studio-rattachement-projet]").count(), 0);
  await capturer(page, `eco-l08d-rattachement-rattachee-${langue}-${largeur}`);

  // Révision suivante et réouverture après rechargement : le rattachement reste celui de la révision 2.
  await bloc.getByLabel(T.perimetre, { exact: true }).fill("Investissement initial et exploitation");
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(3), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).rattachement, { type: "projet", projectId: "r01" });
  await page.reload();
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.getByText(T.enregistree(3), { exact: true }).waitFor();
  await bloc.getByText(T.rattachee, { exact: true }).waitFor();
  await bloc.getByText(T.definitif(2), { exact: true }).waitFor();
}

for (const [langue, width] of [["fr", 1280], ["en", 390]]) {
  const locale = langue === "fr" ? "fr-CH" : "en-GB";
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const contexte = await navigateur.newContext({
      viewport: { width, height: 900 }, locale, timezoneId: "Europe/Zurich", serviceWorkers: "block",
      storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: [{ name: "fadi.langue", value: langue }] }] },
    });
    // Sections pliables : ouvertes avant d'agir (lib-studio06-sections.mjs).
    await ouvrirSectionsStudio06(contexte);
    const page = await contexte.newPage();
    const appels = [], incidents = [];
    page.on("pageerror", (error) => incidents.push(error.message));
    try {
      const etat = { versions: [], ecrits: [] };
      await intercepter(contexte, appels, etat);
      await verifier(page, appels, etat, langue);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06, rattachement à un projet (à la demande, choix, refus 422, définitif, relu) vérifié (${langue}, ${width} px).`);
  } finally {
    await navigateur.close();
  }
}
