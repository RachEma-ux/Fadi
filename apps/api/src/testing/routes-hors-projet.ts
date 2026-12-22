/**
 * Relevé des routes servies hors de `/projects/:projectId` qui touchent au contenu d'un projet : la garde des routes du
 * projet ne relit pas leurs réponses. Chaque route est suivie dans le code, de fonction en fonction, jusqu'aux tables d'un
 * projet. Sert à `lib/position-hors-projet.test.ts`.
 */
import { resolve } from "node:path";
import ts from "typescript";

const VERBES = new Set(["get", "post", "put", "patch", "delete", "all"]);
/** Tables d'un projet en SQL écrit à la main : par leur nom, ou par la colonne qui désigne le projet. */
const SQL_PROJET = /\bproj(?:ec|e)t_id\b|\b(?:FROM|JOIN|INTO|UPDATE)\s+(?:projects|project_\w+|projet_\w+|parcels|step_\w+|programme_\w+|atelier_\w+|studio_\w+)\b/i;

export interface RouteHorsProjet {
  readonly route: string;
  readonly fichier: string;
  /** Fonctions traversées, de la route à la table. */
  readonly par: string;
  /** Noms de toutes les fonctions que la route peut appeler ; `can_export` : une requête exige ce droit. */
  readonly fonctions: ReadonlySet<string>;
  /** Champs écrits par la route et par les fonctions de son fichier (`projetCode`, `publication`…). */
  readonly champs: ReadonlySet<string>;
  /** Codes et noms de projet lus en base sans passer par `identiteDeProjet` : extraits du code en cause. */
  readonly identitesNues: readonly string[];
}

/** Colonnes d'un projet qui le nomment. En SQL, elles se lisent sous ces seuls noms, que la garde reconnaît. */
const ALIAS: Readonly<Record<string, string>> = { code: "projet_code", name: "projet_nom" };
const IDENTITE = /^identites?DeProjets?$/;
/** Morceau de requête dont le texte ne se lit pas dans le code. */
const INCONNU = "\u25a1";
/** Requête sur une seule forme : sans guillemets ni commentaires, un blanc entre les mots, rien autour des points. */
const requeteNette = (brut: string): string => brut.replace(/\\?"/g, "").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/\\[nrt]/g, " ").replace(/\s+/g, " ").replace(/ ?\. ?/g, ".");
/** Ce qu'une requête hors d'un projet peut lire de la table des projets, avec un alias ; `code` et `name` seulement sous leurs noms convenus. */
const COLONNES_PERMISES = /^(?:id|owner_id|status|deleted_at)$/;
const FORMES_PERMISES = [
  /\b(?:FROM|JOIN) projects (?:AS )?(?!(?:ON|WHERE|SET)\b)\w+(?= (?:ON|WHERE|LEFT|JOIN|INNER|ORDER|FOR|LIMIT|GROUP)\b|[ )]*$| ?[,)])/gi,
  /\bUPDATE projects SET\b(?!.*\bRETURNING\b)/gi, /\bINSERT INTO projects ?\((?!.*\bRETURNING\b)/gi, /\bDELETE FROM projects WHERE\b(?!.*\bRETURNING\b)/gi,
];
/** La garde de position : elle lit le point déclaré du projet pour le masquer, et ses champs déclarés ne sont pas une requête. */
const GARDE_ELLE_MEME: readonly (readonly [string, RegExp])[] = [["/lib/position-projet.ts", /^p\.site_observations \(/], ["/lib/position-formes.ts", /^(?:projects \(forme|code ou name)/]];
/** Écarts à la liste de ce qui est permis : la table sous une autre forme, une autre colonne, un nom convenu relu sous un autre nom. */
function horsListe(sql: string): string[] {
  const ecarts = /\b(?:U&|E')/i.test(sql) ? ["U& ou E'' (texte codé)"] : [];
  if (!/\bprojects\b/i.test(sql)) return ecarts;
  const alias = new Set([...sql.matchAll(/\b(?:FROM|JOIN) projects (?:AS )?(\w+)/gi)].map((m) => m[1]!.toLowerCase()));
  const reste = FORMES_PERMISES.reduce((t, f) => t.replace(f, " "), sql.replace(/\bpublic\./gi, ""));
  if (/\bprojects\b/i.test(reste)) ecarts.push("projects (forme non permise)");
  if (/\b\w+ ?\([^()]*\) AS (?:(?:NOT )?MATERIALIZED )?\(/i.test(sql)) ecarts.push("WITH (colonnes renommées)");
  if (/(?<![.\w])(?:code|name)\b(?! ?[(.])/i.test(reste.replace(/\bAS \w+/gi, " "))) ecarts.push("code ou name (sans alias)");
  for (const m of sql.matchAll(/(?<![.\w])(\w+)\.(\w+)(?: AS (\w+))?/gi)) {
    if (!alias.has(m[1]!.toLowerCase()) || COLONNES_PERMISES.test(m[2]!)) continue;
    if (!(m[2]! in ALIAS) || m[3] !== ALIAS[m[2]!]) ecarts.push(`${m[0]} (colonne non permise)`);
  }
  // Le nom convenu ne paraît qu'à sa définition : relu dans la même requête, il pourrait en sortir sous un autre.
  for (const c of Object.values(ALIAS)) if ((sql.match(new RegExp(String.raw`\b${c}\b`, "gi")) ?? []).length !== (sql.match(new RegExp(String.raw`\b\w+\.\w+ AS ${c}\b`, "g")) ?? []).length) ecarts.push(`${c} (relu dans la requête)`);
  return ecarts;
}
/** Lectures SQL de la ligne, du code ou du nom d'un projet, hors de leurs noms convenus. */
export function identitesSql(brut: string): string[] {
  return [...new Set([...identitesNommees(brut), ...horsListe(requeteNette(brut))])];
}
function identitesNommees(brut: string): string[] {
  const sql = requeteNette(brut), TABLE = String.raw`(?:ONLY )?(?:\(? ?)?(?:public\.)?projects`;
  const nus = [...sql.matchAll(/\bTABLE (?:ONLY )?(?:public\.)?projects\b/gi)].map((m) => m[0]);
  // Une table ou une colonne calculée : la requête ne dit plus ce qu'elle lit.
  if (/\b(?:SELECT|UPDATE|DELETE|WITH)\b/i.test(sql)) nus.push(...[...sql.matchAll(new RegExp(String.raw`(?:\b(?:FROM|JOIN|TABLE)) (?:ONLY )?(?:public\.)?\w*${INCONNU}\w*`, "gi"))].map((m) => `${m[0]} (table calculée)`));
  const poses = [...sql.matchAll(new RegExp(String.raw`(?:\b(?:FROM|JOIN)|,) ?${TABLE}\b\)?(?: (?:AS )?(?!(?:ON|WHERE|JOIN|LEFT|RIGHT|FULL|NATURAL|INNER|ORDER|GROUP|LIMIT|FOR|SET|USING|CROSS|RETURNING|UNION|HAVING|TABLESAMPLE)\b)(\w+)( ?\()?)?`, "gi"))];
  if (!poses.length) return nus;
  nus.push(...poses.filter((m) => m[2]).map((m) => `${m[1]} (colonnes renommées)`));
  const alias = [...new Set(poses.map((m) => m[1] ?? "projects"))], cites = new Set(alias.map((x) => x.toLowerCase()));
  nus.push(...[...sql.matchAll(new RegExp(String.raw`(?<!\.)\b(\w+)\)?\.(code|name|\*|\w*${INCONNU}\w*)(?![\w(])( AS (\w+))?`, "gi"))]
    .filter((m) => cites.has(m[1]!.toLowerCase()) && (m[4] === undefined || m[4] !== ALIAS[m[2]!.toLowerCase()])).map((m) => m[0]));
  // La ligne entière, sans nommer ses colonnes : `row_to_json(p)`, `(p).code`, `SELECT p FROM projects p`.
  nus.push(...alias.flatMap((a) => [...sql.matchAll(new RegExp(String.raw`(?<![.\w'$])${a}\b(?!\.|\w)`, "gi"))]
    .filter((m) => !new RegExp(String.raw`(?:\b(?:FROM|JOIN|INTO|UPDATE)|,) ?(?:ONLY )?(?:\(? ?)?(?:public\.)?(?:projects\)? (?:AS )?)?$`, "i").test(sql.slice(0, m.index))).map(() => `${a} (ligne entière)`)));
  // Sans préfixe, la colonne ne dit pas de quelle table elle vient : à écrire avec son alias.
  const liste = new RegExp(String.raw`\bSELECT (.*?)\bFROM ${TABLE}\b`, "i").exec(sql)?.[1] ?? "";
  return [...nus, ...[...liste.matchAll(new RegExp(String.raw`(?<![.\w])(?:code|name|\*|${INCONNU})(?![\w.(])`, "gi"))].map((m) => `${m[0]} (sans alias)`)];
}

/** `gardes` : préfixes dont une garde relit déjà toutes les réponses. `remplacer` : texte d'un fichier, pour essayer la garde. */
export function releverRoutesHorsProjet(racine: string, gardes: readonly string[], remplacer?: (fichier: string, texte: string) => string): { readonly toutes: number; readonly touchent: readonly RouteHorsProjet[] } {
  const conf = ts.parseJsonConfigFileContent(ts.readConfigFile(resolve(racine, "tsconfig.json"), ts.sys.readFile).config, ts.sys, racine);
  const hote = ts.createCompilerHost(conf.options), lire = hote.readFile.bind(hote);
  if (remplacer) hote.getSourceFile = (f, cible) => { const t = lire(f); return t === undefined ? undefined : ts.createSourceFile(f, remplacer(f, t), cible, true); };
  const programme = ts.createProgram(conf.fileNames, conf.options, hote), types = programme.getTypeChecker();
  // L'accès à la base charge tout le schéma : il ne dit rien des tables qu'une route lit.
  const interne = (n: ts.Node) => /\/apps\/api\/src\/(?!db\/client\.ts)/.test(n.getSourceFile().fileName);
  const symbole = (n: ts.Node): ts.Symbol | undefined => {
    const s = types.getSymbolAtLocation(n);
    return s && s.flags & ts.SymbolFlags.Alias ? types.getAliasedSymbol(s) : s;
  };
  /** Table déclarée dans le schéma, si elle appartient à un projet. */
  const tableDeProjet = (d: ts.Node): boolean => ts.isVariableDeclaration(d) && !!d.initializer && /^pgTable\(/.test(d.initializer.getText())
    && (/["']project_id["']/.test(d.initializer.getText()) || /^pgTable\(\s*["'](?:projects|studio_\w+|atelier_\w+)["']/.test(d.initializer.getText()));

  /** Chemin de fonctions jusqu'à une table d'un projet, ou `null`. Un nœud déjà vu dans ce parcours ne se relit pas. */
  const suivre = (n: ts.Node, vus: Set<ts.Node>): string[] | null => {
    if (vus.has(n)) return null;
    vus.add(n);
    let trouve: string[] | null = null;
    const voir = (m: ts.Node): void => {
      if (trouve || ts.isTypeNode(m) || ts.isImportDeclaration(m)) return;
      if ((ts.isStringLiteralLike(m) || ts.isTemplateHead(m) || ts.isTemplateMiddle(m) || ts.isTemplateTail(m)) && SQL_PROJET.test(m.text)) return void (trouve = []);
      if (ts.isIdentifier(m)) {
        // `{ lire }` désigne deux choses : le champ et la fonction du même nom.
        const s = ts.isShorthandPropertyAssignment(m.parent) ? types.getShorthandAssignmentValueSymbol(m.parent) : symbole(m);
        const cible = s && s.flags & ts.SymbolFlags.Alias ? types.getAliasedSymbol(s) : s;
        for (const d of cible?.declarations ?? []) {
          if (!interne(d) || ts.isTypeAliasDeclaration(d) || ts.isInterfaceDeclaration(d) || ts.isPropertySignature(d) || ts.isParameter(d) || ts.isBindingElement(d)) continue;
          if (tableDeProjet(d)) return void (trouve = [m.text]);
          const suite = suivre(d, vus);
          if (suite) return void (trouve = [m.text, ...suite]);
        }
      }
      ts.forEachChild(m, voir);
    };
    ts.forEachChild(n, voir);
    return trouve;
  };

  /** Toutes les fonctions du serveur qu'une route peut appeler, sans s'arrêter à la première table. */
  const fonctionsDe = (n: ts.Node, noms: Set<string>, vus: Set<ts.Node>): Set<string> => {
    const voir = (m: ts.Node): void => {
      if (ts.isTypeNode(m)) return;
      if ((ts.isStringLiteralLike(m) || ts.isTemplateLiteralToken(m)) && /\bAND \w+\.can_export\b/.test(m.text)) noms.add("can_export");
      if (ts.isIdentifier(m)) for (const d of symbole(m)?.declarations ?? []) {
        if (!interne(d) || vus.has(d) || !(ts.isFunctionDeclaration(d) || ts.isVariableDeclaration(d))) continue;
        vus.add(d);
        noms.add(m.text);
        fonctionsDe(d, noms, vus);
      }
      ts.forEachChild(m, voir);
    };
    ts.forEachChild(n, voir);
    return noms;
  };

  const somme = (n: ts.Node | undefined): n is ts.BinaryExpression => !!n && ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken;
  /** Texte d'une requête, ses morceaux mis bout à bout : constantes suivies, choix écrits à la suite ; le reste est `INCONNU`. */
  const texteSql = (n: ts.Node, profondeur = 0): string => {
    if (profondeur > 12) return INCONNU;
    const lire = (m: ts.Node) => texteSql(m, profondeur + 1);
    if (ts.isStringLiteralLike(n)) return n.text;
    if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => lire(s.expression) + s.literal.text).join("");
    if (somme(n)) return lire(n.left) + lire(n.right);
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)) return lire(n.expression);
    if (ts.isConditionalExpression(n)) return `${lire(n.whenTrue)} ${lire(n.whenFalse)}`;
    if (ts.isIdentifier(n)) {
      const d = symbole(n)?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer && ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const) return lire(d.initializer);
    }
    return INCONNU;
  };

  /** Lectures nues dans la route et tout ce qu'elle appelle. */
  const identitesNues = (n: ts.Node, vus: Set<ts.Node>): string[] => {
    const nus: string[] = [], noter = (m: ts.Node, quoi: string) => nus.push(`${m.getSourceFile().fileName.split("/src/")[1]} : ${quoi}`);
    const relue = (m: ts.Node): boolean => { for (let p = m.parent; p && !ts.isFunctionLike(p) || (p && ts.isArrowFunction(p) && !ts.isBlock(p.body)); p = p.parent) if (ts.isCallExpression(p) && IDENTITE.test(p.expression.getText())) return true; return false; };
    const formes = (t: ts.Type): readonly ts.Type[] => { const s = types.getNonNullableType(t); return s.isUnion() ? s.types : [s]; };
    const element = (u: ts.Type): ts.Type | undefined => (types.isArrayType(u) ? types.getTypeArguments(u as ts.TypeReference)[0] : undefined);
    /** Valeur qui porte le code ou le nom d'un projet : une ligne lue, ou une liste de lignes. */
    const porte = (t: ts.Type): boolean => formes(t).some((u) => Object.values(ALIAS).some((c) => u.getProperty(c)) || (!!element(u) && porte(element(u)!)));
    /** Projet entier, tel que le contrôle d'accès le rend (`loadProjectAccess`) : il circule dans le serveur, jamais dans une réponse. */
    const projetEntier = (t: ts.Type): boolean => formes(t).some((u) => ["ownerId", "code", "name"].every((c) => u.getProperty(c)) || (!!element(u) && projetEntier(element(u)!)));
    /** La ligne part entière : posée dans un objet ou un tableau, recopiée, rendue ou passée à une fonction. */
    const sortEntiere = (m: ts.Node): boolean => {
      if (!ts.isExpression(m) || ts.isAwaitExpression(m) || ts.isParenthesizedExpression(m) || ts.isAsExpression(m)) return false;
      let p: ts.Node = m.parent, x: ts.Node = m;
      while (ts.isParenthesizedExpression(p) || ts.isNonNullExpression(p) || ts.isAsExpression(p) || (ts.isConditionalExpression(p) && p.condition !== x) || (ts.isBinaryExpression(p) && /^(?:\?\?|\|\||&&)$/.test(p.operatorToken.getText()))) { x = p; p = p.parent; }
      if (ts.isFunctionLike(x)) return false;
      const sort = (ts.isPropertyAssignment(p) && p.initializer === x) || (ts.isShorthandPropertyAssignment(p) && p.name === x) || ts.isSpreadAssignment(p) || ts.isSpreadElement(p) || ts.isArrayLiteralExpression(p)
        || (ts.isCallExpression(p) && p.arguments.includes(x as ts.Expression) && !IDENTITE.test(p.expression.getText()) && !/\.(?:select|push)$/.test(p.expression.getText())) || (ts.isReturnStatement(p)) || (ts.isArrowFunction(p) && p.body === x);
      if (!sort) return false;
      const s = ts.isShorthandPropertyAssignment(p) ? types.getShorthandAssignmentValueSymbol(p) : undefined;
      const t = s ? types.getTypeOfSymbolAtLocation(s, m) : types.getTypeAtLocation(m);
      return porte(t) || (projetEntier(t) && !ts.isReturnStatement(p) && !ts.isArrowFunction(p) && (!ts.isCallExpression(p) || /\.(?:json|send|end|write)$/.test(p.expression.getText())));
    };
    const voir = (m: ts.Node): void => {
      // Le schéma et le contrôle d'accès manient la table entière ; ce qu'ils rendent est suivi par son type.
      if (ts.isTypeNode(m) || /\/src\/(?:db\/schema|lib\/owned-project)\.ts$/.test(m.getSourceFile().fileName)) return;
      if (sortEntiere(m) && !relue(m)) noter(m, `${m.getText().slice(0, 60)} (ligne entière)`);
      if (ts.isElementAccessExpression(m) && ts.isStringLiteralLike(m.argumentExpression) && Object.values(ALIAS).includes(m.argumentExpression.text) && !relue(m)) noter(m, m.getText());
      if ((ts.isStringLiteralLike(m) || ts.isTemplateExpression(m) || somme(m)) && !somme(m.parent)) for (const x of identitesSql(texteSql(m))) if (!GARDE_ELLE_MEME.some(([f, admis]) => m.getSourceFile().fileName.endsWith(f) && admis.test(x))) noter(m, x);
      if ((ts.isPropertyAccessExpression(m) || ts.isElementAccessExpression(m)) && projetEntier(types.getTypeAtLocation(m.expression)) && !relue(m)) {
        const cle = ts.isPropertyAccessExpression(m) ? m.name.text : ts.isStringLiteralLike(m.argumentExpression) ? m.argumentExpression.text : null;
        if (cle !== null && cle in ALIAS && !(ts.isIdentifier(m.expression) && m.expression.text === "projects")) noter(m, m.getText());
      }
      if (ts.isPropertyAccessExpression(m)) {
        if (Object.values(ALIAS).includes(m.name.text) && !relue(m)) noter(m, m.getText());
        if (m.name.text in ALIAS && ts.isIdentifier(m.expression) && m.expression.text === "projects"
          && !(ts.isPropertyAssignment(m.parent) && m.parent.name.getText() === ALIAS[m.name.text])) noter(m, m.getText());
      }
      // La table elle-même : `select().from(projects)`, `{ p: projects }`. Une jointure ou une écriture ne la lit pas entière.
      if (ts.isIdentifier(m) && m.text === "projects" && symbole(m)?.declarations?.some((d) => interne(d) && ts.isVariableDeclaration(d))
        && !(ts.isPropertyAccessExpression(m.parent) && m.parent.expression === m)) {
        const appel = ts.isCallExpression(m.parent) && ts.isPropertyAccessExpression(m.parent.expression) ? m.parent.expression : null;
        if (!appel || !/^(?:from|(?:left|inner|right|full)Join|insert|update|delete)$/.test(appel.name.text) || /\.select(?:Distinct)?\(\s*\)/.test(appel.expression.getText())) noter(m, "projects (table entière)");
      }
      if (ts.isBindingElement(m) && Object.values(ALIAS).includes((m.propertyName ?? m.name).getText())) noter(m, m.getText());
      if (ts.isIdentifier(m)) for (const d of symbole(m)?.declarations ?? []) {
        if (!interne(d) || vus.has(d) || !(ts.isFunctionDeclaration(d) || ts.isVariableDeclaration(d) || ts.isMethodDeclaration(d))) continue;
        vus.add(d);
        nus.push(...identitesNues(d, vus));
      }
      ts.forEachChild(m, voir);
    };
    ts.forEachChild(n, voir);
    return [...new Set(nus)];
  };
  const champsDe = (n: ts.Node, noms = new Set<string>(), vus = new Set<ts.Node>()): Set<string> => {
    ts.forEachChild(n, function voir(m): void {
      if (ts.isIdentifier(m)) for (const d of symbole(m)?.declarations ?? []) {
        if (d.getSourceFile() !== n.getSourceFile() || !ts.isFunctionDeclaration(d) || vus.has(d)) continue;
        vus.add(d);
        champsDe(d, noms, vus);
      }
      if ((ts.isPropertyAssignment(m) || ts.isShorthandPropertyAssignment(m)) && ts.isIdentifier(m.name)) noms.add(m.name.text);
      ts.forEachChild(m, voir);
    });
    return noms;
  };

  const textes = (n: ts.Node | undefined): string[] => {
    if (!n) return [];
    if (ts.isStringLiteralLike(n)) return [n.text];
    // Chemin composé dans une boucle : son texte suffit à le nommer.
    if (ts.isTemplateExpression(n)) return [n.getText().slice(1, -1)];
    if (ts.isArrayLiteralExpression(n)) return n.elements.flatMap(textes);
    if (ts.isIdentifier(n)) {
      const d = symbole(n)?.valueDeclaration;
      return d && ts.isVariableDeclaration(d) && d.initializer ? textes(d.initializer) : [];
    }
    return [];
  };
  const ROUTEUR = /router$/i;
  /** Par son nom, ou parce qu'il est créé par `Router()`. */
  const estRouteur = (n: ts.Identifier): boolean => {
    const d = symbole(n)?.valueDeclaration;
    return ROUTEUR.test(n.text) || (!!d && ts.isVariableDeclaration(d) && !!d.initializer && /^(?:express\.)?Router\(/.test(d.initializer.getText()));
  };
  /** Un routeur construit par une fonction (`export const xRouter = creer()`) est celui que cette fonction rend. */
  const routeurDe = (s: ts.Symbol | undefined): ts.Symbol | undefined => {
    const d = s?.valueDeclaration;
    if (!d || !ts.isVariableDeclaration(d) || !d.initializer || !ts.isCallExpression(d.initializer)) return s;
    return renduPar(d.initializer) ?? s;
  };
  const renduPar = (appel: ts.CallExpression): ts.Symbol | undefined => {
    const f = symbole(appel.expression)?.valueDeclaration;
    if (!f || !interne(f)) return undefined;
    let rendu: ts.Symbol | undefined;
    const voir = (m: ts.Node): void => {
      if (ts.isReturnStatement(m) && m.expression && ts.isIdentifier(m.expression) && estRouteur(m.expression)) rendu = symbole(m.expression);
      ts.forEachChild(m, voir);
    };
    voir(f);
    return rendu;
  };

  const routes = new Map<ts.Symbol, { verbe: string; chemins: string[]; noeud: ts.CallExpression }[]>(), montages = new Map<ts.Symbol, { chemin: string; cible: ts.Symbol }[]>();
  let directes: ts.Symbol | undefined;
  const entrees: { chemin: string; cible: ts.Symbol }[] = [];
  const ajouter = <T,>(m: Map<ts.Symbol, T[]>, s: ts.Symbol, x: T) => void m.set(s, [...(m.get(s) ?? []), x]);
  for (const source of programme.getSourceFiles().filter((f) => /\/apps\/api\/src\//.test(f.fileName) && !/\.(test|scenarios)\.ts$/.test(f.fileName))) {
    const voir = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)) {
        const verbe = n.expression.name.text, porteur = n.expression.expression, s = symbole(porteur);
        if (s && (estRouteur(porteur) || porteur.text === "app") && VERBES.has(verbe) && n.arguments.length > 1) {
          const chemins = textes(n.arguments[0]);
          if (!chemins.length) throw new Error(`Route au chemin non lisible : ${n.getText().slice(0, 80)}`);
          ajouter(routes, s, { verbe: verbe.toUpperCase(), chemins, noeud: n });
          if (porteur.text === "app") directes = s;
        } else if (s && verbe === "use" && (estRouteur(porteur) || porteur.text === "app")) {
          for (const chemin of textes(n.arguments[0]).length ? textes(n.arguments[0]) : [""]) for (const a of n.arguments) {
            const cible = ts.isIdentifier(a) && estRouteur(a) ? routeurDe(symbole(a)) : ts.isCallExpression(a) && ROUTEUR.test(a.expression.getText()) ? renduPar(a) : undefined;
            const dedans = [cible];
            // `app.use("/admin", (req, res, next) => … adminRouter(req, res, next))` : le routeur est appelé dans la fonction.
            if (ts.isArrowFunction(a)) ts.forEachChild(a, function chercher(m): void { if (ts.isIdentifier(m) && ROUTEUR.test(m.text)) dedans.push(routeurDe(symbole(m))); ts.forEachChild(m, chercher); });
            if (ROUTEUR.test(ts.isCallExpression(a) ? a.expression.getText() : a.getText()) && !cible && !ts.isStringLiteralLike(a)) throw new Error(`Routeur non suivi : ${a.getText()} (${chemin})`);
            for (const c of new Set(dedans)) if (c) porteur.text === "app" ? entrees.push({ chemin, cible: c }) : ajouter(montages, s, { chemin, cible: c });
          }
        }
      }
      ts.forEachChild(n, voir);
    };
    voir(source);
  }

  const touchent: RouteHorsProjet[] = [];
  let toutes = 0;
  const visiter = (s: ts.Symbol, prefixe: string): void => {
    for (const r of routes.get(s) ?? []) for (const c of r.chemins) {
      const route = `${r.verbe} ${prefixe}${c === "/" ? "" : c}`, vus = new Set<ts.Node>();
      toutes++;
      const par = suivre(r.noeud, vus);
      if (par) touchent.push({ route, fichier: r.noeud.getSourceFile().fileName.split("/src/")[1]!, par: par.join(" > "), fonctions: fonctionsDe(r.noeud, new Set(), new Set()), champs: champsDe(r.noeud), identitesNues: identitesNues(r.noeud, new Set()) });
    }
    for (const m of montages.get(s) ?? []) visiter(m.cible, prefixe + m.chemin);
  };
  if (directes) visiter(directes, "");
  for (const e of entrees) if (!gardes.some((g) => e.chemin === g)) visiter(e.cible, e.chemin);
  return { toutes, touchent };
}
