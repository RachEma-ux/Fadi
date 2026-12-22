import { test } from "node:test";
import assert from "node:assert/strict";
import { separer } from "./messages-anglais.mjs";

const ORIGINE = `/**
 * Catalogue de messages de la couche d'ergonomie (D-161, D-163) : libellés de la disposition Canevas, des panneaux
 * et du menu principal, en français (langue source) et en anglais. Le reste de l'interface est traduit à
 * l'affichage par le dictionnaire \`lib/i18n/en.json\`. Pur.
 */
import { LANGUE, type Langue } from "../../lib/i18n";

const FR_TOITURE_V8 = {
  "a": "Égout",
};
const EN_TOITURE_V8: Record<keyof typeof FR_TOITURE_V8, string> = {
  "a": "Eaves",
};

const FR = {
  ...FR_TOITURE_V8,
  "b": "Bonjour",
} as const;

export type CleMessage = keyof typeof FR;

const EN: Record<CleMessage, string> = {
  ...EN_TOITURE_V8,
  "b": "Hello",
};

export const CATALOGUE: Record<Langue, Record<CleMessage, string>> = { fr: FR, en: EN };
`;

test("sépare le français et l'anglais sans perdre ni réécrire un message", () => {
  const { fr, en } = separer(ORIGINE);
  assert.ok(fr.includes('"b": "Bonjour"') && fr.includes('"a": "Égout"'));
  assert.ok(!fr.includes("Hello") && !fr.includes("Eaves") && !fr.includes("const EN"));
  assert.ok(fr.includes('import { messagesAnglais } from "./messages-en-acces";'));
  assert.ok(fr.includes("return messagesAnglais() ?? FR;"));
  assert.ok(en.includes('"b": "Hello"') && en.includes('"a": "Eaves"') && en.includes("...EN_TOITURE_V8,"));
  assert.ok(en.includes("export const EN: Record<CleMessage, string> = {"));
  assert.ok(!en.includes("Bonjour"));
});

test("refuse un fichier déjà séparé ou sans bloc anglais", () => {
  const { fr } = separer(ORIGINE);
  assert.throws(() => separer(fr), /déjà séparé/);
  assert.throws(() => separer(ORIGINE.replace("const EN: Record<CleMessage, string> = {", "const X = {")), /introuvable/);
});
