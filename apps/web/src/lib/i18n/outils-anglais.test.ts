/**
 * Planche en anglais, lot A : textes des outils affichés dans l'Instructeur, la barre d'aide et la barre de message
 * (conditions des étapes, champs Mesures, effets des touches, « après fin », consignes et refus des machines d'outils,
 * formes attendues par Mesures). Le modèle garde son texte français ; la traduction se fait à l'affichage (`en.json`).
 * Un texte d'outil sans traduction fait échouer l'essai. L'anglais ne doit rien couper : un essai de longueur compare
 * chaque texte anglais à son français et liste les vingt plus longs (captures à 390 et 1280 px : `e2e/planche-anglais-outils.mjs`,
 * jouées hors de ce serveur).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OUTILS } from "@parcours/sandbox-planche-model";
import { OUTILS as OUTILS_ATELIER } from "@parcours/planche-model";
import dico from "./en.json";
import { Traducteur } from "./traduire";
import { CATALOGUE as CATALOGUE_PLANCHE } from "../../modules/sandbox/messages";
import { CATALOGUE as CATALOGUE_ATELIER } from "../../modules/atelier/nouveau/messages";
import { afficherRaccourci } from "../../modules/sandbox/planche/outils-planche";

const t = new Traducteur(dico as Record<string, string>);
const MODELE = join(__dirname, "..", "..", "..", "..", "..", "packages", "sandbox-planche-model", "src");

/** Mots identiques dans les deux langues (« Arc », « Zoom ») : ni traduits ni fautifs. */
const MEMES = new Set(["Lasso", "Rectangle", "Arc", "Intersection", "Union", "Axes", "Zoom", "Dimensions", "Angle", "Segments", "Distance", "35.00 deg."]);

const traduit = (fr: string) => {
  const exemple = fr.replace(/\{\d+\}/g, "3");
  const en = t.traduire(exemple);
  return en !== exemple && en !== exemple.replace(/(\d),(\d)/g, "$1.$2");
};

/** Textes de chaque outil que montrent l'Instructeur et la barre d'aide. */
function textesOutils(): { champ: string; fr: string }[] {
  const out: { champ: string; fr: string }[] = [];
  const voir = (champ: string, fr: string | null | undefined) => { if (fr && /[A-Za-zÀ-ÿ]{2}/.test(fr)) out.push({ champ, fr }); };
  for (const o of OUTILS) {
    voir("libelle", o.libelle);
    voir("apresFin", o.apresFin);
    for (const e of o.etapes) { voir("condition", e.condition); voir("consigne", e.consigne); voir("libelleMesures", e.libelleMesures); }
    for (const m of o.modificateurs) voir("effet", m.effet);
  }
  return out;
}

/** Fichiers des machines d'outils hors du lot, avec leur motif. */
const EXCLUS: Readonly<Record<string, string>> = {
  "outil-extension.ts": "pile des extensions, en attente de fusion : reprise après",
};
/**
 * Morceaux assemblés en une phrase dont la forme complète est au dictionnaire (« Déformer : tordre autour du {0}… »,
 * « … (extrémité : début) »), textes anglais du modèle, raccourcis : jamais affichés seuls.
 */
const MORCEAUX = new Set([
  "{0} (extrémité : début)", "{0} (extrémité : fin)", "l'échelle (%)", "l'angle (°)", "le décalage (m)", "effiler selon", "tordre autour du",
  "cisailler le long du", "rouge (X)", "vert (Y)", "bleu (Z)", "le plan moyen", "le plan de la face désignée", "le plan horizontal",
  "point fixe cliqué", "point fixe en bas", "{0} Les volumes resteront modifiables.", "{0} (longueur {1} m, échelle {2}, torsion {3}°).",
"{0} Section : {1} ; {2} arête{3}.", " Tapez « 5x » pour répéter le guide, « /5 » pour diviser.",
  " Survolez un objet pour ses dimensions hors-tout, une arête pour sa longueur ; un clic garde la mesure, Échap l'efface.",
  "Direction imposée : {0}.", "{0} (corrigé)", "Same length as edge",
  // Erreurs de programmation (catalogue incohérent), jamais montrées à la personne.
  "Outil absent du catalogue : {0}", "Étape {0} absente du catalogue pour {1}", "Nombre de côtés par défaut non relevé pour {0}",
]);

/** Littéraux français des machines d'outils et de Mesures (`saisie-vcb.ts`), la valeur `${…}` remplacée par `{n}`. */
function litterauxOutils(): { f: string; fr: string }[] {
  const out: { f: string; fr: string }[] = [];
  const fichiers = [
    ...readdirSync(join(MODELE, "outils")).filter((f) => f.endsWith(".ts") && !f.includes(".test.") && !f.startsWith("essais-") && !(f in EXCLUS)).map((f) => join("outils", f)),
    "saisie-vcb.ts",
  ];
  for (const f of fichiers) {
    const s = readFileSync(join(MODELE, f), "utf8");
    for (const m of s.matchAll(/"((?:[^"\\\n]|\\.){3,})"|`((?:[^`\\\n]|\\.){3,})`/g)) {
      const ligne = s.slice(s.lastIndexOf("\n", m.index) + 1, m.index);
      if (/^\s*(\/\/|\*|\/\*)/.test(ligne)) continue;
      let i = 0;
      const fr = (m[1] ?? m[2])!.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${i++}}`).replace(/\\"/g, '"');
      // Une phrase française : au moins deux mots dont un accentué ou un mot-outil français.
      if (!/[A-Za-zÀ-ÿ]{2,}\s+[A-Za-zÀ-ÿ]/.test(fr) || !/[àâçéèêëîïôûùü]|\b(le|la|les|des|du|une|un|est|pas|aucun|avec|sans|pour|dans|sur|au|ou|et|doit|d'abord)\b/i.test(fr)) continue;
      if (/^[\w.$-]+$/.test(fr) || /[{}]\s*[:;]|=>|\]\)|\.\w+\(/.test(fr.replace(/\{\d+\}/g, ""))) continue;
      out.push({ f, fr });
    }
  }
  return out;
}

describe("Planche en anglais, lot A : outils", () => {
  it("chaque texte d'outil de l'Instructeur et de la barre d'aide a sa traduction", () => {
    const textes = textesOutils();
    expect(textes.length).toBeGreaterThan(400);
    const manquants = [...new Set(textes.filter(({ fr }) => !MEMES.has(fr) && !traduit(fr)).map(({ champ, fr }) => `${champ} : ${fr}`))];
    expect(manquants).toEqual([]);
  });
  it("chaque consigne, refus et forme attendue des machines d'outils a sa traduction", () => {
    const textes = litterauxOutils();
    expect(textes.length).toBeGreaterThan(150);
    const manquants = [...new Set(textes.filter(({ fr }) => !MORCEAUX.has(fr) && !traduit(fr)).map(({ f, fr }) => `${f} : ${fr}`))];
    expect(manquants).toEqual([]);
  });
  it("chaque touche d'un modificateur s'affiche en anglais (« Flèche droite » devient « Right arrow »)", () => {
    const touches = new Set(OUTILS.flatMap((o) => o.modificateurs.map((m) => m.touche)));
    expect(touches.size).toBeGreaterThan(5);
    const francais = [...touches].filter((k) => /Flèche|Maj|Espace|haut|bas|gauche|droite/.test(afficherRaccourci(k, "en")));
    expect(francais).toEqual([]);
    expect(afficherRaccourci("Flèche droite", "en")).toBe("Right arrow");
    expect(afficherRaccourci("Flèche droite", "fr")).toBe("Flèche droite");
  });
  it("aucun numéro de lot ni « écart Fadi » dans les textes d'outils montrés, dans les deux langues", () => {
    const fautes = textesOutils().flatMap(({ fr }) => [fr, t.traduire(fr)]).filter((x) => /\(lot L\d+|lot L\d+\)|écart Fadi|Fadi deviation/.test(x));
    expect(fautes).toEqual([]);
  });
  it("Planche de l'Atelier : mêmes textes d'outils traduits, sans trace du relevé ni numéro de lot", () => {
    const traces = /consigne non relevée|non observé|d'après la documentation|documentation officielle|\(Stamp\)|CREATE 3D TEXT|panneau Tags|SketchUp|Trimble|\(lot L\d+|lot L\d+\)|écart Fadi/;
    const textes = OUTILS_ATELIER.flatMap((o) => [o.apresFin, ...o.etapes.map((e) => e.condition), ...o.modificateurs.map((m) => m.effet)]).filter((x): x is string => !!x && /[A-Za-zÀ-ÿ]{2}/.test(x));
    expect(textes.length).toBeGreaterThan(200);
    expect(textes.filter((x) => traces.test(x))).toEqual([]);
    expect([...new Set(textes.filter((x) => !MEMES.has(x) && !traduit(x)))]).toEqual([]);
  });
  it("Révolution : l'écart de facettage se traduit au singulier et au pluriel", () => {
    expect(t.traduire("24 segments, écart de facettage ≈ 1,25 mm.")).toBe("24 segments, faceting deviation ≈ 1.25 mm.");
    expect(t.traduire("1 segment, écart de facettage ≈ 1,25 mm.")).toBe("1 segment, faceting deviation ≈ 1.25 mm.");
  });
  it("aucune trace du relevé de l'autre logiciel dans les textes affichés, en français comme en anglais", () => {
    const traces = /consigne non relevée|non observé|d'après la documentation|\(Stamp\)|CREATE 3D TEXT|panneau Tags|SketchUp|Trimble|not observed|Instructor text/;
    const fautes = textesOutils().flatMap(({ champ, fr }) => [fr, t.traduire(fr)].filter((x) => traces.test(x)).map((x) => `${champ} : ${x}`));
    expect(fautes).toEqual([]);
  });
  it("aucun texte affiché ne nomme l'autre logiciel, un code interne ou notre relevé : catalogues des deux Planches et dictionnaire", () => {
    const traces = /SketchUp|Trimble|écart (propre à )?Fadi|Fadi(-specific)? deviation|effet non constaté|effect not observed|observé en direct|observed live|\(D-\d+\)|\bcas 4\b|\bcase 4\b|\b(lot|batch) L?\d+\b/i;
    const planches = [CATALOGUE_PLANCHE, CATALOGUE_ATELIER].flatMap((c) => [...Object.entries(c.fr), ...Object.entries(c.en)]);
    expect(planches.length).toBeGreaterThan(20000);
    expect(planches.filter(([, x]) => traces.test(x)).map(([cle, x]) => `${cle} : ${x}`)).toEqual([]);
    // Dictionnaire commun : le nom de l'autre logiciel et les codes du relevé, dans la clé comme dans la traduction.
    const commun = /SketchUp|Trimble|écart (propre à )?Fadi|Fadi(-specific)? deviation|effet non constaté|effect not observed|\blot L\d+\b/i;
    expect(Object.entries(dico as Record<string, string>).flat().filter((x) => commun.test(x))).toEqual([]);
  });
  it("les phrases assemblées se traduisent entières", () => {
    expect(t.traduire("Déformer : tordre autour du bleu (Z), point fixe cliqué ; glissez la poignée ou tapez l'angle (°). Entrée : appliquer.")).toMatch(/^Deform: twist around/);
    expect(t.traduire("Saisie « 3m » non reconnue : attendu un rayon (ex. 1m) ou un nombre de segments (ex. 24s).")).toBe("Entry “3m” not recognised: a radius (e.g. 1m) or a number of segments (e.g. 24s) expected.");
    expect(t.traduire("Ctrl maintenu")).toBe("Ctrl held");
  });
  it("longueur : aucun texte anglais d'outil ne dépasse son français de plus d'un tiers ; les vingt plus longs sont listés", () => {
    const paires = [...new Map(textesOutils().filter(({ fr }) => !MEMES.has(fr)).map(({ fr }) => [fr, t.traduire(fr)])).entries()];
    const trop = paires.filter(([fr, en]) => fr.length >= 12 && en.length > fr.length * 4 / 3).map(([fr, en]) => `${en.length}/${fr.length} ${en}`);
    expect(trop).toEqual([]);
    const plusLongs = paires.map(([, en]) => en).sort((a, b) => b.length - a.length).slice(0, 20);
    expect(plusLongs).toHaveLength(20);
    // Les vingt plus longs ne dépassent pas leur français (relevé dans le compte rendu du lot).
    for (const en of plusLongs) expect(en.length).toBeLessThanOrEqual(paires.find(([, e]) => e === en)![0].length * 4 / 3);
  });
});
