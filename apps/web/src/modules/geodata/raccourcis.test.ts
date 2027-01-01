import { describe, expect, it } from "vitest";
import { actionMenuDiagramme, commandeDeTouche, MENU_DIAGRAMME, RACCOURCIS, RACCOURCIS_BARRE, RACCOURCIS_BARRE_BAS, RACCOURCIS_TERRAIN, type ContexteClavier } from "./raccourcis";

const libre: ContexteClavier = { saisie: false, dansRecherche: false, carteDisponible: true, ficheOuverte: false, dossierPret: false, niveauChoisi: false, descentePossible: false, diagrammeOuvert: false };
const alt = (key: string, code = `Key${key.toUpperCase()}`) => ({ altKey: true, key, code });

describe("table unique des raccourcis (P3)", () => {
  it("Alt+W ouvre Colorgram (Alt+B reste à Site de projet, #707) lorsque la carte est disponible et hors saisie", () => {
    expect(commandeDeTouche(alt("w"), libre)).toBe("colorgram");
    expect(commandeDeTouche(alt("w"), { ...libre, carteDisponible: false })).toBeNull();
    expect(commandeDeTouche(alt("w"), { ...libre, saisie: true })).toBeNull();
  });
  it("25 lettres Alt (vue 3D Alt+A, Découper Alt+Y, Colorgram Alt+W, Champs et récits Alt+F, export du diagramme Alt+N), deux flèches et « ? », chacune une seule fois ; tables des barres dérivées et inchangées", () => {
    const touches = RACCOURCIS.map((x) => x.touche);
    expect(new Set(touches).size).toBe(touches.length);
    expect(touches.filter((t) => /^Alt\+[A-Z]$/.test(t))).toHaveLength(25);
    expect(RACCOURCIS_BARRE).toEqual({ etiquettes: "Alt+L", "mini-carte": "Alt+M", imprimer: "Alt+I", synthese: "Alt+V", regrouper: "Alt+G", lien: "Alt+K", site: "Alt+Q", colorgram: "Alt+W", "vue-3d": "Alt+A" });
    expect(RACCOURCIS_TERRAIN).toEqual({ terrain: "Alt+H", altitude: "Alt+O", profil: "Alt+U" });
    expect(RACCOURCIS_BARRE_BAS).toEqual({ carte: "Alt+X", chercher: "Alt+R", couches: "Alt+C", enregistrer: "Alt+E" });
  });

  it("sans Alt, rien ; touche inconnue, rien ; minuscule, majuscule et code physique équivalents", () => {
    expect(commandeDeTouche({ altKey: false, key: "m", code: "KeyM" }, libre)).toBeNull();
    expect(commandeDeTouche(alt("d"), libre)).toBeNull();
    expect(commandeDeTouche(alt("m"), libre)).toBe("mini-carte");
    expect(commandeDeTouche(alt("M"), libre)).toBe("mini-carte");
    expect(commandeDeTouche({ altKey: true, key: "µ", code: "KeyM" }, libre)).toBe("mini-carte");
  });

  it("dans un champ : seules Alt+P (fiche ouverte) et Alt+R (depuis la recherche) répondent", () => {
    const saisie = { ...libre, saisie: true };
    expect(commandeDeTouche(alt("l"), saisie)).toBeNull();
    expect(commandeDeTouche(alt("r"), saisie)).toBeNull();
    expect(commandeDeTouche(alt("r"), { ...saisie, dansRecherche: true })).toBe("recherche");
    expect(commandeDeTouche(alt("p"), { ...saisie, ficheOuverte: true })).toBe("imprimer-fiche");
    expect(commandeDeTouche(alt("p"), { ...libre, dossierPret: true })).toBe("imprimer-fiche");
    expect(commandeDeTouche(alt("p"), libre)).toBeNull();
  });

  it("carte indisponible : M, I, V, G, S coupées ; les autres restent, dont O et U (saisie de coordonnées, P7)", () => {
    const sans = { ...libre, carteDisponible: false };
    for (const k of ["m", "i", "v", "g", "s"]) expect(commandeDeTouche(alt(k), sans)).toBeNull();
    for (const k of ["r", "l", "k", "x", "c", "e", "t", "z", "j", "h", "o", "u"]) expect(commandeDeTouche(alt(k), sans)).not.toBeNull();
    expect(commandeDeTouche(alt("o"), sans)).toBe("altitude");
  });

  it("colonne à plat : Alt+N (hors diagramme ouvert) ne répond plus ; « ? » ouvre l'aide hors saisie, sans Alt", () => {
    expect(commandeDeTouche(alt("n"), libre)).toBeNull();
    expect(commandeDeTouche({ altKey: false, key: "?", code: "Slash" }, libre)).toBe("aide-raccourcis");
    expect(commandeDeTouche({ altKey: false, key: "?", code: "Slash" }, { ...libre, saisie: true })).toBeNull();
    expect(RACCOURCIS.every((x) => x.libelle.length > 0)).toBe(true);
  });

  it("Alt+N exporte le diagramme (GDE-L05) seulement diagramme ouvert, hors saisie, même sans carte ; listée dans l'aide « ? »", () => {
    const ouvert = { ...libre, diagrammeOuvert: true };
    expect(commandeDeTouche(alt("n"), ouvert)).toBe("exporter-diagramme");
    expect(commandeDeTouche(alt("n"), { ...ouvert, carteDisponible: false })).toBe("exporter-diagramme");
    expect(commandeDeTouche(alt("n"), { ...ouvert, saisie: true })).toBeNull();
    expect(commandeDeTouche(alt("n"), libre)).toBeNull();
    expect(RACCOURCIS.find((x) => x.commande === "exporter-diagramme")).toMatchObject({ touche: "Alt+N", libelle: "Exporter le diagramme" });
  });

  it("Alt+F ouvre Champs et récits (SU-6c), hors saisie, même sans carte", () => {
    expect(commandeDeTouche(alt("f"), libre)).toBe("champs");
    expect(commandeDeTouche(alt("f"), { ...libre, carteDisponible: false })).toBe("champs");
    expect(commandeDeTouche(alt("f"), { ...libre, saisie: true })).toBeNull();
  });

  it("Alt+Y découpe la zone d'étude (STU-012), hors saisie, même sans carte", () => {
    expect(commandeDeTouche(alt("y"), libre)).toBe("decouper");
    expect(commandeDeTouche(alt("y"), { ...libre, carteDisponible: false })).toBe("decouper");
    expect(commandeDeTouche(alt("y"), { ...libre, saisie: true })).toBeNull();
    expect(RACCOURCIS.find((x) => x.commande === "decouper")).toMatchObject({ touche: "Alt+Y", libelle: "Découper la zone d'étude" });
  });
  it("Alt+A bascule la vue 3D (E34) lorsque la carte est disponible et hors saisie", () => {
    expect(commandeDeTouche(alt("a"), libre)).toBe("vue-3d");
    expect(commandeDeTouche(alt("a"), { ...libre, carteDisponible: false })).toBeNull();
    expect(commandeDeTouche(alt("a"), { ...libre, saisie: true })).toBeNull();
    // Alt+Y est réservé au découpage de la zone (STU-012).
    expect(RACCOURCIS.filter((x) => x.commande === "vue-3d").map((x) => x.touche)).toEqual(["Alt+A"]);
  });

  it("Alt+B ouvre le site de l'étude (SU-3), hors saisie, même sans carte", () => {
    expect(commandeDeTouche(alt("b"), libre)).toBe("site-prive");
    expect(commandeDeTouche(alt("b"), { ...libre, carteDisponible: false })).toBe("site-prive");
    expect(commandeDeTouche(alt("b"), { ...libre, saisie: true })).toBeNull();
  });

  it("flèches : Alt+↑ remonte si un niveau est choisi, Alt+↓ descend si la fiche le permet", () => {
    expect(commandeDeTouche({ altKey: true, key: "ArrowUp", code: "ArrowUp" }, libre)).toBeNull();
    expect(commandeDeTouche({ altKey: true, key: "ArrowUp", code: "ArrowUp" }, { ...libre, niveauChoisi: true })).toBe("remonter");
    expect(commandeDeTouche({ altKey: true, key: "ArrowDown", code: "ArrowDown" }, { ...libre, descentePossible: true })).toBe("descendre");
    expect(commandeDeTouche({ altKey: true, key: "ArrowDown", code: "ArrowDown" }, { ...libre, saisie: true, descentePossible: true })).toBeNull();
  });
});

describe("GDE-L11 : menu du diagramme par familles", () => {
  const touche = (key: string, options: Partial<KeyboardEvent> = {}) => ({
    key, code: "", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false, isComposing: false, ...options,
  });
  it("ouvre le menu, passe par Échanges et déclenche la commande GLB", () => {
    const espace = touche(" ", { code: "Space", ctrlKey: true, shiftKey: true });
    expect(MENU_DIAGRAMME.ouverture.raccourci).toBe("Control+Shift+Space");
    expect(MENU_DIAGRAMME.glb.pictogramme).toBeTruthy();
    expect(actionMenuDiagramme(espace, "ferme", false)).toBe("familles");
    expect(actionMenuDiagramme(touche("I", { shiftKey: true }), "familles", false)).toBe("echanges");
    expect(actionMenuDiagramme(touche("g"), "echanges", false)).toBe("exporter-glb");
    expect(actionMenuDiagramme(touche("Escape"), "echanges", false)).toBe("ferme");
  });
  it("ignore les lettres hors menu, la saisie, la composition et les répétitions", () => {
    expect(actionMenuDiagramme(touche("g"), "ferme", false)).toBeNull();
    expect(actionMenuDiagramme(touche("g"), "familles", false)).toBeNull();
    expect(actionMenuDiagramme(touche("g"), "echanges", true)).toBeNull();
    expect(actionMenuDiagramme(touche("g", { isComposing: true }), "echanges", false)).toBeNull();
    expect(actionMenuDiagramme(touche("g", { repeat: true }), "echanges", false)).toBeNull();
    expect(actionMenuDiagramme(touche(" ", { code: "Space", ctrlKey: true, shiftKey: true, altKey: true }), "ferme", false)).toBeNull();
  });
});
