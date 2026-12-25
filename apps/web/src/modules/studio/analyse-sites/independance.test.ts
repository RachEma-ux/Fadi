import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const lire = (fichier: string) => readFileSync(new URL(fichier, import.meta.url), "utf8");

it("limite les études de Studio 05 au client API partagé et à la mémoire du composant", () => {
  const persistance = lire("./PersistanceEtude.tsx");

  expect(persistance).toContain('const API_ETUDES = "/studio05/api/studies";');
  expect(persistance).toContain('import { ApiError, apiRequest } from "../../../lib/api";');
  expect(persistance).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery)\b/);
  expect(persistance).not.toMatch(/["'`]\/projects(?:\/|["'`])/);
});

it("lit les versions natives et revalide le couple dans la mémoire de l’onglet Données", () => {
  const panneau = lire("./PanneauReferences.tsx");
  expect(panneau).toContain('"/geodata/api/catalogue"');
  expect(panneau).toContain('"/geodata/api/couches/"');
  expect(panneau).toContain('cache: "no-store"');
  expect(panneau).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  expect(panneau).not.toMatch(/["'`]\/projects(?:\/|["'`])/);
});

it("limite L04a aux lectures Sites, Zones et au profil terrain en mémoire", () => {
  const contexte = lire("./TerrainEtContexte.tsx");
  const profil = lire("./ProfilTerrain.tsx");
  expect(contexte).toContain('import { listerSites, lireSite, type ResumeSite, type SiteOuvert } from "../../../lib/sites/client";');
  expect(contexte).toContain('"/geodata/api/zones"');
  expect(profil).toContain('"/geodata/api/terrain/profil"');
  expect(profil).toContain('method: "POST"');
  expect(contexte + profil).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  expect(contexte + profil).not.toMatch(/\/projects|\/studio05\/api|configuration\.references/);
});

it("lit la version GeoData retenue et garde le ratio de couverture en mémoire", () => {
  const ratios = lire("./RatiosSpatiaux.tsx");
  expect(ratios).toContain('from "../../../lib/api"');
  expect(ratios).toContain('/geodata/api/catalogue');
  expect(ratios).toContain('"/geodata/api/ratios-spatiaux"');
  expect(ratios).toContain('cache: "no-store"');
  expect(ratios).toContain("AbortController");
  expect(ratios).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  expect(ratios).not.toMatch(/\/projects|\/studio05\/api/);
  // ASP-L15d : la conservation de la mesure passe par Analyser (recit-raccord), qui seul parle à l'étude.
  expect(lire("./recit-raccord.tsx")).toContain('"/studio05/api/studies/"');
});

it("lit le contour Situation par le client commun avec le couple exact en mémoire", () => {
  const situation = lire("./SituationEtude.tsx");
  const adaptateur = lire("./situation-etude.ts");
  expect(situation).toContain('from "../../../lib/api"');
  expect(situation).toContain('"/geodata/api/zones"');
  expect(situation).toContain('cache: "no-store"');
  expect(situation).toContain("AbortController");
  expect(adaptateur).toContain('from "@parcours/geodata-model"');
  expect(situation + adaptateur).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery)\b/);
  expect(situation + adaptateur).not.toMatch(/\/projects|\/studio05\/api|\/geodata\/api\/(?:analyses|ratios-spatiaux)/);
});

it("limite les palettes de Présenter au moteur partagé et à l’API personnelle Colorgram", () => {
  const editeur = lire("./ColorgramEtude.tsx");
  const palette = lire("./palette-presentation.ts");
  expect(editeur).toContain('from "../../../lib/api"');
  expect(editeur).toContain('"/geodata/api/colorgram/palettes"');
  expect(editeur).toContain('cache: "no-store"');
  expect(editeur).toContain("AbortController");
  expect(palette).toContain('from "@parcours/geodata-model"');
  expect(editeur + palette).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery)\b/);
  expect(editeur + palette).not.toMatch(/\/projects|\/studio05\/api|\/geodata\/api\/(?:analyses|ratios-spatiaux)/);
});

it("Livrer ne lit la liste des projets que dans le geste « Rattacher à un projet »", () => {
  const livrer = lire("./LivrerEtude.tsx");
  // Une seule lecture de /projects dans l'onglet, et elle se trouve dans `lireProjets`.
  expect(livrer.match(/["'`]\/projects(?:\/|["'`])/g)).toEqual(['"/projects"']);
  const geste = livrer.slice(livrer.indexOf("const lireProjets = () => {"));
  expect(geste.slice(0, geste.indexOf("\n  };")).match(/["'`]\/projects["'`]/g)).toHaveLength(1);
  // `lireProjets` n'est déclenché que par le bouton du geste, jamais par un effet.
  expect(livrer.match(/\blireProjets\b/g)).toHaveLength(2);
  expect(livrer).toMatch(/onClick=\{lireProjets\}[^>]*data-livrer-lire-projets/);
  // Les autres modules du client Livrer n'appellent pas /projects.
  expect(lire("./livrer-client.ts")).not.toMatch(/["'`]\/projects(?:\/|["'`])/);
});

it("T12-5 · Contextes GeoData : client API partagé et modèle pur seulement, jamais le module GeoData", () => {
  const ecran = lire("./ContextesGeoData.tsx");
  const ops = lire("./contextes-geodata.ts");
  expect(ecran).toContain('import { ApiError, apiRequest } from "../../../lib/api";');
  expect(ops).toContain('export const API_JEUX_CONTEXTE = "/geodata/api/contexte/jeux";');
  for (const s of [ecran, ops]) {
    expect(s).not.toMatch(/modules\/geodata|from "\.\.\/\.\.\/geodata/);
    expect(s).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
    expect(s).not.toMatch(/["'`]\/projects(?:\/|["'`])|\/studio05\/api/);
  }
  expect([...ops.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1])).toEqual(["@parcours/geodata-model", "@parcours/domain-model"]);
});

it("T12-5b · les jeux de contexte retenus ne partent jamais dans un fichier exporté du brouillon", () => {
  const ecran = lire("./AnalyseSites.tsx");
  expect(ecran).toContain("const { contexteSite: _contexte, contextesGeoData: _jeux, ...documentLocal } = brouillon;");
  expect(ecran).toContain("const brouillon: BrouillonEtude = avecContextesGeoData({");
});

it("limite le champ environnemental au contexte et à l’échantillon GeoData de la révision sélectionnée", () => {
  const champ = lire("./ChampEnvironnement.tsx");
  expect(champ).toContain('from "../../../lib/api"');
  expect(champ).toContain('"/geodata/api/champs"');
  expect(champ).toContain('vue: "contexte"');
  expect(champ).toContain('"/echantillon", { method: "POST"');
  expect(champ).toContain('cache: "no-store"');
  expect(champ).toContain("AbortController");
  expect(champ).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  // Un seul POST : la lecture au point, dont la position ne part pas dans l'adresse.
  expect(champ.match(/method: "POST"/g)).toHaveLength(1);
  expect(champ).not.toMatch(/\/projects|\/studio05\/api|\bprojectId\b|method: "(?:PUT|PATCH|DELETE)"/);
});

it("limite Eau et risques et Règles et contraintes à la lecture GeoData de la révision retenue", () => {
  const panneau = lire("./ContraintesSite.tsx");
  const client = lire("./contraintes-client.ts");
  expect(panneau).not.toMatch(/\bapiRequest\b/);
  expect(client).toContain('from "../../../lib/api"');
  expect(client).toContain('"/geodata/api/catalogue"');
  expect(client).toContain('"/geodata/api/contraintes-site?"');
  expect(client.match(/cache: "no-store"/g)).toHaveLength(2);
  expect(panneau).toContain("AbortController");
  expect(panneau + client).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  expect(panneau + client).not.toMatch(/\/projects|\/studio05\/api|\bprojectId\b|method: "(?:POST|PUT|PATCH|DELETE)"/);
});

it("limite L07 à la lecture du site retenu et au calcul solaire en mémoire", () => {
  const soleil = lire("./SoleilSite.tsx");
  const noyau = lire("./soleil.ts");
  expect(soleil).toContain('import { lireSite, type SiteOuvert } from "../../../lib/sites/client";');
  expect(noyau).toContain('from "@parcours/core-geometry";');
  expect(soleil + noyau).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery|listerSites)\b/);
  expect(soleil + noyau).not.toMatch(/\/projects|\/studio05\/api|\/geodata\/api/);
});

it("limite L08 au client API partagé, à la lecture du site retenu et à la route de mobilité", () => {
  const mobilite = lire("./MobiliteServices.tsx");
  expect(mobilite).toContain('import { ApiError, apiRequest } from "../../../lib/api";');
  expect(mobilite).toContain('import { lireSite, type SiteOuvert } from "../../../lib/sites/client";');
  expect(mobilite).toContain('"/geodata/api/studio05/mobilite"');
  expect(mobilite).toContain("/geodata/api/catalogue?debut=");
  expect(mobilite).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery|listerSites)\b/);
  expect(mobilite).not.toMatch(/\/projects|\/studio05\/api/);
});

it("limite L11 au client API partagé, aux sources de scénarios et aux reçus de l’étude", () => {
  const scenarios = lire("./ScenariosSite.tsx");
  expect(scenarios).toContain('import { ApiError, apiRequest } from "../../../lib/api";');
  expect(scenarios).toContain('"/studio05/api/scenarios/sources/"');
  expect(scenarios).toContain('"/studio05/api/studies/"');
  expect(scenarios).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  expect(scenarios).not.toMatch(/["'`]\/projects(?:\/|["'`])|\/sandbox\/planches/);
});

it("borne Comparer à la restitution en mémoire et à la lecture de la révision Studio 05", () => {
  const panneau = lire("./ComparerEtude.tsx");
  const client = lire("./comparaison-client.ts");

  expect(panneau).not.toMatch(/\b(?:apiRequest|evaluerComparaison)\b/);
  expect(client).toMatch(/import\s*\{[^}]*\bapiRequest\b[^}]*\}\s*from\s*"\.\.\/\.\.\/\.\.\/lib\/api"/);
  expect(client).toContain("/studio05/api/studies");
  expect(client).toContain("/versions/");
  expect(client).toContain('cache: "no-store"');
  expect(client).toMatch(/\bsignal\b/);
  expect(client).not.toMatch(/\b(?:evaluerComparaison|POST|PUT|DELETE|PATCH)\b/);
  expect(panneau + client).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  expect(panneau + client).not.toMatch(/\/projects|\/geodata\/api|\/sites\/api/);
});

it("limite les variantes de Comparer aux zones, au catalogue GeoData et aux mesures de l’étude", () => {
  const client = lire("./variantes-client.ts");
  const panneau = lire("./VariantesEtude.tsx");
  expect(client).toContain('from "../../../lib/api"');
  expect(client).toContain('"/geodata/api/zones"');
  expect(client).toContain('"/geodata/api/catalogue"');
  expect(client).toContain('"/studio05/api/methodes-comparaison"');
  expect(client).toContain("/mesures-variantes");
  expect(panneau).not.toMatch(/\bapiRequest\b/);
  expect(panneau + client).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery|useInfiniteQuery)\b/);
  expect(panneau + client).not.toMatch(/["'`]\/projects(?:\/|["'`])|\bprojectId\b/);
});
