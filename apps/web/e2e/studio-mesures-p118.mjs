#!/usr/bin/env node
/**
 * B0d · Référence Studio P.118 sur une instance jetable. Les sorties ne contiennent que les mesures et leur contexte.
 * BASE_URL=http://127.0.0.1:3001 CHROMIUM_PATH=/chemin/chromium B0D_SHA=<commit> \
 *   API_LOG=/chemin/api.log OUT=/chemin/hors-depot/mesures.json node apps/web/e2e/studio-mesures-p118.mjs
 */
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const CORPUS = "p118-exemple-complet";
const FENETRE = { width: 1280, height: 900 };
const PAIRES = 5;
const DELAI = 120_000;
const BOUTON = "[data-studio-charger-exemple]";
const LIEN = "[data-studio-ouvrir-exemple]";
const MUR_RDC = '[aria-label="Planche de dessin 2D"] [data-studio-architecture][data-studio-type="wall"]';
const NIVEAUX = ["Sous-sol technique", "RDC", "Mezzanine", "R+1 · Formation", "R+2 · Bureaux", "R+3 · Direction"];

function verifier(condition) {
  if (!condition) throw new Error("contrôle");
}

function configuration() {
  const base = new URL(process.env.BASE_URL);
  verifier(["http:", "https:"].includes(base.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
  verifier(base.pathname === "/" && !base.username && !base.password && !base.search && !base.hash);
  verifier(process.env.CHROMIUM_PATH && /^[a-f0-9]{40}$/.test(process.env.B0D_SHA ?? ""));
  return { base: base.origin, chromiumPath: process.env.CHROMIUM_PATH, sha: process.env.B0D_SHA };
}

async function json(requete, base, chemin, statut, donnees) {
  const reponse = donnees === undefined
    ? await requete.get(base + chemin, { timeout: DELAI })
    : await requete.post(base + chemin, { data: donnees, headers: { origin: base }, timeout: DELAI });
  verifier(reponse.status() === statut);
  return reponse.json();
}

async function suivreReseau(page, contexte) {
  const cdp = await contexte.newCDPSession(page).catch(() => null);
  const mesures = { requetes: 0, terminees: 0, octetsTransferes: 0, reponsesDepuisCache: 0, reponsesServiceWorker: 0 };
  const cache = new Set();
  if (cdp) {
    cdp.on("Network.requestWillBeSent", () => { mesures.requetes++; });
    cdp.on("Network.requestServedFromCache", ({ requestId }) => { cache.add(requestId); });
    cdp.on("Network.responseReceived", ({ requestId, response }) => {
      if (response.fromDiskCache || response.fromPrefetchCache) cache.add(requestId);
      if (response.fromServiceWorker) mesures.reponsesServiceWorker++;
    });
    cdp.on("Network.loadingFinished", ({ encodedDataLength }) => {
      mesures.terminees++;
      mesures.octetsTransferes += encodedDataLength;
    });
  }
  const actif = await cdp?.send("Network.enable").then(() => true, () => false);
  return {
    releve: () => actif ? { ...mesures, reponsesDepuisCache: cache.size } : null,
    tas: async () => {
      const tas = await cdp?.send("Runtime.getHeapUsage").catch(() => null);
      return tas ? { octetsUtilises: tas.usedSize, octetsReserves: tas.totalSize } : null;
    },
  };
}

function suivreWorkers(page) {
  const actifs = new Set();
  let crees = 0;
  let pic = 0;
  function ajouter(worker) {
    if (actifs.has(worker)) return;
    actifs.add(worker);
    crees++;
    pic = Math.max(pic, actifs.size);
    worker.once("close", () => actifs.delete(worker));
  }
  page.on("worker", ajouter);
  for (const worker of page.workers()) ajouter(worker);
  return () => ({ crees, simultanesMaximum: pic, actifs: actifs.size });
}

/** Les bornes partagent l'horloge de la page et sont armées avant le clic de l'utilisateur. */
async function armerObservateurs(page, urlInstallation) {
  await page.evaluate(({ bouton, lien, urlInstallation }) => {
    const bloc = document.querySelector("[data-studio-exemple-p118]");
    const statut = bloc.querySelector("[data-studio-exemple-statut]");
    const initial = statut.textContent;
    const m = { clic: null, retour: null, occupation: null, lien: null, taches: null };
    globalThis.mesuresP118 = m;
    const visible = (element) => element?.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    let observateurTaches;
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      m.taches = [];
      observateurTaches = new PerformanceObserver((liste) => {
        for (const tache of liste.getEntries()) m.taches.push({ debut: tache.startTime, duree: tache.duration });
      });
      observateurTaches.observe({ type: "longtask" });
    }

    function clic(e) {
      if (e.isTrusted && e.target instanceof Element && e.target.closest(bouton)) {
        m.clic = performance.now();
        window.removeEventListener("click", clic, true);
      }
    }
    window.addEventListener("click", clic, true);

    const observation = new MutationObserver(() => {
      if (m.clic === null) return;
      requestAnimationFrame(() => {
        const occupe = bloc.getAttribute("aria-busy") === "true";
        if (occupe && visible(statut) && statut.textContent !== initial) {
          m.occupation ??= performance.now();
          m.retour ??= m.occupation;
        }
        const candidat = bloc.querySelector(lien);
        if (bloc.getAttribute("data-studio-exemple-etat") === "complete" && !occupe && visible(candidat)) {
          m.lien ??= performance.now();
          m.retour ??= m.lien;
          observation.disconnect();
        }
      });
    });
    observation.observe(bloc, { attributes: true, childList: true, characterData: true, subtree: true });
    m.terminer = () => {
      if (observateurTaches) {
        for (const tache of observateurTaches.takeRecords()) m.taches.push({ debut: tache.startTime, duree: tache.duration });
        observateurTaches.disconnect();
      }
      const taches = m.taches?.filter((t) => t.debut < m.lien && t.debut + t.duree > m.clic);
      const requete = performance.getEntriesByName(urlInstallation, "resource").at(-1);
      const reponseDansLaFenetre = requete && requete.startTime >= m.clic
        && requete.responseEnd >= requete.startTime && requete.responseEnd <= m.lien;
      return {
        premierRetourMs: m.retour - m.clic,
        reponseInstallationCompleteMs: reponseDansLaFenetre ? requete.responseEnd - m.clic : null,
        lienEtudeCompleteMs: m.lien - m.clic,
        occupationObservee: m.occupation !== null,
        tachesLongues: taches ? { nombre: taches.length, dureeTotaleMs: taches.reduce((somme, t) => somme + t.duree, 0) } : null,
      };
    };
  }, { bouton: BOUTON, lien: LIEN, urlInstallation });
}

async function mesurer(contexte, base, copie, essai) {
  const page = await contexte.newPage();
  page.setDefaultTimeout(DELAI);
  const chemin = `/projects/${encodeURIComponent(copie)}/studio`;
  const urlInstallation = base + chemin + "/exemple";
  let demandes = 0;
  let erreursPage = 0;
  page.on("request", (r) => { if (r.method() === "POST" && r.url() === urlInstallation) demandes++; });
  page.on("pageerror", () => { erreursPage++; });
  const workers = suivreWorkers(page);
  const reseau = await suivreReseau(page, contexte);

  try {
    essai.etape = "ouverture-copie-neuve";
    await page.goto(`${base}/studio/projets/${encodeURIComponent(copie)}`);
    const bouton = page.locator(BOUTON);
    await bouton.waitFor();
    const cadre = page.locator("[data-studio-exemple-p118]");
    verifier(await cadre.getAttribute("data-studio-exemple-etat") === "absente");
    verifier(await page.locator("[data-studio-exemple-statut]").getAttribute("aria-live") === "polite");
    const tasAvant = await reseau.tas();

    essai.etape = "installation-via-interface";
    await armerObservateurs(page, urlInstallation);
    const reponseAttendue = page.waitForResponse((r) =>
      r.request().method() === "POST" && r.url() === urlInstallation, { timeout: DELAI });
    const etatAttendu = page.waitForFunction(() => Number.isFinite(globalThis.mesuresP118?.lien));
    const [reponse, etat] = await Promise.all([reponseAttendue, etatAttendu, bouton.click()]);
    await etat.dispose();
    const mesures = await page.evaluate(() => globalThis.mesuresP118.terminer());
    const cache = reseau.releve();
    const workersInstallation = workers();
    const tasApres = await reseau.tas();
    const serviceWorkerActif = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
    essai.mesures = {
      ...mesures,
      demandesInstallation: demandes,
      statutInstallation: reponse.status(),
      reseauNavigationAuReleveApresLien: cache,
      workersDediesPageAuReleveApresLien: workersInstallation,
      tasJavaScript: { avantClic: tasAvant, apresLien: tasApres },
      serviceWorkerActif,
      navigationPendantInstallation: null,
    };

    essai.etape = "relecture-etude";
    verifier(reponse.status() === 201 && demandes === 1);
    const installation = await reponse.json();
    const id = installation.etude?.study?.id;
    const rapport = installation.rapport;
    verifier(installation.created === true && typeof id === "string" && id.length > 0);
    verifier(Number.isInteger(rapport?.version) && /^[a-f0-9]{12}$/.test(rapport?.empreinte ?? ""));
    const etudes = await json(contexte.request, base, chemin + "/studies", 200);
    verifier(etudes.exemple?.etat === "complete" && etudes.exemple.studyId === id && etudes.studies?.length === 1);
    const urlEtude = `${chemin}/studies/${encodeURIComponent(id)}`;
    const { variants } = await json(contexte.request, base, urlEtude + "/variants", 200);
    verifier(variants?.length === NIVEAUX.length && variants.every((v, i) => v.name === NIVEAUX[i]));
    verifier(rapport.niveaux?.length === NIVEAUX.length && rapport.niveaux.every((n, i) => n.variantId === variants[i].id));
    verifier(demandes === 1);
    const rdc = variants.find((v) => v.name === "RDC");
    verifier(rdc);
    essai.resultat = { variantes: variants.length, versionConversion: rapport.version, empreinteConversion: rapport.empreinte };

    essai.etape = "ouverture-rdc";
    const debutRdc = performance.now();
    await page.goto(`${base}/studio/projets/${encodeURIComponent(copie)}/etudes/${encodeURIComponent(id)}/variantes/${encodeURIComponent(rdc.id)}`);
    await page.locator(MUR_RDC).first().waitFor();
    essai.mesures.ouvertureRdcJusquAuPremierMurVisibleMs = performance.now() - debutRdc;
    verifier(erreursPage === 0);
    essai.etape = "valide";
  } finally {
    essai.erreursPage = erreursPage;
    await page.close();
  }
}

async function executer(config, rapport) {
  let etape = "lancement-navigateur";
  let navigateur;
  try {
    navigateur = await chromium.launch({ executablePath: config.chromiumPath, headless: true });
    const version = navigateur.version();
    rapport.versionNavigateur = /^\d+(\.\d+)+$/.test(version) ? version : null;
    for (let paire = 1; paire <= PAIRES; paire++) {
      etape = "contexte-preparation";
      const preparation = await navigateur.newContext();
      try {
        etape = "inscription-compte-recette";
        const inscription = await inscrireAvecContexte(preparation.request, config.base, {
          email: `mesure-p118-${randomUUID()}@example.test`,
          password: `B0d-${randomUUID()}`,
        });
        verifier(inscription.status === 201);
        etape = "lecture-cookies-authentification";
        const { cookies } = await preparation.storageState();
        verifier(cookies.length > 0);
        const etatAuth = { cookies, origins: [] };
        etape = "import-reference-p118";
        const modele = await json(preparation.request, config.base, `/examples/${CORPUS}/import`, 201, {});
        verifier(modele.exampleMode === "reference" && modele.studio?.installe === true && typeof modele.id === "string");
        const cheminCopie = `/projects/${encodeURIComponent(modele.id)}/copies`;
        etape = "preparation-deux-copies";
        // Le compte présente le même nombre de projets au passage froid et au passage chaud.
        const froid = await json(preparation.request, config.base, cheminCopie, 201, {});
        const chaud = await json(preparation.request, config.base, cheminCopie, 201, {});
        verifier([froid.id, chaud.id].every((id) => typeof id === "string" && id.length > 0));
        verifier(new Set([modele.id, froid.id, chaud.id]).size === 3);
        etape = "execution-paires";
        const contexte = await navigateur.newContext({ viewport: FENETRE, storageState: etatAuth });
        try {
          let essaiFroidValide = false;
          for (const [profil, copie] of [["froid", froid], ["chaud", chaud]]) {
            const essai = { paire, profil, etape: "preparation-copie" };
            rapport.essais.push(essai);
            if (profil === "chaud" && !essaiFroidValide) {
              essai.etape = "profil-froid-invalide";
              essai.invalide = true;
              continue;
            }
            try {
              await mesurer(contexte, config.base, copie.id, essai);
              if (profil === "froid") essaiFroidValide = true;
            } catch {
              essai.invalide = true;
            }
          }
        } finally {
          await contexte.close();
        }
      } finally {
        await preparation.close();
      }
    }
  } catch {
    rapport.incident = etape;
  } finally {
    await navigateur?.close();
  }
}

const rapport = {
  corpus: CORPUS, pairesPrevues: PAIRES, fenetre: FENETRE, modeNavigateur: "headless",
  cacheServeur: null, memoireGPU: null, essais: [],
};
let etape = "configuration";
try {
  const config = configuration();
  rapport.shaDeclare = config.sha;
  etape = "preparation-ou-execution";
  await executer(config, rapport);
  if (!rapport.incident) verifier(rapport.essais.length === PAIRES * 2);
} catch {
  rapport.incident ??= etape;
}
if (rapport.incident || rapport.essais.some((essai) => essai.invalide)) process.exitCode = 1;
const sortie = JSON.stringify(rapport, null, 2) + "\n";
try {
  if (process.env.OUT) await writeFile(process.env.OUT, sortie, { encoding: "utf8", mode: 0o600 });
  else process.stdout.write(sortie);
} catch {
  process.stderr.write("Écriture du rapport B0d impossible.\n");
  process.exitCode = 1;
}
