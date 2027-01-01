/** Étagère dynamique d'essai (DC-0) : semée dans la Planche, lue et agrandie par l'outil Échelle, à la souris ou au doigt. */
import { readFileSync } from "node:fs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

/** L'étagère du jeu d'essai, réduite à une tablette répétée selon LenX, posée deux fois. */
export const graine = (echelle) => {
  const g = JSON.parse(readFileSync(new URL("./donnees/sandbox-etagere-dynamique.json", import.meta.url), "utf8"));
  const [o] = Object.values(g.modele.racine.occurrences);
  const d = g.modele.definitions[o.definition];
  const objet = d.dynamique.regles.find((r) => r.attribut === "Copies")?.objet ?? Object.keys(d.contenu.occurrences)[0];
  for (const id of Object.values(d.dynamique.copies ?? {}).flat()) delete d.contenu.occurrences[id];
  const ids = Array.from({ length: 4 }, (_, k) => `o80${k}`);
  d.contenu.occurrences = { [objet]: { ...d.contenu.occurrences[objet], transformation: [0.05, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
  ids.forEach((id, k) => { d.contenu.occurrences[id] = { ...d.contenu.occurrences[objet], id, transformation: [0.05, 0, 0, (k + 1) * 0.5, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }; });
  d.dynamique = { parametres: [{ nom: "LenX", valeur: "2 m", option: { libelle: "Largeur" } }, { nom: "Repere", valeur: "A", option: { libelle: "Repère" } }], copies: { [objet]: ids },
    regles: [{ objet, attribut: "Copies", formule: "=CEILING(LenX/0.5,1)" }, { objet, attribut: "X", formule: "=Copy*LenX/CEILING(LenX/0.5,1)" }] };
  g.modele.racine.occurrences = { [o.id]: { ...o, transformation: [echelle, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, o901: { ...o, id: "o901", transformation: [1, 0, 0, 0, 0, 1, 0, 2, 0, 0, 1, 0, 0, 0, 0, 1] } };
  g.modele.prochainId = Math.max(g.modele.prochainId, 1000);
  return { texte: JSON.stringify(g), id: o.id, definition: o.definition };
};
export const semer = async (page, g) => {
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  await page.evaluate((valeur) => new Promise((ok, ko) => {
    const q = indexedDB.open("fadi-local");
    q.onerror = () => ko(q.error);
    q.onsuccess = () => {
      const tx = q.result.transaction("keyValue", "readwrite");
      tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: valeur, updatedAt: new Date().toISOString() });
      tx.oncomplete = () => { q.result.close(); ok(null); };
      tx.onerror = () => ko(tx.error);
    };
  }), g.texte);
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
  // Sans objet nommé, la graine se reconnaît à ses faces libres.
  await page.waitForFunction((id) => { const r = window.fadiPlanche?.modele().racine; return !!r && (id ? !!r.occurrences[id] : Object.keys(r.faces).length > 0); }, g.id ?? null);
};
export const etat = (page, id) => page.evaluate((i) => {
  const m = window.fadiPlanche.modele();
  const o = m.racine.occurrences[i];
  const d = m.definitions[o.definition];
  return { echelle: Number(o.transformation[0].toFixed(4)), z: Number(o.transformation[10].toFixed(4)), objets: Object.keys(d.contenu.occurrences).length, nom: d.nom, longueur: d.dynamique.parametres[0].valeur, definition: o.definition, pas: window.fadiPlanche.pas() };
}, id);
/** Poignée du milieu de la face haute d'un axe de la boîte de l'objet, puis facteur saisi. */
export const agrandir = async (page, id, axe, facteur, telephone = false) => {
  await page.evaluate((i) => window.fadiPlanche.choisir([i]), id);
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.locator("[data-planche-cadrer]").first().click();
  if (telephone) {
    // Au téléphone, les colonnes d'outils couvrent les bords de la vue : le dessin est reculé pour dégager les poignées.
    const c = await page.locator("[data-planche-vue] canvas").first().boundingBox();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 120);
    await page.waitForTimeout(300);
  }
  if (telephone) {
    // Au doigt : le bouton de l'outil, la poignée, puis le facteur dans la case Mesures.
    const bouton = page.locator('[data-planche-outil="echelle"]:visible').first();
    await bouton.scrollIntoViewIfNeeded();
    await bouton.tap();
  } else await page.keyboard.press("s");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "echelle");
  const p = await page.evaluate(([i, a]) => {
    const m = window.fadiPlanche.modele();
    const mul = (M, q) => ({ x: M[0] * q.x + M[1] * q.y + M[2] * q.z + M[3], y: M[4] * q.x + M[5] * q.y + M[6] * q.z + M[7], z: M[8] * q.x + M[9] * q.y + M[10] * q.z + M[11] });
    const pts = [];
    const lire = (c, f) => {
      for (const s of Object.values(c.sommets)) pts.push(f(s.position));
      for (const o of Object.values(c.occurrences)) lire(m.definitions[o.definition].contenu, (q) => f(mul(o.transformation, q)));
    };
    const o = m.racine.occurrences[i];
    lire(m.definitions[o.definition].contenu, (q) => mul(o.transformation, q));
    const b = (k) => [Math.min(...pts.map((q) => q[k])), Math.max(...pts.map((q) => q[k]))];
    const c = {};
    for (const k of ["x", "y", "z"]) { const [u, v] = b(k); c[k] = k === a ? v : (u + v) / 2; }
    return window.fadiPlanche.versEcran(c);
  }, [id, axe]);
  const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  if (telephone) await page.touchscreen.tap(cadre.x + p.x, cadre.y + p.y);
  else {
    await page.mouse.move(cadre.x + p.x, cadre.y + p.y);
    await page.mouse.click(cadre.x + p.x, cadre.y + p.y);
  }
  await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.etape === 2);
  if (telephone) {
    // La case montre déjà le facteur du geste en cours : la saisie le remplace.
    await page.locator("[data-planche-mesures]").tap();
    await page.locator("[data-planche-mesures]").fill(String(facteur));
  } else await page.keyboard.type(String(facteur));
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.etape === 1);
};
