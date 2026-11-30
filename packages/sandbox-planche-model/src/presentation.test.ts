/**
 * Cas 4, lot C2, volet P, étape 4 : réglages de la présentation (point 60 du 29.11.2026) — interrupteurs d'ambiance,
 * sons par plan (contrôle du format, de la taille, de la source et de la licence), delta et relecture.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { type SonPlan, TAILLE_SON_MAX, cleDuPlan, controlerSon, deposerSon, interrupteurAmbiance, reglagesPresentationDe, reglerAmbiance, retirerSon, typeSonDuNom } from "./presentation.js";
import { v3 } from "./vecteur.js";

const base = () => ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
const son = (o: Partial<SonPlan> = {}): SonPlan => ({ nom: "vent.ogg", type: "audio/ogg", donnees: "data:audio/ogg;base64,AAAA", taille: 3, origine: "fichiers", ...o });

describe("réglages de la présentation", () => {
  it("interrupteurs : allumés par défaut, éteindre puis rallumer ne laisse rien dans le modèle", () => {
    const m = base();
    expect(interrupteurAmbiance(reglagesPresentationDe(m), "halo")).toBe(true);
    const e = reglerAmbiance(m, "halo", false);
    expect(interrupteurAmbiance(reglagesPresentationDe(e), "halo")).toBe(false);
    expect(interrupteurAmbiance(reglagesPresentationDe(e), "son")).toBe(true);
    expect(reglerAmbiance(e, "halo", true).annotations?.presentation).toBeUndefined();
  });

  it("son par plan : déposé sous la clé stable du plan, remplacé, retiré", () => {
    const cle = cleDuPlan({ nature: "local", ref: "l3" });
    expect(cle).toBe("local:l3");
    expect(cleDuPlan({ nature: "arrivee" })).toBe("arrivee");
    const r = deposerSon(base(), cle, son());
    if (!r.ok) throw new Error(r.motif);
    expect(reglagesPresentationDe(r.modele).sons?.[cle]?.nom).toBe("vent.ogg");
    const r2 = deposerSon(r.modele, cle, son({ nom: "pluie.ogg" }));
    if (!r2.ok) throw new Error(r2.motif);
    expect(reglagesPresentationDe(r2.modele).sons?.[cle]?.nom).toBe("pluie.ogg");
    expect(retirerSon(r2.modele, cle).annotations?.presentation).toBeUndefined();
  });

  it("contrôle : format, taille de 2 Mo, données, source et licence d'un son de bibliothèque", () => {
    expect(controlerSon(son())).toBeNull();
    expect(controlerSon(son({ type: "audio/flac" as SonPlan["type"] }))).toBe("type");
    expect(controlerSon(son({ taille: TAILLE_SON_MAX + 1 }))).toBe("taille");
    expect(controlerSon(son({ donnees: "data:audio/mpeg;base64,AA" }))).toBe("donnees");
    expect(controlerSon(son({ origine: "bibliotheque" }))).toBe("source");
    expect(controlerSon(son({ origine: "bibliotheque", source: "https://exemple.org/vent" }))).toBe("licence");
    expect(controlerSon(son({ origine: "bibliotheque", source: "https://exemple.org/vent", licence: "CC0" }))).toBeNull();
    expect(deposerSon(base(), "arrivee", son({ taille: 0 }))).toEqual({ ok: false, motif: "taille" });
    expect([typeSonDuNom("a.OGG"), typeSonDuNom("b.mp3"), typeSonDuNom("c.wav"), typeSonDuNom("d.flac")]).toEqual(["audio/ogg", "audio/mpeg", "audio/wav", null]);
  });

  it("porté par le delta et relu ; un réglage invalide est refusé à la relecture", () => {
    const a = base();
    const r = deposerSon(reglerAmbiance(a, "etalonnage", false), "arrivee", son());
    if (!r.ok) throw new Error(r.motif);
    const d = differencePlanche(a, r.modele)!;
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(appliquerDeltaPlanche(a, d).annotations?.presentation).toEqual(r.modele.annotations?.presentation);
    const brut = JSON.parse(JSON.stringify(r.modele));
    expect(lireModelePlanche(brut)?.annotations?.presentation).toEqual(r.modele.annotations?.presentation);
    brut.annotations.presentation.sons.arrivee.taille = TAILLE_SON_MAX * 2;
    expect(lireModelePlanche(brut)).toBeNull();
    // Source ou licence d'un autre type qu'un texte : refusées sans exception.
    for (const [cle, valeur] of [["source", 123], ["licence", {}]] as const) {
      const b = JSON.parse(JSON.stringify(r.modele));
      Object.assign(b.annotations.presentation.sons.arrivee, { origine: "bibliotheque", source: "https://exemple.org/vent", licence: "CC0", [cle]: valeur });
      expect(lireModelePlanche(b)).toBeNull();
    }
  });
});
