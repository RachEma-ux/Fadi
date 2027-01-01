/**
 * Sandbox n'a AUCUNE relation avec la Planche de l'étape 10 : la copie ne lit ni l'Atelier, ni son modèle, ni un serveur,
 * et n'écrit dans aucun stockage de l'Atelier (demande du maître d'ouvrage du 20 octobre 2026).
 *
 * Lot 1 (module autonome, 8ᵉ module) : l'indépendance est BIDIRECTIONNELLE. Le Sandbox n'importe rien du Studio, de
 * l'Atelier, de `@parcours/atelier-model`, de `@parcours/planche-model` ni du client d'API ; aucun fichier du Studio
 * n'importe le module Sandbox — la carte « 00 Sandbox » n'est qu'un lien d'adresse, écrit en toutes lettres.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANCIEN_CHEMIN_SANDBOX, CHEMIN_SANDBOX } from "./routes-sandbox";

const RACINE = dirname(fileURLToPath(import.meta.url));
const STUDIO = resolve(RACINE, "../studio");
const SRC = resolve(RACINE, "../..");
function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? fichiers(p) : [p];
  });
}
const sources = fichiers(RACINE).filter((f) => /\.(ts|tsx|css)$/.test(f) && !f.endsWith("independance.test.ts"));
const code = (f: string) => readFileSync(f, "utf8");
const imports = (f: string) => [...code(f).matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
/** Chemin, relatif à `src/`, visé par un import relatif ; `null` pour un paquet. */
const cible = (f: string, i: string) => (i.startsWith(".") ? relative(SRC, resolve(dirname(f), i)).split(sep).join("/") : null);
const dansSandbox = (f: string, i: string) => cible(f, i)?.startsWith("modules/sandbox") ?? false;

describe("Sandbox — Planche indépendante de l'étape 10", () => {
  it("la copie existe (outils, vue, modèle)", () => {
    expect(sources.length).toBeGreaterThan(20);
  });

  it("aucun import du Studio, de l'Atelier, de son modèle, de l'original de la Planche ni du client d'API", () => {
    for (const f of sources.filter((x) => /\.tsx?$/.test(x))) {
      for (const i of imports(f)) {
        expect(i, f).not.toMatch(/modules\/(atelier|studio)|@parcours\/atelier-model|@parcours\/planche-model|lib\/api(\/|$)|\/api"/);
        // Hors du dossier, seules les bibliothèques générales de l'application sont admises.
        const c = cible(f, i);
        // C5 029 : la page hôte seule lit les constats sous les droits du compte.
        if (f === join(RACINE, "PageSandbox.tsx") && c === "lib/revues-api") continue;
        // A10 : même entrée de relief et même panneau de lecture dans les deux scènes. Aucun client HTTP.
        if (f === join(RACINE, "planche", "Planche.tsx")
          && (c === "lib/contrats-projet/terrain-scene-a10" || c === "components/terrain-a10/PanneauRelief")) continue;
        // A11 : lecture F17 des surcouches du moteur partagé, contrat pur (aucun client HTTP).
        if ((f === join(RACINE, "planche", "Planche.tsx") || f === join(RACINE, "planche", "panneaux-f17.tsx") || f === join(RACINE, "planche", "legende-analyse.tsx")) && c === "lib/contrats-projet/superpositions-a11") continue;
        // A11 : service commun des superpositions et sa légende, purs eux aussi.
        if (["Planche.tsx", "panneaux-f17.tsx", "legende-analyse.tsx", "ombre-voisins-ui.test.ts"].some((nom) => f === join(RACINE, "planche", nom))
          && (c === "lib/moteur-3d/superpositions" || c === "components/superpositions/LegendeSuperposition")) continue;
        if (f === join(RACINE, "planche", "vue-planche.ts")
          && (c === "lib/moteur-3d/calque-relief" || c === "lib/moteur-3d/terrain-multiechelle")) continue;
        // Menu « Sites » (27 novembre 2026) : le module partagé des sites de projet, seul autre client admis (`/sites/api`).
        // ADR-MOTEUR3D-02, A6 : le lecteur autonome n'emporte que la scène commune et WebGL2.
        if (f === join(RACINE, "planche", "lecteur-presentation.tsx")
          && (c === "lib/moteur-3d/lecteur-scene" || c === "lib/moteur-3d/webgl2")) continue;
        // A12 et A16b : navigation et lecture communes aux deux panneaux de visite.
        if ((f === join(RACINE, "planche", "visite-immersive.tsx") || f === join(RACINE, "planche", "designer-visite.tsx"))
          && (c === "lib/moteur-3d/navigation-immersive" || c === "lib/moteur-3d/lecture-immersive")) continue;
        // A7 : la vue Planche réutilise la fabrique WebGL2 et la libération GPU du noyau ; A16b : l'aperçu d'un parcours passe par le lecteur commun.
        if (f === join(RACINE, "planche", "vue-planche.ts")
          && (c === "lib/moteur-3d/webgl2" || c === "lib/moteur-3d/ressources-gpu" || c === "lib/moteur-3d/lecteur-scene")) continue;
        // PLA-302 : ce qui se dessine ensemble (traits, objets, zones) et le détail selon la distance ; three.js seulement.
        if (["lib/moteur-3d/niveaux-de-detail", "lib/moteur-3d/allegement"].includes(c ?? "") && ["vue-planche.ts", "lecteur-presentation.tsx"].some((nom) => f === join(RACINE, "planche", nom))) continue;
        // A13 : les trois hôtes de la Planche et le sélecteur n'importent que le contrat pur des profils.
        if (c === "lib/moteur-3d/profils" && ["Planche.tsx", "vue-planche.ts", "lecteur-presentation.tsx", "selecteur-profils-rendu.tsx"]
          .some((nom) => f === join(RACINE, "planche", nom))) continue;
        // BD-7.4 : les envois de la Planche s'arrêtent quand le compte de l'onglet change (un signal, aucun client HTTP) ; ceux qui attendent la compression relèvent le leur.
        if (["Planche.tsx", "planches-client.ts", "consultations-client.ts", "session-dessin.ts", "envois-dessin-compte.test.ts"].some((nom) => f === join(RACINE, "planche", nom)) && c === "lib/envois-du-compte") continue;
        // Les préférences d'outils aussi, et leur essai change le compte.
        if (["usePreferencesSandbox.ts", "usePreferencesSandbox.test.ts"].some((x) => f === join(RACINE, "preferences", x)) && c === "lib/envois-du-compte") continue;
        // G1-001 : saisie décimale commune (`lib/saisie-decimale`), champ pur (React et lireNombreSaisi du modèle de la Planche), aucun client HTTP ni lien Studio ou GeoData.
        // ADR-MOTEUR3D-01, étape 2 : navigation pure du noyau.
        // ADR-COMPUTE-01, pilote B3 et B4 : l'hôte commun des Workers, son protocole et le noyau manifold partagé et sa mémoire de chargement (`lib/calcul`).
        // PLA-391 : les calculs de la Planche et ceux des autres modules prennent leur tour dans le même compte de places.
        if (c === "lib/calcul/budget") continue;
        if (c !== null && !dansSandbox(f, i)) expect(c, `${f} → ${i}`).toMatch(/^(lib\/(i18n|local-store|saisie-decimale|moteur-3d\/navigation|sites\/menu-sites|calcul\/(hote-worker|protocole-worker|manifold|memoire|worker-module))|components\/ChoixLangue)$/);
      }
    }
  });

  it("le compte commun des places de calcul n'importe rien et n'appelle aucun serveur", () => {
    const budget = join(SRC, "lib/calcul/budget.ts");
    expect(imports(budget)).toEqual([]);
    expect(code(budget)).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|EventSource|\bimport\b/);
  });

  it("serveur : seul le client des préférences (lot 5) l'appelle, et seulement à /sandbox/preferences (préférences, extensions installées, fichiers archivés)", () => {
    const appels = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|EventSource/;
    const appelants = sources.filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && appels.test(code(f))).map((f) => relative(RACINE, f).split(sep).join("/"));
    // L'isolement des Workers (scripts personnels, extensions) nomme ces fonctions pour les **retirer** : il n'en appelle aucune.
    expect(appelants).toEqual(["planche/agents-client.ts", "planche/assistant-client.ts", "planche/bibliotheque-client.ts", "planche/bibliotheque-matieres-client.ts", "planche/chiffrage-client.ts", "planche/classifications-client.ts", "planche/consultations-client.ts", "planche/emplacements-geodata.ts", "planche/exigences-client.ts", "planche/fonds-client.ts", "planche/import-traitements.ts", "planche/isolement-worker.ts", "planche/nuanciers-client.ts", "planche/planches-client.ts", "planche/polices-pdf.ts", "planche/presentations-client.ts", "planche/projections-client.ts", "planche/references-client.ts", "planche/session-dessin.ts", "planche/telemetre-client.ts", "planche/terrain-geodata.ts", "planche/textures-client.ts", "preferences/client.ts"]);
    // Originaux des fonds calés (cas 4, lot C4 ; décision du 27 novembre 2026) : archivés tels quels sous /sandbox/fonds, seule adresse.
    const fonds = code(join(RACINE, "planche/fonds-client.ts"));
    expect(fonds).toContain('export const ADRESSE_FONDS = "/sandbox/fonds";');
    expect([...fonds.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["ADRESSE_FONDS"]);
    expect(fonds).not.toMatch(/https?:\/\//);
    // Références verrouillées (cas 4, lot C4, étape 3) : fichiers rangés et relus sous /sandbox/references, seule adresse.
    const references = code(join(RACINE, "planche/references-client.ts"));
    expect(references).toContain('export const ADRESSE_REFERENCES = "/sandbox/references";');
    expect([...references.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["adresse"]);
    expect(references).toContain("requeteReference(ADRESSE_REFERENCES,");
    expect(references).toContain('requeteStep(`${ADRESSE_REFERENCES}/lire-step`,');
    expect(references).toContain('requeteStepAvecReprises(`${ADRESSE_REFERENCES}/${encodeURIComponent(id)}/scene-step`,');
    expect(references).not.toMatch(/https?:\/\//);
    // Agents de la Planche (F23, lot 1) : jetons et journal de la personne sous /sandbox/agents seulement ; le jeton
    // n'est gardé nulle part dans le navigateur.
    const agents = code(join(RACINE, "planche/agents-client.ts"));
    expect(agents).toContain('export const ADRESSE_AGENTS = "/sandbox/agents";');
    expect([...agents.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["`${ADRESSE_AGENTS}${chemin}`"]);
    expect(agents).not.toMatch(/https?:\/\/|localStorage|sessionStorage|indexedDB/);
    // Bibliothèque d'éléments (écart 8, 28.11.2026) : murs, portes, fenêtres lus sous /sandbox/bibliotheque seulement, aucun codé.
    const bibliotheque = code(join(RACINE, "planche/bibliotheque-client.ts"));
    expect(bibliotheque).toContain('export const ADRESSE_BIBLIOTHEQUE = "/sandbox/bibliotheque";');
    expect([...bibliotheque.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["ADRESSE_BIBLIOTHEQUE", "API_BOIS"]);
    expect(bibliotheque).toContain('export const API_BOIS = "/sandbox/bibliotheque/bois";');
    expect(bibliotheque).not.toMatch(/https?:\/\//);
    // Bibliothèque de matières (F12, lot 2) : lue sous /sandbox/bibliotheque/matieres seulement, aucune codée ; la dernière
    // liste lue est gardée sous une clé « sandbox » pour le hors-ligne.
    const matieres = code(join(RACINE, "planche/bibliotheque-matieres-client.ts"));
    expect(matieres).toContain('export const ADRESSE_MATIERES = "/sandbox/bibliotheque/matieres";');
    // (F12, lot 5a) Images des textures : lues par leur empreinte sous /sandbox/bibliotheque/textures seulement.
    expect(matieres).toContain("`/sandbox/bibliotheque/textures/${empreinte}`");
    expect([...matieres.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["ADRESSE_MATIERES", "adresse"]);
    expect(matieres).not.toMatch(/https?:\/\//);
    // Textures des matières (F12, lot 5c, repris de #699) : originaux et dérivés lus et déposés sous /sandbox/textures seulement.
    const textures = code(join(RACINE, "planche/textures-client.ts"));
    expect(textures).toContain('export const ADRESSE_TEXTURES = "/sandbox/textures";');
    expect([...textures.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["`${ADRESSE_TEXTURES}${chemin}`"]);
    expect(textures).not.toMatch(/https?:\/\//);
    // Nuanciers (F12, lot 3) : teintes lues sous /sandbox/bibliotheque/nuanciers seulement, aucune codée (RAL et NCS sous
    // licence) ; la dernière liste lue est gardée sous une clé « sandbox » pour le hors-ligne.
    const nuanciers = code(join(RACINE, "planche/nuanciers-client.ts"));
    expect(nuanciers).toContain('export const ADRESSE_NUANCIERS = "/sandbox/bibliotheque/nuanciers";');
    expect([...nuanciers.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["ADRESSE_NUANCIERS"]);
    expect(nuanciers).not.toMatch(/https?:\/\//);
    // Tables de classification (F16, lot 4) : cherchées sous /sandbox/classifications seulement, aucune codée.
    const classifications = code(join(RACINE, "planche/classifications-client.ts"));
    expect(classifications).toContain('export const ADRESSE_CLASSIFICATIONS = "/sandbox/classifications";');
    expect([...classifications.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["`${ADRESSE_CLASSIFICATIONS}?q=${encodeURIComponent(texte.slice(0"]);
    expect(classifications).not.toMatch(/https?:\/\//);
    // Exigences BIM (F16, lot 5) : ensembles lus sous /sandbox/exigences seulement, aucun codé.
    const exigences = code(join(RACINE, "planche/exigences-client.ts"));
    expect(exigences).toContain('export const ADRESSE_EXIGENCES = "/sandbox/exigences";');
    expect([...exigences.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["ADRESSE_EXIGENCES"]);
    expect(exigences).not.toMatch(/https?:\/\//);
    // Profils des télémètres laser (cas 4, lot C1, étape 3) : lus sous /sandbox/telemetres seulement, aucun codé ; toute
    // marque : profils appris ou saisis rangés et oubliés, services Bluetooth lus et complétés, toujours sous cette adresse.
    const telemetres = code(join(RACINE, "planche/telemetre-client.ts"));
    expect(telemetres).toContain('export const ADRESSE_TELEMETRES = "/sandbox/telemetres";');
    expect([...telemetres.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["`${ADRESSE_TELEMETRES}/profils`", "`${ADRESSE_TELEMETRES}/services`", "`${ADRESSE_TELEMETRES}/profils`", "`${ADRESSE_TELEMETRES}/profils/${encodeURIComponent(id", "`${ADRESSE_TELEMETRES}/services`"]);
    expect(telemetres).not.toMatch(/https?:\/\//);
    // Projection des fichiers KML / KMZ (cas 4, lot C4, étape 7b) : coordonnées envoyées à /sandbox/projections seulement.
    const projections = code(join(RACINE, "planche/projections-client.ts"));
    expect(projections).toContain('export const ADRESSE_PROJECTIONS = "/sandbox/projections";');
    // Cas 2, lot 5 (n° 92) : la liste fermée des systèmes connus se lit sous la même adresse.
    expect([...projections.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["ADRESSE_PROJECTIONS", "`${ADRESSE_PROJECTIONS}/systemes`"]);
    expect(projections).not.toMatch(/https?:\/\//);
    // Planches enregistrées sur le serveur (écart 7, option A du 29.11.2026) : sous /sandbox/planches seulement.
    const planches = code(join(RACINE, "planche/planches-client.ts"));
    expect(planches).toContain('export const ADRESSE_PLANCHES = "/sandbox/planches";');
    expect([...planches.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["adresse"]);
    expect(planches).not.toMatch(/https?:\/\//);
    // Liens de consultation (cas 4, étape 7d) : copie figée créée, listée, révoquée sous /sandbox/consultations, lue sans
    // compte sous /consultation/api ; ces deux adresses seules, sans adresse absolue.
    const consultations = code(join(RACINE, "planche/consultations-client.ts"));
    expect(consultations).toContain('export const ADRESSE_CONSULTATIONS = "/sandbox/consultations";');
    expect(consultations).toContain('export const ADRESSE_CONSULTATION_PUBLIQUE = "/consultation/api";');
    expect([...consultations.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["adresse"]);
    expect(consultations).not.toMatch(/https?:\/\//);
    // Présentations 3D publiées (cas 4, lot C2, étape 5) : publiées, listées, révoquées sous /sandbox/presentations, lues
    // sous /presentation/api (compte connecté, organisations du propriétaire) ; le lecteur hors ligne est lu à côté de
    // l'application ; aucune adresse absolue.
    const presentations = code(join(RACINE, "planche/presentations-client.ts"));
    expect(presentations).toContain('export const ADRESSE_PRESENTATIONS = "/sandbox/presentations";');
    expect(presentations).toContain('export const ADRESSE_LECTURE_PRESENTATION = "/presentation/api";');
    expect(presentations).toContain('export const ADRESSE_LECTEUR_HORS_LIGNE = "/hors-ligne/lecteur-hors-ligne";');
    expect([...presentations.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["adresse", "`${ADRESSE_LECTEUR_HORS_LIGNE}${extension}`"]);
    expect(presentations).not.toMatch(/https?:\/\//);
    // « Emplacements Projets » (27 novembre 2026) : lecture seule des emplacements enregistrés dans GeoData, à cette seule adresse.
    const geodata = code(join(RACINE, "planche/emplacements-geodata.ts"));
    expect(geodata).toContain('export const ADRESSE_EMPLACEMENTS_GEODATA = "/geodata/api/emplacements";');
    expect([...geodata.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["adresse"]);
    expect(geodata).not.toMatch(/https?:\/\/|method:/);
    // Terrain du site (cas 4, lot C3, étape 1) : lecture seule des services de terrain publiés par GeoData (profil, point).
    const terrain = code(join(RACINE, "planche/terrain-geodata.ts"));
    expect(terrain).toContain('export const ADRESSE_TERRAIN_GEODATA = "/geodata/api/terrain";');
    expect([...terrain.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["adresse"]);
    // G21-b : contours d'une couche du contexte K1 pour la découpe laser (lecture seule, six usages relus au serveur).
    expect([...terrain.matchAll(/appel\(`\$\{ADRESSE_TERRAIN_GEODATA\}\/([\w/]+)/g)].map((m) => m[1])).toEqual(["k1", "k1/contours", "profil", "jeux", "point"]);
    // E79 : zone des jeux et point pointé partent dans le corps ; aucune position dans une adresse.
    expect(terrain.match(/method: "POST"/g)).toHaveLength(5);
    expect(terrain).not.toMatch(/URLSearchParams|\?(?:lon|lat|ouest)=/);
    expect(terrain).toContain("controleProfil.verifierRecuProfil(lecture, version, produit)");
    expect(terrain).toContain("controleProfil.versionDuProfil(jeu)");
    expect(terrain).not.toMatch(/https?:\/\//);
    // (C2, D2a) Police libre des PDF de feuilles : deux fichiers statiques sous /polices, lus seulement (GET), rien d'envoyé.
    const polices = code(join(RACINE, "planche/polices-pdf.ts"));
    expect(polices).toContain('normale: "/polices/LiberationSans-Regular.ttf", grasse: "/polices/LiberationSans-Bold.ttf"');
    expect([...polices.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["adresse"]);
    expect(polices).not.toMatch(/https?:\/\/|method:/);
    // (F15.7) Lecteur FBX : les traitements d'import (Worker, ou exécution directe sans Worker module, B8.3) lisent seulement
    // leur module WASM livré avec l'application (même origine), rien d'envoyé.
    const importWorker = code(join(RACINE, "planche/import-traitements.ts"));
    expect([...importWorker.matchAll(/fetch\(([^)]+\))/g)].map((m) => m[1]!.trim())).toEqual(['new URL("./fadi-fbx.wasm",import.meta.url)']);
    expect(importWorker).not.toMatch(/https?:\/\/|method:/);
    // Dessiner à plusieurs (cas 4, lot C1, étape 6 ; option 11a : membres du projet seuls) : la liste des projets du compte
    // et de leurs membres, les sessions de dessin d'un projet et leur canal ; ces adresses seules, sans adresse absolue.
    const session = code(join(RACINE, "planche/session-dessin.ts"));
    // F19, lot 4 : réserver et libérer un objet passent par l'adresse de la session (deux appels de plus).
    expect([...session.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["a"]);
    const adresses = [...session.matchAll(/this\.appel, (["`]?[^,()]+)/g)].map((m) => m[1]!.trim());
    expect(adresses).toHaveLength(12);
    for (const a of adresses) expect(["\"/projects\"", "`/projects/${encodeURIComponent", "adresseSessions", "`${adresseSession"], a).toContain(a);
    expect(session).toContain("const adresseSessions = (projet: string) => `/projects/${encodeURIComponent(projet)}/sessions-dessin`;");
    expect(session).toContain("`${loc.protocol === \"https:\" ? \"wss\" : \"ws\"}://${loc.host}/temps-reel-dessin`");
    expect(session).not.toMatch(/https?:\/\//);
    for (const f of ["planche/scripts-planche.worker.ts", "planche/extension-planche.worker.ts"]) {
      expect(code(join(RACINE, f)), f).toMatch(/for \(const nom of RETIRES\) retirer\(nom\);/);
      expect(code(join(RACINE, f)), f).toMatch(/avantExecution: fermerLecteurs/);
      expect(code(join(RACINE, f)), f).not.toMatch(/https?:\/\/|\bimport\s*\(/);
    }
    const worker = code(join(RACINE, "planche/isolement-worker.ts"));
    const retires = /const RETIRES = \[([\s\S]*?)\] as const;/.exec(worker)?.[1] ?? "";
    for (const nom of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches", "Worker"]) expect(retires, nom).toContain(`"${nom}"`);
    const horsListe = worker.replace(/const RETIRES = \[[\s\S]*?\] as const;/, "").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    expect(horsListe).not.toMatch(appels);
    expect(horsListe).not.toMatch(/https?:\/\/|\bimport\s*\(/);
    const client = code(join(RACINE, "preferences/client.ts"));
    expect(client).toContain('export const ADRESSE_PREFERENCES = "/sandbox/preferences";');
    expect(client).toContain('export const ADRESSE_EXTENSIONS = "/sandbox/preferences/extensions";');
    // Protocole des extensions 1.2 (27 novembre 2026) : archivage en base des fichiers de données ouverts par une extension.
    expect(client).toContain('export const ADRESSE_FICHIERS = "/sandbox/preferences/fichiers";');
    expect([...client.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["`${ADRESSE_FUSEAU_SOLAIRE}?${query}`", "ADRESSE_PREFERENCES", "ADRESSE_EXTENSIONS", "`${ADRESSE_EXTENSIONS}/escaliers/preuve`", "`${ADRESSE_EXTENSIONS}/catalogue`", "`${ADRESSE_EXTENSIONS}/${id}`", "ADRESSE_FICHIERS", "`${ADRESSE_FICHIERS}?extension=${extension}`", "`${ADRESSE_FICHIERS}/${id}`", "`${ADRESSE_PROFILS_IMPRESSION}${requete}`"]);
    expect(client).toContain('export const ADRESSE_PROFILS_IMPRESSION = "/sandbox/preferences/profils-impression";');
    expect(client).not.toMatch(/https?:\/\//);
  });

  it("le modèle de la Planche vient du paquet copié, jamais de l'original", () => {
    const uses = sources.filter((f) => /\.tsx?$/.test(f)).flatMap((f) => imports(f)).filter((i) => i.startsWith("@parcours/"));
    expect(new Set(uses)).toEqual(new Set(["@parcours/sandbox-planche-model"]));
  });

  it("stockage propre : préférences, précision et brouillon sous des clés « sandbox »", () => {
    const toutes = sources.filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts")).map(code).join("\n");
    const cles = [...toutes.matchAll(/\bCLE\w*(?::\s*\w+)?\s*=\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]!);
    expect(cles.length).toBeGreaterThan(0);
    for (const c of cles) expect(c, c).toMatch(/sandbox/);
  });

  it("feuilles de style isolées : la Planche sous .sandbox-planche, la page sous .sandbox-page", () => {
    for (const [nom, racine] of [["sandbox.css", "sandbox-planche"], ["page-sandbox.css", "sandbox-page"]] as const) {
      const css = code(join(RACINE, nom)).replace(/\/\*[\s\S]*?\*\//g, "");
      const selecteurs = [...css.matchAll(/(?:^|[}\n])\s*([^{}@\n][^{}]*)\{/g)].map((m) => m[1]!.trim()).filter((s) => s && !/^\d+%|^(from|to)$/.test(s));
      expect(selecteurs.length, nom).toBeGreaterThan(nom === "sandbox.css" ? 100 : 5);
      for (const s of selecteurs) for (const un of s.split(",")) expect(un.trim(), `${nom} : ${un}`).toMatch(new RegExp(`^\\.${racine}(?![\\w-])`));
    }
  });
});

describe("Sandbox — module autonome (lot 1)", () => {
  it("aucun fichier du Studio n'importe le module Sandbox", () => {
    const studio = fichiers(STUDIO).filter((f) => /\.tsx?$/.test(f));
    expect(studio.length).toBeGreaterThan(50);
    for (const f of studio) for (const i of imports(f)) {
      expect(i, f).not.toMatch(/modules\/sandbox/);
      expect(dansSandbox(f, i), `${f} → ${i}`).toBe(false);
    }
  });

  it("la carte « 00 Sandbox » n'est qu'un lien : le Studio écrit l'adresse du Sandbox en toutes lettres", () => {
    expect(CHEMIN_SANDBOX).toBe("/sandbox");
    expect(code(join(STUDIO, "routes-studio.ts"))).toContain(`cheminSandboxStudio = (): string => "${CHEMIN_SANDBOX}"`);
    expect(code(join(STUDIO, "console/cartes.ts"))).toMatch(/chemin: cheminSandboxStudio\(\)/);
  });

  it("l'ancienne adresse de la Console redirige vers le Sandbox, sans charger la Planche dans le Studio", () => {
    expect(ANCIEN_CHEMIN_SANDBOX).toBe("/studio/console/sandbox");
    const shell = code(join(STUDIO, "StudioShell.tsx"));
    expect(shell).toMatch(/route\.vue === "console-sandbox"\) return <Navigate to=\{cheminSandboxStudio\(\)\} replace \/>/);
    expect(fichiers(STUDIO).some((f) => /SandboxPlanche|PageSandbox/.test(code(f)))).toBe(false);
  });
});

/**
 * Chantier Axes (AX-D2, scénarios AX18 et AX19) : le contexte de travail, les repères enregistrés et l'origine de
 * composant vivent dans le Sandbox seul. Le dessin 2D du Studio reste un document 2D indépendant : il n'importe ni le
 * Sandbox ni son modèle, et ne porte aucun contexte de travail 3D caché.
 */
describe("Axes — frontières (AX18, AX19)", () => {
  const studio = fichiers(STUDIO).filter((f) => /\.tsx?$/.test(f));
  it("aucun fichier du Studio n'importe le modèle du Sandbox (repères, contexte de travail)", () => {
    for (const f of studio) for (const i of imports(f)) expect(i, f).not.toMatch(/@parcours\/sandbox-planche-model|modules\/sandbox/);
  });
  it("le dessin 2D du Studio (planche2d) ne porte ni contexte de travail ni plan de travail 3D", () => {
    const planche2d = studio.filter((f) => f.includes(`${sep}planche2d${sep}`));
    expect(planche2d.length).toBeGreaterThan(0);
    for (const f of planche2d) expect(code(f), f).not.toMatch(/ContexteTravail|repereTravail|planDeTravail|REPERE_DU_MODELE/);
  });
  it("la barre « Axes et repères » est propre au Sandbox (aucune copie dans l'Atelier ni le Studio)", () => {
    const ailleurs = [...studio, ...fichiers(resolve(RACINE, "../atelier")).filter((f) => /\.tsx?$/.test(f))];
    for (const f of ailleurs) expect(code(f), f).not.toMatch(/BarreReperes|PanneauReperes|PanneauOrigineComposant/);
  });
});
