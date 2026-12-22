/** Noms anglais de la Planche : chaque outil et chaque commande en a un, affiché dans les titres et trouvé par la recherche. */
import { describe, expect, it } from "vitest";
import { OUTILS, normaliserTexte, outilParId } from "@parcours/sandbox-planche-model";
import { CATALOGUE } from "../messages";
import { groupesOutils, premierOutil } from "./barres-outils";
import { nomOutil, titreOutil } from "./outils-planche";
import { REGISTRE_COMMANDES, rechercherCommandes } from "./registre-commandes";

/** Commandes dont le nom s'écrit de même dans les deux langues, avec la raison. */
const MEMES_NOMS: Readonly<Record<string, string>> = {
  agents: "Même mot dans les deux langues",
  blender: "Nom propre du format et du logiciel de rendu, non traduit",
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`macro-${n}`, "Même mot dans les deux langues, suivi de son numéro"])),
};

describe("noms anglais des outils et des commandes", () => {
  it("la barre de la Baie dit son nom anglais", () => {
    expect(titreOutil(outilParId("baie")!, null, "en")).toBe("Opening (Ctrl+Shift+Space, Shift+B, B)");
    expect(titreOutil(outilParId("baie")!, null, "fr")).toBe("Baie (Ctrl+Maj+Espace, Maj+B, B)");
  });

  it("aucun titre d'outil anglais ne commence par « — »", () => {
    for (const o of OUTILS) expect(titreOutil(o, null, "en"), o.id).toMatch(/^[A-Za-z0-9]/);
  });

  it("chaque commande a un nom anglais : ni « — », ni vide, ni le nom français sans raison écrite", () => {
    const fautes: string[] = [];
    for (const c of REGISTRE_COMMANDES) {
      const [fr, en] = [CATALOGUE.fr[c.libelle], CATALOGUE.en[c.libelle]];
      if (!/[A-Za-z0-9]/.test(en)) fautes.push(`${c.id} : « ${en} »`);
      if ((normaliserTexte(en) === normaliserTexte(fr)) !== (c.id in MEMES_NOMS)) fautes.push(`${c.id} : « ${en} » / « ${fr} »`);
    }
    expect(fautes).toEqual([]);
    for (const [id, raison] of Object.entries(MEMES_NOMS)) {
      expect(raison.length, id).toBeGreaterThan(10);
      expect(REGISTRE_COMMANDES.some((c) => c.id === id), id).toBe(true);
    }
  });

  it("la recherche de « Outils ▾ » et celle des commandes trouvent par le nom anglais", () => {
    for (const o of OUTILS) {
      const nom = nomOutil(o, "en");
      expect(groupesOutils(nom).flatMap((g) => g.outils.map((x) => x.id)), o.id).toContain(o.id);
      expect(normaliserTexte(nomOutil(premierOutil(nom)!, "en")) === normaliserTexte(nom) || normaliserTexte(premierOutil(nom)!.libelle) === normaliserTexte(nom), o.id).toBe(true);
    }
    for (const c of REGISTRE_COMMANDES) {
      const nom = CATALOGUE.en[c.libelle];
      expect(rechercherCommandes(nom, (e) => CATALOGUE.en[e.libelle], null, REGISTRE_COMMANDES).map((e) => e.id), c.id).toContain(c.id);
    }
  });
});
