import { describe, expect, it } from "vitest";
import { OUTILS, normaliserRaccourci } from "@parcours/sandbox-planche-model";
import { COMMANDES_DEUX_TEMPS, COMMANDES_TROIS_TEMPS, FAMILLES_AFFICHEES, OUTILS_TROIS_TEMPS, REGISTRE_COMMANDES, commandeDuClavier, commandeDuSecondTemps, commandeDuTroisiemeTemps, commandesDeLaFamille, estEntreeDeuxTemps, familleDeLaPorte, famillesAvec, rechercherCommandes, routeeParLeRegistre, touchesApresEntree, type EntreeRegistre } from "./registre-commandes";
import { FAMILLES_DEUX_TEMPS, secondTemps, troisTemps } from "@parcours/sandbox-planche-model";
import { pictoOutil, raccourciOutil, type Cle } from "./outils-planche";
import { COMMANDES_PATRON, disponibiliteFabrication } from "./commandes-objets";
import { clePictogramme, type Pictogramme as DescriptionPictogramme } from "@parcours/sandbox-planche-model";

/** Clé comparable d'un pictogramme (lot 3 : objets, plus des caractères). */
const k = (p: DescriptionPictogramme): string => clePictogramme(p);

/** Événement clavier d'un raccourci canonique ; `mac` : Option change le caractère (seule la touche physique dit la lettre). */
function evenement(r: string, mac = false): Cle {
  const morceaux = r.split("+");
  const touche = morceaux[morceaux.length - 1]!;
  const shiftKey = morceaux.includes("Maj");
  const altKey = morceaux.includes("Alt");
  const ctrlKey = morceaux.includes("Ctrl");
  const lettre = /^[A-Z]$/.test(touche);
  let key = touche === "Échap" ? "Escape" : touche === "Origine" ? "Home" : lettre ? (shiftKey ? touche : touche.toLowerCase()) : touche;
  if (mac && altKey && lettre) key = "∏";
  // Chiffre sous Maj (cas 2, lot 4 : Ctrl + Maj + chiffre) : la touche donne un signe (« ! » en QWERTY, « + » en QWERTZ).
  const chiffre = /^[0-9]$/.test(touche);
  if (chiffre && shiftKey) key = "!";
  return { key, code: lettre ? `Key${touche}` : chiffre ? `Digit${touche}` : undefined, ctrlKey, shiftKey, altKey };
}

describe("Registre unique des commandes (lot 9, EX-CMD-01)", () => {
  it("identifiants, icônes et raccourcis uniques ; aucun raccourci d'outil repris", () => {
    const ids = REGISTRE_COMMANDES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(REGISTRE_COMMANDES.map((c) => k(c.picto))).size).toBe(ids.length);
    const r = REGISTRE_COMMANDES.map((c) => normaliserRaccourci(c.raccourci));
    expect(new Set(r).size).toBe(r.length);
    const outils = new Set(OUTILS.map((o) => raccourciOutil(o)).filter((x): x is string => x !== null).map(normaliserRaccourci));
    for (const x of r) expect(outils.has(x), `raccourci ${x} pris par un outil`).toBe(false);
  });

  it("règle d'or (revue de #128) : aucune icône de commande ne reprend celle d'un outil", () => {
    const pictos = new Map(OUTILS.map((o) => [k(pictoOutil(o.id)), o.id] as const));
    for (const c of REGISTRE_COMMANDES) expect(pictos.get(k(c.picto)), `icône ${k(c.picto)} de « ${c.id} » prise par un outil`).toBeUndefined();
  });

  it("chaque commande routée par le registre se retrouve depuis son événement clavier, y compris sous macOS (Option)", () => {
    for (const c of REGISTRE_COMMANDES.filter((x) => routeeParLeRegistre(x) && secondTemps(x.raccourci) === null && troisTemps(x.raccourci) === null)) {
      expect(commandeDuClavier(evenement(c.raccourci))?.id, c.raccourci).toBe(c.id);
      if (c.raccourci.includes("Alt")) expect(commandeDuClavier(evenement(c.raccourci, true))?.id, `${c.raccourci} (macOS)`).toBe(c.id);
    }
    // Les commandes à touche nue ou à Échap / Origine gardent leur garde dans la Planche.
    expect(REGISTRE_COMMANDES.filter((c) => !routeeParLeRegistre(c)).map((c) => c.id).sort()).toEqual(["composant", "fermer", "fermer-tout"]);
  });

  it("raccourcis en deux temps : Ctrl+Maj+Espace est l'entrée, la seconde touche (avec ou sans Maj) résout la commande", () => {
    expect(estEntreeDeuxTemps({ key: " ", ctrlKey: true, shiftKey: true, altKey: false })).toBe(true);
    expect(estEntreeDeuxTemps({ key: " ", ctrlKey: true, shiftKey: false, altKey: false })).toBe(false);
    expect(COMMANDES_DEUX_TEMPS.length).toBeGreaterThanOrEqual(7);
    expect(COMMANDES_DEUX_TEMPS.map((c) => c.id)).toEqual(expect.arrayContaining(["versions", "poser-jalon", "consultation", "comparer", "brouillon", "fiche-projet", "appliquer-brouillon", "garder-brouillon", "abandonner-brouillon"]));
    expect(COMMANDES_DEUX_TEMPS.map((c) => c.id)).toEqual(expect.arrayContaining([
      "versions", "poser-jalon", "consultation", "comparer", "brouillon", "fiche-projet", "appliquer-brouillon", "garder-brouillon", "abandonner-brouillon",
      "extrusion-hauteur", "creer-couches", "prolonger-arete", "composants-agence", "ajuster-baie", "remplacer-occurrences",
      "soustraire-garder", "caler-deux-points", "selection-altitudes", "selection-boite", "miroir-lisible", "ecreter-enveloppe", "vue-ortho", "eclater-axonometrie", "echelle-graphique", "aire-projetee",
    ]));
    // Lot 8 : un chiffre est lu sur la touche physique (AZERTY : « & » sans Maj, « 1 » avec ; QWERTY : « ! » avec Maj).
    const AZERTY: Readonly<Record<string, string>> = { "1": "&", "2": "é", "3": '"', "4": "'", "5": "(", "6": "-", "7": "è", "8": "_", "9": "ç", "0": "à" };
    const QWERTY_MAJ: Readonly<Record<string, string>> = { "1": "!", "2": "@", "3": "#", "4": "$", "5": "%", "6": "^", "7": "&", "8": "*", "9": "(", "0": ")" };
    for (const c of COMMANDES_DEUX_TEMPS) {
      const s = secondTemps(c.raccourci)!;
      const maj = s.startsWith("Maj+");
      const touche = s.slice(maj ? 4 : 0);
      if (/^[0-9]$/.test(touche)) {
        const code = `Digit${touche}`;
        expect(commandeDuSecondTemps({ key: maj ? touche : AZERTY[touche]!, code, ctrlKey: false, shiftKey: maj, altKey: false })?.id, `${c.raccourci} (AZERTY)`).toBe(c.id);
        expect(commandeDuSecondTemps({ key: maj ? QWERTY_MAJ[touche]! : touche, code, ctrlKey: false, shiftKey: maj, altKey: false })?.id, `${c.raccourci} (QWERTY)`).toBe(c.id);
        continue;
      }
      expect(commandeDuSecondTemps({ key: maj ? touche : touche.toLowerCase(), code: `Key${touche}`, ctrlKey: false, shiftKey: maj, altKey: false })?.id, c.raccourci).toBe(c.id);
    }
    // Un vrai KeyboardEvent : ses modificateurs sont des accesseurs du prototype, perdus par un étalement.
    class Evenement {
      get key() { return "!"; }
      get code() { return "Digit1"; }
      get shiftKey() { return true; }
      get ctrlKey() { return false; }
      get altKey() { return false; }
      get metaKey() { return false; }
    }
    expect(commandeDuSecondTemps(new Evenement())?.id, "Maj+1 lu sur un événement à accesseurs").toBe("vue-ortho");
    expect(commandeDuClavier({ key: " ", ctrlKey: true, shiftKey: true, altKey: false }), "l'entrée seule n'exécute rien").toBeNull();
    expect(commandeDuSecondTemps({ key: "c", code: "KeyC", ctrlKey: false, shiftKey: false, altKey: false })?.id).toBe("charger-reference");
    expect(commandeDuSecondTemps({ key: "C", code: "KeyC", ctrlKey: false, shiftKey: true, altKey: false })?.id).toBe("recharger-reference");
    expect(commandeDuSecondTemps({ key: "v", code: "KeyV", ctrlKey: false, shiftKey: false, altKey: false })?.id).toBe("versions");
    expect(commandeDuSecondTemps({ key: "V", code: "KeyV", ctrlKey: false, shiftKey: true, altKey: false })?.id).toBe("brouillon");
  });

  it("une touche sans commande ne résout rien", () => {
    expect(commandeDuClavier({ key: "q", ctrlKey: false, shiftKey: false, altKey: true, code: "KeyQ" })).toBeNull();
    expect(commandeDuClavier({ key: "ArrowLeft", ctrlKey: false, shiftKey: false, altKey: false })).toBeNull();
  });
});

describe("Menu par familles (raccourcis en trois temps, 28 novembre 2026)", () => {
  // Commandes d'essai : les familles n'ont pas encore de commande livrée (les étapes 7d à 7f du cas 4 en ajouteront).
  const essai: EntreeRegistre[] = [
    { id: "visionneuse", famille: "objet", picto: REGISTRE_COMMANDES[0]!.picto, libelle: "planche.deux-temps.chercher", raccourci: "Ctrl+Maj+Espace, Maj+I, V" },
    { id: "nuage", famille: "objet", picto: REGISTRE_COMMANDES[0]!.picto, libelle: "planche.deux-temps.chercher", raccourci: "Ctrl+Maj+Espace, Maj+I, N" },
    { id: "mur-rideau", famille: "objet", picto: REGISTRE_COMMANDES[0]!.picto, libelle: "planche.deux-temps.chercher", raccourci: "Ctrl+Maj+Espace, Maj+B, M" },
  ];
  const noms: Record<string, string> = { visionneuse: "Visionneuse HTML hors ligne", nuage: "Tranche de nuage de points", "mur-rideau": "Mur rideau" };
  const cle = (key: string, shiftKey = false, code?: string): Cle => ({ key, shiftKey, ctrlKey: false, altKey: false, ...(code ? { code } : {}) });

  it("la porte Maj + lettre ouvre sa famille ; une lettre seule n'est pas une porte", () => {
    expect(familleDeLaPorte(cle("I", true), FAMILLES_DEUX_TEMPS)).toBe("echanges");
    expect(familleDeLaPorte(cle("b", true), FAMILLES_DEUX_TEMPS)).toBe("batiment");
    expect(familleDeLaPorte(cle("i"), FAMILLES_DEUX_TEMPS)).toBeNull();
    expect(familleDeLaPorte(cle("Q", true), FAMILLES_DEUX_TEMPS)).toBe("modification");
    expect(familleDeLaPorte(cle("Y", true), FAMILLES_DEUX_TEMPS)).toBeNull();
  });
  it("le troisième temps résout la commande de la famille ouverte seulement", () => {
    expect(commandeDuTroisiemeTemps("echanges", cle("n"), essai)?.id).toBe("nuage");
    expect(commandeDuTroisiemeTemps("echanges", cle("m"), essai)).toBeNull();
    expect(commandeDuTroisiemeTemps("batiment", cle("m"), essai)?.id).toBe("mur-rideau");
    expect(commandesDeLaFamille("echanges", essai).map((e) => e.id)).toEqual(["visionneuse", "nuage"]);
  });
  it("touches affichées après l'entrée et recherche par nom (sans casse ni accents, filtrée par la famille ouverte)", () => {
    expect(touchesApresEntree(essai[1]!)).toBe("Maj+I, N");
    expect(touchesApresEntree(COMMANDES_DEUX_TEMPS[0]!)).toBe(secondTemps(COMMANDES_DEUX_TEMPS[0]!.raccourci));
    const nom = (e: EntreeRegistre) => noms[e.id] ?? "";
    expect(rechercherCommandes("NUAGE", nom, null, essai).map((e) => e.id)).toEqual(["nuage"]);
    expect(rechercherCommandes("ri", nom, null, essai).map((e) => e.id)).toEqual(["mur-rideau"]);
    expect(rechercherCommandes("ri", nom, "echanges", essai)).toEqual([]);
    expect(rechercherCommandes("  ", nom, null, essai)).toEqual([]);
  });
  it("protocole 1.8 : une famille où seule une extension range une commande s'affiche ; sa commande se résout au troisième temps", () => {
    const ext = [{ id: "ext:coordination-structure/collisions", raccourci: "Ctrl+Maj+Espace, Maj+B, V", nom: "Collisions" }];
    const sansExt = famillesAvec([]).map((f) => f.id);
    expect(sansExt).toEqual(FAMILLES_AFFICHEES.map((f) => f.id));
    expect(famillesAvec(ext).map((f) => f.id)).toContain("batiment");
    expect(familleDeLaPorte(cle("B", true), famillesAvec(ext))).toBe("batiment");
    expect(commandeDuTroisiemeTemps("batiment", cle("v"), ext)?.nom).toBe("Collisions");
    expect(commandeDuTroisiemeTemps("echanges", cle("v"), ext)).toBeNull();
    expect(rechercherCommandes("collis", (e) => e.nom, null, ext).map((e) => e.id)).toEqual(["ext:coordination-structure/collisions"]);
  });
  it("aucune famille affichée sans commande ni outil ; les commandes en deux temps restent inchangées", () => {
    expect(FAMILLES_AFFICHEES.every((f) => commandesDeLaFamille(f.id).length + commandesDeLaFamille(f.id, OUTILS_TROIS_TEMPS).length > 0)).toBe(true);
    // F02 (29 novembre 2026) : la famille Modification n'a encore que des outils (Lire la pente, Rendre coplanaire, Étirer au lot 2, Copier le long d'un chemin au lot 3, Projeter sur une face et Déformer au lot 5, Plier au lot 6).
    expect(FAMILLES_AFFICHEES.map((f) => f.id)).toContain("modification");
    expect(commandeDuTroisiemeTemps("modification", cle("p"), OUTILS_TROIS_TEMPS)?.id).toBe("lire-pente");
    expect(commandeDuTroisiemeTemps("modification", cle("r"), OUTILS_TROIS_TEMPS)?.id).toBe("rendre-coplanaire");
    expect(commandeDuTroisiemeTemps("modification", cle("e"), OUTILS_TROIS_TEMPS)?.id).toBe("etirer");
    expect(commandeDuTroisiemeTemps("modification", cle("c"), OUTILS_TROIS_TEMPS)?.id).toBe("copier-chemin");
    expect(commandeDuTroisiemeTemps("modification", cle("s"), OUTILS_TROIS_TEMPS)?.id).toBe("projeter-face");
    expect(commandeDuTroisiemeTemps("modification", cle("d"), OUTILS_TROIS_TEMPS)?.id).toBe("deformer");
    expect(commandeDuTroisiemeTemps("modification", cle("l"), OUTILS_TROIS_TEMPS)?.id).toBe("plier");
    // Cas 2, lot 5 : première commande livrée d'une famille, « Course solaire depuis un point » dans Site (Maj+T, S).
    expect(FAMILLES_AFFICHEES.map((f) => f.id)).toContain("site");
    expect(commandeDuTroisiemeTemps("site", cle("s"))?.id).toBe("course-solaire");
    expect(COMMANDES_TROIS_TEMPS.every((e) => routeeParLeRegistre(e))).toBe(true);
  });
});

it("route la commande Blender depuis le registre natif", () => {
  const blender = REGISTRE_COMMANDES.find(c => c.id === "blender")!;
  expect(blender.libelle).toBe("planche.blender.titre");
  expect(COMMANDES_TROIS_TEMPS).toContain(blender);
  expect(troisTemps(blender.raccourci)?.touche).toBe("B");
});

it("F11.6b : Chiffrage est réservé dans Bâtiment avec la touche physique Maj+4", () => {
  const commande = REGISTRE_COMMANDES.find(x => x.id === "chiffrage");
  expect(commande).toMatchObject({ raccourci: "Ctrl+Maj+Espace, Maj+B, Maj+4", picto: { source: "tabler", nom: "calculator" } });
  for (const key of ["4", "$"]) {
    const e = { key, code: "Digit4", shiftKey: true, ctrlKey: false, altKey: false };
    expect(commandeDuTroisiemeTemps("batiment", e)?.id).toBe("chiffrage");
    expect(commandeDuTroisiemeTemps("batiment", { ...e, shiftKey: false })?.id).not.toBe("chiffrage");
    expect(commandeDuTroisiemeTemps("echanges", e)?.id).not.toBe("chiffrage");
  }
});

it("route les trois commandes du patron via Échanges, avec disponibilité liée à la paire", () => {
  const libres = { lecture: false, entites: 1, gabarit: true };
  for (const commande of Object.values(COMMANDES_PATRON)) {
    const raccourci = troisTemps(commande.raccourci);
    expect(raccourci?.famille).toBe("echanges");
    expect(commandeDuTroisiemeTemps("echanges", evenement(raccourci!.touche))?.id).toBe(commande.id);
    expect(disponibiliteFabrication(commande.id, libres).disponible).toBe(false);
    expect(disponibiliteFabrication(commande.id, {
      ...libres, lecture: true, patron: { paireReunie: commande.id === "separer-patron" },
    }).disponible).toBe(false);
    expect(disponibiliteFabrication(commande.id, {
      ...libres, patron: { paireReunie: null },
    }).disponible).toBe(false);
    expect(disponibiliteFabrication(commande.id, {
      ...libres, patron: { paireReunie: commande.id === "separer-patron" },
    }).disponible).toBe(true);
    expect(disponibiliteFabrication(commande.id, {
      ...libres, patron: { paireReunie: commande.id !== "separer-patron" },
    }).disponible).toBe(false);
  }
});
