import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { copieAppareilC5 } from "./planche-c3-c5-appareil.js";
import { figerDossierConsultation, lireDossierConsultation } from "./planche-c3-consultation.js";
import { releverSurfaces, saisirSurface } from "./planche-c3-surfaces.js";
import { v3 } from "./vecteur.js";

const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
const dossierDe = (nom = "Séjour", source = "Convention"): Modele => {
  const l = creerLocal(sol, Object.keys(sol.racine.faces)[0]!, { numero: "1", nom });
  if (!l.ok) throw Error();
  const m = saisirSurface(l.modele, "p", { genre: "part", local: l.id, categorie: "SU", source, pourcentage: 75 })!;
  return figerDossierConsultation(m, { revision: "rev", rubriques: ["surfaces", "capacite", "ombres"] })!;
};

describe("copie d'une consultation gardée sur l'appareil", () => {
  it("garde le dessin, les locaux et les surfaces, et retire les autres rubriques", () => {
    const copie = copieAppareilC5(dossierDe())!;
    expect(releverSurfaces(copie)?.categories).toEqual([{ categorie: "SU", total: 15 }]);
    expect(lireDossierConsultation(copie)).toEqual({ revision: "rev", rubriques: ["surfaces"] });
    expect(Object.keys(copie.racine.faces)).toEqual(Object.keys(sol.racine.faces));
  });
  it("ne garde aucun champ d'annotation qui n'est pas nommé, position comprise", () => {
    const m = dossierDe();
    const temoin = "TEMOIN-POSITION";
    const charge = { ...m, annotations: { ...m.annotations!, champInconnu: { nom: temoin },
      reglages: { ...m.annotations!.reglages!, emplacement: { latitude: 1.234567, longitude: 2.345678, altitude: 77.125, nord: 1.054, adresse: temoin },
        pointDeBase: { e: 1234.56, n: 6543.21, systeme: temoin, rotation: 1.054 } },
      locaux: Object.fromEntries(Object.entries(m.annotations!.locaux!).map(([k, l]) => [k, { ...l, champInconnu: temoin }])) } } as unknown as Modele;
    const copie = copieAppareilC5(charge)!;
    expect(copie).not.toBeNull();
    for (const x of [temoin, "1.234567", "2.345678", "77.125", "1.054", "1234.56", "emplacement", "pointDeBase", "champInconnu"]) expect(JSON.stringify(copie), x).not.toContain(x);
  });
  it("refuse la copie quand un texte repris ou la géométrie dit une position", () => {
    // Valeurs fictives : aucun lieu réel.
    expect(copieAppareilC5(dossierDe("X = 111111,11 Y = 222222,22"))).toBeNull();
    expect(copieAppareilC5(dossierDe("Séjour", "X = 111111,11 Y = 222222,22"))).toBeNull();
    const loin = ajouterRectangle(modeleVide(), v3(111111, 222222, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
    expect(copieAppareilC5(loin)).toBeNull();
  });
});
