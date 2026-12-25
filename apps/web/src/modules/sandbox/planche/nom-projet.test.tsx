import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { baliserOccurrences, executerScript, lireModelePlanche, modeleVide, modifierAnnotations, type Modele } from "@parcours/sandbox-planche-model";
import { traduireTexteInterface } from "../../../lib/i18n";
import { NomProjet, OptionNom } from "./nom-projet";
import { NavigateurPlanche, PanneauComposants } from "./panneaux-objets";

const traduire = (texte: string) => traduireTexteInterface(texte, "en");
const VIDES = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const entites = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

/**
 * Ce que montrerait la traduction de l'interface (lib/i18n/dom.ts) sur ce balisage : chaque nœud de texte hors d'un
 * élément `translate="no"` passe par le traducteur, comme à l'affichage en anglais.
 */
async function afficheEnAnglais(html: string): Promise<string> {
  const pile: boolean[] = [];
  let sortie = "";
  for (const m of html.matchAll(/<(\/?)([a-zA-Z0-9]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) {
      const texte = entites(m[5]);
      sortie += pile.at(-1) ? texte : await traduire(texte);
    } else if (m[1]) pile.pop();
    else if (!VIDES.has(m[2]!.toLowerCase()) && !m[4]) pile.push((pile.at(-1) ?? false) || /\stranslate="no"/.test(m[3]!));
    if (m[5] === undefined && !m[1]) sortie += " ";
  }
  return sortie;
}

/** Noms du projet qui sont aussi des libellés du dictionnaire : la traduction les changerait s'ils n'étaient pas marqués. */
const NOMS = ["Pièce 2", "Escalier", "Fenêtre", "Toiture"];

function modeleAvecNoms(): Modele {
  const base = executerScript('planche.composant(planche.boite([0,0,0],1,1,1),"Escalier");planche.composant(planche.boite([3,0,0],1,1,1),"Fenêtre");', modeleVide()).modele;
  const annote = modifierAnnotations(base, (a) => { a.balises.toiture = { id: "toiture", nom: "Toiture", couleur: "#d06022", visible: true }; }).modele;
  const [escalier, fenetre] = Object.values(annote.racine.occurrences).sort((x, y) => (annote.definitions[x.definition]!.nom < annote.definitions[y.definition]!.nom ? -1 : 1));
  const balise = baliserOccurrences(annote, [escalier!.id], "toiture", {}).modele;
  const brut = JSON.parse(JSON.stringify(balise));
  brut.racine.occurrences[fenetre!.id].nom = "Pièce 2";
  return lireModelePlanche(brut)!;
}
const rien = () => {};

describe("noms du projet jamais traduits (D-163)", () => {
  it("le dictionnaire traduirait ces noms : l'essai garde un vrai risque", async () => {
    for (const n of NOMS) expect(await traduire(n)).not.toBe(n);
    expect(await afficheEnAnglais("<p>Escalier</p>")).toContain("Staircase");
  });

  it("NomProjet et OptionNom gardent le nom ; une valeur de Fadi à côté reste traduite", async () => {
    const html = renderToStaticMarkup(<div><NomProjet>Escalier</NomProjet><select><OptionNom value="t">Toiture</OptionNom><option value="">Par défaut</option></select><p>Sans balise</p></div>);
    const vu = await afficheEnAnglais(html);
    expect(vu).toContain("Escalier");
    expect(vu).toContain("Toiture");
    expect(vu).not.toContain("Par défaut");
    expect(vu).not.toContain("Sans balise");
  });

  it("Navigateur : lignes et balise gardent les noms du projet", async () => {
    const vu = await afficheEnAnglais(renderToStaticMarkup(<NavigateurPlanche modele={modeleAvecNoms()} selection={[]} dans={undefined} cheminContexte={[]} lecture={false} isolement={null}
      onSelectionner={rien} onEntrer={rien} onCibler={rien} onMasquer={rien} onSupprimer={rien} onDemarrerRenommage={rien} onRemonter={rien} onIsoler={rien} />));
    for (const n of ["Escalier", "Pièce 2", "Toiture"]) expect(vu).toContain(n);
  });

  it("Composants : la liste des définitions garde leurs noms", async () => {
    const vu = await afficheEnAnglais(renderToStaticMarkup(<PanneauComposants modele={modeleAvecNoms()} lecture={false} onModifier={rien} onSelectionner={rien}
      remplacement={{ onPreparer: () => ({ ok: false, message: "refus" }), onConfirmer: () => "" }} />));
    for (const n of ["Escalier", "Fenêtre"]) expect(vu).toContain(n);
  });
});
