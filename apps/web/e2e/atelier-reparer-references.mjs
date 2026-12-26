/**
 * Réparer une cote qui a perdu l'objet qu'elle suivait (O72) : dernier point gardé, rien de coché à l'ouverture, propositions
 * proches puis « Voir les autres », choix marqué dans le plan et gardé d'un onglet à l'autre du téléphone, objet déplacé par un
 * autre membre avant l'envoi, une alerte par extrémité, annulation, cibles de 44 px, français et anglais, axe-core.
 *
 *   PASSAGES=1280-fr,390-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-reparer-references.mjs
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",");
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0, passage = "";
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${passage} · ${nom}${!ok && detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `references-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const api = async (m, c, data) => { const r = await compte.request[m](`${BASE}${c}`, data === undefined ? undefined : { data, headers: { origin: BASE } }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const ref = (await api("post", "/examples/p118-exemple-complet/import")).body.id;
const pt = (x, y) => ({ x, y, frame: "local", unit: "m" });
const m = (value) => ({ value, unit: "m" });

for (passage of PASSAGES) {
  const [largeur, langue] = passage.split("-");
  const mobile = largeur === "390", en = langue === "en", T = (fr, anglais) => (en ? anglais : fr);
  const pid = (await api("post", `/projects/${ref}/copies`, { name: `Références ${passage}` })).body.id;
  const lire = async () => (await api("get", `/projects/${pid}/atelier/model`)).body;
  let n = 0;
  const commandes = async (label, commands) => { const r = await api("post", `/projects/${pid}/atelier/commands`, { requestId: `mod-${passage}-${Date.now()}-${++n}`, baseRevision: (await lire()).revision, contract: "atelier-commands/3", label, commands }); if (r.status !== 200) throw new Error(`${label} : ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`); };
  /** Attend que le serveur porte ce qui est attendu : aucune attente fixe. */
  const jusqua = async (condition, delai = 15000) => { const fin = Date.now() + delai; let v; do { v = await lire(); if (condition(v.modele.objets, v)) return v; await new Promise((r) => setTimeout(r, 150)); } while (Date.now() < fin); return v; };
  const m0 = (await lire()).modele;
  const niveau = Object.values(m0.niveaux).find((x) => x.elevation === 0) ?? Object.values(m0.niveaux)[0];
  const mur = (id, nom, x, y = 0) => ({ type: "mur.tracer", params: { id, niveauId: niveau.id, nom, a: pt(40, y), b: pt(x, y), epaisseur: m(0.2), hauteur: m(3) } });
  await commandes("Témoin", [mur("zz-w", "ZZ Façade", 45), { type: "cotation.creer", params: { id: "zz-c", niveauId: niveau.id, a: pt(40, 0), b: pt(45, 0), decalage: m(1) } },
    { type: "cotation.rattacher", params: { id: "zz-c", referenceId: "zz-c~a", objetId: "zz-w", caracteristique: "arete-debut" } }, { type: "cotation.rattacher", params: { id: "zz-c", referenceId: "zz-c~b", objetId: "zz-w", caracteristique: "arete-fin" } }]);
  await commandes("Mur allongé", [{ type: "mur.modifier", params: { id: "zz-w", params: { b: pt(48, 0) } } }]);
  await commandes("Mur supprimé, objets voisins", [{ type: "objet.supprimer", params: { id: "zz-w" } },
    ...[["zz-p1", "ZZ Poteau A", 48.15], ["zz-p2", "ZZ Poteau B", 48.3], ["zz-p3", "ZZ Poteau C", 48.5]].map(([id, nom, x]) => ({ type: "poteau.creer", params: { id, niveauId: niveau.id, nom, point: pt(x, 0), largeur: m(0.2), profondeur: m(0.2), hauteur: m(3), formeId: "rectangle" } })),
    { type: "mur.tracer", params: { id: "zz-r", niveauId: niveau.id, nom: "ZZ Refend", a: pt(48, 0.6), b: pt(48, 5), epaisseur: m(0.2), hauteur: m(3) } }]);
  const cote = async () => { const v = await lire(); return { a: v.modele.references["zz-c~a"], b: v.modele.references["zz-c~b"], p: v.modele.objets["zz-c"].params, revision: v.revision }; };
  let c = await cote();
  check("mur allongé puis supprimé : la cote garde son dernier point, 48 et non 45", c.p.b.x === 48 && c.b.etat === "a-reparer" && c.a.etat === "a-reparer", JSON.stringify(c.p.b));

  const ctx = await browser.newContext({ storageState: session, viewport: { width: Number(largeur), height: mobile ? 844 : 900 }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 2 });
  if (en) await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.accept());
  const onglet = async (nom) => { if (mobile) await page.locator(".atelier-n-onglets button", { hasText: nom }).click(); };
  const texte = async (l) => ((await l.textContent()) ?? "").replace(/\s+/g, " ");
  const ecran = (nom) => page.screenshot({ path: `${OUT}/reference-${nom}-${passage}.png` });
  const jusque = async (condition) => { const fin = Date.now() + 15000; let v; do { v = await cote(); if (condition(v)) return v; await new Promise((r) => setTimeout(r, 150)); } while (Date.now() < fin); return v; };

  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor({ timeout: 30000 });
  await onglet(T("Projet", "Project"));
  await page.locator(".nav-niveaux button", { hasText: niveau.nom }).first().click();
  await page.locator(".nav-filtre").fill("zz-c");
  await page.locator(".nav-objets button", { hasText: "zz-c" }).first().click();
  await onglet(T("Inspecteur", "Inspector"));
  const fin = page.locator('[data-extremite="b"]'), debut = page.locator('[data-extremite="a"]');
  await fin.waitFor();
  const rattacher = fin.locator("[data-rattacher-reference]"), effet = fin.locator("[data-effet]"), poteau = (id) => fin.locator(`[data-proposition="${id}"] input`);

  check("à l'ouverture : rien de coché, « Rattacher » inactif", (await page.locator("[data-reference] input:checked").count()) === 0 && (await rattacher.isDisabled()));
  check("trois propositions, la plus proche d'abord", (await fin.locator("[data-proposition]").evaluateAll((l) => l.map((e) => e.dataset.proposition).join())).startsWith("zz-p1") && (await fin.locator("[data-proposition]").count()) === 3);
  check("début : aucun objet proche, dit en clair", T(/Aucun objet de ce niveau/, /No object of this level/).test(await texte(debut)) && (await debut.locator("[data-rattacher-reference]").count()) === 0, await texte(debut));
  await fin.scrollIntoViewIfNeeded();
  await ecran("ouverture");
  await fin.locator("[data-voir-autres]").click();
  check("« Voir les autres » montre la suite", (await fin.locator("[data-proposition]").count()) > 3 && (await fin.locator('[data-proposition="zz-r"]').count()) > 0);
  await fin.locator("[data-voir-autres]").scrollIntoViewIfNeeded();
  await ecran("autres");

  await poteau("zz-p1").check();
  check("choix : nouvelle longueur annoncée", T(/passe de 8,00 m à 8,15 m/, /from 8[.]00 m to 8[.]15 m/).test(await texte(effet)), await texte(effet));
  await onglet("Plan");
  const marque = page.locator('[data-marque="zz-p1"]');
  check("le choix est marqué dans le plan", await marque.isVisible());
  await ecran("plan");
  await onglet(T("Inspecteur", "Inspector"));
  check("retour à la fiche : le choix est gardé", await poteau("zz-p1").isChecked());
  if (mobile) {
    const petites = await page.locator("[data-reference] button, [data-reference] label").evaluateAll((l) => l.map((e) => ({ t: e.textContent.slice(0, 30), h: e.getBoundingClientRect().height })).filter((r) => r.h < 43.5));
    check("téléphone : chaque cible fait au moins 44 px", petites.length === 0, JSON.stringify(petites));
  }
  const deborde = await page.locator("[data-references-a-reparer]").evaluate((r) => [...r.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > r.getBoundingClientRect().right + 1).length);
  check("aucun élément ne sort de la fiche", deborde === 0);
  await fin.scrollIntoViewIfNeeded();
  await ecran("choix");

  // L'autre membre déplace le poteau choisi : rien n'est rattaché à son ancienne place.
  await commandes("Poteau déplacé ailleurs", [{ type: "objet.modifier", params: { id: "zz-p1", params: { point: pt(48.6, 0) } } }]);
  const avant = (await cote()).revision;
  await rattacher.click();
  const perdu = fin.locator('[data-alerte="proposition"]');
  await perdu.waitFor();
  check("objet déplacé entre-temps : dit, choix retiré, rien d'envoyé", /ZZ Poteau A/.test(await texte(perdu)) && (await fin.locator("input:checked").count()) === 0 && (await rattacher.isDisabled()) && (await cote()).revision === avant && (await page.locator("[data-marque]").count()) === 0, await texte(perdu));
  await perdu.scrollIntoViewIfNeeded();
  await ecran("deplace");
  await poteau("zz-p2").check();
  await commandes("Poteau supprimé ailleurs", [{ type: "objet.supprimer", params: { id: "zz-p2" } }]);
  await rattacher.click();
  await page.waitForFunction((r) => new RegExp(r).test(document.querySelector('[data-alerte="proposition"]')?.textContent ?? ""), T("a été supprimé", "was deleted"));
  check("objet supprimé entre-temps : dit, rien d'envoyé", (await cote()).b.etat === "a-reparer");

  await poteau("zz-p3").check();
  await rattacher.click();
  c = await jusque((v) => v.b.etat === "ok");
  check("rattachée au poteau choisi ; le début garde son alerte", c.b.objetId === "zz-p3" && c.a.etat === "a-reparer", JSON.stringify(c.b));
  await fin.waitFor({ state: "detached" });
  check("une seule alerte reste, le repère du plan s'efface", (await debut.count()) === 1 && (await page.locator("[data-marque]").count()) === 0);
  await debut.locator("[data-laisser-libre]").click();
  c = await jusque((v) => v.a.etat === "libre");
  check("« Laisser libre » : cette extrémité seule", c.a.etat === "libre" && c.b.etat === "ok");
  await page.locator("[data-references-a-reparer]").waitFor({ state: "detached" });
  await page.locator('[data-action="annuler"]').first().click();
  c = await jusque((v) => v.a.etat === "a-reparer");
  check("Annuler : l'alerte du début revient, la fin reste rattachée", c.a.etat === "a-reparer" && c.b.etat === "ok");
  await debut.waitFor();
  await page.addScriptTag({ path: AXE_SCRIPT });
  const axe = await page.evaluate(async () => (await globalThis.axe.run(document.querySelector("[data-references-a-reparer]"), { runOnly: ["wcag2a", "wcag2aa"] })).violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 120)}`));
  check("axe-core : aucune infraction", axe.length === 0, axe.join(" | "));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Références à réparer : tout est vert");
process.exit(echecs ? 1 : 0);
