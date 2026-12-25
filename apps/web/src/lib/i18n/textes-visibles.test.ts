/**
 * Couverture anglaise de l'interface, sans navigateur : tout texte français visible écrit dans un écran (`*.tsx`) ou un
 * fichier de messages doit changer une fois traduit. Un nouvel écran sans traduction rend cet essai rouge, avec le fichier,
 * la ligne et le texte à ajouter dans `en.json`.
 * Limites : un texte construit ailleurs (fonction, table d'un fichier ordinaire) n'est pas lu ici, et un mot sans accent ni
 * mot-outil français n'est pas jugé ; la recette `interface-anglais.mjs` les relève à l'écran.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "./en.json";
import { textesVisibles, sembleFrancais } from "./textes-visibles";
import { Traducteur } from "./traduire";

const SRC = fileURLToPath(new URL("../../", import.meta.url));
/** Page de consultation autonome (`front-main.tsx`), en français seulement : elle ne charge pas la traduction. */
const HORS_TRADUCTION = new Set(["FrontApp.tsx"]);
/** Catalogues déjà bilingues : leur anglais est dans le fichier même. */
const BILINGUES = /^modules\/(sandbox|atelier\/nouveau)\/messages[^/]*\.ts$/;

/** Exemples de syntaxe affichés dans un champ : leurs mots sont des noms de champs, pas du texte. */
const SYNTAXE = [
  "{ \"id\": \"mon-script\", \"nom\": \"…\", \"parametres\": [], \"pour\": [], \"commandes\": [] }",
  "{nom} · {section} · {longueur}",
];
/** Gabarits dont une valeur est elle-même un texte : chaque forme complète est au dictionnaire. */
const COUVERTS_EN_FORME_COMPLETE = [
  "7 sur ce calque : 7 d'abord",
  "non évaluées (masse volumique manquante : 7)",
  "7 : 7. Aire géométrique, pas une surface réglementaire.",
  "Numéroter 7",
  "7 7 sans composition : matériau non renseigné.",
  "7 · hôte : 7",
  "Historique local borné : 7 (toujours à enregistrer)",
  "Supprimer « 7 » ne supprime aucune couche : 7 dans « Autres ».",
  "Essai du 7 à 7 : 7",
  "7 Écart : 7 m³ (tolérance 7 m³).",
  "premier obstacle au pas 7 (7 7)7",
  "Position non montrée par le propriétaire.7",
  "Section incomplète : 7 de la page :",
  "Rapport de fidélité joint (7).",
  "7 en m",
  "Dossier « 7 » : 7, 7avec sa source.",
  "La cote reste à 7.",
  "La cote passe de 7 à 7.",
  "« Garder ma saisie » remplace toute la liste : 1 7 ajouté ou changé par l'autre membre sera perdu.",
  "« Garder ma saisie » remplace toute la liste : 7 7s ajoutés ou changés par l'autre membre seront perdus.",
];
/** Clé technique de repli, jamais écrite à l'écran : `Svg` ne la montre pas. */
const CLES = ["outil sans icône : 7"];
const ADMIS = new Set([...CLES, ...SYNTAXE, ...COUVERTS_EN_FORME_COMPLETE]);

describe("textes visibles et leur anglais", () => {
  it("relève texte JSX, choix, gabarits, attributs et messages, sans les données ni les identifiants", () => {
    const lu = (source: string, messages = false) => textesVisibles("a.tsx", source, messages).map((t) => t.formes.at(-1));
    expect(lu('<p title="Un titre">Porte &lt; 3 m {a ? "ouverte" : `fermée à ${h}`} {b && "à revoir"}</p>'))
      .toEqual(["Un titre", "Porte < 3 m", "ouverte", "fermée à 7", "à revoir"]);
    expect(lu('<><b translate="no">Donnée privée</b><code>le code</code><Champ cle="mur-hauteur" aide="Une aide" className="le mur" /></>')).toEqual(["Une aide"]);
    expect(lu("<p>{`${n} couche${s} prête${s}`}</p>")).toEqual(["7 couche prête"]);
    expect(lu('const M = { a: "Aucune étude.", b: f("jamais lu") };', true)).toEqual(["Aucune étude."]);
    expect(lu('const T = { fr: { a: "Aucune étude." }, en: { a: "No study." }, b: "La zone." };', true)).toEqual(["No study.", "La zone."]);
    expect(["Aucune étude", "La zone", "l'étude", "Zone", "PDF"].map(sembleFrancais)).toEqual([true, true, true, false, false]);
  });

  it("chaque texte français visible a sa traduction", () => {
    const t = new Traducteur(en);
    const fichiers = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/"))
      .filter((f) => !/\.test\.tsx?$/.test(f) && !HORS_TRADUCTION.has(f) && !BILINGUES.test(f) && (f.endsWith(".tsx") || /(^|\/)messages[^/]*\.ts$/.test(f)));
    let lus = 0;
    const sans = fichiers.flatMap((f) => textesVisibles(f, readFileSync(SRC + f, "utf8"), f.endsWith(".ts")).flatMap(({ formes, ligne }) => {
      if (!sembleFrancais(formes[0]!)) return [];
      lus++;
      return ADMIS.has(formes[0]!) || formes.some((x) => t.traduire(x) !== x) ? [] : [`${f}:${ligne} ${formes[0]}`];
    }));
    expect(sans).toEqual([]);
    // Le relevé lit bien les écrans : une panne du lecteur ne passerait pas pour une couverture complète.
    expect(lus).toBeGreaterThan(5000);
  }, 60_000);

  it("une clé bordée d'espaces traduit le texte affiché après un nom", () => {
    const t = new Traducteur({ " · historique depuis le {0}": " · history since {0}", "Total : ": "Total: " });
    expect(t.traduire(" · historique depuis le 22.12.2026")).toBe(" · history since 22.12.2026");
    expect(t.traduire("Total : ")).toBe("Total: ");
  });
});
