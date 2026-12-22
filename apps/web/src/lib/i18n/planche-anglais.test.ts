/**
 * Planche en anglais : chaque consigne de la barre d'aide et chaque nom d'outil du catalogue a sa traduction dans le
 * dictionnaire anglais (`lib/i18n/en.json`). Un mot identique dans les deux langues (« Zoom ») y est déclaré tel quel ;
 * une consigne ou un nom ajouté sans traduction fait échouer cet essai.
 */
import { describe, expect, it } from "vitest";
import { LIBELLES, LIBELLES_MODE_ALT, LIBELLE_DEPUIS_POINT, LIBELLE_LIGNE_CONTRAINTE, LIBELLE_PLAN_CONTRAINT, OUTILS } from "@parcours/sandbox-planche-model";
import { readFileSync, readdirSync } from "node:fs";
import { estCite, Traducteur } from "./traduire";
import en from "./en.json";

const dico = en as Record<string, string>;
const tr = new Traducteur(dico);
const normal = (s: string) => s.replace(/\s+/g, " ").trim();
const cles = new Set(Object.keys(dico).map(normal));
/** Traduit : déclaré au dictionnaire, ou rendu autrement par le traducteur (motif, morceaux). */
const traduit = (s: string) => cles.has(normal(s)) || tr.traduire(s) !== s.replace(/(\d),(\d)/g, "$1.$2");

describe("Planche en anglais : barre d'aide et noms d'outils", () => {
  it("chaque consigne du catalogue des outils a sa traduction", () => {
    const consignes = [...new Set(OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c))];
    expect(consignes.length).toBeGreaterThanOrEqual(145);
    expect(consignes.filter((c) => !traduit(c))).toEqual([]);
  });
  it("chaque nom d'outil a sa traduction", () => {
    expect(OUTILS.map((o) => o.libelle).filter((n) => !traduit(n))).toEqual([]);
  });
  it("une consigne traduite ne garde aucun mot français courant", () => {
    const francais = /\b(Cliquez|Sélectionnez|Saisissez|saisissez|faites glisser|Maj\b|Flèches|élément|arête|le centre|ou)\b/;
    const restes = OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c).map((c) => tr.traduire(c)).filter((t) => francais.test(t));
    expect(restes).toEqual([]);
  });
});

describe("Planche en anglais, lot 2", () => {
  it("(a) une valeur entre guillemets ne se traduit jamais : la matière « Béton » reste « Béton »", () => {
    expect(dico["Béton"]).toBe("Concrete");
    expect(tr.traduire("« Béton »")).toBe("« Béton »");
    expect(tr.traduire("“Béton”")).toBe("“Béton”");
    // Capturée par un motif entre guillemets : recopiée.
    const t = new Traducteur({ ...dico, "Matière « {0} » appliquée": "Material “{0}” applied" });
    expect(t.traduire("Matière « Béton » appliquée")).toBe("Material “Béton” applied");
    // En morceau d'un texte composé (message de la Planche déjà en anglais) : recopiée.
    expect(tr.traduire("Material · “Béton”")).toBe("Material · “Béton”");
    // Hors guillemets, un mot du dictionnaire se traduit toujours.
    expect(tr.traduire("Béton")).toBe("Concrete");
    expect(estCite("« A » et « B »")).toBe(false);
  });
  it("(a) les noms saisis s'affichent dans un élément translate=\"no\" (listes, pastilles, boutons)", () => {
    const dossier = new URL("../../modules/sandbox/planche/", import.meta.url);
    const fichiers = readdirSync(dossier).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
    let marques = 0;
    for (const f of fichiers) marques += (readFileSync(new URL(f, dossier), "utf8").match(/translate="no"[^>]*>\s*\{[\w.?]+\.nom\}/g) ?? []).length;
    expect(marques).toBeGreaterThanOrEqual(90);
    const materiaux = readFileSync(new URL("panneau-materiaux.tsx", dossier), "utf8");
    expect(materiaux).toContain('<span translate="no">{m.nom}</span>');
  });
  it("(b, e) aucune consigne traduite ne reprend une formule de l'autre logiciel", () => {
    const formules = /\bToggle\b|\bCycle\b|Click to set center of|Paint All|Sample Material|Sample Tag/;
    const consignes = OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c);
    expect(consignes.map((c) => tr.traduire(c)).filter((t) => formules.test(t))).toEqual([]);
    expect(consignes.filter((c) => /\bCycle\b/.test(c))).toEqual([]);
  });
  it("(e) aucune traduction ne recopie une phrase de la consigne d'origine relevée", () => {
    const morceaux = (s: string) => s.split(/\s*\|\s*|(?<=[.;])\s+/).map((x) => x.trim().replace(/[.;]$/, "").toLowerCase()).filter((x) => x.split(/\s+/).length >= 4);
    const copies: string[] = [];
    for (const o of OUTILS) {
      if (o.statutReleve === "fadi") continue;
      for (const e of o.etapes) {
        if (!e.consigne || !e.consigneSketchUp) continue;
        const origine = new Set(morceaux(e.consigneSketchUp));
        for (const m of morceaux(tr.traduire(e.consigne))) if (origine.has(m)) copies.push(`${o.id} : ${m}`);
      }
    }
    expect(copies).toEqual([]);
  });
  it("(e) aucun texte affiché du catalogue ne nomme l'autre logiciel ni ne cite ses messages", () => {
    const textes = OUTILS.flatMap((o) => [o.libelle, o.apresFin, ...o.etapes.flatMap((e) => [e.consigne, e.libelleMesures]), ...o.modificateurs.map((m) => m.effet)]).filter((x): x is string => !!x);
    const nomme = /SketchUp|Curve segments|OuterShell|Default material|Select first/;
    expect(textes.filter((x) => nomme.test(x) || nomme.test(tr.traduire(x)))).toEqual([]);
  });
  it("(c) libellés du champ Mesures et étiquettes d'inférence traduits", () => {
    const mesures = [...new Set(OUTILS.flatMap((o) => o.etapes.map((e) => e.libelleMesures)).filter((x): x is string => !!x))];
    expect(mesures.filter((m) => !traduit(m))).toEqual([]);
    const inferences = [...Object.values(LIBELLES), ...Object.values(LIBELLES_MODE_ALT), LIBELLE_DEPUIS_POINT, LIBELLE_LIGNE_CONTRAINTE, LIBELLE_PLAN_CONTRAINT].map((l) => l.fr).filter(Boolean);
    expect(inferences.filter((m) => !traduit(m))).toEqual([]);
    expect(tr.traduire("Point mesuré · écart au point visé 12 mm")).toBe("Measured point · 12 mm from the aimed point");
  });
  it("(d) une traduction par sens : la touche Entrée n'est jamais « Inlet », l'outil Onglet est « Mitre »", () => {
    const avecEntree = OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c && /Entrée/.test(c));
    expect(avecEntree.length).toBeGreaterThan(0);
    expect(avecEntree.map((c) => tr.traduire(c)).filter((t) => /Inlet/.test(t))).toEqual([]);
    expect(tr.traduire("Tapez la valeur ; Entrée : appliquer.")).not.toMatch(/Inlet/);
    expect(dico["Entrée"]).toBe("Inlet");
    expect(dico["Onglet"]).toBe("Mitre");
    expect(dico["Onglets"]).toBe("Mitres");
    // Le sens « onglet d'écran » ne passe que par des clés composées.
    expect(Object.entries(dico).filter(([fr, en]) => /^Onglets? de /.test(fr) && /Mitre|Miter/.test(en))).toEqual([]);
  });
});
