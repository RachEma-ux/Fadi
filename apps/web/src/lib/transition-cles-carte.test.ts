/**
 * T11-7 : transition des clés de carte. Les clés gérées par l'admin sont scellées au serveur ; la clé MapTiler fournie
 * reste en mémoire de la page ; les clés personnelles restent dans le navigateur, en repli, oubliées à la déconnexion.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CLE_LOCALE_MAPTILER, CLE_SESSION_MAPTILER } from "@parcours/geodata-model";
import { purgerStockageCompte } from "./purge-stockage-compte";

const ici = dirname(fileURLToPath(import.meta.url));
const lire = (chemin: string) => readFileSync(join(ici, chemin), "utf8");

function stockage(cles: Record<string, string>) {
  const m = new Map(Object.entries(cles));
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("transition des clés de carte (T11-7)", () => {
  it("README de l'API : la doctrine est réécrite", () => {
    const readme = lire("../../../api/README.md");
    expect(readme).not.toMatch(/Les clés MapTiler des utilisateurs ne transitent jamais par l'API/);
    expect(readme).toMatch(/clés gérées par l'admin\s+\(page `\/admin\/cartes`, API `\/admin\/fournisseurs-carte`\) sont scellées au\s+serveur/);
    expect(readme).toMatch(/GET \/geodata\/api\/cle-maptiler\?usage=/);
    // revue de A (P3) : les deux sorties du jeton, les usages, la nature et le journal
    expect(readme).toMatch(/`GET \/geodata\/api\/espace\?usage=fond`/);
    // arbitrage (revue de A) : l'attestation de l'admin est le seul contrôle d'origine, sans promesse de plus
    expect(readme).toMatch(/seul\s+contrôle d'origine fait par Fadi/);
    expect(readme).toMatch(/\(404 `non_fournie`\) n'est pas\s+journalisée/);
    expect(readme).toMatch(/`fond`,\s+`altimetrie`, `parcelle`/);
    expect(readme).toMatch(/`jeton-navigateur`/);
    expect(readme).toMatch(/`geodata_journal`/);
    expect(readme).toMatch(/clés personnelles des utilisateurs restent dans le navigateur, en\s+repli/);
  });

  it("la déconnexion purge les clés personnelles (session et locale), qui restent le repli tant que le compte est ouvert", () => {
    const s = stockage({ [CLE_LOCALE_MAPTILER]: "clePerso1", [CLE_SESSION_MAPTILER]: "clePerso2", "fadi.langue": "fr" });
    expect(purgerStockageCompte(s).sort()).toEqual([CLE_LOCALE_MAPTILER, CLE_SESSION_MAPTILER].sort());
    expect([...s.m.keys()]).toEqual(["fadi.langue"]);
  });

  it("aucun code web n'écrit la clé fournie dans un stockage", () => {
    const lib = lire("maptiler.ts");
    const fournie = lib.slice(lib.indexOf("export function cleMaptilerFadi"), lib.indexOf("export async function cleMaptiler("));
    expect(fournie).toMatch(/const adresse = `\$\{ADRESSE_CLE_MAPTILER_FADI\}\?usage=/);
    expect(fournie).toMatch(/fetch\(adresse,/);
    expect(fournie).not.toMatch(/Storage|setItem/);
  });
});
