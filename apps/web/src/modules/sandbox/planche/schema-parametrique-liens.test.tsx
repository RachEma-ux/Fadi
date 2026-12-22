/** Extension F18, M1 : relier, délier et choisir dans le graphe d'un schéma ; format de fichier inchangé. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { compilerSchema, lireSchemaImporte, type NoeudSchema, type SchemaParametrique } from "@parcours/sandbox-planche-model";
import { CATALOGUE } from "../messages";
import { cibleGrapheSchema, dispositionSchema, geometrieGrapheSchema, hauteurNoeudSchema } from "./schema-parametrique-edition";
import { RAYON_TOUCHER_PX, SchemaGraphe } from "./schema-parametrique-graphe";
import { controleLienSchema, delierSchema, portsCompatiblesSchema, portsEntreeSchema, relierSchema, typeSortieSchema } from "./schema-parametrique-liens";

const param = (id: string, valeur = 1): NoeudSchema => ({ id, type: "parametre", valeur });
/** Exemple « volume coté », ports de la boîte encore à relier. */
const brouillon = (): SchemaParametrique => ({
  id: "volume", nom: "Volume", version: 2,
  noeuds: [param("zero", 0), param("hauteur", 2), param("largeur"), param("profondeur"),
    { id: "boite", type: "geometrie", forme: "boite", origine: ["", "", ""], mesure: ["", "", ""] }],
});
const relie = (s: SchemaParametrique, cible: string, cle: string, source: string) => {
  const r = relierSchema(s, cible, cle, source);
  if (!r.ok) throw new Error(r.motif);
  return r.schema;
};

describe("M1 · liens du graphe (pur)", () => {
  it("les ports d'entrée suivent les champs existants du nœud, dans l'ordre du dessin", () => {
    const b = brouillon().noeuds[4]!;
    expect(portsEntreeSchema(b).map((p) => p.cle)).toEqual(["origine.0", "origine.1", "origine.2", "mesure.0", "mesure.1", "mesure.2"]);
    expect(portsEntreeSchema({ id: "c", type: "calcul", operation: "sinus", a: "" }).map((p) => p.cle)).toEqual(["a"]);
    expect(portsEntreeSchema(param("p"))).toEqual([]);
    // Entrée facultative d'un appel : proposée seulement après les entrées précédentes.
    const copier: NoeudSchema = { id: "k", type: "appel", fonction: "copier", entrees: ["", ""] };
    expect(portsEntreeSchema(copier).map((p) => p.cle)).toEqual(["entrees.0", "entrees.1", "entrees.2", "apres"]);
  });
  it("relier écrit la source dans le port, délier le vide ; un port relié est remplacé (une seule source)", () => {
    let s = relie(brouillon(), "boite", "mesure.2", "hauteur");
    expect((s.noeuds[4] as Extract<NoeudSchema, { type: "geometrie" }>).mesure).toEqual(["", "", "hauteur"]);
    s = relie(s, "boite", "mesure.2", "largeur");
    expect((s.noeuds[4] as Extract<NoeudSchema, { type: "geometrie" }>).mesure).toEqual(["", "", "largeur"]);
    s = delierSchema(s, "boite", "mesure.2");
    expect((s.noeuds[4] as Extract<NoeudSchema, { type: "geometrie" }>).mesure).toEqual(["", "", ""]);
  });
  it("le fichier ne change pas de format : aucun champ de position, export puis import identiques", () => {
    let s = brouillon();
    for (const [i, src] of ["zero", "zero", "zero"].entries()) s = relie(s, "boite", `origine.${i}`, src);
    for (const [i, src] of ["largeur", "profondeur", "hauteur"].entries()) s = relie(s, "boite", `mesure.${i}`, src);
    const c = compilerSchema(s);
    if (!c.ok) throw new Error(c.raison);
    const cles = (l: readonly NoeudSchema[]) => Object.fromEntries(l.map((n) => [n.id, Object.keys(n).sort()]));
    expect(cles(c.schema.noeuds)).toEqual(cles(brouillon().noeuds));
    expect(JSON.stringify(c.schema)).not.toMatch(/"(x|y|position|positions)"/);
    expect(lireSchemaImporte(JSON.stringify(c.schema), [])).toEqual({ ok: true, schema: c.schema, renomme: false });
  });
  it("une boucle est refusée avec son motif ; un nœud ne se relie pas à lui-même", () => {
    const s: SchemaParametrique = { ...brouillon(), noeuds: [param("p"), { id: "a", type: "calcul", operation: "addition", a: "p", b: "p" }, { id: "b", type: "calcul", operation: "sinus", a: "a" }] };
    expect(controleLienSchema(s, "a", "b", "b")).toBe("cycle");
    expect(controleLienSchema(s, "a", "a", "a")).toBe("soi");
    expect(relierSchema(s, "a", "b", "b")).toEqual({ ok: false, motif: "cycle" });
    expect(CATALOGUE.fr["planche.schemas.lien.motif.cycle"]).toBe("Ces connexions forment une boucle.");
  });
  it("une entrée incompatible est refusée (contrôle de la compilation) : géométrie ou texte dans un calcul", () => {
    const s: SchemaParametrique = { ...brouillon(), noeuds: [...brouillon().noeuds, { id: "t", type: "texte", valeur: "x" }, { id: "c", type: "calcul", operation: "addition", a: "", b: "" }] };
    expect(controleLienSchema(s, "c", "a", "t")).toBe("type");
    expect(typeSortieSchema(s, "t")).toBe("texte");
    expect(controleLienSchema(s, "c", "a", "hauteur")).toBeNull();
    // Amont complet : la compilation tranche (texte dans le second port alors que le premier est relié).
    expect(controleLienSchema(relie(s, "c", "a", "hauteur"), "c", "b", "t")).toBe("type");
  });
  it("une unité qui ne s'accorde pas est refusée : un angle en degrés dans sinus", () => {
    const s: SchemaParametrique = { ...brouillon(), controles: { hauteur: { min: 0, max: 90, unite: "degres" } }, noeuds: [...brouillon().noeuds, { id: "s", type: "calcul", operation: "sinus", a: "" }] };
    expect(controleLienSchema(s, "s", "a", "hauteur")).toBe("unite");
    expect(controleLienSchema(s, "s", "a", "largeur")).toBeNull();
  });
  it("pendant un lien, seules les entrées compatibles s'allument", () => {
    const s: SchemaParametrique = { ...brouillon(), noeuds: [...brouillon().noeuds, { id: "c", type: "calcul", operation: "addition", a: "", b: "" }] };
    const depuisHauteur = portsCompatiblesSchema(s, "hauteur").map((p) => `${p.noeud}:${p.cle}`);
    expect(depuisHauteur).toContain("boite:mesure.2");
    expect(depuisHauteur).toContain("c:a");
    expect(portsCompatiblesSchema(s, "boite")).toEqual([]);
  });
  it("délier une entrée facultative d'un appel la retire avec les suivantes, comme la fiche", () => {
    const s: SchemaParametrique = { ...brouillon(), noeuds: [...brouillon().noeuds, param("n", 3), { id: "k", type: "appel", fonction: "copier", entrees: ["boite", "", "n"] }] };
    const d = delierSchema(s, "k", "entrees.2");
    expect((d.noeuds.at(-1) as Extract<NoeudSchema, { type: "appel" }>).entrees).toEqual(["boite", ""]);
  });
});

describe("M1 · dessin et visée", () => {
  it("chaque nœud est assez haut pour ses ports ; la disposition reste automatique (colonnes par dépendance)", () => {
    const d = dispositionSchema(relie(brouillon(), "boite", "mesure.2", "hauteur").noeuds);
    const boite = d.places.find((p) => p.n.id === "boite")!;
    expect(boite.h).toBe(hauteurNoeudSchema(6));
    expect(boite.x).toBeGreaterThan(d.places[0]!.x);
  });
  it("un port se vise dans 22 px autour du point (zone de 44 px), un lien près de son trait, sinon le nœud", () => {
    const g = geometrieGrapheSchema(relie(brouillon(), "boite", "mesure.2", "hauteur").noeuds);
    const sortie = g.sorties.find((s) => s.id === "largeur")!;
    expect(cibleGrapheSchema(g, { x: sortie.x + 15, y: sortie.y + 10 }, RAYON_TOUCHER_PX)).toEqual({ genre: "sortie", id: "largeur" });
    const port = g.entrees.find((e) => e.cle === "mesure.0")!;
    expect(cibleGrapheSchema(g, { x: port.x - 4, y: port.y + 3 }, RAYON_TOUCHER_PX)).toEqual({ genre: "entree", noeud: "boite", cle: "mesure.0" });
    const l = g.liens[0]!;
    const milieu = { x: (l.sx + l.ex) / 2, y: (l.sy + l.ey) / 2 };
    // Les ports passent avant les liens ; loin de tout port, le trait se vise.
    expect(cibleGrapheSchema(g, milieu, 4)).toEqual({ genre: "lien", cible: "boite", cle: "mesure.2" });
    const p = g.places.find((x) => x.n.id === "boite")!;
    expect(cibleGrapheSchema(g, { x: p.x + 65, y: p.y + 12 }, 4)).toEqual({ genre: "noeud", id: "boite" });
    expect(cibleGrapheSchema(g, { x: -200, y: -200 }, RAYON_TOUCHER_PX)).toBeNull();
  });
  it("le graphe montre ports, liens et barre (Relier, Délier, Défaire, Cadrer) avec leurs icônes", () => {
    const s = relie(brouillon(), "boite", "mesure.2", "hauteur");
    const html = renderToStaticMarkup(createElement(SchemaGraphe, { schema: s, actif: "boite", onChoisir: vi.fn(), lecture: false, onModifier: vi.fn(), onAnnuler: vi.fn(), peutAnnuler: false }));
    expect(html).toContain('data-planche-schema-lien="boite:mesure.2"');
    expect(html).toContain('data-planche-schema-sortie="hauteur"');
    expect(html).toContain('data-planche-schema-entree="boite:mesure.0"');
    for (const [attr, icone] of [["relier", "link"], ["delier", "link-off"], ["annuler-lien", "arrow-back-up"], ["cadrer", "maximize"]] as const) {
      expect(html).toMatch(new RegExp(`data-planche-schema-${attr}[^>]*>[\\s\\S]*?data-picto="tabler:${icone}"`));
    }
    // Délier attend un lien choisi ; Défaire, un pas à défaire.
    expect(html).toMatch(/disabled=""[^>]*data-planche-schema-delier/);
    expect(html).toMatch(/disabled=""[^>]*data-planche-schema-annuler-lien/);
    // Tab : les nœuds, puis les ports du nœud actif seulement.
    expect(html).toMatch(/data-planche-schema-entree="boite:mesure.0"[^>]*tabindex="0"/);
    expect(html).not.toMatch(/data-planche-schema-sortie="hauteur"[^>]*tabindex/);
  });
  it("en lecture seule, le graphe se consulte et se cadre, rien ne se relie", () => {
    const html = renderToStaticMarkup(createElement(SchemaGraphe, { schema: brouillon(), actif: null, onChoisir: vi.fn(), lecture: true }));
    expect(html).not.toContain("data-planche-schema-relier");
    expect(html).toContain("data-planche-schema-cadrer");
  });
  it("au téléphone, l'aide dit de toucher une sortie puis une entrée ; l'ancien renvoi au grand écran a disparu", () => {
    const html = renderToStaticMarkup(createElement(SchemaGraphe, { schema: brouillon(), actif: null, onChoisir: vi.fn(), lecture: false, onModifier: vi.fn(), tactile: true }));
    expect(html).toContain("data-planche-schema-aide-toucher");
    expect(Object.keys(CATALOGUE.fr)).not.toContain("planche.schemas.formation");
  });
  it("les touches ne sont arrêtées que dans les champs et le graphe : Ctrl+Z après « Appliquer » reste à la Planche", async () => {
    const { readFileSync } = await import("node:fs");
    const panneau = readFileSync(new URL("./panneau-schemas.tsx", import.meta.url), "utf8");
    expect(panneau).toMatch(/const couper=[^\n]*\n[^\n]*\n\s*if\(e\.target\.closest\("input,select,textarea,summary"\)/);
    const graphe = readFileSync(new URL("./schema-parametrique-graphe.tsx", import.meta.url), "utf8");
    expect(graphe).toContain('cible.closest("[data-planche-schema-graphe]") && e.key !== "Tab"');
  });
  it("chaque nouveau texte existe en français et en anglais, et diffère", () => {
    const cles = Object.keys(CATALOGUE.fr).filter((k) => /^planche\.schemas\.(lien|sortie|aide-toucher|relier|delier|annuler-lien|cadrer|fiche)/.test(k));
    expect(cles.length).toBeGreaterThanOrEqual(19);
    for (const k of cles) expect(CATALOGUE.en[k as keyof typeof CATALOGUE.en], k).not.toBe(CATALOGUE.fr[k as keyof typeof CATALOGUE.fr]);
  });
});
