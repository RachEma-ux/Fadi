import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { classesAExporter, modeleVide, systemeVerticalPlanche, type ConstatIfc } from "@parcours/sandbox-planche-model";
import { PanneauIfcStructure } from "./panneau-ifc";
import { SectionPointDeBase } from "./panneau-point-de-base";
import { SectionZeroProjet } from "./panneaux-l5";

const rien = () => undefined;
const panneau = (constats: readonly ConstatIfc[]) => renderToStaticMarkup(<PanneauIfcStructure {...({
  schema: "IFC4", onSchema: rien, format: "ifc", onFormat: rien, georef: true, onGeoref: rien, georefTexte: { possible: false, texte: "" },
  classes: classesAExporter(modeleVide()), constats, executer: rien, disponibilite: () => ({ disponible: true }), erreur: null, note: null,
} as unknown as ComponentProps<typeof PanneauIfcStructure>)} />);
const zero = (reference: number | null, qualite: ComponentProps<typeof SectionZeroProjet>["qualite"]) =>
  renderToStaticMarkup(<SectionZeroProjet reference={reference} qualite={qualite} lecture={false} erreur={false} onReference={rien} onQualite={rien} />);
const resume = (html: string) => (/<summary>(.*?)<\/summary>/s.exec(html)?.[1] ?? "").replace(/<(?!\/?span)[^>]+>/g, "").replace(/<span class[^>]*>/g, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

describe("Panneau IFC : ce qui manque se voit", () => {
  it("les baies modifiées sont pliées, leur nombre reste visible, chaque motif est compté", () => {
    const html = panneau([{ cle: "baies-modifiees", niveau: "attention", nombre: 4, motifs: [{ motif: "position-modifiee", nombre: 2 }, { motif: "mur-modifie", nombre: 1 }, { motif: "dimensions-modifiees", nombre: 1 }] }]);
    expect(html).toMatch(/<details(?![^>]* open)[^>]*data-section-pliable="baies-modifiees"/);
    expect(html).toContain('data-planche-ifc-baies-modifiees="4"');
    expect(resume(html)).toBe("Baies importées puis modifiées 4");
    expect(html).toContain("Lien avec le mur non écrit, baie déplacée : 2");
    expect(html).toContain("Largeur et hauteur non écrites, baie modifiée : 1");
  });

  it("un escalier modifié après import est annoncé plié, avec la pièce concernée et son motif", () => {
    const html = panneau([{ cle: "escaliers-modifies", niveau: "attention", nombre: 1, pieces: [{ motif: "piece-deplacee", nom: "Volée 2" }, { motif: "piece-absente", nom: "Palier 5" }] }]);
    expect(html).toMatch(/<details(?![^>]* open)[^>]*data-section-pliable="escaliers-modifies"/);
    expect(resume(html)).toBe("Escaliers importés non réunis 1 escalier");
    expect(html).toContain("Escalier modifié après import : pièce «\u00a0Volée 2\u00a0» déplacée seule");
    expect(html).toContain("Escalier modifié après import : pièce «\u00a0Palier 5\u00a0» absente de l&#x27;export");
  });

  it("des pièces sans escalier connu ne sont pas comptées comme des escaliers", () => {
    const html = (nombre: number, isolees: number) => resume(panneau([{ cle: "escaliers-modifies", niveau: "attention", nombre, isolees, pieces: [{ motif: "identite-reservee", nom: "E" }] }]));
    expect(html(0, 2)).toBe("Escaliers importés non réunis 2 pièces isolées");
    expect(html(2, 1)).toBe("Escaliers importés non réunis 2 escaliers, 1 pièce isolée");
  });

  it("les valeurs de foulée vides sont annoncées pliées, sans alerte, une ligne par volée", () => {
    const html = panneau([{ cle: "foulees-vides", niveau: "information", nombre: 2, volees: [{ motif: "giron-irregulier", nom: "V" }, { motif: "giron-non-evalue", nom: "W" }] }]);
    expect(html).toMatch(/<details(?![^>]* open)[^>]*data-section-pliable="foulees-vides"/);
    expect(html).toContain('class="est-information"');
    expect(html).not.toContain("est-alerte");
    expect(resume(html)).toBe("Valeurs de foulée laissées vides 2 volées");
    expect(html).toContain("Volée «\u00a0V\u00a0» : giron vide, il varie le long de la foulée.");
    expect(resume(panneau([{ cle: "foulees-vides", niveau: "information", nombre: 1, volees: [{ motif: "giron-irregulier", nom: "V" }] }]))).toBe("Valeurs de foulée laissées vides 1 volée");
  });

  it("les constats comptés s'accordent", () => {
    const html = (nombre: number) => panneau([{ cle: "objets-sans-niveau", niveau: "attention", nombre }, { cle: "niveaux-vides", niveau: "attention", nombre, noms: "R+1" }]);
    expect(html(4)).toContain("4 objets sans niveau (rangés dans le bâtiment)");
    expect(html(1)).toContain("1 objet sans niveau (rangé dans le bâtiment)");
    expect(html(1)).toContain("1 niveau sans objet (R+1)");
  });

  it("un export non géoréférencé, une estimation et un statut absent ont chacun leur ligne d'avertissement", () => {
    const html = panneau([{ cle: "vertical-absent", niveau: "attention" }, { cle: "valeurs-estimees", niveau: "attention", champs: ["altitude", "nord"] }, { cle: "statuts-non-precises", niveau: "attention", champs: ["nord"] }]);
    expect(html).toContain("Export non géoréférencé : système vertical non déclaré");
    expect(html).toContain("marquées dans l&#x27;IFC : altitude du ±0,00, nord");
    expect(html).toContain("marqué ainsi dans l&#x27;IFC : nord");
    expect(html.match(/est-attention/g)).toHaveLength(3);
  });
});

describe("±0,00 du projet", () => {
  it("plié par défaut, avec l'altitude telle que saisie, son système et son statut", () => {
    const html = zero(42.84, { systemeVertical: "EGM2008", statut: "estimee" });
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(resume(html)).toBe("±0,00 du projet 42,84 m, EGM2008, estimée");
    expect(html).not.toContain("est-alerte");
  });

  it("sans choix, le statut est « Non précisé » et l'avertissement reste visible une fois plié", () => {
    const html = zero(42.84, null);
    expect(resume(html)).toBe("±0,00 du projet 42,84 m, système vertical non déclaré, statut non précisé");
    expect(html).toContain("est-alerte");
    expect(html).toMatch(/<option value="" selected="">Non précisé/);
    expect(html).not.toContain("NGF");
    expect(resume(zero(null, null))).toBe("±0,00 du projet non déclarée");
  });
});

describe("un seul système vertical", () => {
  it("celui du ±0,00 ; celui d'un point de base plus ancien n'est lu qu'à défaut", () => {
    expect(systemeVerticalPlanche({ systemeVertical: " EGM2008 " }, { systemeVertical: "EGM2008" })).toBe("EGM2008");
    expect(systemeVerticalPlanche(null, { systemeVertical: "NGF-IGN69" })).toBe("NGF-IGN69");
    expect(systemeVerticalPlanche(null, null)).toBe("");
  });

  it("le point de base le montre sans pouvoir en saisir un autre", () => {
    const rendu = (systemeVertical: string) => renderToStaticMarkup(<SectionPointDeBase point={{ e: 1, n: 2, systeme: "EPSG:26191", systemeVertical: "ancien", rotation: 0 }} systemeVertical={systemeVertical} reference={42.84} lecture={false} onEnregistrer={rien} note={null} />);
    expect(rendu("EGM2008")).toMatch(/data-planche-point-de-base-vertical="EGM2008"[^>]*><span translate="no">EGM2008</);
    expect(rendu("EGM2008")).not.toMatch(/champ="systemeVertical"|ancien/);
    expect(rendu("")).toContain("non déclaré (à saisir dans « ±0,00 du projet »)");
  });

  it("en désaccord, les deux systèmes sont nommés, section pliée comprise, et aucun n'est affiché comme retenu", () => {
    const deux = { zero: "EGM2008", point: "NGF-IGN69" };
    expect(systemeVerticalPlanche({ systemeVertical: deux.zero }, { systemeVertical: deux.point })).toBe("");
    const html = renderToStaticMarkup(<SectionZeroProjet desaccord={deux} reference={42.84} qualite={{ systemeVertical: "", statut: "estimee" }} lecture={false} erreur={false} onReference={rien} onQualite={rien} />);
    expect(resume(html)).toBe("±0,00 du projet 42,84 m, deux systèmes verticaux, estimée");
    expect(html).toContain("est-alerte");
    expect(html).toContain("EGM2008 pour le ±0,00, NGF-IGN69 pour le point de base");
    expect(renderToStaticMarkup(<SectionPointDeBase point={null} systemeVertical="" desaccord={deux} reference={42.84} lecture={false} onEnregistrer={rien} note={null} />)).toContain("en désaccord : NGF-IGN69 ici, EGM2008 pour le ±0,00");
  });
});
