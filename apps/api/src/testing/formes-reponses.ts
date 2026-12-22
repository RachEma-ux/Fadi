/**
 * Relevé des réponses du serveur, lu dans le code et ses types : pour chaque route d'un projet, son chemin complet, les
 * champs de ses réponses JSON et ses envois directs (fichier, flux, redirection). Sert à `position-formes.test.ts` : une
 * route ou un champ ajouté et non déclaré fait échouer l'essai avec son nom et le fichier à compléter.
 */
import { basename, resolve } from "node:path";
import ts from "typescript";

export interface RouteRelevee {
  readonly methode: string; readonly chemin: string; readonly fichier: string;
  readonly champs: ReadonlySet<string>;
  /** Champs dont les clés sont des identifiants (`Record<string, …>`). */
  readonly dictionnaires: ReadonlySet<string>;
  /** Champs dont le type ne dit pas le contenu (`unknown`). */
  readonly libres: ReadonlySet<string>;
  /** Envois hors JSON : `send`, `end` avec un corps, `write`, `sendFile`, `redirect`, flux. */
  readonly envois: ReadonlySet<string>;
}
const VERBES = new Set(["get", "post", "put", "patch", "delete", "all"]);
const ENVOIS = new Set(["send", "end", "write", "sendFile", "download", "redirect", "location"]);

/** Nom d'un fichier de routes ; ceux de l'administration portent leur dossier, car plusieurs ont un homonyme. */
const nomDe = (chemin: string): string => (/\/routes\/admin\//.test(chemin) ? `admin/${basename(chemin)}` : basename(chemin));

export interface Releve { readonly routes: readonly RouteRelevee[]; readonly messages: Readonly<Record<string, ReadonlySet<string>>> }

/** `entrees` : routeur de chaque préfixe ; `messages` : types des messages envoyés par un canal en direct. */
export function releverReponses(racine: string, entrees: Readonly<Record<string, string>>, messages: readonly string[]): Releve {
  const conf = ts.parseJsonConfigFileContent(ts.readConfigFile(resolve(racine, "tsconfig.json"), ts.sys.readFile).config, ts.sys, racine);
  const programme = ts.createProgram(conf.fileNames.filter((f) => !/\.(test|scenarios)\.ts$/.test(f)), conf.options), types = programme.getTypeChecker();

  const symbole = (n: ts.Node): ts.Symbol | undefined => {
    const s = types.getSymbolAtLocation(n);
    return s && s.flags & ts.SymbolFlags.Alias ? types.getAliasedSymbol(s) : s;
  };
  const valeur = (n: ts.Node): ts.Expression | undefined => {
    const d = symbole(n)?.valueDeclaration;
    return d && ts.isVariableDeclaration(d) ? d.initializer : undefined;
  };
  /** Valeurs possibles d'un chemin : une constante, ou chaque valeur d'une boucle sur une liste littérale. */
  const textes = (n: ts.Node | undefined): string[] => {
    if (!n) return [];
    if (ts.isStringLiteralLike(n)) return [n.text];
    if (ts.isTemplateExpression(n)) return n.templateSpans.reduce((debuts, s) => debuts.flatMap((d) => textes(s.expression).map((v) => d + v + s.literal.text)), [n.head.text]);
    if (!ts.isIdentifier(n)) return [];
    const t = types.getTypeAtLocation(n), litteraux = (t.isUnion() ? t.types : [t]).flatMap((x) => (x.isStringLiteral() ? [x.value] : []));
    return litteraux.length ? litteraux : textes(valeur(n));
  };
  /** Le routeur d'une fonction qui le construit et le rend est celui qu'elle déclare. */
  const routeur = (n: ts.Node): ts.Symbol | undefined => {
    const s = symbole(n), v = valeur(n);
    if (!v || !ts.isCallExpression(v) || !ts.isIdentifier(v.expression)) return s;
    const f = symbole(v.expression)?.valueDeclaration;
    let rendu: ts.Symbol | undefined;
    if (f && ts.isFunctionDeclaration(f)) f.body?.forEachChild((m) => { if (ts.isReturnStatement(m) && m.expression) rendu = symbole(m.expression); });
    return rendu ?? s;
  };

  type Lu = { champs: Set<string>; dictionnaires: Set<string>; libres: Set<string>; envois: Set<string> };
  const lireType = (t: ts.Type, r: Lu, cle: string, vus: Set<ts.Type>): void => {
    if (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return void r.libres.add(cle);
    if (t.isUnion()) return t.types.forEach((x) => lireType(x, r, cle, vus));
    if (!(t.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) || vus.has(t)) return;
    vus.add(t);
    if (["Date", "Buffer", "Uint8Array"].includes(t.symbol?.name ?? "") || t.getCallSignatures().length) return;
    if (types.isArrayType(t) || types.isTupleType(t)) return types.getTypeArguments(t as ts.TypeReference).forEach((x) => lireType(x, r, cle, vus));
    const index = t.getStringIndexType();
    if (index) {
      if (index.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) r.libres.add(cle);
      else {
        r.dictionnaires.add(cle);
        lireType(index, r, cle, vus);
      }
    }
    for (const p of t.getProperties()) {
      const d = p.valueDeclaration ?? p.declarations?.[0], x = d ? types.getTypeOfSymbolAtLocation(p, d) : types.getTypeOfSymbol(p);
      if (x.getCallSignatures().length) continue;
      r.champs.add(p.name);
      lireType(x, r, p.name, vus);
    }
  };
  const lireReponses = (n: ts.Node, r: Lu, suivis: Set<ts.Node>): void => {
    if (suivis.has(n)) return;
    suivis.add(n);
    const voir = (m: ts.Node): void => {
      // Corps nommé par son type avant d'être rendu par une aide (`ok(vue satisfies Vue)`).
      if (ts.isSatisfiesExpression(m)) lireType(types.getTypeFromTypeNode(m.type), r, "", new Set());
      if (ts.isCallExpression(m)) {
        const f = m.expression;
        if (ts.isPropertyAccessExpression(f) && /^_?res\b/.test(f.expression.getText())) {
          const quoi = f.name.text, corps = m.arguments[0];
          if (quoi === "json" && corps) lireType(types.getTypeAtLocation(corps), r, "", new Set());
          else if (ENVOIS.has(quoi) && corps) r.envois.add(quoi);
        } else if (m.arguments.some((a) => /^_?res$/.test(a.getText()))) {
          if (f.getText() === "pipeline") r.envois.add("flux");
          const d = ts.isIdentifier(f) ? symbole(f)?.valueDeclaration : undefined;
          if (d) lireReponses(d, r, suivis);
        }
      }
      ts.forEachChild(m, voir);
    };
    ts.forEachChild(n, voir);
  };

  const routes = new Map<ts.Symbol, { verbe: string; chemins: string[]; fichier: string; noeud: ts.CallExpression }[]>(), montages = new Map<ts.Symbol, { chemin: string; cible: ts.Symbol }[]>();
  /** Fonctions posées devant toutes les routes d'un routeur : elles peuvent répondre à leur place. */
  const devant = new Map<ts.Symbol, ts.Node[]>();
  /** Routeurs que le serveur nomme : deux routeurs de même nom ne se confondent pas. */
  const servis = new Set<ts.Symbol>();
  const ajouter = <T,>(m: Map<ts.Symbol, T[]>, s: ts.Symbol, x: T) => void m.set(s, [...(m.get(s) ?? []), x]);
  for (const source of programme.getSourceFiles().filter((f) => /\/src\/(routes\/|app\.ts)/.test(f.fileName) && !f.isDeclarationFile)) {
    const duServeur = source.fileName.endsWith("/src/app.ts");
    const voir = (n: ts.Node): void => {
      if (duServeur && ts.isIdentifier(n) && /router$/i.test(n.text)) {
        const s = symbole(n);
        if (s) servis.add(s);
      }
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)) {
        const verbe = n.expression.name.text, porteur = n.expression.expression;
        if (/router$/i.test(porteur.text) && VERBES.has(verbe)) {
          const chemins = textes(n.arguments[0]), s = symbole(porteur);
          if (s) ajouter(routes, s, { verbe: verbe.toUpperCase(), chemins, fichier: nomDe(source.fileName), noeud: n });
        } else if (verbe === "use" && symbole(porteur)) {
          const chemin = textes(n.arguments[0])[0] ?? "";
          for (const a of n.arguments) if (ts.isArrowFunction(a) || ts.isFunctionExpression(a)) ajouter(devant, symbole(porteur)!, a);
          for (const a of n.arguments) if (ts.isIdentifier(a) && /router$/i.test(a.text)) ajouter(montages, symbole(porteur)!, { chemin, cible: routeur(a)! });
        }
      }
      ts.forEachChild(n, voir);
    };
    voir(source);
  }

  const relevees: RouteRelevee[] = [];
  const visiter = (s: ts.Symbol, prefixe: string): void => {
    for (const r of routes.get(s) ?? []) {
      if (!r.chemins.length) throw new Error(`Route au chemin non lisible : ${r.noeud.getText().slice(0, 80)} (${r.fichier})`);
      const releve: Lu = { champs: new Set(), dictionnaires: new Set(), libres: new Set(), envois: new Set() };
      for (const n of [...(devant.get(s) ?? []), r.noeud]) lireReponses(n, releve, new Set());
      for (const c of r.chemins) relevees.push({ methode: r.verbe, chemin: prefixe + (c === "/" ? "" : c), fichier: r.fichier, ...releve });
    }
    for (const m of montages.get(s) ?? []) visiter(m.cible, prefixe + m.chemin);
  };
  for (const [nom, prefixe] of Object.entries(entrees)) {
    const trouves = [...new Set([...routes.keys(), ...montages.keys()])].filter((x) => x.name === nom && servis.has(x));
    if (trouves.length !== 1) throw new Error(`${trouves.length ? "Plusieurs routeurs servis" : "Aucun routeur servi"} sous le nom ${nom}`);
    visiter(trouves[0]!, prefixe);
  }
  const canaux = Object.fromEntries(messages.map((nom) => {
    const d = programme.getSourceFiles().flatMap((f) => f.statements.filter((n) => ts.isTypeAliasDeclaration(n) && n.name.text === nom))[0], lu: Lu = { champs: new Set(), dictionnaires: new Set(), libres: new Set(), envois: new Set() };
    if (!d) throw new Error(`Type de message introuvable : ${nom}`);
    lireType(types.getTypeAtLocation(d), lu, "", new Set());
    return [nom, lu.champs];
  }));
  return { routes: relevees, messages: canaux };
}
