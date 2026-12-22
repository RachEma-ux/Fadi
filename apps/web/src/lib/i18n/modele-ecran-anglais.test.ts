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
  "D · imports (IFC, STEP, OBJ, STL, glTF, GLB, PLY, 3MF, COLLADA, 3DS, KML)": ["formats-3d.ts", "echanges-coordonnees.ts", "echanges-ifc-lecture.ts", "echanges-import.ts", "ifc-step.ts", "ifc-structure.ts", "gltf-lot.ts", "kml.ts"],
  "D · nuages de points": ["nuage-points.ts"],
  "D · ombres capturées": ["ombres-capturees.ts"],
  "E · bibliothèques et fichiers lus (CSV, XML, courbes)": ["bibliotheque-elements.ts", "bibliotheque-matieres.ts", "classification.ts", "exigences-bim.ts", "nuanciers.ts", "xml-mini.ts", "courbes-libres.ts"],
  "E · avis d'écran": ["etude-solaire.ts", "lisibilite.ts", "objet-escalier-v2.ts", "panneaux-bois.ts", "points-dispersion.ts", "scenes-liste.ts", "versions-l7.ts", "personnalisation-sandbox.ts"],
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
  "GlobalId IFC dupliqué : ": "morceau, phrase entière au dictionnaire (« GlobalId IFC dupliqué : {0} »)",
  "non précisé": "statut écrit dans le fichier IFC produit (D-163)",
  "Tiré du site du projet « {0} » : origine du dessin à l'emplacement, projetée par Fadi": "description écrite dans le fichier IFC produit (D-163)",
  "Ombres capturées": "nom de la balise fournie par Fadi, enregistrée dans le modèle",
  "Ombre portée le {0}.{1}.{2} à {3} h {4} (heure {5}) sur la face {6}.": "description enregistrée sur l'objet posé (donnée du modèle)",
  "Position du soleil : algorithme de la NOAA (d'après J. Meeus), hauteur géométrique sans réfraction atmosphérique.": "hypothèse du rapport produit ; l'écran montre celle du catalogue",
  "Ombre portée par les objets visibles de la Planche situés du côté du soleil ; projection exacte selon la direction du soleil (calcul de « Projeter sur une face »).": "hypothèse du rapport produit ; l'écran montre celle du catalogue",
  "Relief lointain et bâtiments non modélisés : non évalués.": "hypothèse du rapport produit ; l'écran montre celle du catalogue",
  "Ombre propre : la face est étudiée du côté de sa normale ; si le soleil est derrière, elle est entièrement à l'ombre (refus motivé).": "hypothèse du rapport produit ; l'écran montre celle du catalogue",
  "Masques : objets de la Planche seulement, silhouette par tranches d'azimut de {0}° vue de chaque point.": "hypothèse du rapport produit ; l'écran montre celle du catalogue",
  "Soleil pris au milieu de chaque pas de temps ; un jour calculé représente les jours jusqu'au suivant.": "hypothèse du rapport produit ; l'écran montre celle du catalogue",
  "Part à l'ombre = temps où le soleil est levé mais derrière la face ou masqué, rapporté au temps où le soleil est levé ; la nuit n'est pas comptée.": "hypothèse du rapport produit ; l'écran montre celle du catalogue",
  "Travée introuvable.": "erreur de programmation (indice hors des travées), jamais montrée à la personne",
  "Étude solaire": "nom de la balise fournie par Fadi, enregistrée dans le modèle",
  "Maître d'ouvrage": "rôle écrit dans le document de version produit (D-163)",
  "Auteur du projet": "rôle écrit dans le document de version produit (D-163)",
  "Bois et menuiserie": "libellé de profil ; l'écran montre celui du catalogue (personnaliser.profil.bois)",
  "Volumes et solides": "libellé de profil ; l'écran montre celui du catalogue (personnaliser.profil.volumes)",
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
  it("lot D : messages composés à l'écran", () => {
    expect(t.traduire("GlobalId IFC dupliqué : 2O2Fr$t4X7Zf8NOew3FLOH")).toBe("Duplicate IFC GlobalId: 2O2Fr$t4X7Zf8NOew3FLOH");
    expect(t.traduire("LAS tronqué : 1\u202f200 points annoncés, 1\u202f150 présents.")).toBe("Truncated LAS: 1,200 points announced, 1,150 present.");
    expect(t.traduire("Face OBJ hors des sommets : « f 1 2 9 »")).toBe("OBJ face outside the vertices: “f 1 2 9”");
    expect(t.traduire("glTF à maillages compressés Draco (KHR_draco_mesh_compression) : non lu sans bibliothèque. Exportez le fichier sans compression.")).toBe("glTF with Draco-compressed meshes (KHR_draco_mesh_compression): not read without a library. Export the file without compression.");
  });
  it("lot E : un nom de colonne cité reste tel quel (en-têtes CSV en français)", () => {
    expect(t.traduire("colonne inconnue ou répétée : « couleur » (attendues : nom, teinte)")).toBe("unknown or repeated column: “couleur” (expected: nom, teinte)");
    expect(t.traduire("Distance projetée : 12,5 m")).toBe("Projected distance: 12.5 m");
  });
  it("phrases assemblées : traduites entières, nom saisi gardé", () => {
    expect(t.traduire("L'objet « Mur nord » est verrouillé : déverrouillez-le (Info entité ou menu contextuel) pour le modifier.")).toBe("Object “Mur nord” is locked: unlock it (Entity info or context menu) to change it.");
    expect(t.traduire("Escalier en L — correspondance des volées et des surfaces absente")).toMatch(/flight and surface correspondence missing$/);
    expect(t.traduire("Référence « Porte! » : aucun objet de ce nom dans le composant.")).toBe("Reference “Porte!”: no object of this name in the component.");
  });
});
