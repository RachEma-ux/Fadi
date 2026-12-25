/**
 * Construction de `donnees.ts` : seules les icônes que l'Atelier emploie, lues chez Tabler et dans les dessins de Fadi. Pur ;
 * réservé au générateur et à l'essai, jamais chargé à l'écran.
 */
import { ICONES_INTERFACE, ICONES_OUTILS } from "./noms";

type Noeud = readonly [string, Readonly<Record<string, string>>];

const camel = (a: string) => a.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase());

/** Éléments d'un dessin 24 × 24 : attributs nommés comme en React, le trait vient du conteneur. */
function noeudsDuDessin(svg: string, nom: string): Noeud[] {
  if (!svg.includes('viewBox="0 0 24 24"')) throw new Error(`Dessin « ${nom} » : grille de 24 attendue`);
  const noeuds = [...svg.matchAll(/<(path|circle|rect|line|polyline|polygon|ellipse)\b([^>]*?)\/?>/g)].map(
    ([, balise, a]): Noeud => [balise!, Object.fromEntries([...a!.matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, k, v]) => [camel(k!), v!]))],
  );
  if (!noeuds.length) throw new Error(`Dessin « ${nom} » : aucun élément`);
  return noeuds;
}

export function clesUtilisees(): string[] {
  return [...new Set<string>([...Object.values(ICONES_OUTILS), ...Object.values(ICONES_INTERFACE)])].sort();
}

export function texteDonnees(tabler: Readonly<Record<string, readonly Noeud[]>>, dessins: Readonly<Record<string, string>>, version: string): string {
  const lignes = clesUtilisees().map((cle) => {
    const [source, nom] = cle.split(":") as ["tabler" | "fadi", string];
    let noeuds: readonly Noeud[];
    if (source === "fadi") {
      const svg = dessins[nom];
      if (svg === undefined) throw new Error(`Dessin absent : ${nom}.svg`);
      noeuds = noeudsDuDessin(svg, nom);
    } else {
      const t = tabler[nom];
      if (!t) throw new Error(`Icône Tabler absente : ${nom}`);
      noeuds = t.map(([balise, a]): Noeud => [balise, Object.fromEntries(Object.entries(a).map(([k, v]) => [camel(k), v]))]);
    }
    return `  ${JSON.stringify(cle)}: ${JSON.stringify(noeuds)},`;
  });
  return `// Fichier généré par apps/web/scripts/generer-icones-atelier.ts — ne pas modifier à la main.
// Icônes : Tabler Icons ${version} (licence MIT, voir ../../sandbox/pictogrammes/LICENCE-TABLER-ICONS.txt) et dessins de Fadi.
export type NoeudIcone = readonly [string, Readonly<Record<string, string>>];

export const ICONES: Readonly<Record<string, readonly NoeudIcone[]>> = {
${lignes.join("\n")}
};
`;
}
