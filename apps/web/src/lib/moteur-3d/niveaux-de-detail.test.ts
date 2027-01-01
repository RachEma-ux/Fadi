import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { comparerOpaques, decouperEnZones, libererZonesLointaines, objetTouche, regrouperObjets, reunirTraits, zonerEnfants, zonerScene } from "./niveaux-de-detail";

/** Tirage reproductible (mulberry32). */
const tirage = (graine: number) => () => {
  graine = (graine + 0x6d2b79f5) | 0;
  let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const P = (...l: number[][]) => l.map(([x, y, z]) => new THREE.Vector3(x, y, z));
const plein = (couleur: string, pts: THREE.Vector3[]) => new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: couleur }));
const tirets = (couleur: string, pts: THREE.Vector3[]) => {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: couleur, dashSize: 2, gapSize: 1 }));
  l.computeLineDistances();
  return l;
};
/** Segments dessinés, avec leur couleur et leurs longueurs cumulées : ce que l'écran montre. */
const segments = (g: THREE.Object3D): string[] => g.children.flatMap((o) => {
  const l = o as THREE.Line & { isLineSegments?: boolean }, p = l.geometry.getAttribute("position"), d = l.geometry.getAttribute("lineDistance"), r: string[] = [];
  for (let i = 0; i + 1 < p.count; i += l.isLineSegments ? 2 : 1) {
    r.push(JSON.stringify([(l.material as THREE.LineBasicMaterial).color.getHex(), l.userData["groupe"] ?? null, [i, i + 1].map((k) => [p.getX(k), p.getY(k), p.getZ(k), d?.getX(k) ?? null])]));
  }
  return r;
}).sort();

describe("traits réunis", () => {
  it("mêmes segments, mêmes couleurs, mêmes tirets ; un objet par style et par étage", () => {
    const g = new THREE.Group();
    for (let i = 0; i < 20; i++) {
      const a = plein(i % 2 ? "#222222" : "#ff0000", P([i, 0, 0], [i, 1, 0], [i, 1, 2]));
      if (i >= 10) a.userData["groupe"] = "n2";
      g.add(a, tirets("#222222", P([i, 0, 0], [i, 5, 0], [i + 1, 5, 0.5])));
    }
    const avant = segments(g);
    reunirTraits(g);
    expect(segments(g)).toEqual(avant);
    expect(g.children).toHaveLength(5);
  });
  it("un trait suivi un par un, un maillage ou un trait déplacé restent seuls, à leur rang", () => {
    const g = new THREE.Group(), suivi = plein("#222222", P([0, 0, 0], [1, 0, 0])), bouge = plein("#222222", P([0, 0, 0], [1, 0, 0])), m = new THREE.Mesh();
    bouge.position.x = 3;
    g.add(m, plein("#222222", P([0, 0, 0], [0, 1, 0])), suivi, plein("#222222", P([0, 0, 0], [0, 0, 1])), bouge);
    reunirTraits(g, new Set([suivi]));
    expect(g.children.map((o) => [m, suivi, bouge].indexOf(o as never))).toEqual([0, -1, 1, 2]);
    expect(g.children.every((o) => o.parent === g)).toBe(true);
  });
});

/** Boîtes tournées, agrandies ou en miroir, en trois matières dont une transparente, sous un nœud lui-même tourné. */
function scene(nombre: number): THREE.Group {
  const h = tirage(302), racine = new THREE.Group(), noeud = new THREE.Group();
  const matieres = [new THREE.MeshStandardMaterial({ color: "red" }), new THREE.MeshStandardMaterial({ color: "blue" }), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 })];
  noeud.rotation.set(-Math.PI / 2, 0, 0.3);
  for (let i = 0; i < nombre; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5 + h(), 0.5 + h(), 0.5 + h()), matieres[i % 3]);
    m.geometry.clearGroups();
    m.name = `Objet ${i}`;
    m.userData = { rang: i };
    m.position.set(h() * 12, h() * 12, h() * 12);
    m.rotation.set(h() * 6, h() * 6, h() * 6);
    m.scale.set(1 + h(), 1, i % 4 === 0 ? -1 : 1);
    noeud.add(m);
  }
  const etiquette = new THREE.Object3D();
  etiquette.name = "étiquette";
  noeud.add(etiquette);
  racine.add(noeud);
  racine.position.set(3, 1, 2);
  racine.updateMatrixWorld(true);
  return racine;
}

describe("objets regroupés par matière", () => {
  it("un rayon touche le même objet, au même point, sur la même face", () => {
    const avant = scene(90), apres = scene(90), h = tirage(7), rayon = new THREE.Raycaster();
    regrouperObjets(apres);
    for (const lot of apres.children) expect(lot.children.length > 0 || decouperEnZones(lot, 60).length > 1).toBe(true);
    const lots = apres.children.flatMap((o) => (o.children.length ? [o] : decouperEnZones(o, 60)));
    apres.clear().add(...lots).updateMatrixWorld(true);
    let touches = 0;
    for (let i = 0; i < 1500; i++) {
      rayon.set(new THREE.Vector3(h() * 50 - 20, h() * 50 - 20, h() * 50 - 20), new THREE.Vector3());
      rayon.ray.direction.copy(new THREE.Vector3(3 + h() * 12, 1 + h() * 12, 2 - h() * 12).sub(rayon.ray.origin).normalize());
      const [a, b] = [avant, apres].map((r) => rayon.intersectObject(r, true)[0]);
      expect(!!a).toBe(!!b);
      if (!a || !b) continue;
      touches++;
      expect(objetTouche(b)).toEqual({ nom: a.object.name, donnees: a.object.userData });
      expect(b.point.distanceTo(a.point)).toBeLessThan(1e-4);
      const n = (x: THREE.Intersection) => x.face!.normal.clone().transformDirection(x.object.matrixWorld);
      // Face d'un objet en miroir : three.js rend la normale géométrique, au signe du miroir près.
      expect(Math.abs(n(a).dot(n(b)))).toBeGreaterThan(0.9999);
    }
    expect(touches).toBeGreaterThan(300);
  });
  it("un lot par matière opaque ; objets transparents et étiquettes gardent leur place", () => {
    const r = scene(90), noms: string[] = [], transparents: string[] = [];
    regrouperObjets(r);
    r.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) ((m.material as THREE.Material).transparent ? transparents : noms).push(m.name);
      else if (o.name) noms.push(o.name);
    });
    expect(noms).toEqual(["étiquette", "", ""]);
    expect(transparents).toHaveLength(30);
  });
  it("un nœud mobile emmène tous ses objets, eux seuls, au même endroit", () => {
    const r = new THREE.Group(), matiere = new THREE.MeshStandardMaterial(), mobiles = [new THREE.Group(), new THREE.Group()];
    const cube = (x: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(), matiere);
      m.geometry.clearGroups();
      m.position.set(x, 0, 0);
      return m;
    };
    r.add(...mobiles, cube(0), cube(2));
    mobiles.forEach((n, i) => n.add(cube(10 * (i + 1)), cube(10 * (i + 1) + 2)).position.set(0, 1, 0));
    // Un maillage seul, mobile lui-même : il garde son objet.
    const seul = cube(50);
    r.add(seul);
    mobiles.push(seul as unknown as THREE.Group);
    r.updateMatrixWorld(true);
    regrouperObjets(r, (o) => mobiles.includes(o as THREE.Group));
    expect(seul.parent).toBe(r);
    expect(mobiles.slice(0, 2).map((n) => n.children.length)).toEqual([1, 1]);
    const boite = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
    expect(boite(mobiles[0]!).min.toArray()).toEqual([9.5, 0.5, -0.5]);
    mobiles[0]!.position.y += 3;
    r.updateMatrixWorld(true);
    expect(boite(mobiles[0]!).min.y).toBe(3.5);
    expect(boite(mobiles[1]!).min.y).toBe(0.5);
    expect(boite(r.children.find((o) => !mobiles.includes(o as THREE.Group))!).max.toArray()).toEqual([2.5, 0.5, 0.5]);
  });
  it("un nœud mobile garde ses objets : ils se lèvent, tournent ou se cachent avec lui, le reste ne bouge pas", () => {
    const [avant, apres] = [scene(60), scene(60)].map((r) => {
      const etage = new THREE.Group(), seul = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      etage.name = "étage";
      seul.name = "toit";
      etage.position.set(3, 1, -2);
      etage.rotation.y = 0.4;
      etage.add(...scene(60).children);
      r.add(etage, seul);
      r.updateMatrixWorld(true);
      return { r, etage, seul };
    });
    regrouperObjets(apres!.r, (o) => o.name === "étage" || o.name === "toit");
    expect(apres!.seul.parent).toBe(apres!.r);
    const maillages = (o: THREE.Object3D) => { let n = 0; o.traverse((x) => void (n += (x as THREE.Mesh).isMesh ? 1 : 0)); return n; };
    expect(maillages(apres!.etage)).toBeLessThan(maillages(avant!.etage) / 2);
    const h = tirage(11), rayon = new THREE.Raycaster();
    for (const bouger of [() => undefined, (x: typeof avant) => void (x!.etage.position.y += 6), (x: typeof avant) => void (x!.etage.rotation.y = 2), (x: typeof avant) => void x!.r.remove(x!.etage)]) {
      for (const x of [avant, apres]) {
        bouger(x);
        x!.r.updateMatrixWorld(true);
      }
      let touches = 0;
      for (let i = 0; i < 600; i++) {
        rayon.set(new THREE.Vector3(h() * 50 - 20, h() * 50 - 20, h() * 50 - 20), new THREE.Vector3());
        rayon.ray.direction.copy(new THREE.Vector3(3 + h() * 12, 1 + h() * 12, 2 - h() * 12).sub(rayon.ray.origin).normalize());
        const [a, b] = [avant!, apres!].map((x) => rayon.intersectObject(x.r, true)[0]);
        expect(b ? objetTouche(b)!.nom : null).toBe(a ? a.object.name : null);
        if (!a || !b) continue;
        touches++;
        expect(b.point.distanceTo(a.point)).toBeLessThan(1e-4);
      }
      expect(touches).toBeGreaterThan(30);
    }
  });
  it("une forme lourde et répétée garde son tampon unique", () => {
    const r = new THREE.Group(), forme = new THREE.SphereGeometry(1, 64, 48), matiere = new THREE.MeshStandardMaterial();
    for (let i = 0; i < 3; i++) r.add(new THREE.Mesh(forme, matiere), new THREE.Mesh(new THREE.BoxGeometry(), matiere));
    r.traverse((o) => (o as THREE.Mesh).geometry?.clearGroups());
    regrouperObjets(r);
    expect(r.children.map((o) => (o as THREE.Mesh).geometry === forme)).toEqual([true, true, true, false]);
  });
  it("les normales suivent la rotation, l'échelle et le miroir", () => {
    const r = scene(60);
    regrouperObjets(r);
    r.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m.material as THREE.Material).transparent) return;
      const p = m.geometry.getAttribute("position"), n = m.geometry.getAttribute("normal"), k = m.geometry.index!;
      const v = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, k.getX(i));
      for (let i = 0; i < k.count; i += 3) {
        const [a, b, c] = [v(p, i), v(p, i + 1), v(p, i + 2)];
        expect(b.sub(a).cross(c.sub(a)).normalize().dot(v(n, i))).toBeGreaterThan(0.999);
      }
    });
  });
});

/** Triangles dessinés par une suite de maillages, dans l'ordre : positions des trois sommets. */
const triangles = (os: readonly THREE.Object3D[]): string[] => os.flatMap((o) => {
  const g = (o as THREE.Mesh).geometry, p = g.getAttribute("position"), n = g.index?.count ?? p.count, { start, count } = g.drawRange, r: string[] = [];
  for (let i = start; i < Math.min(n, start + count); i += 3) r.push([0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k)).map((k) => `${p.getX(k)},${p.getY(k)},${p.getZ(k)}`).join(" "));
  return r;
});

describe("zones d'un grand maillage", () => {
  const nappe = (n: number) => {
    const h = tirage(n), pos: number[] = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos.push(i / 10 + h(), h() * 3, h() * 3);
    return new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)), new THREE.MeshBasicMaterial());
  };
  it("mêmes triangles, même ordre, aucune copie, tampons communs à l'endroit et à l'envers ; chaque zone tient dans sa sphère", () => {
    const m = nappe(1003), z = decouperEnZones(m, 100);
    expect(z).toHaveLength(10);
    expect(triangles(z)).toEqual(triangles([m]));
    expect(decouperEnZones(new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial()), 100).map((x) => x.geometry)).toEqual(z.map((x) => x.geometry));
    for (const x of z) {
      expect((x.geometry.getAttribute("position").array as Float32Array).buffer).toBe((m.geometry.getAttribute("position").array as Float32Array).buffer);
      const p = x.geometry.getAttribute("position"), v = new THREE.Vector3(), { start, count } = x.geometry.drawRange;
      for (let i = start; i < Math.min(p.count, start + count); i++) expect(x.geometry.boundingSphere!.containsPoint(v.fromBufferAttribute(p, i))).toBe(true);
    }
  });
  it("une zone écartée par la caméra n'a aucun sommet dans l'image", () => {
    const h = tirage(11), z = decouperEnZones(nappe(2400), 100), v = new THREE.Vector3();
    let ecartees = 0;
    for (let c = 0; c < 60; c++) {
      const camera = new THREE.PerspectiveCamera(20 + h() * 60, 1.5, 0.05, 500);
      camera.position.set(h() * 240, h() * 20 - 10, h() * 20 - 10);
      camera.lookAt(h() * 240, h() * 3, h() * 3);
      camera.updateMatrixWorld(true);
      const image = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const x of z) {
        if (image.intersectsObject(x)) continue;
        ecartees++;
        const p = x.geometry.getAttribute("position"), { start, count } = x.geometry.drawRange;
        for (let i = start; i < Math.min(p.count, start + count); i++) if (image.containsPoint(v.fromBufferAttribute(p, i))) throw new Error("sommet visible dans une zone écartée");
      }
    }
    expect(ecartees).toBeGreaterThan(300);
  });
  it("un petit maillage, un objet transparent ou déjà partiel reste entier ; 24 zones au plus", () => {
    const transparent = nappe(500), partiel = nappe(500);
    (transparent.material as THREE.Material).transparent = true;
    partiel.geometry.setDrawRange(3, 300);
    expect([nappe(150), transparent, partiel].map((m) => decouperEnZones(m, 100).length)).toEqual([0, 0, 0]);
    expect(decouperEnZones(nappe(5000), 100)).toHaveLength(24);
  });
  it("les zones prennent la place du maillage ; les enfants gardés restent", () => {
    const g = new THREE.Group(), a = nappe(10), b = nappe(9000), c = nappe(9000);
    c.userData["suivi"] = true;
    g.add(a, b, c);
    zonerEnfants(g, (o) => "suivi" in o.userData);
    expect(g.children).toHaveLength(4);
    expect([g.children[0], g.children[3]]).toEqual([a, c]);
    expect(b.parent).toBeNull();
  });
  it("tri : les zones suivent leur rang quelle que soit la distance, le reste suit three.js", () => {
    const matiere = { id: 5 }, objet = (userData: object) => ({ userData }) as unknown as THREE.Object3D;
    const element = (id: number, z: number, zone?: object, material = matiere) => ({ id, z, renderOrder: 0, groupOrder: 0, material, object: objet(zone ? { zone } : {}) });
    const [z2, z0, z1] = [element(9, 1, { lot: 7, rang: 2 }), element(8, 9, { lot: 7, rang: 0 }), element(7, 5, { lot: 7, rang: 1 })];
    const loin = element(1, 8), pres = element(2, 3), avant = element(3, 99, undefined, { id: 1 });
    expect([z2, loin, z0, pres, z1, avant].sort(comparerOpaques)).toEqual([avant, pres, loin, z0, z1, z2]);
  });
});

describe("mémoire de la carte graphique", () => {
  it("au-delà du budget, les zones les plus anciennement vues partent ; jamais celles de l'image, ni celles qui viennent d'en sortir", () => {
    const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(9 * 1000), 3)), new THREE.MeshBasicMaterial());
    const zones = decouperEnZones(m, 100), moteur = { info: { render: { frame: 0 } } } as unknown as THREE.WebGLRenderer, parties: number[] = [];
    zones.forEach((z, i) => z.geometry.addEventListener("dispose", () => parties.push(i)));
    const dessiner = (image: number, l: number[]) => {
      moteur.info.render.frame = image;
      for (const i of l) zones[i]!.onBeforeRender(moteur, null!, null!, zones[i]!.geometry, null!, null!);
    };
    dessiner(1, [0, 1, 2, 3]);
    dessiner(2, [4, 5, 6, 7, 8, 9]);
    dessiner(100, [0, 5]);
    expect(libererZonesLointaines(moteur, 36_000)).toBe(36_000);
    expect(libererZonesLointaines(moteur, 18_000)).toBe(18_000);
    expect(parties).toEqual([1, 2, 3, 4, 6]);
    expect(libererZonesLointaines(moteur, 0)).toBe(7200);
    dessiner(101, [1]);
    expect(libererZonesLointaines(moteur, 0)).toBe(10_800);
    expect(parties.sort()).toEqual([1, 2, 3, 4, 6, 7, 8, 9]);
  });
});

it("[+] un nœud mobile garde sa place et ses objets, qui se dessinent par zones comme ceux d'une scène fixe", () => {
  const monter = (mobile: (o: THREE.Object3D) => boolean) => {
    const racine = new THREE.Group(), etage = new THREE.Group(), matiere = new THREE.MeshStandardMaterial();
    etage.name = "étage";
    for (let i = 0; i < 200; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 16), matiere);
      m.position.set((i % 20) * 5, 0, Math.floor(i / 20) * 5);
      etage.add(m);
    }
    racine.add(etage);
    racine.updateMatrixWorld(true);
    regrouperObjets(racine, mobile);
    zonerScene(racine, mobile);
    return { racine, etage };
  };
  const fixe = monter(() => false), anime = monter((o) => o.name === "étage");
  expect(fixe.racine.children.length).toBeGreaterThan(5);
  expect(anime.etage.parent).toBe(anime.racine);
  expect(anime.racine.children).toEqual([anime.etage]);
  // Les nœuds vidés par le regroupement ne comptent pas.
  const zones = (g: THREE.Object3D) => g.children.filter((o) => (o as THREE.Mesh).isMesh).length;
  expect(zones(anime.etage)).toBe(zones(fixe.racine));
});
