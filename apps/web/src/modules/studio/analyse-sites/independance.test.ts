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
