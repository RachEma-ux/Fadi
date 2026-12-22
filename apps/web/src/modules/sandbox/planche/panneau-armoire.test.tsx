/** Skrine, M2 · armoire en colonnes : saisie relue, motifs bloquants, réouverture, rendu, réservations au débit. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { amenagementVide, BarreCaisson, saisieCaissonVide, type SaisieCaisson } from "./barre-caisson";
import { changerNombreTiroirs, lireAmenagement, lireCotesCaisson, lireSaisieCaisson, lireSaisieCaissonSauvee, nombreColonnesSaisi } from "./saisie-caisson";
import { motifArmoire, PanneauArmoire } from "./panneau-armoire";
import { comptesReservations, tableauDebitImprimable } from "./panneau-debit";
import { CATALOGUE, t } from "../messages";

const m = { id: "contreplaque", version: 4, nom: "Panneau A", source: "Catalogue A", genre: "matiere-panneau", reference: "P-A", dimensions: { epaisseur: 0.019 } } as const;
const base: SaisieCaisson = {
  ...saisieCaissonVide(), largeur: "2,4", hauteur: "2,3", profondeur: "0,6", epaisseur: "0,019", fond: "rapporte", fondEpaisseur: "0,008",
  colonnes: "3", matiere: "p", matiereSourcee: "contreplaque@4", armoire: true,
};
const complete: SaisieCaisson = {
  ...base,
  amenagements: [
    { ...amenagementVide(), genre: "etageres", cases: "6" },
    { ...amenagementVide(), genre: "penderie", penderie: "1,7" },
    { ...amenagementVide(), genre: "tiroirs", tiroirs: "0,2; 0,2", jeu: "0,002", jeuCoulisse: "0,0125", profondeurTiroir: "0,45" },
  ],
};
const props = (s: SaisieCaisson, valide = true) => ({ saisie: s, onSaisie: vi.fn(), separateur: "," as const, lecture: false, valide, edition: false, onPoser: vi.fn() });

describe("M2 · armoire en colonnes, saisie et panneau", () => {
  it("chaque colonne s'ouvre non choisie : la pose est bloquée avec le motif de la colonne", () => {
    expect(nombreColonnesSaisi(base)).toBe(3);
    expect(lireSaisieCaisson(base, [m], false, ",")).toBeNull();
    expect(motifArmoire(base, null, null, false, ",")).toEqual({ cle: "planche.armoire.motif.genre", n: "1" });
    const sansJeu = { ...complete, amenagements: complete.amenagements.map((a, i) => (i === 2 ? { ...a, jeuCoulisse: "" } : a)) };
    expect(motifArmoire(sansJeu, null, null, false, ",")).toEqual({ cle: "planche.armoire.motif.jeuCoulisse", n: "3" });
  });
  it("une saisie complète donne un aménagement par colonne, en mètres, rien d'ajouté", () => {
    const p = lireSaisieCaisson(complete, [m], false, ",");
    expect(p?.cotes.amenagements).toEqual([
      { genre: "etageres", cases: { mode: "egale", nombre: 6 } },
      { genre: "penderie", hauteur: 1.7 },
      { genre: "tiroirs", hauteurs: [0.2, 0.2], jeu: 0.002, jeuCoulisse: 0.0125, profondeur: 0.45 },
    ]);
    expect(p?.cotes.rangees).toEqual({ mode: "egale", nombre: 1 });
  });
  it("la réouverture relit les mêmes colonnes et leurs aménagements", () => {
    const p = lireSaisieCaisson(complete, [m], false, ",")!;
    const relu = lireSaisieCaissonSauvee({ format: "caisson/1", cotes: p.cotes, matiere: p.matiere }, ",")!;
    expect(relu.armoire).toBe(true);
    expect(lireSaisieCaisson(relu, [m], false, ",")).toEqual(p);
  });
  it("le panneau montre le croquis cliquable, une seule colonne ouverte, l'aperçu et le bouton de pose", () => {
    const html = renderToStaticMarkup(createElement(PanneauArmoire, props(complete)));
    expect(html).toContain('data-planche-armoire="pret"');
    expect(html.match(/data-planche-armoire-colonne="/g)).toHaveLength(3);
    expect(html.match(/<details[^>]*open=""[^>]*data-planche-armoire-section-colonne/g)).toHaveLength(1);
    expect(html).toContain("data-planche-armoire-moins");
    expect(html).toMatch(/data-planche-armoire-apercu[^>]*>[^<]*tringles 1, paires de coulisses 2/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*data-planche-armoire-poser/);
  });
  it("sans matière choisie, la pose reste bloquée avec son motif", () => {
    const html = renderToStaticMarkup(createElement(PanneauArmoire, props(complete, false)));
    expect(html).toContain('data-planche-armoire-motif="planche.armoire.motif.matiere"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-planche-armoire-poser/);
  });
  it("cotes impossibles dans une colonne : motif nommant la colonne", () => {
    const trop = { ...complete, amenagements: complete.amenagements.map((a, i) => (i === 1 ? { ...a, penderie: "3" } : a)) };
    const cotes = lireCotesCaisson(trop, false, ",");
    expect(cotes).not.toBeNull();
    const html = renderToStaticMarkup(createElement(PanneauArmoire, props(trop)));
    expect(html).toContain('data-planche-armoire-motif="planche.armoire.motif.impossible"');
    expect(html).toContain(t("planche.armoire.motif.impossible", { n: "2" }));
  });
  it("la barre Caisson propose « Colonnes aménagées » et masque alors les rangées communes", () => {
    const html = renderToStaticMarkup(createElement(BarreCaisson, { outilId: "caisson", saisie: complete, catalogue: [m], matieres: [], lecture: false, valide: true, onSaisie: () => {}, onConfirmer: () => {}, onAmenager: () => {} }));
    expect(html).toContain("data-planche-caisson-armoire");
    expect(html).toContain("data-planche-caisson-amenager");
    expect(html).not.toContain('data-planche-caisson-repartition="rangees"');
  });
  it("« Boîte en caisson » garde ses rangées, même si l'armoire est restée cochée", () => {
    const boite = { ...complete, rangees: "3" };
    const html = renderToStaticMarkup(createElement(BarreCaisson, { outilId: "boite-en-caisson", saisie: boite, catalogue: [m], matieres: [], lecture: false, valide: true, onSaisie: () => {}, onConfirmer: () => {}, onAmenager: () => {} }));
    expect(html).toContain('data-planche-caisson-repartition="rangees"');
    expect(html).not.toContain("data-planche-caisson-amenager");
    const p = lireSaisieCaisson(boite, [m], true, ",");
    expect(p?.cotes.rangees).toEqual({ mode: "egale", nombre: 3 });
    expect(p?.cotes.amenagements).toBeUndefined();
    expect(lireSaisieCaisson({ ...boite, rangees: "" }, [m], true, ",")).toBeNull();
  });
  it("− et + changent le nombre de tiroirs ; la place ajoutée est vide et bloque la pose", () => {
    const un = changerNombreTiroirs("", 1);
    expect(changerNombreTiroirs(un, 1)).toBe("; ");
    expect(changerNombreTiroirs(un, -1)).toBe(un);
    expect(changerNombreTiroirs("0,2; 0,25", -1)).toBe("0,2");
    const tiroirs = { ...complete.amenagements[2]!, tiroirs: changerNombreTiroirs("0,2; 0,2", 1) };
    expect(lireAmenagement(tiroirs, ",")).toEqual({ ok: false, champ: "tiroirs" });
    expect(lireAmenagement({ ...tiroirs, tiroirs: tiroirs.tiroirs + "0,25" }, ",")).toMatchObject({ ok: true, amenagement: { hauteurs: [0.2, 0.2, 0.25] } });
    expect(changerNombreTiroirs(Array(20).fill("0,1").join("; "), 1).split(";")).toHaveLength(20);
  });
  it("l'écart de largeur nomme la largeur intérieure comparée", () => {
    const html = renderToStaticMarkup(createElement(PanneauArmoire, props({ ...complete, modeColonnes: "cotes", colonnes: "0,8; 0,8; 0,8" })));
    expect(html).toContain(t("planche.armoire.somme.ecart", { mm: "76,0", l: "2324,0" }));
  });
  it("débit imprimé : les réservations sont nommées sous le tableau, jamais dans ses lignes", () => {
    const reservations = [{ genre: "tringle", nombre: 1 }, { genre: "coulisses", nombre: 2 }] as const;
    expect(comptesReservations(reservations)).toEqual({ tringles: "1", coulisses: "2" });
    const ligne = { cle: "a", reperes: [], designation: "Étagère", nombre: 2, longueur: 0.8, largeur: 0.5, epaisseur: 0.019, debit: { longueur: 0.8, largeur: 0.5 }, materiau: null, chants: {}, fil: "longueur", filVerrouille: false, epaisseurDiffere: false, miseAEchelle: false, occurrences: [], chemins: [] } as const;
    const tableau = tableauDebitImprimable("panneaux", [], { lignes: [ligne], nomMatiere: (x) => x, reservations })!;
    expect(tableau.lignes).toHaveLength(1);
    expect(tableau.notes).toEqual([t("planche.debit.imprimer.reservations", { tringles: "1", coulisses: "2" })]);
  });
  it("chaque texte de l'armoire existe en français et en anglais, et diffère", () => {
    const cles = Object.keys(CATALOGUE.fr).filter((k) => k.startsWith("planche.armoire.") || k === "panneau.armoire" || k.startsWith("planche.debit.reservations") || k === "planche.debit.imprimer.reservations");
    expect(cles.length).toBeGreaterThan(60);
    for (const k of cles) expect(CATALOGUE.en[k as keyof typeof CATALOGUE.en], k).not.toBe(CATALOGUE.fr[k as keyof typeof CATALOGUE.fr]);
  });
});
