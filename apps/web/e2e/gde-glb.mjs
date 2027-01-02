// Depuis la racine : node --import tsx apps/web/e2e/gde-glb.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { FORMAT_DIAGRAMME, entreesCanoniquesDiagramme } from "@parcours/geodata-model";
import { lireConteneurGlb } from "@parcours/sandbox-planche-model";
import { exporterGlbDiagramme } from "../../api/src/lib/geodata/glb-diagramme.ts";
import { deplierSection } from "./lib-gde-sections.mjs";

const ids = ["triangle-synthetique", "milieu-synthetique", "haut-synthetique"];
const fermerAnneau = sommets => [...sommets, sommets[0]];
const zone = {
  id: "zone-synthetique", nature: "zone", revision: 1, nom: "Zone synthétique", provenance: "Témoin synthétique",
  texte: "", geometrieReparee: false, aireM2: null, avertissement: "", creeLe: "2026-12-20T00:00:00Z",
  geometrie: { type: "Polygon", coordinates: [fermerAnneau([[-0.01, -0.01], [0.01, -0.01], [0.01, 0.01], [-0.01, 0.01]])] },
};
const repere = { id: "repere-synthetique", origine: [0, 0, 0], axes: ["est", "nord", "haut"], unite: "m",
  transformation: { id: "transformation-synthetique", version: "v1" } };
const elevation = { mode: "vertical", reference: { id: "vertical-synthetique", version: "v1" } };
const couleur = "#1a6b70";
const couches = ids.map(id => ({
  id, titre: id, description: "", typeGeometrie: "polygone", niveau: null,
  proprietesExposees: [], styleDefaut: { mode: "simple", couleur }, nombreObjets: 1, emprise: null, indicateurs: [], raster: null,
  version: {
    id: "v1", libelle: "1", etat: "publiee", droits: { consultation: "autorise", tuiles: "autorise", export: "autorise" },
    empreinte: createHash("sha256").update(id).digest("hex"),
    attribution: "Témoin synthétique", licence: "Licence du témoin", crsSource: "OGC:CRS84", synthetique: true, privee: true,
    source: { id, titre: id, producteur: "Banc de recette", theme: "", couverture: "", description: "" },
  },
}));
const diagrammeId = "diagramme-synthetique";
const espacementM = 1.25;
const chemin = `/diagrammes/${diagrammeId}/1/exports`;
const fichierRecu = ticket => `/diagrammes/exports/${ticket}/fichier`;
const nomFichier = "diagramme-synthetique-r1.glb";
const positions = () => new Float64Array([-4, -4, 2, 4, -4, 2, 0, 4, 2]);
function lectureDeRevision(revision) {
  const carte = revision.carte;
  const gabarit = { id: "libre", version: "1" };
  const demande = {
    format: "geospatial-diagram-reference/1", methode: { id: "temoin", version: "1" },
    zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
    composition: { carteId: "carte-temoin", revision: 1 },
  };
  const sources = couches.map(c => ({ coucheId: c.id, versionId: c.version.id, empreinte: c.version.empreinte, analytique: false,
    spatial: { crsSource: "OGC:CRS84", unite: "deg", repereLocal: repere, vertical: elevation.reference },
  }));
  const definition = {
    format: FORMAT_DIAGRAMME, id: revision.id, revision: revision.revision, gabarit, demande, sources,
    disponibilite: { etat: "disponible" }, decoupage: { mode: "aucun" }, resultats: [],
    presentation: { carte, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  };
  const reference = "lecture-temoin", portee = { espaceId: "espace-temoin", cloisonId: "auteur-temoin" };
  const contexte = {
    portee, usage: "consultation", verdict: { reference, portee, usage: "consultation", diagrammeId, revision: definition.revision },
    demande, gabarit, composition: carte, resultats: [],
    couches: couches.map((c, i) => ({ coucheId: c.id, versionId: c.version.id, droits: c.version.droits,
      source: sources[i], attribution: c.version.attribution, licence: c.version.licence })),
  };
  const geometries = {
    referenceVerdict: reference, couches: sources.map(s => ({ coucheId: s.coucheId, versionId: s.versionId, empreinteSource: s.empreinte,
      repere, elevation, objets: [{ id: s.coucheId, couleur, positions: [...positions()], triangles: [0, 1, 2] }],
    })),
  };
  return { etat: "disponible", definition, contexte, geometries,
    empreinteEntrees: createHash("sha256").update(entreesCanoniquesDiagramme(definition)).digest("hex") };
}
function fichier(pose) {
  return exporterGlbDiagramme({ diagrammeId, revision: 1, repere, espacementM: pose, calques: couches.map((c, rang) => ({
    source: { coucheId: c.id, versionId: c.version.id, empreinte: c.version.empreinte }, rang,
    titreCalque: c.titre, attribution: c.version.attribution, licence: c.version.licence, provenance: {
      sourceId: c.version.source.id, titre: c.titre, producteur: c.version.source.producteur,
    }, elevation, objets: [{ sourceObjetId: c.id, positions: positions(), indices: new Uint32Array([0, 1, 2]), couleur, opacite: 1 }],
  })) });
}

const serveur = await createServer({
  appType: "custom",
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/gde-glb-hote.tsx"] },
});
let navigateur;
try {
  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  navigateur = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  for (const [langue, width, pose] of [["fr", 1280, 0], ["en", 390, espacementM]]) {
    const page = await navigateur.newPage({ viewport: { width, height: 900 }, acceptDownloads: true, reducedMotion: "reduce" });
    try {
      let revision;
      let revoque = false;
      const apercus = [];
      const demandes = [];
      const remises = [];
      const incidents = [];
      let telechargements = 0;
      page.on("pageerror", erreur => incidents.push(erreur.message));
      page.on("download", () => telechargements++);
      await page.route(origine + "gde-glb", route => route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="${langue}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/gde-glb-hote.tsx"></script></body></html>`,
      }));
      await page.route("**/geodata/api/**", async route => {
        const requete = route.request();
        const p = new URL(requete.url()).pathname.slice("/geodata/api".length);
        if (p === "/zones") return route.fulfill({ json: { zones: [zone] } });
        if (p === "/analyses") return route.fulfill({ json: { analyses: [] } });
        const couche = couches.find(c => p === "/couches/" + c.id);
        if (couche) return route.fulfill({ json: couche });
        if (p.startsWith("/tuiles/")) return route.fulfill({ contentType: "application/x-protobuf", body: Buffer.alloc(0) });
        if (p === "/diagrammes" && requete.method() === "POST") {
          revision = { ...requete.postDataJSON(), id: diagrammeId, revision: 1, etat: "brouillon", creeLe: zone.creeLe };
          return route.fulfill({ json: revision });
        }
        if (p === "/diagrammes") return route.fulfill({ json: { revisions: revision ? [revision] : [] } });
        if (p === `/diagrammes/${diagrammeId}/1/axonometrie`) {
          apercus.push(requete.method());
          assert(revision);
          return route.fulfill({ json: lectureDeRevision(revision) });
        }
        if (p === chemin && requete.method() === "POST") {
          demandes.push(requete.postDataJSON());
          const id = "ticket-" + demandes.length;
          return route.fulfill({ status: 201, json: {
            etat: "autorise", id, format: "glb", calque: null, espacementM: pose, diagrammeId, revision: 1,
            refus: [], attributions: [couches[0].version.attribution],
            sources: couches.map(c => ({ coucheId: c.id, titre: c.titre, attribution: c.version.attribution, licence: c.version.licence })),
            fichier: "/geodata/api" + fichierRecu(id), nomFichier, expireLe: new Date(Date.now() + 60000).toISOString(),
          } });
        }
        if (p.startsWith("/diagrammes/exports/")) {
          remises.push(p);
          if (revoque) return route.fulfill({ status: 409, json: {
            error: "relancer", message: "Le diagramme ou ses sources ont changé depuis le verdict. Relancez l'export.",
          } });
          return route.fulfill({ contentType: "model/gltf-binary", body: Buffer.from(fichier(pose)) });
        }
        return route.fulfill({ status: 404, json: {} });
      });

      await page.goto(origine + "gde-glb");
      // Les sections d'Études sont pliées à l'ouverture : le diagramme se lance depuis les zones.
      const zones = page.locator('[data-gd-section-etudes="zones"]');
      await zones.waitFor();
      if (!(await zones.evaluate((e) => e.open))) await zones.locator(":scope > summary").click();
      await page.locator("[data-gd-diagramme]").click();
      const dialogue = page.getByRole("dialog");
      const commande = dialogue.locator("[data-gd-commande-glb]");
      await commande.waitFor();
      assert.equal(await commande.isDisabled(), true);
      assert.deepEqual(apercus, []);
      await dialogue.getByRole("button", { name: /Enregistrer le brouillon|Save( the)? draft/i }).click();
      await dialogue.getByRole("button", { name: langue === "fr" ? "Axonométrie" : "Axonometric", exact: true }).click();
      await dialogue.locator("canvas.gd-diagramme-canevas").waitFor();
      if (pose) {
        const eclatement = dialogue.locator("[data-gd-eclatement]");
        await deplierSection(dialogue, "presentation");
        await eclatement.getByRole("spinbutton").fill(String(pose));
        await eclatement.getByRole("button", { name: "Explode", exact: true }).click();
      }
      await page.waitForFunction(() => document.querySelector("[data-gd-commande-glb]")?.matches(":enabled"));
      const panneau = dialogue.locator('[data-gd-export-diagramme="glb"]');
      const enregistrer = panneau.locator("[data-gd-export-telecharger]");
      await page.keyboard.press("Control+Shift+Space");
      await page.keyboard.press("Shift+I");
      await page.keyboard.press("g");
      await panneau.getByRole("heading", { name: langue === "fr" ? "Exporter en GLB" : "Export GLB", exact: true }).waitFor();
      await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
      assert.deepEqual(demandes, [{ format: "glb", espacementM: pose }]);
      assert(await panneau.evaluate(el => el.scrollWidth <= el.clientWidth));
      assert((await enregistrer.boundingBox()).height >= 44);
      const telechargement = page.waitForEvent("download");
      await enregistrer.click();
      const recu = await telechargement;
      assert.equal(recu.suggestedFilename(), nomFichier);
      const lu = lireConteneurGlb(await readFile(await recu.path()));
      assert.equal(lu.json.nodes[0].extras.espacementM, pose);
      assert.deepEqual([1, 3, 5].map(i => lu.json.nodes[i].translation[2]), [0, pose, 2 * pose]);
      const binRassemble = lireConteneurGlb(fichier(0)).bin;
      assert(lu.bin && binRassemble);
      assert.deepEqual(Uint8Array.from(lu.bin), Uint8Array.from(binRassemble));
      assert.deepEqual(remises, [fichierRecu("ticket-1")]);
      await page.keyboard.press("Escape");
      await panneau.waitFor({ state: "detached" });
      assert(await commande.evaluate(el => document.activeElement === el));
      await commande.click();
      await panneau.locator('[data-gd-export-verdict="autorise"]').waitFor();
      revoque = true;
      await enregistrer.click();
      await panneau.locator('[data-gd-export-verdict="perime"]').waitFor();
      assert.equal(await enregistrer.isDisabled(), true);
      assert.deepEqual(remises, [fichierRecu("ticket-1"), fichierRecu("ticket-2")]);
      assert.equal(telechargements, 1);
      assert.deepEqual(apercus, ["GET"]);
      assert.deepEqual(incidents, []);
      console.log(`GDE-L11 ${langue} ${width}px pose=${pose} OK`);
    } finally {
      await page.close();
    }
  }
} finally {
  await navigateur?.close();
  await serveur.close();
}
