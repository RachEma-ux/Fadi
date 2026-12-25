/** Barre compacte de la planche 2D : familles, disposition en une rangée, navigation clavier, position des menus. */
import { describe, expect, it } from "vitest";
import { disposerBarre, ELEMENTS_FAMILLE, familleDeOutil, FAMILLES_STUDIO, indexNavigation, placementMenu, placementMenuLateral, type IdFamille, type MesureFamille } from "./barre-compacte";

/** Mesures types : bouton « ▾ » 56 px, élément 44 px (icône seule, écart compris). */
const mesures = (menu = 56, element = 44): MesureFamille[] =>
  FAMILLES_STUDIO.map((f) => ({ id: f.id, menu, elements: (ELEMENTS_FAMILLE.get(f.id) ?? []).map(() => element) }));
const largeurRangee = (d: ReturnType<typeof disposerBarre>, m: MesureFamille[], plus = 52, sep = 13) =>
  d.rangee.reduce((s, e) => {
    const f = m.find((x) => x.id === e.id)!;
    return s + (e.menu ? f.menu : sep) + f.elements.slice(0, e.enLigne).reduce((a, b) => a + b, 0);
  }, 0) + (d.plus.length ? plus : 0);
const somme = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
const disposer = (largeur: number, active: IdFamille = "selection", m = mesures()) => disposerBarre({ largeur, familles: m, active, plus: 52, separateur: 13 });

describe("Barre compacte — familles", () => {
  it("chaque famille garde ses outils les plus utilisés en tête ; Courbes et Annotation sortent de Dessin", () => {
    // Lot W3-A (X.1-01) : les blocs définis par l'utilisateur (définir, insérer, éclater) après les tracés de base.
    expect(ELEMENTS_FAMILLE.get("dessin")?.map((e) => e.id)).toEqual(["studio.dessin.ligne", "studio.dessin.rectangle", "studio.dessin.cercle", "studio.bloc.definir", "studio.bloc.inserer", "studio.bloc.eclater"]);
    expect(familleDeOutil("studio.contrainte.poser")).toBe("modification");
    expect(ELEMENTS_FAMILLE.get("courbes")?.map((e) => e.id)).toEqual(["studio.dessin.arc", "studio.dessin.polyligne", "terminer-polyligne", "fermer-polyligne"]);
    // Graphismes (EX-055) : créer et retirer, après les annotations.
    expect(ELEMENTS_FAMILLE.get("annotation")?.map((e) => e.id)).toEqual(["studio.dessin.cote", "studio.dessin.cote-angulaire", "studio.dessin.texte", "studio.graphisme.creer", "studio.graphisme.retirer"]);
    expect(ELEMENTS_FAMILLE.get("selection")?.map((e) => e.id)).toEqual(["studio.dessin.selection", "tout-selectionner"]);
    expect(ELEMENTS_FAMILLE.get("vue")?.map((e) => e.id)).toContain("accrochage-grille");
    // Lot F3 : les deux outils des éléments non natifs (registre) en tête, puis Importer IFC et Modèles externes.
    expect(ELEMENTS_FAMILLE.get("echanges")?.map((e) => e.id)).toEqual(["studio.nonnatif.conserver", "studio.nonnatif.retirer", "studio.source.declarer", "importer-dxf", "importer-ifc", "importer-planche", "modeles-externes", "exporter-svg", "exporter-dxf", "exporter-ifc", "exporter-obj", "exporter-stl", "exporter-step", "echanges"]);
    expect(familleDeOutil("studio.dessin.cote")).toBe("annotation");
    expect(familleDeOutil("studio.objet.extruder")).toBe("volume");
  });
});

describe("Barre compacte — disposition en une rangée", () => {
  it("assez de place : tout dans la rangée, aucun menu, pas de « Plus »", () => {
    const d = disposer(Number.POSITIVE_INFINITY);
    expect(d.plus).toEqual([]);
    expect(d.rangee.every((e) => !e.menu && e.enLigne === ELEMENTS_FAMILLE.get(e.id)!.length)).toBe(true);
    expect(d.rangee.map((e) => e.id)).toEqual(FAMILLES_STUDIO.map((f) => f.id));
  });

  it("bureau (≈ 1 300 px) : rangée unique sans débordement, famille active dépliée, les autres repliées dans « ▾ »", () => {
    for (const active of ["selection", "dessin", "modification", "vue", "echanges"] as IdFamille[]) {
      const m = mesures();
      const d = disposer(1300, active, m);
      expect(largeurRangee(d, m), active).toBeLessThanOrEqual(1300);
      const a = d.rangee.find((e) => e.id === active)!;
      // « Vue / Accrochage » (vue, 3D, accrochages aux objets, repérage) dépasse la place : ses premiers éléments en
      // rangée, le reste dans son menu « ▾ » ; « Échanges » aussi depuis l'import de la Planche (IP-1b) ; les autres
      // familles actives se déplient entièrement.
      if (active === "vue" || active === "echanges") expect(a.menu && a.enLigne > 0 && a.enLigne < ELEMENTS_FAMILLE.get(active)!.length, active).toBe(true);
      else expect(a.enLigne, active).toBe(ELEMENTS_FAMILLE.get(active)!.length);
      expect(d.plus, active).toEqual([]);
      // L'ordre affiché ne change pas avec la famille active.
      expect(d.rangee.map((e) => e.id)).toEqual(FAMILLES_STUDIO.map((f) => f.id));
    }
  });

  it("téléphone (≈ 340 px) : familles de faible priorité dans « Plus », jamais l'active, l'édition ni le catalogue", () => {
    for (const active of ["selection", "dessin", "echanges", "presentation"] as IdFamille[]) {
      const m = mesures(48, 44);
      const d = disposer(340, active, m);
      expect(largeurRangee(d, m), active).toBeLessThanOrEqual(340);
      expect(d.plus.length, active).toBeGreaterThan(0);
      for (const f of [active, "edition", "catalogue"] as IdFamille[]) expect(d.rangee.some((e) => e.id === f), `${active} : ${f}`).toBe(true);
      // Chaque famille est soit dans la rangée, soit dans « Plus », une seule fois, dans l'ordre affiché.
      expect([...d.rangee.map((e) => e.id), ...d.plus].sort()).toEqual(FAMILLES_STUDIO.map((f) => f.id).sort());
      expect(d.plus).toEqual(FAMILLES_STUDIO.map((f) => f.id).filter((id) => d.plus.includes(id)));
    }
  });

  it("la famille active trop longue montre ses premiers éléments et garde les autres dans son menu", () => {
    const m = mesures(56, 120);
    const d = disposer(900, "vue", m);
    const vue = d.rangee.find((e) => e.id === "vue")!;
    expect(vue.menu).toBe(true);
    expect(vue.enLigne).toBeGreaterThan(0);
    expect(vue.enLigne).toBeLessThan(ELEMENTS_FAMILLE.get("vue")!.length);
    expect(largeurRangee(d, m)).toBeLessThanOrEqual(900);
  });

  it("famille absente (profil) : ni bouton ni place", () => {
    const m = mesures().filter((f) => f.id !== "volume");
    const d = disposer(Number.POSITIVE_INFINITY, "selection", m);
    expect(d.rangee.some((e) => e.id === "volume")).toBe(false);
  });
});

describe("Barre compacte — familles prioritaires d'un domaine", () => {
  it("palette d'un domaine : une famille prioritaire passe juste après l'active, avant l'Édition, et reste en rangée quand l'Édition grossit", () => {
    // Sélection (active), Édition (grossie de deux commandes « à définir ») et Présentation ; place restante après les
    // menus et la famille active : celle de la plus coûteuse des deux autres familles, qui ne tiennent pas ensemble.
    const m = mesures().filter((f) => ["selection", "edition", "presentation"].includes(f.id));
    const edition = m.find((f) => f.id === "edition")!;
    edition.elements = [...edition.elements, 44, 44];
    const presentation = m.find((f) => f.id === "presentation")!;
    const cout = (f: MesureFamille) => somme(f.elements) + 13 - f.menu;
    const largeur = somme(m.map((f) => f.menu)) + cout(m.find((f) => f.id === "selection")!) + Math.max(cout(edition), cout(presentation));
    const sans = disposerBarre({ largeur, familles: m, active: "selection", plus: 52, separateur: 13 });
    const avec = disposerBarre({ largeur, familles: m, active: "selection", prioritaires: ["presentation"], plus: 52, separateur: 13 });
    expect(sans.rangee.find((e) => e.id === "presentation")!.menu).toBe(true);
    expect(avec.rangee.find((e) => e.id === "presentation")).toMatchObject({ menu: false, enLigne: presentation.elements.length });
    expect(largeurRangee(avec, m)).toBeLessThanOrEqual(largeur);
  });
});

describe("Barre compacte — clavier et menus", () => {
  it("flèches, Début et Fin parcourent la liste en boucle", () => {
    expect(indexNavigation("ArrowDown", -1, 4)).toBe(0);
    expect(indexNavigation("ArrowDown", 3, 4)).toBe(0);
    expect(indexNavigation("ArrowUp", 0, 4)).toBe(3);
    expect(indexNavigation("ArrowRight", 1, 4)).toBe(2);
    expect(indexNavigation("ArrowLeft", -1, 4)).toBe(3);
    expect(indexNavigation("Home", 2, 4)).toBe(0);
    expect(indexNavigation("End", 0, 4)).toBe(3);
    expect(indexNavigation("a", 0, 4)).toBeNull();
    expect(indexNavigation("ArrowDown", 0, 0)).toBeNull();
  });

  it("menu sous son bouton, ramené dans la fenêtre, hauteur bornée", () => {
    expect(placementMenu({ left: 100, top: 10, bottom: 50 }, 240, 400, { largeur: 1440, hauteur: 1000 })).toEqual({ left: 100, top: 54, hauteurMax: 938 });
    expect(placementMenu({ left: 300, top: 10, bottom: 50 }, 240, 400, { largeur: 390, hauteur: 844 }).left).toBe(142);
    expect(placementMenu({ left: -20, top: 10, bottom: 50 }, 240, 400, { largeur: 390, hauteur: 844 }).left).toBe(8);
    // Barre en bas de l'écran (téléphone) : le menu s'ouvre au-dessus de son bouton, jamais sous le bord.
    expect(placementMenu({ left: 10, top: 756, bottom: 800 }, 240, 300, { largeur: 390, hauteur: 844 })).toEqual({ left: 10, top: 452, hauteurMax: 744 });
    expect(placementMenu({ left: 10, top: 756, bottom: 800 }, 240, 2000, { largeur: 390, hauteur: 844 })).toEqual({ left: 10, top: 8, hauteurMax: 744 });
    // Assez de place dessous, ou plus dessous que dessus : il reste sous le bouton.
    expect(placementMenu({ left: 10, top: 300, bottom: 344 }, 240, 900, { largeur: 390, hauteur: 844 })).toMatchObject({ top: 348, hauteurMax: 488 });
  });

  it("menu de la palette verticale : à droite du bouton, ramené dans la fenêtre", () => {
    expect(placementMenuLateral({ top: 200, right: 60 }, 240, 300, { largeur: 1440, hauteur: 900 })).toEqual({ left: 64, top: 200, hauteurMax: 692 });
    expect(placementMenuLateral({ top: 800, right: 60 }, 240, 300, { largeur: 1440, hauteur: 900 }).top).toBe(592);
    expect(placementMenuLateral({ top: 10, right: 1400 }, 240, 300, { largeur: 1440, hauteur: 900 }).left).toBe(1192);
    expect(placementMenuLateral({ top: -50, right: 60 }, 240, 2000, { largeur: 1440, hauteur: 900 })).toMatchObject({ top: 8, hauteurMax: 884 });
  });
});
