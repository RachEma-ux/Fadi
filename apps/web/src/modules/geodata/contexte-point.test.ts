import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ContextePoint as Contexte } from "@parcours/geodata-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { api } from "./client";
import { ContextePoint, habitantsParCellule, VueContextePoint, type EtatContextePoint } from "./panneaux/ContextePoint";

const source = { periode: "2020", attribution: "Témoin", licence: "Libre", precision: null, celluleM: [954.6, 1109] as const };
const contexte: Contexte = {
  occupationSol: { etat: "evaluee", valeur: { code: 40, libelle: "Cultures" }, source },
  population: { etat: "evaluee", valeur: { habitants: 1234.4 }, source },
  bruit: { etat: "non-evaluee", motif: null, pieces: ["Mesures acoustiques datées, durée, récepteur, étalonnage et droits à qualifier."] },
  risques: { etat: "non-evaluee", motif: null, pieces: ["Aléa"] },
  roseDesVents: { etat: "non-evaluee", motif: "Motif du vent", pieces: ["Directions", "Fréquences"] },
  temperature: { etat: "non-evaluee", motif: "Motif de l'air", pieces: [] },
};
const rendre = (e: EtatContextePoint) => renderToStaticMarkup(createElement(VueContextePoint, { e, onRelire: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

describe("B3 : environnement et population d'un lieu", () => {
  it("six sections pliées ; le résumé porte la valeur et son unité, ou « Non évalué »", () => {
    const html = rendre({ etat: "ok", contexte });
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(6);
    expect(html).not.toContain('aria-expanded="true"');
    const sections = [...html.matchAll(/gd-pli-titre">(.*?)<\/span>.*?data-gd-pli-resume[^>]*>(.*?)<\/span><\/span>/g)].map((m) => `${m[1]} : ${m[2]}`);
    expect(sections.map((t) => t.replace(/<[^>]+>/g, "").replace(/\s/g, " "))).toEqual([
      "Occupation du sol : Cultures", "Population estimée : 1 234 habitants par cellule",
      "Bruit : Non évalué", "Risques : Non évalué", "Rose des vents : Non évalué", "Température : Non évalué",
    ]);
    // Avertissement hors de toute section pliée, avant elles.
    expect(html.indexOf("data-gd-contexte-avertissement")).toBeLessThan(html.indexOf("data-gd-pli="));
    expect(html).toContain("pas un recensement");
    expect(html.replace(/\s/g, " ")).toContain("≈ 955 m × 1,11 km");
    expect(html).toContain("<li>Directions</li><li>Fréquences</li>");
    expect(html.match(/Ce qui manque/g)).toHaveLength(3);
  });

  it("accorde les habitants et garde zéro comme une valeur", () => {
    expect([0, 0.44, 1, 1.94, 1.96, 9.5, 12.6].map(habitantsParCellule)).toEqual([
      "0 habitant par cellule", "0,4 habitant par cellule", "1 habitant par cellule", "1,9 habitant par cellule",
      "2,0 habitants par cellule", "9,5 habitants par cellule", "13 habitants par cellule",
    ]);
  });

  it("chargement et erreur ne montrent aucune valeur", () => {
    expect(rendre({ etat: "chargement" })).not.toContain("data-gd-pli=");
    const html = rendre({ etat: "erreur", message: "Refus" });
    expect(html).toMatch(/role="alert".*Refus.*Réessayer/);
    expect(html).not.toContain("data-gd-pli=");
    expect(renderToStaticMarkup(createElement(ContextePoint, { lon: 1, lat: 2 }))).toContain('data-gd-contexte-point="chargement"');
  });

  it("la position part dans le corps de la demande, jamais dans l'adresse", async () => {
    const appel = vi.fn(async (_: string, _i?: RequestInit) => new Response(JSON.stringify(contexte), { status: 200 }));
    vi.stubGlobal("fetch", appel);
    await api.contextePoint(-7.12345678, 31.5);
    const [adresse, init] = appel.mock.calls[0]!;
    expect(adresse).toBe("/geodata/api/contexte-point");
    expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ lon: -7.123457, lat: 31.5 }) });
  });

  it("chaque texte a sa version anglaise", () => {
    const t = new Traducteur(en as Record<string, string>);
    for (const x of ["Couvert arboré", "Arbustes", "Prairies", "Cultures", "Bâti", "Sol nu ou végétation clairsemée", "Neige et glace", "Eaux permanentes",
      "Zones humides herbacées", "Mousses et lichens", "Occupation du sol", "Population estimée", "Bruit", "Risques", "Rose des vents", "Température",
      "Environnement et population", "Ce qui manque :", "Cellule lue", "Lecture impossible pour l'instant.",
      "Valeurs d'une cellule de grille, pas d'une parcelle. Lecture non réglementaire.", "Classe dominante de la cellule.", "Estimation d'un modèle, pas un recensement.",
      "Archive de la vitesse moyenne retirée", "Fiche de source archivée illisible",
    ]) expect(t.traduire(x), x).not.toBe(x);
    expect(t.traduire("1 habitant par cellule")).toBe("1 inhabitant per cell");
    expect(t.traduire(habitantsParCellule(0.44))).toBe("0.4 inhabitants per cell");
    expect(t.traduire(habitantsParCellule(250))).toBe("250 inhabitants per cell");
    // Le grand nombre passe entier, avec son unité anglaise.
    expect(t.traduire(habitantsParCellule(1234.4))).toMatch(/^1.234 inhabitants per cell$/);
  });
});
