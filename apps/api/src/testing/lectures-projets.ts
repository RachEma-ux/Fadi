/**
 * Relevé, dans le code du serveur, des lectures d'un projet qui n'est pas forcément celui de l'adresse demandée, et des
 * noms de projet lus en base. Sert à `lib/position-lectures.test.ts`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import ts from "typescript";

export interface LectureRelevee {
  /** `chemin/fichier.ts fonction` ; une route est nommée par son verbe et son chemin. */
  readonly ou: string;
  readonly projet: string;
  /** Texte de la fonction ou de la route qui lit. */
  readonly corps: string;
}

/** Fonctions qui ouvrent un projet, ou en lisent le contenu entier, et la place de l'argument qui le désigne. */
const LECTEURS: Readonly<Record<string, number>> = { loadProjectAccess: 0, loadProjectAccessMany: 0, loadOwnedProject: 0, chargerModele: 1, exportProjectArchive: 1, preparerArchiveProjet: 1, publicationAvecModele: 1, versionDe: 0, publicationDe: 0 };
/** Projet de l'adresse, ou déjà ouvert par la route ; un paramètre reçu est jugé là où il est passé. */
const DU_PROJET = /^(projectId|scope\.projectId|s\.projectId|dossier|(project|access)(\.id)?|projectIdOf\(req\.params\)|projet\(req\)|param\(req, "projectId"\)|String\(req\.params\["projectId"\] \?\? ""\))$/;
const NOM_EN_BASE = /\bprojects\.name\b|\bprojectsTable\.name\b|\bpr?\.name\b(?= AS)|\bname FROM projects\b/;

const fichiers = (racine: string): string[] => ["lib", "routes"].flatMap((d) => (readdirSync(resolve(racine, d), { recursive: true }) as string[]).map((f) => resolve(racine, d, f)))
  .filter((f) => f.endsWith(".ts") && !/\.(test|scenarios|preuves[\w-]*)\.ts$/.test(f));

/** Nom de la fonction ou de la route de premier niveau qui contient `n`. */
function porteur(n: ts.Node): { nom: string; noeud: ts.Node } {
  let m = n;
  while (m.parent && !ts.isSourceFile(m.parent)) m = m.parent;
  if (ts.isFunctionDeclaration(m)) return { nom: m.name?.text ?? "", noeud: m };
  if (ts.isVariableStatement(m)) return { nom: m.declarationList.declarations[0]!.name.getText(), noeud: m };
  if (ts.isExpressionStatement(m) && ts.isCallExpression(m.expression) && ts.isPropertyAccessExpression(m.expression.expression)) {
    const chemin = m.expression.arguments[0];
    return { nom: `${m.expression.expression.name.text.toUpperCase()} ${chemin && ts.isStringLiteralLike(chemin) ? chemin.text : ""}`, noeud: m };
  }
  return { nom: "", noeud: m };
}

export function releverLectures(racine: string): { readonly autres: readonly LectureRelevee[]; readonly noms: ReadonlyMap<string, string> } {
  const autres: LectureRelevee[] = [], noms = new Map<string, string>();
  for (const f of fichiers(racine)) {
    const texte = readFileSync(f, "utf8"), nom = relative(racine, f), source = ts.createSourceFile(f, texte, ts.ScriptTarget.Latest, true);
    if (NOM_EN_BASE.test(texte)) noms.set(nom, texte);
    const voir = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text in LECTEURS) {
        const projet = n.arguments[LECTEURS[n.expression.text]!]?.getText() ?? "";
        if (!DU_PROJET.test(projet)) {
          const p = porteur(n);
          autres.push({ ou: `${nom} ${p.nom}`, projet, corps: p.noeud.getText() });
        }
      }
      ts.forEachChild(n, voir);
    };
    voir(source);
  }
  return { autres, noms };
}
