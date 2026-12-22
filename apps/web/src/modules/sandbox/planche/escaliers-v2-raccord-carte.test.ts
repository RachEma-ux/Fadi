import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ajouterNiveau, modeleVide, modifierSolFini, type PaquetExtension, type ValeursSaisie } from "@parcours/sandbox-planche-model";
import { traduireTexteInterface } from "../../../lib/i18n";
import { creerIdentitePlancheEscaliers } from "./escaliers-droit-confirmation-hote";
import { empreinteEscaliersActifs, lireEtudeEscalierDepuisCarte, poserEtudeEscalierDepuisCarte } from "./escaliers-droit-raccord-hote";

const paquet = JSON.parse(readFileSync(new URL("../../../../extensions/escaliers/escaliers.fadi-addon.json", import.meta.url), "utf8")) as PaquetExtension;
function ok<T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
function fixture() {
  const bas = ok(ajouterNiveau(modeleVide(), { nom:"RDC", altitude:0, hauteur:3 }));
  const haut = ok(ajouterNiveau(bas.modele, { nom:"R+1", altitude:4.8, hauteur:3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0.08)).modele, haut.id, 0.08)).modele;
  const canalOfficiel = {};
  const etat = { planche:{}, modele:m, canalActif:canalOfficiel, revision:1, racine:true, lectureSeule:false };
  let selection: readonly string[] = [];
  let panneauActif = true, poses = 0, dialogues = 0;
  const valeurs: ValeursSaisie = { depart:bas.id, arrivee:haut.id, piedX:12, piedY:-4, orientation:90,
    contremarches:16, giron:0.3, largeur:1.2, epaisseur:0.1, rayon:1.5, sens:"gauche", materiau:"bois", contexte:"interieur", confirme:true };
  const o = { paquet, canalOfficiel, donnees:{ type:"courbe", hauteurM:19 }, langue:"fr", lire:() => ({ ...etat }),
    lirePreuve:() => empreinteEscaliersActifs(paquet),
    dialoguer:async() => { dialogues++; return valeurs; },
    appliquerSiCourant:(_avant:unknown, m2:typeof m, occurrence:string) => {
      etat.modele = m2; selection = [occurrence]; poses++; return true;
    },
    selection:() => selection, panneauActif:() => panneauActif,
  };
  return { o, m, etat, valeurs, poses:() => poses, dialogues:() => dialogues,
    fermer:() => { panneauActif = false; }, changerSelection:() => { selection = []; } };
}

describe("parcours de carte Escaliers - trois études natives sans capacité D", () => {
  it("calcule la hauteur depuis les niveaux de la Planche, puis relit par la sélection hôte", async () => {
    const f = fixture();
    expect(await poserEtudeEscalierDepuisCarte(f.o)).toEqual({ ok:true, resultat:{ annule:false } });
    expect(f.poses()).toBe(1);
    const [objet] = Object.values(f.etat.modele.annotations?.escaliersV2 ?? {});
    expect(objet?.parametres.hauteurM).toBeCloseTo(4.8);
    expect(objet?.pose.angleRad).toBeCloseTo(Math.PI / 2);
    expect(await lireEtudeEscalierDepuisCarte(f.o)).toMatchObject({ ok:true, resultat:{ type:"courbe", geometrie:"intacte",
      supports:"non-evalues", tremie:"non-proposee" } });
    expect(f.etat.modele.annotations?.escaliers).toBeUndefined();
    expect(f.etat.modele.annotations?.gardeCorps).toBeUndefined();
    f.changerSelection();
    expect(await lireEtudeEscalierDepuisCarte(f.o)).toMatchObject({ ok:false });
  });

  it("ne fait jamais identifier un droit historique comme étude, ni accepter un faux paquet homonyme", async () => {
    const f = fixture();
    expect(await poserEtudeEscalierDepuisCarte({ ...f.o, donnees:{ type:"droit" } })).toMatchObject({ ok:false });
    expect(await poserEtudeEscalierDepuisCarte({ ...f.o, paquet:{ ...paquet, code:paquet.code+"\n// altération" } })).toMatchObject({ ok:false });
    expect(f.dialogues()).toBe(0);
    expect(f.etat.modele).toBe(f.m);
  });

  it("n’écrit pas après l’annulation, sans confirmation, après révision modifiée, ni après retrait de preuve", async () => {
    const f = fixture();
    expect(await poserEtudeEscalierDepuisCarte({ ...f.o, dialoguer:async() => null })).toEqual({ ok:true, resultat:{ annule:true } });
    expect(await poserEtudeEscalierDepuisCarte({ ...f.o, dialoguer:async() => ({ ...f.valeurs, confirme:false }) })).toMatchObject({ ok:false });
    expect(await poserEtudeEscalierDepuisCarte({ ...f.o, dialoguer:async() => { f.etat.revision++; return f.valeurs; } })).toMatchObject({ ok:false });
    let preuves = 0;
    expect(await poserEtudeEscalierDepuisCarte({ ...f.o, lirePreuve:async() => ++preuves === 1 ? empreinteEscaliersActifs(paquet) : null })).toMatchObject({ ok:false });
    expect(preuves).toBe(2);
    expect(f.poses()).toBe(0);
  });

  it("E11 : le refus reste précis quand l’autosauvegarde rafraîchit l’index pendant le dialogue", async () => {
    const f = fixture();
    const identite = creerIdentitePlancheEscaliers();
    let index = { courante: "P1", modifieA: "avant" };
    const lire = () => ({ ...f.etat, planche: identite(index.courante) });
    const valeurs = { ...f.valeurs, gardeRive: "principale-g", gardeHauteur: 1.04, gardeRetrait: 0.01, gardeSection: 0.04 };
    const r = await poserEtudeEscalierDepuisCarte({ ...f.o, lire, dialoguer: async () => {
      index = { ...index, modifieA: "après" };
      return valeurs;
    } });
    expect(r).toMatchObject({ ok: false, detail: expect.stringContaining("Rien n’a été créé.") });
    expect(f.poses()).toBe(0);
    expect(f.etat.modele).toBe(f.m);
  });

  it("refuse toujours une pose si une autre Planche a été ouverte pendant le dialogue", async () => {
    const f = fixture();
    const identite = creerIdentitePlancheEscaliers();
    let id = "P1";
    const lire = () => ({ ...f.etat, planche: identite(id) });
    const r = await poserEtudeEscalierDepuisCarte({ ...f.o, lire, dialoguer: async () => {
      id = "P2";
      return f.valeurs;
    } });
    expect(r).toMatchObject({ ok: false, detail: "Ouvrez Escaliers sur cette Planche en édition." });
    expect(f.poses()).toBe(0);
    expect(f.etat.modele).toBe(f.m);
  });

  it.each([
    ["fr", "Main courante et poteaux d’étude, sans remplissage", "main courante d’étude, sans remplissage", "Rien n’a été créé."],
    ["en", "Study handrail and posts, no infill", "study handrail, no infill", "Nothing was created."],
  ] as const)("E11 : catalogue, refus et retour de l’iframe en %s", async (langue, libelle, retour, refus) => {
    const f = fixture();
    const v = { ...f.valeurs, gardeRive:"principale-g", gardeHauteur:1.04, gardeRetrait:0.10, gardeSection:0.04 };
    const r = await poserEtudeEscalierDepuisCarte({ ...f.o, langue,
      dialoguer:async () => ({ ...v, gardeRetrait:0.01 }) });
    expect(r).toMatchObject({ ok:false, detail:expect.stringContaining(refus) });
    expect(f.poses()).toBe(0);
    expect(await poserEtudeEscalierDepuisCarte({ ...f.o, langue, dialoguer:async (d) => {
      const option = d.champs.find(c => c.id === "gardeRive");
      expect(option?.valeur).toBe("aucune");
      expect(await traduireTexteInterface(option!.libelle,langue)).toBe(libelle);
      return v;
    } })).toMatchObject({ ok:true });
    expect(f.poses()).toBe(1);
    expect(await lireEtudeEscalierDepuisCarte({ ...f.o, langue }))
      .toMatchObject({ ok:true, resultat:{ gardeEtude:"pose-etude", libelleGarde:retour, supports:"non-evalues" } });
  });

  it("n’offre pas une lecture retardée si la sélection ou la carte a changé", async () => {
    const f = fixture();
    expect((await poserEtudeEscalierDepuisCarte(f.o)).ok).toBe(true);
    expect(await lireEtudeEscalierDepuisCarte({ ...f.o, lirePreuve:async() => {
      f.fermer(); return empreinteEscaliersActifs(paquet);
    } })).toMatchObject({ ok:false });
    expect(f.poses()).toBe(1);
  });
});

it("simule une étude depuis la carte sans dialogue ni mutation",async()=>{
  const f=fixture();
  const r=await poserEtudeEscalierDepuisCarte({...f.o,donnees:{type:"courbe",mode:"simulation",conception:{hauteur:"2.8",nombre:"16",giron:"0.3",largeur:"1.2",rayon:"1.5",epaisseurMarche:"0.04",materiau:"bois"}}});
  expect(r).toMatchObject({ok:true,resultat:{type:"courbe",nombre:16,giron:0.3}});
  expect(f.poses()).toBe(0);
  expect(f.dialogues()).toBe(0);
});

it("V3 et E11 : le tronçon natif attend l’accord de l’aperçu et ne crée qu’un objet", async () => {
  for (const confirmer of [false, true]) {
    const f = fixture();
    let dialogues = 0;
    const r = await poserEtudeEscalierDepuisCarte({
      ...f.o,
      donnees: { type: "courbe", conception: {} },
      dialoguer: async (_demande, _mesures, apercu): Promise<ValeursSaisie | null> => {
        dialogues++;
        expect(f.etat.modele).toBe(f.m);
        if (dialogues === 1) return { ...f.valeurs, gardeRive: "principale-g", gardeHauteur: 1.04, gardeRetrait: 0.10, gardeSection: 0.04 };
        expect(apercu?.faces.length).toBeGreaterThan(16);
        return confirmer ? { confirme: true } : null;
      },
    });
    expect(r).toEqual({ ok: true, resultat: { annule: !confirmer } });
    expect(dialogues).toBe(2);
    expect(f.poses()).toBe(confirmer ? 1 : 0);
    if (confirmer) {
      const [escalier] = Object.values(f.etat.modele.annotations?.escaliersV2 ?? {});
      expect(escalier?.gardeEtude?.rive).toEqual({ volee: "principale", cote: "gauche" });
      expect(Object.keys(f.etat.modele.racine.occurrences)).toHaveLength(1);
    }
  }
});

it.each([
  ["courbe", { rayon:"1.5", giron:"0.30" }, 4.5, 1],
  ["helicoidal", { rayon:"0.35", giron:"0.30", echappeeCible:"1.2" }, 4.5, 1],
  ["divergent", { giron:"0.30", rangPalier:"8", profondeurPalier:"1.60" }, 5.8, 2],
] as const)("développe la coupe %s jusqu’au niveau fini", async (type, parametres, longueur, volees) => {
  const f = fixture();
  const r = ok(await poserEtudeEscalierDepuisCarte({ ...f.o, donnees:{ type, mode:"simulation",
    conception:{ hauteur:"2.8", nombre:"16", largeur:"1.20", epaisseurMarche:"0.04", materiau:"bois", ...parametres },
  } }));
  const s = r.resultat as { coupe: [number, number][][]; coupeDeveloppee: boolean; voleesProfil: number };
  expect(s.coupeDeveloppee).toBe(true);
  expect(s.voleesProfil).toBe(volees);
  expect(s.coupe[0]?.[0]).toEqual([0, 0]);
  expect(s.coupe.at(-1)?.at(-1)?.[0]).toBeCloseTo(longueur);
  expect(s.coupe.at(-1)?.at(-1)?.[1]).toBeCloseTo(2.8);
  expect(f.poses()).toBe(0);
});

it.each([
  ["200° explicites", { hauteur:"2.85", nombre:"16", largeur:"1.05", foulee:"0.525", rotation:"200", giron:"0.30" }],
  ["P.118 transposé en courbe", { hauteur:"5.5", nombre:"32", largeur:"1.50", giron:"0.28625" }],
] as const)("refuse la pose de la simulation hors rotation : %s", async (_cas, donnees) => {
  const f = fixture();
  const conception = { rayon:"1.5", epaisseurMarche:"0.04", materiau:"bois", ...donnees };
  expect(await poserEtudeEscalierDepuisCarte({ ...f.o, donnees:{type:"courbe",mode:"simulation",conception} }))
    .toEqual({ok:true,resultat:{erreur:"rotation"}});
  expect(await poserEtudeEscalierDepuisCarte({ ...f.o, donnees:{type:"courbe",conception} }))
    .toMatchObject({ok:false,detail:expect.stringContaining("rotation")});
  expect(f.dialogues()).toBe(0);
  expect(f.etat.modele).toBe(f.m);
});

it("propose la rotation calculée à 120° puis indique la rotation réelle de l’aperçu", async () => {
  const f = fixture();
  const conception = { hauteur:"2.85", nombre:"16", largeur:"1.05", rayon:"1.5", foulee:"0.525", rotation:"120", giron:"0.30", epaisseurMarche:"0.04", materiau:"bois" };
  let confirmations = 0;
  const v = await poserEtudeEscalierDepuisCarte({ ...f.o, donnees:{type:"courbe",conception},
    dialoguer:async (demande, recapitulatif, apercu): Promise<ValeursSaisie | null> => {
      if (recapitulatif) {
        confirmations++;
        expect(recapitulatif).toContain("Rotation réelle : 120°");
        expect(apercu?.faces.length).toBeGreaterThan(0);
        return { confirme:true };
      }
      const giron = demande.champs.find(c => c.id === "giron")!.valeur as number;
      expect(giron).toBeCloseTo(0.282743,6);
      return { ...f.valeurs, largeur:1.05, rayon:1.5, foulee:0.525, giron };
    },
  });
  expect(v).toEqual({ok:true,resultat:{annule:false}});
  expect(confirmations).toBe(1);
  expect(f.poses()).toBe(1);
});
