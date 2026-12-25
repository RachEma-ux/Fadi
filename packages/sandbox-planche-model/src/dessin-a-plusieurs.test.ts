/**
 * Cas 4, lot C1, étape 6 « Dessiner à plusieurs » : report d'une opération après celles déjà enregistrées.
 */
import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT, type Annotations, type ReglagesPlanche } from "./annotations.js";
import { appliquerDeltaPlanche, differencePlanche, type DeltaPlanche } from "./delta.js";
import { entreesTouchees, operationsAnnulees, reporterOperation } from "./dessin-a-plusieurs.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const rectangle = (m: ReturnType<typeof modeleVide>, x: number) => ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;

describe("dessiner à plusieurs : report d'une opération", () => {
  it("deux rectangles tracés en même temps sur le même dessin : le second est renuméroté, les deux restent", () => {
    const base = rectangle(modeleVide(), 0);
    const a = differencePlanche(base, rectangle(base, 2))!;
    const b = differencePlanche(base, rectangle(base, 5))!;
    // Mêmes numéros pris des deux côtés.
    expect([...entreesTouchees(a)].some((e) => entreesTouchees(b).has(e))).toBe(true);
    const r = reporterOperation(base, [a], b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(3);
    expect(Object.keys(r.modele.racine.aretes)).toHaveLength(12);
    const xs = Object.values(r.modele.racine.sommets).map((s) => s.position.x).sort((p, q) => p - q);
    expect(xs).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 5, 5, 6, 6]);
    expect(r.modele.prochainId).toBeGreaterThan(rectangle(base, 2).prochainId);
    // Rien d'enregistré avant : l'opération passe telle quelle.
    const seul = reporterOperation(base, [], b);
    expect(seul.ok && seul.delta).toEqual(b);
  });

  it("la même face changée par deux personnes : la seconde opération est refusée, entrées nommées", () => {
    const base = rectangle(modeleVide(), 0);
    const face = Object.keys(base.racine.faces)[0]!;
    const a = differencePlanche(base, pousserTirer(base, face, 1).modele)!;
    const b = differencePlanche(base, pousserTirer(base, face, 2).modele)!;
    const r = reporterOperation(base, [a], b);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motif).toBe("conflit");
    expect(r.entrees.length).toBeGreaterThan(0);
  });

  it("annuler sa propre opération après celle d'un autre : l'inverse est reporté ; refusé si l'autre l'a touchée", () => {
    const vide = modeleVide();
    const apresMoi = rectangle(vide, 0);
    const moi = differencePlanche(vide, apresMoi)!;
    const autre = differencePlanche(apresMoi, rectangle(apresMoi, 3))!;
    const inverse = differencePlanche(apresMoi, vide)!;
    const r = reporterOperation(apresMoi, [autre], inverse);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Mon rectangle est parti, celui de l'autre reste.
    expect(Object.values(r.modele.racine.sommets).map((s) => s.position.x).sort((p, q) => p - q)).toEqual([3, 3, 4, 4]);
    expect(moi).toBeTruthy();
    // L'autre a poussé ma face : mon annulation est refusée.
    const face = Object.keys(apresMoi.racine.faces)[0]!;
    const pousse = differencePlanche(apresMoi, pousserTirer(apresMoi, face, 1).modele)!;
    expect(reporterOperation(apresMoi, [pousse], inverse)).toMatchObject({ ok: false, motif: "conflit" });
  });
});

describe("operationsAnnulees", () => {
  it("une annulation annulée rétablit ; l'opération rétablie peut de nouveau être annulée", () => {
    expect([...operationsAnnulees([{ seq: 1, annule: null }, { seq: 2, annule: 1 }])]).toEqual([1]);
    expect([...operationsAnnulees([{ seq: 1, annule: null }, { seq: 2, annule: 1 }, { seq: 3, annule: 2 }])]).toEqual([2]);
    expect([...operationsAnnulees([{ seq: 1, annule: null }, { seq: 2, annule: 1 }, { seq: 3, annule: 2 }, { seq: 4, annule: 1 }])].sort()).toEqual([1, 2]);
  });
});

describe("dessiner à plusieurs : réglages du dessin", () => {
  const regler = (m: Modele, r: Partial<ReglagesPlanche>) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), ...r }; }).modele;
  const reporter = (base: Modele, a: Modele, b: Modele) => reporterOperation(base, [differencePlanche(base, a)!], differencePlanche(base, b)!);
  const calques = { lignes: [{ balise: "Murs", calque: "A-MUR" }] }, echelles = [{ echelle: 50 }] as unknown as NonNullable<ReglagesPlanche["echellesAgence"]>;
  const style = (id: string) => ({ id, nom: id, extremites: "barre", aligner: "dessus", format: "metres" }) as const;
  const base = regler(modeleVide(), { uniteSaisie: "cm" });

  it("deux réglages changés en même temps restent tous les deux, dans les deux ordres", () => {
    const a = regler(base, { calquesAgence: calques }), b = regler(base, { accrochageAngle: 45 });
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const r = reporter(base, x, y);
      expect(r.ok && r.modele.annotations?.reglages).toEqual({ ...REGLAGES_DEFAUT, uniteSaisie: "cm", calquesAgence: calques, accrochageAngle: 45 });
      // Le delta enregistré, relu par une session ouverte avant cette règle, donne le même dessin.
      expect(r.ok && appliquerDeltaPlanche(x, r.delta)).toEqual(r.ok && r.modele);
    }
  });

  it("dessin sans réglages : les valeurs d'origine ne comptent pas comme un changement", () => {
    const vide = modeleVide(), r = reporter(vide, regler(vide, { calquesAgence: calques }), regler(vide, { formatCote: "centimetres" }));
    expect(r.ok && r.modele.annotations?.reglages).toEqual({ ...REGLAGES_DEFAUT, calquesAgence: calques, formatCote: "centimetres" });
  });

  it("un réglage retiré le reste, sans retirer celui de l'autre ; tout remettre à l'origine ne touche que ce qui en différait", () => {
    const { uniteSaisie: _u, ...sans } = base.annotations!.reglages!;
    const retire = modifierAnnotations(base, (a) => { a.reglages = sans; }).modele, efface = modifierAnnotations(base, (a) => { delete (a as { reglages?: unknown }).reglages; }).modele;
    for (const x of [retire, efface]) {
      const r = reporter(base, regler(base, { calquesAgence: calques }), x);
      expect(r.ok && r.modele.annotations?.reglages).toEqual({ ...REGLAGES_DEFAUT, calquesAgence: calques });
    }
  });

  it("le même réglage changé par deux personnes : refusé et nommé", () => {
    const r = reporter(base, regler(base, { uniteSaisie: "m" }), regler(base, { uniteSaisie: "mm", accrochageAngle: 45 }));
    expect(r).toEqual({ ok: false, motif: "conflit", entrees: ["annotations.reglages:uniteSaisie"] });
    const liste = reporter(base, regler(base, { echellesAgence: echelles }), regler(base, { echellesAgence: [] }));
    expect(liste).toEqual({ ok: false, motif: "conflit", entrees: ["annotations.reglages:echellesAgence"] });
  });

  it("styles, paramètres et fiche : entrée par entrée", () => {
    const depart = regler(base, { stylesCote: { s1: style("s1") }, ficheProjet: { maitreOuvrage: "A" } });
    const a = regler(depart, { stylesCote: { s1: style("s1"), s2: style("s2") }, ficheProjet: { maitreOuvrage: "B" } });
    const b = regler(depart, { stylesCote: {}, parametres: { p1: { id: "p1", nom: "Mur", valeur: 0.2 } } });
    const r = reporter(depart, a, b);
    expect(r.ok && r.modele.annotations?.reglages).toEqual({ ...REGLAGES_DEFAUT, uniteSaisie: "cm", stylesCote: { s2: style("s2") }, ficheProjet: { maitreOuvrage: "B" }, parametres: { p1: { id: "p1", nom: "Mur", valeur: 0.2 } } });
    // L'un choisit le style que l'autre retire.
    const orphelin = reporter(depart, b, regler(depart, { styleCote: "s1" }));
    expect(orphelin).toEqual({ ok: false, motif: "conflit", entrees: ["annotations.reglages:styleCote"] });
  });

  it("une opération qui dessine et règle à la fois : numéros décalés, textes des autres réglages intacts", () => {
    const depart = regler(rectangle(base, 0), { ficheProjet: { maitreOuvrage: `lot${rectangle(base, 0).prochainId}` } });
    const nom = depart.annotations!.reglages!.ficheProjet;
    const r = reporter(depart, regler(rectangle(depart, 2), { calquesAgence: calques }), regler(rectangle(depart, 5), { accrochageAngle: 45 }));
    expect(r.ok && Object.keys(r.modele.racine.faces)).toHaveLength(3);
    expect(r.ok && r.modele.annotations?.reglages).toEqual({ ...REGLAGES_DEFAUT, uniteSaisie: "cm", ficheProjet: nom, calquesAgence: calques, accrochageAngle: 45 });
  });

  it("une section d'un seul tenant effacée puis changée : refusée, jamais écrasée en silence", () => {
    for (const k of ["parcoursVisite", "exigencesBim", "zonesThermiques", "classementMetre", "schemasParametriques"] as const) {
      const efface = { annotations: { [k]: null } } as DeltaPlanche, pose = { annotations: { [k]: {} } } as unknown as DeltaPlanche;
      expect(reporterOperation(modeleVide(), [efface], pose)).toEqual({ ok: false, motif: "conflit", entrees: [`annotations.${k satisfies keyof Annotations}`] });
    }
  });
});
