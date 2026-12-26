import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ajouterRectangle, creerLocal, creerPointVisite, masquerEntites, modeleVide, poserMurs, pointsVisiteDe, type Modele, type PointClient } from "@parcours/sandbox-planche-model";
import { PanneauPointsVisite, nomDeLAncre, rangerPoint } from "./points-visite-auteur";
import { FichePointVisite, PointsDansLaVue, PointsVisite, TexteEtapeVisite, formesDesPoints, type PointEcran } from "./points-visite-ecran";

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

describe("Points de la pièce posés dans la vue", () => {
  const vue = (degage: boolean, ouvert: number | null = null) => renderToStaticMarkup(
    <PointsDansLaVue points={[{ rang: 4, point }, { rang: 7, point: { ...point, nom: "Derrière", position: { x: 9, y: 0, z: 0 } } }]} oeil={{ x: 0, y: -3, z: 1.6 }} zone={{ largeur: 390, hauteur: 844 }}
      regard={{ versEcran: (p) => (p.x ? null : { x: 100, y: 200 }), degage: () => degage, champ: () => 60 }} telephone ton="clair" ouvert={ouvert} onOuvrir={() => {}} onRegarder={() => {}} />);

  it("un point caché par un mur ou hors du champ reste dans la liste, pas dans la vue", () => {
    expect(vue(true)).toMatch(/data-visite-point="4" aria-expanded="false" style="left:100px/);
    expect(vue(false)).toContain('data-visite-point="4" data-hors-vue=""');
    expect(vue(true)).toContain('data-visite-point="7" data-hors-vue=""');
  });

  it("la fiche ouverte dit sa place parmi les points de la pièce", () => {
    expect(vue(true, 7)).toContain("2 sur 2");
    expect(vue(true, 99)).not.toContain("data-visite-fiche");
  });

  it("étape : pause en chemin, fin de la visite guidée à l'arrêt", () => {
    const etape = (enPause: boolean | null) => renderToStaticMarkup(<TexteEtapeVisite point={point} numero={1} total={2} ton="clair" enPause={enPause} onPause={() => {}} onAller={() => {}} onTerminer={() => {}} />);
    expect(etape(false)).toContain('data-visite-etape-bouton="pause"');
    expect(etape(null)).toContain('data-visite-etape-bouton="terminer"');
    expect(etape(null)).toContain("Étape 1 sur 2");
  });
});

describe("Ce que l'auteur lit d'un point montré aux clients", () => {
  const mur = poserMurs(modeleVide(), [[{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" });
  if (!mur.ok) throw new Error("mur");
  const w = Object.values(mur.modele.annotations!.murs!)[0]!;
  const cree = creerPointVisite(mur.modele, { genre: "mur", id: w.id, part: 0.5, hauteur: 1, cote: "gauche" }, { nom: "Repère", texte: "Vue sur la rue des Exemples", lien: "", montrer: true });
  if (!cree.ok) throw new Error("point");
  const panneau = (modele: Modele, ditLeLieu: (x: string) => boolean = () => false) =>
    renderToStaticMarkup(<PanneauPointsVisite modele={modele} lecture={false} localCourant={null} ditLeLieu={ditLeLieu} appliquer={() => {}} viser={async () => null} onFermer={() => {}} />);

  it("envoyé : visible par les clients", () => {
    expect(panneau(cree.modele)).toContain("visible par les clients");
  });

  it("objet masqué, ou texte retenu par le lien : jamais « visible par les clients »", () => {
    const masque = panneau(masquerEntites(cree.modele, [w.occurrence]).modele);
    expect(masque).toContain('data-alerte="masque"');
    const situe = panneau(cree.modele, (x) => /rue des exemples/i.test(x));
    expect(situe).toContain('data-alerte="situe"');
    for (const r of [masque, situe]) expect(r).not.toContain("visible par les clients");
  });

  it("un objet sans nom se lit par son genre, jamais par son identifiant", () => {
    expect(nomDeLAncre(modeleVide(), { genre: "baie", mur: "w1", id: "F1" })).toBe("Porte ou fenêtre");
    expect(nomDeLAncre(modeleVide(), { genre: "objet", id: "o9", place: { x: 0, y: 0, z: 0 } })).toBe("Objet");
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
