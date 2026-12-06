import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { appliquerDeltaPlanche, canoniquePlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { dxfFeuille, relireDxf } from "./dxf-feuilles.js";
import { ajouterFenetre, centreSymboleFeuille, composerFeuille, creerFeuille, extraireDetail, modifierFenetre, modifierSymbole, poserSymbole, poserSymboleLieDetail, supprimerFenetre, svgFeuille } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { taillePapierSymbole } from "./reperage-feuille.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };
const cadre = { min: { x: 1, y: 3 }, max: { x: 2, y: 4 } };
const symbole = { nom: "Trait", x: 120, y: 110, taille: 10, rotation: 0 };
const prendre = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const feuille = (m: Modele, id: Id) => m.annotations!.feuilles![id]!;
function fixture() {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  m = modifierAnnotations(m, (a) => void (a.reglages = { ...REGLAGES_DEFAUT, gabarit: {
    nom: "Essai", source: "Essai", nomFichier: "essai.json", scenesTypes: [],
    texte: JSON.stringify({ format: "fadi-gabarit/1", nom: "Essai", source: "Essai", balises: [{ nom: "A", couleur: "#000000" }],
      symboles: [{ nom: "Trait", svg: '<svg viewBox="0 0 10 10"><line x1="0" y1="5" x2="10" y2="5"/></svg>', taille: 10 }] }),
  } })).modele;
  const niveau = prendre(ajouterNiveau(m, { nom: "RDC", altitude: 0, hauteur: 3 }));
  const f = prendre(creerFeuille(niveau.modele, { numero: "A1", nom: "Détail" }));
  const w = prendre(ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: null, x: 20, y: 20, nature: "plan-etage", etage: { niveau: niveau.id } }));
  const d = prendre(extraireDetail(w.modele, f.id, w.id, cadre, { x: 100, y: 100 }));
  return { m: d.modele, f: f.id, source: w.id, detail: d.id };
}
const centres = (m: Modele, id: Id) => {
  const f = feuille(m, id);
  // Comparaison des mm papier à 10⁻⁸ mm, sans arrondir les coordonnées du modèle.
  return f.symboles!.map(s => {
    const c = centreSymboleFeuille(f, s);
    return c && { x: Math.round(c.x * 1e8) / 1e8, y: Math.round(c.y * 1e8) / 1e8 };
  });
};

describe("C2 D5a : symboles liés à un détail", () => {
  it("conserve le symbole papier, translate le seul symbole lié et ne touche pas la géométrie", () => {
    const { m, f, detail } = fixture();
    const p = prendre(poserSymbole(m, f, { ...symbole, x: 60, y: 70 }));
    const l = prendre(poserSymboleLieDetail(p.modele, f, detail, symbole));
    const d = prendre(modifierFenetre(l.modele, f, detail, { x: 130, y: 112 }));
    expect(centres(d.modele, f)).toEqual([{ x: 60, y: 70 }, { x: 150, y: 122 }]);
    expect(d.modele.racine).toEqual(m.racine);
    expect(d.modele.definitions).toEqual(m.definitions);
    const undo = differencePlanche(d.modele, l.modele)!;
    expect(canoniquePlanche(appliquerDeltaPlanche(d.modele, undo))).toEqual(canoniquePlanche(l.modele));
    expect(canoniquePlanche(appliquerDeltaPlanche(l.modele, differencePlanche(l.modele, d.modele)!))).toEqual(canoniquePlanche(d.modele));
  });

  it("reprojette le centre et distingue la taille papier de la taille réelle après changement d’échelle", () => {
    const { m, f, detail } = fixture();
    const p = prendre(poserSymboleLieDetail(m, f, detail, symbole));
    const l = prendre(poserSymboleLieDetail(p.modele, f, detail, { ...symbole, taille: 0.05 }, true));
    const d = prendre(modifierFenetre(l.modele, f, detail, { echelle: 10 }));
    expect(centres(d.modele, f)).toEqual([{ x: 110, y: 105 }, { x: 110, y: 105 }]);
    const doc = feuille(d.modele, f);
    expect(doc.symboles!.map(s => taillePapierSymbole(doc, s))).toEqual([10, 5]);
  });

  it("sérialise le lien, refuse un document corrompu, et refuse une pose hors détail", () => {
    const { m, f, detail, source } = fixture();
    expect(poserSymboleLieDetail(m, f, source, symbole)).toEqual({ ok: false, erreur: "symbole" });
    expect(poserSymboleLieDetail(m, f, detail, { ...symbole, x: 99 })).toEqual({ ok: false, erreur: "symbole" });
    const l = prendre(poserSymboleLieDetail(m, f, detail, symbole));
    const json = JSON.parse(JSON.stringify(l.modele));
    const relu = lireModelePlanche(structuredClone(json))!;
    expect(centres(relu, f)).toEqual([{ x: 120, y: 110 }]);
    json.annotations.feuilles[f].symboles[0].ancrageDetail.fenetre = source;
    expect(lireModelePlanche(json)).toBeNull();
    expect(modifierSymbole(relu, f, l.id, { x: 99 })).toEqual({ ok: false, erreur: "symbole" });
    const mod = prendre(modifierSymbole(relu, f, l.id, { x: 140 }));
    expect(centres(mod.modele, f)).toEqual([{ x: 140, y: 110 }]);
  });

  it("ne rattache pas un orphelin à un nouvel identifiant réutilisé ; la suppression de la source est atomique", () => {
    const { m, f, detail, source } = fixture();
    const l = prendre(poserSymboleLieDetail(m, f, detail, symbole));
    const retrait = prendre(supprimerFenetre(l.modele, f, detail));
    const remplace = prendre(extraireDetail(retrait.modele, f, source, cadre, { x: 120, y: 130 }));
    expect(remplace.id).toBe(detail);
    expect(feuille(remplace.modele, f).symboles![0]!.ancrageDetail?.orphelin).toBe(true);
    expect(centres(remplace.modele, f)).toEqual([null]);
    const sansSource = prendre(supprimerFenetre(l.modele, f, source));
    expect(feuille(sansSource.modele, f).fenetres).toHaveLength(0);
    expect(centres(sansSource.modele, f)).toEqual([null]);
    const restaure = appliquerDeltaPlanche(sansSource.modele, differencePlanche(sansSource.modele, l.modele)!);
    expect(centres(restaure, f)).toEqual([{ x: 120, y: 110 }]);
  });

  it("compose le trait projeté en SVG et DXF, puis exclut le symbole orphelin", () => {
    const { m, f, detail } = fixture();
    const l = prendre(poserSymboleLieDetail(m, f, detail, symbole));
    const render = (x: Modele) => composerFeuille(x, feuille(x, f), L);
    const c = render(l.modele);
    expect(c.primitives.some(p => p.genre === "trait" &&
      Math.abs(p.a.x - 115) < 1e-8 && Math.abs(p.b.x - 125) < 1e-8 &&
      Math.abs(p.a.y - 110) < 1e-8 && Math.abs(p.b.y - 110) < 1e-8)).toBe(true);
    expect(svgFeuille(c)).toContain('x1="115"');
    const lignes = (x: Modele) => relireDxf(dxfFeuille(render(x)))!.entites.LINE ?? 0;
    expect(lignes(l.modele)).toBe(lignes(m) + 1);
    const retireAvec = prendre(supprimerFenetre(l.modele, f, detail)).modele;
    const retireSans = prendre(supprimerFenetre(m, f, detail)).modele;
    expect(svgFeuille(render(retireAvec))).toBe(svgFeuille(render(retireSans)));
    expect(dxfFeuille(render(retireAvec))).toBe(dxfFeuille(render(retireSans)));
  });
});
