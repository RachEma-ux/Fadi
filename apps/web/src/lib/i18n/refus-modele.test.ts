/**
 * Refus et avertissements du modèle de la Planche (anglais, famille 1 du backlog `docs/planche/analyses/anglais-backlog.md`) :
 * les textes renvoyés sous `erreur`, `refus`, `raison`, `avertissement(s)`, `alerte` ou `message` quand une commande échoue.
 * Le modèle garde son texte français et ses codes ; la traduction se fait à l'affichage (`en.json`). Un texte de la famille
 * sans traduction fait échouer l'essai. Une valeur `${…}` devient `{n}`. Entre guillemets, c'est un nom saisi : la règle qui le garde
 * tel quel (`estCite`, `traduire.ts`) vient du lot « Planche en anglais 2 » et s'applique à ces motifs à la fusion.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

const MODELE = join(__dirname, "..", "..", "..", "..", "..", "packages", "sandbox-planche-model", "src");

/** Fichiers hors de la famille, avec leur motif. */
const EXCLUS: Readonly<Record<string, string>> = {
  "protocole-extensions.ts": "pile des extensions, en attente de fusion : repris après",
};
/** Textes du modèle déjà écrits en anglais (le modèle porte les deux langues). */
const DEJA_ANGLAIS = new Set(["Both points must belong to one unambiguous scaled view."]);

const CLE = /\b(?:erreur|refus|refuser|raison|avertissement|avertissements|alerte|message)\s*[:(]\s*\[?\s*("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;

/** Textes de la famille, la valeur `${…}` remplacée par `{n}`. */
export function textesRefus(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(CLE)) {
    const lit = m[1]!.slice(1, -1);
    if (!/[a-zà-ÿ]{3,}\s+[a-zà-ÿ]/i.test(lit)) continue;
    let i = 0;
    out.push(lit.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${i++}}`));
  }
  return out;
}

const famille = readdirSync(MODELE)
  .filter((f) => f.endsWith(".ts") && !f.includes(".test.") && !(f in EXCLUS))
  .flatMap((f) => textesRefus(readFileSync(join(MODELE, f), "utf8")).map((texte) => ({ f, texte })));

describe("refus et avertissements du modèle traduits à l'affichage", () => {
  it("le relevé trouve la famille", () => {
    expect(textesRefus('return { ok: false, erreur: `Trop de valeurs : ${n} au plus.` };')).toEqual(["Trop de valeurs : {0} au plus."]);
    expect(textesRefus('refus("absent")')).toEqual([]);
    expect(famille.length).toBeGreaterThan(100);
  });
  it("chaque texte de la famille a sa traduction", () => {
    const t = new Traducteur(dico);
    const manquants = famille
      .filter(({ texte }) => !DEJA_ANGLAIS.has(texte))
      .filter(({ texte }) => {
        const exemple = texte.replace(/\{\d+\}/g, "3");
        // Seules les décimales changées ne valent pas traduction.
        const tr = t.traduire(exemple);
        return tr === exemple || tr === exemple.replace(/(\d),(\d)/g, "$1.$2");
      })
      .map(({ f, texte }) => `${f} : ${texte}`);
    expect(manquants).toEqual([]);
  });
});
