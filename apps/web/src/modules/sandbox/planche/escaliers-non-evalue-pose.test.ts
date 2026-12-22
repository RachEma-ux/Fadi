import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ajouterNiveau, lireModelePlanche, modeleVide, modifierSolFini, poserObjetEscalierV2, validerSaisie, valeursInitiales,
  type DemandeSaisie, type Modele, type PaquetExtension, type ParametresTypologieEscalierV2, type ValeursSaisie } from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs, poserEtudeEscalierDepuisCarte, type ContextePose } from "./escaliers-droit-raccord-hote";
import { poserOuModifierFormeNative } from "./escaliers-formes-natives";

/**
 * Revue F2 de F07.4 : aucune valeur de conception ne vient du code. Une donnée non déclarée reste « non évaluée » et la
 * création est refusée ; une convention de calcul (foulée à mi-largeur) n'est jamais persistée comme une saisie.
 */
const paquet = JSON.parse(readFileSync(new URL("../../../../extensions/escaliers/escaliers.fadi-addon.json", import.meta.url), "utf8")) as PaquetExtension;
const ok = <T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };

function deuxNiveaux() {
  const bas = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  const haut = ok(ajouterNiveau(bas.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
  return { bas: bas.id, haut: haut.id, modele: ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0)).modele, haut.id, 0)).modele };
}

/** Rend ce que la fenêtre montre à l'ouverture, comme si l'utilisateur ne cochait que la confirmation. */
function restituer(d: DemandeSaisie): Record<string, string | boolean> {
  return Object.fromEntries(Object.entries(valeursInitiales(d)).map(([k, v]) => [k, typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : v] as const));
}

function contexteEtude(type: string, conception: Record<string, string>, repondre: (d: DemandeSaisie) => ValeursSaisie | null) {
  const n = deuxNiveaux();
  const canalOfficiel = {}, planche = {};
  let prises = 0;
  const demandes: DemandeSaisie[] = [];
  const o: ContextePose = { paquet, canalOfficiel, langue: "fr", donnees: { type, conception: { ...conception } },
    lire: () => ({ planche, revision: 1, canalActif: canalOfficiel, modele: n.modele, lectureSeule: false, racine: true }),
    lirePreuve: () => empreinteEscaliersActifs(paquet),
    dialoguer: async d => {
      if (d.champs.length === 1 && d.champs[0]!.id === "confirme") return { confirme: true };
      demandes.push(d);
      return repondre(d);
    },
    appliquerSiCourant: () => { prises++; return true; } };
  return { o, n, prises: () => prises, demandes };
}

describe("F07.4 revue F2 : pose d'étude sans valeur venue du code", () => {
  it.each(["courbe", "helicoidal", "divergent"])("%s, conception vide : le dialogue n'affiche aucune valeur de conception et rien n'est créé", async type => {
    const f = contexteEtude(type, {}, d => {
      const v = validerSaisie(d, { ...restituer(d), confirme: true });
      // La fenêtre refuse de rendre un nombre vide : l'utilisateur ne peut que compléter ou annuler.
      expect(v.ok).toBe(false);
      return null;
    });
    expect(await poserEtudeEscalierDepuisCarte(f.o)).toEqual({ ok: true, resultat: { annule: true } });
    expect(f.prises()).toBe(0);
    const d = f.demandes[0]!;
    for (const c of d.champs) {
      if (c.genre === "nombre") expect(Number.isNaN(c.valeur), c.id).toBe(true);
      if (c.genre === "choix" && c.id !== "gardeRive") expect(c.valeur, c.id).toBe("");
      if (c.genre === "texte") expect(c.valeur, c.id).toBe("");
    }
    expect(d.champs.find(c => c.id === "gardeRive")).toMatchObject({ valeur: "aucune" });
  });

  it("matière, exposition ou sens laissés « Non renseigné » : refus motivé, en français et en anglais", async () => {
    const nombres = { piedX: 0, piedY: 0, orientation: 0, contremarches: 16, giron: 0.3, largeur: 1, epaisseur: 0.1, rayon: 1.5 };
    for (const [vide, fr, en] of [
      ["materiau", "Famille de matière non évaluée : choisissez-la avant la pose.", "Material family not evaluated: choose it before placing."],
      ["contexte", "Exposition non évaluée : choisissez-la avant la pose.", "Exposure not evaluated: choose it before placing."],
      ["sens", "Sens de montée non évalué : choisissez-le avant la pose.", "Direction of ascent not evaluated: choose it before placing."],
    ] as const) for (const langue of ["fr", "en"] as const) {
      let n: ReturnType<typeof deuxNiveaux> | undefined;
      const f = contexteEtude("courbe", {}, () => ({ ...nombres, depart: n!.bas, arrivee: n!.haut, materiau: "bois", contexte: "interieur", sens: "gauche",
        gardeRive: "aucune", gardeHauteur: "", gardeRetrait: "", gardeSection: "", [vide]: "", confirme: true }));
      n = f.n;
      const r = await poserEtudeEscalierDepuisCarte({ ...f.o, langue });
      expect(r).toMatchObject({ ok: false, detail: langue === "fr" ? fr : en });
      expect(f.prises()).toBe(0);
    }
  });

  it("conception complète : le dialogue reprend les seules valeurs déclarées et la pose aboutit avec elles", async () => {
    let n: ReturnType<typeof deuxNiveaux> | undefined;
    const conception = { nombre: "16", giron: "0,3", largeur: "1,2", epaisseurMarche: "0,1", materiau: "beton", exposition: "exterieur-abrite",
      rayon: "1,5", sens: "droite", implantationX: "2", implantationY: "-1", implantationAngle: "0" };
    let modele: Modele | undefined;
    const f = contexteEtude("courbe", conception, d => {
      const v = validerSaisie(d, { ...restituer(d), depart: n!.bas, arrivee: n!.haut, confirme: true });
      expect(v.ok).toBe(true);
      return v.ok ? v.valeurs : null;
    });
    n = f.n;
    f.o.appliquerSiCourant = (_e: unknown, m: Modele) => { modele = m; return true; };
    expect(await poserEtudeEscalierDepuisCarte(f.o)).toEqual({ ok: true, resultat: { annule: false } });
    const objet = Object.values(lireModelePlanche(JSON.parse(JSON.stringify(modele)))!.annotations!.escaliersV2!)[0]!;
    expect(objet.parametres).toMatchObject({ type: "courbe", contremarches: 16, gironM: 0.3, largeurM: 1.2, epaisseurM: 0.1, materiau: "beton",
      contexte: "exterieur", rayonInterieurM: 1.5, sens: "droite" });
    expect(objet.parametres).not.toHaveProperty("fouleeM");
    expect(objet.parametres).not.toHaveProperty("gardeCorps");
    expect(objet.pose).toMatchObject({ xM: 2, yM: -1, angleRad: 0 });
  });
});

function contexteNatif(modele: Modele, donnees: unknown, dialoguer: ContextePose["dialoguer"], selection: readonly string[] = []) {
  const canalOfficiel = {}, planche = {};
  let prise: Modele | null = null;
  return { prise: () => prise, o: { paquet, canalOfficiel, langue: "fr", donnees, dialoguer,
    lire: () => ({ planche, revision: 1, canalActif: canalOfficiel, modele, lectureSeule: false, racine: true }), selection: () => selection,
    lirePreuve: () => empreinteEscaliersActifs(paquet), appliquerSiCourant: (_e: unknown, m: Modele) => { prise = m; return true; } } };
}

describe("F07.4 revue F2 : sens de montée de la forme native", () => {
  it.each([["l", ""], ["l", "haut"], ["helicoidal", ""], ["helicoidal", "horaire"]])("%s, sens « %s » : refus avant tout dialogue, jamais « gauche »", async (type, sens) => {
    const n = deuxNiveaux();
    let dialogues = 0;
    const conception = { type, depart: n.bas, arrivee: n.haut, largeur: "1", nombre: "16", giron: type === "l" ? "0,24" : "0,2", epaisseurMarche: "0,12",
      implantationX: "2", implantationY: "4", implantationAngle: "0", materiau: "beton", exposition: "interieur", rayon: "0,4", echappeeCible: "2,1", sens };
    for (const langue of ["fr", "en"]) {
      const f = contexteNatif(n.modele, { conception }, async () => { dialogues++; return { confirme: true }; });
      const r = await poserOuModifierFormeNative({ ...f.o, langue }, false);
      expect(r).toMatchObject({ ok: false, erreur: "pose_native_indisponible",
        detail: langue === "fr" ? "Sens de montée non évalué : choisissez-le avant la pose." : "Direction of ascent not evaluated: choose it before placing." });
      expect(f.prise()).toBeNull();
    }
    expect(dialogues).toBe(0);
  });

  it("le témoin explicite « droite » reste à droite", async () => {
    const n = deuxNiveaux();
    const conception = { type: "l", depart: n.bas, arrivee: n.haut, largeur: "1", nombre: "16", giron: "0,24", epaisseurMarche: "0,12",
      implantationX: "2", implantationY: "4", implantationAngle: "0", materiau: "beton", exposition: "interieur", sens: "droite" };
    const f = contexteNatif(n.modele, { conception }, async () => ({ confirme: true }));
    expect(await poserOuModifierFormeNative(f.o, false)).toMatchObject({ ok: true });
    expect(Object.values(f.prise()!.annotations!.escaliersV2!)[0]!.parametres).toMatchObject({ type: "l", sens: "droite" });
  });
});

describe("F07.4 revue F2 : foulée non déclarée à la réédition", () => {
  const sansFoulee: ParametresTypologieEscalierV2 = { type: "helicoidal", hauteurM: 3, contremarches: 16, gironM: 0.27, largeurM: 1, epaisseurM: 0.12,
    materiau: "beton", contexte: "interieur", sens: "droite", rayonInterieurM: 0.4, degagementEntreToursM: 2.1 };

  async function reediter(changer: (d: DemandeSaisie) => Record<string, string | boolean>) {
    const n = deuxNiveaux();
    const pose = ok(poserObjetEscalierV2(n.modele, sansFoulee, { depart: n.bas, arrivee: n.haut, xM: 1, yM: 1, angleRad: 0 }, 2));
    const modele = lireModelePlanche(JSON.parse(JSON.stringify(pose.modele)))!;
    expect(modele.annotations!.escaliersV2![pose.id]!.parametres).not.toHaveProperty("fouleeM");
    const f = contexteNatif(modele, { occurrence: pose.occurrence, revision: 1 }, async d => {
      if (d.champs.some(c => c.id === "confirme")) return { confirme: true };
      const v = validerSaisie(d, changer(d));
      if (!v.ok) throw Error(JSON.stringify(v));
      return v.valeurs;
    }, [pose.occurrence]);
    expect(await poserOuModifierFormeNative(f.o, true)).toMatchObject({ ok: true, resultat: { change: true } });
    return lireModelePlanche(JSON.parse(JSON.stringify(f.prise())))!.annotations!.escaliersV2![pose.id]!.parametres;
  }

  it("modifier la seule largeur en restituant tout le dialogue n'écrit aucune foulée", async () => {
    const p = await reediter(d => ({ ...restituer(d), largeur: "1,1" }));
    expect(p).toMatchObject({ largeurM: 1.1, sens: "droite" });
    expect(p).not.toHaveProperty("fouleeM");
  });

  it("une foulée saisie par l'utilisateur est écrite", async () => {
    const p = await reediter(d => ({ ...restituer(d), foulee: "0,45" }));
    expect(p).toMatchObject({ fouleeM: 0.45 });
  });
});

describe("F07.4 revue #886 P2-3 : palier non déclaré à la réédition", () => {
  // U sans rang, profondeur ni vide central déclarés : le dialogue montre les conventions de calcul.
  const sansPalier: ParametresTypologieEscalierV2 = { type: "u", hauteurM: 3, contremarches: 17, gironM: 0.26, largeurM: 1, epaisseurM: 0.12,
    materiau: "beton", contexte: "interieur", sens: "gauche" };

  async function reediter(changer: (d: DemandeSaisie) => Record<string, string | boolean>) {
    const n = deuxNiveaux();
    const pose = ok(poserObjetEscalierV2(n.modele, sansPalier, { depart: n.bas, arrivee: n.haut, xM: 1, yM: 1, angleRad: 0 }, 2));
    const modele = lireModelePlanche(JSON.parse(JSON.stringify(pose.modele)))!;
    const avant = modele.annotations!.escaliersV2![pose.id]!.parametres;
    for (const cle of ["contremarchesAvantPalier", "profondeurPalierM", "videCentralM"]) expect(avant).not.toHaveProperty(cle);
    let affiche: Record<string, string | boolean> = {};
    const f = contexteNatif(modele, { occurrence: pose.occurrence, revision: 1 }, async d => {
      if (d.champs.some(c => c.id === "confirme")) return { confirme: true };
      affiche = restituer(d);
      const v = validerSaisie(d, changer(d));
      if (!v.ok) throw Error(JSON.stringify(v));
      return v.valeurs;
    }, [pose.occurrence]);
    expect(await poserOuModifierFormeNative(f.o, true)).toMatchObject({ ok: true, resultat: { change: true } });
    return { affiche, p: lireModelePlanche(JSON.parse(JSON.stringify(f.prise())))!.annotations!.escaliersV2![pose.id]!.parametres };
  }

  it("modifier la seule largeur en restituant tout le dialogue n'écrit ni rang, ni profondeur, ni vide central", async () => {
    const { affiche, p } = await reediter(d => ({ ...restituer(d), largeur: "1,1" }));
    // Les conventions sont bien montrées (rang au milieu, profondeur = largeur, vide nul), mais pas persistées.
    expect(affiche).toMatchObject({ rangPalier: "8", profondeurPalier: "1", videCentral: "0" });
    expect(p).toMatchObject({ type: "u", largeurM: 1.1 });
    for (const cle of ["contremarchesAvantPalier", "profondeurPalierM", "videCentralM"]) expect(p, cle).not.toHaveProperty(cle);
  });

  it("des valeurs de palier saisies par l'utilisateur sont écrites, y compris un vide central explicite", async () => {
    const { p } = await reediter(d => ({ ...restituer(d), rangPalier: "7", profondeurPalier: "1,2", videCentral: "0,15" }));
    expect(p).toMatchObject({ contremarchesAvantPalier: 7, profondeurPalierM: 1.2, videCentralM: 0.15 });
  });
});
