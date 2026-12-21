import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES, type Commande } from "../commandes/index.js";
import { empreinteDe } from "../documents/empreinte.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "../modele.js";
import { m, pt } from "../unites.js";
import { exporterIfc, guidIfc } from "./ifc.js";
import { relireLiensIfcAtelier, type DemandeLienIfc } from "./liens-ifc.js";

const rectangle = (x: number, y: number, dx: number, dy: number) =>
  [pt(x, y), pt(x + dx, y), pt(x + dx, y + dy), pt(x, y + dy)];

const contour = rectangle(0, 0, 6, 5);
const tremie = rectangle(1, 1, 2, 1.5);
const autreTrou = rectangle(4, 1, 1, 0.5);
const options = { projet: { id: "synthetique-lod6", nom: "Témoin fictif", code: "LOD6" }, revision: 1, horodatage: "2026-12-19T00:00:00Z" };

const lot = (etat: ModeleAtelier, commands: Commande[]) => appliquerLot(etat, {
  requestId: "ifc-noyau", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "Noyau témoin", commands,
}).etat;

function base(avecPente = false) {
  return lot(modeleVide(), [
    { type: "niveau.creer", params: { id: "bas", nom: "RDC", elevation: 0, hauteur: 3 } },
    { type: "niveau.creer", params: { id: "milieu", nom: "R+1", elevation: 3, hauteur: 3 } },
    { type: "niveau.creer", params: { id: "haut", nom: "R+2", elevation: 6, hauteur: 3 } },
    { type: "mur.tracer", params: { id: "mur", nom: "Mur de gaine", niveauId: "bas", a: pt(1, 1), b: pt(3, 1), epaisseur: m(0.2), hauteur: m(3) } },
    { type: "objet.creer", params: { id: "gaine", classe: "espace", niveauId: "bas", params: { polygones: [{ contour: tremie, trous: [] }], nom: "Gaine", niveauHautId: "haut" } } },
    { type: "dalle.creer", params: { id: "dalle", nom: "Dalle témoin", niveauId: "milieu", contour, trous: [tremie, autreTrou], epaisseur: m(0.25), ...(avecPente ? { pente: { angle: { value: 10, unit: "deg" }, direction: { value: 0, unit: "deg" } } } : {}) } },
  ]);
}

function avecNoyau(etat: ModeleAtelier, gaineId = "gaine") {
  const dalle = etat.objets.dalle as Occurrence<"dalle">;
  const noyau: Occurrence<"noyau:ascenseur"> = {
    id: "noyau", classe: "noyau:ascenseur", niveauId: "bas", definitionId: null, calqueId: null, groupeId: null, phase: null,
    params: { nom: "Noyau témoin", gaineId, murIds: ["mur"], tremies: [{ dalleId: "dalle", empreinteContour: empreinteDe(dalle.params.trous[0]) }] },
    proprietes: {},
  };
  return { ...etat, objets: { ...etat.objets, noyau } };
}

function avecReservation(etat: ModeleAtelier, poly = tremie) {
  return lot(etat, [{ type: "reservation.creer", params: {
    id: "reservation", niveauId: "milieu", nom: "Réservation", contour: poly, trous: [],
    hoteId: "dalle", z: 0, hauteur: m(0.25), statut: "accordee",
  } }]);
}

/** Décompose le STEP du témoin (aucune propriété textuelle avec virgules ou parenthèses). */
function lire(contenu: string) {
  const entites = [...contenu.matchAll(/^(#\d+)=([A-Z0-9]+)\((.*)\);$/gm)].map(([, id, type, args]) => ({
    id: id!, type: type!,
    args: args!.split(/,(?![^()]*\))/g),
    brut: args!,
  }));
  const type = (nom: string) => entites.filter((e) => e.type === nom);
  const unique = <T,>(a: T[]) => { expect(a).toHaveLength(1); return a[0]!; };
  const id = (ref: string) => unique(entites.filter((e) => e.id === ref));
  const refs = (s: string): string[] => s.match(/#\d+/g) ?? [];
  const produit = (classe: string) => unique(type(classe));
  const representations = (ref: string) => refs(id(ref).args[2]!).map(id);
  const volumeDalle = () => {
    const representationsDalle = representations(produit("IFCSLAB").args[6]!);
    const corps = unique(representationsDalle.filter((e) => e.args[1] === "'Body'"));
    const extrusion = id(unique(refs(corps.args[3]!)));
    expect(extrusion.type).toBe("IFCEXTRUDEDAREASOLID");
    const profil = id(extrusion.args[0]!);
    expect(profil.type).toBe("IFCARBITRARYPROFILEDEFWITHVOIDS");
    const airePolyline = (r: string) => {
      const points = refs(id(r).brut).map((p) => id(p).brut.slice(1, -1).split(",").map(Number));
      return Math.abs(points.slice(0, -1).reduce((s, p, i) => {
        const q = points[i + 1]!;
        return s + p[0]! * q[1]! - q[0]! * p[1]!;
      }, 0)) / 2;
    };
    return (airePolyline(profil.args[2]!) - refs(profil.args[3]!).reduce((s, r) => s + airePolyline(r), 0)) * Number(extrusion.args[3]);
  };
  return { type, id, refs, produit, representations, volumeDalle };
}

describe("IFC LOD-6 · noyau d’ascenseur et trémies natives", () => {
  it("garde les parents, ajoute un seul vide Reference et ne réduit pas le volume du Body", () => {
    const etat = base();
    const avant = lire(exporterIfc(etat, options).contenu);
    const sortie = exporterIfc(avecNoyau(etat), options);
    const apres = lire(sortie.contenu);
    const assemblage = apres.produit("IFCELEMENTASSEMBLY");
    const gaine = apres.produit("IFCSPACE");
    const mur = apres.produit("IFCWALL");
    const dalle = apres.produit("IFCSLAB");
    const ouverture = apres.produit("IFCOPENINGELEMENT");
    expect(assemblage.args[4]).toBe("'noyau:ascenseur'");
    expect(assemblage.args[6]).toBe("$");
    const contexte = apres.produit("IFCRELASSIGNSTOPRODUCT");
    expect(contexte.args[2]).toBe("'Context'");
    expect(contexte.args[6]).toBe(assemblage.id);
    expect(apres.refs(contexte.args[4]!).sort()).toEqual([gaine.id, mur.id, ouverture.id].sort());
    const vide = apres.produit("IFCRELVOIDSELEMENT");
    expect(vide.args.slice(4)).toEqual([dalle.id, ouverture.id]);
    expect(apres.representations(ouverture.args[6]!).map((x) => x.args[1])).toEqual(["'Reference'"]);
    const decomposition = apres.type("IFCRELAGGREGATES").filter((e) => apres.refs(e.args[5]!).includes(gaine.id));
    expect(decomposition).toHaveLength(1);
    expect(apres.id(decomposition[0]!.args[4]!).args[2]).toBe("'RDC'");
    const spatial = (cible: string) => apres.type("IFCRELCONTAINEDINSPATIALSTRUCTURE").filter((e) => apres.refs(e.args[4]!).includes(cible));
    expect(spatial(mur.id)).toHaveLength(1);
    expect(apres.id(spatial(mur.id)[0]!.args[5]!).args[2]).toBe("'RDC'");
    expect(spatial(gaine.id)).toHaveLength(0);
    expect(spatial(ouverture.id)).toHaveLength(0);
    expect(apres.volumeDalle()).toBe(avant.volumeDalle());
    expect(apres.volumeDalle()).toBe(6.625);
    expect(sortie.rapport.classes).toEqual(expect.arrayContaining([expect.objectContaining({ classe: "noyau:ascenseur", cible: 1, representation: "— (Context)" })]));
  });

  it("réutilise le GUID et la relation d’une réservation native exactement coïncidente", () => {
    const etat = avecReservation(base(), [...tremie].reverse());
    const avant = lire(exporterIfc(etat, options).contenu);
    const apres = lire(exporterIfc(avecNoyau(etat), options).contenu);
    const ouverture = apres.produit("IFCOPENINGELEMENT");
    expect(ouverture.args[0]).toBe(avant.produit("IFCOPENINGELEMENT").args[0]);
    expect(apres.produit("IFCRELVOIDSELEMENT").args[0]).toBe(avant.produit("IFCRELVOIDSELEMENT").args[0]);
    expect(apres.representations(ouverture.args[6]!).map((x) => x.args[1])).toEqual(["'Reference'"]);
    expect(apres.refs(apres.produit("IFCRELASSIGNSTOPRODUCT").args[4]!)).toContain(ouverture.id);
    expect(apres.volumeDalle()).toBe(6.625);
  });

  it("ne crée pas de deuxième vide si une réservation ne coïncide que partiellement", () => {
    const sortie = exporterIfc(avecNoyau(avecReservation(base(), rectangle(2, 1, 2, 1.5))), options);
    const apres = lire(sortie.contenu);
    const ouverture = apres.produit("IFCOPENINGELEMENT");
    expect(apres.representations(ouverture.args[6]!).map((x) => x.args[1])).toEqual(["'Body'"]);
    expect(apres.type("IFCRELVOIDSELEMENT")).toHaveLength(1);
    expect(apres.refs(apres.produit("IFCRELASSIGNSTOPRODUCT").args[4]!)).not.toContain(ouverture.id);
    expect(sortie.rapport.remarques.join(" ")).toContain("coïncidence non évaluée");
  });

  it("ne déduit aucun membre si la gaine est devenue introuvable", () => {
    const sortie = exporterIfc(avecNoyau(base(), "absente"), options);
    const ifc = lire(sortie.contenu);
    expect(ifc.type("IFCRELASSIGNSTOPRODUCT")).toHaveLength(0);
    expect(ifc.type("IFCRELVOIDSELEMENT")).toHaveLength(0);
    expect(sortie.rapport.classes).toEqual(expect.arrayContaining([expect.objectContaining({
      classe: "noyau:ascenseur", remarques: [expect.stringContaining("non évalués")],
    })]));
  });

  it("suit la pente et la même épaisseur verticale des deux côtés de la trémie", () => {
    const apres = lire(exporterIfc(avecNoyau(base(true)), options).contenu);
    const ouverture = apres.produit("IFCOPENINGELEMENT");
    const [rep] = apres.representations(ouverture.args[6]!);
    expect(rep?.args.slice(1, 3)).toEqual(["'Reference'", "'Curve3D'"]);
    const boucles = apres.refs(rep!.args[3]!).map(apres.id);
    expect(boucles.map((x) => x.type)).toEqual(["IFCPOLYLINE", "IFCPOLYLINE"]);
    const zs = boucles.flatMap((l) => {
      const ids = apres.refs(l.brut);
      expect(ids.at(-1)).toBe(ids[0]);
      return ids.slice(0, -1).map((id) => {
        const coordonnees = apres.id(id).brut.slice(1, -1).split(",").map(Number);
        expect(coordonnees).toHaveLength(3);
        expect(coordonnees.every(Number.isFinite)).toBe(true);
        return [coordonnees[0]!, coordonnees[2]!] as const;
      });
    });
    expect(zs).toHaveLength(8);
    for (const x of [1, 3]) {
      const alt = [...new Set(zs.filter((p) => p[0] === x).map((p) => p[1]))].sort((a, b) => a - b);
      expect(alt[0]).toBeCloseTo(x * Math.tan(Math.PI / 18), 8);
      expect(alt[1]! - alt[0]!).toBeCloseTo(0.25, 8);
    }
  });
});

describe("Q06 · qualification des relations sur l’état relu", () => {
  it("qualifie l'unique déclaration native après sérialisation, sans mutation ni nouveau volume", () => {
    const etat = JSON.parse(JSON.stringify(avecNoyau(base()))) as ModeleAtelier;
    const avant = empreinteDe(etat);
    const { contenu, rapport } = exporterIfc(etat, options);
    const ifc = lire(contenu);
    expect(rapport.noyaux).toEqual({ etat: "qualifie", declares: 1, qualifies: 1, details: [
      { noyauId: "noyau", etat: "qualifie", tremiesDeclarees: 1, tremiesLiees: 1, motifs: [] },
    ] });
    expect(ifc.type("IFCRELASSIGNSTOPRODUCT")).toHaveLength(1);
    expect(ifc.type("IFCRELVOIDSELEMENT")).toHaveLength(1);
    expect(ifc.volumeDalle()).toBe(6.625);
    expect(empreinteDe(etat)).toBe(avant);
  });

  it.each([
    ["mur-sans-contact", (etat: ModeleAtelier) => {
      const mur = etat.objets.mur as Occurrence<"mur">;
      mur.params.a = pt(1.5, 1.7);
      mur.params.b = pt(2.5, 1.7);
    }],
    ["reference-contour-perimee", (etat: ModeleAtelier) => {
      const dalle = etat.objets.dalle as Occurrence<"dalle">;
      dalle.params.trous[0] = rectangle(1.25, 1.25, 1.5, 1);
    }],
    ["dalle-hote-invalide", (etat: ModeleAtelier) => {
      const noyau = etat.objets.noyau as Occurrence<"noyau:ascenseur">;
      noyau.params.tremies[0]!.dalleId = "mur";
    }],
    ["traversee-incoherente", (etat: ModeleAtelier) => {
      etat.objets.dalle!.niveauId = "haut";
    }],
  ] as const)("refuse %s en distinguant le motif, sans contexte ni vide inféré", (motif, preparer) => {
    const etat = JSON.parse(JSON.stringify(avecNoyau(base()))) as ModeleAtelier;
    preparer(etat);
    const avant = empreinteDe(etat);
    const { rapport, contenu } = exporterIfc(etat, options);
    expect(rapport.noyaux?.details[0]).toMatchObject({
      etat: "non-evalue", tremiesLiees: 0, motifs: expect.arrayContaining([motif]),
    });
    expect(lire(contenu).type("IFCRELASSIGNSTOPRODUCT")).toHaveLength(0);
    expect(lire(contenu).type("IFCRELVOIDSELEMENT")).toHaveLength(0);
    expect(empreinteDe(etat)).toBe(avant);
  });
});

describe("Q07 · mêmes GlobalId sur l'export IFC de la révision attendue", () => {
  const etat = avecNoyau(base());
  const cle = JSON.stringify(["dalle", empreinteDe(tremie)]);
  const vide = {
    type: "IFCRELVOIDSELEMENT", cleRelation: `trémie|r|${cle}`,
    hote: { cle: "dalle", classe: "IFCSLAB" },
    ouverture: { cle: `trémie|o|${cle}`, classe: "IFCOPENINGELEMENT" },
  } as const satisfies DemandeLienIfc;
  const contexte = {
    type: "IFCRELASSIGNSTOPRODUCT", cleRelation: "noyau|contexte|noyau",
    noyau: { cle: "noyau", classe: "IFCELEMENTASSEMBLY" },
    membres: [{ cle: "gaine", classe: "IFCSPACE" }, { cle: "mur", classe: "IFCWALL" }, vide.ouverture],
  } as const satisfies DemandeLienIfc;
  const sortie = exporterIfc(etat, options).contenu;
  const gid = (k: string) => guidIfc(`${options.projet.id}|${k}`);

  it("relit les deux liens tels qu'émis, puis retrouve les mêmes identités au second export", () => {
    const demandes = [vide, contexte];
    const premiere = relireLiensIfcAtelier(sortie, options, demandes);
    expect(exporterIfc(etat, options).rapport.liensIfcNoyaux).toEqual(premiere);
    expect(premiere).toEqual([
      { etat: "lie", relationGlobalId: gid(vide.cleRelation), objetGlobalIds: ["dalle", vide.ouverture.cle].map(gid) },
      { etat: "lie", relationGlobalId: gid(contexte.cleRelation), objetGlobalIds: ["noyau", "gaine", "mur", vide.ouverture.cle].map(gid) },
    ]);
    const relu = JSON.parse(JSON.stringify(etat)) as ModeleAtelier;
    const seconde = exporterIfc(relu, { ...options, auteur: "Second export" }).contenu;
    expect(seconde).not.toBe(sortie);
    expect(relireLiensIfcAtelier(seconde, options, demandes)).toEqual(premiere);
  });

  it("ne propose aucun lien pour un objet inconnu ou une autre révision, même si les GUID restent les mêmes", () => {
    expect(relireLiensIfcAtelier(sortie, options, [{ ...vide, hote: { ...vide.hote, cle: "dalle-inconnue" } }]))
      .toEqual([{ etat: "non-evalue", motif: "objet-inconnu" }]);
    const autre = exporterIfc(etat, { ...options, revision: 2 }).contenu;
    expect(autre).toContain(gid(vide.cleRelation));
    expect(relireLiensIfcAtelier(autre, options, [vide])).toEqual([{ etat: "non-evalue", motif: "revision-differente" }]);
    expect(relireLiensIfcAtelier(sortie, { ...options, projet: { ...options.projet, id: "autre-projet" } }, [vide]))
      .toEqual([{ etat: "non-evalue", motif: "revision-differente" }]);
  });

  it("refuse une relation absente, un mauvais hôte ou un contexte incomplet", () => {
    const absent = sortie.replace(/^#\d+=IFCRELVOIDSELEMENT\(.*\);\n/m, "");
    expect(relireLiensIfcAtelier(absent, options, [vide])).toEqual([{ etat: "non-evalue", motif: "relation-absente" }]);
    const mauvais = sortie.replace(/(IFCRELVOIDSELEMENT\(.*,)#\d+,(#\d+\);)/, `$1${lire(sortie).produit("IFCWALL").id},$2`);
    expect(mauvais).not.toBe(sortie);
    expect(relireLiensIfcAtelier(mauvais, options, [vide])).toEqual([{ etat: "non-evalue", motif: "mauvais-hote-ou-membres" }]);
    expect(relireLiensIfcAtelier(sortie, options, [{ ...contexte, membres: [contexte.membres[0]] }]))
      .toEqual([{ etat: "non-evalue", motif: "mauvais-hote-ou-membres" }]);
  });

  it("ne choisit pas entre des GUID dupliqués ni entre deux vides du même objet", () => {
    const copie = (type: "IFCSLAB" | "IFCRELVOIDSELEMENT", nouveauGuid?: string) => {
      const ligne = sortie.match(new RegExp(`^#\\d+=${type}\\(.*\\);$`, "m"))![0];
      const variante = nouveauGuid ? ligne.replace(gid(vide.cleRelation), nouveauGuid) : ligne;
      return sortie.replace("\nENDSEC;\nEND-ISO", `\n${variante.replace(/^#\d+/, "#900000")}\nENDSEC;\nEND-ISO`);
    };
    for (const ambigu of [copie("IFCSLAB"), copie("IFCRELVOIDSELEMENT", gid("different"))]) {
      expect(relireLiensIfcAtelier(ambigu, options, [vide])).toEqual([{ etat: "non-evalue", motif: "reference-ambigue" }]);
    }
  });
});
