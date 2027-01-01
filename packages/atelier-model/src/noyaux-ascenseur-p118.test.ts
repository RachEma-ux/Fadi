/**
 * Témoin P.118 (LOD-6, PL2-013) : créer et relire les noyaux de P.118 à partir de ce que le projet contient déjà. Ses treize zones
 * sont des tracés de noyaux d'escalier et de liaison : elles situent la gaine, elles ne deviennent pas des noyaux d'ascenseur.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verifierModele } from "./archive.js";
import { appliquerLot, CONTRAT_COMMANDES, type Commande } from "./commandes/index.js";
import { exporterIfc } from "./echanges/ifc.js";
import { pointDansPolygone } from "./geometrie.js";
import { importerModeleNatif, type JeuNatif } from "./import/natif.js";
import { objetsDeClasse, type ModeleAtelier } from "./modele.js";
import { lireNoyauAscenseur } from "./noyaux-ascenseur.js";
import { detailsTrousDalles, quantites } from "./quantites.js";

const P118 = importerModeleNatif(JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif).modele;
const lot = (etat: ModeleAtelier, requestId: string, ...commands: Commande[]) =>
  appliquerLot(etat, { requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: requestId, commands }).etat;

const MEZZANINE = "EX118-mezz-SLAB-0";
const TRAVERSES = ["rdc", "mezz", "r1", "r2"];
/** Empreintes des deux trémies, les mêmes sur les cinq dalles ; murs reconnus par le nom que le projet leur donne. */
const NOYAUX = [
  { id: "asc", nom: "Ascenseur", tremie: "334c45c1bac5aad0", murs: "Gaine ascenseur" },
  { id: "mc", nom: "Monte-charge", tremie: "dbabf40470fa6f39", murs: "MC · gaine" },
];

/** Le contour de la dalle de la mezzanine répète un sommet : le retirer ne change ni sa forme ni son aire. */
const sansSommetRepete = (etat: ModeleAtelier) => {
  const { contour } = objetsDeClasse(etat, "dalle").find((d) => d.id === MEZZANINE)!.params;
  const net = contour.filter((p, i) => { const q = contour[(i + 1) % contour.length]!; return p.x !== q.x || p.y !== q.y; });
  expect(contour.length - net.length).toBe(1);
  return lot(etat, "sommet", { type: "objet.modifier", params: { id: MEZZANINE, params: { contour: net } } });
};

const commandes = (etat: ModeleAtelier, n: (typeof NOYAUX)[number]): Commande[] => {
  const trous = objetsDeClasse(etat, "dalle").flatMap((d) => {
    const rang = detailsTrousDalles(etat).find((x) => x.dalleId === d.id)?.trous.find((t) => t.empreinteContour === n.tremie)?.rang;
    return rang ? [{ dalle: d, contour: d.params.trous[rang - 1]! }] : [];
  });
  expect(trous.map((t) => t.dalle.niveauId)).toEqual([...TRAVERSES, "r3"]);
  return [
    { type: "objet.creer", params: { id: `gaine-${n.id}`, classe: "espace", niveauId: "ss", params: { nom: n.nom, niveauHautId: "r3", polygones: [{ contour: trous[0]!.contour, trous: [] }] } } },
    { type: "noyau.ascenseur.enregistrer", params: {
      nom: n.nom, gaineId: `gaine-${n.id}`,
      murIds: objetsDeClasse(etat, "mur").filter((w) => w.params.nom?.startsWith(n.murs) && ["ss", ...TRAVERSES].includes(w.niveauId!)).map((w) => w.id),
      tremies: trous.filter((t) => t.dalle.niveauId !== "r3").map((t) => ({ dalleId: t.dalle.id, empreinteContour: n.tremie })),
    } },
  ];
};
const avecNoyaux = () => NOYAUX.reduce((e, n) => lot(e, n.id, ...commandes(e, n)), P118);

describe("noyaux d'ascenseur de P.118", () => {
  it("le sommet répété de la mezzanine est lu une seule fois : ses trémies sont attestées, comme s'il était retiré", () => {
    const tremies = (e: ModeleAtelier) => detailsTrousDalles(e).find((d) => d.dalleId === MEZZANINE)!.trous.map((t) => [t.empreinteContour, t.anomalies]);
    expect(tremies(P118)).toEqual(tremies(sansSommetRepete(P118)));
    expect(detailsTrousDalles(P118).flatMap((d) => d.trous.flatMap((t) => t.anomalies))).toEqual([]);
  });

  it("la dalle garde son aire, les deux noyaux se créent et se relisent évalués", () => {
    const etat = avecNoyaux();
    expect(quantites(etat).totaux.aireDalles).toBe(quantites(sansSommetRepete(P118)).totaux.aireDalles);
    const verifie = verifierModele(JSON.parse(JSON.stringify(etat)));
    if (!verifie.ok) throw new Error("modèle refusé à la relecture");
    const relu = verifie.modele;
    const noyaux = objetsDeClasse(relu, "noyau:ascenseur");
    expect(noyaux.map((n) => n.params.nom).sort()).toEqual(["Ascenseur", "Monte-charge"]);
    for (const n of noyaux) {
      const l = lireNoyauAscenseur(relu, n);
      expect([l.evalue, l.motifs]).toEqual([true, []]);
      expect(l.murs).toHaveLength(20); // quatre murs sur cinq niveaux
      expect(l.tremies.map((t) => t.dalle.niveauId)).toEqual(TRAVERSES);
    }
  });

  it("les treize zones restent des zones ; la trémie de l'ascenseur tient dans « Noyau A » à chaque niveau", () => {
    const etat = avecNoyaux();
    expect(objetsDeClasse(etat, "zone")).toEqual(objetsDeClasse(P118, "zone"));
    expect(objetsDeClasse(etat, "zone")).toHaveLength(13);
    const gaine = objetsDeClasse(etat, "espace").find((e) => e.id === "gaine-asc")!.params.polygones[0]!.contour;
    const autour = objetsDeClasse(etat, "zone").filter((z) => gaine.every((p) => pointDansPolygone(p, z.params.contour)));
    expect(autour.map((z) => `${z.niveauId} ${z.params.nom}`).sort()).toEqual(["mezz Noyau A", "r1 Noyau A", "r2 Noyau A", "r3 Noyau A", "rdc Noyau A", "ss Noyau A"]);
  });

  it("export IFC : un assemblage par noyau, quatre ouvertures rattachées à chacun, sans doubler les murs", () => {
    const options = { projet: { id: "p118", nom: "P.118", code: "P118" }, revision: 1, horodatage: "2026-12-25T00:00:00Z" };
    const compter = (contenu: string, type: string) => [...contenu.matchAll(new RegExp(`^#\\d+=${type}\\(`, "gm"))].length;
    const avant = exporterIfc(P118, options).contenu, apres = exporterIfc(avecNoyaux(), options).contenu;
    expect(compter(apres, "IFCELEMENTASSEMBLY") - compter(avant, "IFCELEMENTASSEMBLY")).toBe(2);
    expect(compter(apres, "IFCWALL")).toBe(compter(avant, "IFCWALL"));
    expect(compter(apres, "IFCOPENINGELEMENT") - compter(avant, "IFCOPENINGELEMENT")).toBe(8);
  });
});
