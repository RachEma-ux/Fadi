/** F08.10 : saisie, panneau et onglet du débit. Valeurs absentes « à saisir », sections pliées, décimales par langue. */
import { type LigneAssemblageBois, modeleVide, texteRefusAssemblage } from "@parcours/sandbox-planche-model";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OngletAssemblages } from "./onglet-assemblages";
import { PanneauAssemblageBois } from "./panneau-assemblage-bois";
import { ecrireDecimales, lireChampAssemblage, lireSaisieAssemblage, saisieAssemblageVide, saisieDepuisAssemblage } from "./saisie-assemblage-bois";

const rien = () => {};
const longueur = { cle: "jeu", section: "jeu", unite: "longueur" } as Parameters<typeof lireChampAssemblage>[0];
const ligne = {
  id: "bas-1", repere: "A1", type: "tenon", pieceA: "Traverse", pieceB: "Montant", nombre: 1, seules: 0, deplace: false, paires: [["a", "b"]],
  parametres: { epaisseur: 0.012, largeur: 0.048, longueur: 0.04, decalage: 0, jeu: 0.0002, fond: 0.001 }, usinages: [{ genre: "tenon", nombre: 1 }, { genre: "mortaise", nombre: 1 }],
} as unknown as LigneAssemblageBois;

describe("Assemblage bois, écran (F08.10)", () => {
  it("lit la virgule et le point, écrit la décimale de la langue, refuse le reste", () => {
    expect(lireChampAssemblage(longueur, "0,2")).toBeCloseTo(0.0002, 9);
    expect(lireChampAssemblage(longueur, "0.2 mm")).toBeCloseTo(0.0002, 9);
    expect(lireChampAssemblage(longueur, "4 cm")).toBeCloseTo(0.04, 9);
    for (const x of ["", "a", "1e3", "3 °"]) expect(lireChampAssemblage(longueur, x)).toBeNull();
    expect([ecrireDecimales("0,2", "en"), ecrireDecimales("0.2", "fr")]).toEqual(["0.2", "0,2"]);
    expect([saisieDepuisAssemblage(ligne, "en").valeurs.tenon?.["jeu"], saisieDepuisAssemblage(ligne, "fr").valeurs.tenon?.["jeu"]]).toEqual(["0.2", "0,2"]);
  });

  it("une modification relit exactement les valeurs enregistrées", () => {
    const { cotes, edition } = lireSaisieAssemblage(saisieDepuisAssemblage(ligne));
    expect(edition).toBe("bas-1");
    for (const [k, v] of Object.entries(ligne.parametres)) expect(cotes[k as keyof typeof cotes]).toBeCloseTo(v as number, 9);
  });

  it("s'ouvre pliée, sans valeur, Confirmer inactif", () => {
    const html = renderToStaticMarkup(<PanneauAssemblageBois saisie={saisieAssemblageVide()} onSaisie={rien} lecture={{ chemin: [], calcul: null } as unknown as Parameters<typeof PanneauAssemblageBois>[0]["lecture"]}
      modele={modeleVide()} erreur={null} moteur="pret" fige={false} onInverser={rien} onConfirmer={rien} onFermer={rien} />);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toMatch(/disabled=""[^>]*data-assemblage-confirmer/);
    expect([...html.matchAll(/value="([^"]*)"/g)].every((x) => x[1] === "")).toBe(true);
    expect(html).toContain("Non évalué");
  });

  it("infobulle du titre : le nom, puis le raccourci ; aucune couleur écrite en dur", () => {
    const html = renderToStaticMarkup(<PanneauAssemblageBois saisie={saisieAssemblageVide()} onSaisie={rien} lecture={{ chemin: [], calcul: null } as unknown as Parameters<typeof PanneauAssemblageBois>[0]["lecture"]}
      modele={modeleVide()} erreur={null} moteur="pret" fige={false} onInverser={rien} onConfirmer={rien} onFermer={rien} />);
    expect(html).toMatch(/<b title="Assemblage bois \([^)]+, 9\)">/);
    for (const f of ["assemblage-bois.css", "schema-assemblage-bois.tsx"]) expect(readFileSync(new URL(f, import.meta.url), "utf8")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|:\s*(white|black)\b/i);
  });

  it("refus avant le choix des deux pièces : le pied renvoie à Contrôles, où il est écrit", () => {
    const html = renderToStaticMarkup(<PanneauAssemblageBois saisie={saisieAssemblageVide()} onSaisie={rien} lecture={{ chemin: [], calcul: null } as unknown as Parameters<typeof PanneauAssemblageBois>[0]["lecture"]}
      modele={modeleVide()} erreur="Les deux pièces doivent être dans le même groupe." moteur="pret" fige={false} onInverser={rien} onConfirmer={rien} onFermer={rien} />);
    expect(html).toMatch(/data-assemblage-controles[^>]*>Les deux pièces doivent être dans le même groupe\./);
    expect(html.slice(html.indexOf("<footer"))).toContain("Lisez Contrôles");
  });

  it("refus par une cote : la mesure est dans le message", () => {
    expect(texteRefusAssemblage({ ok: false, motif: "mince", mesure: 0.00005 })).toBe("Il ne resterait que 0,05 mm de bois à côté de l'usinage : gardez-en plus de 0,1 mm.");
  });

  it("débit : A1 plié lui aussi, résistance non évaluée, alerte si une pièce a bougé", () => {
    const rendu = (l: LigneAssemblageBois) => renderToStaticMarkup(<OngletAssemblages lecture={false} donnees={{ lignes: [l], onSelection: rien, onModifier: rien, onRetirer: rien }} />);
    const html = rendu(ligne);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toContain("A1 · Tenon-mortaise");
    expect(html).toContain("0,2 mm par face");
    expect(html).toContain("Non évalué");
    expect(html).not.toContain("est-alerte");
    expect(rendu({ ...ligne, deplace: true })).toContain("est-alerte");
  });
});
