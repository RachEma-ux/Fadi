/** F11 et F08 · rendu commun d'un tableau exporté : mêmes cellules, textes du dessin échappés, aucun script ni ressource. */
import { describe, expect, it } from "vitest";
import { tableauHtml, tableauMarkdown, type TableauExport } from "./tableaux-export.js";

const tableau: TableauExport = {
  titre: "Nomenclature des matières", langue: "fr", entetes: ["Matière", "Surface (m²)", "Faces", "Objets"],
  lignes: [["Chêne <b>massif</b> & \"vernis\"", "12,5", 4, 2], ["Pin | sapin *brut* `x` [lien](http://a)\n# titre", "1234,25", 1, 1]],
  total: ["Total", "1246,75", 5, 3],
};

describe("tableau exporté en HTML", () => {
  const html = tableauHtml(tableau);
  it("document autonome : langue, encodage, politique qui interdit script et ressource externe", () => {
    expect(html.startsWith("<!DOCTYPE html>\n<html lang=\"fr\">")).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/<script|<link|<img|src=|href=|@import|url\(/i);
  });
  it("textes du dessin échappés, nombres repris tels quels", () => {
    expect(html).toContain("Chêne &lt;b&gt;massif&lt;/b&gt; &amp; &quot;vernis&quot;");
    expect(html).not.toContain("<b>massif</b>");
    for (const n of ["12,5", "1234,25", "1246,75"]) expect(html).toContain(`<td>${n}</td>`);
    expect(html).toContain('<tfoot><tr><th scope="row">Total</th>');
  });
  it("total général à la fin seulement : le pied n'est pas répété à chaque page imprimée", () => {
    expect(html).toMatch(/tfoot\{[^}]*display:table-row-group/);
    expect(html).not.toMatch(/thead\{[^}]*display/);
  });
});

describe("tableau exporté en Markdown", () => {
  const md = tableauMarkdown(tableau);
  it("une ligne par ligne du tableau, total compris, même nombre de colonnes", () => {
    const lignes = md.split("\n").filter((l) => l.startsWith("|"));
    expect(lignes).toHaveLength(2 + tableau.lignes.length + 1);
    for (const l of lignes) expect(l.split(/(?<!\\)\|/).length - 2).toBe(4);
  });
  it("balisage neutralisé : barre, emphase, code, lien, titre et retour à la ligne", () => {
    expect(md).toContain("Pin \\| sapin \\*brut\\* \\`x\\` \\[lien\\](http://a) \\# titre");
    expect(md).toContain("Chêne \\<b\\>massif\\</b\\> &amp; \"vernis\"");
    // Une entité écrite dans un nom reste du texte.
    const { total: _total, ...sansTotal } = tableau;
    expect(tableauMarkdown({ ...sansTotal, lignes: [["&lt;b&gt;", "1", 1, 1]] })).toContain("| &amp;lt;b&amp;gt; | 1 | 1 | 1 |");
    expect(md).toContain("| Total | 1246,75 | 5 | 3 |");
  });
});

describe("notes sous le tableau", () => {
  it("rendues après le tableau, échappées, en HTML comme en Markdown", () => {
    const t2 = { ...tableau, notes: ["1 ligne non évaluée : <Plateau> | étiré"] };
    expect(tableauHtml(t2)).toContain("</table>\n<p>1 ligne non évaluée : &lt;Plateau&gt; | étiré</p>");
    expect(tableauMarkdown(t2).trimEnd().endsWith("1 ligne non évaluée : \\<Plateau\\> \\| étiré")).toBe(true);
    expect(tableauHtml(tableau)).not.toContain("<p>");
  });
});
