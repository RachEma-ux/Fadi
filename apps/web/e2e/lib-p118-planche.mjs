/**
 * E66, J5 : P.118 dessiné dans la Planche avec ses propres commandes, depuis l'exemple public du dépôt seulement
 * (`p118-native-model.json`, lu par l'importateur de l'Atelier). Rien n'est ajouté : murs, portes, fenêtres, dalles et
 * leurs trémies, pièces, volées et paliers de l'escalier A viennent de l'exemple, à leurs cotes.
 * Non dessinés : mobilier, garde-corps, poteaux, escalier B, monte-charge et rampe extérieure (rendus dans `ecartes`).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tsImport } from "tsx/esm/api";

const EXEMPLE = new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url);
const K = await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const { importerModeleNatif } = await tsImport("@parcours/atelier-model", import.meta.url);

const reussi = (r, quoi) => {
  assert.ok(r.ok, `${quoi} : ${r.erreur ?? r.motif}`);
  return r;
};

export function dessinerP118() {
  const source = importerModeleNatif(JSON.parse(readFileSync(EXEMPLE, "utf8"))).modele;
  const objets = Object.values(source.objets);
  const de = (classe, niveau) => objets.filter((o) => o.classe === classe && o.niveauId === niveau);
  const etages = Object.values(source.niveaux).sort((a, b) => a.elevation - b.elevation);
  let modele = K.modeleVide();
  const niveaux = {}, locaux = {}, murs = [], ecartes = [];
  for (const e of etages) {
    const r = reussi(K.ajouterNiveau(modele, { nom: e.nom, altitude: e.elevation, hauteur: e.hauteur }), e.nom);
    modele = reussi(K.modifierSolFini(r.modele, r.id, 0), `sol fini ${e.nom}`).modele;
    niveaux[e.id] = r.id;
  }
  const neuves = (avant, apres) => Object.keys(apres.racine.occurrences).filter((id) => !avant.racine.occurrences[id]);
  /** Faces dessinées dans un groupe rattaché à son niveau, puis classées. */
  const objet = (nom, contours, niveau, classe) => {
    const g = K.grouperVide(modele, { nom });
    modele = g.modele;
    for (const c of contours) modele = K.ajouterFaceContour(modele, c, K.v3(0, 0, 1), { dans: g.occurrence }).modele;
    modele = K.rattacherOccurrencesNiveau(modele, [g.occurrence], niveau).modele;
    modele = reussi(K.classerObjetIfc(modele, g.occurrence, classe, ""), nom).modele;
  };
  for (const e of etages) {
    const niveau = niveaux[e.id], z = e.elevation;
    const a = (p, h = z) => K.v3(p.x, p.y, h);
    for (const d of de("dalle", e.id)) {
      const natif = modele.annotations.niveaux[niveau];
      modele = reussi(K.poserDalle(modele, d.params.contour.map((p) => a(p)), d.params.trous.map((t) => t.map((p) => a(p))),
        { epaisseur: d.params.epaisseur.value, usage: null, decalage: 0 }, natif), d.id).modele;
    }
    for (const m of de("mur", e.id)) {
      const { params: p } = m;
      const avant = modele;
      const r = K.poserMurs(modele, [[a(p.a), a(p.b)]], { epaisseur: p.epaisseur.value, hauteur: p.hauteur.value, reference: "axe" });
      if (!r.ok) { ecartes.push(`${m.id} : ${r.erreur}`); continue; }
      modele = K.rattacherOccurrencesNiveau(r.modele, neuves(avant, r.modele), niveau).modele;
      const longueur = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y), baies = [];
      for (const genre of ["porte", "fenetre"]) for (const o of de(genre, e.id).filter((x) => x.params.murHoteId === m.id)) {
        const largeur = o.params.largeur.value, centre = o.params.position * longueur;
        const b = K.poserBaie(modele, r.ids[0], { genre, distance: centre - largeur / 2, largeur, hauteur: o.params.hauteur.value,
          allege: o.params.allege.value, vantaux: 1, main: "gauche", cote: "gauche" });
        if (!b.ok) { ecartes.push(`${o.id} : ${b.erreur}`); continue; }
        modele = b.modele;
        const bas = z + o.params.allege.value;
        baies.push({ genre, debut: centre - largeur / 2, fin: centre + largeur / 2, bas, haut: bas + o.params.hauteur.value });
      }
      murs.push({ id: m.id, z, haut: z + p.hauteur.value, a: p.a, b: p.b, longueur, baies });
    }
    for (const l of de("piece", e.id)) {
      const avant = modele;
      modele = K.ajouterFaceContour(modele, l.params.contour.map((p) => a(p)), K.v3(0, 0, 1)).modele;
      const faces = Object.keys(modele.racine.faces).filter((id) => !avant.racine.faces[id]);
      // Un contour qui se touche lui-même donne deux faces : une pièce chacune, sous le même nom.
      for (const face of faces) {
        const r = reussi(K.creerLocal(modele, face, { numero: `${e.id}-${(locaux[e.id]?.length ?? 0) + 1}`, nom: l.params.nom, hauteur: e.hauteur }), l.id);
        modele = r.modele;
        (locaux[e.id] ??= []).push({ id: r.id, nom: l.params.nom });
      }
    }
    for (const s of de("escalier", e.id).filter((x) => x.params.groupe === "A" && !x.params.referencePlanSeulement)) {
      const { a: p, b: q, marches: n } = s.params, largeur = s.params.largeur.value;
      const l = Math.hypot(q.x - p.x, q.y - p.y), u = { x: (q.x - p.x) / l, y: (q.y - p.y) / l }, bas = z + s.params.decalageBase.value;
      const point = (d, cote, h) => K.v3(p.x + u.x * d - u.y * cote, p.y + u.y * d + u.x * cote, h);
      objet(s.params.nom, Array.from({ length: n }, (_, i) => {
        const h = bas + ((i + 1) * s.params.hauteurAFranchir.value) / n, d = (i * l) / n, f = ((i + 1) * l) / n;
        return [point(d, -largeur / 2, h), point(f, -largeur / 2, h), point(f, largeur / 2, h), point(d, largeur / 2, h)];
      }), niveau, "IfcStairFlight");
    }
    for (const s of de("solide", e.id).filter((x) => /^A · palier \d/.test(x.params.nom))) {
      const h = z + s.params.decalageBase.value + s.params.hauteur.value;
      objet(s.params.nom, [s.params.contour.map((p) => a(p, h))], niveau, "IfcSlab.LANDING");
    }
  }
  return { modele, niveaux, etages, locaux, murs, ecartes, K };
}

/** Passages de part et d'autre de l'axe des murs, contrôlés à la hauteur de l'œil au point de franchissement. */
function franchis(murs, trajet) {
  const passages = [];
  for (const m of murs) {
    const dx = m.b.x - m.a.x, dy = m.b.y - m.a.y;
    const classer = (p) => {
      const d = ((p.x - m.a.x) * dx + (p.y - m.a.y) * dy) / m.longueur;
      if (d < 0 || d > m.longueur || p.z < m.z || p.z > m.haut) return;
      const baie = m.baies.find((b) => d >= b.debut && d <= b.fin && p.z >= b.bas && p.z <= b.haut);
      passages.push({ mur: m.id, par: baie?.genre ?? "mur" });
    };
    let horsAxe, coteAvant = 0;
    const surAxe = [];
    for (const p of trajet) {
      const cote = dx * (p.y - m.a.y) - dy * (p.x - m.a.x);
      if (cote === 0) {
        if (horsAxe) surAxe.push(p);
        continue;
      }
      if (horsAxe && Math.sign(coteAvant) !== Math.sign(cote)) {
        if (surAxe.length) {
          for (const point of surAxe) classer(point);
        } else {
          const t = coteAvant / (coteAvant - cote);
          classer({
            x: horsAxe.x + t * (p.x - horsAxe.x),
            y: horsAxe.y + t * (p.y - horsAxe.y),
            z: horsAxe.z + t * (p.z - horsAxe.z),
          });
        }
      }
      horsAxe = p;
      coteAvant = cote;
      surAxe.length = 0;
    }
  }
  return passages;
}

function verifierFranchissements() {
  const mur = { id: "témoin", a: { x: 0, y: 0 }, b: { x: 2, y: 0 }, longueur: 2, z: 0, haut: 3,
    baies: [{ genre: "porte", debut: 0.5, fin: 1.5, bas: 0, haut: 2 }] };
  const p = (y, z) => ({ x: 1, y, z });
  const nature = (trajet) => franchis([mur], trajet).map(x => x.par);
  assert.deepEqual(nature([p(-1, 1), p(0, 1), p(1, 1)]), ["porte"], "un relevé sur l'axe conserve le franchissement");
  assert.deepEqual(nature([p(-1, 2.5), p(0, 2.5), p(1, 2.5)]), ["mur"], "au-dessus du linteau, la porte ne laisse pas passer");
  assert.deepEqual(nature([p(-1, 1), p(0, 1), p(-1, 1)]), [], "un contact sans changement de côté ne traverse pas le mur");
  assert.deepEqual(nature([p(-1, 1), p(3, 5)]), ["porte"], "la hauteur est interpolée au passage, pas au milieu du pas");
}

/**
 * J5 à l'écran : visite guidée de l'accueil (RDC) à la direction (R+3), par l'escalier A. La position de l'œil est relevée à
 * chaque image ; aucun mur ni aucune fenêtre n'est franchi, seulement des portes, et chaque étage est traversé dans l'ordre.
 * L'horloge des images avance d'un pas fixe (environ un demi-mètre de marche) : le trajet et ses contrôles sont ceux du
 * produit, et le relevé ne dépend pas de la vitesse de la machine.
 */
/** Budget approuvé le 1er janvier 2027 (`docs/workstreams/moteur-3d/ce-07/DESSIN-P118.md`) : 13 mesurés, 20 au plus. */
const DESSINS_MAX = 20;
/** Dessins demandés à la carte graphique pour une image de P.118, bâtiment entier cadré. Un compte : aucune durée. */
async function dessinsParImage(page) {
  await page.locator("[data-planche-cadrer]").first().click();
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const p = WebGL2RenderingContext.prototype, { drawElements, drawArrays, drawElementsInstanced, drawArraysInstanced } = p;
    const images = window.__dessinsP118 = [], demander = window.requestAnimationFrame;
    let image = null;
    window.requestAnimationFrame = (f) => demander.call(window, (t) => { if (image?.t !== t) images.push(image = { t, n: 0 }); f(t); });
    for (const [nom, origine] of Object.entries({ drawElements, drawArrays, drawElementsInstanced, drawArraysInstanced })) p[nom] = function (...a) { if (image) image.n++; return origine.apply(this, a); };
    window.__finDessinsP118 = () => { window.requestAnimationFrame = demander; Object.assign(p, { drawElements, drawArrays, drawElementsInstanced, drawArraysInstanced }); return images.map((i) => i.n).filter(Boolean); };
  });
  const r = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down({ button: "middle" });
  for (let i = 1; i <= 10; i++) { await page.mouse.move(r.x + r.width / 2 + 4 * i, r.y + r.height / 2); await page.waitForTimeout(40); }
  await page.mouse.up({ button: "middle" });
  await page.waitForTimeout(300);
  return page.evaluate(() => window.__finDessinsP118());
}

export async function visiterP118({ page, base, capturer, pasMs = 350 }) {
  verifierFranchissements();
  const debut = performance.now();
  const dessin = dessinerP118();
  const dessinMs = Math.round(performance.now() - debut);
  assert.deepEqual(dessin.ecartes, [], "tout ce qui est visé dans l'exemple est dessiné");
  const local = (etage, nom) => {
    const l = dessin.locaux[etage].filter((x) => x.nom === nom);
    assert.equal(l.length, 1, `${etage} : une pièce « ${nom} »`);
    return l[0].id;
  };
  const depart = local("rdc", "Accueil, attente et hall"), arrivee = local("r3", "Direction");
  const id = crypto.randomUUID(), url = `${base}/sandbox/planches/${id}`;
  const r = await page.context().request.put(url, { headers: { origin: new URL(base).origin },
    data: { nom: "Visite P.118", modele: dessin.modele, versionBase: 0, operations: [] } });
  assert.ok(r.ok(), `enregistrement de la Planche : ${r.status()} ${(await r.text()).slice(0, 200)}`);

  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator('[data-planche-menu-item="ouvrir"]').click();
  await page.locator(`[data-planche-ouvrir-compte="${id}"]`).click();
  await page.waitForFunction((l) => !!window.fadiPlanche?.modele().annotations?.locaux?.[l], arrivee);
  const images = await dessinsParImage(page);
  assert.ok(images.length > 0, "la vue est redessinée pendant le geste");
  assert.ok(Math.max(...images) <= DESSINS_MAX, `P.118 : ${Math.max(...images)} dessins par image, ${DESSINS_MAX} au plus`);
  // L'extension « Visite virtuelle » s'active une fois par compte, puis se lance par le menu par familles.
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extensions-etat="compte"]').waitFor();
  const interrupteur = page.locator('[data-planche-extension-interrupteur="visite-virtuelle"]');
  if (await interrupteur.getAttribute("aria-checked") !== "true") await interrupteur.click();
  await page.locator('[data-planche-extension-interrupteur="visite-virtuelle"][aria-checked="true"]').waitFor();
  await page.locator("[data-planche-extensions-fermer]").click();
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+KeyM");
  await page.locator('[data-planche-deux-temps-commande="visite-virtuelle"]').waitFor();
  await page.keyboard.press("Shift+KeyZ");
  const visite = page.locator("[data-planche-visite]");
  await visite.waitFor();

  await visite.getByRole("button", { name: "Guidée", exact: true }).click();
  await visite.locator("[data-planche-visite-niveau]").selectOption(dessin.niveaux.rdc);
  await visite.locator("[data-planche-visite-depart]").selectOption(depart);
  await visite.locator("[data-planche-visite-destination]").selectOption(arrivee);
  await page.evaluate((pasMs) => {
    let temps = 0, derniere = 0;
    const image = window.requestAnimationFrame.bind(window);
    window.releveVisite = [];
    window.requestAnimationFrame = (f) => image((t) => {
      if (t !== derniere) temps += pasMs; // plusieurs demandes, une seule image
      derniere = t;
      f(temps);
      const { x, y, z } = window.fadiPlanche.camera().position, dernier = window.releveVisite.at(-1);
      if (!dernier || dernier.x !== x || dernier.y !== y || dernier.z !== z) window.releveVisite.push({ x, y, z });
    });
  }, pasMs);
  await visite.locator("[data-planche-visite-demarrer]").click();
  await visite.locator(`[data-planche-visite-local="${arrivee}"]`).waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => document.querySelector("[data-planche-visite-pause]")?.disabled);
  await capturer(page, "p118-visite-direction.png");
  const { releve, oeil } = await page.evaluate(() => ({ releve: window.releveVisite, oeil: window.fadiPlanche.hauteurOeil() }));
  // La première position est celle de la vue d'avant la visite ; le trajet commence au sol du RDC.
  const trajet = releve.slice(releve.findIndex((p) => Math.abs(p.z - oeil) < 0.02));
  assert.ok(trajet.length > 50, `trajet relevé image par image : ${trajet.length} positions`);
  const passages = franchis(dessin.murs, trajet);
  assert.deepEqual(passages.filter((x) => x.par !== "porte"), [], "ni mur ni fenêtre franchis");
  assert.ok(passages.length > 0, "des portes sont franchies : le contrôle voit bien les murs");
  const montee = dessin.etages.filter((e) => e.elevation >= 0);
  const rangs = montee.map((e) => trajet.findIndex((p) => Math.abs(p.z - oeil - e.elevation) < 0.02));
  assert.ok(rangs.every((x, i) => x >= 0 && (i === 0 || x > rangs[i - 1])), `chaque étage dans l'ordre : ${rangs}`);
  assert.ok(Math.abs(trajet.at(-1).z - oeil - montee.at(-1).elevation) < 0.02, "arrivée au sol du dernier étage");
  const pas = Math.max(...trajet.slice(1).map((q, i) => Math.hypot(q.x - trajet[i].x, q.y - trajet[i].y, q.z - trajet[i].z)));
  assert.ok(pas < 1, `trajet continu, sans saut : ${pas.toFixed(2)} m au plus entre deux images`);
  await visite.locator("[data-planche-visite-quitter]").click();
  await visite.waitFor({ state: "detached" });
  assert.equal((await (await page.context().request.get(url)).json()).version, 1, "la visite n'écrit rien");
  return { etages: montee.map((e) => e.nom), pieces: Object.values(dessin.locaux).flat().length, murs: dessin.murs.length,
    portesFranchies: passages.length, positions: trajet.length, dessinMs };
}
