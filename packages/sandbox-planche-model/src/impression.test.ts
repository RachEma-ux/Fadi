/**
 * Impression à l'échelle, lot D1b (C2, volet D : D7-F11-102) : page d'impression à la taille de la feuille, contrôles
 * avant l'envoi.
 */
import { describe, expect, it } from "vitest";
import { ajouterFenetre, composerFeuille, creerFeuille, modifierFeuille, modifierFenetre } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { controlesImpression, htmlImpression } from "./impression.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

function feuille(): { m: Modele; id: Id } {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f = creerFeuille(m, { numero: "A101", nom: "Plan" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: "aucune", x: 40, y: 30 });
  if (!w.ok) throw new Error("fenêtre");
  return { m: w.modele, id: f.id };
}
const composer = (m: Modele, id: Id) => composerFeuille(m, m.annotations!.feuilles![id]!, L);

describe("Impression à l'échelle", () => {
  it("contrôles : échelles des fenêtres non vides, mire, cadre ; rien n'est corrigé", () => {
    const { m, id } = feuille();
    expect(controlesImpression([composer(m, id)])).toEqual({ echelles: ["1:100"], mire: true, horsCadre: [] });
    const sansMire = modifierFeuille(m, id, { mire: false });
    if (!sansMire.ok) throw new Error(sansMire.erreur);
    expect(controlesImpression([composer(sansMire.modele, id)]).mire).toBe(false);
    const loin = modifierFenetre(m, id, "v1", { x: 400 });
    if (!loin.ok) throw new Error(loin.erreur);
    expect(controlesImpression([composer(loin.modele, id)]).horsCadre).toHaveLength(1);
    expect(controlesImpression([])).toEqual({ echelles: [], mire: false, horsCadre: [] });
  });

  it("page d'impression : une page nommée par feuille à sa taille, marges nulles, SVG en mm ; aucune ressource externe", () => {
    const { m, id } = feuille();
    const a3 = composer(m, id);
    const a4 = modifierFeuille(m, id, { format: 4 });
    if (!a4.ok) throw new Error(a4.erreur);
    const h = htmlImpression([a3, composer(a4.modele, id)], "A101 <Plan>", "fr");
    expect(h.startsWith("<!doctype html>")).toBe(true);
    expect(h).toContain("<title>A101 &lt;Plan&gt;</title>");
    expect(h).toContain("@page p0{size:420mm 297mm;margin:0}");
    expect(h).toContain("@page p1{size:297mm 210mm;margin:0}");
    expect(h).toContain('width="420mm" height="297mm"');
    expect((h.match(/<section class="feuille p\d"/g) ?? []).length).toBe(2);
    expect(h).not.toMatch(/<script|<link[^>]+href=|@import|url\(http/);
  });
});
