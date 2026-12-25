/**
 * Banc de la présentation publiée (X-358, mission « Fadi face à Unreal », lot 5) : la même scène, les mêmes caméras, pour
 * Fadi aujourd'hui et pour Unreal quand un ordinateur capable sera disponible. Mode d'emploi : README, « Présentation ».
 *
 * La page mesurée est le fichier hors ligne que Fadi publie, avec le lecteur du produit ; seule une sonde s'y ajoute.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { chromium, type Browser } from "playwright";
import {
  FORMAT_PUBLICATION, ambiancePubliee, controlerPublication, glbDeScene, htmlPresentationHorsLigne, lireSceneLecteur, planDeVolDe,
  preparerScenePresentation, reglagesPresentationDe, type Modele,
} from "../../packages/sandbox-planche-model/src/index.ts";
import { compresserScene } from "../../apps/web/src/modules/sandbox/planche/scene-compression.ts";

const RACINE = resolve(import.meta.dirname, "../..");
const option = (nom: string, defaut: string | null = null): string => {
  const i = process.argv.indexOf(`--${nom}`);
  const v = i >= 0 ? process.argv[i + 1] : defaut;
  if (v == null) throw new Error(`Option obligatoire : --${nom}`);
  return v;
};
const planche = resolve(option("planche")), sortie = resolve(option("out"));
const plansMax = Number(option("plans", "4")), duree = Number(option("duree", "2000")), captures = Number(option("captures", "4"));
/** Vues demandées, par leur numéro dans le plan de vol ; vide : réparties sur tout le vol. */
const vues = option("vues", "").split(",").filter(Boolean).map(Number);
mkdirSync(sortie, { recursive: true });

// ————— Scène : préparée, compressée et publiée comme le fait la Planche
const lu = JSON.parse(readFileSync(planche, "utf8")) as { modele?: Modele } & Modele;
const modele = lu.modele ?? lu;
if (!planDeVolDe(modele)?.plans.length) throw new Error("Aucun plan de vol accepté dans cette Planche : la présentation n'a pas de caméra.");
const debutPreparation = performance.now();
const scene = preparerScenePresentation(modele, { nom: "Banc de mesure" });
const nombreDePlans = lireSceneLecteur(scene.complete.json)!.vol.plans.length;
if (vues.some((v) => !Number.isInteger(v) || v < 1 || v > nombreDePlans)) throw new Error(`--vues : des numéros de 1 à ${nombreDePlans}, séparés par des virgules.`);
const [complete, allegee] = await Promise.all([compresserScene(scene.complete), compresserScene(scene.allegee)]);
const preparationMs = Math.round(performance.now() - debutPreparation);
const reglages = reglagesPresentationDe(modele);
const publication = {
  format: FORMAT_PUBLICATION, nom: "Banc de mesure", ambiance: ambiancePubliee(reglages.ambiance), sons: {}, soleil: null,
  scenes: { complete: Buffer.from(complete).toString("base64"), allegee: Buffer.from(allegee).toString("base64") },
} as const;
const motif = controlerPublication(publication);
if (motif) throw new Error(`Publication refusée : ${motif}`);
const lecteur = (ext: string) => readFileSync(join(RACINE, "apps/web/dist/hors-ligne", `lecteur-hors-ligne.${ext}`), "utf8");
const script = lecteur("js"), feuille = lecteur("css");
const page = htmlPresentationHorsLigne({ publication, script, feuille, langue: "fr" });
const sonde = readFileSync(join(import.meta.dirname, "presentation-sonde.js"), "utf8");
const avecSonde = (affiche: "oui" | "non") => page.replace(/<\/body><\/html>$/, () => `<script data-vues="${vues.join(",")}" data-plans="${plansMax}" data-duree="${duree}" data-affiche="${affiche}">${sonde}</script></body></html>`);
const fichiers = { nue: join(sortie, "presentation.html"), mesure: join(sortie, "mesure.html"), telephone: join(sortie, "mesure-telephone.html") };
writeFileSync(fichiers.nue, page);
writeFileSync(fichiers.mesure, avecSonde("non"));
writeFileSync(fichiers.telephone, avecSonde("oui"));

// ————— Caméras communes aux deux moteurs
const vol = lireSceneLecteur(scene.complete.json)!;
// Unreal : centimètres, Z vers le haut, repère main gauche, donc Y opposé. Champ horizontal pour un cadre 16/9.
const arrondi = (v: number) => +v.toFixed(1);
/** Inclinaison et cap (degrés) d'une caméra d'Unreal posée en `p` et tournée vers `c`. */
const orientation = (p: { x: number; y: number; z: number }, c: { x: number; y: number; z: number }) => ({
  pitch: arrondi((Math.atan2(c.z - p.z, Math.hypot(c.x - p.x, c.y - p.y)) * 180) / Math.PI),
  yaw: arrondi((Math.atan2(-(c.y - p.y), c.x - p.x) * 180) / Math.PI),
});
const versUnreal = (p: { x: number; y: number; z: number }) => ({ x: +(p.x * 100).toFixed(1), y: +(-p.y * 100).toFixed(1), z: +(p.z * 100).toFixed(1) });
const champVertical = vol.vol.champDeVision;
const champHorizontal169 = (2 * Math.atan(Math.tan((champVertical * Math.PI) / 360) * (16 / 9)) * 180) / Math.PI;
const cameras = vol.plans.map((p, i) => ({
  plan: i + 1, nature: p.nature, nom: p.nom ?? null, position: p.position, cible: p.cible, coupe: p.coupe ?? null,
  unreal: { position: versUnreal(p.position), cible: versUnreal(p.cible), ...orientation(p.position, p.cible) },
}));
// Le bâtiment sans compression : un autre logiciel peut ne pas lire l'extension de celle du produit.
writeFileSync(join(sortie, "batiment.glb"), glbDeScene(scene.complete));
writeFileSync(join(sortie, "cameras.json"), JSON.stringify({ unite: "m, Z vers le haut", uniteUnreal: "cm, Z vers le haut, Y opposé", champVertical, champHorizontal169: +champHorizontal169.toFixed(2), cameras }, null, 2));

// ————— Mesures : téléphone puis ordinateur, l'un après l'autre
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--enable-unsafe-swiftshader"] });
async function mesurer(b: Browser, ecran: "telephone" | "ordinateur"): Promise<unknown> {
  const contexte = await b.newContext(ecran === "telephone"
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const p = await contexte.newPage();
  const erreurs: string[] = [];
  p.on("pageerror", (e) => erreurs.push(e.message));
  await p.goto(pathToFileURL(fichiers.mesure).href);
  await p.waitForFunction(() => "__mesurePresentation" in window, null, { timeout: 180_000, polling: 250 });
  const r = await p.evaluate(() => (window as unknown as { __mesurePresentation: object }).__mesurePresentation);
  await contexte.close();
  return { ...r, erreurs };
}

/**
 * Images à cadrage fixe, 1920 × 1080, version complète. L'horloge de la page avance d'un soixantième de seconde par image
 * dessinée : même résultat sur toute machine, et une machine lente ne fait pas passer le lecteur à la version allégée.
 */
async function capturer(b: Browser): Promise<string[]> {
  const contexte = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const p = await contexte.newPage();
  await p.addInitScript(() => {
    let maintenant = 0;
    const demander = window.requestAnimationFrame.bind(window);
    performance.now = () => maintenant;
    window.requestAnimationFrame = (f) => demander(() => f((maintenant += 1000 / 60)));
  });
  await p.goto(pathToFileURL(fichiers.nue).href);
  const l = p.locator("[data-planche-lecteur='pret'][data-planche-lecteur-camera]");
  await l.waitFor({ timeout: 120_000 });
  const n = Math.min(captures, cameras.length);
  const choisis = vues.length ? vues : Array.from({ length: n }, (_, i) => Math.round((i * (cameras.length - 1)) / Math.max(1, n - 1)) + 1);
  const noms: string[] = [];
  for (const plan of choisis) {
    await p.locator(`[data-planche-lecteur-point='${plan}']`).evaluate((e) => (e as HTMLElement).click());
    await p.locator(`[data-planche-lecteur-plan='${plan}']`).waitFor();
    // Deux images de plus : la caméra du plan est posée et dessinée.
    const image = await p.evaluate(() => new Promise<string>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => ok(document.querySelector<HTMLCanvasElement>("canvas.planche-lecteur-rendu")!.toDataURL("image/png")))))));
    const nom = `fadi-plan-${String(plan).padStart(2, "0")}.png`;
    writeFileSync(join(sortie, nom), Buffer.from(image.split(",")[1]!, "base64"));
    noms.push(nom);
  }
  if ((await p.locator("[data-planche-lecteur]").getAttribute("data-planche-lecteur-version")) !== "complete") throw new Error("Les images ne viennent pas de la version complète.");
  await contexte.close();
  return noms;
}

const octets = (o: Uint8Array | string) => ({ octets: Buffer.byteLength(o), gzip: gzipSync(o).byteLength });
try {
  const telephone = await mesurer(navigateur, "telephone");
  const ordinateur = await mesurer(navigateur, "ordinateur");
  const images = await capturer(navigateur);
  const rapport = {
    banc: "presentation/1", machine: { processeur: os.cpus()[0]?.model ?? "non évalué", coeurs: os.cpus().length, navigateur: navigateur.version() },
    scene: { ...scene.rapport, preparationMs, plans: cameras.length, soleil: "aucun (réglage de la vue, absent du dessin)" },
    poids: { sceneComplete: octets(complete), sceneAllegee: octets(allegee), lecteur: octets(script + feuille), pageHorsLigne: octets(page) },
    fadi: { telephoneSimule: telephone, ordinateur, images },
    unreal: "non évalué : attend un ordinateur capable",
  };
  writeFileSync(join(sortie, "mesures.json"), JSON.stringify(rapport, null, 2));
  console.log(JSON.stringify(rapport, null, 2));
} finally {
  await navigateur.close();
}
