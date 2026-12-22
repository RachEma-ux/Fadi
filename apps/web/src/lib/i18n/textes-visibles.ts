/**
 * Relevé statique des textes d'interface écrits en français dans le code, pour l'essai de couverture anglaise. Sert aux
 * essais seulement : l'application ne l'importe pas. Sont lus, sans navigateur : le texte JSX, les chaînes et gabarits
 * placés dans une expression JSX, les attributs et propriétés de composant, et les valeurs des fichiers de messages.
 * Un gabarit `${x}` est rendu avec une valeur neutre. Les contenus que la traduction ne parcourt
 * jamais (translate="no", code, pre, style, script) sont laissés de côté.
 */
import ts from "typescript";

export interface TexteVisible {
  /** Texte affiché ; un gabarit a deux formes, sans et avec ses marques de pluriel retirées. */
  readonly formes: readonly string[];
  readonly ligne: number;
}

/** Propriétés qui ne portent jamais de texte affiché. */
const PROPRIETES_MUETTES = /^(className|class|classe|style|id|key|type|name|href|to|src|d|viewBox|transform|fill|stroke.*|points|role|lang|dir|htmlFor|value|data-.*|aria-(hidden|controls|labelledby|describedby|live|current|expanded|pressed|haspopup|autocomplete|activedescendant|orientation|sort)|on[A-Z].*)$/;
const ATTRIBUTS_LUS = new Set(["title", "aria-label", "placeholder", "alt", "aria-valuetext", "aria-description", "aria-roledescription"]);
const BALISES_EXCLUES = new Set(["style", "script", "code", "pre", "noscript"]);
/** Mots qui signent le français ; un texte sans accent ni l'un d'eux (« Zone », « Type ») n'est pas jugé. */
const MOTS = /(^|[^\p{L}])(le|la|les|un|une|des|du|de|et|ou|dans|sur|pour|par|avec|sans|ce|cette|ces|est|sont|pas|aucun|aucune|au|aux|en|se|son|sa|ses|vers|depuis|entre|nouveau|nouvelle|ajouter|supprimer|retirer|choisir|enregistrer|annuler|fermer|ouvrir|afficher|masquer|valeur|nombre|couche|calque|mur|porte|hauteur|largeur|longueur|surface totale)(?=$|[^\p{L}])/iu;
export const sembleFrancais = (s: string) => /[àâäçéèêëîïôöùûüœ]/i.test(s) || /\b[ldnsjqc]['’]\p{L}/iu.test(s) || MOTS.test(s);

const normaliser = (s: string) => s.replace(/\s+/g, " ").trim();

/** Gabarit rendu avec « 7 » pour valeur ; une valeur collée à une lettre (« couche${s} ») est une marque de pluriel, vide. */
const gabarit = (n: ts.TemplateExpression, pluriel: boolean) =>
  n.templateSpans.reduce((s, x) => s + (pluriel && /\p{L}$/u.test(s) ? "" : "7") + x.literal.text, n.head.text);
const ENTITES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": "\u00a0" };
/** Identifiant ou adresse passé à un composant (« mur-hauteur », « /compte ») : jamais affiché. */
const CODE = /^(\/\S*|[\p{Ll}\d]+([-_.][\p{Ll}\d]+)*)$/u;

function balise(n: ts.JsxElement | ts.JsxSelfClosingElement): { nom: string; exclue: boolean } {
  const o = ts.isJsxElement(n) ? n.openingElement : n;
  const nom = o.tagName.getText();
  const non = o.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === "translate"
    && a.initializer !== undefined && ts.isStringLiteral(a.initializer) && a.initializer.text === "no");
  return { nom, exclue: non || BALISES_EXCLUES.has(nom) };
}

/** Textes visibles d'un fichier source ; `messages` lit aussi toutes les valeurs des objets (fichier de messages). */
export function textesVisibles(nom: string, source: string, messages = false): TexteVisible[] {
  const f = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true, nom.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lus: TexteVisible[] = [];
  /** Dans une propriété de composant, un identifiant n'est pas un texte ; `title`, `aria-label`… le sont toujours. */
  let propriete = false;
  const noter = (brutes: readonly string[], n: ts.Node) => {
    const formes = brutes.map(normaliser);
    if (!/\p{L}{2}/u.test(formes[0]!) || propriete && CODE.test(formes[0]!)) return;
    lus.push({ formes, ligne: f.getLineAndCharacterOfPosition(n.getStart()).line + 1 });
  };
  /** Résultats possibles d'une expression affichée : branches d'un choix, jamais la condition ni un argument d'appel. */
  const rendus = (e: ts.Expression): void => {
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) rendus(e.expression);
    else if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) noter([e.text], e);
    else if (ts.isTemplateExpression(e)) noter([gabarit(e, false), gabarit(e, true)], e);
    else if (ts.isConditionalExpression(e)) { rendus(e.whenTrue); rendus(e.whenFalse); }
    else if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) rendus(e.right);
      else if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) { rendus(e.left); rendus(e.right); }
    }
  };
  const visiter = (n: ts.Node): void => {
    if ((ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) && balise(n).exclue) return;
    // Textes écrits dans les deux langues côte à côte (`{ fr: {…}, en: {…} }`) : leur anglais est dans le fichier même.
    if (messages && ts.isPropertyAssignment(n) && n.name.getText() === "fr" && n.parent.properties.some((p) => p.name?.getText() === "en")) return;
    if (ts.isJsxText(n)) noter([n.text.replace(/&[a-z#\d]+;/g, (x) => ENTITES[x] ?? x)], n);
    else if (ts.isJsxExpression(n) && n.expression && !ts.isJsxAttribute(n.parent)) rendus(n.expression);
    else if (ts.isJsxAttribute(n)) {
      const i = n.initializer;
      const nom = n.name.getText();
      if (!PROPRIETES_MUETTES.test(nom) && i) {
        propriete = !ATTRIBUTS_LUS.has(nom);
        if (ts.isStringLiteral(i)) noter([i.text], i);
        else if (ts.isJsxExpression(i) && i.expression) rendus(i.expression);
        propriete = false;
      }
    } else if (messages && ts.isPropertyAssignment(n)) rendus(n.initializer);
    ts.forEachChild(n, visiter);
  };
  visiter(f);
  return lus;
}
