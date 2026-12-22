/**
 * Refus de `packages/geodata-model` en anglais (D-163) : chaque texte de refus écrit dans le paquet (erreur levée, motif
 * renvoyé, libellé de motif) a sa traduction dans `en.json`, et le traducteur la rend en entier. Les textes sont relevés
 * dans l'arbre syntaxique des sources : un refus ajouté sans anglais fait échouer cet essai, avec son fichier et sa ligne.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { validerDefinitionTableauDeBord } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import en from "./lib/i18n/en.json";
import { Traducteur } from "./lib/i18n/traduire";

const PAQUET = resolve(dirname(fileURLToPath(import.meta.url)), "../../../packages/geodata-model/src");
const dictionnaire = en as Record<string, string>;

/** Fonctions locales qui fabriquent un refus à partir d'un texte. */
const FABRIQUES = /^(refus|refuser|rejet|quarantaine|erreur|avert|non)$/;
/** Listes de refus remplies par `push`. */
const LISTES = /^(erreurs|refus|motifs|exclusions|diagnostics)$/;
/** Propriétés qui portent un refus. */
const PROPRIETES = /^(motif|message|raison|erreur|erreurs)$/;
/** Tables de libellés de refus et fonctions qui rendent un refus en texte. */
const TABLES = /MOTIFS?|ABSENCES?|REFUS/;
const RENDUS = /motif|refus|depasse|controler|verifier|valider|exclusion|reserver/i;

interface Refus { readonly gabarit: string; readonly ou: string }

/** Gabarits d'une expression de texte : `${…}` devient {0}, {1}… ; chaque branche d'un choix donne son gabarit. */
function gabarits(e: ts.Expression | undefined): string[] {
  const brut = (x: ts.Expression): string[] => {
    if (ts.isParenthesizedExpression(x) || ts.isAsExpression(x)) return brut(x.expression);
    if (ts.isStringLiteralLike(x)) return [x.text];
    if (ts.isConditionalExpression(x)) return [...brut(x.whenTrue), ...brut(x.whenFalse)];
    if (ts.isBinaryExpression(x)) {
      const k = x.operatorToken.kind;
      if (k === ts.SyntaxKind.PlusToken) return brut(x.left).flatMap((a) => brut(x.right).map((b) => a + b));
      if (k === ts.SyntaxKind.QuestionQuestionToken || k === ts.SyntaxKind.BarBarToken) return [...brut(x.left), ...brut(x.right)];
      if (k === ts.SyntaxKind.CommaToken) return brut(x.right);
    }
    if (ts.isTemplateExpression(x)) {
      return x.templateSpans.reduce<string[]>((debuts, s) => {
        // Un choix entre deux textes écrits dans le gabarit se déplie ; toute autre valeur est un paramètre.
        const choix = ts.isConditionalExpression(s.expression) ? brut(s.expression) : [];
        const valeurs = choix.length && !choix.includes("\u0000") ? choix : ["\u0000"];
        return debuts.flatMap((d) => valeurs.map((c) => d + c + s.literal.text));
      }, [x.head.text]);
    }
    return ["\u0000"];
  };
  return e ? brut(e).map((g) => { let n = 0; return g.replace(/\u0000/g, () => `{${n++}}`).replace(/\s+/g, " ").trim(); }) : [];
}

/** Un texte lisible, et non un code (« hors-emprise »), une valeur seule ni un champ suivi de ses valeurs (« niveau : {0} »). */
const lisible = (g: string) => {
  const lettres = g.replace(/\{\d+\}/g, "").replace(/[^A-Za-zÀ-ÿ]/g, "");
  return lettres.length >= 3 && /\s/.test(g.replace(/\{\d+\}/g, "").trim()) && !/^[\w.{}[\]]+ : \{\d+\}$/.test(g);
};

/** Tous les refus lisibles d'une source. */
function refusDe(nom: string, code: string): Refus[] {
  const source = ts.createSourceFile(nom, code, ts.ScriptTarget.Latest, true);
  const trouves: Refus[] = [];
  const retenir = (e: ts.Expression | undefined) => {
    for (const gabarit of gabarits(e)) if (lisible(gabarit)) {
      trouves.push({ gabarit, ou: `${nom}:${source.getLineAndCharacterOfPosition(e!.getStart()).line + 1}` });
    }
  };
  const rend = (n: ts.Node): boolean => {
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
      if (!ts.isFunctionLike(p)) continue;
      const nomme = p.name ?? (ts.isVariableDeclaration(p.parent) ? p.parent.name : undefined);
      return !!nomme && RENDUS.test(nomme.getText(source));
    }
    return false;
  };
  const visiter = (n: ts.Node): void => {
    if (ts.isThrowStatement(n) && ts.isNewExpression(n.expression)) n.expression.arguments?.forEach(retenir);
    else if (ts.isCallExpression(n)) {
      const f = n.expression;
      if (f.kind === ts.SyntaxKind.SuperKeyword) n.arguments.forEach(retenir);
      else if (ts.isIdentifier(f) && FABRIQUES.test(f.text)) n.arguments.forEach(retenir);
      else if (ts.isPropertyAccessExpression(f) && f.name.text === "push" && LISTES.test(f.expression.getText(source))) n.arguments.forEach(retenir);
    } else if (ts.isPropertyAssignment(n) && PROPRIETES.test(n.name.getText(source))) {
      if (ts.isArrayLiteralExpression(n.initializer)) n.initializer.elements.forEach(retenir);
      else retenir(n.initializer);
    } else if (ts.isVariableDeclaration(n) && TABLES.test(n.name.getText(source)) && n.initializer) {
      // Table écrite telle quelle, ou figée par `Object.freeze`.
      const table = ts.isCallExpression(n.initializer) ? n.initializer.arguments[0] : n.initializer;
      if (table && ts.isObjectLiteralExpression(table)) for (const p of table.properties) if (ts.isPropertyAssignment(p)) retenir(p.initializer);
    } else if (ts.isReturnStatement(n) && rend(n)) retenir(n.expression);
    ts.forEachChild(n, visiter);
  };
  visiter(source);
  return trouves;
}

const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) =>
  f.isDirectory() ? fichiers(join(d, f.name)) : f.name.endsWith(".ts") && !f.name.endsWith(".test.ts") ? [join(d, f.name)] : []);
const refus = fichiers(PAQUET).flatMap((f) => refusDe(relative(PAQUET, f), readFileSync(f, "utf8")));

/** Valeurs d'essai : assez courtes pour ne ressembler à aucun texte du dictionnaire. */
const remplir = (g: string) => g.replace(/\{(\d+)\}/g, (_x, i: string) => `q${i}`);

describe("refus de GeoData en anglais", () => {
  it("relève les erreurs levées, les motifs renvoyés et leurs tables", () => {
    const code = [
      "const refus = (motif: string) => ({ ok: false, motif });",
      "throw new Error(`Dalle « ${nom} » invalide`);",
      "erreurs.push(`${ou} : clé attendue`), null;",
      "if (x) refus(y ? \"Premier motif.\" : \"Second motif.\");",
      "const o = { motif: \"hors-emprise\", message: `Reste ${a}${b ? ` — indice ${b}` : \"\"}.` };",
      "const LIBELLES_MOTIFS = { a: \"Libellé de motif\" };",
      "function libelleMotif() { return \"Motif rendu\"; }",
      "const titre = \"Titre sans rapport\";",
    ].join("\n");
    expect(refusDe("essai.ts", code).map((r) => r.gabarit)).toEqual([
      "Dalle « {0} » invalide", "{0} : clé attendue", "Premier motif.", "Second motif.", "Reste {0} — indice {1}.", "Reste {0}.", "Libellé de motif", "Motif rendu",
    ]);
    expect(refus.length).toBeGreaterThan(200);
  });

  it("chaque refus a son anglais, rendu en entier par le traducteur", () => {
    const traducteur = new Traducteur(dictionnaire);
    const sans = refus.flatMap(({ gabarit, ou }) => {
      const anglais = dictionnaire[gabarit];
      if (!anglais) return [`${ou} — sans anglais : ${gabarit}`];
      const rendu = traducteur.traduire(remplir(gabarit));
      // Les milliers du dictionnaire (espace fine) s'affichent à l'anglaise.
      const attendu = remplir(anglais).replace(/(\d)[\u202f\u00a0](?=\d{3})/g, "$1,");
      return rendu === attendu ? [] : [`${ou} — mal rendu : ${gabarit} → ${rendu}`];
    });
    expect([...new Set(sans)]).toEqual([]);
  });

  it("les erreurs d'un tableau de bord, affichées en liste, sont toutes traduites", () => {
    const lu = validerDefinitionTableauDeBord({ pays: "maroc", zone: null, blocs: [null] });
    if (lu.ok) throw new Error("définition admise");
    expect(new Traducteur(dictionnaire).traduire(`Définition du tableau de bord invalide : ${lu.erreurs.slice(0, 3).join(" ; ")}`).replaceAll(" : ", ": ")).toBe(
      "Invalid dashboard definition: pays: two-letter ISO code expected ; zone: code and name expected ; blocs[0]: block expected",
    );
  });
});
