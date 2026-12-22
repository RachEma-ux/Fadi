/**
 * Relecture de l'anglais réuni de la Planche : noms saisis jamais traduits (P2-1), textes anglais de la Planche limités à
 * sa racine (P2-2), nom cité gardant ses chiffres (P3). La traduction du DOM est éprouvée sur un DOM réduit au strict
 * nécessaire (aucune bibliothèque de DOM installée).
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import dico from "./en.json";
import { demarrerTraductionDom } from "./dom";
import { nombreEcran, suivreTraduction, ZONE_CATALOGUE_ANGLAIS } from "./index";
import { Traducteur } from "./traduire";

type Rappel = (ms: unknown[]) => void;

/** Élément réduit : attributs, parent, `closest` sur un attribut seul. */
class El {
  nodeType = 1;
  isContentEditable = false;
  attrs = new Map<string, string>();
  constructor(public tagName: string, public parentNode: El | null = null, attrs: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v);
  }
  getAttribute(a: string) { return this.attrs.get(a) ?? null; }
  setAttribute(a: string, v: string) { this.attrs.set(a, v); }
  hasAttribute(a: string) { return this.attrs.has(a); }
  get parentElement() { return this.parentNode; }
  closest(sel: string): El | null {
    const a = /^\[([\w-]+)\]$/.exec(sel)![1]!;
    for (let e: El | null = this; e; e = e.parentNode) if (e.attrs.has(a)) return e;
    return null;
  }
}
class Txt {
  nodeType = 3;
  constructor(public nodeValue: string, public parentNode: El) {}
  get parentElement() { return this.parentNode; }
}

let rappel: Rappel | null = null;
let suivis: unknown[] = [];
let arreter: (() => void) | null = null;
const g = globalThis as Record<string, unknown>;
const avant = { MutationObserver: g.MutationObserver, document: g.document };
function monter() {
  g.MutationObserver = class {
    constructor(r: Rappel) { rappel ??= r; }
    observe(n: unknown) { suivis.push(n); }
    disconnect() {}
  };
  g.document = { title: "", querySelector: () => null };
  const anglais = new Set(["Close", "Location"]);
  // Racine non élément : aucun parcours initial, seules les mutations comptent.
  arreter = demarrerTraductionDom(new Traducteur(dico as Record<string, string>, anglais), { nodeType: 11 } as unknown as Node);
}
afterEach(() => {
  arreter?.();
  arreter = null;
  rappel = null;
  suivis = [];
  g.MutationObserver = avant.MutationObserver;
  g.document = avant.document;
});

describe("relecture de l'anglais réuni : traduction du DOM", () => {
  it("P2-1 : un attribut modifié après coup sous translate=\"no\" n'est pas traduit ; ailleurs, il l'est", () => {
    monter();
    const bloc = new El("TD", null, { translate: "no" });
    const radio = new El("INPUT", bloc, { "aria-label": "Escalier" });
    const libre = new El("INPUT", null, { "aria-label": "Escalier" });
    rappel!([{ type: "attributes", attributeName: "aria-label", target: radio }, { type: "attributes", attributeName: "aria-label", target: libre }]);
    expect(radio.getAttribute("aria-label")).toBe("Escalier");
    expect(libre.getAttribute("aria-label")).toBe((dico as Record<string, string>)["Escalier"]);
    // L'élément lui-même marqué.
    const station = new El("DIV", null, { translate: "no", title: "Toiture" });
    rappel!([{ type: "attributes", attributeName: "title", target: station }]);
    expect(station.getAttribute("title")).toBe("Toiture");
  });
  it("P2-2 : un texte du catalogue anglais reste tel quel sous la racine de la Planche, se lit en français ailleurs", () => {
    monter();
    const porte = new El("DIV", null, { [ZONE_CATALOGUE_ANGLAIS]: "" });
    const dedans = new Txt("Location", new El("SPAN", porte));
    const dehors = new Txt("Location", new El("SPAN", null));
    rappel!([{ type: "characterData", target: dedans }, { type: "characterData", target: dehors }]);
    expect(dedans.nodeValue).toBe("Location");
    expect(dehors.nodeValue).toBe("Rental");
    // Attribut de même.
    const bouton = new El("BUTTON", porte, { title: "Close" });
    const ailleurs = new El("BUTTON", null, { title: "Close" });
    rappel!([{ type: "attributes", attributeName: "title", target: bouton }, { type: "attributes", attributeName: "title", target: ailleurs }]);
    expect(bouton.getAttribute("title")).toBe("Close");
    expect(ailleurs.getAttribute("title")).toBe("Closed");
  });
  it("un panneau traduit à part (Harmonie dans l'outil Parcelle) ne prend ni ne retire le suivi de la page", () => {
    monter();
    const panneau = { nodeType: 11 }, porte = new El("DIV", null);
    const arreterPanneau = demarrerTraductionDom(new Traducteur(dico as Record<string, string>), panneau as unknown as Node, false);
    arreterPanneau();
    suivreTraduction(porte as unknown as Node);
    expect(suivis).toContain(porte);
  });

  it("la porte de la Planche est suivie pour elle-même : détachée dans une autre fenêtre, son aide reste traduite", () => {
    const porte = new El("DIV", null, { [ZONE_CATALOGUE_ANGLAIS]: "" });
    suivreTraduction(porte as unknown as Node); // avant le démarrage (français) : sans effet
    expect(suivis).toEqual([]);
    monter();
    suivreTraduction(porte as unknown as Node);
    expect(suivis).toContain(porte);
    arreter!();
    suivis = [];
    suivreTraduction(porte as unknown as Node);
    expect(suivis).toEqual([]);
    expect(readFileSync(new URL("../../modules/sandbox/planche/Planche.tsx", import.meta.url), "utf8")).toContain("suivreTraduction(d);");
  });
});

describe("relecture de l'anglais réuni : nombres", () => {
  const t = new Traducteur(dico as Record<string, string>);
  it("P3 : un nom cité garde ses chiffres (« 12,5 »), un nombre hors guillemets passe au point", () => {
    expect(t.traduire("Balise « 12,5 » : 12,5 m")).toBe("Balise « 12,5 » : 12.5 m");
    expect(t.traduire("“12,5”")).toBe("“12,5”");
    expect(t.traduire("« 12,5 »")).toBe("« 12,5 »");
    expect(t.traduire("Écran 12,5\" et 15,6\"")).toBe("Écran 12.5\" et 15.6\"");
  });
  it("nombreEcran : un nombre au format NOMBRES écrit dans la langue de l'écran (texte en translate=\"no\")", () => {
    expect(nombreEcran("1\u202f234,5", "en")).toBe("1,234.5");
    expect(nombreEcran("12,5", "en")).toBe("12.5");
    expect(nombreEcran("1\u202f234,5", "fr")).toBe("1\u202f234,5");
  });
});

describe("relecture de l'anglais réuni : sources", () => {
  const lire = (f: string) => readFileSync(new URL(`../../modules/sandbox/planche/${f}`, import.meta.url), "utf8");
  it("P2-2 : la porte de la Planche (tout son rendu, dialogues compris) et la carte du plan détaché portent la zone", () => {
    const planche = lire("Planche.tsx");
    expect(planche).toContain("d.setAttribute(ZONE_CATALOGUE_ANGLAIS, \"\");");
    expect(planche).toContain("data-planche-detache-fond {...{ [ZONE_CATALOGUE_ANGLAIS]: \"\" }}");
    const demarrer = readFileSync(new URL("./demarrer.ts", import.meta.url), "utf8");
    expect(demarrer).toMatch(/window\.confirm = .*t\.traduire\(m, zone\(\)\)/);
  });
  it("la page des extensions et son administration (catalogue de la Planche) portent la zone, une fois par page", () => {
    const page = readFileSync(new URL("../../routes/addons/ExtensionsPage.tsx", import.meta.url), "utf8");
    expect(page).toContain("const ZONE = { [ZONE_CATALOGUE_ANGLAIS]: \"\" };");
    expect(page.match(/<main className="admin-page extensions-page[^"]*" data-extensions-page \{\.\.\.ZONE\}>/g)).toHaveLength(2);
    expect(page.match(/<main /g)).toHaveLength(2);
  });
  it("P2-1 : les textes qui portent un nom saisi sont en translate=\"no\"", () => {
    expect(lire("variantes-planche.tsx")).toContain('aria-label={v.nom} translate="no"');
    expect(lire("panneaux-objets.tsx")).toContain('<option key={x.id} value={x.id} translate="no">{t("planche.types-murs.option"');
    expect(lire("lecteur-presentation.tsx")).toContain('translate="no" data-planche-lecteur-etiquette');
    expect(lire("lecteur-presentation.tsx")).toContain("surface: nombreEcran(deux(e.surface))");
    const session = lire("panneau-session-dessin.tsx");
    expect(session).toContain('<span translate="no">{t("planche.session.invitation"');
    expect(session).toContain('translate="no">{t("planche.session.de"');
    expect(lire("vue-planche.ts")).toContain('el.setAttribute("translate", "no");');
  });
});
