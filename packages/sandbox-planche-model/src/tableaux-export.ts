/**
 * Rendu commun d'un tableau exporté en fichier (F11 nomenclatures, F08 débit) : HTML imprimable autonome et Markdown.
 * Mêmes lignes et mêmes nombres que le CSV : le tableau reçoit des cellules déjà écrites, rien n'est recalculé ni reformaté.
 * Tout texte venu du dessin (noms, attributs) est échappé ; le fichier ne contient ni script, ni ressource externe, ni
 * position, ni nom de compte : seulement le titre, les en-têtes et les cellules transmis.
 */
export type CelluleExport = string | number;
export interface TableauExport {
  readonly titre: string;
  /** Langue du document (attribut `lang`). */
  readonly langue: "fr" | "en";
  readonly entetes: readonly string[];
  readonly lignes: readonly (readonly CelluleExport[])[];
  /** Dernière ligne (total) rendue à part dans le HTML, comme dans le panneau. */
  readonly total?: readonly CelluleExport[];
  /** Phrases sous le tableau (ce qui n'y figure pas et pourquoi), échappées comme les cellules. */
  readonly notes?: readonly string[];
}

const echapperHtml = (v: CelluleExport): string => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Document HTML autonome : aucune ressource externe, aucun script (politique de sécurité du document qui l'interdit). */
export function tableauHtml(t: TableauExport): string {
  const ligne = (cellules: readonly CelluleExport[], balise: "td" | "th") =>
    `<tr>${cellules.map((c, i) => i === 0 && balise === "td" ? `<th scope="row">${echapperHtml(c)}</th>` : `<${balise}${balise === "th" ? ' scope="col"' : ""}>${echapperHtml(c)}</${balise}>`).join("")}</tr>`;
  return [
    "<!DOCTYPE html>",
    `<html lang="${t.langue}">`,
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
    `<title>${echapperHtml(t.titre)}</title>`,
    // Pied rendu comme un groupe de lignes : sinon le navigateur répète le total général au bas de chaque page imprimée.
    "<style>body{font:12pt system-ui,sans-serif;margin:2em}table{border-collapse:collapse}th,td{border:1px solid currentColor;padding:.3em .6em;text-align:left}"
      + "td{font-variant-numeric:tabular-nums}tfoot{display:table-row-group;font-weight:bold}@media print{body{margin:0}}</style>",
    "</head>",
    "<body>",
    `<h1>${echapperHtml(t.titre)}</h1>`,
    "<table>",
    `<thead>${ligne(t.entetes, "th")}</thead>`,
    `<tbody>${t.lignes.map((l) => ligne(l, "td")).join("")}</tbody>`,
    ...(t.total ? [`<tfoot>${ligne(t.total, "td")}</tfoot>`] : []),
    "</table>",
    ...(t.notes ?? []).map((n) => `<p>${echapperHtml(n)}</p>`),
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/**
 * Cellule Markdown : barre verticale, balisage et retours à la ligne neutralisés (le texte se lit tel quel). « & » devient
 * « &amp; » : un nom écrit « &lt;b&gt; » s'affiche ainsi, au lieu d'être lu comme une entité.
 */
const echapperMarkdown = (v: CelluleExport): string => String(v).replace(/&/g, "&amp;").replace(/[\r\n]+/g, " ").replace(/([\\`*_[\]<>|~#])/g, "\\$1");

/** Tableau Markdown (GFM) : titre, en-têtes, lignes, puis la ligne de total. */
export function tableauMarkdown(t: TableauExport): string {
  const ligne = (cellules: readonly CelluleExport[]) => `| ${cellules.map(echapperMarkdown).join(" | ")} |`;
  return [
    `# ${echapperMarkdown(t.titre)}`,
    "",
    ligne(t.entetes),
    `|${t.entetes.map(() => "---").join("|")}|`,
    ...t.lignes.map(ligne),
    ...(t.total ? [ligne(t.total)] : []),
    ...(t.notes?.length ? ["", ...t.notes.map(echapperMarkdown)] : []),
    "",
  ].join("\n");
}
