/**
 * GeoData est autonome des projets (ADR-GEODATA-01/02, GEO 04, INV-02/03) : le module n'importe ni le client d'API
 * général, ni un contexte, une route ou un module de projet (Parcours, Atelier, Studio, Sandbox, ProjectShell) ; seul
 * `client.ts` appelle le serveur, et seulement sous `/geodata/api` ; aucun module n'importe GeoData ; le moteur
 * cartographique n'est importé que par son adaptateur, chargé à la demande ; feuille de style isolée.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { api, apiExportsDiagramme, lireAxonometrieDiagramme } from "./client";

const RACINE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(RACINE, "../..");
const fichiers = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? fichiers(p) : [p]; });
const sources = fichiers(RACINE).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.ts"));
const code = (f: string) => readFileSync(f, "utf8");
const imports = (f: string) => [...code(f).matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
const imports2 = (s: string) => [...s.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
const rel = (f: string) => relative(RACINE, f).split(sep).join("/");
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const PROJET = /(?<![\wÀ-ÿ])(projets?|projects?|projectIds?|project_ids?|ProjectShell|useProject\w*)(?![\wÀ-ÿ])/i;
const HOTE_AXONOMETRIE = "panneaux/DiagrammeAxonometrie.tsx";
const HOTE_RELIEF = "panneaux/source/VueRelief3D.tsx";
const NOYAU_AXONOMETRIE = new Set(["contour-clair", "lecteur-scene", "lignes", "lots", "picking", "ressources-gpu", "webgl2"]);
/** Chaque hôte du moteur 3D et les seules pièces du noyau qu'il emploie ; `surface-3d` n'a ni moteur ni DOM. */
const NOYAUX = new Map([
  [HOTE_AXONOMETRIE, NOYAU_AXONOMETRIE],
  [HOTE_RELIEF, new Set(["lecteur-scene", "ressources-gpu", "webgl2"])],
  ["panneaux/source/surface-3d.ts", new Set(["terrain-multiechelle"])],
]);

describe("GeoData — module autonome (GEO 04)", () => {
  it("le module existe", () => expect(sources.length).toBeGreaterThanOrEqual(8));

  it("aucun import de projet, du client d'API général, ni d'un autre module", () => {
    for (const f of sources) for (const i of imports(f)) {
      expect(i, `${rel(f)} → ${i}`).not.toMatch(/modules\/(atelier|studio|parcours|sandbox|projets-sources|pilotage|collaboration|programmation|analyses|documents|bibliotheque)|routes\/|lib\/api|@parcours\/(atelier-model|planche-model|sandbox-planche-model|domain-model)/);
      if (!i.startsWith(".")) continue;
      const chemin = relative(SRC, resolve(dirname(f), i)).split(sep).join("/");
      const moteur = "lib/moteur-3d/";
      if (chemin.startsWith(moteur)) {
        expect([...NOYAUX.keys()], `${rel(f)} → ${i}`).toContain(rel(f));
        expect(NOYAUX.get(rel(f))!.has(chemin.slice(moteur.length)), i).toBe(true);
      } else {
        // Compute B8.1 (ADR-COMPUTE-01) : primitives neutres des calculs hors du fil principal, sans module ni projet.
        expect(chemin, `${rel(f)} → ${i}`).toMatch(/^(modules\/geodata(\/|$)|lib\/sites\/menu-sites$|lib\/(use-)?saisie-gardee$|lib\/calcul\/(hote-worker|protocole-worker|cle-calcul|ordonnanceur)$|lib\/au-besoin$|lib\/maptiler$|lib\/i18n$)/);
      }
    }
  });

  // Mécanisme commun de saisie et d'envoi unique (22 décembre 2026) : admis parce qu'il ne connaît que React.
  it("le mécanisme partagé de saisie n'importe ni projet, ni client d'API, ni module", () => {
    expect(imports(join(SRC, "lib/saisie-gardee.ts"))).toEqual([]);
    expect(new Set(imports(join(SRC, "lib/use-saisie-gardee.ts")))).toEqual(new Set(["react", "./saisie-gardee"]));
  });

  // Traduction de l'interface : admise parce qu'elle ne lit que son dictionnaire. Une recherche porte sur le texte affiché.
  it("la traduction partagée n'importe que ses propres fichiers", () => {
    expect(new Set(imports(join(SRC, "lib/i18n/index.ts")))).toEqual(new Set(["./traduire", "./en.json", "./parcelle-en.json", "./dom"]));
    for (const f of ["traduire.ts", "dom.ts"]) for (const i of imports(join(SRC, "lib/i18n", f))) expect(i, f).toMatch(/^\.\/[\w-]+$/);
  });
  // Chargement à l'ouverture (PRJ-286) : admis parce qu'il ne connaît que React.
  it("le chargement au besoin n'importe que React", () => expect(imports(join(SRC, "lib/au-besoin.tsx"))).toEqual(["react"]));

  // Ordonnanceur partagé avec Studio (GWS-299) : admis parce qu'il est pur, sans React, ni réseau, ni module.
  it("l'ordonnanceur partagé n'importe que son empreinte, et GeoData l'emploie en un seul endroit", () => {
    // `budget` : un type seul (Compute), effacé à la construction.
    expect(imports(join(SRC, "lib/calcul/ordonnanceur.ts"))).toEqual(["./budget", "./empreinte"]);
    expect(imports(join(SRC, "lib/calcul/empreinte.ts"))).toEqual([]);
    expect(sources.filter((f) => imports(f).some((i) => i.endsWith("lib/calcul/ordonnanceur"))).map(rel)).toEqual(["calculs.ts"]);
  });

  it("aucune notion de projet dans le code du module", () => {
    // Seule exception : le libellé « Emplacements Projets » demandé par le maître d'ouvrage (27 novembre 2026), écrit une
    // seule fois dans `panneaux/Emplacements.tsx`. C'est un nom d'interface : aucun identifiant ni contexte de projet.
    const LIBELLE = 'export const LIBELLE_EMPLACEMENTS = "Emplacements Projets";';
    expect(code(join(RACINE, "panneaux/Emplacements.tsx"))).toContain(LIBELLE);
    // Seconde exception (SU-3, 5 décembre 2026) : le libellé « Site de projet » décidé par le maître d'ouvrage, écrit une
    // seule fois dans `panneaux/SitePrive.tsx` ; le site est privé à l'espace, sans identifiant ni contexte de projet.
    const SITE = 'export const LIBELLE_SITE_PRIVE = "Site de projet";';
    expect(code(join(RACINE, "panneaux/SitePrive.tsx"))).toContain(SITE);
    for (const f of sources) expect(sansCommentaires(code(f)).replace(LIBELLE, "").replace(SITE, ""), rel(f)).not.toMatch(PROJET);
  });

  it("serveur : seul client.ts appelle, et seulement /geodata/api", () => {
    const appels = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|EventSource/;
    expect(sources.filter((f) => appels.test(code(f))).map(rel)).toEqual(["client.ts"]);
    const client = code(join(RACINE, "client.ts"));
    expect(client).toContain('export const RACINE_API = "/geodata/api";');
    expect([...client.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]!.trim())).toEqual(["`${RACINE_API}${chemin}`"]);
    expect(client).not.toMatch(/https?:\/\//);
  });

  it("T11 (revue de A, P3) : les accès aux clés de carte hors du module sont recensés, chacun à une seule adresse", () => {
    const geodata = (s: string) => [...new Set([...s.matchAll(/\/geodata\/api\/[\w-]+/g)].map((m) => m[0]))];
    const maptiler = code(join(SRC, "lib/maptiler.ts"));
    expect(geodata(sansCommentaires(maptiler))).toEqual(["/geodata/api/cle-maptiler"]);
    expect(maptiler).toMatch(/fetch\(adresse, \{ credentials: "include", cache: "no-store", signal: annulation\.signal \}\)/);
    const fournis = code(join(SRC, "lib/fonds-fournis.ts"));
    expect(geodata(sansCommentaires(fournis))).toEqual(["/geodata/api/fonds-fournis"]);
    const parcelle = readFileSync(resolve(SRC, "../public/parcelle/index.html"), "utf8");
    expect(geodata(parcelle)).toEqual(["/geodata/api/cle-maptiler"]);
    expect(parcelle.match(/fetch\(CLE_FOURNIE_URL/g)).toEqual(["fetch(CLE_FOURNIE_URL"]);
    expect(parcelle).toContain("fetch(CLE_FOURNIE_URL+'?usage=parcelle'");
    for (const f of [maptiler, fournis]) expect(imports2(f)).not.toContainEqual(expect.stringMatching(/modules\/geodata/));
  });

  it("D-GD-60 : lit les Blocs en GET avec la seule référence exacte du quartier", async () => {
    const quartier = { coucheId: "couche/1", code: "001 & A", versionId: "v+1" };
    const selection = { ...quartier, nom: "Libellé local" };
    const reponse = { quartier, blocs: [], motif: "blocs_non_definis" };
    const appel = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(reponse));
    try {
      await expect(api.blocs(selection)).resolves.toEqual(reponse);
      expect(appel).toHaveBeenCalledTimes(1);
      const [url, options] = appel.mock.calls[0]!;
      expect(url).toBe("/geodata/api/source/blocs?coucheId=couche%2F1&code=001+%26+A&versionId=v%2B1");
      expect(options?.method ?? "GET").toBe("GET");
      expect(options?.body).toBeUndefined();
    } finally {
      appel.mockRestore();
    }
  });

  it("demande le ticket GLB sous /geodata/api avec la révision et la pose seules", async () => {
    const reponse = { id: "recu-synthetique", etat: "refuse", format: "glb", calque: null, espacementM: 1.25 };
    const appel = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(reponse));
    try {
      await expect(apiExportsDiagramme.demanderGlb("diagramme-synthetique", 2, 1.25)).resolves.toEqual(reponse);
      expect(appel).toHaveBeenCalledTimes(1);
      const [url, options] = appel.mock.calls[0]!;
      expect(url).toBe("/geodata/api/diagrammes/diagramme-synthetique/2/exports");
      expect(options?.method).toBe("POST");
      expect(JSON.parse(String(options?.body))).toEqual({ format: "glb", espacementM: 1.25 });
    } finally {
      appel.mockRestore();
    }
  });

  it("lit la géométrie de la seule révision demandée sous /geodata/api", async () => {
    const signal = new AbortController().signal;
    const appel = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ etat: "indisponible" }));
    try {
      await expect(lireAxonometrieDiagramme("diagramme-synthetique", 2, signal)).resolves.toEqual({ etat: "indisponible", refus: [] });
      expect(appel).toHaveBeenCalledTimes(1);
      const [url, options] = appel.mock.calls[0]!;
      expect(url).toBe("/geodata/api/diagrammes/diagramme-synthetique/2/axonometrie");
      expect(options?.method ?? "GET").toBe("GET");
      expect(options?.body).toBeUndefined();
      expect(options?.signal).toBe(signal);
    } finally {
      appel.mockRestore();
    }
  });

  it("le moteur cartographique n'est importé que par son adaptateur, lui-même chargé à la demande", () => {
    const parMaplibre = sources.filter((f) => imports(f).some((i) => i.startsWith("maplibre-gl"))).map(rel);
    expect(parMaplibre).toEqual(["carte/moteur-maplibre.ts"]);
    const statiques = sources.filter((f) => /from\s+["'][^"']*moteur-maplibre["']/.test(code(f)));
    expect(statiques).toEqual([]);
    expect(code(join(RACINE, "PageGeoData.tsx"))).toContain('import("./carte/moteur-maplibre")');
  });

  it("le moteur 3D n'est importé que par l'aperçu axonométrique et la vue du relief de Source, chargés à la demande", () => {
    const parThree = sources.filter(f => imports(f).some(i => i === "three" || i.startsWith("three/"))).map(rel);
    expect(parThree.sort()).toEqual([HOTE_AXONOMETRIE, HOTE_RELIEF]);
    const statiques = sources.filter(f => /from\s+["'][^"']*(DiagrammeAxonometrie|VueRelief3D)["']/.test(code(f).replace(/import type [^;]+;/g, "")));
    expect(statiques).toEqual([]);
    expect(code(join(RACINE, "panneaux/source/ModeTroisD.tsx"))).toContain('import("./VueRelief3D")');
    const apercu = code(join(RACINE, "panneaux/DiagrammeEtude.tsx"));
    expect(apercu).toContain('import("./DiagrammeAxonometrie")');
    expect(apercu).toContain('import("../etat/adaptateur-axonometrie")');
  });

  it("aucun autre module ni route n'importe GeoData (seul App.tsx le charge à la demande)", () => {
    const ailleurs = fichiers(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith(RACINE + sep) && /modules\/geodata/.test(code(f)));
    expect(ailleurs.map((f) => relative(SRC, f).split(sep).join("/"))).toEqual(["App.tsx"]);
    expect(code(join(SRC, "App.tsx"))).toContain('import("./modules/geodata/PageGeoData")');
  });

  it("feuille de style isolée sous .geodata-page", () => {
    const css = code(join(RACINE, "geodata.css")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "");
    const selecteurs = [...css.matchAll(/(?:^|[}\n])\s*([^{}@\n][^{}]*)\{/g)].map((m) => m[1]!.trim()).filter(Boolean);
    expect(selecteurs.length).toBeGreaterThan(40);
    for (const s of selecteurs) for (const un of s.split(",")) expect(un.trim(), un).toMatch(/^\.geodata-page(?![\w-])/);
  });

  it("stockage local : clés « geodata » seulement, simple confort", () => {
    const toutes = sources.map(code).join("\n");
    const cles = [...toutes.matchAll(/\bCLE_\w+\s*=\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]!);
    expect(cles.length).toBeGreaterThan(0);
    for (const c of cles) expect(c).toMatch(/^geodata\./);
  });
});

/**
 * Interface ≠ base de données (D-GD-29, règle du maître d'ouvrage) : ni la page GeoData ni son modèle pur ne contiennent
 * de donnée. Aucun fichier de données importé, aucune géométrie écrite en dur, aucune série de valeurs, aucun nom de lieu :
 * tout vient de la base, lu par l'API. Les seules valeurs admises sont techniques (projection, bornes, styles, icônes).
 */
describe("GeoData — aucune donnée dans l'interface ni dans le modèle (D-GD-29)", () => {
  const MODELE = resolve(SRC, "../../../packages/geodata-model/src");
  const tous = [...sources, ...fichiers(MODELE).filter((f) => /\.ts$/.test(f) && !f.endsWith(".test.ts"))];
  it("aucun fichier de données importé (JSON, GeoJSON, CSV, raster, tableur)", () => {
    for (const f of tous) for (const i of imports(f)) expect(i, `${rel(f)} → ${i}`).not.toMatch(/\.(json|geojson|csv|tsv|tif|tiff|gpkg|xlsx?|shp|kml|pbf)(\?.*)?$/i);
  });
  it("aucune géométrie écrite en dur (coordonnées numériques)", () => {
    for (const f of tous) expect(sansCommentaires(code(f)), rel(f)).not.toMatch(/["']?coordinates["']?\s*:\s*\[\s*\[*\s*-?\d/);
  });
  it("aucune série de valeurs codée (12 nombres ou plus à la suite)", () => {
    for (const f of tous) expect(sansCommentaires(code(f)), rel(f)).not.toMatch(/\[\s*-?\d+(\.\d+)?(\s*,\s*-?\d+(\.\d+)?){11,}\s*\]/);
  });
  it("aucun nom de région, province ou ville du référentiel écrit dans le code", () => {
    const LIEUX = /(?<![\wÀ-ÿ])(Casablanca|Rabat|Marrakech|Tanger|Fès|Fes|Meknès|Agadir|Oujda|Kénitra|Tétouan|Laâyoune|Dakhla|Zenata|Mohammedia|Béni Mellal|Settat|Safi|El Jadida|Nador)(?![\wÀ-ÿ])/;
    for (const f of tous) expect(sansCommentaires(code(f)), rel(f)).not.toMatch(LIEUX);
  });
});
