import { describe, expect, it } from "vitest";
import { bornerPosition, HAUTEUR_UTILE_MIN, ICONES, POSITION_PAR_DEFAUT, RACCOURCIS_BARRE } from "./BarreOutilsCarte";

describe("barre d'outils flottante GeoData", () => {
  it("position par défaut : à droite, en haut", () => expect(POSITION_PAR_DEFAUT).toEqual({ droite: 10, haut: 10 }));
  it("bornée à la carte : jamais hors champ, même sur une petite carte", () => {
    const carte = { largeur: 800, hauteur: 600 }, barre = { largeur: 40, hauteur: 500 };
    expect(bornerPosition({ droite: -50, haut: -20 }, carte, barre)).toEqual({ droite: 4, haut: 4 });
    expect(bornerPosition({ droite: 2000, haut: 2000 }, carte, barre)).toEqual({ droite: 756, haut: 96 });
    expect(bornerPosition({ droite: 30, haut: 50 }, { largeur: 30, hauteur: 300 }, barre)).toEqual({ droite: 4, haut: 4 });
  });
  it("colonne déjà réduite : la position garde toujours HAUTEUR_UTILE_MIN visibles (jamais une colonne de hauteur nulle)", () => {
    const carte = { largeur: 400, hauteur: 600 };
    // Barre mesurée à 20 px parce que sa hauteur maximale l'a déjà écrasée : la position est ramenée, pas conservée.
    const r = bornerPosition({ droite: 10, haut: 590 }, carte, { largeur: 40, hauteur: 20 });
    expect(r.haut).toBe(600 - HAUTEUR_UTILE_MIN - 4);
    expect(carte.hauteur - r.haut - 4).toBeGreaterThanOrEqual(HAUTEUR_UTILE_MIN);
  });
  it("chaque outil a sa propre icône et chaque commande sa propre touche (lecture de l'emprise, D-GD-40)", () => {
    const traces = Object.values(ICONES);
    expect(new Set(traces).size).toBe(traces.length);
    const touches = Object.values(RACCOURCIS_BARRE);
    expect(new Set(touches).size).toBe(touches.length);
    expect(RACCOURCIS_BARRE).toMatchObject({ synthese: "Alt+V", regrouper: "Alt+G", lien: "Alt+K" });
  });
  it("terrain (TER-05) : bouton Terrain de la carte, altitude au point et profil (commandes du panneau), chacun son icône et sa touche", async () => {
    const { ICONES_TERRAIN, RACCOURCIS_TERRAIN } = await import("./Terrain");
    const { ICONES_BARRE_BAS, RACCOURCIS_BARRE_BAS } = await import("./BarreBas");
    expect(RACCOURCIS_TERRAIN).toEqual({ terrain: "Alt+H", altitude: "Alt+O", profil: "Alt+U" });
    const icones = [...Object.values(ICONES), ...Object.values(ICONES_BARRE_BAS), ...Object.values(ICONES_TERRAIN)];
    expect(new Set(icones).size).toBe(icones.length);
    const touches = [...Object.values(RACCOURCIS_BARRE), ...Object.values(RACCOURCIS_BARRE_BAS), ...Object.values(RACCOURCIS_TERRAIN)];
    expect(new Set(touches).size).toBe(touches.length);
  });
});

describe("barre du bas sur téléphone (D-GD-52)", () => {
  it("chaque commande a sa propre icône et sa propre touche, distinctes de la barre d'outils", async () => {
    const { ICONES_BARRE_BAS, RACCOURCIS_BARRE_BAS } = await import("./BarreBas");
    const { ICONES, RACCOURCIS_BARRE } = await import("./BarreOutilsCarte");
    const icones = [...Object.values(ICONES_BARRE_BAS), ...Object.values(ICONES)];
    expect(new Set(icones).size).toBe(icones.length);
    const touches = [...Object.values(RACCOURCIS_BARRE_BAS), ...Object.values(RACCOURCIS_BARRE)];
    expect(new Set(touches).size).toBe(touches.length);
  });
});

describe("Emplacements Projets (27 novembre 2026)", () => {
  it("bouton de la mini-barre : sa propre icône et sa propre touche, distinctes de toutes les barres de la carte", async () => {
    const { ICONE_EMPLACEMENTS, RACCOURCI_EMPLACEMENTS, adressePlanche } = await import("./Emplacements");
    const { ICONES_BARRE_BAS, RACCOURCIS_BARRE_BAS } = await import("./BarreBas");
    const { ICONES_TERRAIN, RACCOURCIS_TERRAIN } = await import("./Terrain");
    const icones = [...Object.values(ICONES), ...Object.values(ICONES_BARRE_BAS), ...Object.values(ICONES_TERRAIN), ICONE_EMPLACEMENTS];
    expect(new Set(icones).size).toBe(icones.length);
    // Touches déjà prises sur la carte : barres, terrain, et Alt+S (plan / satellite), Alt+Z (zone), Alt+T (thèmes), Alt+P (fiche).
    const prises = [...Object.values(RACCOURCIS_BARRE), ...Object.values(RACCOURCIS_BARRE_BAS), ...Object.values(RACCOURCIS_TERRAIN), "Alt+S", "Alt+Z", "Alt+T", "Alt+P"];
    expect(prises).not.toContain(RACCOURCI_EMPLACEMENTS);
    expect(adressePlanche("gdempl_1")).toBe("/sandbox?emplacement-geodata=gdempl_1");
  });
});

describe("Site de projet (SU-3, 5 décembre 2026)", () => {
  it("bouton de la mini-barre : sa propre icône, sa place et sa propre touche, distinctes de toutes les barres de la carte", async () => {
    const { ICONE_SITE_PRIVE, RACCOURCI_SITE_PRIVE, LIBELLE_SITE_PRIVE } = await import("./SitePrive");
    const { ICONE_EMPLACEMENTS, RACCOURCI_EMPLACEMENTS } = await import("./Emplacements");
    const { ICONES_BARRE_BAS, RACCOURCIS_BARRE_BAS } = await import("./BarreBas");
    const { ICONES_TERRAIN, RACCOURCIS_TERRAIN } = await import("./Terrain");
    const { RACCOURCIS } = await import("../raccourcis");
    const icones = [...Object.values(ICONES), ...Object.values(ICONES_BARRE_BAS), ...Object.values(ICONES_TERRAIN), ICONE_EMPLACEMENTS, ICONE_SITE_PRIVE];
    expect(new Set(icones).size).toBe(icones.length);
    const prises = [...Object.values(RACCOURCIS_BARRE), ...Object.values(RACCOURCIS_BARRE_BAS), ...Object.values(RACCOURCIS_TERRAIN), RACCOURCI_EMPLACEMENTS, "Alt+S", "Alt+Z", "Alt+T", "Alt+P"];
    expect(prises).not.toContain(RACCOURCI_SITE_PRIVE);
    expect(RACCOURCIS.find((r) => r.commande === "site-prive")).toMatchObject({ touche: RACCOURCI_SITE_PRIVE, libelle: LIBELLE_SITE_PRIVE });
    const { readFileSync } = await import("node:fs");
    const barre = readFileSync(new URL("./BarreRecherche.tsx", import.meta.url), "utf8");
    expect(barre).toContain("aria-keyshortcuts={RACCOURCI_SITE_PRIVE}");
    expect(barre).toContain("<Picto d={ICONE_SITE_PRIVE} />");
  });
});

describe("Champs et récits (SU-6c, 6 décembre 2026)", () => {
  it("bouton de la mini-barre : sa propre icône et sa propre touche (règle d'or), distinctes de toutes les barres de la carte", async () => {
    const { ICONE_CHAMPS, RACCOURCI_CHAMPS, LIBELLE_CHAMPS } = await import("./Champs");
    const { ICONE_SITE_PRIVE } = await import("./SitePrive");
    const { ICONE_EMPLACEMENTS } = await import("./Emplacements");
    const { ICONES_BARRE_BAS } = await import("./BarreBas");
    const { ICONES_TERRAIN } = await import("./Terrain");
    const { RACCOURCIS } = await import("../raccourcis");
    const icones = [...Object.values(ICONES), ...Object.values(ICONES_BARRE_BAS), ...Object.values(ICONES_TERRAIN), ICONE_EMPLACEMENTS, ICONE_SITE_PRIVE, ICONE_CHAMPS];
    expect(new Set(icones).size).toBe(icones.length);
    expect(RACCOURCIS.filter((r) => r.touche === RACCOURCI_CHAMPS)).toEqual([expect.objectContaining({ commande: "champs", libelle: LIBELLE_CHAMPS })]);
    const { readFileSync } = await import("node:fs");
    const barre = readFileSync(new URL("./BarreRecherche.tsx", import.meta.url), "utf8");
    expect(barre).toContain("aria-keyshortcuts={RACCOURCI_CHAMPS}");
    expect(barre).toContain("<Picto d={ICONE_CHAMPS} />");
  });
});

describe("colonne à plat (28 novembre 2026, D3 et D4 du lot P5 retirées)", () => {
  it("chaque outil de la colonne a son icône propre", () => {
    const icones = Object.values(ICONES);
    expect(new Set(icones).size).toBe(icones.length);
  });
  it("plus de groupe à divulgation : ni icônes de groupe, ni lettres d'accès, ni placement de panneau exportés", async () => {
    const m = (await import("./BarreOutilsCarte")) as Record<string, unknown>;
    expect(Object.keys(ICONES)).not.toContain("groupeMesurer");
    expect(Object.keys(ICONES)).not.toContain("groupeAffichage");
    expect(m["LETTRES_GROUPES"]).toBeUndefined();
    expect(m["placementPanneauGroupe"]).toBeUndefined();
    expect(Object.values(RACCOURCIS_BARRE)).not.toContain("Alt+N");
    const { "vue-3d": vue3D, ...autresOutils } = RACCOURCIS_BARRE;
    expect(Object.values(autresOutils)).not.toContain("Alt+A");
    expect(vue3D).toBe("Alt+A");
  });
});
