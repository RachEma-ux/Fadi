import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT, type Mur, type ReglagesPlanche } from "./annotations.js";
import { poserDalle } from "./dalles.js";
import { appliquerDeltaPlanche, differencePlanche } from "./delta.js";
import { deplacer, ajouterRectangle, eclater, grouper, modeleVide, modifierAnnotations, type DonneesExtensions, type Modele, type Occurrence } from "./geometrie-libre.js";
import type { Fond } from "./fonds.js";
import type { MenuiserieGeneree } from "./menuiseries-generees.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { aContenuSite, CREDIT_A_DEMANDER, marquerSiteImporte, mentionsTerrainSite, repererCredits } from "./origine-objets.js";
import { exporterIfcStructure } from "./ifc-structure.js";
import { empreinteFaces } from "./preuve-ouvrage.js";
import { avecPositionDe, deltaPartage, lirePositionAnnoncee, memePositionPartagee, modelePartage, poseHorsAnnonce, positionPartagee, proprietesNonPartagees, rendreReserve } from "./partage-session.js";
import { jeuxProprietesDe, poserProprieteIfc } from "./proprietes-ifc.js";
import { v3 } from "./vecteur.js";

const PRIVES = ["12 rue Témoin", "PARCELLE-118", "LIEU-TEMOIN", "33.6543", "NOTE-TIERCE", "ADRESSE-OBJET", "432109.5"];
const reglages = (m: Modele, r: Partial<ReglagesPlanche>) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), ...r }; }).modele;
const donner = (m: Modele, donnees: DonneesExtensions): Modele => ({ ...m, racine: { ...m.racine, occurrences: Object.fromEntries(Object.entries(m.racine.occurrences).map(([id, o]) => [id, { ...o, donnees }])) } });

function dessinHote(): Modele {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]).modele;
  return reglages(donner(g, { bois: { origine: { easting: 432109.5 }, couleur: "bleu" }, tierce: { fiche: { Adresse: "ADRESSE-OBJET" } } }), {
    ficheProjet: { maitreOuvrage: "Client", adresse: "12 rue Témoin", parcelle: "PARCELLE-118" },
    emplacement: { latitude: 1, longitude: 2, nord: 0, lieu: "LIEU-TEMOIN" },
    donneesExtensions: { "planche-c5-revue": { reglage: 3, vue: { latitude: 33.6543 } }, tierce: { note: "NOTE-TIERCE" } },
  });
}
const fuites = (v: unknown) => { const s = typeof v === "string" ? v : JSON.stringify(v); return PRIVES.filter((x) => s.includes(x)); };

let tires = 0;
/** Repères distincts et lisibles à la place du tirage au hasard. */
const tirer = (): string => (++tires).toString(16).padStart(32, "0");

describe("ce qu'une session de dessin transmet aux invités", () => {
  it("retire l'adresse, la parcelle, le lieu et les données d'extension qui situent ; le reste passe", () => {
    const m = dessinHote(), p = modelePartage(m, "emplacement");
    expect(fuites(m)).toEqual(PRIVES);
    expect(fuites(p)).toEqual([]);
    const r = p.annotations!.reglages!;
    expect(r.ficheProjet).toEqual({ maitreOuvrage: "Client" });
    expect(r.emplacement).toEqual({ latitude: 1, longitude: 2, nord: 0 }); // annoncé à l'hôte avant l'ouverture
    expect(r.donneesExtensions).toEqual({ "planche-c5-revue": { reglage: 3 } });
    expect(Object.values(p.racine.occurrences)[0]!.donnees).toEqual({ bois: { couleur: "bleu" } });
    expect(p.racine.faces).toBe(m.racine.faces);
    expect(modelePartage(p, "emplacement")).toBe(p); // rien à retirer : le même dessin, donc aucune différence inventée
    expect(modelePartage(modeleVide(), null).annotations?.reglages).toBeUndefined();
  });

  it("repère de terrain ou imbrication profonde : retenus", () => {
    let profond: unknown = { x: 1 };
    for (let i = 0; i < 40; i++) profond = { x: profond };
    const p = modelePartage(reglages(modeleVide(), { donneesExtensions: { "planche-c3-dossier": { a: { repere: "geographic", x: 1 }, b: profond, c: [{ "co-ordonnées": 1 }, { Coordonnées: [1, 2] }], d: 4 } } }), "les-deux");
    expect(p.annotations!.reglages!.donneesExtensions).toEqual({ "planche-c3-dossier": { d: 4 } });
  });

  it("assemblage bois (F08.10) : cotes propres à la pièce, transmis en entier ; un champ ajouté qui situe reste chez l'hôte", () => {
    const part = {
      id: "a1", type: "tenon", role: "a", parametres: { epaisseur: 0.012, largeur: 0.048, longueur: 0.04, decalage: 0, jeu: 0.0002, fond: 0.001 },
      relatif: [0, 1, 0, -0.03, 0, 0, 1, 0, 1, 0, 0, -0.45, 0, 0, 0, 1],
      usinages: [{ op: "+", contour: [{ x: 0, y: 0.006, z: -0.024 }, { x: 0, y: 0.006, z: 0.024 }, { x: 0, y: -0.006, z: 0.024 }], vecteur: { x: -0.04, y: 0, z: 0 } }],
      ajout: { axe: 0, bout: -1, valeur: 0.04 },
    };
    const poser = (d: DonneesExtensions): Modele => {
      const m = modeleVide(), g = ajouterRectangle(m, v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
      const c = grouper(g, [...Object.keys(g.racine.faces), ...Object.keys(g.racine.aretes)]).modele;
      return { ...c, definitions: Object.fromEntries(Object.entries(c.definitions).map(([id, x]) => [id, { ...x, donnees: d }])) };
    };
    const donnees = { "bois-assemblages": { format: "bois-assemblages/1", assemblages: [part] } } as DonneesExtensions;
    expect(Object.values(modelePartage(poser(donnees), null).definitions)[0]!.donnees).toEqual(donnees);
    const situe = modelePartage(poser({ "bois-assemblages": { ...donnees["bois-assemblages"], adresse: "12 rue Témoin" } }), null);
    expect(fuites(situe)).toEqual([]);
  });

  it("une opération suit la même règle, et mène au même dessin", () => {
    const vide = modeleVide(), m = dessinHote(), d = differencePlanche(vide, m)!;
    expect(fuites(d)).toEqual(PRIVES);
    const p = deltaPartage(d, "emplacement");
    expect(fuites(p)).toEqual([]);
    expect(differencePlanche(appliquerDeltaPlanche(vide, p), modelePartage(m, "emplacement"))).toBeNull();
    const retrait = differencePlanche(m, vide)!;
    expect(differencePlanche(appliquerDeltaPlanche(modelePartage(m, "emplacement"), deltaPartage(retrait, "emplacement")), modelePartage(vide, "emplacement"))).toBeNull();
  });

  it("refus par défaut : hôte muet, rien ne situe le terrain, ni maintenant ni plus tard ; l'hôte garde tout", () => {
    const geo = { fichier: "ortho-2611111.jgw", systeme: "EPSG:2056", coefficients: [0.1, 0, 0, -0.1, 2611111.5, 1222222.5] };
    const fond = (id: string, plus: object) => ({ id, nom: id, image: "data:image/png;base64,AAAA", largeurPx: 1, hauteurPx: 1, altitude: 0, pose: {}, cale: true, verrouille: false, opacite: 1, methode: "points", longueur: null, points: [], ...plus }) as unknown as Fond;
    const nu = donner(dessinHote(), { "contexte-site": { emprise: [-7.77, 33.61, -7.76, 33.62], attribution: "OSM" }, "terrain-site": { bbox: [1, 2] }, bois: { format: "caisson/1", emprise: [-7.77, 33.61] }, inconnue: { note: "NOTE-NOUVELLE" } });
    const { emplacement: _e, ...r } = nu.annotations!.reglages!;
    const m = { ...nu, annotations: { ...nu.annotations!, reglages: { ...r, reglageFutur: "REGLAGE-FUTUR" }, fonds: { f1: fond("f1", { geo }), f2: fond("f2", {}) }, sectionFuture: { x: "SECTION-FUTURE" } } } as unknown as Modele;
    const annonce = positionPartagee(m);
    expect(annonce).toBeNull();
    const cachees = [...PRIVES, "2611111", "1222222", "33.61", "NOTE-NOUVELLE", "REGLAGE-FUTUR", "SECTION-FUTURE"];
    const vues = (v: unknown) => cachees.filter((x) => JSON.stringify(v).includes(x));
    const p = modelePartage(m, annonce);
    expect(vues(p)).toEqual([]);
    expect(Object.keys(p.annotations!.fonds!)).toEqual(["f2"]);
    expect(Object.values(p.racine.occurrences)[0]!.donnees).toEqual({ bois: { format: "caisson/1" } });
    expect(vues(deltaPartage(differencePlanche(modeleVide(), m)!, annonce))).toEqual([]);
    // Posés pendant la session : l'annonce n'a pas changé, ils ne partent pas non plus.
    const pdb = { e: 2611111.5, n: 1222222.5, systeme: "EPSG:2056", rotation: 0 };
    const pose = reglages(m, { pointDeBase: pdb, emplacement: { latitude: 33.61, longitude: 2, nord: 0 } });
    expect(vues(modelePartage(pose, annonce))).toEqual([]);
    const d = differencePlanche(m, pose)!;
    expect(vues(deltaPartage(d, annonce))).toEqual([]);
    expect([null, "point", "emplacement", "les-deux"].map((x) => poseHorsAnnonce(d, lirePositionAnnoncee(x)))).toEqual([true, true, true, false]);
    // Fond calé pendant la session : il quitte le dessin transmis, pas celui de l'hôte.
    const cale = { ...pose, annotations: { ...pose.annotations!, fonds: { ...pose.annotations!.fonds, f2: fond("f2", { geo }) } } };
    expect(Object.keys(appliquerDeltaPlanche(p, deltaPartage(differencePlanche(m, cale)!, annonce)).annotations!.fonds ?? {})).toEqual([]);
    expect(rendreReserve(modelePartage(cale, annonce), cale, annonce)).toEqual(cale);
    // Des réglages retirés par un invité ne font rien perdre à l'hôte.
    const { reglages: _r, ...sans } = modelePartage(cale, annonce).annotations!;
    const rendu = rendreReserve({ ...modelePartage(cale, annonce), annotations: sans }, cale, annonce).annotations!.reglages!;
    expect(rendu.pointDeBase).toEqual(pdb);
    expect(rendu.ficheProjet).toEqual({ adresse: "12 rue Témoin", parcelle: "PARCELLE-118" });
  });

  it("position annoncée : le point de base emporte les fonds calés, l'Emplacement emporte le contexte du site ; une annonce inconnue vaut refus", () => {
    const m = reglages(donner(dessinHote(), { "contexte-site": { emprise: [1, 2, 3, 4] }, "limite-cadastrale": { base: 1 } }), { pointDeBase: { e: 1, n: 2, systeme: "EPSG:26191", rotation: 0 } });
    const avecFond = { ...m, annotations: { ...m.annotations!, fonds: { f1: { id: "f1", geo: { systeme: "EPSG:26191" } } as unknown as Fond } } };
    const vu = (x: unknown) => { const p = modelePartage(avecFond, lirePositionAnnoncee(x)), r = p.annotations!.reglages!; return [!!r.pointDeBase, !!r.emplacement, Object.keys(p.annotations!.fonds!).length, Object.keys(Object.values(p.racine.occurrences)[0]!.donnees ?? {})]; };
    expect(vu("les-deux")).toEqual([true, true, 1, ["contexte-site"]]);
    expect(vu("point")).toEqual([true, false, 1, []]);
    expect(vu("emplacement")).toEqual([false, true, 0, ["contexte-site"]]);
    for (const x of [null, undefined, "autre", true, {}]) expect(vu(x)).toEqual([false, false, 0, []]);
  });

  it("l'hôte retrouve ses valeurs sur le dessin rendu par la session ; un objet retiré le reste", () => {
    const m = dessinHote(), p = modelePartage(m, "emplacement");
    expect(differencePlanche(rendreReserve(p, m, "emplacement"), m)).toBeNull();
    const change = reglages(p, { ficheProjet: { maitreOuvrage: "Autre client" } }), r = rendreReserve(change, m, "emplacement").annotations!.reglages!;
    expect(r.ficheProjet).toEqual({ maitreOuvrage: "Autre client", adresse: "12 rue Témoin", parcelle: "PARCELLE-118" });
    const vide = { ...p, racine: modeleVide().racine };
    expect(rendreReserve(vide, m, "emplacement").racine).toBe(vide.racine);
    const invite = modeleVide();
    expect(rendreReserve(p, invite, "emplacement")).toBe(p); // un invité n'a rien à rendre
  });

  describe("propriétés IFC : seuls les oui ou non et les mesures de l'ouvrage partent", () => {
    const LUES = { Pset_WallCommon: { IsExternal: "vrai", Commentaire: "SECRET-A" }, Localisation: { Rue: "SECRET-B", X_MN95: "SECRET-C" }, Qto_WallBaseQuantities: { Length: "4" } };
    const TYPES = { Pset_WallCommon: { IsExternal: "IFCBOOLEAN", Commentaire: "IFCLABEL" }, Localisation: { Rue: "IFCLABEL" } };
    const importe = (): Modele => {
      const m = dessinHote();
      return { ...m, definitions: Object.fromEntries(Object.entries(m.definitions).map(([id, d]) => [id, { ...d, donnees: { ifc: { globalId: null, classe: "IfcWall", etage: "Rez", proprietes: LUES, types: TYPES, cleFuture: "SECRET-D" } } }])) };
    };
    const saisi = (): Modele => {
      const m = importe(), id = Object.keys(m.definitions)[0]!;
      return { ...m, definitions: { ...m.definitions, [id]: { ...m.definitions[id]!, proprietesIfc: jeuxProprietesDe(m, id) } } };
    };
    it.each([["lues à l'import", importe], ["saisies", saisi]] as const)("%s : rien de libre chez l'invité, IFC compris ; compté ; rendu à l'hôte", (_cas, faire) => {
      const m = faire(), id = Object.keys(m.definitions)[0]!, p = modelePartage(m, "les-deux");
      expect(JSON.stringify(m)).toContain("SECRET-B");
      expect(JSON.stringify(p)).not.toContain("SECRET");
      expect(JSON.stringify(deltaPartage(differencePlanche(modeleVide(), m)!, "les-deux"))).not.toContain("SECRET");
      expect(exporterIfcStructure(p, { schema: "IFC4", georef: false, nom: "Invité", maintenant: new Date(0), reference: null }).contenu).not.toContain("SECRET");
      expect(jeuxProprietesDe(p, id).map((j) => [j.nom, j.proprietes.map((x) => x.nom)])).toEqual([["Pset_WallCommon", ["IsExternal"]], ["Qto_WallBaseQuantities", ["Length"]]]);
      expect(proprietesNonPartagees(m)).toBe(3);
      expect(proprietesNonPartagees(p)).toBe(0);
      expect(modelePartage(p, "les-deux")).toBe(p);
      expect(differencePlanche(rendreReserve(p, m, "les-deux"), m)).toBeNull();
    });
    /** Un objet d'une classe donnée avec un seul jeu ; ce qu'en reçoit l'invité. */
    const recu = (classe: string, jeu: string, proprietes: Record<string, unknown>) => {
      const m = dessinHote(), [id, d] = Object.entries(m.definitions)[0]!;
      const h: Modele = { ...m, definitions: { ...m.definitions, [id]: { ...d, donnees: { ifc: { classe, proprietes: { [jeu]: proprietes } } } } } };
      const p = modelePartage(h, null);
      expect(modelePartage(p, null)).toBe(p);
      expect(differencePlanche(rendreReserve(p, h, null), h)).toBeNull();
      return Object.fromEntries(jeuxProprietesDe(p, id).flatMap((j) => j.proprietes.map((x) => [x.nom, x.valeur])));
    };
    it("la valeur est contrôlée, pas seulement le nom : ni texte ni grande valeur sous un nom admis", () => {
      expect(recu("IfcWall", "Pset_WallCommon", { Reference: "TEXTE", Status: "TEXTE", FireRating: "TEXTE", IsExternal: "TEXTE", LoadBearing: "faux", ThermalTransmittance: "TEXTE" })).toEqual({ LoadBearing: "faux" });
      expect(recu("IfcWall", "Qto_WallBaseQuantities", { Length: "2600000.5", Height: "3", Width: "1e9", GrossVolume: "0x10", NetVolume: "12.5" })).toEqual({ Height: "3", NetVolume: "12.5" });
    });
    it("le jeu doit être celui de la classe ; un site ou un bâtiment n'envoie rien", () => {
      expect(recu("IfcWallStandardCase", "Pset_WallCommon", { IsExternal: "vrai" })).toEqual({ IsExternal: "vrai" });
      expect(recu("IfcSlab", "Pset_WallCommon", { IsExternal: "vrai" })).toEqual({});
      for (const c of ["IfcSite", "IfcBuilding", "IfcBuildingStorey"]) expect(recu(c, "BaseQuantities", { Height: "3" })).toEqual({});
    });
    it("l'invité change une propriété transmise : l'hôte la reçoit et garde les siennes", () => {
      const m = importe(), id = Object.keys(m.definitions)[0]!, p = modelePartage(m, null), occ = Object.keys(p.racine.occurrences)[0]!;
      const change = poserProprieteIfc(p, occ, { jeu: "Pset_WallCommon", nom: "IsExternal", genre: "booleen", valeur: "non" });
      if (!change.ok) throw new Error(change.erreur);
      const r = rendreReserve(change.modele, m, null), jeux = jeuxProprietesDe(r, id);
      expect(jeux.find((j) => j.nom === "Pset_WallCommon")!.proprietes.map((x) => [x.nom, x.valeur])).toEqual([["IsExternal", false], ["Commentaire", "SECRET-A"]]);
      expect(jeux.find((j) => j.nom === "Localisation")!.proprietes).toHaveLength(2);
      expect(differencePlanche(modelePartage(r, null), change.modele)).toBeNull();
    });
  });

  it("contours d'une étude sans calage, éclatés : la mise en garde suit le dessin chez l'invité", () => {
    const origine = { "origine-objets": { objet: [{ site: true, contoursCales: false }] } };
    const recu = modelePartage(donner(dessinHote(), origine), "emplacement");
    expect(Object.values(recu.racine.occurrences).map((o) => o.donnees)).toEqual([origine]);
  });

  it("origine d'un import : elle suit le dessin chez l'invité, sans rien d'autre que des classes", () => {
    const m = dessinHote(), [id, d] = Object.entries(m.definitions)[0]!;
    const poser = (origine: unknown, objets: Record<string, unknown>): Modele => ({ ...m, definitions: { ...m.definitions, [id]: { ...d, donnees: { ifc: { classe: "IfcSlab", origine }, "origine-objets": objets } } } });
    const origine = { classe: "IFCSLAB", parents: ["IFCSITE"], batiment: false, faces: empreinteFaces(d.contenu) }, objets = { objet: [{ site: true, classes: ["IfcSlab", "IFCSLAB"], parents: ["IFCSITE"] }] };
    const sain = marquerSiteImporte(poser(origine, objets)), recu = modelePartage(sain, null);
    expect(recu.definitions[id]!.donnees).toEqual(sain.definitions[id]!.donnees);
    expect(aContenuSite(recu)).toBe(true);
    const { definitions: _d, ...marque } = recu;
    expect(aContenuSite({ ...marque, definitions: {} } as Modele)).toBe(true);
    for (const texte of ["33.58, -7.61", "12 rue des Lilas", "IfcSlab 33.58"]) {
      const h = poser({ ...origine, parents: [texte] }, { objet: [{ classes: [texte] }], autre: [texte] });
      expect(JSON.stringify(modelePartage(h, null))).not.toContain(texte);
      expect(rendreReserve(modelePartage(h, null), h, null)).toEqual(h);
    }
  });

  it("crédit du relief : la mise en garde part toujours, le crédit avec l'emplacement seulement, sinon une phrase neutre ; l'hôte garde tout", () => {
    const m = dessinHote(), [id, d] = Object.entries(m.definitions)[0]!, credit = "© Source témoin";
    const h: Modele = { ...m, definitions: { ...m.definitions, [id]: { ...d, donnees: { "origine-objets": { objet: [{ site: true, credits: [credit] }, { credits: [credit] }] } } } } };
    const recu = modelePartage(h, null);
    expect(recu.definitions[id]!.donnees).toEqual({ "origine-objets": { objet: [{ site: true, credits: [CREDIT_A_DEMANDER] }, { credits: [CREDIT_A_DEMANDER] }] } });
    expect(mentionsTerrainSite(recu)).toEqual([CREDIT_A_DEMANDER]);
    expect(modelePartage(recu, null)).toBe(recu);
    expect(JSON.stringify(modelePartage(h, "emplacement"))).toContain(credit);
    for (const p of [null, "emplacement"] as const) expect(rendreReserve(modelePartage(h, p), h, p)).toEqual(h);
    // Origine ajoutée par l'invité : gardée à côté des crédits de l'hôte, même quand l'hôte n'avait que des crédits.
    const ajout = { site: true, classes: ["IFCSITE"], parents: [] };
    for (const avant of [[{ site: true, credits: [credit] }], [{ credits: [credit] }]]) {
      const hote: Modele = { ...m, definitions: { ...m.definitions, [id]: { ...d, donnees: { "origine-objets": { objet: avant } } } } };
      const chez = modelePartage(hote, null), dc = chez.definitions[id]!;
      const lues = ((dc.donnees?.["origine-objets"] as { objet?: unknown[] } | undefined)?.objet) ?? [];
      const rendu: Modele = { ...chez, definitions: { ...chez.definitions, [id]: { ...dc, donnees: { ...dc.donnees, "origine-objets": { objet: [...lues, ajout] } } } } };
      expect(rendreReserve(rendu, hote, null).definitions[id]!.donnees).toEqual({ "origine-objets": { objet: [...avant, ajout] } });
    }
  });

  it("terrain chargé retenu : l'invité lit la phrase neutre, sans source ni position ; l'hôte ne la reçoit pas en retour", () => {
    const m = dessinHote(), id = Object.keys(m.racine.occurrences)[0]!, o = m.racine.occurrences[id]!;
    const terrain = { sources: [{ attribution: "© Source témoin" }], lon: -7.61 };
    for (const donnees of [{ "terrain-site": terrain }, { "terrain-site": terrain, "origine-objets": { objet: [{ site: true }] } }]) {
      const h: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [id]: { ...o, donnees } } } };
      const recu = modelePartage(h, null);
      expect(mentionsTerrainSite(recu)).toEqual([CREDIT_A_DEMANDER]);
      expect(JSON.stringify(recu)).not.toMatch(/témoin|7\.61|terrain-site/);
      expect(modelePartage(recu, null)).toBe(recu);
      expect(rendreReserve(recu, h, null)).toEqual(h);
      expect(mentionsTerrainSite(modelePartage(h, "emplacement"))).toEqual(["© Source témoin"]);
    }
  });

  it("relief copié, groupé ou éclaté par un invité : l'hôte y retrouve ses crédits, jamais la phrase neutre", () => {
    const m = dessinHote(), id = Object.keys(m.racine.occurrences)[0]!, o = m.racine.occurrences[id]!, credit = "© Source témoin";
    const terrain = { "terrain-site": { sources: [{ attribution: credit }], lon: -7.61 } }, suivi = { "origine-objets": { objet: [{ site: true, credits: [credit] }] } };
    for (const donnees of [terrain, suivi]) for (const masquee of [false, true]) {
      const h = repererCredits({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [id]: { ...o, donnees, ...(masquee ? { masquee } : {}) } } } }, tirer);
      const recu = modelePartage(h, null), chez = recu.racine.occurrences[id]!;
      const copie: Modele = { ...recu, racine: { ...recu.racine, occurrences: { ...recu.racine.occurrences, copie: { ...chez, id: "copie" } } } };
      const { [id]: _o, ...sansOriginal } = copie.racine.occurrences;
      const groupe = grouper(recu, [id], { nom: "Groupe", genre: "groupe" }).modele;
      const eclate = eclater(recu, id).modele;
      expect(eclate.racine.occurrences[id]).toBeUndefined();
      for (const [geste, rendu] of Object.entries({ copie, deplace: { ...copie, racine: { ...copie.racine, occurrences: sansOriginal } }, groupe, eclate, "groupe éclaté": eclater(groupe, Object.keys(groupe.racine.occurrences)[0]!).modele })) {
        const chezHote = rendreReserve(rendu, h, null), texte = JSON.stringify(chezHote);
        expect(texte, geste).toContain(credit);
        expect(texte, geste).not.toContain(CREDIT_A_DEMANDER);
        expect(JSON.stringify(modelePartage(chezHote, null)), geste).not.toMatch(/témoin|7\.61/);
        if (!masquee) expect(mentionsTerrainSite(chezHote), geste).toEqual([credit]);
      }
    }
  });

  describe("crédit de chacun : le repère décide, jamais un autre relief", () => {
    const A = "© Source A", B = "© Source B", terrain = (credit: string) => ({ "terrain-site": { sources: [{ attribution: credit }], lon: -7.61 } });
    const lu = (credit: string) => ({ "origine-objets": { objet: [{ credits: [credit] }] } });
    /** Pose `donnees` sur une copie de l'objet du dessin, sous l'identifiant donné. */
    const poser = (m: Modele, id: string, donnees: NonNullable<Modele["racine"]["occurrences"][string]["donnees"]>): Modele => {
      const o = Object.values(dessinHote().racine.occurrences)[0]!;
      return { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [id]: { ...o, id, donnees } } } };
    };
    const seul = (m: Modele, id: string): readonly string[] => mentionsTerrainSite({ ...m, racine: { ...m.racine, occurrences: { [id]: m.racine.occurrences[id]! } } });
    const copier = (m: Modele, de: string, vers: string): Modele => ({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [vers]: { ...m.racine.occurrences[de]!, id: vers } } } });

    it("relief de l'hôte et relief de l'invité : chacun garde le sien, lit la phrase sur l'autre, copies comprises", () => {
      for (const deHote of [terrain(A), lu(A)]) {
        const hote = repererCredits(poser(dessinHote(), "ra", deHote), tirer), base = modelePartage(hote, null);
        const invite = repererCredits(poser(rendreReserve(base, base, null), "rb", lu(B)), tirer);
        const session = copier(copier(modelePartage(invite, null), "ra", "ca"), "rb", "cb");
        expect(JSON.stringify(session)).not.toMatch(/Source [AB]|7\.61/);
        const chezHote = rendreReserve(session, hote, null), chezInvite = rendreReserve(session, invite, null);
        for (const id of ["ra", "ca"]) { expect(seul(chezHote, id)).toEqual([A]); expect(seul(chezInvite, id)).toEqual([CREDIT_A_DEMANDER]); }
        for (const id of ["rb", "cb"]) { expect(seul(chezHote, id)).toEqual([CREDIT_A_DEMANDER]); expect(seul(chezInvite, id)).toEqual([B]); }
        expect(mentionsTerrainSite(chezHote)).toEqual([A, CREDIT_A_DEMANDER]);
        // Rendu, le dessin repart tel que la session l'a : aucune opération ne naît de la seule lecture.
        expect(differencePlanche(session, modelePartage(chezHote, null))).toBeNull();
        expect(differencePlanche(session, modelePartage(chezInvite, null))).toBeNull();
      }
    });

    it("reliefs de l'hôte et de l'invité groupés puis éclatés ensemble, faces nues comprises : aucun crédit ne passe à l'autre", () => {
      const hote = repererCredits(poser(dessinHote(), "ra", terrain(A)), tirer);
      const invite = repererCredits(deplacer(poser(modelePartage(hote, null), "rb", lu(B)), ["rb"], v3(50, 0, 0)).modele, tirer);
      const groupe = grouper(modelePartage(invite, null), ["ra", "rb"], { nom: "Groupe", genre: "groupe" }).modele;
      let nu = eclater(groupe, Object.keys(groupe.racine.occurrences).find((x) => !invite.racine.occurrences[x])!).modele;
      for (const id of Object.keys(nu.racine.occurrences).filter((x) => mentionsTerrainSite({ ...nu, racine: { ...nu.racine, occurrences: { [x]: nu.racine.occurrences[x]! } } }).length)) nu = eclater(nu, id).modele;
      for (const session of [groupe, nu]) {
        expect([...mentionsTerrainSite(rendreReserve(session, hote, null))].sort()).toEqual([CREDIT_A_DEMANDER, A].sort());
        expect([...mentionsTerrainSite(rendreReserve(session, invite, null))].sort()).toEqual([CREDIT_A_DEMANDER, B].sort());
      }
    });

    it("hôte à deux reliefs dont un seul est copié : la copie reprend le crédit du sien", () => {
      const hote = repererCredits(poser(poser(dessinHote(), "r1", terrain(A)), "r2", terrain(B)), tirer);
      const chezHote = rendreReserve(copier(modelePartage(hote, null), "r2", "copie"), hote, null);
      expect(seul(chezHote, "copie")).toEqual([B]);
      expect(seul(chezHote, "r1")).toEqual([A]);
      expect(seul(chezHote, "r2")).toEqual([B]);
    });

    it("repère absent, inconnu ou porté par deux crédits différents : la phrase reste", () => {
      const sans = poser(dessinHote(), "ra", terrain(A)), avec = repererCredits(sans, tirer);
      expect(seul(rendreReserve(copier(modelePartage(sans, null), "ra", "copie"), sans, null), "copie")).toEqual([CREDIT_A_DEMANDER]);
      expect(seul(rendreReserve(copier(modelePartage(avec, null), "ra", "copie"), repererCredits(sans, tirer), null), "copie")).toEqual([CREDIT_A_DEMANDER]);
      const repere = (avec.racine.occurrences["ra"]!.donnees!["terrain-site"] as { repereCredit: string }).repereCredit;
      const ambigu = poser(avec, "rb", { "origine-objets": { objet: [{ credits: [B], repereCredit: repere }] } });
      expect(seul(rendreReserve(copier(modelePartage(avec, null), "ra", "copie"), ambigu, null), "copie")).toEqual([CREDIT_A_DEMANDER]);
    });

    it("un repère est un numéro tiré au hasard : ni texte, ni position ; posé une fois", () => {
      const h = repererCredits(poser(dessinHote(), "ra", lu(A)), tirer);
      expect(repererCredits(h, () => { throw new Error("déjà posé"); })).toBe(h);
      for (const texte of ["33.58, -7.61", "© Source A", "0".repeat(31)]) {
        const recu = modelePartage(poser(dessinHote(), "ra", { "origine-objets": { objet: [{ site: true, credits: [A], repereCredit: texte }] } }), null);
        expect(JSON.stringify(recu)).not.toContain(texte);
      }
    });
  });

  it("empreinte des faces : à jour, elle part ; périmée, elle reste chez l'hôte et lui revient", () => {
    const m = dessinHote(), [id, d] = Object.entries(m.definitions)[0]!, sommets = Object.keys(d.contenu.sommets);
    const deplacer = (x: Modele, dx: number): Modele => {
      const y = x.definitions[id]!;
      return { ...x, definitions: { ...x.definitions, [id]: { ...y, contenu: { ...y.contenu, sommets: Object.fromEntries(Object.entries(y.contenu.sommets).map(([k, v]) => [k, { ...v, position: { ...v.position, x: v.position.x + dx } }])) } } } } as Modele;
    };
    expect(sommets.length).toBeGreaterThan(0);
    const faces = empreinteFaces(d.contenu), origine = { classe: "IFCWALL", parents: [], batiment: true, faces };
    const pose = { ...m, definitions: { ...m.definitions, [id]: { ...d, classeIfc: { classe: "IfcWall", faces }, donnees: { ifc: { classe: "IfcWall", origine } } } } } as Modele;
    expect(modelePartage(pose, null).definitions[id]!.classeIfc).toEqual({ classe: "IfcWall", faces });
    expect(JSON.stringify(modelePartage(pose, null).definitions[id]!.donnees)).toContain(faces);

    const recentre = deplacer(pose, -1000), recu = modelePartage(recentre, "les-deux");
    expect(JSON.stringify(recu)).not.toContain(faces);
    expect(recu.definitions[id]!.classeIfc).toEqual({ classe: "IfcWall" });
    expect(recu.definitions[id]!.donnees).toEqual({ ifc: { classe: "IfcWall", origine: { classe: "IFCWALL", parents: [], batiment: true } } });
    expect(rendreReserve(recu, recentre, "les-deux")).toEqual(recentre);
    expect(JSON.stringify(deltaPartage(differencePlanche(m, recentre)!, "les-deux"))).not.toContain(faces);
    // Les opérations de l'hôte et de l'invité rendent le même dessin transmis.
    expect(differencePlanche(modelePartage(rendreReserve(recu, recentre, null), null), modelePartage(recentre, null))).toBeNull();
    // Reclassé par l'invité : l'empreinte de l'ancienne classe ne prouve pas la nouvelle.
    const reclasse = { ...recu, definitions: { ...recu.definitions, [id]: { ...recu.definitions[id]!, classeIfc: { classe: "IfcSlab" } } } } as Modele;
    expect(rendreReserve(reclasse, recentre, "les-deux").definitions[id]!.classeIfc).toEqual({ classe: "IfcSlab" });
  });

  it("fiche d'un ouvrage modifié à la main : son ancienne place reste chez l'hôte, et lui revient", () => {
    const p = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
    const pose = poserMurs(modeleVide(), [[v3(777.125, 0, 0), v3(782.125, 0, 0)], [v3(777.125, 9, 0), v3(782.125, 9, 0)]], p);
    if (!pose.ok) throw new Error(pose.erreur);
    const n = ajouterNiveau(pose.modele, { nom: "RDC", altitude: 0, hauteur: 3 });
    if (!n.ok) throw new Error(n.erreur);
    const dalle = poserDalle(n.modele, [v3(777.125, 20, 0), v3(782.125, 20, 0), v3(782.125, 24, 0), v3(777.125, 24, 0)], [], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, n.modele.annotations!.niveaux![n.id]!);
    if (!dalle.ok) throw new Error(dalle.erreur);
    const m = dalle.modele, [mur, autre] = Object.values(m.annotations!.murs!) as [Mur, Mur], place = "777";
    expect(modelePartage(m, null)).toBe(m);
    // Peint ou verrouillé : la fiche décrit toujours l'ouvrage.
    const occ = (x: Modele, id: string, f: (o: Occurrence) => Occurrence): Modele => ({ ...x, racine: { ...x.racine, occurrences: { ...x.racine.occurrences, [id]: f(x.racine.occurrences[id]!) } } });
    expect(modelePartage(occ(m, mur.occurrence, (o) => ({ ...o, verrouille: true })), null).annotations!.murs![mur.id]).toEqual(mur);

    // Déplacé par son groupe, ou de l'intérieur.
    const def = m.racine.occurrences[mur.occurrence]!.definition;
    const hisse = (x: Modele, id: string) => occ(x, id, (o) => ({ ...o, transformation: o.transformation.map((v, i) => (i === 3 ? v - 700 : i === 11 ? v + 1 : v)) as unknown as Occurrence["transformation"] }));
    const dedans: Modele = { ...m, definitions: { ...m.definitions, [def]: { ...m.definitions[def]!, contenu: { ...m.definitions[def]!.contenu, sommets: Object.fromEntries(Object.entries(m.definitions[def]!.contenu.sommets).map(([k, s]) => [k, { ...s, position: { ...s.position, x: s.position.x - 700 } }])) } } } };
    for (const change of [hisse(m, mur.occurrence), dedans]) {
      const recu = modelePartage(change, "les-deux");
      expect(recu.annotations!.murs).toEqual({ [autre.id]: autre });
      expect(recu.racine.occurrences[mur.occurrence]).toBeDefined();
      expect(rendreReserve(recu, change, "les-deux")).toEqual(change);
      expect(JSON.stringify(differencePlanche(modelePartage(m, null), recu)!.annotations)).not.toContain(place);
      // Déplacé par un invité, dont le dessin n'a plus la fiche : l'hôte garde la sienne.
      expect(rendreReserve(recu, m, null).annotations!.murs![mur.id]).toEqual(mur);
      // Remis en place : la fiche repart.
      expect(modelePartage(m, null).annotations!.murs![mur.id]).toEqual(mur);
    }
    const d = Object.values(m.annotations!.dalles!)[0]!, bougee = hisse(m, d.occurrence);
    expect(modelePartage(bougee, null).annotations!.dalles).toEqual({});
    expect(rendreReserve(modelePartage(bougee, null), bougee, null)).toEqual(bougee);

    // Fiche ou ouvrage retiré par un participant : rien ne revient.
    const { [mur.id]: _w, ...murs } = m.annotations!.murs!, sansFiche: Modele = { ...m, annotations: { ...m.annotations!, murs } };
    expect(rendreReserve(sansFiche, m, null)).toBe(sansFiche);
    const { [mur.occurrence]: _o, ...occurrences } = m.racine.occurrences, efface: Modele = { ...sansFiche, racine: { ...m.racine, occurrences } };
    expect(rendreReserve(efface, m, null)).toBe(efface);
  });

  it("menuiserie d'un mur modifié à la main : sa fiche reste avec celle du mur", () => {
    const pose = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    if (!pose.ok) throw new Error(pose.erreur);
    const mur = Object.values(pose.modele.annotations!.murs!)[0]!, m = modifierAnnotations(pose.modele, (a) => {
      a.menuiseriesGenerees["g1"] = { id: "g1", mur: mur.id, baie: "b1", occurrence: mur.occurrence, signature: mur.signature } as unknown as MenuiserieGeneree;
    }).modele;
    expect(modelePartage(m, null)).toBe(m);
    const bouge = modifierAnnotations(m, (a) => { a.murs[mur.id] = { ...mur, signature: "autre" }; }).modele, recu = modelePartage(bouge, null);
    expect([recu.annotations!.murs, recu.annotations!.menuiseriesGenerees]).toEqual([{}, {}]);
    expect(rendreReserve(recu, bouge, null)).toEqual(bouge);
  });

  it("mur déplacé par l'hôte, remis exactement à sa place par un invité : sa fiche et celle de sa menuiserie restent", () => {
    const pose = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    if (!pose.ok) throw new Error(pose.erreur);
    const mur = Object.values(pose.modele.annotations!.murs!)[0]!, m = modifierAnnotations(pose.modele, (a) => {
      a.menuiseriesGenerees["g1"] = { id: "g1", mur: mur.id, baie: "b1", occurrence: mur.occurrence, signature: mur.signature } as unknown as MenuiserieGeneree;
    }).modele;
    const o = m.racine.occurrences[mur.occurrence]!, placer = (x: Modele, transformation: Occurrence["transformation"]): Modele => ({ ...x, racine: { ...x.racine, occurrences: { ...x.racine.occurrences, [o.id]: { ...o, transformation } } } });
    const deplace = placer(m, o.transformation.map((v, i) => (i === 3 ? v + 2 : v)) as unknown as Occurrence["transformation"]);
    const chezInvite = modelePartage(deplace, null);
    expect([chezInvite.annotations!.murs, chezInvite.annotations!.menuiseriesGenerees]).toEqual([{}, {}]);
    const remis = placer(chezInvite, o.transformation);
    expect(rendreReserve(remis, deplace, null)).toEqual(m);
    // La session avance ainsi par opérations : l'invité reçoit ensuite les deux fiches, de nouveau justes.
    expect(modelePartage(rendreReserve(remis, deplace, null), null)).toEqual(m);
  });

  it("point de base et Emplacement : comparés sans le lieu ; un invité garde ceux de l'hôte, et le reste de son opération", () => {
    const pdb = { e: 1, n: 2, systeme: "EPSG:26191", rotation: 0 };
    const m = reglages(dessinHote(), { pointDeBase: pdb });
    expect(memePositionPartagee(m, modelePartage(m, "les-deux"))).toBe(true);
    const { pointDeBase: _p, ...sans } = m.annotations!.reglages!;
    const { emplacement: _e, ...sansLieu } = m.annotations!.reglages!;
    for (const r of [sans, sansLieu, { ...sans, pointDeBase: { ...pdb, e: 3 } }, { ...sans, pointDeBase: pdb, emplacement: { latitude: 1, longitude: 2, nord: 5 } }]) {
      const apres = { ...m, annotations: { ...m.annotations!, reglages: { ...r, ficheProjet: { maitreOuvrage: "Nouveau" } } } };
      expect(memePositionPartagee(m, apres)).toBe(false);
      const garde = avecPositionDe(m, apres);
      expect(memePositionPartagee(m, garde)).toBe(true);
      expect(garde.annotations!.reglages!.ficheProjet).toEqual({ maitreOuvrage: "Nouveau" });
    }
    const pose = reglages(modeleVide(), { pointDeBase: pdb });
    expect(memePositionPartagee(modeleVide(), pose)).toBe(false);
    expect(avecPositionDe(modeleVide(), pose).annotations!.reglages!.pointDeBase).toBeUndefined();
  });

  it.each(["IFC2X3", "IFC4"] as const)("l'IFC %s émis par un invité ne porte aucune position quand elle ne vient que du site de l'hôte", (schema) => {
    const { emplacement: _e, ...r } = dessinHote().annotations!.reglages!;
    const hote = dessinHote(), m = { ...hote, annotations: { ...hote.annotations!, reglages: r } };
    // Le dessin tel qu'il arrive (JSON du serveur) ; le ±0,00 est transmis avec son système, le site ne l'est pas.
    const recu = JSON.parse(JSON.stringify(modelePartage(m, null))) as Modele;
    const options = { schema, georef: true, nom: "Copie de session", maintenant: new Date("2026-12-22T08:00:00Z"), reference: 42.84, qualiteReference: { systemeVertical: "EGM2008", statut: "estimee" } } as const;
    const x = exporterIfcStructure(recu, options);
    expect(x.contenu).not.toMatch(/IFCMAPCONVERSION|IFCPROJECTEDCRS|IFCGEOGRAPHICCRS|ePSet_MapConversion|IFCPOSTALADDRESS/i);
    expect(fuites(x.contenu)).toEqual([]);
    const site = x.contenu.split("\n").find((l) => l.includes("=IFCSITE("))!;
    expect(site).toMatch(/,\$,\$,\$,\$,\$\);\s*$/); // RefLatitude, RefLongitude, RefElevation, titre foncier, adresse
    // Témoin : avec le site de l'hôte, le même export porte bien la position.
    const temoin = exporterIfcStructure(m, { ...options, pointDeBaseSite: { point: { e: 1234.5, n: 2, systeme: "EPSG:26191", rotation: 0, systemeVertical: "EGM2008" }, echelle: 1, site: "Site", statutNord: null } });
    expect(temoin.contenu).toContain("1234.5");
  });

  it("une classe ou un type qui n'est pas un texte ne part pas et n'interrompt rien", () => {
    const m = dessinHote(), id = Object.keys(m.definitions)[0]!;
    for (const piege of [{ toString: 0 }, null, 5, ["IfcWall"]]) {
      const ifc = { classe: piege, proprietes: { Pset_WallCommon: { IsExternal: true } }, types: { Pset_WallCommon: { IsExternal: piege } } };
      const recu = modelePartage({ ...m, definitions: { ...m.definitions, [id]: { ...m.definitions[id]!, donnees: { ifc } } } } as unknown as Modele, null);
      const lu = (recu.definitions[id]!.donnees?.["ifc"] ?? {}) as Record<string, unknown>;
      expect(JSON.stringify([lu["proprietes"] ?? {}, lu["types"] ?? {}])).not.toContain("IsExternal");
    }
  });
});
