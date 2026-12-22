/**
 * Recette « session simplement expirée » (exception à BD-7.4, `docs/workstreams/base-donnees/PLAN.md`) : ce qui n'est pas
 * encore envoyé attend sur l'appareil le retour du même compte, sept jours au plus. Tout le reste s'efface.
 *
 * L'expiration est posée dans la base (échéances passées), puis la personne écrit : le 401 du serveur est réel. Aucune
 * attente fixe. Conditions jouées : rien de lisible ni de signalé avant la reconnexion ; retour du compte (champ du
 * Parcours et dessin de la Planche) ; valeur changée ailleurs entre-temps, jamais écrasée ; autre compte ; session
 * révoquée ; déconnexion voulue, dans cet onglet ou un autre ; sept jours ; projet supprimé entre-temps. L'avis rouvre
 * chaque contenu, dit jusqu'à quand il est gardé et ne couvre pas la barre du bas.
 *
 * Parcours, Planche et Studio 05 (« Cadrer »).
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/session-expiree node apps/web/e2e/session-expiree.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import pg from "pg";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { ouvrirSectionsPliables } from "./lib-sections-pliables.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/session-expiree";
mkdirSync(OUT, { recursive: true });
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL attendu : la recette fait expirer sa propre session.");
  process.exit(2);
}
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

async function devient(lire, attendu, timeout = 15_000) {
  const fin = performance.now() + timeout;
  let v;
  while (performance.now() < fin) {
    v = await lire().catch(() => undefined);
    if (typeof attendu === "function" ? attendu(v) : v === attendu) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  console.log(`  (dernière valeur lue : ${JSON.stringify(v)?.slice(0, 300)})`);
  return false;
}

/** Toutes les lignes gardées par l'appareil, table par table. */
const appareil = (page) => page.evaluate(() => new Promise((ok, ko) => {
  const o = indexedDB.open("fadi-local");
  o.onerror = () => ko(o.error);
  o.onsuccess = () => {
    const db = o.result, tables = [...db.objectStoreNames], tx = db.transaction(tables), r = {};
    for (const t of tables) { const q = tx.objectStore(t).getAll(); q.onsuccess = () => { r[t] = q.result; }; }
    tx.oncomplete = () => { db.close(); ok(r); };
    tx.onerror = () => { db.close(); ko(tx.error); };
  };
}));
const ADRESSE_CADRER = `${BASE}/studio/analyse-sites?onglet=cadrer`;
const API_ETUDES = "/studio05/api/studies";
const DE_COTE = "mise-de-cote:";
/** Le cache des requêtes, vidé puis réécrit : aucune lecture ni saisie. */
const cacheVide = (l) => {
  if (l.key !== "fadi-queries-1") return false;
  const c = JSON.parse(l.value).clientState;
  return c.queries.length === 0 && c.mutations.length === 0;
};
const deCote = async (page) => ((await appareil(page)).keyValue ?? []).filter((l) => l.key.startsWith(DE_COTE));

const TEXTES = {
  fr: { sortir: "Se déconnecter", champ: "1 champ du Parcours", dessin: "Dessin de la Planche", autre: /le serveur porte « Écrit ailleurs »/, fermer: "Fermer", cadrage: "Cadrage de Studio 05", etudes: "Études", enregistrer: "Enregistrer", ouvrir: "Ouvrir", ecart: "enregistrée ailleurs entre-temps", jusqua: /Gardé sur cet appareil jusqu’au \d\d\.\d\d\.\d{4}\./, refuse: "n’est plus accessible" },
  en: { sortir: "Sign out", champ: "1 Journey field", dessin: "Planche drawing", autre: /the server now holds “Écrit ailleurs”/, fermer: "Close", cadrage: "Studio 05 framing", etudes: "Studies", enregistrer: "Save", ouvrir: "Open", ecart: "saved elsewhere in the meantime", jusqua: /Kept on this device until \d\d\/\d\d\/\d{4}\./, refuse: "no longer accessible" },
};
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const comptes = [];

async function passage(largeur, langue) {
  const nom = `${largeur} ${langue}`, t = TEXTES[langue];
  const contexte = async () => {
    const c = await navigateur.newContext({ viewport: { width: largeur, height: 900 } });
    await ouvrirSectionsPliables(c);
    await c.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    return c;
  };
  const ctx = await contexte();
  const autre = await contexte();
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.accept());
  const appel = (c) => async (m, chemin, data) => {
    const r = await c.request.fetch(`${BASE}${chemin}`, { method: m, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const compte = async (c, qui) => {
    const x = { email: `expire-${qui}-${largeur}-${langue}-${Date.now()}@example.com`, password: randomBytes(18).toString("hex") };
    await inscrireAvecContexte(c.request, BASE, x);
    x.id = (await sql.query("SELECT id FROM users WHERE email = $1", [x.email])).rows[0].id;
    comptes.push(x.id);
    return x;
  };
  const connecter = async (x) => {
    await page.locator('input[type="email"]').fill(x.email);
    await page.locator('input[type="password"]').fill(x.password);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
  };
  const expirer = (id) => sql.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = $1 AND revoked_at IS NULL", [id]);
  const enConnexion = () => page.waitForURL(/\/connexion/);
  const avis = page.locator("[data-mise-de-cote]");
  const rouvrir = async () => { await avis.getByRole("button", { name: t.ouvrir, exact: true }).first().click(); };
  const etape = async (titre, faire) => {
    try { await faire(); } catch (e) {
      check(`${nom} · ${titre} : étape complète`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
      await page.screenshot({ path: `${OUT}/arret-${titre.replace(/\W+/g, "-")}-${largeur}-${langue}.png` }).catch(() => undefined);
    }
  };

  const a = await compte(ctx, "a");
  const api = appel(ctx);
  const pid = (await api("POST", "/projects", { code: "EXP", name: "Projet à retrouver" })).body.id;
  const champ = page.locator("#biz-f1");
  const adresse = `${BASE}/projets/${pid}?module=parcours&etape=2`;
  /** Change d'écran sans recharger : ce que l'application tient en mémoire reste. */
  const naviguer = (u) => page.evaluate((x) => { history.pushState({}, "", x); dispatchEvent(new PopStateEvent("popstate")); }, new URL(u).pathname + new URL(u).search);
  const servi = async () => (await api("GET", `/projects/${pid}/steps`)).body.find((s) => s.number === 2).content.fields.f1 ?? "";
  const ouvrirChamp = async () => { await page.goto(adresse); await champ.waitFor(); };
  /** La personne écrit, la session expire, puis elle valide : son envoi reçoit le vrai refus du serveur. */
  const ecrireExpire = async (texte, finir = expirer) => {
    await ouvrirChamp();
    await champ.fill(texte);
    await finir(a.id);
    // Une lecture de fond peut constater l'expiration avant la validation : l'écran de connexion est alors déjà là.
    await Promise.race([champ.press("Enter").catch(() => undefined), enConnexion()]);
    await enConnexion();
  };

  await etape("Parcours", async () => {
    await ecrireExpire("Saisie retrouvée");
    check(`${nom} · l'écran de connexion ne signale rien`, await avis.count() === 0 && !/Projet à retrouver|Saisie retrouvée/.test(await page.locator("body").innerText()));
    await devient(async () => (await deCote(page)).length, 1);
    const local = await appareil(page);
    const hors = Object.entries(local).flatMap(([table, l]) => l.filter((x) => !(table === "keyValue" && (x.key.startsWith(DE_COTE) || cacheVide(x)))).map((x) => `${table}:${x.key ?? x.id ?? x.cle ?? x.projectId}`));
    check(`${nom} · l'appareil ne garde que ce qui attend`, hors.length === 0 && (await deCote(page)).length === 1, hors.join(", "));
    await page.screenshot({ path: `${OUT}/connexion-${largeur}-${langue}.png` });
    await connecter(a);
    await avis.waitFor();
    await avis.getByText("Projet à retrouver", { exact: true }).waitFor();
    const dit = (await avis.innerText()).replace(/\s+/g, " ");
    check(`${nom} · au retour, l'écran dit ce qui est retrouvé et jusqu'à quand`, dit.includes(t.champ) && t.jusqua.test(dit), dit);
    const barre = page.locator(".fd-barre-bas");
    const [boite, bas] = [await avis.boundingBox(), (await barre.isVisible()) ? await barre.boundingBox() : null];
    check(`${nom} · l'avis ne couvre pas la barre du bas`, (largeur >= 700) === (bas === null) && (bas === null || boite.y + boite.height <= bas.y), JSON.stringify([boite, bas]));
    await page.screenshot({ path: `${OUT}/retour-${largeur}-${langue}.png` });
    await rouvrir();
    await champ.waitFor();
    check(`${nom} · « Ouvrir » mène au champ, qui porte la saisie, pas encore enregistrée`, await devient(() => champ.inputValue(), "Saisie retrouvée") && (await servi()) === "" && await avis.count() === 0);
    await page.reload();
    await champ.waitFor();
    check(`${nom} · rechargée avant l'enregistrement, la page porte encore la saisie`, await devient(() => champ.inputValue(), "Saisie retrouvée") && (await deCote(page)).length === 1);
    await champ.press("Enter");
    check(`${nom} · la validation l'enregistre, plus rien n'attend sur l'appareil`, await devient(servi, "Saisie retrouvée") && await devient(async () => (await deCote(page)).length, 0));
  });

  await etape("Valeur changée ailleurs", async () => {
    await ecrireExpire("Ma version");
    const tiers = appel(autre);
    await tiers("POST", "/auth/login", { email: a.email, password: a.password });
    await tiers("PATCH", `/projects/${pid}/steps/2`, { fields: { f1: "Écrit ailleurs" }, baseline: { f1: "Saisie retrouvée" } });
    await connecter(a);
    await avis.waitFor();
    await avis.getByRole("button", { name: t.fermer, exact: true }).click();
    await naviguer(adresse);
    await page.locator("[data-biz-autre=f1]").waitFor();
    check(`${nom} · l'autre valeur est montrée, la saisie gardée, rien n'est écrasé`,
      t.autre.test(await page.locator("[data-biz-autre=f1]").innerText()) && (await champ.inputValue()) === "Ma version" && (await servi()) === "Écrit ailleurs");
    await page.screenshot({ path: `${OUT}/conflit-${largeur}-${langue}.png` });
    await champ.press("Enter");
    await devient(servi, "Ma version");
  });

  const vide = async (titre) => {
    check(`${nom} · ${titre} : rien ne reste sur l'appareil`, await devient(async () => (await deCote(page)).length, 0));
    await connecter(a);
    await ouvrirChamp();
    check(`${nom} · ${titre} : rien n'est annoncé, le champ porte la valeur du serveur`, await devient(() => champ.inputValue(), "Ma version") && await avis.count() === 0);
  };
  await etape("Session révoquée", async () => {
    await ecrireExpire("Perdue, révoquée", (id) => sql.query("UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [id]));
    await vide("session révoquée");
  });
  await etape("Déconnexion", async () => {
    await champ.fill("Perdue, déconnexion voulue");
    // Déconnexion faite dans un autre onglet : la session n'existe plus, ce n'est pas une expiration.
    await api("POST", "/auth/logout");
    await champ.press("Enter");
    await enConnexion();
    await vide("déconnexion voulue");
  });
  await etape("Sept jours", async () => {
    await ecrireExpire("Trop ancienne");
    check(`${nom} · sept jours : la saisie attend`, await devient(async () => (await deCote(page)).length, 1));
    await page.evaluate((prefixe) => new Promise((ok, ko) => {
      const o = indexedDB.open("fadi-local");
      o.onsuccess = () => {
        const tx = o.result.transaction("keyValue", "readwrite"), s = tx.objectStore("keyValue"), q = s.getAll();
        q.onsuccess = () => { for (const l of q.result) if (l.key.startsWith(prefixe)) s.put({ ...l, value: JSON.stringify({ ...JSON.parse(l.value), misA: new Date(Date.now() - 7 * 86_400_000 - 1000).toISOString() }) }); };
        tx.oncomplete = () => { o.result.close(); ok(); };
        tx.onerror = () => ko(tx.error);
      };
    }), DE_COTE);
    await page.reload();
    await vide("sept jours passés");
  });
  await etape("Autre compte", async () => {
    const b = await compte(autre, "b");
    await ecrireExpire("Pas pour B");
    check(`${nom} · autre compte : la saisie attend A`, await devient(async () => (await deCote(page)).length, 1));
    await connecter(b);
    check(`${nom} · autre compte : rien n'est montré à B et tout est effacé`, await devient(async () => (await deCote(page)).length, 0) && await avis.count() === 0 && !JSON.stringify(await appareil(page)).includes("Pas pour B"));
    await ctx.clearCookies();
    await page.goto(`${BASE}/connexion`);
    await vide("après le passage de B");
  });

  await etape("Studio 05", async () => {
    const nomEtude = page.locator(".as-page form input[required]");
    await page.goto(ADRESSE_CADRER);
    await nomEtude.waitFor();
    await expirer(a.id);
    await nomEtude.fill("Étude à retrouver");
    await page.locator("details > summary").filter({ hasText: t.etudes }).click();
    await enConnexion();
    check(`${nom} · Studio 05 : le cadrage attend, rien n'est signalé`, await devient(async () => (await deCote(page)).length, 1) && await avis.count() === 0);
    await connecter(a);
    await avis.waitFor();
    check(`${nom} · Studio 05 : au retour, l'écran dit le cadrage retrouvé`, (await avis.innerText()).includes(t.cadrage), (await avis.innerText()).replace(/\n+/g, " | "));
    await rouvrir();
    check(`${nom} · Studio 05 : « Cadrer » porte le texte retrouvé`, await devient(() => nomEtude.inputValue(), "Étude à retrouver"));
    await page.screenshot({ path: `${OUT}/cadrer-${largeur}-${langue}.png` });
    // Étude enregistrée, modifiée ensuite, changée ailleurs pendant l'expiration : le texte revient dans cette étude, l'écart est dit.
    const etudes = page.locator("details", { has: page.locator("summary", { hasText: t.etudes }) }).first();
    const reglage = etudes.getByRole("combobox").first();
    const ouvrirEtudes = async () => { if (!(await etudes.evaluate((e) => e.open))) await etudes.locator("summary").first().click(); await reglage.waitFor(); };
    if (await avis.count()) await avis.getByRole("button", { name: t.fermer, exact: true }).click();
    await ouvrirEtudes();
    const cree = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(API_ETUDES));
    await etudes.getByRole("button", { name: t.enregistrer, exact: true }).first().click();
    const { id } = await (await cree).json();
    await devient(() => reglage.inputValue(), id);
    await expirer(a.id);
    await nomEtude.fill("Nom repris");
    await etudes.locator("summary").first().click();
    await etudes.locator("summary").first().click();
    await enConnexion();
    await devient(async () => (await deCote(page)).length, 1);
    const tiers = appel(autre);
    await tiers("POST", "/auth/login", { email: a.email, password: a.password });
    const lue = (await tiers("GET", `${API_ETUDES}/${id}`)).body;
    const formulaire = { ...lue.configuration.formulaire, nom: "Nom posé ailleurs" };
    const ecrit = await tiers("PUT", `${API_ETUDES}/${id}`, { configuration: { ...lue.configuration, formulaire }, sources: [], requestId: crypto.randomUUID(), expectedRevision: 1 });
    await connecter(a);
    await avis.waitFor();
    await naviguer(ADRESSE_CADRER);
    await nomEtude.waitFor();
    check(`${nom} · Studio 05 : une autre étude n'en reçoit pas le texte`, (await nomEtude.inputValue()) === "");
    await rouvrir();
    check(`${nom} · Studio 05 : l'étude rouverte porte le texte retrouvé et dit l'écart`, ecrit.status === 200 && await devient(() => nomEtude.inputValue(), "Nom repris")
      && await devient(() => etudes.innerText(), (v) => v?.includes(t.ecart)), String(ecrit.status));
    await page.screenshot({ path: `${OUT}/cadrer-ecart-${largeur}-${langue}.png` });
    await api("DELETE", `${API_ETUDES}/${id}`);
  });

  /** Un rectangle, sur la Planche à l'écran. */
  const tracer = async () => {
    const cadre = await page.locator("[data-planche-vue] canvas").boundingBox();
    const [x, y] = [cadre.x + cadre.width * 0.4, cadre.y + cadre.height * 0.5];
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("r");
    await page.mouse.click(x, y);
    await page.mouse.move(x + 40, y + 20, { steps: 4 });
    await page.keyboard.type("2;1");
    await page.keyboard.press("Enter");
  };
  await etape("Planche", async () => {
    await page.goto(`${BASE}/sandbox`);
    await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
    const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
    const surServeur = async () => { const r = await api("GET", "/sandbox/planches/brouillon"); return r.status === 200 ? Object.keys(r.body.modele.racine.faces).length : 0; };
    await expirer(a.id);
    await tracer();
    // La Planche ne ferme pas l'écran sur un refus de session : le dessin reste sous les yeux, gardé ici ; la page suivante le constate.
    await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"]').waitFor({ state: "attached" });
    check(`${nom} · Planche : session expirée, le dessin reste à l'écran`, await devient(faces, 1));
    await page.reload();
    await enConnexion();
    check(`${nom} · Planche : le dessin attend, rien n'est signalé`, await devient(async () => (await deCote(page)).length, 1) && await avis.count() === 0);
    await connecter(a);
    await avis.waitFor();
    check(`${nom} · Planche : au retour, l'écran dit le dessin retrouvé`, (await avis.innerText()).includes(t.dessin), (await avis.innerText()).replace(/\n+/g, " | "));
    check(`${nom} · Planche : le serveur n'a pas encore ce dessin`, (await surServeur()) === 0);
    await rouvrir();
    await page.waitForFunction(() => !!window.fadiPlanche);
    check(`${nom} · Planche : rouverte, elle porte le dessin et l'envoie`, await devient(faces, 1) && await devient(surServeur, 1));
    await page.screenshot({ path: `${OUT}/planche-${largeur}-${langue}.png` });
  });

  await etape("Deux onglets", async () => {
    // A dessine dans un onglet et se déconnecte aussitôt dans un autre : rien ne survit, B ne voit ni n'envoie rien de A.
    await page.goto(`${BASE}/parametres`);
    const second = await ctx.newPage();
    second.setDefaultTimeout(20_000);
    second.on("dialog", (d) => void d.accept());
    await second.goto(`${BASE}/parametres`);
    const sortir = second.locator("button").filter({ hasText: t.sortir }).filter({ visible: true }).first();
    await sortir.waitFor();
    await page.goto(`${BASE}/sandbox`);
    await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
    await tracer();
    await sortir.click();
    await enConnexion();
    await second.waitForURL(/\/connexion/);
    const restes = async () => ((await appareil(page)).keyValue ?? []).filter((l) => /^(sandbox-|mise-de-cote:)/.test(l.key)).map((l) => l.key);
    check(`${nom} · deux onglets : après la déconnexion, aucun dessin sur l'appareil`, (await restes()).length === 0, (await restes()).join(", "));
    const b = await compte(await contexte(), "c");
    await second.locator('input[type="email"]').fill(b.email);
    await second.locator('input[type="password"]').fill(b.password);
    await second.locator('form button[type="submit"]').click();
    await second.waitForURL((u) => !u.pathname.startsWith("/connexion"));
    await second.goto(`${BASE}/sandbox`);
    await second.waitForFunction(() => !!window.fadiPlanche);
    await second.locator('[data-planche-brouillon][data-sauvegarde="enregistre"]').waitFor({ state: "attached" });
    const vues = await second.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
    const r = await api("GET", "/sandbox/planches/brouillon");
    check(`${nom} · deux onglets : B ne voit rien de A et n'en envoie rien`, vues === 0 && Object.keys(r.body?.modele?.racine?.faces ?? {}).length === 0 && await second.locator("[data-mise-de-cote]").count() === 0, `${vues} face, ${r.status}`);
    await second.close();
    await api("POST", "/auth/logout");
    await page.goto(`${BASE}/connexion`);
    await connecter(a);
  });

  await etape("Contenu plus accessible", async () => {
    await ecrireExpire("Projet supprimé entre-temps");
    const tiers = appel(autre);
    await tiers("POST", "/auth/login", { email: a.email, password: a.password });
    await tiers("DELETE", `/projects/${pid}`);
    await connecter(a);
    await avis.locator('[data-acces="refuse"]').waitFor();
    const dit = await avis.innerText();
    check(`${nom} · contenu plus accessible : la ligne le dit, rien n'est montré ni gardé`, dit.includes(t.refuse) && !t.jusqua.test(dit.replace(/\s+/g, " ")) && !/Projet à retrouver|supprimé entre-temps/.test(dit)
      && await avis.getByRole("button", { name: t.ouvrir, exact: true }).count() === 0 && await devient(async () => (await deCote(page)).length, 0));
    await page.screenshot({ path: `${OUT}/inaccessible-${largeur}-${langue}.png` });
  });

  check(`${nom} · aucune erreur JavaScript`, erreurs.length === 0, erreurs.join(" | "));
  await api("DELETE", `/projects/${pid}`);
  await ctx.close();
  await autre.close();
}

try {
  for (const p of (process.env.PASSAGES ?? "1280-fr,390-en").split(",")) { const [l, langue] = p.split("-"); await passage(Number(l), langue); }
} finally {
  await navigateur.close();
  await sql.end();
}
console.log(echecs ? `\n${echecs} échec(s)` : "\nSession simplement expirée : tout est vert.");
process.exit(echecs ? 1 : 0);
