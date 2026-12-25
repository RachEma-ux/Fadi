/** Import de la Planche (IP-1b) : commande, bilan lisible, provenance sans position, niveau montré à l'arrivée. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, type StudioCommand } from "@parcours/atelier-model";
import { actifDansUnChamp, cibleRaccourci, COMMANDES_EDITEUR, combinaison, libelleRaccourci } from "../planche2d/raccourcis";
import { dansPaletteDuDomaine, DOMAINES_STUDIO } from "../domaines/domaines";
import { BilanPlanche, SourcePlanche } from "./DialogueImportPlanche";
import { avecElementsCoches, libelleCopierAussi, libelleLigne, niveauDAccueil, nomsAVerifier, phraseAltitude, resumes, sourcePlanche, type ImportPret } from "./planche-client";

const RESULTAT: ImportPret = {
  planche: { id: "p1", nom: "Maison", version: 3, enregistreeLe: "2026-12-22T05:00:00.000Z" }, convertisseur: "planche-studio/1", statut: "pret", empreinteSha256: "a".repeat(64),
  commandes: [], objets: 12,
  bilan: {
    repris: [{ code: "niveaux", nombre: 1 }, { code: "murs", nombre: 217 }, { code: "portes", nombre: 84 }, { code: "fenetres", nombre: 126 }],
    converti: [{ code: "murs-ecart", nombre: 2, ecart: 0.5 }, { code: "formes-escaliers", nombre: 44 }],
    absent: [{ code: "reperes-baies", nombre: 210 }, { code: "famille:nouvelle", nombre: 3 }, { code: "emplacement", nombre: 1 }],
  },
};

describe("Importer depuis la Planche", () => {
  it("commande : Inser, icône propre, écriture, proposée dans les quatre domaines, sans effet dans un champ", () => {
    expect(COMMANDES_EDITEUR.find((c) => c.id === "importer-planche")).toMatchObject({ groupe: "import", ecrit: true, iconeSymbolique: "studio-import-planche", raccourci: "Insert" });
    expect(cibleRaccourci(combinaison({ key: "Insert", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }))).toEqual({ type: "commande", id: "importer-planche" });
    expect(actifDansUnChamp("Insert")).toBe(false);
    expect(libelleRaccourci("Insert")).toBe("Inser");
    for (const d of DOMAINES_STUDIO) expect(dansPaletteDuDomaine({ type: "commande", id: "importer-planche" }, d.id), d.id).toBe(true);
  });

  it("bilan : trois sections pliées, un résumé d'une ligne, l'écart affiché, un code inconnu compté", () => {
    expect(resumes(RESULTAT.bilan)).toEqual({ repris: ["1 niveau", "217 murs", "210 ouvertures"], converti: ["2 ouvrages au volume changé", "44 objets deviennent des formes visibles en 3D, sans quantités"], absent: ["210 repères de baies", "autres détails listés", "emplacement"] });
    const html = renderToStaticMarkup(createElement(BilanPlanche, { bilan: RESULTAT.bilan }));
    expect(html.match(/<details/g)).toHaveLength(3);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toContain("écart total 0,5 m³");
    expect(libelleLigne({ code: "famille:nouvelle", nombre: 3 })).toBe("Autre donnée non reprise (famille:nouvelle) : 3");
    expect(libelleLigne({ code: "murs", nombre: 1 })).toBe("1 mur : tracé, épaisseur, hauteur, niveau");
  });

  it("éléments à vérifier : cochés, ils entrent avec leurs lignes de bilan ; sinon ils sont comptés dans « Ne passe pas »", () => {
    const c = (id: string): StudioCommand => ({ toolId: "studio.calque.creer", params: { id, name: id, visible: true, locked: false } });
    const aVerifier = { nombre: 2, volumes: 2, objets: 2, noms: ["Union"], commandes: [c("b"), c("d")], bilan: { repris: [], converti: [{ code: "formes-autres", nombre: 2 }], absent: [] } };
    const r: ImportPret = { ...RESULTAT, commandes: [c("a")], aVerifier };
    const non = avecElementsCoches(r, false), oui = avecElementsCoches(r, true), total = (x: ImportPret) => Object.values(x.bilan).flat().reduce((t, l) => t + l.nombre, 0);
    expect(non).toMatchObject({ objets: 12, commandes: [c("a")] });
    expect(resumes(non.bilan).absent[0]).toBe("2 volumes sans classe");
    expect(oui).toMatchObject({ objets: 14, commandes: [c("a"), c("b"), c("d")] });
    expect(oui.bilan.converti.find((l) => l.code === "formes-autres")!.nombre).toBe(2 + (RESULTAT.bilan.converti.find((l) => l.code === "formes-autres")?.nombre ?? 0));
    expect(total(oui)).toBe(total(non));
    expect(avecElementsCoches(RESULTAT, false)).toBe(RESULTAT);
    // Un local et une scène avec un volume : on parle d'éléments ; la scène n'est pas un objet.
    const mele = avecElementsCoches({ ...r, aVerifier: { ...aVerifier, nombre: 3, volumes: 1 } }, false);
    expect(resumes(mele.bilan).absent[0]).toBe("3 éléments sans classe");
    expect([[1, 1], [4, 4], [1, 0], [4, 1]].map(([nombre, volumes]) => libelleCopierAussi({ nombre: nombre!, volumes: volumes! }))).toEqual(["Copier aussi 1 volume sans classe", "Copier aussi 4 volumes sans classe", "Copier aussi 1 élément sans classe", "Copier aussi 4 éléments sans classe"]);
    expect(nomsAVerifier({ nombre: 4, noms: ["Groupe", "Union", "Union", "Banc"] })).toEqual({ noms: "Groupe, Union, Banc", autres: 0 });
    expect(nomsAVerifier({ nombre: 30, noms: Array.from({ length: 29 }, (_, i) => `Volume ${i + 1}`) })).toEqual({ noms: "Volume 1, Volume 2, Volume 3, Volume 4, Volume 5, Volume 6", autres: 24 });
  });

  it("provenance : copie datée acceptée par le modèle, affichée dans la ligne « Source », sans position", () => {
    expect(phraseAltitude(412.5)).toBe("Son point le plus proche est à 412,50 m. Si c’est une altitude réelle, les membres du projet la liront dans Studio.");
    const s = sourcePlanche(RESULTAT, "s1", "2026-12-22T06:20:00.000Z");
    const doc = applyStudioCommands(newStudioDocument("d"), [{ toolId: "studio.source.declarer", params: s }]);
    expect(doc.sources?.[0]).toMatchObject({ format: "planche", nomFichier: "Maison", planche: { id: "p1", version: 3 } });
    const html = renderToStaticMarkup(createElement(SourcePlanche, { doc }));
    expect(html).toContain("Source : Planche</b> <span translate=\"no\">Maison");
    expect(html.replace(/<[^>]+>/g, "")).toContain("copie du 22 déc. 2026");
    expect(html).not.toContain("Mettre à jour");
    expect(renderToStaticMarkup(createElement(SourcePlanche, { doc: newStudioDocument("d") }))).toBe("");
  });

  it("niveau montré : le plus proche de zéro parmi ceux qui portent des ouvrages", () => {
    const n = (id: string, cote: number) => ({ toolId: "studio.niveau.definir" as const, params: { id, nom: id, cote } });
    const mur = (id: string, niveauId: string) => ({ toolId: "studio.architecture.mur" as const, params: { id, type: "wall" as const, niveauId, axis: [{ x: 0, y: 0 }, { x: 4, y: 0 }], thickness: 0.2, height: 3, base: 0, justification: "center" as const } });
    const doc = applyStudioCommands(newStudioDocument("d"), [n("fondations", 0), n("rez", 0.2), n("etage", 3.2), mur("m1", "rez"), mur("m2", "etage")]);
    expect(niveauDAccueil(doc)).toBe("rez");
    expect(niveauDAccueil(newStudioDocument("d"))).toBeNull();
    const local = { id: "l1", type: "polyline" as const, points: [], closed: true, niveauId: "etage" };
    expect(niveauDAccueil({ niveaux: doc.niveaux!, objects: [local] })).toBe("etage");
    expect(niveauDAccueil({ niveaux: doc.niveaux!, architecture: doc.architecture!, objects: [{ ...local, niveauId: "fondations" }] })).toBe("rez");
  });
});
