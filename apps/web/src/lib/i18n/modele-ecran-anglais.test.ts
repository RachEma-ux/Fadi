/**
 * Planche en anglais, lots C à E : textes du modèle montrés à l'écran (refus, avis de saisie, motifs), par famille de
 * fichiers. Le modèle garde son texte français ; la traduction se fait à l'affichage (`en.json`). Un texte d'une famille
 * sans traduction fait échouer l'essai. Ce qui ne part que dans un fichier produit (CSV, IFC, documents) reste en
 * français (D-163) et n'est pas relevé ici.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

const t = new Traducteur(dico as Record<string, string>);
const MODELE = join(__dirname, "..", "..", "..", "..", "..", "packages", "sandbox-planche-model", "src");

const FAMILLES: Readonly<Record<string, readonly string[]>> = {
  "C · composants, scripts, variation": ["composants-dynamiques.ts", "composants-l8.ts", "scripts.ts", "variation.ts", "visionneuse-script.ts"],
  "C · géométrie": ["geometrie-libre.ts"],
  "C · escaliers": ["escaliers-p118.ts", "escaliers-ifc.ts", "escaliers-supports.ts", "escaliers-tremies.ts"],
};

/**
 * Textes relevés qui ne se traduisent pas seuls, avec leur motif : morceaux assemblés dont la phrase entière est au
 * dictionnaire, code d'exemple des scripts (exécuté, pas affiché comme interface), noms fournis par Fadi (affichés tels
 * quels, décision du 22.12.2026), texte déjà anglais.
 */
const HORS: Readonly<Record<string, string>> = {
  "{0} et {1}": "morceau d'un refus de décalage, phrase entière au dictionnaire",
  ' : ""}est verrouillé : déverrouillez-le (Info entité ou menu contextuel) pour le modifier.': "morceau d'un gabarit imbriqué, phrases entières au dictionnaire",
  "Curve segments must be in the range from 3 to 999 (segments de courbe : de 3 à 999)": "message déjà bilingue",
  "Rangée de poteaux": "nom d'un script d'exemple fourni par Fadi",
  "Aire des faces sélectionnées": "nom d'un script d'exemple fourni par Fadi",
  "Longueur au sol : ": "code d'exemple d'un script",
  "Hauteur franchie : ": "code d'exemple d'un script",
  " — correspondance des volées et des surfaces absente": "morceau, traduit par le séparateur « — »",
  " : tableau stairs absent ou invalide": "morceau, phrase entière au dictionnaire",
  " : départ A déclaré sans volée physique identifiable": "morceau, phrase entière au dictionnaire",
  " hors décomposition volées et paliers, non exporté.": "morceau, phrase entière au dictionnaire",
  " absent ou invalide": "morceau, phrase entière au dictionnaire (« {0} absent ou invalide »)",
};

/** Littéraux français d'un fichier du modèle, la valeur `${…}` ou `{nom}` remplacée par `{n}`. */
function litteraux(f: string): string[] {
  const s = readFileSync(join(MODELE, f), "utf8");
  const out: string[] = [];
  for (const m of s.matchAll(/"((?:[^"\\\n]|\\.){3,})"|`((?:[^`\\\n]|\\.){3,})`/g)) {
    const ligne = s.slice(s.lastIndexOf("\n", m.index) + 1, m.index);
    if (/^\s*(\/\/|\*|\/\*)/.test(ligne)) continue;
    const brut = (m[1] ?? m[2])!;
    if (HORS[brut] !== undefined) continue;
    let i = 0;
    const fr = brut.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${i++}}`).replace(/\{[a-z]\w*\}/g, () => `{${i++}}`);
    if (HORS[fr] !== undefined) continue;
    if (!/[A-Za-zÀ-ÿ]{2,}\s+[A-Za-zÀ-ÿ]/.test(fr) || !/[àâçéèêëîïôûùü]|\b(le|la|les|des|du|une|un|est|pas|aucun|aucune|avec|sans|pour|dans|sur|au|ou|et|doit)\b/i.test(fr)) continue;
    if (/[{}]\s*[:;]|=>|\]\)|\.\w+\(|\bconst\b|\breturn\b/.test(fr.replace(/\{\d+\}/g, ""))) continue;
    out.push(fr);
  }
  return out;
}

const traduit = (fr: string) => {
  const exemple = fr.replace(/\{\d+\}/g, "3");
  const en = t.traduire(exemple);
  return en !== exemple && en !== exemple.replace(/(\d),(\d)/g, "$1.$2");
};

describe("Planche en anglais : textes du modèle montrés à l'écran", () => {
  for (const [famille, fichiers] of Object.entries(FAMILLES)) {
    it(`${famille} : chaque texte a sa traduction`, () => {
      const textes = fichiers.flatMap((f) => litteraux(f).map((fr) => ({ f, fr })));
      expect(textes.length).toBeGreaterThan(5);
      const manquants = [...new Set(textes.filter(({ fr }) => !traduit(fr)).map(({ f, fr }) => `${f} : ${fr}`))];
      expect(manquants).toEqual([]);
    });
  }
  it("phrases assemblées : traduites entières, nom saisi gardé", () => {
    expect(t.traduire("L'objet « Mur nord » est verrouillé : déverrouillez-le (Info entité ou menu contextuel) pour le modifier.")).toBe("Object “Mur nord” is locked: unlock it (Entity info or context menu) to change it.");
    expect(t.traduire("Escalier en L — correspondance des volées et des surfaces absente")).toMatch(/flight and surface correspondence missing$/);
    expect(t.traduire("Référence « Porte! » : aucun objet de ce nom dans le composant.")).toBe("Reference “Porte!”: no object of this name in the component.");
  });
});
