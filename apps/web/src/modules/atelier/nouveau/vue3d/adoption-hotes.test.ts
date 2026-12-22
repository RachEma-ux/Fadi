import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { ajouterRectangle, copier, grouper, machineParId, modeleVide, viser, type ContexteOutil } from "@parcours/sandbox-planche-model";
import { Scene3D } from "./scene3d";
import { cleImpactPhysique, designer, distanceDevance, tablePicking } from "../../../../lib/moteur-3d/picking";
import { ProprietairesGpu, viderGroupePossede } from "../../../../lib/moteur-3d/ressources-gpu";

describe("lots de désignation des hôtes", () => {
  it("deux chemins d'un même identifiant interne occupent des plages disjointes", () => {
    const a = cleImpactPhysique(["parent-a", "imbriqué"], "face");
    const b = cleImpactPhysique(["parent-b", "imbriqué"], "face");
    const table = tablePicking("r1", [{ id: a, triangles: 2 }, { id: b, triangles: 3 }]);
    expect([0, 1, 2, 4, 5].map((t) => table.resoudre(t))).toEqual([a, a, b, b, null]);
    expect(table.plage(a)).toEqual([0, 2]);
    expect(table.plage(b)).toEqual([2, 5]);
    expect(designer([{ distance: 1, table, triangle: 1 }, { distance: 2, table, triangle: 3 }], (id) => id === b)).toEqual({ id: b, distance: 2 });
  });

  it("Atelier : le vrai rayon retrouve l'occurrence du lot et conserve masques, coupe et point local", () => {
    const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, .1, 100);
    camera.position.set(0, 0, 8);
    camera.updateMatrixWorld();
    const lot = (x: number, y: number, z: number, id: string) => {
      const groupe = new THREE.Group();
      groupe.position.set(x, y, 0);
      const maillage = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
      maillage.position.z = z;
      groupe.add(maillage);
      groupe.updateMatrixWorld(true);
      return { groupe, maillage, picking: tablePicking("1", [{ id, triangles: 2 }]) };
    };
    const avant = lot(.5, 0, 2, "avant");
    const fond = lot(.5, 0, 0, "fond");
    // Pas de moteur graphique créé : seul le vrai prototype de la scène et le vrai Rayon Three sont appelés. Depuis le
    // lecteur commun, largeur, hauteur et caméra de la scène sont lues sur son `lecteur`.
    const s = Object.assign(Object.create(Scene3D.prototype), {
      lecteur: { largeur: 400, hauteur: 400, camera }, lots: [avant, fond], plans: [],
    }) as Scene3D;
    const p = s.pointer(250, 200);
    expect(p?.objetId).toBe("avant");
    expect(p?.point.toArray()).toEqual([0, 0, 0]);
    avant.groupe.visible = false;
    expect(s.pointer(250, 200)?.objetId).toBe("fond");
    avant.groupe.visible = true;
    Object.assign(s, { plans: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 1)] });
    expect(s.pointer(250, 200)?.objetId).toBe("fond");
    expect(s.pointer(10, 10)).toBeNull();
    for (const o of [avant, fond]) { o.maillage.geometry.dispose(); o.maillage.material.dispose(); }
  });

  it("Planche : le clic natif distingue les deux occurrences puis le contexte ouvert, sans changer l'arbitrage", () => {
    const v = (x: number, y: number, z: number) => ({ x, y, z });
    const ray = (x: number, y: number) => ({ origine: v(x, y, 12), direction: v(0, 0, -1) });
    const face = ajouterRectangle(modeleVide(), v(0, 0, 0), v(4, 0, 0), v(0, 3, 0)).modele;
    const g = grouper(face, Object.keys(face.racine.faces), { genre: "composant" });
    const m = copier(g.modele, [g.occurrence], v(8, 0, 0)).modele;
    const a = viser(m, ray(2, 1), .05);
    const b = viser(m, ray(10, 1), .05);
    expect(a?.id).toBe(b?.id);
    expect(a?.chemin).not.toEqual(b?.chemin);
    const ctx: ContexteOutil = { modele: m, selection: [], separateurDecimal: ",", distanceDevance };
    const machine = machineParId("selection")!;
    const ev = (x: number, double?: true) => ({ genre: "clic" as const, rayon: ray(x, 1), tolerance: .05, ...(double ? { double } : {}) });
    const selection = (x: number) => machine.traiter(machine.initial(), ev(x), ctx).selection;
    expect(selection(2)).toEqual(a?.chemin);
    expect(selection(10)).toEqual(b?.chemin);
    const ouvert = machine.traiter(machine.initial(), ev(10, true), ctx);
    expect(ouvert.chemin).toEqual(b?.chemin);
    const sous = { ...ctx, dans: b!.chemin[0]!, chemin: b!.chemin };
    expect(machine.traiter(machine.initial(), ev(10), sous).selection).toEqual([b!.id]);
    expect(machine.traiter(machine.initial(), ev(2), sous).dans).toBeNull();

    const deux = ajouterRectangle(face, v(0, 0, -1), v(4, 0, -1), v(0, 3, -1)).modele;
    const r = ray(1.5, 1.01);
    const comparer = vi.fn(distanceDevance);
    const meme = viser(deux, r, .05, undefined, undefined, undefined, comparer);
    expect(meme).toEqual(viser(deux, r, .05));
    expect(meme?.genre).toBe("face");
    expect(comparer).toHaveBeenCalled();
    expect(distanceDevance(1 - 1e-13, 1, 1e-12)).toBe(false);
  });
});

describe("propriété explicite des ressources des hôtes", () => {
  it("une géométrie, un matériau et une texture communs vivent jusqu'au dernier consommateur", () => {
    const registre = new ProprietairesGpu();
    const g = new THREE.BufferGeometry();
    const t = new THREE.Texture();
    const m = new THREE.MeshBasicMaterial({ map: t });
    const liberes = [g, m, t].map((r) => vi.spyOn(r, "dispose"));
    const groupeA = new THREE.Group(), groupeB = new THREE.Group();
    const a = new THREE.Mesh(g, m), b = new THREE.Mesh(g, m);
    groupeA.add(a); groupeB.add(b);
    registre.declarer(a, [g, m, t, t]);
    registre.declarer(b, [g, m, t]);
    viderGroupePossede(groupeA, registre);
    expect(groupeA.children).toHaveLength(0);
    expect(groupeB.children).toEqual([b]);
    for (const f of liberes) expect(f).not.toHaveBeenCalled();
    viderGroupePossede(groupeB, registre);
    registre.fermer();
    for (const f of liberes) expect(f).toHaveBeenCalledTimes(1);
  });

  it("remplacement et fermeture d'un groupe ne libèrent ni les textures ni les matériaux empruntés", () => {
    const registre = new ProprietairesGpu();
    const t = new THREE.Texture(), mat = new THREE.MeshBasicMaterial({ map: t });
    const empruntes = [vi.spyOn(t, "dispose"), vi.spyOn(mat, "dispose")];
    const avant = new THREE.BufferGeometry(), apres = new THREE.BufferGeometry();
    const disposeAvant = vi.spyOn(avant, "dispose"), disposeApres = vi.spyOn(apres, "dispose");
    const p = new THREE.Mesh(avant, mat);
    registre.declarer(p, [avant]);
    registre.declarer(p, [avant, apres]);
    expect(disposeAvant).not.toHaveBeenCalled();
    registre.declarer(p, [apres]);
    expect(disposeAvant).toHaveBeenCalledTimes(1);
    registre.fermer();
    registre.fermer();
    expect(disposeApres).toHaveBeenCalledTimes(1);
    for (const f of empruntes) expect(f).not.toHaveBeenCalled();
  });
});
