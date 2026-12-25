import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ajouterRectangle, creerLocal, creerPointVisite, modeleVide, pointsVisiteDe, type Modele, type PointClient } from "@parcours/sandbox-planche-model";
import { rangerPoint } from "./points-visite-auteur";
import { FichePointVisite, PointsVisite, formesDesPoints, type PointEcran } from "./points-visite-ecran";

const point: PointClient = { nature: "point", nom: "Cloison", texte: "<b>gras</b>\nsuite", lien: "https://exemple.com/a", position: { x: 0, y: 0, z: 0 }, dimensions: { longueur: 7.2, surface: 12 }, local: "Salle", niveau: "R+1" };
const fiche = (p: Partial<PointClient> = {}, total = 3) => renderToStaticMarkup(<FichePointVisite point={{ ...point, ...p }} numero={1} total={total} ton="clair" onFermer={() => {}} onAller={() => {}} />);
const ecran = (rang: number, x: number | null, distance = 1, nom = `Point ${rang}`): PointEcran => ({ rang, nom, vue: x === null ? null : { x, y: 300, distance } });

describe("Fiche d'un point de visite", () => {
  it("texte simple, dimensions présentes seulement, lien sans provenance et site affiché", () => {
    const r = fiche();
    expect(r).toContain("&lt;b&gt;gras&lt;/b&gt;");
    expect(r).toContain("7,20 m");
    expect(r).toContain("12,00 m²");
    expect(r).not.toContain("Hauteur");
    expect(r).toContain('target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"');
    expect(r).toContain('<small translate="no">exemple.com</small>');
    expect(r).toContain("R+1 · Salle");
  });

  it("lien refusé, aucune dimension, point unique : rien d'inutile", () => {
    const r = fiche({ lien: "javascript:alert(1)", dimensions: {}, texte: "" }, 1);
    for (const x of ["<a ", "javascript", "Lu dans le dessin", "Suivant"]) expect(r).not.toContain(x);
  });
});

describe("Points dans la vue", () => {
  it("au téléphone, trois noms au plus ; les plus proches gardent le leur", () => {
    const f = formesDesPoints([ecran(1, 60, 9), ecran(2, 330, 1), ecran(3, 200, 2)].map((p, i) => ({ ...p, vue: { ...p.vue!, y: 100 + i * 100 } })).concat({ ...ecran(4, 200, 20), vue: { x: 200, y: 500, distance: 20 } }), 390, true);
    expect(f.map((x) => x.forme)).toEqual(["entier", "entier", "entier", "court"]);
  });

  it("deux points superposés : le plus lointain s'efface ; un nom long reste dans la zone", () => {
    expect(formesDesPoints([ecran(1, 200, 5), ecran(2, 200, 1)], 390, true).map((x) => x.forme)).toEqual(["aucune", "entier"]);
    const [f] = formesDesPoints([ecran(1, 2, 1, "Un nom assez long")], 390, true);
    expect(f!.x).toBeGreaterThan(90);
  });

  it("liste accessible dans l'ordre de l'auteur, points hors de la vue compris", () => {
    const r = renderToStaticMarkup(<PointsVisite points={[ecran(1, 200, 9), ecran(2, null), ecran(3, 60, 1)]} largeurZone={390} telephone ouvert={3} onOuvrir={() => {}} />);
    expect([...r.matchAll(/aria-label="(Point \d)"/g)].map((x) => x[1])).toEqual(["Point 1", "Point 2", "Point 3"]);
    expect(r).toMatch(/data-visite-point="2" data-hors-vue=""/);
    expect(r).toMatch(/data-visite-point="3" aria-expanded="true"/);
  });
});

describe("Ordre de l'auteur", () => {
  it("un point change de place parmi les siens, sans se mêler aux étapes", () => {
    let m: Modele = modeleVide();
    const sols: string[] = [];
    for (const x of [0, 5, 10, 15]) {
      const r = ajouterRectangle(m, { x, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 0, y: 4, z: 0 }).modele;
      const l = creerLocal(r, Object.keys(r.racine.faces).find((f) => !m.racine.faces[f])!, { numero: `${x}`, nom: `P${x}` });
      if (!l.ok) throw new Error("local");
      sols.push(Object.keys(l.modele.annotations!.locaux!).find((i) => !m.annotations?.locaux?.[i])!);
      m = l.modele;
    }
    const ids = sols.map((id, i) => {
      const c = creerPointVisite(m, { genre: "local", id }, { nom: "ABCD"[i]!, texte: "", lien: "" });
      if (!c.ok) throw new Error("point");
      m = c.modele;
      return c.id;
    });
    // « B » devient un point d'une baie disparue : l'étape C passe devant A sans s'arrêter derrière lui.
    const mixte: Modele = { ...m, annotations: { ...m.annotations!, pointsVisite: { ...m.annotations!.pointsVisite, [ids[1]!]: { ...m.annotations!.pointsVisite![ids[1]!]!, ancre: { genre: "baie", mur: "w1", id: "F1" } } } } };
    const noms = (x: Modele) => pointsVisiteDe(x).map((p) => p.nom).join("");
    expect(noms(rangerPoint(mixte, ids[2]!, -1))).toBe("CAB" + "D");
    expect(rangerPoint(mixte, ids[0]!, -1)).toBe(mixte);
    expect(rangerPoint(mixte, ids[3]!, 1)).toBe(mixte);
  });
});
