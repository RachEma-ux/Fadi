import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const catalogue = process.argv[2] ?? fileURLToPath(new URL("../../apps/web/src/lib/i18n/en.json", import.meta.url));
const texte = readFileSync(catalogue, "utf8");
JSON.parse(texte); // Valider le JSON strict sans utiliser l'objet qui a perdu les clés répétées.
const source = ts.parseJsonText(catalogue, texte);

function verifier(noeud) {
  if (ts.isObjectLiteralExpression(noeud)) {
    const cles = new Set();
    for (const propriete of noeud.properties) {
      const cle = propriete.name.text;
      if (cles.has(cle)) {
        const { line } = source.getLineAndCharacterOfPosition(propriete.name.getStart(source));
        console.error(`${catalogue}:${line + 1} — Clé de traduction en double ${JSON.stringify(cle)}`);
        process.exitCode = 1;
      }
      cles.add(cle);
    }
  }
  ts.forEachChild(noeud, verifier);
}

verifier(source);
