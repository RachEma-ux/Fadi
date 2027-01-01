#!/usr/bin/env node
/**
 * Extraction de l'outil Parcelle (« Parcelle — Atelier satellite », document
 * HTML embarqué en base64 dans `EMB.parcel` du prototype, chargé dans
 * l'iframe de l'étape 01) :
 *
 *   node apps/web/scripts/extract-parcelle.mjs <chemin-du-html>
 *
 * Produit `apps/web/public/parcelle/index.html` : le document tel quel
 * (Leaflet 1.9.4, proj4, JSZip, géométrie, import KML/KMZ, annotations,
 * voirie MapTiler, dossier, Design Parcel 2.0, export KML…) avec sept
 * adaptations, les deux premières étant celles que le prototype lui appliquait :
 *
 * 1. `local-files.js` (persistance localStorage « parcours-ancienne-
 *    parcelles-v1 ») est remplacé par `parcelle-bridge.js` : l'outil
 *    parle nativement une API `/api/parcels` (voir `project-files.js`)
 *    — le pont la dirige vers `/projects/<id>/parcels` de Fadi, avec
 *    les identifiants de session ;
 * 2. le point d'intégration `fileManager.init().catch(()=>{});` expose
 *    `window.ParcoursParcel = {capture, load}` et prévient la page hôte
 *    (`postMessage`), comme `flow-v62` le faisait pour transmettre la
 *    parcelle au dossier et au modèle.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { adapterCleFournie } from "./parcelle-cle-fournie.mjs";
import { adapterDepartVide } from "./parcelle-depart-vide.mjs";
import { adapterAnglais } from "./parcelle-anglais.mjs";
import { adapterExempleFictif } from "./parcelle-exemple-fictif.mjs";
import { adapterAffichage } from "./parcelle-affichage.mjs";
import { adapterResumes } from "./parcelle-resumes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = process.argv[2];
if (!htmlPath) {
  console.error("usage: extract-parcelle.mjs <Parcours_V8_19_Escalier_B_Mezzanine.html>");
  process.exit(2);
}
const html = readFileSync(htmlPath, "utf8");
const sha256 = createHash("sha256").update(html).digest("hex");
const EXPECTED_SHA = "e91492a0b382dd4ca11c20abe70f11ebe44d3bb48d2951b0b9eba9451171f0b9";
if (sha256 !== EXPECTED_SHA) {
  console.error(`Empreinte inattendue : ${sha256}`);
  process.exit(1);
}

// EMB={"parcel":"<base64>", ...} dans le bloc anonyme #3
const embAt = html.indexOf('EMB={"parcel":"');
if (embAt < 0) throw new Error("EMB.parcel introuvable");
const start = embAt + 'EMB={"parcel":"'.length;
const end = html.indexOf('"', start);
let doc = Buffer.from(html.slice(start, end), "base64").toString("utf8");
if (!doc.includes("<title>Parcelle — Atelier satellite</title>")) throw new Error("document Parcelle non reconnu");

// 1. local-files.js → pont vers l'API Fadi
const localFiles = /<script data-source="local-files\.js">[\s\S]*?<\/script>/;
if (!localFiles.test(doc)) throw new Error("local-files.js introuvable");
doc = doc.replace(localFiles, '<script src="./parcelle-bridge.js"></script>');

// 2. point d'intégration de app.js
const marker = "fileManager.init().catch(()=>{});";
if (doc.split(marker).length !== 2) throw new Error("point d'intégration absent ou multiple");
doc = doc.replace(
  marker,
  "window.ParcoursParcel={capture:captureFile,load:restoreFile,files:fileManager,ready:false};" +
    "fileManager.init().then(()=>{window.ParcoursParcel.ready=true;parent.postMessage({type:'parcelle:ready'},location.origin);})" +
    ".catch(e=>{document.getElementById('file-status').textContent='Parcelle : '+e.message;parent.postMessage({type:'parcelle:error',message:e.message},location.origin);});",
);

// 3. (T11-5) clé MapTiler fournie par la plateforme d'abord, clé personnelle mémorisée en repli
doc = adapterCleFournie(doc);

// 4. résumé d'une ligne sous le titre de chaque section pliable (état réel, sinon « Non évalué »)
doc = adapterResumes(doc);

// 5. vue de la carte gardée au changement de taille, champs du site alignés
doc = adapterAffichage(doc);

// 6. projet sans parcelle ouvert vide ; l'exemple n'y entre que sur un geste
doc = adapterDepartVide(doc);

// 7. exemple fictif ; le document ne porte plus la position de la parcelle 118
doc = adapterExempleFictif(doc);

// 8. noms saisis protégés de la traduction ; fichiers exportés dans la langue de Fadi
doc = adapterAnglais(doc);

const outDir = join(here, "..", "public", "parcelle");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "index.html"), doc);
writeFileSync(
  join(outDir, "README.md"),
  `# Outil Parcelle — extrait tel quel du prototype

Source : \`EMB.parcel\` de \`Parcours_V8_19_Escalier_B_Mezzanine.html\` (SHA-256 \`${sha256}\`),
document « Parcelle — Atelier satellite » (${doc.length} octets après adaptation). Généré par
\`apps/web/scripts/extract-parcelle.mjs\` — ne pas modifier \`index.html\` à la main.

Modules du document (attribut \`data-source\`) : vendor/leaflet.js, vendor/proj4.js, geometry.js,
satellite.js, vendor/jszip.min.js, google-earth.js, design-parcel.js, file-data.js, project-files.js,
map-format.js, parcel-annotations.js, earth-layer.js, vendor/roads-mvt.js, roads.js, roads-view.js,
road-width.js, frontage.js, dossier-panels.js, parcel-list.js, panel-folds.js, design-panel.js,
atelier-export.js, app.js — plus \`parcelle-bridge.js\` (Fadi) à la place de \`local-files.js\`.

Adaptation T11-5 (\`scripts/parcelle-cle-fournie.mjs\`) : le fond satellite se connecte d'abord avec la clé MapTiler
restreinte fournie par la plateforme (\`GET /geodata/api/cle-maptiler?usage=parcelle\`), gardée en mémoire seulement ;
la clé personnelle mémorisée sur l'appareil reste le repli, relue au moment même. À la déconnexion du compte, la
connexion satellite est coupée et une lecture en vol ne se rebranche jamais.
Le compte est comparé à celui de la session au moment de chaque géocodage et de chaque collecte.

Adaptation 4 (\`scripts/parcelle-resumes.mjs\`) : un résumé d'une ligne sous le titre de chaque section pliable, lu dans
l'état réel de la parcelle ouverte ; « Non évalué » quand la donnée manque.

Adaptation 5 (\`scripts/parcelle-affichage.mjs\`) : la carte garde son centre quand son cadre change de taille ; les champs
de « Informations du site » sont sous leur libellé.

Adaptation 6 (\`scripts/parcelle-depart-vide.mjs\`) : un projet sans parcelle s'ouvre vide et l'ouverture n'écrit rien ;
l'exemple s'affiche à la demande, marqué, et n'entre dans le projet que par « Enregistrer dans le projet ».

Adaptation 7 (\`scripts/parcelle-exemple-fictif.mjs\`) : l'exemple est « Parcelle d’exemple (fictive) », quatre bornes rondes en
mer. Le document ne porte plus la position de la parcelle 118 ; ses anciens contours se reconnaissent à leur forme. Les
parcelles déjà enregistrées avec la source \`s01\` s'ouvrent comme avant.

Adaptation 8 (\`scripts/parcelle-anglais.mjs\`) : en anglais, l'affichage est traduit par la page hôte (dictionnaire
\`src/lib/i18n/parcelle-en.json\`) ; les noms saisis ne le sont jamais ; les fichiers exportés suivent la même langue.
Envois (X-355) : \`parcelle-bridge.js\` passe par \`parent.fadiEnvoisDuCompte\`, le \`fetch\` que la page lie au compte affiché à
l'ouverture de l'outil (\`src/lib/envois-du-compte.ts\`). Une saisie ne part jamais sous un autre compte ; un refus s'affiche avec
la phrase du serveur. Ouvert seul, hors d'un projet, l'outil n'enregistre rien.

Contrat serveur attendu par \`project-files.js\`, servi par \`apps/api/src/routes/parcels.ts\` :
\`GET /projects/:id/parcels\`, \`GET|PUT|DELETE /projects/:id/parcels/:parcelId\` (révision par fichier, 409 en cas d'écriture périmée).
`,
);
console.log(`parcelle/index.html ${doc.length} o`);
