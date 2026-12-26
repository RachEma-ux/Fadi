/**
 * CPT-057, 059, 060, 061, 063 et 090 · Mesures au navigateur sur l'exemple public P.118, instance locale jetable.
 * Parties (PARTIES=…, toutes par défaut), chacune dans son navigateur, jouées l'une après l'autre :
 *
 *  - installation : réponse du serveur à l'installation de l'étude Studio, à comparer au calcul seul ;
 *  - ouverture : Atelier à froid (profil neuf) puis à chaud, part des réponses venues d'un cache ;
 *  - interaction : clic sur un objet du plan de l'Atelier jusqu'à l'image suivante (Event Timing) ;
 *  - image : intervalle entre deux images pendant que l'on tourne la vue 3D, et coût processeur du dessin ;
 *  - exact : union de deux solides dans le Worker du noyau exact, mémoire du Worker et du processus.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=<journal> CHROMIUM_PATH=<chromium> OUT=<fichier.json> \
 *     node scripts/bench/compute-p118-navigateur.mjs
 *
 * Aucun seuil : le banc relève, il ne juge pas. Ce qui n'est pas mesurable est écrit « non évalué », avec sa raison.
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "../../apps/web/e2e/lib-inscription.mjs";

const BASE = new URL(process.env.BASE_URL ?? "http://localhost:3001").origin;
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Instance locale jetable exigée.");
const N = Number(process.env.N ?? 30), OUT = process.env.OUT;
const PARTIES = (process.env.PARTIES ?? "installation,ouverture,interaction,image,exact").split(",");
const FENETRE = { width: 1280, height: 900 };
const rond = (x) => Math.round(x * 10) / 10;
/** Centiles au rang (« nearest rank ») : toujours une valeur réellement observée. */
const resume = (v) => {
  if (!v.length) return { n: 0, etat: "non évalué" };
  const t = [...v].sort((a, b) => a - b), c = (p) => rond(t[Math.ceil(p * t.length) - 1]);
  return { n: t.length, p50: c(0.5), p95: c(0.95), max: rond(t.at(-1)) };
};
const Mo = (o) => rond(o / 1048576);

/** Navigateur, compte neuf et copie de P.118 ; `finir` rend la mémoire de crête des processus. */
async function preparer(nom) {
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
  const contexte = await navigateur.newContext({ viewport: FENETRE }), page = await contexte.newPage(), erreurs = [];
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `compute-${nom}-${Date.now()}@example.com`, "compute-p118-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const api = async (methode, chemin, data) => {
    const r = await contexte.request[methode](BASE + chemin, { ...(data === undefined ? {} : { data }), timeout: 120000 });
    if (!r.ok()) throw new Error(`${methode} ${chemin.replace(/proj_[^/]+/g, "…")} : ${r.status()}`);
    return r.json();
  };
  const cdpNavigateur = await navigateur.newBrowserCDPSession();
  /** Mémoire résidente (Linux) par type de processus : actuelle et de crête, WebAssembly et Workers compris. */
  const processus = async () => {
    const { processInfo } = await cdpNavigateur.send("SystemInfo.getProcessInfo"), r = {};
    for (const { type, id } of processInfo) {
      let s;
      try { s = readFileSync(`/proc/${id}/status`, "utf8"); } catch { continue; }
      const ko = (cle) => Number(new RegExp(`${cle}:\\s+(\\d+)`).exec(s)?.[1] ?? 0) * 1024;
      const e = (r[type] ??= { processus: 0, residentMo: 0, creteMo: 0 });
      e.processus += 1; e.residentMo = rond(e.residentMo + Mo(ko("VmRSS"))); e.creteMo = rond(Math.max(e.creteMo, Mo(ko("VmHWM"))));
    }
    return r;
  };
  return { navigateur, contexte, page, api, processus, erreurs };
}
const importer = (api) => api("post", "/examples/p118-exemple-complet/import", {});
const tasDe = async (cdp) => { await cdp.send("HeapProfiler.collectGarbage"); return (await cdp.send("Runtime.getHeapUsage")).usedSize; };
/** Atelier ouvert sur le plan : les objets du premier niveau sont dessinés. */
async function ouvrirAtelier(page, id) {
  await page.goto(`${BASE}/projets/${id}?module=atelier`);
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor();
}

const JEU = {
  async installation() {
    const p = await preparer("installation"), modele = await importer(p.api), durees = [];
    for (let i = 0; i <= N; i++) {
      const copie = await p.api("post", `/projects/${modele.id}/copies`, {}), t0 = performance.now();
      const r = await p.api("post", `/projects/${copie.id}/studio/exemple`, {});
      if (r.created !== true) throw new Error("Étude déjà installée : mesure sans valeur.");
      if (i > 0) durees.push(performance.now() - t0);
    }
    return [p, { reponseInstallationMs: resume(durees) }];
  },

  async ouverture() {
    const p = await preparer("ouverture"), modele = await importer(p.api), etat = await p.contexte.storageState();
    const sortie = {};
    const une = async (contexte) => {
      const page = await contexte.newPage(), cdp = await contexte.newCDPSession(page);
      page.setDefaultTimeout(60000);
      const vus = new Map();
      await cdp.send("Network.enable");
      cdp.on("Network.responseReceived", ({ requestId, response: r }) => { if (r.url.startsWith(BASE)) vus.set(requestId, { cache: r.fromDiskCache || r.fromServiceWorker || r.fromPrefetchCache || false, api: /json/.test(r.mimeType) && !/assets/.test(r.url), octets: 0 }); });
      cdp.on("Network.requestServedFromCache", ({ requestId }) => { const v = vus.get(requestId); if (v) v.cache = true; });
      cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => { const v = vus.get(requestId); if (v) v.octets = encodedDataLength; });
      const t0 = performance.now();
      await ouvrirAtelier(page, modele.id);
      const ms = performance.now() - t0, r = [...vus.values()], fichiers = r.filter((x) => !x.api);
      await page.waitForFunction(() => navigator.serviceWorker?.controller || !navigator.serviceWorker, null, { timeout: 20000 }).catch(() => undefined);
      await page.close();
      return { ms, fichiers: fichiers.length, caches: fichiers.filter((x) => x.cache).length, octets: r.reduce((s, x) => s + x.octets, 0) };
    };
    const froid = [], chaud = [];
    for (let i = 0; i < N; i++) { const c = await p.navigateur.newContext({ viewport: FENETRE, storageState: { cookies: etat.cookies, origins: [] } }); froid.push(await une(c)); await c.close(); }
    const c = await p.navigateur.newContext({ viewport: FENETRE, storageState: { cookies: etat.cookies, origins: [] } });
    await une(c);
    for (let i = 0; i < N; i++) chaud.push(await une(c));
    for (const [nom, v] of [["froid", froid], ["chaud", chaud]]) {
      const f = v.reduce((s, x) => s + x.fichiers, 0), h = v.reduce((s, x) => s + x.caches, 0);
      sortie[nom] = { premierObjetVisibleMs: resume(v.map((x) => x.ms)), fichiersDepuisUnCache: `${h} sur ${f} (${rond((100 * h) / f)} %)`, octetsRecus: resume(v.map((x) => x.octets)) };
    }
    return [p, sortie];
  },

  async interaction() {
    const p = await preparer("interaction"), { page } = p, modele = await importer(p.api);
    await ouvrirAtelier(page, modele.id);
    await page.evaluate(() => {
      window.__delais = new Map();
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__delais.set(e.interactionId, Math.max(e.duration, window.__delais.get(e.interactionId) ?? 0)); })
        .observe({ type: "event", durationThreshold: 16, buffered: true });
    });
    // Points réellement cliquables : l'élément sous le point appartient à l'objet visé.
    const points = await page.evaluate(() => [...document.querySelectorAll(".plan2d .plan-objets [data-objet]")].flatMap((e) => {
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return document.elementFromPoint(x, y)?.closest("[data-objet]") === e ? [[x, y]] : [];
    }));
    if (points.length < N) throw new Error(`${points.length} objets cliquables : moins de ${N} relevés.`);
    let clics = 0, changes = 0, precedent = "";
    for (let i = 0; i < N + 5; i++) {
      const [x, y] = points[Math.floor((i * points.length) / (N + 5))];
      if (i === 5) await page.evaluate(() => window.__delais.clear());
      await page.mouse.click(x, y);
      await page.waitForTimeout(350);
      const choisi = await page.evaluate(() => document.querySelector(".inspecteur-meta")?.textContent ?? "");
      if (i >= 5) { clics += 1; changes += Number(choisi !== "" && choisi !== precedent); }
      precedent = choisi;
    }
    const vus = await page.evaluate(() => [...window.__delais.values()]);
    // Sous 16 ms, le navigateur ne relève rien : ces clics comptent pour 16, borne haute.
    const v = [...vus, ...Array(Math.max(0, clics - vus.length)).fill(16)];
    return [p, { objetsDuPlan: points.length, clics, clicsQuiChangentLaSelection: changes, clicJusquaImageSuivanteMs: resume(v), sousLeSeuilDe16ms: Math.max(0, clics - vus.length), pasDuNavigateurMs: 8 }];
  },

  async image() {
    const p = await preparer("image"), { page, contexte } = p, modele = await importer(p.api);
    await contexte.addInitScript(() => {
      // Octets demandés à WebGL (tampons et textures), relevés aux appels : ce n'est pas la mémoire d'une carte graphique.
      window.__octetsGpu = 0;
      const tailles = new WeakMap(), lies = new Map(), G = WebGL2RenderingContext.prototype, { bindBuffer, bufferData, deleteBuffer } = G;
      G.bindBuffer = function (c, b) { lies.set(c, b); return bindBuffer.call(this, c, b); };
      G.bufferData = function (c, d, ...r) { const b = lies.get(c), o = typeof d === "number" ? d : d?.byteLength ?? 0; if (b) { window.__octetsGpu += o - (tailles.get(b) ?? 0); tailles.set(b, o); } return bufferData.call(this, c, d, ...r); };
      G.deleteBuffer = function (b) { if (b) window.__octetsGpu -= tailles.get(b) ?? 0; return deleteBuffer.call(this, b); };
    });
    await ouvrirAtelier(page, modele.id);
    const cdp = await contexte.newCDPSession(page), tasPlan = await tasDe(cdp);
    await page.locator('.barre-mode button:has-text("3D")').click();
    await page.waitForFunction(() => window.fadiMesures3D?.triangles > 0);
    await page.waitForTimeout(1500);
    const cadre = await page.locator(".vue3d-canevas").boundingBox(), cx = cadre.x + cadre.width / 2, cy = cadre.y + cadre.height / 2;
    const intervalles = [], dessins = [], parGeste = [];
    for (let g = 0; g < N; g++) {
      await page.mouse.move(cx, cy);
      await page.evaluate(() => { const m = window.fadiMesures3D; m.rendus.length = 0; const r = (window.__rel = { t: [], fin: false }); const f = (t) => { r.t.push(t); if (!r.fin) requestAnimationFrame(f); }; requestAnimationFrame(f); });
      await page.mouse.down({ button: "left" });
      for (let i = 1; i <= 30; i++) { await page.mouse.move(cx + 4 * i * (g % 2 ? -1 : 1), cy + i); await page.waitForTimeout(8); }
      const r = await page.evaluate(() => { window.__rel.fin = true; return { t: window.__rel.t, d: [...window.fadiMesures3D.rendus] }; });
      await page.mouse.up({ button: "left" });
      const e = r.t.slice(1).map((t, i) => t - r.t[i]);
      intervalles.push(...e); dessins.push(...r.d); parGeste.push(resume(e).p95 ?? 0);
    }
    if (dessins.length < N) throw new Error("La vue n'a pas été redessinée pendant les gestes : mesure sans valeur.");
    const m = await page.evaluate(() => ({ appels: window.fadiMesures3D.appels, triangles: window.fadiMesures3D.triangles, moteur: window.fadiMesures3D.moteur, gpu: window.__octetsGpu }));
    return [p, { gestes: N, intervalleEntreImagesMs: resume(intervalles), p95ParGesteMs: resume(parGeste), dessinProcesseurMs: resume(dessins), scene: { appels: m.appels, triangles: m.triangles, moteur: m.moteur },
      tasPlanMo: Mo(tasPlan), tas3DMo: Mo(await tasDe(cdp)), tamponsDemandesAWebGLMo: Mo(m.gpu) }];
  },

  async exact() {
    const p = await preparer("exact"), { page, contexte, api } = p;
    const projet = await api("post", "/projects", { code: "P.CPT", name: "Mesure du noyau exact" });
    const etude = await api("post", `/projects/${projet.id}/studio/studies`, { name: "Mesure" });
    const chemin = `/projects/${projet.id}/studio/studies/${etude.study.id}/variants/${etude.variant.id}`;
    const boite = (id, x, rotation) => ({ toolId: "studio.solide.boite", params: { id, type: "box", placement: { origin: { x, y: 0, z: 0 }, rotation }, width: 2, depth: 2, height: 2 } });
    await api("post", `${chemin}/commands`, { contractVersion: "studio-commands/1", requestId: randomUUID(), baseRevisionId: (await api("get", chemin)).revision.id, commands: [boite("A", 0, 0), boite("B", 1, Math.PI / 4)] });
    const cdp = await contexte.newCDPSession(page), workers = new Map();
    let numero = 0, creesAuTotal = 0, simultanes = 0;
    const attentes = new Map();
    cdp.on("Target.attachedToTarget", ({ sessionId, targetInfo }) => { if (targetInfo.type === "worker") { workers.set(sessionId, /([\w-]+)\.worker/.exec(targetInfo.url)?.[1] ?? "worker"); creesAuTotal += 1; simultanes = Math.max(simultanes, workers.size); } });
    cdp.on("Target.detachedFromTarget", ({ sessionId }) => workers.delete(sessionId));
    cdp.on("Target.receivedMessageFromTarget", ({ message }) => { const m = JSON.parse(message); attentes.get(m.id)?.(m); });
    await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: false });
    const versWorker = (sessionId, method) => new Promise((ok, ko) => { const id = ++numero; attentes.set(id, (m) => m.error ? ko(new Error(m.error.message)) : ok(m.result)); void cdp.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method }) }).catch(ko); });

    await page.goto(`${BASE}/studio/projets/${projet.id}/etudes/${etude.study.id}/variantes/${etude.variant.id}`);
    await page.getByRole("toolbar", { name: "Outils de dessin" }).waitFor();
    const avant = await p.processus(), tasAvant = await tasDe(cdp), workersALOuverture = workers.size;
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Control+Shift+Y");
    await page.locator('[data-studio-booleen][data-studio-exact-noyau="pret"]').waitFor({ timeout: 120000 });
    const panneau = page.locator("[data-studio-booleen]"), attente = [], memoires = [];
    const metriques = () => page.evaluate(() => globalThis.__fadiExact.metriques());
    const chargement = (await metriques()).suivi.chargementMs;
    const operations = ["union", "intersection", "difference"];
    const disponibles = await panneau.locator("[data-studio-booleen-operation] option").evaluateAll((o) => o.map((x) => x.value));
    const choix = operations.filter((o) => disponibles.includes(o));
    await panneau.locator('[data-studio-booleen-operande="A"]').selectOption("A");
    await panneau.locator('[data-studio-booleen-operande="B"]').selectOption("B");
    for (let i = 0; i <= N; i++) {
      await panneau.locator("[data-studio-booleen-operation]").selectOption(choix[i % choix.length]);
      const calculs = () => page.evaluate(() => globalThis.__fadiPerf.synthese().find((s) => s.code === "PERF-07").n);
      const n = await calculs(), t0 = performance.now();
      await panneau.locator("[data-studio-booleen-calculer]").click();
      await page.waitForFunction((v) => globalThis.__fadiPerf.synthese().find((s) => s.code === "PERF-07").n > v && document.querySelector('[data-studio-booleen][data-studio-exact-etat="pret"]'), n);
      if (i > 0) attente.push(performance.now() - t0);
      memoires.push((await metriques()).suivi.memoireWasm);
    }
    const releves = await page.evaluate(() => globalThis.__fadiPerf.mesures("PERF-07").map((m) => ({ valeur: m.valeur, unite: m.unite, ...m.etiquettes })));
    const calcul = releves.filter((m) => m.unite === "ms" && m.nature !== "chargement").slice(-N).map((m) => m.valeur);
    const tasWorkers = [];
    for (const [s, nom] of workers) { await versWorker(s, "HeapProfiler.collectGarbage").catch(() => undefined); const u = await versWorker(s, "Runtime.getHeapUsage"); tasWorkers.push({ nom, tasMo: Mo(u.usedSize), tamponsEtWasmMo: u.backingStorageSize === undefined ? "non évalué" : Mo(u.backingStorageSize) }); }
    return [p, { operations: choix, calculDansLeWorkerMs: resume(calcul), clicJusquAuResultatMs: resume(attente), chargementDuNoyauMs: rond(chargement),
      workers: { aLOuverture: workersALOuverture, creesAuTotal, simultanesAuPlus: simultanes, detail: tasWorkers },
      memoireWasmMo: { premier: Mo(memoires[0]), dernier: Mo(memoires.at(-1)) }, tasPageMo: { avant: Mo(tasAvant), apres: Mo(await tasDe(cdp)) }, processusAvant: avant }];
  },
};

const rapport = { corpus: "p118-exemple-complet", sha: process.env.SHA ?? null, date: new Date().toISOString(), n: N, fenetre: FENETRE,
  machine: { processeur: cpus()[0].model, coeurs: cpus().length, memoireGo: rond(totalmem() / 2 ** 30), node: process.version }, navigateur: null, parties: {},
  nonEvalue: { carteGraphique: "aucune carte sur ce banc, rendu logiciel : mémoire graphique et temps d'image réels à relever sur un appareil", telephone: "aucun appareil", cacheDeCalcul: "le code ne compte ni lectures ni recalculs de ses caches de calcul (E25)" } };
for (const nom of PARTIES) {
  const debut = performance.now(), [p, mesures] = await JEU[nom]();
  rapport.navigateur ??= `Chromium ${p.navigateur.version()}, sans écran`;
  rapport.parties[nom] = { ...mesures, processusALaFin: await p.processus(), erreursDePage: p.erreurs, dureeS: Math.round((performance.now() - debut) / 1000) };
  await p.navigateur.close();
  if (OUT) writeFileSync(OUT, JSON.stringify(rapport, null, 1) + "\n");
  console.log(nom, JSON.stringify(rapport.parties[nom]));
}
