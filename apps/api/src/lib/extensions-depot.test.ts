/** Extensions du dépôt de Fadi (28 novembre 2026) : lecture, empreinte et mode d'essai (pur, sans base). */
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { validerPaquetExtension, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { accepteHorsDepot, canonique, dossierExtensionsDepot, empreintePaquet, estDuDepot, extensionsDuDepot, lirePaquetsDepot } from "./extensions-depot.js";

const SOURCES = fileURLToPath(new URL("../../../web/extensions/", import.meta.url));
const idsSources = (): string[] => readdirSync(SOURCES).filter((id) => readdirSync(join(SOURCES, id)).includes(`${id}.fadi-addon.json`)).sort();
const lu = (id: string): PaquetExtension => {
  const v = validerPaquetExtension(JSON.parse(readFileSync(join(SOURCES, id, `${id}.fadi-addon.json`), "utf8")));
  if (!v.ok) throw new Error(v.detail);
  return v.paquet;
};

describe("extensions du dépôt", () => {
  it("les sources sont trouvées et toutes les extensions passent les règles d'import ensemble, sans écart", () => {
    const lecture = extensionsDuDepot();
    expect(lecture.dossier).not.toBeNull();
    expect(lecture.refus).toEqual([]);
    expect(lecture.paquets.map((d) => d.paquet.fiche.id)).toEqual(idsSources());
    expect(lecture.paquets.length).toBeGreaterThanOrEqual(15);
  });

  it("le dossier construit (dist/extensions-depot) passe avant les sources", () => {
    const dist = mkdtempSync(join(tmpdir(), "depot-"));
    const sansBarre = (c: string | null) => c?.replace(/\/$/, "") ?? null;
    expect(sansBarre(dossierExtensionsDepot([pathToFileURL(`${dist}/`), pathToFileURL(SOURCES)]))).toBe(dist);
    expect(sansBarre(dossierExtensionsDepot([pathToFileURL(join(dist, "absent/")), pathToFileURL(SOURCES)]))).toBe(sansBarre(SOURCES));
    expect(dossierExtensionsDepot([pathToFileURL(join(dist, "absent/"))])).toBeNull();
  });

  it("l'empreinte ne dépend ni de l'indentation ni de l'ordre des clés ; elle change avec le contenu", () => {
    const p = lu("trame-axes");
    const melange = JSON.parse(JSON.stringify({ pages: p.pages, code: p.code, fiche: p.fiche, format: p.format }, null, 4)) as unknown;
    const v = validerPaquetExtension(melange);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(empreintePaquet(v.paquet)).toBe(empreintePaquet(p));
    expect(empreintePaquet(p)).toMatch(/^[0-9a-f]{64}$/);
    expect(canonique({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe('{"a":[2,{"c":4,"d":3}],"b":1}');
    expect(estDuDepot(p)).toBe(true);
    expect(estDuDepot({ ...p, code: `${p.code}\n// modifié` })).toBe(false);
    expect(estDuDepot({ ...p, fiche: { ...p.fiche, version: "9.9.9" } })).toBe(false);
  });

  it("une extension d'essai des recettes n'est pas du dépôt", () => {
    const v = validerPaquetExtension(JSON.parse(readFileSync(new URL("../../../web/e2e/donnees/essai-commandes.fadi-addon.json", import.meta.url), "utf8")));
    expect(v.ok && estDuDepot(v.paquet)).toBe(false);
  });

  it("un fichier du dépôt illisible, refusé ou mal rangé est nommé, jamais ignoré en silence", () => {
    const d = mkdtempSync(join(tmpdir(), "depot-"));
    const ranger = (dossier: string, nom: string, texte: string) => {
      mkdirSync(join(d, dossier), { recursive: true });
      writeFileSync(join(d, dossier, nom), texte);
    };
    ranger("trame-axes", "trame-axes.fadi-addon.json", readFileSync(join(SOURCES, "trame-axes", "trame-axes.fadi-addon.json"), "utf8"));
    ranger("casse", "casse.fadi-addon.json", "{ pas du json");
    ranger("ailleurs", "ailleurs.fadi-addon.json", readFileSync(join(SOURCES, "plans", "plans.fadi-addon.json"), "utf8"));
    ranger("sans-paquet", "fiche.json", "{}");
    const lecture = lirePaquetsDepot(d);
    expect(lecture.paquets.map((x) => x.paquet.fiche.id)).toEqual(["trame-axes"]);
    expect(lecture.refus.map((r) => r.fichier)).toEqual(["ailleurs.fadi-addon.json", "casse.fadi-addon.json"]);
    expect(lecture.refus[0]!.detail).toMatch(/différent du dossier/);
  });

  it("mode d'essai : seulement « essai », et jamais en production", () => {
    expect(accepteHorsDepot({})).toBe(false);
    expect(accepteHorsDepot({ FADI_EXTENSIONS_HORS_DEPOT: "oui" })).toBe(false);
    expect(accepteHorsDepot({ FADI_EXTENSIONS_HORS_DEPOT: "essai", NODE_ENV: "test" })).toBe(true);
    expect(accepteHorsDepot({ FADI_EXTENSIONS_HORS_DEPOT: "essai", NODE_ENV: "production" })).toBe(false);
  });
});
