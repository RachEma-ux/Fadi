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

it("limite L07 à la lecture du site retenu et au calcul solaire en mémoire", () => {
  const soleil = lire("./SoleilSite.tsx");
  const noyau = lire("./soleil.ts");
  expect(soleil).toContain('import { lireSite, type SiteOuvert } from "../../../lib/sites/client";');
  expect(noyau).toContain('from "@parcours/sandbox-planche-model/soleil";');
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
