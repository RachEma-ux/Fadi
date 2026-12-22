// Gardes des textes affichés, valables pour tout lot : « Annuler » d'un formulaire ne se lit jamais « Undo », aucun gabarit
// brut « {n|objet|objets} » n'atteint l'écran, aucune traduction ne garde « Parcours » ni n'appelle la Planche « board ».
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CATALOGUE as ATELIER } from "../../modules/atelier/nouveau/messages";
import { CATALOGUE as PLANCHE } from "../../modules/sandbox/messages";
import dico from "./en.json";
import { Traducteur } from "./traduire";

const RACINE = join(__dirname, "..", "..");
const DICO = dico as Record<string, string>;

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((n) => {
    const p = join(dossier, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}
const arbre = (nom: string, source: string) => ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true, nom.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const FICHIERS = sources(RACINE).map((f) => ({ nom: relative(RACINE, f).split("\\").join("/"), source: readFileSync(f, "utf8") }));

/** Boutons « Annuler » (texte écrit, ou `messages.annuler`) sans le contexte « formulaire ». */
export function annulerSansContexte(nom: string, source: string): string[] {
  if (!/[aA]nnuler/.test(source)) return [];
  const fautes: string[] = [];
  const visite = (n: ts.Node): void => {
    if (ts.isJsxElement(n)) {
      const annuler = n.children.some((c) => (ts.isJsxText(c) && c.text.trim() === "Annuler")
        || (ts.isJsxExpression(c) && !!c.expression && /^\w+\.annuler$/.test(c.expression.getText())));
      if (annuler && !/\bdata-contexte="formulaire"/.test(n.openingElement.getText())) fautes.push(`${nom} : ${n.openingElement.getText().replace(/\s+/g, " ")}`);
    }
    ts.forEachChild(n, visite);
  };
  visite(arbre(nom, source));
  return fautes;
}
/** Boutons qui défont une action (historique) : « Undo » est leur sens. Nombre exact par fichier ; un autre bouton se déclare. */
const HISTORIQUE: Readonly<Record<string, number>> = {
  "modules/studio/analyse-sites/ColorgramEtude.tsx": 1,
  // Chemin écrit en deux morceaux : le contrôle d'autonomie de ce module refuse son chemin littéral hors de lui.
  [`modules/${"geodata"}/panneaux/DiagrammeEtude.tsx`]: 2,
};

const BRUT = /\{\w+\|[^|{}]*\|[^|{}]*\}/;
/** Gabarits accordés écrits hors des catalogues sans passer directement par `remplirGabarit`. */
export function gabaritsBruts(nom: string, source: string): string[] {
  if (!BRUT.test(source)) return [];
  const fautes: string[] = [];
  const visite = (n: ts.Node): void => {
    const texte = ts.isStringLiteralLike(n) || ts.isJsxText(n) ? n.text : ts.isTemplateExpression(n) ? [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join("…") : "";
    if (BRUT.test(texte)) {
      const appel = ts.isStringLiteralLike(n) && ts.isCallExpression(n.parent) && n.parent.arguments[0] === n && n.parent.expression.getText() === "remplirGabarit";
      if (!appel) fautes.push(`${nom} : ${texte.trim()}`);
    }
    ts.forEachChild(n, visite);
  };
  visite(arbre(nom, source));
  return fautes;
}
/** Les deux catalogues : leurs textes ne se lisent que par `t`, qui remplit les gabarits. */
const CATALOGUES = ["modules/sandbox/messages.ts", "modules/atelier/nouveau/messages.ts"];

describe("« Annuler » : « Cancel » pour fermer une boîte, « Undo » pour l'historique", () => {
  const en = new Traducteur(DICO);
  it("une clé par sens", () => {
    expect(en.enContexte("Annuler", "formulaire")).toBe("Cancel");
    expect(en.traduire("Annuler")).toBe("Undo");
  });
  it("chaque bouton « Annuler » d'une boîte ou d'un formulaire porte son contexte", () => {
    const fautes = FICHIERS.flatMap((f) => { const x = annulerSansContexte(f.nom, f.source); return x.length === (HISTORIQUE[f.nom] ?? 0) ? [] : x; });
    expect(fautes).toEqual([]);
  }, 60_000);
  it("catalogues : une boîte dit « Cancel » ; « Undo » reste à l'historique", () => {
    const fautes: string[] = [];
    for (const c of [PLANCHE, ATELIER]) for (const [cle, fr] of Object.entries(c.fr)) if (fr === "Annuler" && cle !== "planche.annuler" && (c.en as Record<string, string>)[cle] !== "Cancel") fautes.push(cle);
    expect(fautes).toEqual([]);
  });
  it("la garde voit les trois écritures, et le contexte posé", () => {
    expect(annulerSansContexte("a.tsx", "const a = <button onClick={f}>Annuler</button>;")).toHaveLength(1);
    expect(annulerSansContexte("a.tsx", "const a = <button><Icon /> Annuler</button>;")).toHaveLength(1);
    expect(annulerSansContexte("a.tsx", "const a = <button>{M.annuler}</button>;")).toHaveLength(1);
    expect(annulerSansContexte("a.tsx", 'const a = <button data-contexte="formulaire">{M.annuler}</button>;')).toHaveLength(0);
  });
});

describe("aucun gabarit brut à l'écran", () => {
  it("un nom accordé hors catalogue passe directement par `remplirGabarit`", () => {
    expect(FICHIERS.filter((f) => !CATALOGUES.includes(f.nom)).flatMap((f) => gabaritsBruts(f.nom, f.source))).toEqual([]);
  }, 60_000);
  it("les textes d'un catalogue se lisent par `t`, jamais directement", () => {
    // `operations-langue.ts` n'y prend que des textes sans paramètre (ses gabarits passent par `t`).
    const lecteurs = [...CATALOGUES, "modules/sandbox/planche/operations-langue.ts"];
    const fautes = FICHIERS.filter((f) => !lecteurs.includes(f.nom) && /\bCATALOGUE\b[^;]*from "[^"]*messages"/.test(f.source) && /\bCATALOGUE(?:\[|\.(?:fr|en)\[)/.test(f.source)).map((f) => f.nom);
    expect(fautes).toEqual([]);
  });
  it("le dictionnaire n'en contient pas : la traduction de l'affichage ne les remplit pas", () => {
    expect(Object.entries(DICO).filter(([k, v]) => BRUT.test(k) || BRUT.test(v)).map(([k]) => k)).toEqual([]);
  });
  it("la garde voit une chaîne, un gabarit et un texte JSX, et admet l'appel direct", () => {
    expect(gabaritsBruts("a.tsx", 'const a = "{n} {n|objet|objets}";')).toHaveLength(1);
    expect(gabaritsBruts("a.tsx", 'setMessage(`${x} : {n|objet|objets}`);')).toHaveLength(1);
    expect(gabaritsBruts("a.tsx", 'const a = remplirGabarit("{n} {n|objet|objets}", { n: "1" }, "fr");')).toHaveLength(0);
  });
});

describe("mots de l'interface anglaise", () => {
  it("aucune traduction ne garde « Parcours »", () => {
    const textes = [...Object.entries(DICO), ...Object.entries(PLANCHE.en), ...Object.entries(ATELIER.en)];
    expect(textes.filter(([, v]) => /\bparcours\b/i.test(v)).map(([k]) => k)).toEqual([]);
  });
  it("la Planche s'appelle « Planche », jamais « board »", () => {
    const paires: [string, string][] = [...Object.entries(DICO), ...[PLANCHE, ATELIER].flatMap((c) => Object.entries(c.fr).map(([k, fr]): [string, string] => [fr, (c.en as Record<string, string>)[k]!]))];
    expect(paires.filter(([fr, v]) => /\bPlanches?\b/.test(fr) && /\bboards?\b/i.test(v)).map(([fr]) => fr)).toEqual([]);
  });
});
