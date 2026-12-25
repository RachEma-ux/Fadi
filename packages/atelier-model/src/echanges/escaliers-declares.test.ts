import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "../commandes/index.js";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import { modeleVide, type ModeleAtelier } from "../modele.js";
import { m, pt } from "../unites.js";
import { exporterIfc, guidIfc } from "./ifc.js";

const projet = { id: "escaliers", nom: "Escaliers", code: "ESC" };
const exporter = (etat: ModeleAtelier) => exporterIfc(etat, { projet, revision: 1, horodatage: "2026-12-25T00:00:00Z" });
const gid = (id: string) => guidIfc(`${projet.id}|${id}`);
const type = (contenu: string, nom: string) => [...contenu.matchAll(new RegExp(`^(#\\d+)=${nom}\\('([^']+)',(.*)\\);$`, "gm"))].map(([, id, g, reste]) => ({ id: id!, guid: g!, reste: reste! }));
/** Volées par escalier, lues dans l'IFC : GlobalId de l'escalier → GlobalId des volées. */
function escaliersEcrits(contenu: string) {
  const volees = new Map(type(contenu, "IFCSTAIRFLIGHT").map((v) => [v.id, v.guid]));
  const parents = new Map(type(contenu, "IFCSTAIR").map((e) => [e.id, e.guid]));
  return type(contenu, "IFCRELAGGREGATES").flatMap((r) => {
    const [, parent, membres] = /,(#\d+),\(([^)]*)\)$/.exec(r.reste)!;
    return parents.has(parent!) ? [{ escalier: parents.get(parent!)!, volees: membres!.split(",").map((x) => volees.get(x)) }] : [];
  });
}
const lot = (...commands: Commande[]) => appliquerLot(modeleVide(), { requestId: "r", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "r", commands: [
  { type: "niveau.creer", params: { id: "n0", nom: "Rez", elevation: 0, hauteur: 3 } },
  { type: "niveau.creer", params: { id: "n1", nom: "Étage", elevation: 3, hauteur: 3 } }, ...commands] }).etat;
const volee = (id: string, bas: number, h: number, plus: Record<string, unknown> = {}): Commande => ({ type: "escalier.creer", params: {
  id, nom: id, niveauId: "n0", niveauDepartId: "n0", niveauArriveeId: "n1", groupe: "A", a: pt(0, bas), b: pt(3, bas), largeur: m(1), hauteurAFranchir: m(h), decalageBase: m(bas), contremarches: 9, marches: 8, ...plus } });

describe("volées d'un même escalier réunies dans l'IFC de l'Atelier", () => {
  it("deux volées qui se suivent jusqu'à l'arrivée : un escalier sans corps, deux volées à leur identifiant", () => {
    const { contenu, rapport } = exporter(lot(volee("haut", 1.5, 1.5), volee("bas", 0, 1.5)));
    const [escalier] = type(contenu, "IFCSTAIR");
    expect(escaliersEcrits(contenu)).toEqual([{ escalier: escalier!.guid, volees: [gid("bas"), gid("haut")] }]);
    // Ni forme ni repère d'une volée sur l'escalier ; l'étage ne contient que lui.
    expect(escalier!.reste).toMatch(/^\$,'A',\$,\$,#\d+,\$,\$,\.NOTDEFINED\.$/);
    const contenus = type(contenu, "IFCRELCONTAINEDINSPATIALSTRUCTURE").map((r) => r.reste).join();
    expect(contenus).toContain(escalier!.id);
    for (const v of type(contenu, "IFCSTAIRFLIGHT")) {
      expect(contenus).not.toMatch(new RegExp(`${v.id}[,)]`));
      expect(v.reste).toMatch(/,9,8,0\.166\d+,\$,\.STRAIGHT\.$/);
    }
    expect(contenu).toMatch(/'NumberOfRiser',\$,IFCCOUNTMEASURE\(18\)/);
    // Chaque volée garde aussi sa foulée en propriétés : c'est ce que relit l'import de l'Atelier.
    const valeurs = new Map(type(contenu.replace(/^(#\d+=IFCPROPERTYSINGLEVALUE\()/gm, "$1'p',"), "IFCPROPERTYSINGLEVALUE").map((x) => [x.id, x.reste]));
    const jeux = type(contenu, "IFCPROPERTYSET").filter((x) => x.reste.includes("'Pset_StairFlightCommon'")).map((x) => [...x.reste.matchAll(/#\d+/g)].map(([id]) => valeurs.get(id)));
    const foulee = ["'NumberOfRiser',$,IFCCOUNTMEASURE(9),$", "'NumberOfTreads',$,IFCCOUNTMEASURE(8),$", expect.stringMatching(/^'RiserHeight',\$,IFCPOSITIVELENGTHMEASURE\(0\.16{3,}7?\),\$$/)];
    expect(jeux).toEqual([foulee, foulee]);
    expect(rapport.classes.find((l) => l.classe === "escalier")).toMatchObject({ ifc: "IfcStair + IfcStairFlight", source: 2, cible: 2 });
  });

  it.each([
    ["sans arrivée", [volee("a", 0, 1.5, { niveauArriveeId: null }), volee("b", 1.5, 1.5, { niveauArriveeId: null })], "sans étage d'arrivée"],
    ["un trou entre les volées", [volee("a", 0, 1.4), volee("b", 1.5, 1.5)], "ne se suivent pas"],
    ["l'arrivée n'est pas atteinte", [volee("a", 0, 1), volee("b", 1, 1)], "ne se suivent pas"],
    ["deux volées à la même hauteur", [volee("a", 0, 3), volee("b", 0, 3)], "ne se suivent pas"],
    ["groupes différents", [volee("a", 0, 1.5), volee("b", 1.5, 1.5, { groupe: "B" })], null],
    ["sans groupe", [volee("a", 0, 1.5, { groupe: null }), volee("b", 1.5, 1.5, { groupe: null })], null],
  ] as const)("%s : rien n'est réuni, le motif est au rapport", (_cas, commandes, motif) => {
    const { contenu, rapport } = exporter(lot(...commandes));
    expect(type(contenu, "IFCSTAIR").map((e) => e.guid).sort()).toEqual([gid("a"), gid("b")].sort());
    expect(type(contenu, "IFCSTAIRFLIGHT")).toEqual([]);
    const { remarques } = rapport.classes.find((l) => l.classe === "escalier")!;
    if (motif) expect(remarques.join()).toContain(motif); else expect(remarques).toEqual([]);
  });

  it("P.118 : 5 escaliers de 3 volées, 12 volées seules, 5 renvois nommés au rapport et gardés dans le modèle", () => {
    const jeu = JSON.parse(readFileSync(new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
    const { modele } = importerModeleNatif(jeu);
    const avant = JSON.stringify(modele);
    const { contenu, rapport } = exporter(modele);
    const reunis = escaliersEcrits(contenu);
    expect(reunis).toHaveLength(5);
    expect(new Set(reunis.flatMap((e) => e.volees))).toEqual(new Set(["ss", "rdc", "mezz", "r1", "r2"].flatMap((n) => [1, 2, 3].map((k) => gid(`EX118-${n}-V818-A-S${k}`)))));
    expect(type(contenu, "IFCSTAIR")).toHaveLength(17);
    const renvois = Object.values(modele.objets).filter((o) => o.classe === "escalier" && o.params.referencePlanSeulement).map((o) => o.id);
    expect(renvois).toHaveLength(5);
    const ligne = rapport.classes.find((l) => l.classe === "escalier" && l.ifc === "—")!;
    expect(ligne).toMatchObject({ source: 5, cible: 0 });
    for (const id of renvois) {
      expect(contenu).not.toContain(gid(id));
      expect(ligne.remarques.filter((r) => r.includes(id))).toHaveLength(1);
    }
    expect(JSON.stringify(modele)).toBe(avant);
    // Un second export, depuis un modèle rouvert, écrit exactement les mêmes identifiants.
    expect(exporter(JSON.parse(avant) as ModeleAtelier).contenu).toBe(contenu);
  }, 60_000);
});
