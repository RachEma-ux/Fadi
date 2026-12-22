import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT, type ReglagesPlanche } from "./annotations.js";
import { appliquerDeltaPlanche, differencePlanche } from "./delta.js";
import { ajouterRectangle, grouper, modeleVide, modifierAnnotations, type DonneesExtensions, type Modele } from "./geometrie-libre.js";
import { exporterIfcStructure } from "./ifc-structure.js";
import { avecPositionDe, deltaPartage, memePositionPartagee, modelePartage, rendreReserve } from "./partage-session.js";
import { v3 } from "./vecteur.js";

const PRIVES = ["12 rue Témoin", "PARCELLE-118", "LIEU-TEMOIN", "33.6543", "NOTE-TIERCE", "ADRESSE-OBJET", "432109.5"];
const reglages = (m: Modele, r: Partial<ReglagesPlanche>) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), ...r }; }).modele;
const donner = (m: Modele, donnees: DonneesExtensions): Modele => ({ ...m, racine: { ...m.racine, occurrences: Object.fromEntries(Object.entries(m.racine.occurrences).map(([id, o]) => [id, { ...o, donnees }])) } });

function dessinHote(): Modele {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]).modele;
  return reglages(donner(g, { releve: { origine: { easting: 432109.5 }, couleur: "bleu" }, tierce: { fiche: { Adresse: "ADRESSE-OBJET" } } }), {
    ficheProjet: { maitreOuvrage: "Client", adresse: "12 rue Témoin", parcelle: "PARCELLE-118" },
    emplacement: { latitude: 1, longitude: 2, nord: 0, lieu: "LIEU-TEMOIN" },
    donneesExtensions: { "planche-c5-essai": { reglage: 3, vue: { latitude: 33.6543 } }, tierce: { note: "NOTE-TIERCE" } },
  });
}
const fuites = (v: unknown) => { const s = typeof v === "string" ? v : JSON.stringify(v); return PRIVES.filter((x) => s.includes(x)); };

describe("ce qu'une session de dessin transmet aux invités", () => {
  it("retire l'adresse, la parcelle, le lieu et les données d'extension qui situent ; le reste passe", () => {
    const m = dessinHote(), p = modelePartage(m);
    expect(fuites(m)).toEqual(PRIVES);
    expect(fuites(p)).toEqual([]);
    const r = p.annotations!.reglages!;
    expect(r.ficheProjet).toEqual({ maitreOuvrage: "Client" });
    expect(r.emplacement).toEqual({ latitude: 1, longitude: 2, nord: 0 }); // annoncé à l'hôte avant l'ouverture
    expect(r.donneesExtensions).toEqual({ "planche-c5-essai": { reglage: 3 } });
    expect(Object.values(p.racine.occurrences)[0]!.donnees).toEqual({ releve: { couleur: "bleu" } });
    expect(p.racine.faces).toBe(m.racine.faces);
    expect(modelePartage(p)).toBe(p); // rien à retirer : le même dessin, donc aucune différence inventée
    expect(modelePartage(modeleVide()).annotations?.reglages).toBeUndefined();
  });

  it("repère de terrain ou imbrication profonde : retenus", () => {
    let profond: unknown = { x: 1 };
    for (let i = 0; i < 40; i++) profond = { x: profond };
    const p = modelePartage(reglages(modeleVide(), { donneesExtensions: { "planche-c3-a": { a: { repere: "geographic", x: 1 }, b: profond, c: [{ "co-ordonnées": 1 }, { Coordonnées: [1, 2] }], d: 4 } } }));
    expect(p.annotations!.reglages!.donneesExtensions).toEqual({ "planche-c3-a": { d: 4 } });
  });

  it("une opération suit la même règle, et mène au même dessin", () => {
    const vide = modeleVide(), m = dessinHote(), d = differencePlanche(vide, m)!;
    expect(fuites(d)).toEqual(PRIVES);
    const p = deltaPartage(d);
    expect(fuites(p)).toEqual([]);
    expect(differencePlanche(appliquerDeltaPlanche(vide, p), modelePartage(m))).toBeNull();
    const retrait = differencePlanche(m, vide)!;
    expect(differencePlanche(appliquerDeltaPlanche(modelePartage(m), deltaPartage(retrait)), modelePartage(vide))).toBeNull();
  });

  it("l'hôte retrouve ses valeurs sur le dessin rendu par la session ; un objet retiré le reste", () => {
    const m = dessinHote(), p = modelePartage(m);
    expect(differencePlanche(rendreReserve(p, m), m)).toBeNull();
    const change = reglages(p, { ficheProjet: { maitreOuvrage: "Autre client" } }), r = rendreReserve(change, m).annotations!.reglages!;
    expect(r.ficheProjet).toEqual({ maitreOuvrage: "Autre client", adresse: "12 rue Témoin", parcelle: "PARCELLE-118" });
    const vide = { ...p, racine: modeleVide().racine };
    expect(rendreReserve(vide, m).racine).toBe(vide.racine);
    const invite = modeleVide();
    expect(rendreReserve(p, invite)).toBe(p); // un invité n'a rien à rendre
  });

  it("point de base et Emplacement : comparés sans le lieu ; un invité garde ceux de l'hôte, et le reste de son opération", () => {
    const pdb = { e: 1, n: 2, systeme: "EPSG:26191", rotation: 0 };
    const m = reglages(dessinHote(), { pointDeBase: pdb });
    expect(memePositionPartagee(m, modelePartage(m))).toBe(true);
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
    const recu = JSON.parse(JSON.stringify(modelePartage(m))) as Modele;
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
});
