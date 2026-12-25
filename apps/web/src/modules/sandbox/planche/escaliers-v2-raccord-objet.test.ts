import { describe, expect, it } from "vitest";
import {
  ajouterNiveau, appliquerDeltaPlanche, differencePlanche, effacerEntites, empreintePlanche, estDeltaPlanche, lireEscalierNatifParOccurrence,
  lireModelePlanche, modeleVide, modifierSolFini, ouvrirObjetEscalierV2, poserEscalier, transformer, translation, v3,
  type Modele,
} from "@parcours/sandbox-planche-model";
import { annuler, enregistrer, historiqueInitial, retablir, pasDOrigine } from "./historique";
import { creerConfirmationEscalierDroitHote, type EtatHote } from "./escaliers-droit-confirmation-hote";

function ok<T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
function requis<T>(r: T | null | undefined): T {
  if (r === null || r === undefined) throw Error("résultat absent");
  return r;
}

const base = { hauteurM: 3.2, contremarches: 16, gironM: 0.30, largeurM: 1, epaisseurM: 0.1,
  materiau: "bois", contexte: "interieur", gardeCorps: { cote: "deux", hauteurM: 1 } } as const;
const courbe = { ...base, type: "courbe", rayonInterieurM: 1.5, sens: "gauche" } as const;
const helicoidal = { ...base, type: "helicoidal", hauteurM: 4.8, contremarches: 24, gironM: 0.32,
  rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 } as const;
const divergent = { ...base, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 } as const;

function fixture(h: number) {
  const bas = ok(ajouterNiveau(modeleVide(), { nom: "Départ", altitude: 1.2, hauteur: h }));
  const haut = ok(ajouterNiveau(bas.modele, { nom: "Arrivée", altitude: 1.2 + h, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0.08)).modele, haut.id, 0.08)).modele;
  const canalOfficiel = {};
  let etat: EtatHote = { planche: {}, revision: 1, canalActif: canalOfficiel, modele: m, lectureSeule: false, racine: true };
  const commits: Modele[] = [];
  const action = creerConfirmationEscalierDroitHote({ canalOfficiel, lire: () => etat,
    appliquerSiCourant: (avant, suivant, occurrence) => {
      if (avant !== etat || !suivant.racine.occurrences[occurrence]) return false;
      commits.push(suivant);
      etat = { ...etat, modele: suivant, revision: etat.revision + 1 };
      return true;
    },
  });
  return { m, action, commits, changer: (e: Partial<EtatHote>) => { etat = { ...etat, ...e }; },
    pose: { depart: bas.id, arrivee: haut.id, xM: 10, yM: -4, angleRad: Math.PI / 2 } };
}

describe("raccord natif d'étude V2 par le contrôleur de confirmation existant", () => {
  it.each([courbe, helicoidal, divergent])("pose $type en une mutation et relit la même annotation après le delta et Undo", p => {
    const f = fixture(p.hauteurM);
    const proposition = requis(f.action.preparerEtudeV2({ pose: f.pose, parametres: p }));
    expect(proposition.hauteur).toBeCloseTo(p.hauteurM);
    expect(f.commits).toHaveLength(0);
    const r = ok(f.action.confirmer(proposition.confirmation));
    expect(f.commits).toHaveLength(1);
    expect(f.action.confirmer(proposition.confirmation)).toEqual({ ok: false, motif: "confirmation_absente" });
    const apres = f.commits[0]!;
    const obj = requis(apres.annotations?.escaliersV2?.[r.id]);
    expect(obj.parametres.type).toBe(p.type);
    expect(apres.annotations?.escaliers).toBeUndefined();
    expect(apres.annotations?.gardeCorps).toBeUndefined();
    expect(apres.annotations?.dalles).toEqual(f.m.annotations?.dalles);

    const sauve = requis(lireModelePlanche(JSON.parse(JSON.stringify(apres))));
    expect(ouvrirObjetEscalierV2(sauve, obj.occurrence)).toMatchObject({ objet: { id: r.id, parametres: p }, geometrie: "intacte",
      supports: "non-evalues", tremie: "non-proposee" });
    expect(lireEscalierNatifParOccurrence(sauve, obj.occurrence)?.genre).toBe("v2-etude");
    const delta = requis(differencePlanche(f.m, sauve));
    expect(estDeltaPlanche(delta)).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(f.m, delta))).toBe(empreintePlanche(sauve));
    const inverse = requis(differencePlanche(sauve, f.m));
    expect(estDeltaPlanche(inverse)).toBe(true);
    const avant = appliquerDeltaPlanche(sauve, inverse);
    expect(empreintePlanche(avant)).toBe(empreintePlanche(f.m));
    const historique = enregistrer(historiqueInitial(f.m), sauve, "Pose de l’étude");
    expect(historique.passe).toHaveLength(1);
    const annule = requis(annuler(historique));
    expect(pasDOrigine(annule.present).modele).toBe(f.m);
    expect(requis(retablir(annule)).present.modele).toBe(sauve);
    expect(ouvrirObjetEscalierV2(avant, obj.occurrence)).toBeNull();
    expect(ouvrirObjetEscalierV2(appliquerDeltaPlanche(avant, delta), obj.occurrence)?.objet.id).toBe(r.id);

    const efface = effacerEntites(sauve, [obj.occurrence]).modele;
    expect(efface.annotations?.escaliersV2).toBeUndefined();
    expect(ouvrirObjetEscalierV2(efface, obj.occurrence)).toBeNull();
    const deplace = transformer(sauve, [obj.occurrence], translation(v3(1, 0, 0))).modele;
    expect(ouvrirObjetEscalierV2(deplace, obj.occurrence)?.geometrie).toBe("modifiee");
    const niveauChange = ok(modifierSolFini(sauve, f.pose.arrivee, 0.12)).modele;
    expect(ouvrirObjetEscalierV2(niveauChange, obj.occurrence)?.geometrie).toBe("modifiee");
  });

  it("refuse le modèle ambigu, ne confond pas un droit natif avec V2, et ne relit pas un type mal formé", () => {
    const f = fixture(courbe.hauteurM);
    const droit = ok(poserEscalier(f.m, v3(0, 0, 0), v3(6, 0, 0), { depart: f.pose.depart, arrivee: f.pose.arrivee, largeur: 1,
      contremarches: 16, paillasse: 0.18 }));
    const occ = droit.modele.annotations?.escaliers?.[droit.id]?.occurrence;
    expect(lireEscalierNatifParOccurrence(droit.modele, requis(occ))?.genre).toBe("droit");
    expect(ouvrirObjetEscalierV2(droit.modele, requis(occ))).toBeNull();
    const proposition = requis(f.action.preparerEtudeV2({ pose: f.pose, parametres: courbe }));
    const r = ok(f.action.confirmer(proposition.confirmation));
    const apres = f.commits[0]!, objet = requis(apres.annotations?.escaliersV2?.[r.id]);
    const duplique: Modele = { ...apres, annotations: { ...apres.annotations!, escaliersV2: {
      [r.id]: objet, autre: { ...objet, id: "autre" },
    } } };
    expect(lireEscalierNatifParOccurrence(duplique, objet.occurrence)).toBeNull();
    expect(lireModelePlanche(duplique)).toBeNull();
    const malforme = { ...apres, annotations: { ...apres.annotations!, escaliersV2: { [r.id]: { ...objet, parametres: { ...courbe, type: "droit" } } } } };
    expect(lireModelePlanche(malforme)).toBeNull();
    const sans = { ...apres, racine: { ...apres.racine, occurrences: {} } };
    expect(ouvrirObjetEscalierV2(sans, objet.occurrence)).toBeNull();
  });

  it("ne pose rien sans accord natif courant, ni sans niveaux ou paramètres établis", () => {
    const f = fixture(courbe.hauteurM);
    const s = { pose: f.pose, parametres: courbe };
    expect(f.action.preparerEtudeV2({ ...s, pose: { ...f.pose, depart: "absent" } })).toBeNull();
    expect(f.action.preparerEtudeV2({ ...s, parametres: { ...courbe, hauteurM: 9 } })).toBeNull();
    expect(f.action.preparerEtudeV2({ ...s, parametres: { ...courbe, rayonInterieurM: 0 } })).toBeNull();
    const p = requis(f.action.preparerEtudeV2(s));
    f.changer({ revision: 12 });
    expect(f.action.confirmer(p.confirmation)).toEqual({ ok: false, motif: "contexte_change" });
    const q = requis(f.action.preparerEtudeV2(s));
    f.action.annuler();
    expect(f.action.confirmer(q.confirmation)).toEqual({ ok: false, motif: "confirmation_absente" });
    f.changer({ lectureSeule: true });
    expect(f.action.preparerEtudeV2(s)).toBeNull();
    expect(f.commits).toHaveLength(0);
  });
});

describe("F07.4 : confirmation de forme native et journal Planche", () => {
  it("le jeton de réédition conserve l'identité, la pose, une mutation, le delta et Undo", () => {
    const f=fixture(3.2);
    const p={hauteurM:3.2, largeurM:1, epaisseurM:.08, gironM:.27, contremarches:16,
      materiau:"bois", contexte:"interieur", type:"u", sens:"gauche"} as const;
    const entree=p;
    const pose=requis(f.action.preparerEtudeV2({pose:f.pose,parametres:entree,natif:true}));
    expect(pose.faces.length).toBeGreaterThan(1);
    expect(f.commits).toHaveLength(0);
    const r=ok(f.action.confirmer(pose.confirmation));
    const m=f.commits[0]!, ancien=requis(m.annotations?.escaliersV2?.[r.id]);
    const modifier=requis(f.action.preparerEtudeV2({pose:f.pose,parametres:{...entree,largeurM:1.12},
      natif:true,edition:{id:r.id,signature:ancien.signature}}));
    expect(modifier.faces.length).toBeGreaterThan(1);
    expect(f.commits).toHaveLength(1);
    expect(f.action.confirmer(modifier.confirmation)).toEqual({ok:true,id:r.id});
    const suivant=f.commits[1]!, nouveau=requis(suivant.annotations?.escaliersV2?.[r.id]);
    expect(nouveau.occurrence).toBe(ancien.occurrence);
    expect(suivant.racine.occurrences[ancien.occurrence]).toEqual(m.racine.occurrences[ancien.occurrence]);
    expect(nouveau.parametres.largeurM).toBe(1.12);
    const delta=requis(differencePlanche(m,suivant)), inverse=requis(differencePlanche(suivant,m));
    expect(estDeltaPlanche(delta)).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(m,delta))).toBe(empreintePlanche(suivant));
    expect(empreintePlanche(appliquerDeltaPlanche(suivant,inverse))).toBe(empreintePlanche(m));
  });
});
