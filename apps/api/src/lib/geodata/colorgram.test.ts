/**
 * Colorgram CG-C — contrôles serveur purs (sans base) et chargement du catalogue sur un exécuteur simulé :
 * entrées hostiles, liste blanche des champs (aucune clé de fournisseur rangée), bornes, compatibilité des anciennes
 * cartes, fichiers livrés (23 ambiances, 120 palettes de démonstration sourcées) valides, idempotence par empreinte.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { appliquer, COLORGRAM_MOODS, COLORGRAM_ROLES, createColorgramSession, editColorgramSession, originalColorgramPalette, resolvePalette, type SessionColorgram } from "@parcours/geodata-model";
import {
  chargerCatalogueDans, CHEMIN_AMBIANCES, CHEMIN_PALETTES_DEMO, COLORGRAM_SESSION_OCTETS_MAX, controlerNom, controlerPalette,
  controlerSession, controlerStyleCarte, lireFichierAmbiances, lireFichierPalettesDemo, lireFichiersCatalogue, lireStyleCarte,
  ligneBilanCatalogueColorgram, SCHEMA_AMBIANCES, SCHEMA_PALETTES_DEMO,
} from "./colorgram.js";
import type { Executeur } from "./archive-fichiers.js";

const DOSSIER = fileURLToPath(new URL("../../../../../docs/geodata/sources/", import.meta.url));
const meta = (id: string) => ({ id, at: "2026-12-05T17:00:00.000Z", action: id });

function sessionEditee(carte = "gdcarte_1"): SessionColorgram {
  const s = createColorgramSession(carte, "3", meta("h0"));
  const id = s.draft.colors[0]!.id;
  const e = editColorgramSession(s, { type: "modifier", id, hex: "#123456" }, meta("h1"));
  if (!e.ok) throw new Error(e.path);
  const v = editColorgramSession(e.value, { type: "verrouiller", id, locked: true }, meta("h2"));
  if (!v.ok) throw new Error(v.path);
  return appliquer(v.value);
}

describe("Colorgram CG-C — session de brouillon", () => {
  it("accepte une session valide et la réhydrate exactement (HEX, verrous, historique, curseur)", () => {
    const s = sessionEditee();
    const v = controlerSession("gdcarte_1", JSON.parse(JSON.stringify(s)));
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.valeur).toEqual(s);
  });

  it("refuse une autre carte, un identifiant hostile, un non-objet, une session trop volumineuse ou corrompue", () => {
    const s = sessionEditee();
    expect(controlerSession("gdcarte_2", s)).toMatchObject({ ok: false, champ: "session", detail: "mapId" });
    expect(controlerSession("../x", s)).toMatchObject({ ok: false, champ: "carte" });
    expect(controlerSession("gdcarte_1", "texte")).toMatchObject({ ok: false });
    expect(controlerSession("gdcarte_1", [s])).toMatchObject({ ok: false });
    expect(controlerSession("gdcarte_1", null)).toMatchObject({ ok: false });
    expect(controlerSession("gdcarte_1", { ...s, bourrage: "x".repeat(COLORGRAM_SESSION_OCTETS_MAX) })).toMatchObject({ ok: false, detail: "session trop volumineuse" });
    expect(controlerSession("gdcarte_1", { ...s, draft: { ...s.draft, colors: [{ id: "a", hex: "#zzzzzz", locked: false }] } })).toMatchObject({ ok: false });
    expect(controlerSession("gdcarte_1", { ...s, cursor: 99 })).toMatchObject({ ok: false, detail: "cursor" });
    // Style appliqué falsifié (ne correspond pas à la palette appliquée) : refusé.
    expect(controlerSession("gdcarte_1", { ...s, appliedStyle: { ...s.appliedStyle, roles: { ...s.appliedStyle.roles, ground: "#000000" } } })).toMatchObject({ ok: false });
  });

  it("ne range aucun champ inconnu : clé de fournisseur, fond ou URL de tuiles sont écartés", () => {
    const s = sessionEditee();
    const hostile = { ...s, cleFournisseur: "sk-secret", fond: "maptiler", draft: { ...s.draft, apiKey: "sk-secret", colors: s.draft.colors.map((c) => ({ ...c, tuiles: "https://x/{z}" })) } };
    const v = controlerSession("gdcarte_1", hostile);
    expect(v.ok).toBe(true);
    const texte = JSON.stringify(v.ok ? v.valeur : null);
    expect(texte).not.toMatch(/sk-secret|maptiler|tuiles|cleFournisseur|apiKey/);
  });

  it("__proto__ dans le JSON reçu ne pollue rien et n'est pas rangé", () => {
    const s = JSON.stringify(sessionEditee()).replace('"schemaVersion":1', '"__proto__":{"pollue":true},"schemaVersion":1');
    const v = controlerSession("gdcarte_1", JSON.parse(s));
    expect(v.ok).toBe(true);
    expect(({} as Record<string, unknown>)["pollue"]).toBeUndefined();
    expect(JSON.stringify(v.ok ? v.valeur : null)).not.toContain("pollue");
  });
});

describe("Colorgram CG-C — palette privée et style de carte", () => {
  it("nom borné, sans caractère de contrôle ; palette validée par le modèle", () => {
    expect(controlerNom("  Nuit  ")).toEqual({ ok: true, valeur: "Nuit" });
    expect(controlerNom("")).toMatchObject({ ok: false });
    expect(controlerNom("x".repeat(81))).toMatchObject({ ok: false });
    expect(controlerNom("a\u0000b")).toMatchObject({ ok: false });
    expect(controlerNom(12)).toMatchObject({ ok: false });
    expect(controlerPalette(originalColorgramPalette()).ok).toBe(true);
    expect(controlerPalette({ ...originalColorgramPalette(), mood: "Inconnue" })).toMatchObject({ ok: false, champ: "palette" });
    expect(controlerPalette({ ...originalColorgramPalette(), colors: Array.from({ length: 11 }, (_, i) => ({ id: `c${i}`, hex: "#FFFFFF", locked: false })) })).toMatchObject({ ok: false });
  });

  it("style de carte : résolu par le serveur, révision vérifiée, null = défauts natifs", () => {
    const palette = originalColorgramPalette();
    const v = controlerStyleCarte({ palette, styleRevision: resolvePalette(palette).styleRevision });
    expect(v).toEqual({ ok: true, valeur: { schemaVersion: 1, palette, style: resolvePalette(palette) } });
    expect(controlerStyleCarte({ palette, styleRevision: "autre" })).toMatchObject({ ok: false, champ: "colorgram.styleRevision" });
    expect(controlerStyleCarte(null)).toEqual({ ok: true, valeur: null });
    expect(controlerStyleCarte("x")).toMatchObject({ ok: false });
    expect(controlerStyleCarte({ palette: { ...palette, cle: "sk-secret" }, fond: "maptiler" })).toMatchObject({ ok: true });
    const t = controlerStyleCarte({ palette: { ...palette, cle: "sk-secret" }, fond: "maptiler" });
    expect(JSON.stringify(t)).not.toMatch(/sk-secret|maptiler/);
  });

  it("ancienne carte (NULL) ou style rangé illisible → null (défauts natifs), jamais d'erreur", () => {
    const palette = originalColorgramPalette();
    expect(lireStyleCarte(null)).toBeNull();
    expect(lireStyleCarte(undefined)).toBeNull();
    expect(lireStyleCarte({ schemaVersion: 2, palette })).toBeNull();
    expect(lireStyleCarte({ schemaVersion: 1, palette: { schemaVersion: 1 } })).toBeNull();
    expect(lireStyleCarte({ schemaVersion: 1, palette, style: { faux: true } })?.style).toEqual(resolvePalette(palette));
  });
});

const palette4 = { ...originalColorgramPalette(), colors: originalColorgramPalette().colors.slice(0, 4) };
const paletteDemo = { ...palette4, bindings: { ...palette4.bindings, studyBoundary: null, water: null } };
const fichierAmbiances = (ambiances: unknown[]) => ({ schema: SCHEMA_AMBIANCES, version: "1", source: { libelle: "Essai", licence: null }, ambiances });
const fichierPalettes = (palettes: unknown[]) => ({ schema: SCHEMA_PALETTES_DEMO, version: "1", source: { libelle: "Essai", licence: "Interne" }, palettes });

describe("Colorgram CG-C — fichiers du catalogue (D-GD-29)", () => {
  const SOURCE = "Fadi-GeoData-Colorgram.html";
  const brutAmbiances = JSON.parse(readFileSync(`${DOSSIER}${CHEMIN_AMBIANCES}`, "utf8")) as { ambiances: { id: string; source?: unknown }[] };
  const brutPalettes = JSON.parse(readFileSync(`${DOSSIER}${CHEMIN_PALETTES_DEMO}`, "utf8")) as { palettes: { id: string; source?: unknown }[] };

  it("ambiances livrées : les 23 ambiances du modèle, dans l'ordre, chacune sourcée dans la maquette du maître d'ouvrage", () => {
    const amb = lireFichierAmbiances(brutAmbiances);
    if (!amb.ok) throw new Error(`${amb.champ} — ${amb.detail}`);
    expect(amb.valeur.source.libelle).toContain(SOURCE);
    expect(amb.valeur.ambiances.map((a) => a.id)).toEqual([...COLORGRAM_MOODS]);
    for (const a of brutAmbiances.ambiances) expect(a.source, a.id).toEqual(expect.stringContaining(`${SOURCE}, ligne 10`));
  });

  it("palettes livrées : 120 palettes V1 de quatre couleurs, sans verrou ni date fictive, chacune sourcée", () => {
    const pal = lireFichierPalettesDemo(brutPalettes);
    if (!pal.ok) throw new Error(`${pal.champ} — ${pal.detail}`);
    expect(pal.valeur.source.libelle).toContain(SOURCE);
    expect(pal.valeur.palettes).toHaveLength(120);
    for (const [i, p] of pal.valeur.palettes.entries()) {
      expect(p.publieeLe).toBeNull();
      expect(p.palette.colors).toHaveLength(4);
      expect(p.palette.colors.every((c) => /^#[0-9A-F]{6}$/.test(c.hex) && !c.locked)).toBe(true);
      expect(brutPalettes.palettes[i]!.source, p.id).toEqual(expect.stringContaining(`${SOURCE}, ligne 41 makeLibrary(), entrée ${p.id}`));
    }
    // Six palettes pour les cinq premières ambiances, cinq pour les suivantes (maquette, ligne 41).
    const parAmbiance = COLORGRAM_MOODS.map((m) => pal.valeur.palettes.filter((p) => p.palette.mood === m).length);
    expect(parAmbiance).toEqual(COLORGRAM_MOODS.map((_, i) => (i < 5 ? 6 : 5)));
  });

  it("palettes livrées : chaque HEX est celui que produit la maquette (lignes 28, 29, 41) depuis les ambiances livrées — aucune couleur saisie à la main", () => {
    const amb = lireFichierAmbiances(brutAmbiances);
    const pal = lireFichierPalettesDemo(brutPalettes);
    if (!amb.ok || !pal.ok) throw new Error("fichiers invalides");
    const parametres = new Map(amb.valeur.ambiances.map((a) => [a.id, a]));
    // Transcription des fonctions `hsl`, `generated` et `makeLibrary` de la maquette (algorithme, aucune donnée).
    const hsl = (h: number, s: number, l: number): string => {
      h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(100, s)) / 100; l = Math.max(0, Math.min(100, l)) / 100;
      const a = s * Math.min(l, 1 - l);
      const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
      return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
    };
    const noms = ["Atelier", "Horizon", "Trame", "Sillage", "Matière", "Équilibre"];
    const attendues: { id: string; nom: string; hex: string[]; bindings: Record<string, string | null> }[] = [];
    COLORGRAM_MOODS.forEach((m, i) => {
      const { hue, saturation, lightness } = parametres.get(m)!;
      for (let j = 0; j < (i < 5 ? 6 : 5); j++) {
        let seed = (i + 1) * 1237 + j * 947;
        const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        const hex = Array.from({ length: 4 }, (_, k) => hsl(hue + (r() - 0.5) * 90 + k * 11, saturation + (r() - 0.5) * 25, lightness + (r() - 0.5) * 38 + (k === 0 ? 13 : 0)));
        const bindings = Object.fromEntries(COLORGRAM_ROLES.map((role, k) => [role, k < 4 ? `lib-${i}-${j}-${k}` : null]));
        attendues.push({ id: `lib-${i}-${j}`, nom: `${noms[j]} · ${m}`, hex, bindings });
      }
    });
    expect(pal.valeur.palettes.map((p) => ({ id: p.id, nom: p.nom, hex: p.palette.colors.map((c) => c.hex), bindings: { ...p.palette.bindings } }))).toEqual(attendues);
  });

  it("ambiances : liste fermée du modèle, sans doublon, paramètres bornés", () => {
    expect(lireFichierAmbiances(fichierAmbiances([{ id: "Night", hue: 230, saturation: 30, lightness: 20 }])).ok).toBe(true);
    expect(lireFichierAmbiances(fichierAmbiances([{ id: "Inventee", hue: 1, saturation: 1, lightness: 1 }]))).toMatchObject({ ok: false, champ: "ambiances[0].id" });
    expect(lireFichierAmbiances(fichierAmbiances([{ id: "Night", hue: 1, saturation: 1, lightness: 1 }, { id: "Night", hue: 1, saturation: 1, lightness: 1 }]))).toMatchObject({ ok: false });
    expect(lireFichierAmbiances(fichierAmbiances([{ id: "Night", hue: 360, saturation: 1, lightness: 1 }]))).toMatchObject({ ok: false, champ: "ambiances[0].hue" });
    expect(lireFichierAmbiances(fichierAmbiances([{ id: "Night", hue: 1, saturation: Number.NaN, lightness: 1 }]))).toMatchObject({ ok: false });
    expect(lireFichierAmbiances({ ...fichierAmbiances([]), schema: "autre" })).toMatchObject({ ok: false, champ: "schema" });
    expect(lireFichierAmbiances({ ...fichierAmbiances([]), source: { libelle: "" } })).toMatchObject({ ok: false, champ: "source.libelle" });
  });

  it("palettes de démonstration : palette V1 valide, sans verrou, identifiant unique, date facultative", () => {
    expect(lireFichierPalettesDemo(fichierPalettes([{ id: "demo-001", nom: "Brume", publieeLe: "2026-12-05", palette: paletteDemo }])).ok).toBe(true);
    expect(lireFichierPalettesDemo(fichierPalettes([{ id: "demo-001", nom: "Brume", palette: { ...paletteDemo, colors: paletteDemo.colors.map((c) => ({ ...c, locked: true })) } }]))).toMatchObject({ ok: false });
    expect(lireFichierPalettesDemo(fichierPalettes([{ id: "a b", nom: "Brume", palette: paletteDemo }]))).toMatchObject({ ok: false, champ: "palettes[0].id" });
    expect(lireFichierPalettesDemo(fichierPalettes([{ id: "x", nom: "B", publieeLe: "05/12/2026", palette: paletteDemo }]))).toMatchObject({ ok: false, champ: "palettes[0].publieeLe" });
    expect(lireFichierPalettesDemo(fichierPalettes([{ id: "x", nom: "B", palette: paletteDemo }, { id: "x", nom: "C", palette: paletteDemo }]))).toMatchObject({ ok: false });
  });

  it("le dossier livré se lit sans erreur", () => {
    const f = lireFichiersCatalogue(DOSSIER);
    expect(f.ambiances).not.toBeNull();
    expect(f.palettes).not.toBeNull();
  });
});

/** Exécuteur simulé : rejoue les requêtes et répond aux comptages « déjà chargé ». */
function executeur(deja: { ambiances: number; palettes: number } | null) {
  const requetes: string[] = [];
  const ex: Executeur = {
    query: (async (sql: string) => {
      requetes.push(sql);
      if (/count\(\*\)/.test(sql)) {
        const n = sql.includes("ambiances") ? deja?.ambiances ?? 0 : deja?.palettes ?? 0;
        return { rows: [{ deja: String(n), autres: "0" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }) as unknown as Executeur["query"],
  };
  return { ex, requetes };
}

describe("Colorgram CG-C — chargement du catalogue", () => {
  const amb = Buffer.from(JSON.stringify(fichierAmbiances([{ id: "Night", hue: 230, saturation: 30, lightness: 20 }])));
  const pal = Buffer.from(JSON.stringify(fichierPalettes([{ id: "demo-001", nom: "Brume", palette: paletteDemo }])));

  it("archive chaque fichier tel quel (rôle colorgram) et range les lignes sous verrou consultatif", async () => {
    const { ex, requetes } = executeur(null);
    const b = await chargerCatalogueDans(ex, { ambiances: amb, palettes: pal });
    expect(b).toEqual({ ambiances: { etat: "charge", lignes: 1, retirees: 0 }, palettes: { etat: "charge", lignes: 1, retirees: 0 } });
    expect(requetes[0]).toMatch(/pg_advisory_xact_lock/);
    expect(requetes.filter((q) => q.includes("INSERT INTO geodata_fichiers") && q.includes("'colorgram'"))).toHaveLength(2);
    expect(requetes.some((q) => q.includes("INSERT INTO geodata_colorgram_ambiances"))).toBe(true);
    expect(requetes.some((q) => q.includes("INSERT INTO geodata_colorgram_palettes_demo"))).toBe(true);
    expect(requetes.some((q) => /UPDATE geodata_colorgram_palettes_demo SET retire_le/.test(q))).toBe(true);
    expect(requetes.some((q) => /DELETE/.test(q))).toBe(false);
  });

  it("même empreinte déjà chargée : rien n'est réécrit", async () => {
    const { ex, requetes } = executeur({ ambiances: 1, palettes: 1 });
    const b = await chargerCatalogueDans(ex, { ambiances: amb, palettes: pal });
    expect(b.ambiances.etat).toBe("inchange");
    expect(b.palettes.etat).toBe("inchange");
    expect(requetes.some((q) => q.includes("INSERT INTO geodata_colorgram_"))).toBe(false);
  });

  it("un fichier invalide ne charge rien (aucune requête) ; fichier absent = rien n'est écrit", async () => {
    const { ex, requetes } = executeur(null);
    await expect(chargerCatalogueDans(ex, { ambiances: Buffer.from("{"), palettes: pal })).rejects.toThrow(/JSON illisible/);
    await expect(chargerCatalogueDans(ex, { ambiances: amb, palettes: Buffer.from(JSON.stringify(fichierPalettes([{ id: "x" }]))) })).rejects.toThrow(/palettes-demonstration/);
    expect(requetes).toEqual([]);
    const b = await chargerCatalogueDans(executeur(null).ex, { ambiances: null, palettes: null });
    expect(ligneBilanCatalogueColorgram(b)).toBe("Catalogue Colorgram : ambiances absent du dossier livré ; palettes de démonstration absent du dossier livré.");
  });
});
