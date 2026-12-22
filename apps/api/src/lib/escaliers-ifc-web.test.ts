import { beforeAll, describe, expect, it } from "vitest";
import * as web from "web-ifc";
import { ajouterNiveau, exporterEscalierIfcDecompose, exporterIfcStructure, lireIfcStructure, modeleVide, modifierSolFini,
  poserEscalier, poserObjetEscalierV2, v3, type DeclarationEscalier } from "@parcours/sandbox-planche-model";

const api = new web.IfcAPI();
beforeAll(async () => { await api.Init(); });

function ok<T extends { ok: boolean }>(r: T): Extract<T,{ ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T,{ ok: true }>;
}

function jeu() {
  const a = ok(ajouterNiveau(modeleVide(),{ nom: "Bas", altitude: 1, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele,{ nom: "Haut", altitude: 4, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,.1)).modele,b.id,.1)).modele;
  return { m, pose: { depart: a.id, arrivee: b.id, xM: 7, yM: -4, angleRad: Math.PI/2 } };
}

const p = { type: "l", sens: "gauche", hauteurM: 3, contremarches: 10, contremarchesAvantPalier: 5,
  largeurM: 1, gironM: .30, epaisseurM: .10, materiau: "bois", contexte: "interieur" } as const;
const declaration: DeclarationEscalier = {
  repere: "local-escalier-m",
  source: { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H",
    volees: [{ id: "X", revision: "r1", contremarches: 5 }, { id: "Y", revision: "r1", contremarches: 5 }] },
  volees: [{ id: "haut", source: "Y", rangs: [6,7,8,9] }, { id: "bas", source: "X", rangs: [1,2,3,4,5] }],
  supports: [{ id: "appui", role: "appui", cible: { palier: 5 },
    profilM: [v3(1.2,0,0),v3(1.4,0,0),v3(1.4,.2,0),v3(1.2,.2,0)], extrusionM: v3(0,0,1.4) }],
};
const options = { nom: "Escalier", maintenant: new Date("2026-01-01T00:00:00Z") };

type Export = Extract<ReturnType<typeof exporterEscalierIfcDecompose>,{ ok: true }>;
function verifierWeb(r: Export, schema: string) {
  const id = api.OpenModel(Buffer.from(r.export.contenu),{ COORDINATE_TO_ORIGIN: false });
  expect(id).toBeGreaterThanOrEqual(0);
  try {
    expect(api.GetModelSchema(id)).toBe(schema);
    function ids(type: number) {
      const t = api.GetLineIDsWithType(id,type);
      return Array.from({ length: t.size() },(_,i) => t.get(i));
    }
    const parents = ids(web.IFCSTAIR);
    expect(parents).toHaveLength(1);
    const parent = api.GetLine(id,parents[0]!);
    expect(parent.GlobalId.value).toBe(r.globalId);
    expect(parent.Representation).toBeNull();
    const liens = ids(web.IFCRELAGGREGATES).map(i => api.GetLine(id,i)).filter(l => l.RelatingObject.value === parents[0]);
    expect(liens).toHaveLength(1);
    const enfants = [...ids(web.IFCSTAIRFLIGHT),...ids(web.IFCSLAB)];
    expect(liens[0].RelatedObjects.map((x: { value: number }) => x.value).sort()).toEqual(enfants.sort());
    const contenus = ids(web.IFCRELCONTAINEDINSPATIALSTRUCTURE).flatMap(i =>
      api.GetLine(id,i).RelatedElements.map((x: { value: number }) => x.value));
    expect(contenus).toEqual(parents);
    const natif = lireIfcStructure(r.export.contenu);
    expect(enfants).toHaveLength(r.parties.length);
    for (const enfant of enfants) {
      const produit = api.GetLine(id,enfant);
      if (produit.type === web.IFCSLAB) expect(produit.PredefinedType.value).toBe("LANDING");
      const attendu = natif.objets.find(o => o.globalId === produit.GlobalId.value)!;
      const maillage = api.GetFlatMesh(id,enfant);
      const points: number[] = [];
      let indices = 0;
      for (let j=0; j<maillage.geometries.size(); j++) {
        const g = maillage.geometries.get(j), t = g.flatTransformation;
        const geo = api.GetGeometry(id,g.geometryExpressID);
        const v = api.GetVertexArray(geo.GetVertexData(),geo.GetVertexDataSize());
        indices += geo.GetIndexDataSize();
        for (let i=0;i<v.length;i+=6) {
          const monde = (k: number) => t[k]!*v[i]! + t[k+4]!*v[i+1]! + t[k+8]!*v[i+2]! + t[k+12]!;
          points.push(monde(0),-monde(2),monde(1));
        }
        geo.delete();
      }
      expect(indices).toBe(attendu.triangles.length);
      for (const k of [0,1,2]) {
        const axe = (v: readonly number[]) => v.filter((_,i) => i%3 === k);
        expect(Math.min(...axe(points))).toBeCloseTo(Math.min(...axe(attendu.positions)),5);
        expect(Math.max(...axe(points))).toBeCloseTo(Math.max(...axe(attendu.positions)),5);
      }
    }
  } finally {
    api.CloseModel(id);
  }
}

describe.each(["IFC2X3","IFC4"] as const)("Relecture web-ifc · %s", schema => {
  const o = { ...options, schema };
  it("contrôle indépendamment l'agrégation, la contenance et les maillages", () => {
    const { m, pose } = jeu();
    const a = ok(poserEscalier(m,v3(0,0,0),v3(4,0,0),{ depart: pose.depart, arrivee: pose.arrivee, largeur: 1, contremarches: 16, paillasse: .18 }));
    verifierWeb(ok(exporterEscalierIfcDecompose(a.modele,a.modele.annotations!.escaliers![a.id]!.occurrence,o)),schema);
    for (const type of ["l","u","palier"] as const) {
      const b = ok(poserObjetEscalierV2(m,{ ...p,type },pose,2,undefined,declaration));
      verifierWeb(ok(exporterEscalierIfcDecompose(b.modele,b.occurrence,o)),schema);
    }
  });
});

describe("Valeurs de foulée relues par leur nom · web-ifc", () => {
  // Même place, nom différent selon le schéma ; longueurs dans l'unité du projet, le mètre.
  it.each([["IFC2X3","NumberOfRiser"],["IFC4","NumberOfRisers"],["IFC4X3_ADD2","NumberOfRisers"]] as const)("%s : %s, NumberOfTreads, RiserHeight, TreadLength", (schema,nom) => {
    const { m, pose } = jeu();
    const a = ok(poserObjetEscalierV2(m,p,pose,2,undefined,declaration));
    const { contenu } = exporterIfcStructure(a.modele,{ ...options, schema, georef: false, reference: null });
    const id = api.OpenModel(Buffer.from(contenu));
    try {
      const unites = api.GetLineIDsWithType(id,web.IFCSIUNIT);
      const longueur = Array.from({ length: unites.size() },(_,i) => api.GetLine(id,unites.get(i))).find(u => u.UnitType.value === "LENGTHUNIT");
      expect([longueur.Prefix?.value ?? null,longueur.Name.value]).toEqual([null,"METRE"]);
      const volees = api.GetLineIDsWithType(id,web.IFCSTAIRFLIGHT);
      expect(volees.size()).toBe(2);
      for (let i=0;i<2;i++) {
        const v = api.GetLine(id,volees.get(i));
        expect([v[nom]?.value,v.NumberOfTreads.value,v.RiserHeight.value,v.TreadLength.value]).toEqual([5,4,.3,.3]);
      }
    } finally {
      api.CloseModel(id);
    }
  });
});
