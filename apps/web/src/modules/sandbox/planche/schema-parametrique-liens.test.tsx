/** Extension F18, M1 : relier, délier et choisir dans le graphe d'un schéma ; format de fichier inchangé. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { compilerSchema, lireSchemaImporte, type NoeudSchema, type SchemaParametrique } from "@parcours/sandbox-planche-model";
import { CATALOGUE } from "../messages";
import { cibleGrapheSchema, dispositionSchema, distanceLienSchema, ECART_COLONNES_SCHEMA, geometrieGrapheSchema, hauteurNoeudSchema, LARGEUR_NOEUD_SCHEMA } from "./schema-parametrique-edition";
import { RAYON_SOURIS_PX, RAYON_TOUCHER_PX, SchemaGraphe, retientToucheSchema, toucheRetenueSchema } from "./schema-parametrique-graphe";
import { appliquerPortsSchema, changementsPortsSchema, controleLienSchema, delierSchema, issueLienSchema, portsCompatiblesSchema, portsEntreeSchema, relierSchema, typeSortieSchema } from "./schema-parametrique-liens";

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
    for (const [attr, icone] of [["relier", "link"], ["delier", "link-off"], ["annuler-lien", "arrow-back-up"], ["retablir-lien", "arrow-forward"], ["cadrer", "maximize"]] as const) {
      expect(html).toMatch(new RegExp(`data-planche-schema-${attr}[^>]*>[\\s\\S]*?data-picto="tabler:${icone}"`));
    }
    // Délier attend un lien choisi ; Défaire, un pas à défaire.
    expect(html).toMatch(/disabled=""[^>]*data-planche-schema-delier/);
    expect(html).toMatch(/disabled=""[^>]*data-planche-schema-annuler-lien/);
    expect(html).toMatch(/disabled=""[^>]*data-planche-schema-retablir-lien/);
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
  it("Suppr et les lettres ne quittent pas le panneau, les autres touches ne sont arrêtées que dans les champs et le graphe : Ctrl+Z après « Appliquer » reste à la Planche", async () => {
    const { readFileSync } = await import("node:fs");
    const panneau = readFileSync(new URL("./panneau-schemas.tsx", import.meta.url), "utf8");
    expect(panneau).toMatch(/const couper=[^\n]*\n[^\n]*\n\s*if\(retientToucheSchema\(e\)\)return e\.stopPropagation\(\);\n\s*if\(e\.target\.closest\("input,select,textarea,summary"\)/);
    const graphe = readFileSync(new URL("./schema-parametrique-graphe.tsx", import.meta.url), "utf8");
    expect(graphe).toContain('cible.closest("[data-planche-schema-graphe]") && e.key !== "Tab") || retientToucheSchema(e)');
  });
  it("menu par familles ouvert : ses touches lui arrivent, sinon le panneau les retient", () => {
    const cible = (menu: boolean) => ({ ownerDocument: { querySelector: () => (menu ? {} : null) } }) as unknown as EventTarget;
    const k = (key: string, menu: boolean) => ({ key, ctrlKey: false, metaKey: false, altKey: false, target: cible(menu) });
    expect(retientToucheSchema(k("B", false))).toBe(true);
    expect(retientToucheSchema(k("Delete", false))).toBe(true);
    expect(retientToucheSchema(k("B", true))).toBe(false);
    expect(retientToucheSchema(k("5", true))).toBe(false);
  });
  it("chaque nouveau texte existe en français et en anglais, et diffère", () => {
    const cles = Object.keys(CATALOGUE.fr).filter((k) => /^planche\.schemas\.(lien|sortie|aide-toucher|relier|delier|annuler-lien|retablir-lien|cadrer|fiche)/.test(k));
    expect(cles.length).toBeGreaterThanOrEqual(21);
    for (const k of cles) expect(CATALOGUE.en[k as keyof typeof CATALOGUE.en], k).not.toBe(CATALOGUE.fr[k as keyof typeof CATALOGUE.fr]);
  });
});

/** M1-r1 : corrections de la revue au navigateur (P1-1, P1-3, P1-4, P2, P3). */
describe("M1-r1 · liens du graphe", () => {
  const complet = () => {
    let s = brouillon();
    for (const [cle, src] of [["origine.0", "zero"], ["origine.1", "zero"], ["origine.2", "zero"], ["mesure.0", "largeur"], ["mesure.1", "profondeur"], ["mesure.2", "hauteur"]] as const) s = relie(s, "boite", cle, src);
    return s;
  };
  it("P1-1 : à la souris, un clic sur le trait choisit ce lien (jamais un port ni un nœud), même près d'un port", () => {
    const g = geometrieGrapheSchema(complet().noeuds);
    expect(g.liens).toHaveLength(6);
    // Point du trait à une abscisse donnée (balayage vertical sur la distance au trait).
    const surTrait = (l: (typeof g.liens)[number], x: number) => {
      let best = { x, y: l.sy }, d = Infinity;
      for (let y = Math.min(l.sy, l.ey) - 2; y <= Math.max(l.sy, l.ey) + 2; y += 0.25) {
        const e = distanceLienSchema(l, { x, y });
        if (e < d) { d = e; best = { x, y }; }
      }
      return best;
    };
    for (const l of g.liens) {
      // Au milieu, 2 px à côté du trait : ce lien-là, exactement.
      const m = surTrait(l, (l.sx + l.ex) / 2);
      expect(cibleGrapheSchema(g, { x: m.x, y: m.y + 2 }, RAYON_SOURIS_PX, "souris"), `${l.cible}:${l.cle}`).toEqual({ genre: "lien", cible: l.cible, cle: l.cle });
      // Jusqu'à 4 px du port d'arrivée : toujours un lien, et celui-ci dès qu'il n'en croise pas un autre de même source.
      for (const t of [0.15, 0.3, 0.7, 0.85, 0.97]) {
        const q = surTrait(l, l.sx + (l.ex - l.sx) * t);
        const c = cibleGrapheSchema(g, q, RAYON_SOURIS_PX, "souris");
        expect(c?.genre, `${l.cle} à ${t}`).toBe("lien");
        if (c?.genre === "lien" && (c.cible !== l.cible || c.cle !== l.cle)) {
          const autre = g.liens.find((x) => x.cible === c.cible && x.cle === c.cle)!;
          expect(distanceLienSchema(autre, q)).toBeLessThanOrEqual(distanceLienSchema(l, q));
        }
      }
    }
  });
  it("P1-1 : à la souris le trait passe avant le port ; au doigt le plus proche l'emporte ; les colonnes sont écartées", () => {
    const g = geometrieGrapheSchema(complet().noeuds);
    const l = g.liens.find((x) => x.cle === "mesure.2")!;
    // À 3 px du port d'arrivée, sur le trait : la souris prend le trait, le doigt le port (plus proche).
    const pres = { x: l.ex - 3, y: l.ey };
    expect(cibleGrapheSchema(g, pres, RAYON_SOURIS_PX, "souris")).toEqual({ genre: "lien", cible: "boite", cle: "mesure.2" });
    expect(cibleGrapheSchema(g, { x: l.ex, y: l.ey }, RAYON_TOUCHER_PX, "doigt")).toEqual({ genre: "entree", noeud: "boite", cle: "mesure.2" });
    expect(RAYON_SOURIS_PX).toBeGreaterThanOrEqual(6);
    expect(RAYON_SOURIS_PX).toBeLessThanOrEqual(8);
    expect(ECART_COLONNES_SCHEMA - LARGEUR_NOEUD_SCHEMA).toBeGreaterThanOrEqual(60);
  });
  it("un port déjà relié reste atteignable : sa sortie commence un lien, son entrée reçoit celui qu'on glisse", () => {
    const g = geometrieGrapheSchema(complet().noeuds);
    for (const l of g.liens) {
      expect(cibleGrapheSchema(g, { x: l.sx, y: l.sy }, RAYON_SOURIS_PX, "souris")?.genre).toBe("sortie");
      const entree = { genre: "entree", noeud: l.cible, cle: l.cle };
      expect(cibleGrapheSchema(g, { x: l.ex, y: l.ey }, RAYON_SOURIS_PX, "souris", true)).toEqual(entree);
      // Au doigt, 18 px à côté du point : dans la zone de 44 px, le trait voisin ne prend pas la place du port.
      expect(cibleGrapheSchema(g, { x: l.ex - 17, y: l.ey }, RAYON_TOUCHER_PX, "doigt", true)?.genre).toBe("entree");
    }
  });
  it("P1-3 : Défaire ne reprend que le port ; valeur, nom et nœud saisis après le lien restent ; Rétablir le repose", () => {
    const avant = brouillon();
    const apres = relie(avant, "boite", "mesure.2", "hauteur");
    const pas = changementsPortsSchema(avant, apres);
    expect(pas).toEqual([{ noeud: "boite", cle: "mesure.2", avant: "", apres: "hauteur" }]);
    // Saisi ensuite : une valeur, un nom, un nœud.
    const saisi: SchemaParametrique = { ...apres, nom: "Volume B", noeuds: [...apres.noeuds.map((n) => (n.id === "largeur" ? param("largeur", 3) : n)), param("n-1", 7)] };
    const defait = appliquerPortsSchema(saisi, pas, "avant");
    expect(defait.nom).toBe("Volume B");
    expect(defait.noeuds.find((n) => n.id === "largeur")).toEqual(param("largeur", 3));
    expect(defait.noeuds.some((n) => n.id === "n-1")).toBe(true);
    expect(portsEntreeSchema(defait.noeuds.find((n) => n.id === "boite")!).find((p) => p.cle === "mesure.2")!.valeur).toBe("");
    const refait = appliquerPortsSchema(defait, pas, "apres");
    expect(portsEntreeSchema(refait.noeuds.find((n) => n.id === "boite")!).find((p) => p.cle === "mesure.2")!.valeur).toBe("hauteur");
    expect(refait.nom).toBe("Volume B");
  });
  it("P1-3 : délier une entrée facultative d'un appel puis Défaire rend toutes les entrées retirées", () => {
    // « copier » : cible, vecteur, nombre facultatif ; délier le nombre le retire du nœud, l'ordre « apres » aussi.
    const s0: SchemaParametrique = { id: "s", nom: "S", version: 2, noeuds: [param("a"), param("b"), { id: "f", type: "appel", fonction: "copier", entrees: ["a", "b", "b"], apres: "a" }] as NoeudSchema[] };
    const s1 = delierSchema(delierSchema(s0, "f", "entrees.2"), "f", "apres");
    expect(s1.noeuds[2]).toEqual({ id: "f", type: "appel", fonction: "copier", entrees: ["a", "b"] });
    const pas = changementsPortsSchema(s0, s1);
    expect(pas.map((c) => c.cle)).toEqual(["apres", "entrees.2"]);
    expect(appliquerPortsSchema(s1, pas, "avant")).toEqual(s0);
    expect(appliquerPortsSchema(s0, pas, "apres")).toEqual(s1);
  });
  it("P1-3 : le panneau garde des pas de ports, avec Rétablir (Ctrl+Y, Ctrl+Maj+Z)", async () => {
    const { readFileSync } = await import("node:fs");
    const panneau = readFileSync(new URL("./panneau-schemas.tsx", import.meta.url), "utf8");
    expect(panneau).toContain("changementsPortsSchema(schema,s)");
    expect(panneau).toContain('appliquerPortsSchema(schema,pas,"avant")');
    expect(panneau).toContain('appliquerPortsSchema(schema,pas,"apres")');
    expect(panneau).not.toMatch(/setHistorique\(h=>\[\.\.\.h\.slice\(-49\),schema\]\)/);
    const graphe = readFileSync(new URL("./schema-parametrique-graphe.tsx", import.meta.url), "utf8");
    expect(graphe).toMatch(/touche === "y"/);
    expect(graphe).toMatch(/e\.shiftKey && touche === "z"/);
  });
  it("P1-4 : Suppr et les lettres ne quittent pas le bloc ; Ctrl+Z hors du graphe et Tab passent ; chaque bouton rend le focus", async () => {
    const k = (key: string, m: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...m });
    expect(toucheRetenueSchema(k("Delete"))).toBe(true);
    expect(toucheRetenueSchema(k("Backspace"))).toBe(true);
    expect(toucheRetenueSchema(k("r"))).toBe(true);
    expect(toucheRetenueSchema(k("R"))).toBe(true);
    expect(toucheRetenueSchema(k("Shift"))).toBe(true);
    expect(toucheRetenueSchema(k("z", { ctrlKey: true }))).toBe(false);
    expect(toucheRetenueSchema(k("Tab"))).toBe(false);
    expect(toucheRetenueSchema(k("Escape"))).toBe(false);
    const { readFileSync } = await import("node:fs");
    const graphe = readFileSync(new URL("./schema-parametrique-graphe.tsx", import.meta.url), "utf8");
    for (const attr of ["relier", "delier", "annuler-lien", "retablir-lien", "cadrer", "lien-arreter"]) {
      expect(graphe).toMatch(new RegExp(`rendreFocus\\(\\); \\}\\} data-planche-schema-${attr}>`));
    }
    // « Appliquer » est hors du bloc d'édition : son Ctrl+Z reste celui de la Planche (couper du panneau inchangé).
    const panneau = readFileSync(new URL("./panneau-schemas.tsx", import.meta.url), "utf8");
    expect(panneau).toMatch(/if\(e\.target\.closest\("input,select,textarea,summary"\)\|\|\(e\.target\.closest\("button"\)&&\(e\.key==="Enter"\|\|e\.key===" "\)\)\)e\.stopPropagation\(\)/);
  });
  it("P2 : un refus garde son motif et arrête le lien en cours ; un lien posé efface le motif", () => {
    const s = relie(brouillon(), "boite", "mesure.2", "hauteur");
    // Relier la boîte à elle-même : refus.
    expect(issueLienSchema(s, "boite", "mesure.0", "boite")).toEqual({ schema: null, motif: "soi", enCours: null });
    const ok = issueLienSchema(s, "boite", "mesure.0", "largeur");
    expect(ok.motif).toBeNull();
    expect(ok.enCours).toBeNull();
    expect(ok.schema).not.toBeNull();
  });
  it("P3 : les noms saisis (identifiants des nœuds) ne se traduisent jamais à l'écran", async () => {
    const s = relie(brouillon(), "boite", "mesure.2", "hauteur");
    const html = renderToStaticMarkup(createElement(SchemaGraphe, { schema: s, actif: "boite", onChoisir: vi.fn(), lecture: false, onModifier: vi.fn() }));
    expect(html).toMatch(/class="planche-schema-graphe" translate="no"/);
    const { readFileSync } = await import("node:fs");
    const panneau = readFileSync(new URL("./panneau-schemas.tsx", import.meta.url), "utf8");
    expect(panneau.match(/<option key=\{x\.id\} value=\{x\.id\} translate="no">/g)).toHaveLength(2);
    expect(panneau).toContain('<summary translate="no">{resume}</summary>');
    expect(panneau).toContain('<span translate="no">{compile.noeud}</span>');
  });
});
