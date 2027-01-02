/**
 * Recette C01-145 : longueur et sommets d'une arête dans un groupe ouvert.
 * - le groupe est tourné de 30° et étiré : Info entité montre la longueur et les coordonnées du dessin ;
 * - la longueur saisie, puis une seule coordonnée d'un sommet, s'écrivent dans le groupe ouvert, un pas chacune ;
 * - la copie du groupe et la place du groupe ne changent pas ; deux annulations rendent le dessin de départ ;
 * - une longueur nulle est refusée ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-arete-groupe LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-arete-groupe.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { semer } from "./lib-etagere-dynamique.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-arete-groupe";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
const TELEPHONE = LARGEUR < 800;
const SUITE = `${LARGEUR}-${EN ? "en" : "fr"}`;
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 900 }, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `c01145-${Date.now()}@example.com`, "planche-c01145-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);

const texte = readFileSync(new URL("./donnees/planche-arete-groupe.json", import.meta.url), "utf8");
const [groupe, copie] = Object.keys(JSON.parse(texte).modele.racine.occurrences);
await semer(page, { texte, id: groupe });
await page.locator("[data-planche-cadrer]").first().click();
const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();

/** Contenu du dessin utile à la recette : sommets de chaque copie dans le repère du dessin, place des groupes, pas d'historique. */
const lire = () => page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  const place = ([a, b, c, d, e, f, g, h, i, j, k, l], p) => ({ x: a * p.x + b * p.y + c * p.z + d, y: e * p.x + f * p.y + g * p.z + h, z: i * p.x + j * p.y + k * p.z + l });
  const objets = Object.fromEntries(Object.values(m.racine.occurrences).map((o) => {
    const c = m.definitions[o.definition].contenu;
    return [o.id, { transformation: o.transformation, aretes: c.aretes, sommets: Object.fromEntries(Object.values(c.sommets).map((s) => [s.id, place(o.transformation, s.position)])) }];
  }));
  return { objets, pas: window.fadiPlanche.pas() };
});
const ecart = (p, q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
const depart = await lire();
const arete = Object.values(depart.objets[groupe].aretes).find((a) => Math.abs(ecart(depart.objets[groupe].sommets[a.a], depart.objets[groupe].sommets[a.b]) - 3) < 1e-9);
const [a0, b0] = [arete.a, arete.b].map((s) => depart.objets[groupe].sommets[s]);

// Le groupe s'ouvre au double-clic, l'arête se prend dedans.
const centre = Object.values(depart.objets[groupe].sommets).reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4, z: 0 }), { x: 0, y: 0, z: 0 });
const ecran = async (p) => { const q = await page.evaluate((v) => window.fadiPlanche.versEcran(v), p); return { x: q.x + cadre.x, y: q.y + cadre.y }; };
const c = await ecran(centre);
await page.mouse.dblclick(c.x, c.y);
await page.waitForFunction((id) => window.fadiPlanche.dans() === id, groupe);
for (const t of [0.5, 0.35, 0.65, 0.25, 0.75]) {
  const e = await ecran({ x: a0.x + (b0.x - a0.x) * t, y: a0.y + (b0.y - a0.y) * t, z: 0 });
  await page.mouse.click(e.x, e.y);
  // facultatif : le clic peut ne rien choisir à cet endroit, la boucle essaie alors le point suivant ; le contrôle juge après.
  await page.waitForFunction(() => window.fadiPlanche.selection().length > 0, undefined, { timeout: 2000 }).catch(() => {});
  if (await page.evaluate((id) => window.fadiPlanche.selection().includes(id), arete.id)) break;
}
check("l'arête du groupe ouvert est choisie", await page.evaluate((id) => { const s = window.fadiPlanche.selection(); return s.length === 1 && s[0] === id; }, arete.id));

const info = page.locator("[data-planche-panneau='info-entite']");
if (!(await info.isVisible())) await page.locator("[data-planche-panneau-icone='info-entite']").click();
const longueur = info.locator("[data-planche-arete-longueur]");
await longueur.waitFor();
await deplierInfo(page, "sommets");
const nb = (v) => v.toFixed(3).replace(".", EN ? "." : ",");
const point = (p) => `${nb(p.x)} ; ${nb(p.y)} ; ${nb(p.z)}`;
const debut = info.locator("[data-planche-sommet-debut]"), fin = info.locator("[data-planche-sommet-fin]");
check("longueur du dessin, groupe étiré compris : 3 m", (await longueur.inputValue()) === `${nb(3)} m`, await longueur.inputValue());
check("coordonnées du dessin aux deux bouts", (await debut.inputValue()) === point(a0) && (await fin.inputValue()) === point(b0), `${await debut.inputValue()} | ${await fin.inputValue()}`);
await longueur.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/${SUITE}-1-arete.png` });

await longueur.fill(EN ? "4.2" : "4,2");
await longueur.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, depart.pas);
const apres = await lire();
const [a1, b1] = [arete.a, arete.b].map((s) => apres.objets[groupe].sommets[s]);
check("longueur saisie 4,2 : l'arête mesure 4,20 m dans le dessin, son début ne bouge pas, un pas", Math.abs(ecart(a1, b1) - 4.2) < 1e-9 && ecart(a0, a1) < 1e-9 && Math.abs(ecart(a1, b0) + ecart(b0, b1) - 4.2) < 1e-9, `${ecart(a1, b1)} m`);
check("la copie et la place des groupes ne changent pas", JSON.stringify(Object.values(apres.objets[copie].sommets)) === JSON.stringify(Object.values(depart.objets[copie].sommets)) && [groupe, copie].every((g) => JSON.stringify(apres.objets[g].transformation) === JSON.stringify(depart.objets[g].transformation)));

// Une seule coordonnée change : les deux autres gardent leur valeur exacte, pas celle arrondie à l'écran.
await fin.fill(point({ ...b1, x: 5 }));
await fin.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 2, depart.pas);
const b2 = (await lire()).objets[groupe].sommets[arete.b];
check("x saisi à 5 : y et z gardent leur valeur exacte", Math.abs(b2.x - 5) < 1e-9 && Math.abs(b2.y - b1.y) < 1e-9 && Math.abs(b2.z - b1.z) < 1e-9, JSON.stringify({ b1, b2 }));
check("le groupe reste ouvert et l'arête choisie", await page.evaluate(([g, a]) => window.fadiPlanche.dans() === g && window.fadiPlanche.selection()[0] === a, [groupe, arete.id]));
await page.screenshot({ path: `${OUT}/${SUITE}-2-modifiee.png` });

/** Bleu de la sélection sur le trait modifié, là où aucun panneau ne le couvre. */
const bleus = async (p, q) => {
  const points = [];
  for (let t = 0.1; t < 0.95; t += 0.05) points.push(await ecran({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: 0 }));
  const image = (await page.screenshot()).toString("base64");
  return page.evaluate(async ([src, l]) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${src}`)).blob());
    const k = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    const g = k.getContext("2d");
    g.drawImage(img, 0, 0);
    const vus = l.filter((e) => document.elementFromPoint(e.x, e.y)?.tagName === "CANVAS");
    const bleu = (e) => { const d = g.getImageData(Math.round(e.x) - 2, Math.round(e.y) - 2, 5, 5).data; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i] < 110) return true; return false; };
    return { vus: vus.length, bleus: vus.filter(bleu).length };
  }, [image, points]);
};
if (!TELEPHONE) {
  const b = await bleus(a1, b2);
  check("l'arête modifiée garde le bleu de la sélection à sa nouvelle place", b.vus >= 5 && b.bleus === b.vus, JSON.stringify(b));
}

const avantRefus = await longueur.getAttribute("value");
await longueur.fill("0");
await longueur.press("Enter");
// Échap rend la valeur du dessin au champ : la saisie refusée est alors traitée.
await longueur.press("Escape");
await page.waitForFunction((v) => document.querySelector("[data-planche-arete-longueur]")?.value === v, avantRefus);
check("une longueur nulle est refusée", (await lire()).pas === depart.pas + 2);

await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("Control+z");
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, depart.pas);
check("deux annulations rendent le dessin de départ", JSON.stringify((await lire()).objets) === JSON.stringify(depart.objets));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette arête dans un groupe ouvert : tous les contrôles passent.");
