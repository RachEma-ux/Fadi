/**
 * Registre unique du Sandbox (lots 2 à 4) : entrées du catalogue de référence (52 outils, 20 commandes, 13 panneaux),
 * chacune avec identifiant, pictogramme, famille, raccourci, emplacement et disponibilité ; outils dérivés du catalogue
 * relevé sans copie ; raccourcis uniques là où ils existent ; aucun raccourci de panneau.
 */
import { describe, expect, it } from "vitest";
import { OUTILS, normaliserRaccourci } from "./catalogue-outils.js";
import { extensionDe } from "./extensions-sandbox.js";
import { BARRE_GAUCHE_SANDBOX, PICTOGRAMMES_PARTAGES, RACCOURCI_RECHERCHE, RACCOURCIS_HARMONISES, RACCOURCIS_NAVIGATEUR, REGISTRE_SANDBOX, RACCOURCIS_FADI_OUTILS, clePictogramme, entreeCommande, entreeOutil, entreePanneau, entreeSandbox, entreesSandbox } from "./registre-sandbox.js";

const catalogue = REGISTRE_SANDBOX.filter((e) => !e.horsCatalogue);

describe("registre du Sandbox — contenu", () => {
  it("A13 · réserve Maj+J dans Matières et rendu et un pictogramme Tabler propre", () => {
    const profils = entreeCommande("profils-rendu");
    expect(profils.raccourci).toBe("Ctrl+Maj+Espace, Maj+M, Maj+J");
    expect(profils.emplacement).toBe("outils");
    expect(clePictogramme(profils.pictogramme)).toBe("tabler:filters");
    expect(extensionDe("commande", profils.id)?.id).toBe("profils-rendu");
  });

  it("121 entrées du catalogue : 87 outils (Mur, Baie, Dalle, Toiture, Escalier, Réserve et Calage compris, cas 4 ; Lire la pente, Rendre coplanaire, Étirer, Copier le long d'un chemin, Projeter sur une face, Déformer et Plier, F02 ; Courbe de Bézier, Courbe par points et Modifier la courbe, F03 ; Garde-corps, Rampe, Menuiserie, Sol et plinthes et Profil le long d'un chemin, F07 ; Panneau, Caisson, Boîte en caisson et Assemblage bois, F08 ; Pinceau de propriétés, F16 ; Poser un appareil électrique et Tracer les câbles et Panneaux solaires, Tracer un conduit, F21), 21 commandes (Remonter, F05.2, compris), 13 panneaux (la sous-liste « Objets et vue » a disparu, lot 4)", () => {
    expect(catalogue).toHaveLength(121);
    expect(catalogue.filter((e) => e.nature === "outil")).toHaveLength(87);
    expect(catalogue.filter((e) => e.nature === "commande")).toHaveLength(21);
    expect(catalogue.filter((e) => e.nature === "panneau")).toHaveLength(13);
    expect(entreeSandbox("panneau", "objets")).toBeUndefined();
    expect(entreeOutil("caisson").raccourci).toBe("Ctrl+Maj+Espace, Maj+B, 3");
    expect(entreeOutil("boite-en-caisson").raccourci).toBe("Ctrl+Maj+Espace, Maj+B, 4");
    expect(extensionDe("outil", "caisson")?.id).toBe("bois");
    expect(extensionDe("outil", "boite-en-caisson")?.id).toBe("bois");
    expect(entreeOutil("facades-tiroirs").raccourci).toBe("Ctrl+Maj+Espace, Maj+B, 5");
    expect(entreeOutil("lineaire-niche").raccourci).toBe("Ctrl+Maj+Espace, Maj+B, 6");
    expect(extensionDe("outil", "facades-tiroirs")?.id).toBe("bois");
    expect(extensionDe("outil", "lineaire-niche")?.id).toBe("bois");
    expect(entreeOutil("charpente-bois").raccourci).toBe("Ctrl+Maj+Espace, Maj+B, 8");
    expect(extensionDe("outil", "charpente-bois")?.id).toBe("bois");
    expect(entreeOutil("quincaillerie-percages").raccourci).toBe("Ctrl+Maj+Espace, Maj+B, 7");
    expect(entreeOutil("assemblage-bois").raccourci).toBe("Ctrl+Maj+Espace, Maj+B, 9");
    expect(entreeCommande("plan-atelier-bois").raccourci).toBe("Ctrl+Maj+Espace, Maj+S, J");
    expect(entreeCommande("liste-commande-bois").raccourci).toBe("Ctrl+Maj+Espace, Maj+S, Maj+J");
  });

  it("hors catalogue : seulement zoom + / − ; la commande Diviser, doublon de l'outil, a disparu (lot 6)", () => {
    // Hors catalogue : zoom + / − (lot 4) et les commandes de la barre « Axes et repères » (chantier Axes, AX-2).
    expect(REGISTRE_SANDBOX.filter((e) => e.horsCatalogue && e.famille !== "repere" && e.famille !== "metre" && e.id !== "metres" && e.id !== "metre-classe" && e.id !== "chiffrage" && e.id !== "garde-corps" && e.id !== "rampe" && e.id !== "menuiserie" && e.id !== "sol-plinthes" && e.id !== "profil-chemin" && e.famille !== "volume-compose" && e.famille !== "niveau" && e.famille !== "local" && e.famille !== "mur" && e.famille !== "plan" && e.famille !== "feuille" && e.famille !== "accrochage" && e.famille !== "reserve" && e.famille !== "fond" && e.famille !== "reference" && e.famille !== "pdf" && e.famille !== "dxf" && e.famille !== "travaux" && e.famille !== "enveloppe" && e.famille !== "consultation" && e.famille !== "balise" && e.famille !== "scene" && e.famille !== "gabarit" && e.famille !== "echange" && e.id !== "terrain-site" && e.id !== "altitude-terrain" && e.id !== "grille-cotes-terrain" && e.id !== "inserer-position" && e.id !== "limite-coordonnees" && e.id !== "parcelle-fadi" && e.id !== "fusionner-leve" && e.id !== "contexte-emplacement" && e.id !== "reperes" && e.id !== "niveaux" && e.id !== "locaux" && e.id !== "plan-vectoriel" && e.id !== "feuilles" && e.id !== "reserves" && e.id !== "fonds" && e.id !== "references" && e.id !== "pdf-recu" && e.id !== "feuilles-dxf" && e.id !== "statut-travaux" && e.famille !== "numerotation" && e.id !== "numerotation" && e.id !== "enveloppe" && e.id !== "consultations" && e.famille !== "version" && e.famille !== "modelisation" && e.famille !== "ifc" && e.id !== "ifc-structure" && e.id !== "import-ifc" && e.famille !== "fabricant" && e.id !== "import-fabricant" && e.famille !== "kml" && e.id !== "import-kml" && e.famille !== "redressement" && e.id !== "redressement" && e.famille !== "visionneuse" && e.id !== "visionneuse" && e.famille !== "plan-de-vol" && e.id !== "plan-de-vol" && e.famille !== "lot" && e.id !== "lot-echange" && e.famille !== "nuage" && e.id !== "nuage" && e.famille !== "telemetre" && e.id !== "telemetre" && e.id !== "variantes" && e.famille !== "bibliotheque" && e.id !== "bibliotheque" && e.famille !== "elevation" && e.id !== "elevations" && e.famille !== "matiere" && e.famille !== "session" && e.id !== "session-dessin" && e.famille !== "type-mur" && e.famille !== "menuiserie" && e.id !== "types-murs" && e.id !== "menuiseries" && e.famille !== "edition-mur" && e.id !== "scinder-mur" && e.id !== "joindre-murs" && e.famille !== "scene-presentation" && e.famille !== "lecteur" && e.id !== "scene-presentation" && e.famille !== "agent" && e.id !== "agents" && e.id !== "propositions" && e.famille !== "historique" && e.famille !== "reservation" && e.famille !== "reduction-maillage" && e.id !== "reduire-maillage" && e.famille !== "volume-batiment" && e.id !== "volume-batiment" && e.famille !== "murs-scan" && e.id !== "murs-scan" && e.famille !== "conge" && e.id !== "conge" && e.famille !== "publication" && e.id !== "publication" && e.famille !== "productivite" && e.id !== "filtrer-selection" && e.id !== "course-solaire" && e.famille !== "reseau" && e.id !== "reseaux-electriques" && e.id !== "etude-solaire" && e.id !== "exporter-serie-soleil" && e.id !== "diagramme-solaire-3d" && e.id !== "poser-diagramme-solaire" && e.id !== "heures-ensoleillement" && e.id !== "exporter-ensoleillement-csv" && e.id !== "capturer-ombre" && e.id !== "capturer-serie-ombres" && e.id !== "ombres-cumulees" && e.id !== "ombre-voisins" && e.id !== "irradiation" && e.id !== "lire-fichier-meteo" && e.id !== "exporter-irradiation-csv" && e.id !== "boucle-faces" && e.id !== "jeu-voisins" && e.id !== "reinitialiser-echelle" && e.id !== "reinitialiser-inclinaison" && extensionDe(e.nature, e.id) === undefined).map((e) => `${e.nature}:${e.id}`)).toEqual(["commande:zoom-plus", "commande:zoom-moins"]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "volume-compose").map((e) => [e.id, e.horsCatalogue, e.emplacement, e.raccourci])).toEqual([
      ["finaliser-volume", true, "outils", "Ctrl+Maj+Espace, Maj+Q, F"],
      ["changer-operation-volume", true, "outils", "Ctrl+Maj+Espace, Maj+Q, Maj+O"],
      ["activer-operation-volume", true, "outils", "Ctrl+Maj+Espace, Maj+Q, Maj+A"],
      ["monter-operation-volume", true, "outils", "Ctrl+Maj+Espace, Maj+Q, Maj+H"],
      ["descendre-operation-volume", true, "outils", "Ctrl+Maj+Espace, Maj+Q, Maj+B"],
      ["annuler-recalcul-volume", true, "outils", "Ctrl+Maj+Espace, Maj+Q, Maj+C"],
      ["voir-aretes-volume", true, "outils", "Ctrl+Maj+Espace, Maj+Q, X"],
      ["defaut-volume-precedent", true, "outils", "Ctrl+Maj+Espace, Maj+Q, Maj+P"],
      ["defaut-volume-suivant", true, "outils", "Ctrl+Maj+Espace, Maj+Q, Maj+S"],
    ]);
    expect(entreeCommande("metres")).toMatchObject({ famille: "metre", horsCatalogue: true, emplacement: "outils", raccourci: "Ctrl+Maj+Espace, Maj+B, Z" });
    expect(entreePanneau("metres")).toMatchObject({ horsCatalogue: true, emplacement: "colonne" });
    expect(entreeCommande("metre-classe")).toMatchObject({
      famille: "metre", horsCatalogue: true, emplacement: "outils", raccourci: "Ctrl+Maj+Espace, Maj+B, Maj+5",
    });
    expect(REGISTRE_SANDBOX.filter(e => e.raccourci && normaliserRaccourci(e.raccourci) === normaliserRaccourci("Ctrl+Maj+Espace, Maj+B, Maj+5")).map(e => e.id))
      .toEqual(["metre-classe"]);

    // Famille F05, lot 4 : deux commandes contextuelles, pas d'entrée rétroactive dans le catalogue historique.
    expect(entreeCommande("jeu-voisins")).toMatchObject({ famille:"objet", horsCatalogue:true, raccourci:"Ctrl+Maj+Espace, Maj+Q, Z" });
    expect(entreeCommande("boucle-faces")).toMatchObject({ famille:"objet", horsCatalogue:true, raccourci:"Ctrl+Maj+Espace, Maj+Q, O" });
    expect(entreeCommande("reinitialiser-echelle")).toMatchObject({ famille:"objet", horsCatalogue:true, raccourci:"Ctrl+Maj+Espace, Maj+Q, G" });
    expect(entreeCommande("reinitialiser-inclinaison")).toMatchObject({ famille:"objet", horsCatalogue:true, raccourci:"Ctrl+Maj+Espace, Maj+Q, H" });
    // Famille F05, lot 1 (point 37) : Filtrer la sélection, hors des 86 entrées, porte « Modification » (Maj+Q), touche N.
    expect(REGISTRE_SANDBOX.filter((e) => e.id === "filtrer-selection").map((e) => [e.famille, e.horsCatalogue, e.emplacement, e.raccourci])).toEqual([["objet", true, "actions", "Ctrl+Maj+Espace, Maj+Q, N"]]);
    // Extension « Contrôle et nettoyage » : ses entrées sont hors catalogue, dans la barre de son panneau.
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "controle").map((e) => [e.id, e.horsCatalogue, e.emplacement])).toEqual(["controler", "nettoyer", "defaut-precedent", "defaut-suivant", "corriger-defaut", "preparer-fond-dao", "designer-cote-fond-dao", "controle-impression-3d", "reparer-solide", "objets-lourds", "verifier-exigences-bim", "fusionner-volumes", "pieces-permis"].map((id) => [id, true, "panneau-controle"]));
    expect(entreePanneau("controle").horsCatalogue).toBe(true);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "dynamique").map((e) => [e.id, e.horsCatalogue, e.emplacement])).toEqual([["disperser-faces", true, "panneau-dynamique"], ["varier-hasard", true, "panneau-dynamique"], ["ajuster-face-dynamique", true, "panneau-dynamique"], ["varier-loi", true, "panneau-dynamique"], ["composant-dynamique", true, "panneau-dynamique"], ["redessiner-composant", true, "panneau-dynamique"]]);
    expect(entreePanneau("dynamique").horsCatalogue).toBe(true);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "emplacement").map((e) => [e.id, e.horsCatalogue, e.emplacement])).toEqual([["emplacement", true, "panneau-emplacement"], ["nord-arete", true, "panneau-emplacement"], ["afficher-nord", true, "panneau-emplacement"], ["point-de-base", true, "panneau-emplacement"], ["course-solaire", true, "panneau-ombres"], ["etude-solaire", true, "panneau-ombres"], ["exporter-serie-soleil", true, "panneau-scenes"], ["diagramme-solaire-3d", true, "panneau-ombres"], ["poser-diagramme-solaire", true, "panneau-ombres"], ["heures-ensoleillement", true, "panneau-ombres"], ["exporter-ensoleillement-csv", true, "panneau-ombres"], ["capturer-ombre", true, "panneau-ombres"], ["capturer-serie-ombres", true, "panneau-ombres"], ["ombres-cumulees", true, "panneau-ombres"], ["ombre-voisins", true, "panneau-ombres"], ["irradiation", true, "panneau-ombres"], ["lire-fichier-meteo", true, "panneau-ombres"], ["exporter-irradiation-csv", true, "panneau-ombres"], ["terrain-site", true, "outils"], ["altitude-terrain", true, "outils"], ["grille-cotes-terrain", true, "outils"], ["inserer-position", true, "outils"], ["limite-coordonnees", true, "outils"], ["parcelle-fadi", true, "outils"], ["fusionner-leve", true, "outils"], ["contexte-emplacement", true, "outils"]]);
    expect(entreePanneau("emplacement").horsCatalogue).toBe(true);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "scripts").map((e) => [e.id, e.horsCatalogue, e.emplacement])).toEqual([["scripts", true, "panneau-scripts"], ["executer-script", true, "panneau-scripts"]]);
    expect(entreePanneau("scripts").horsCatalogue).toBe(true);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "numerotation").map((e) => [e.id, e.horsCatalogue, e.emplacement])).toEqual([["numerotation", true, "panneau-numerotation"], ["numeroter-serie", true, "panneau-numerotation"]]);
    expect(entreePanneau("reperes").horsCatalogue).toBe(true);
    // Cas 2, lot 2 : accrochage et saisie, panneaux contextuels ouverts par leur commande (aucun panneau de colonne ajouté).
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "accrochage").map((e) => [e.id, e.raccourci, e.emplacement])).toEqual([
      ["accrochage", "Alt+F8", "panneau-accrochage"], ["forcer-sommet", "Alt+1", "panneau-accrochage"], ["forcer-milieu", "Alt+2", "panneau-accrochage"], ["forcer-intersection", "Alt+3", "panneau-accrochage"],
      ["forcer-quadrant", "Alt+4", "panneau-accrochage"], ["forcer-axe", "Alt+5", "panneau-accrochage"], ["forcer-guide", "Alt+6", "panneau-accrochage"],
      ["metre-mesure", "Alt+F9", "panneau-metre"], ["guide-reseau", "Alt+F10", "panneau-metre"], ["repartir", "Alt+F11", "panneau-metre"], ["remettre-echelle", "Alt+F12", "panneau-info-entite"],
    ]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "accrochage").every((e) => e.horsCatalogue)).toBe(true);
    // Cas 2, lot 4 : balises, scènes, plans de coupe et gabarit d'agence, hors catalogue, Ctrl + Alt + Maj + F1 à F12.
    expect(REGISTRE_SANDBOX.filter((e) => ["balise", "scene", "gabarit"].includes(e.famille)).map((e) => [e.id, e.raccourci, e.emplacement, e.horsCatalogue])).toEqual([
      ["verrouiller-balise", "Ctrl+Maj+1", "panneau-balises", true], ["balises-phase", "Ctrl+Maj+2", "panneau-balises", true], ["classer-selection", "Ctrl+Maj+3", "panneau-balises", true], ["vue-etat", "Ctrl+Maj+4", "panneau-balises", true],
      ["scenes-types", "Ctrl+Maj+5", "panneau-scenes", true], ["avancer-coupe", "Ctrl+Maj+6", "panneau-info-entite", true], ["reculer-coupe", "Ctrl+Maj+7", "panneau-info-entite", true], ["scene-face-coupe", "Ctrl+Maj+8", "panneau-info-entite", true], ["creer-faces-coupe", "Ctrl+Maj+Espace, Maj+S, C", "panneau-info-entite", true], ["actualiser-faces-coupe", "Ctrl+Maj+Espace, Maj+S, A", "panneau-info-entite", true], ["grille-niveaux-faces-coupe", "Ctrl+Maj+Espace, Maj+S, N", "panneau-info-entite", true], ["renommer-scene", "Ctrl+Maj+Espace, Maj+M, R", "panneau-scenes", true], ["dupliquer-scene", "Ctrl+Maj+Espace, Maj+M, D", "panneau-scenes", true], ["dossier-scenes", "Ctrl+Maj+Espace, Maj+M, O", "panneau-scenes", true], ["visite-virtuelle", "Ctrl+Maj+Espace, Maj+M, Maj+Z", "outils", true], ["exporter-images-scenes", "Ctrl+Maj+Espace, Maj+M, V", "panneau-scenes", true], ["recalculer-vignettes-scenes", "Ctrl+Maj+Espace, Maj+M, Maj+V", "panneau-scenes", true],
      ["gabarit", "Ctrl+Maj+9", "panneau-gabarit", true], ["importer-gabarit", "Ctrl+Maj+0", "panneau-gabarit", true], ["enregistrer-gabarit", "Alt+7", "panneau-gabarit", true], ["creer-planche-gabarit", "Alt+8", "panneau-gabarit", true],
    ]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "niveau").map((e) => [e.id, e.horsCatalogue, e.emplacement])).toEqual([["niveaux", true, "panneau-niveaux"], ["ajouter-niveau", true, "panneau-niveaux"], ["travailler-niveau", true, "panneau-niveaux"], ["rattacher-niveau", true, "panneau-niveaux"], ["supprimer-niveau", true, "panneau-niveaux"], ["etage", true, "outils"], ["repeter-etage", true, "panneau-niveaux"], ["retablir-exceptions", true, "panneau-niveaux"], ["detacher-etage", true, "panneau-niveaux"], ["altitude-variable", true, "panneau-niveaux"], ["variantes", true, "outils"], ["recopier-variante", true, "panneau-variantes"], ["nouvelle-variante", true, "panneau-variantes"], ["comparer-variantes", true, "panneau-variantes"], ["retenir-variante", true, "panneau-variantes"], ["supprimer-variante", true, "panneau-variantes"]]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "local").map((e) => [e.id, e.horsCatalogue, e.emplacement])).toEqual([["locaux", true, "panneau-locaux"], ["creer-local", true, "panneau-locaux"], ["supprimer-local", true, "panneau-locaux"], ["zones-thermiques", true, "panneau-locaux"], ["exporter-energie", true, "panneau-locaux"], ["surfaces-regles", true, "panneau-locaux"], ["unite-de-vie", true, "panneau-locaux"], ["cheminement-accessible", true, "panneau-locaux"], ["hauteurs-libres", true, "panneau-locaux"], ["fiche-programme", true, "panneau-locaux"], ["confronter-surfaces", true, "panneau-locaux"], ["plan-surfaces", true, "panneau-locaux"], ["attestation-surfaces", true, "panneau-locaux"]]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "echange").map((e) => [e.id, e.raccourci, e.emplacement, e.horsCatalogue])).toEqual([
      ["exporter-gltf", "Ctrl+Maj+Espace, Maj+I, B", "outils", true],
      // F15, lot 1 : ouvrir un fichier SVG avec ses groupes, famille Échanges du menu par familles.
      ["importer-svg", "Ctrl+Maj+Espace, Maj+I, S", "outils", true],
      ["remarques-bcf", "Ctrl+Maj+Espace, Maj+I, Maj+B", "panneau-lot-echange", true],
      ["diffuser-paquet", "Ctrl+Maj+Espace, Maj+I, M", "panneau-lot-echange", true],
      ["natif-image", "Alt+F1", "panneau-natif-image", true],
    ]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "plan").map((e) => [e.id, e.raccourci])).toEqual([["plan-vectoriel", "Ctrl+F7"], ["exporter-plan-svg", "Ctrl+F8"], ["exporter-facades-communes", "Ctrl+Maj+Espace, Maj+S, F"], ["poser-facades-feuille", "Ctrl+Maj+Espace, Maj+S, Maj+F"], ["rafraichir-plan", "Ctrl+F1"], ["motifs-hachure", "Ctrl+F9"], ["nouveau-motif", "Ctrl+F10"], ["importer-motif", "Ctrl+F11"], ["supprimer-motif", "Ctrl+F12"]]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "feuille").map((e) => [e.id, e.raccourci])).toEqual([["feuilles", "Ctrl+Alt+Maj+1"],
      ["fiche-objet", "Ctrl+Maj+Espace, Maj+S, I"], ["habiller-feuille", "Ctrl+Maj+Espace, Maj+S, H"], ["nouvelle-feuille", "Ctrl+Alt+Maj+2"], ["supprimer-feuille", "Ctrl+Alt+Maj+3"], ["ajouter-fenetre", "Ctrl+Alt+Maj+4"], ["supprimer-fenetre", "Ctrl+Alt+Maj+5"], ["exporter-feuille-pdf", "Ctrl+Alt+Maj+6"], ["exporter-jeu-pdf", "Ctrl+Alt+Maj+7"], ["exporter-feuille-svg", "Ctrl+Maj+Espace, Maj+M, X"], ["exporter-feuille-html", "Ctrl+Maj+Espace, Maj+M, H"], ["controler-lisibilite", "Ctrl+Maj+Espace, Maj+M, T"], ["imprimer-feuille", "Ctrl+Maj+Espace, Maj+M, K"], ["echelle-vraie", "Ctrl+Maj+Espace, Maj+M, W"], ["proposer-echelle-format", "Ctrl+Maj+Espace, Maj+M, Maj+E"], ["lier-fenetres", "Ctrl+Maj+Espace, Maj+M, Maj+A"], ["extraire-detail", "Ctrl+Maj+Espace, Maj+M, C"], ["profil-en-long", "Ctrl+Maj+Espace, Maj+M, N"], ["coter-fenetre", "Ctrl+Maj+Espace, Maj+M, Maj+D"], ["coter-niveaux", "Ctrl+Maj+Espace, Maj+M, Q"], ["cote-controle", "Ctrl+Maj+Espace, Maj+M, Maj+K"], ["points-coordonnes", "Ctrl+Maj+Espace, Maj+M, Y"], ["noter-objet", "Ctrl+Maj+Espace, Maj+M, Z"], ["surface-hachuree", "Ctrl+Maj+Espace, Maj+M, Maj+H"], ["poser-symbole", "Ctrl+Maj+Espace, Maj+M, Maj+S"], ["installer-trio", "Ctrl+Maj+Espace, Maj+M, I"], ["preparer-jeu-trio", "Ctrl+Maj+Espace, Maj+M, P"]]);
    expect(entreePanneau("niveaux").horsCatalogue).toBe(true);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "repere").every((e) => e.horsCatalogue && e.emplacement === "barre-reperes")).toBe(true);
    expect(entreeSandbox("commande", "diviser")).toBeUndefined();
    expect(entreeOutil("diviser").horsCatalogue).toBeUndefined();
    expect(entreeOutil("diviser").raccourci).toBe("Maj+D");
  });

  it("lot 6 : raccourcis harmonisés avec SketchUp (Zoom étendu Maj+Z, recherche Maj+S), sans doublon", () => {
    expect(entreeOutil("zoom-etendu").raccourci).toBe("Maj+Z");
    expect(entreeOutil("texte-3d").raccourci).toBe("Alt+Maj+Z");
    expect(entreeCommande("exporter-debit").raccourci).toBe("Alt+Maj+X");
    expect(entreeCommande("zoom-plus").raccourci).toBe("F8");
    // Aucune entrée ne prend une combinaison que le navigateur se réserve (revue Codex : Ctrl+Maj+E est à Firefox).
    const reserves = new Set(RACCOURCIS_NAVIGATEUR.map(normaliserRaccourci));
    for (const e of REGISTRE_SANDBOX.filter((x) => x.raccourci !== null)) expect(reserves.has(normaliserRaccourci(e.raccourci!)), `${e.nature}:${e.id} : ${e.raccourci}`).toBe(false);
    expect(reserves.has(normaliserRaccourci(RACCOURCI_RECHERCHE))).toBe(false);
    expect(entreeOutil("soustraction").raccourci).toBe("Alt+Maj+D");
    expect(RACCOURCI_RECHERCHE).toBe("Maj+S");
    // La recherche n'est pas une entrée : aucun outil ni aucune commande ne prend son raccourci.
    const pris = REGISTRE_SANDBOX.filter((e) => e.raccourci !== null).map((e) => normaliserRaccourci(e.raccourci!));
    expect(pris).not.toContain(normaliserRaccourci(RACCOURCI_RECHERCHE));
    // Une harmonisation ne vise qu'un outil du catalogue, et change bien son raccourci relevé.
    for (const [id, r] of Object.entries(RACCOURCIS_HARMONISES)) expect(OUTILS.find((o) => o.id === id)?.raccourci, id).not.toBe(r);
  });

  it("identifiant unique par nature ; chaque entrée a un pictogramme, une famille, un emplacement et une disponibilité", () => {
    const cles = REGISTRE_SANDBOX.map((e) => `${e.nature}:${e.id}`);
    expect(new Set(cles).size).toBe(cles.length);
    for (const e of REGISTRE_SANDBOX) {
      expect(e.pictogramme.nom, e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(e.famille, e.id).toBeTruthy();
      expect(e.emplacement, e.id).toBeTruthy();
      expect(e.disponibilite, e.id).toBe("livree");
    }
  });

  it("outils : dérivés du catalogue relevé (ordre, famille), raccourci harmonisé, sinon relevé, sinon couche Fadi ; emplacement Sandbox", () => {
    expect(entreesSandbox("outil").map((e) => e.id)).toEqual(OUTILS.map((o) => o.id));
    for (const o of OUTILS) {
      const e = entreeOutil(o.id);
      expect(e.famille, o.id).toBe(o.famille);
      // Lot 4 : la barre gauche est celle du Sandbox ; hors d'elle, un outil va à la grille (le clic droit reste).
      const attendu = BARRE_GAUCHE_SANDBOX.includes(o.id) ? "barre" : o.emplacement === "barre" ? "grille" : o.emplacement;
      expect(e.emplacement, o.id).toBe(attendu);
      expect(e.raccourci, o.id).toBe(RACCOURCIS_HARMONISES[o.id] ?? o.raccourci ?? RACCOURCIS_FADI_OUTILS[o.id]);
    }
    // La couche Fadi ne couvre que des outils sans raccourci relevé, et tous ceux-là.
    for (const id of Object.keys(RACCOURCIS_FADI_OUTILS)) expect(OUTILS.find((o) => o.id === id)?.raccourci, id).toBeNull();
    for (const o of OUTILS.filter((x) => x.raccourci === null)) expect(RACCOURCIS_FADI_OUTILS[o.id], o.id).toBeDefined();
  });

  it("chantier Axes (AX-D6) : Alt + Maj + chiffre et F4 pour la barre « Axes et repères » ; Placer reste l'outil Axes (Maj + Y)", () => {
    expect(entreeOutil("axes").raccourci).toBe("Maj+Y");
    const r = entreesSandbox("commande").filter((e) => e.famille === "repere").map((e) => e.raccourci);
    expect(r).toEqual(["Alt+Maj+1", "Alt+Maj+2", "Alt+Maj+3", "Alt+Maj+4", "Alt+Maj+5", "Alt+Maj+6", "Alt+Maj+7", "Alt+Maj+8", "F4", "Alt+Maj+9", "Alt+Maj+0", "Maj+F4"]);
  });

  it("raccourcis : les 52 outils et les 20 commandes en ont un, unique ; les 13 panneaux n'en ont pas", () => {
    const avec = REGISTRE_SANDBOX.filter((e) => e.nature !== "panneau");
    for (const e of avec) expect(e.raccourci, `${e.nature}:${e.id}`).not.toBeNull();
    const vus = new Map<string, string>();
    for (const e of avec) {
      const r = normaliserRaccourci(e.raccourci!);
      expect(vus.get(r), `${e.nature}:${e.id} et ${vus.get(r)} : ${e.raccourci}`).toBeUndefined();
      vus.set(r, `${e.nature}:${e.id}`);
    }
    for (const e of entreesSandbox("panneau")) expect(e.raccourci, e.id).toBeNull();
  });

  it("panneaux : chacun à un clic dans la colonne de droite, Info modèle en bas (lot 4)", () => {
    expect(entreesSandbox("panneau").filter((e) => e.emplacement === "colonne").map((e) => e.id)).toEqual([
      "instructeur", "info-entite", "materiaux", "composants", "styles", "balises", "scenes", "ombres", "affichage", "adoucir", "navigateur", "debit", "reperes", "controle", "dynamique", "emplacement", "niveaux", "locaux", "metres", "metre-classe", "chiffrage", "plan-vectoriel", "scripts", "numerotation",
    ]);
    expect(entreesSandbox("panneau").filter((e) => e.emplacement === "colonne-bas").map((e) => e.id)).toEqual(["info-modele"]);
    // Feuilles (cas 4, étape 6) : hors de la colonne, ouvert depuis le panneau Plan vectoriel.
    expect(entreesSandbox("panneau").filter((e) => e.emplacement === "panneau-plan-vectoriel").map((e) => e.id)).toEqual(["feuilles"]);
  });

  it("barre gauche par défaut : les seize outils essentiels, dans l'ordre de SketchUp (lot 4)", () => {
    expect([...BARRE_GAUCHE_SANDBOX]).toEqual([
      "selection", "gomme", "ligne", "arc", "rectangle", "pousser-tirer", "decalage", "deplacer", "faire-pivoter", "echelle",
      "metre", "peinture", "orbite", "panoramique", "zoom", "zoom-etendu",
    ]);
    for (const id of BARRE_GAUCHE_SANDBOX) expect(entreeOutil(id).emplacement, id).toBe("barre");
    expect(new Set(BARRE_GAUCHE_SANDBOX)).toEqual(new Set(entreesSandbox("outil").filter((e) => e.emplacement === "barre").map((e) => e.id)));
  });

  it("recherche par nature : une entrée absente vaut undefined, et l'accès exigé lève une erreur", () => {
    expect(entreeSandbox("panneau", "inexistant")).toBeUndefined();
    expect(() => entreeCommande("inexistante")).toThrow(/absent/);
    expect(clePictogramme(entreePanneau("debit").pictogramme)).toBe(clePictogramme(entreeCommande("liste-debit").pictogramme));
  });

  it("règle d'or : chaque entrée a un pictogramme Tabler ou sur mesure, jamais un caractère ni du texte", () => {
    for (const e of REGISTRE_SANDBOX) {
      expect(["tabler", "fadi"], e.id).toContain(e.pictogramme.source);
      expect(e.pictogramme.nom, e.id).not.toMatch(/[^\x20-\x7e]/);
    }
  });

  it("pictogrammes uniques, sauf les trois partages déclarés (outil ou commande et le panneau qu'il ouvre)", () => {
    const cle = (e: (typeof REGISTRE_SANDBOX)[number]) => `${e.nature}:${e.id}`;
    const parPicto = new Map<string, string[]>();
    for (const e of REGISTRE_SANDBOX) parPicto.set(clePictogramme(e.pictogramme), [...(parPicto.get(clePictogramme(e.pictogramme)) ?? []), cle(e)]);
    const partages = [...parPicto.values()].filter((l) => l.length > 1).map((l) => [...l].sort().join(" + ")).sort();
    expect(partages).toEqual(PICTOGRAMMES_PARTAGES.map(([a, b]) => [a, b].sort().join(" + ")).sort());
    // Chaque partage déclaré relie un outil ou une commande à un panneau.
    for (const [a, b] of PICTOGRAMMES_PARTAGES) {
      expect(a, a).toMatch(/^(outil|commande):/);
      expect(b, b).toMatch(/^panneau:/);
    }
  });

  it("les paires du catalogue qui ne sont pas des partages reçoivent des pictogrammes distincts", () => {
    const differents = (a: string, b: string) => expect(clePictogramme(entreeSandbox(a.split(":")[0] as "outil", a.split(":")[1]!)!.pictogramme), `${a} / ${b}`).not.toBe(clePictogramme(entreeSandbox(b.split(":")[0] as "outil", b.split(":")[1]!)!.pictogramme));
    differents("outil:arc", "panneau:adoucir");
    differents("outil:regarder-autour", "panneau:styles");
    differents("commande:composant", "panneau:composants");
    differents("panneau:info-entite", "panneau:info-modele");
  });

  it("teinte par famille : dessin, modification (solides compris), mesure (annotation comprise), matériau, caméra, objets, info", () => {
    expect(entreeOutil("ligne").pictogramme.teinte).toBe("dessin");
    expect(entreeOutil("union").pictogramme.teinte).toBe("modification");
    expect(entreeOutil("cotation").pictogramme.teinte).toBe("mesure");
    expect(entreeOutil("peinture").pictogramme.teinte).toBe("materiau");
    expect(entreeOutil("orbite").pictogramme.teinte).toBe("camera");
    expect(entreeOutil("selection").pictogramme.teinte).toBe("objets");
    for (const e of entreesSandbox("commande")) expect(e.pictogramme.teinte, e.id).toBe("objets");
    for (const e of entreesSandbox("panneau")) expect(e.pictogramme.teinte, e.id).toBe("info");
  });

  it("douze dessins sur mesure validés le 20 octobre 2026, plus ceux de la barre « Axes et repères » (chantier Axes) et de la famille Modification (F02) et les familles Métrés (F11) et Assistants (F23)", () => {
    const fadi = new Set(REGISTRE_SANDBOX.filter((e) => e.pictogramme.source === "fadi" && e.famille !== "repere" && e.id !== "reperes").map((e) => e.pictogramme.nom));
    expect([...fadi].sort()).toEqual(["aligner", "allonger", "assemblage-bois", "boite-en-caisson", "caisson", "charpente-bois", "copier-chemin", "coupe-profil", "debit", "decalage", "declarer-panneau", "deformer", "eclater", "epaissir", "etirer", "facades-feuille", "facades-tiroirs", "fiche-objet", "habiller-feuille", "lineaire-niche", "lire-pente", "liste-commande-bois", "menuiserie", "metres", "onglet", "panneau", "plan-atelier-bois", "plier", "pousser", "profil-chemin", "profile", "projeter-face", "propositions", "quincaillerie-percages", "rampe", "rapporteur", "rendre-coplanaire", "sol-plinthes", "suivez"]);
    expect(entreeCommande("metres").pictogramme).toMatchObject({ source: "fadi", nom: "metres" });
    const axes = REGISTRE_SANDBOX.filter((e) => e.famille === "repere").map((e) => e.pictogramme.nom);
    expect(axes.sort()).toEqual(["axes-affichage", "origine-composant", "plan-travail", "plan-verrou", "repere-actif", "repere-aligner", "repere-enregistrer", "repere-modele", "repere-pivoter", "repere-precedent", "reperes-liste", "vue-normale"]);
  });

  it("le registre est figé", () => {
    expect(Object.isFrozen(REGISTRE_SANDBOX)).toBe(true);
    expect(Object.isFrozen(BARRE_GAUCHE_SANDBOX)).toBe(true);
    expect(Object.isFrozen(PICTOGRAMMES_PARTAGES)).toBe(true);
  });
});

it("place Blender dans Collaboration sur Maj+L, B", () => {
  const pose = entreeCommande("blender");
  expect(pose.raccourci).toBe("Ctrl+Maj+Espace, Maj+L, B");
  expect(pose.famille).toBe("agent");
});


it("rattache les trois commandes du patron à Fabrication, dans Outils et sous Échanges", () => {
  const commandes = [
    ["reunir-patron", "arrows-join-2", "U"],
    ["separer-patron", "page-break", "P"],
    ["editer-languette", "sticker-2", "F"],
  ] as const;
  for (const [id, nom, touche] of commandes) {
    expect(entreeCommande(id)).toMatchObject({
      famille: "fabrication", pictogramme: { nom }, raccourci: `Ctrl+Maj+Espace, Maj+I, ${touche}`, emplacement: "outils",
    });
    expect(extensionDe("commande", id)?.id).toBe("fabrication");
  }
});

describe("Modes de « Charger le contexte depuis l'emplacement » (T12-6, décision du coordinateur du 22.12.2026)", () => {
  it("« Jeu de contexte » est un mode de la commande existante : aucune entrée, aucun raccourci propre", () => {
    expect(REGISTRE_SANDBOX.filter((e) => /jeu[-_]?contexte|contexte[-_]?jeu/i.test(e.id)).map((e) => e.id)).toEqual([]);
    expect(REGISTRE_SANDBOX.filter((e) => e.famille === "emplacement" && e.id.startsWith("contexte")).map((e) => [e.id, e.raccourci])).toEqual([["contexte-emplacement", "Ctrl+Maj+Espace, Maj+T, Maj+W"]]);
  });
});

