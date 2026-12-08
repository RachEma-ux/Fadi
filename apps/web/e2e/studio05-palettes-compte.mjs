// Serveur, base et courriel de recette réels ; deux comptes créés spécialement pour ce parcours.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3001";
const chemin = "/preferences/studio05-palettes";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const contexte = await browser.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
const anonyme = await browser.newContext({ baseURL: base });
const api = contexte.request;
const password = "Correct-horse-battery-858!";
const compte = () => ({ email: "palette-" + randomUUID() + "@example.com", password });
const a = compte(), b = compte();
try {
  assert.equal((await anonyme.request.get(chemin)).status(), 401);
  assert.equal((await inscrireAvecContexte(api, base, a)).status, 201);
  const page = await contexte.newPage();
  const presenter = "/studio/analyse-sites?onglet=presenter";
  await page.goto(presenter);
  const studio = page.locator(".analyse-sites");
  const eau = studio.getByLabel("Eau", { exact: true });
  const nom = "Eau de l’étude A";
  await eau.fill("#112233");
  await studio.getByLabel("Nom de la palette").fill(nom);
  await studio.getByRole("button", { name:"Enregistrer la palette" }).click();
  const appliquer = studio.getByRole("button", { name:"Appliquer " + nom });
  await appliquer.waitFor();
  const lecture = await api.get(chemin);
  assert.match(lecture.headers()["cache-control"], /private.*no-store/);
  const [privee] = (await lecture.json()).palettes;
  assert.equal(privee.couleurs.Eau, "#112233");
  assert.equal((await api.post(chemin, { data: privee })).status(), 200);
  assert.equal((await api.post(chemin, { data: { ...privee, nom:"Autre" } })).status(), 409);
  for (const nomInvalide of [" ", "a".repeat(61)]) {
    assert.equal((await api.post(chemin, { data:{ ...privee, id: randomUUID(), nom:nomInvalide } })).status(), 400);
  }
  const configuration = { schema:"studio05-brouillon/1", cadre:{ nom:"Étude isolée", question:"", territoire:"", phase:"Opportunité", scenario:"A" },
    revision:0, references:[], poids:[35,30,20,15], contraintes:true, mode:"Environnemental", vue:"Perspective",
    couleurs:{ ...privee.couleurs, Eau:"#223344" }, recit:[] };
  const sauvee = await api.post("/studio05/api/studies", { data:{ configuration } });
  assert.equal(sauvee.status(), 201);
  const etude = "/studio05/api/studies/" + (await sauvee.json()).id;
  await eau.fill("#abcdef");
  await appliquer.click();
  assert.equal(await eau.inputValue(), "#112233");
  const figee = await (await api.get(etude)).json();
  assert.equal(figee.revision, 1);
  assert.equal(figee.configuration.couleurs.Eau, "#223344");
  assert.equal(JSON.stringify(figee.configuration).includes(nom), false);

  assert.equal((await api.post("/auth/logout")).status(), 204);
  assert.equal((await inscrireAvecContexte(api, base, b)).status, 201);
  const lectureB = page.waitForResponse(r => new URL(r.url()).pathname === chemin);
  await page.reload();
  assert.deepEqual((await (await lectureB).json()).palettes, []);
  assert.equal(await appliquer.count(), 0);
  assert.equal((await api.get(etude)).status(), 404);
  assert.equal((await api.post(chemin, { data:{ ...privee, nom:"B seulement" } })).status(), 201);
  assert.equal((await api.post("/auth/logout")).status(), 204);
  assert.equal((await api.post("/auth/login", { data:a })).status(), 200);
  await page.reload();
  await appliquer.waitFor();
  assert.equal(await studio.getByRole("button", { name:"Appliquer B seulement" }).count(), 0);
  assert.equal(await eau.inputValue(), "#b5d3d6");
  await appliquer.click();
  assert.equal(await eau.inputValue(), "#112233");
  assert.equal((await (await api.get(etude)).json()).configuration.couleurs.Eau, "#223344");
  await studio.getByText("Ouvrir ou enregistrer une étude", {exact:true}).click();
  await studio.getByLabel(/Étude enregistrée/).selectOption(figee.id);
  await studio.getByRole("button",{name:"Remplacer le brouillon par la version enregistrée"}).click();
  await page.waitForFunction(() => document.querySelector('input[type=color][value="#223344"]') !== null);
  assert.equal(await eau.inputValue(), "#223344");
  assert.equal(await studio.getByRole("button",{name:"Annuler",exact:true}).isDisabled(),true);
  await appliquer.waitFor();
  const courses = await Promise.all(Array.from({length:20}, (_,i) =>
    api.post(chemin, {data:{...privee, id:randomUUID(), nom:"Nuance " + i}})));
  assert.equal(courses.filter(r=>r.status() === 201).length,19);
  assert.equal(courses.filter(r=>r.status() === 409).length,1);
  assert.equal((await (await api.get(chemin)).json()).palettes.length,20);
  console.log("QA-21 : deux comptes, reconnexion, étude immuable, verbes explicites, 20 palettes sous concurrence.");
} finally { await browser.close(); }
