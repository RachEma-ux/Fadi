/** Extensions installées dans la Planche (lot 3) : file des avis, règle d'or des commandes du paquet d'essai. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGISTRE_SANDBOX, jugerImportPaquet, normaliserRaccourci, type PaquetEcarte, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { LIGNES_APERCU_FICHIER, MAX_AVIS_AFFICHES, ajouterAvis, apercuFichier, avisConstat, clePanneauExtension, retirerFichier, retirerSaisie, tailleFichier, type AvisAffiche, type FichierDemande, type SaisieOuverte } from "./extensions-installees";
import { idBarreCanonique, normaliserBarres } from "./barres-nommees";

describe("avis des extensions", () => {
  it("les trois derniers avis restent affichés, dans l'ordre", () => {
    let liste: readonly AvisAffiche[] = [];
    for (let cle = 1; cle <= 5; cle++) liste = ajouterAvis(liste, { cle, extension: "Essai", texte: `avis ${cle}`, genre: "info" });
    expect(liste.map((a) => a.cle)).toEqual([3, 4, 5]);
    expect(liste).toHaveLength(MAX_AVIS_AFFICHES);
  });
});

describe("lecture des extensions installées (X-116)", () => {
  const ecarte = (id: string): PaquetEcarte => ({ id, nom: { fr: `Extension ${id}`, en: `Add-on ${id}` }, motif: "raccourci_refuse", detail: `« poser » : Ctrl+${id} est déjà pris par la Planche` });
  it("rien à dire quand tout est lu, même sans aucune extension, ou sans compte", () => {
    for (const c of [null, { ecartes: [], panne: null }, { ecartes: [], panne: 401 }]) expect(avisConstat(c)).toBeNull();
  });
  it("une panne n'est pas une liste vide : serveur injoignable ou en erreur", () => {
    expect(avisConstat({ ecartes: [], panne: 0 })!.texte).toContain("serveur injoignable");
    expect(avisConstat({ ecartes: [], panne: 503 })!.texte).toContain("erreur");
  });
  it("un paquet écarté est nommé avec son motif ; plusieurs tiennent dans un seul avis", () => {
    expect(avisConstat({ ecartes: [ecarte("K")], panne: null })).toEqual({ titre: "Extension K", texte: "Extension installée mais non chargée. Raccourci refusé : « poser » : Ctrl+K est déjà pris par la Planche" });
    const deux = avisConstat({ ecartes: [ecarte("K"), ecarte("L")], panne: null })!;
    expect(deux.titre).toBe("Extensions");
    for (const x of ["2 extensions", "Extension K (Raccourci refusé", "Extension L (Raccourci refusé"]) expect(deux.texte).toContain(x);
  });
});

describe("fenêtres de saisie de plusieurs extensions", () => {
  it("elles font la file : la première demandée reste affichée, aucune n'est remplacée ni perdue", () => {
    const saisie = (cle: number): SaisieOuverte => ({ cle, extension: `E${cle}`, demande: { titre: "T", champs: [] }, repondre: () => {} });
    const file = [saisie(1), saisie(2), saisie(3)];
    expect(retirerSaisie(file, 2).map((x) => x.cle)).toEqual([1, 3]);
    expect(retirerSaisie(file, 1)[0]!.cle).toBe(2);
    expect(retirerSaisie(file, 9)).toBe(file);
  });
});

describe("règle d'or — commandes d'une extension installée", () => {
  const essai = JSON.parse(readFileSync(new URL("../../../../e2e/donnees/essai-commandes.fadi-addon.json", import.meta.url), "utf8")) as PaquetExtension;

  it("chaque commande a sa propre icône, et aucun raccourci n'est pris par la Planche", () => {
    expect(jugerImportPaquet(essai).ok).toBe(true);
    const pris = new Set(REGISTRE_SANDBOX.flatMap((e) => (e.raccourci ? [normaliserRaccourci(e.raccourci)] : [])));
    expect(new Set(essai.fiche.commandes.map((c) => c.icone)).size).toBe(essai.fiche.commandes.length);
    for (const c of essai.fiche.commandes) {
      expect(pris.has(normaliserRaccourci(c.raccourci)), c.id).toBe(false);
    }
  });

  it("la barre d'une extension garde son identifiant dans l'état mémorisé des barres", () => {
    expect(idBarreCanonique("extension:essai-commandes")).toBe("extension:essai-commandes");
    const etat = { visibles: ["extension:essai-commandes"], positions: { "extension:essai-commandes": { x: 10, y: 20 } } };
    expect(normaliserBarres(etat)).toBe(etat);
  });
});

describe("fenêtres de fichier des extensions (lot 7)", () => {
  it("l'aperçu montre les premières lignes seulement, et dit qu'il en reste", () => {
    expect(apercuFichier("a\nb")).toBe("a\nb");
    const long = Array.from({ length: LIGNES_APERCU_FICHIER + 3 }, (_, i) => `ligne ${i + 1}`).join("\n");
    const vu = apercuFichier(long).split("\n");
    expect(vu.slice(0, LIGNES_APERCU_FICHIER)).toEqual(long.split("\n").slice(0, LIGNES_APERCU_FICHIER));
    expect(vu).toHaveLength(LIGNES_APERCU_FICHIER + 1);
    expect(vu[LIGNES_APERCU_FICHIER]).toBe("…");
  });

  it("la taille annoncée est celle du texte, jamais vide", () => {
    expect(tailleFichier("")).not.toBe("");
    expect(tailleFichier("abc")).not.toBe(tailleFichier("x".repeat(5000)));
  });

  it("elles font la file comme les fenêtres de saisie", () => {
    const f = (cle: number): FichierDemande => ({ sorte: "ouvrir", cle, extension: `E${cle}`, demande: { types: [".csv"] }, repondre: () => {} });
    const file = [f(1), f(2)];
    expect(retirerFichier(file, 1).map((x) => x.cle)).toEqual([2]);
    expect(retirerFichier(file, 9)).toBe(file);
  });

  it("règle d'or : le paquet d'essai des fichiers a une icône par commande et des raccourcis libres", () => {
    const essai = JSON.parse(readFileSync(new URL("../../../../e2e/donnees/essai-fichiers.fadi-addon.json", import.meta.url), "utf8")) as PaquetExtension;
    expect(jugerImportPaquet(essai).ok).toBe(true);
    const pris = new Set(REGISTRE_SANDBOX.flatMap((e) => (e.raccourci ? [normaliserRaccourci(e.raccourci)] : [])));
    expect(new Set(essai.fiche.commandes.map((c) => c.icone)).size).toBe(essai.fiche.commandes.length);
    for (const c of essai.fiche.commandes) expect(pris.has(normaliserRaccourci(c.raccourci)), c.id).toBe(false);
  });
});

describe("panneau d'une extension (lot 4)", () => {
  const essai = JSON.parse(readFileSync(new URL("../../../../e2e/donnees/essai-panneau.fadi-addon.json", import.meta.url), "utf8")) as PaquetExtension;

  it("règle d'or : le paquet d'essai est accepté, le panneau a sa propre icône, le raccourci de la commande est libre", () => {
    expect(jugerImportPaquet(essai).ok).toBe(true);
    const icones = [...essai.fiche.commandes, ...essai.fiche.panneaux].map((x) => x.icone);
    expect(new Set(icones).size).toBe(icones.length);
    const pris = new Set(REGISTRE_SANDBOX.flatMap((e) => (e.raccourci ? [normaliserRaccourci(e.raccourci)] : [])));
    for (const c of essai.fiche.commandes) expect(pris.has(normaliserRaccourci(c.raccourci)), c.id).toBe(false);
  });

  it("une icône de panneau qui n'est pas un dessin SVG est refusée à l'import", () => {
    const sans = { ...essai, pages: { ...essai.pages, "releve.svg": "<p>pas un dessin</p>" } };
    expect(jugerImportPaquet(sans)).toMatchObject({ ok: false, erreur: "icone_invalide" });
  });

  it("la clé du panneau dans la colonne nomme l'extension et le panneau", () => {
    expect(clePanneauExtension("essai-panneau", "releve")).toBe("extension:essai-panneau:releve");
  });
});

describe("outil interactif d'une extension (lot 6)", () => {
  const essai = JSON.parse(readFileSync(new URL("../../../../e2e/donnees/essai-outil.fadi-addon.json", import.meta.url), "utf8")) as PaquetExtension;

  it("règle d'or : le paquet d'essai est accepté, l'outil a sa propre icône, un raccourci libre et un curseur", () => {
    expect(jugerImportPaquet(essai).ok).toBe(true);
    const pris = new Set(REGISTRE_SANDBOX.flatMap((e) => (e.raccourci ? [normaliserRaccourci(e.raccourci)] : [])));
    expect(essai.fiche.outils).toHaveLength(1);
    for (const o of essai.fiche.outils) {
      expect(pris.has(normaliserRaccourci(o.raccourci)), o.id).toBe(false);
      expect(o.icone.endsWith(".svg")).toBe(true);
      expect(o.curseur).toBe("croix");
    }
  });
});
