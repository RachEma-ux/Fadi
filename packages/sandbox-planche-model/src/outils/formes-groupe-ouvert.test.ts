/** (X-430) Les formes tracées pendant qu'un groupe est ouvert entrent dans ce groupe, à l'endroit exact du tracé. */
import { describe, expect, it } from "vitest";
import {
  type Id,
  type Modele,
  ajouterArc,
  ajouterRectangle,
  ajouterSegment,
  appliquer,
  contexte,
  deplacer,
  grouper,
  inverserMatrice,
  matriceChemin,
  mettreAEchelle,
  modeleVide,
  tourner,
} from "../geometrie-libre.js";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche } from "../delta.js";
import { rejouerGesteScript } from "../rejouer-geste-script.js";
import { type Vec3, dist, normalize, v3 } from "../vecteur.js";
import { clic, partie, saisie, survol, touche } from "./essais-formes.js";
import type { ContexteOutil, EvenementOutil, MachineOutil } from "./machine.js";
import { MACHINE_ARC } from "./arc.js";
import { MACHINE_ARC_2_POINTS, tangenteDepuisExtremite } from "./arc-2-points.js";
import { MACHINE_ARC_3_POINTS, MSG_SANS_TANGENTE } from "./arc-3-points.js";
import { MACHINE_CERCLE } from "./cercle.js";
import { MACHINE_POLYGONE } from "./polygone.js";
import { MACHINE_RECTANGLE } from "./rectangle.js";
import { MACHINE_RECTANGLE_PIVOTE } from "./rectangle-pivote.js";
import { MACHINE_SECTEUR } from "./secteur.js";
import { machineTexte3D } from "./texte-3d.js";

interface Lieu {
  readonly modele: Modele;
  readonly chemin: readonly Id[];
}

const carre = (m: Modele = modeleVide()) => {
  const r = ajouterRectangle(m, v3(-9, -9, 0), v3(1, 0, 0), v3(0, 1, 0));
  return { modele: r.modele, ids: r.rapport.crees.filter((id) => r.modele.racine.faces[id] ?? r.modele.racine.aretes[id]) };
};

function simple(pose: (m: Modele, id: Id) => Modele = (m) => m): Lieu {
  const c = carre();
  const g = grouper(c.modele, c.ids, { nom: "G" });
  return { modele: pose(g.modele, g.occurrence), chemin: [g.occurrence] };
}

function imbrique(): Lieu {
  const a = simple((m, id) => tourner(m, [id], v3(0, 0, 0), v3(0, 0, 1), 0.4).modele);
  const g = grouper(a.modele, a.chemin, { nom: "Parent" });
  let m = tourner(g.modele, [g.occurrence], v3(1, 2, 0), v3(0, 0, 1), -1.1).modele;
  m = mettreAEchelle(m, [g.occurrence], v3(0, 0, 0), { x: 2, y: 2, z: 2 }).modele;
  m = deplacer(m, [g.occurrence], v3(3, -4, 0)).modele;
  return { modele: m, chemin: [g.occurrence, Object.keys(contexte(m, g.occurrence).occurrences)[0] as Id] };
}

const LIEUX: readonly (readonly [string, () => Lieu])[] = [
  ["groupe simple", () => simple()],
  ["groupe déplacé et tourné", () => simple((m, id) => deplacer(tourner(m, [id], v3(0, 0, 0), v3(0, 0, 1), 0.7).modele, [id], v3(5, 1, 2)).modele)],
  ["groupe incliné", () => simple((m, id) => tourner(m, [id], v3(0, 0, 0), v3(1, 1, 0), 0.6).modele)],
  ["groupe en miroir", () => simple((m, id) => mettreAEchelle(m, [id], v3(0, 0, 0), { x: -1, y: 1, z: 1 }).modele)],
  ["groupe étiré", () => simple((m, id) => mettreAEchelle(m, [id], v3(0, 0, 0), { x: 3, y: 1, z: 0.5 }).modele)],
  ["groupes imbriqués, tournés et agrandis", imbrique],
];

const FORMES: readonly (readonly [string, MachineOutil<never>, readonly EvenementOutil[], number])[] = (
  [
    ["Rectangle", MACHINE_RECTANGLE, [clic(1, 1), survol(3, 2), saisie("2;1")], 4],
    ["Rectangle pivoté", MACHINE_RECTANGLE_PIVOTE, [clic(1, 1), clic(3, 2), survol(2, 3), clic(2, 3)], 4],
    ["Cercle", MACHINE_CERCLE, [clic(1, 1), survol(2, 1), clic(2, 1)], 24],
    ["Polygone", MACHINE_POLYGONE, [clic(1, 1), survol(2, 1), clic(2, 1)], 6],
    ["Arc", MACHINE_ARC, [clic(1, 1), clic(2, 1), survol(1.6, 1.8), clic(1, 2)], 12],
    ["Secteur", MACHINE_SECTEUR, [clic(1, 1), clic(2, 1), survol(1.6, 1.8), clic(1, 2)], 14],
    ["Arc 2 points", MACHINE_ARC_2_POINTS, [clic(1, 1), clic(3, 1), survol(2, 2), clic(2, 1.6)], 12],
    ["Arc 3 points", MACHINE_ARC_3_POINTS, [clic(1, 1), clic(2, 1.6), survol(3, 1), clic(3, 1)], 12],
  ] as const
).map(([n, m, e, a]) => [n, m as unknown as MachineOutil<never>, e, a] as const);

function jouer(machine: MachineOutil<never>, l: Lieu, ouvert: boolean) {
  const p = partie(machine, l.modele);
  const base = p.ctx;
  let chemin = ouvert ? l.chemin : [];
  p.ctx = (): ContexteOutil => ({ ...base(), ...(chemin.length ? { dans: chemin[chemin.length - 1] as Id, chemin } : {}) });
  return Object.assign(p, { fermer: () => void (chemin = []) });
}

/** Extrémités, dans le monde, des arêtes du contexte absentes de `avant`. */
function neuves(m: Modele, avant: Modele, chemin: readonly Id[]): Vec3[] {
  const dans = chemin[chemin.length - 1];
  const c = contexte(m, dans);
  const anciennes = contexte(avant, dans).aretes;
  const M = matriceChemin(m, chemin)!;
  return Object.values(c.aretes)
    .filter((a) => !anciennes[a.id])
    .flatMap((a) => [a.a, a.b].map((s) => appliquer(M, c.sommets[s]!.position)));
}

const memes = (a: readonly Vec3[], b: readonly Vec3[]) => {
  expect(a.length).toBe(b.length);
  for (const [x, y] of [[a, b], [b, a]] as const) for (const p of x) expect(Math.min(...y.map((q) => dist(p, q)))).toBeLessThan(1e-6);
};

describe("X-430 : formes tracées dans un groupe ouvert", () => {
  for (const [nomLieu, lieu] of LIEUX) {
    for (const [nom, machine, gestes, aretes] of FORMES) {
      it(`${nom}, ${nomLieu} : dans le groupe, au point tracé, en un seul pas`, () => {
        const l = lieu();
        const dehors = jouer(machine, l, false).jouer(...gestes);
        const dedans = jouer(machine, l, true).jouer(...gestes);
        expect(dedans.vue().erreur).toBeNull();
        expect(dedans.modele.racine).toEqual(l.modele.racine);
        const points = neuves(dedans.modele, l.modele, l.chemin);
        expect(points).toHaveLength(2 * aretes);
        memes(points, neuves(dehors.modele, l.modele, []));
        expect(dedans.historique).toHaveLength(2);
        expect(dedans.historique[0]).toBe(l.modele);
      });
    }
  }

  it("la courbe garde un centre et un rayon justes dans un groupe tourné et agrandi", () => {
    const l = imbrique();
    const p = jouer(MACHINE_CERCLE as unknown as MachineOutil<never>, l, true).jouer(clic(1, 1), survol(2, 1), clic(2, 1));
    const c = contexte(p.modele, l.chemin[1]);
    const k = Object.values(c.courbes)[0]!;
    const M = matriceChemin(p.modele, l.chemin)!;
    expect(dist(appliquer(M, k.centre), v3(1, 1, 0))).toBeLessThan(1e-9);
    expect(k.rayon).toBeCloseTo(0.5, 9);
    for (const a of k.aretes) expect(dist(c.sommets[c.aretes[a]!.a]!.position, k.centre)).toBeCloseTo(k.rayon, 9);
  });

  it("la correction après coup reste dans le groupe et remplace le même pas", () => {
    const l = imbrique();
    const p = jouer(MACHINE_RECTANGLE as unknown as MachineOutil<never>, l, true).jouer(clic(1, 1), survol(3, 2), clic(3, 2), saisie("4;3"));
    expect(p.historique).toHaveLength(2);
    expect(p.modele.racine).toEqual(l.modele.racine);
    memes(neuves(p.modele, l.modele, l.chemin), [v3(1, 1, 0), v3(5, 1, 0), v3(5, 4, 0), v3(1, 4, 0), v3(1, 1, 0), v3(5, 1, 0), v3(5, 4, 0), v3(1, 4, 0)]);
  });

  it("groupe refermé avant la correction : la forme n'est jamais sortie du groupe", () => {
    const l = simple();
    const p = jouer(MACHINE_RECTANGLE as unknown as MachineOutil<never>, l, true);
    p.jouer(clic(1, 1), survol(3, 2), clic(3, 2));
    const pose = p.modele;
    p.fermer();
    p.jouer(saisie("4;3"));
    expect(p.modele).toBe(pose);
  });

  it("groupe aplati à une échelle nulle : refus lisible, rien n'est posé ailleurs", () => {
    const l = simple();
    const o = l.modele.racine.occurrences[l.chemin[0]!]!;
    const plat: Modele = { ...l.modele, racine: { ...l.modele.racine, occurrences: { [o.id]: { ...o, transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } } } };
    const p = jouer(MACHINE_RECTANGLE as unknown as MachineOutil<never>, { modele: plat, chemin: l.chemin }, true).jouer(clic(1, 1), survol(3, 2), clic(3, 2));
    expect(p.modele).toBe(plat);
    expect(p.vue().erreur).toMatch(/échelle nulle/);
  });

  it("le geste rejouable du rectangle redonne la même forme dans le groupe", () => {
    const l = imbrique();
    const dans = l.chemin[1]!;
    const rect = MACHINE_RECTANGLE as unknown as MachineOutil<never>;
    const p = jouer(rect, l, true).jouer(clic(1, 1), survol(3, 2));
    const t = rect.traiter(p.etat, clic(3, 2), p.ctx());
    const c = contexte(l.modele, dans);
    const coin = Object.values(contexte(t.modele!, dans).sommets).find((s) => !c.sommets[s.id] && dist(appliquer(matriceChemin(l.modele, l.chemin)!, s.position), v3(1, 1, 0)) < 1e-6)!.position;
    const r = rejouerGesteScript(l.modele, t.operationRejouable!, [], dans, [coin.x, coin.y, coin.z]);
    expect(r.ok).toBe(true);
    if (r.ok) memes(neuves(r.resultat.modele, l.modele, l.chemin), neuves(t.modele!, l.modele, l.chemin));
  });

  it("à plusieurs : le collègue reçoit la forme dans le même groupe, et l'annulation la retire chez lui", () => {
    const l = imbrique();
    const p = jouer(MACHINE_CERCLE as unknown as MachineOutil<never>, l, true).jouer(clic(1, 1), survol(2, 1), clic(2, 1));
    const recu = appliquerDeltaPlanche(l.modele, differencePlanche(l.modele, p.modele)!);
    expect(empreintePlanche(recu)).toBe(empreintePlanche(p.modele));
    // Le collègue a dessiné à la racine entre-temps : les deux tracés tiennent.
    const collegue = jouer(MACHINE_RECTANGLE as unknown as MachineOutil<never>, l, false).jouer(clic(6, 6), survol(7, 7), clic(7, 7)).modele;
    const reuni = appliquerDeltaPlanche(collegue, differencePlanche(l.modele, p.modele)!);
    expect(Object.keys(contexte(reuni, l.chemin[1]).courbes)).toHaveLength(1);
    expect(Object.keys(reuni.racine.faces)).toHaveLength(1);
    const annule = appliquerDeltaPlanche(recu, differencePlanche(p.modele, p.historique[0]!)!);
    expect(empreintePlanche(annule)).toBe(empreintePlanche(l.modele));
  });

  it("Texte 3D : l'objet entre dans le groupe, à sa place dans le monde", () => {
    const l = imbrique();
    const pose = (ouvert: boolean) => {
      const p = jouer(machineTexte3D as unknown as MachineOutil<never>, l, ouvert);
      p.etat = { ...(machineTexte3D.initial() as object), texte: "AB", hauteur: 1, plein: true, extrusion: 0.2, boite: false } as never;
      return p.jouer(clic(1, 1)).modele;
    };
    const dedans = pose(true);
    const dehors = pose(false);
    expect(dedans.racine).toEqual(l.modele.racine);
    const monde = (m: Modele, chemin: readonly Id[]) => {
      const c = contexte(m, chemin[chemin.length - 1]);
      const o = Object.values(c.occurrences).find((x) => m.definitions[x.definition]?.nom.startsWith("Texte 3D"))!;
      const M = matriceChemin(m, [...chemin, o.id])!;
      return Object.values(m.definitions[o.definition]!.contenu.sommets).map((s) => appliquer(M, s.position));
    };
    memes(monde(dedans, l.chemin), monde(dehors, []));
  });

  describe("tangence au départ : lue dans le groupe ouvert, jamais à la racine", () => {
    const DEPART = v3(3, 1, 0);
    const arc2 = MACHINE_ARC_2_POINTS as unknown as MachineOutil<never>;
    const arc3 = MACHINE_ARC_3_POINTS as unknown as MachineOutil<never>;
    const tangente = (etat: unknown) => (etat as { tangente: Vec3 | null }).tangente;
    const chez = (l: Lieu, ouvert: boolean) => {
      const M = ouvert ? matriceChemin(l.modele, l.chemin)! : null;
      const inv = M && inverserMatrice(M)!;
      return { dans: ouvert ? l.chemin[l.chemin.length - 1] : undefined, vers: (p: Vec3) => (inv ? appliquer(inv, p) : p) };
    };
    /** Arête du monde (1;0) → (3;1), posée dans le groupe ou à la racine. */
    const avecLigne = (l: Lieu, ouvert: boolean): Lieu => {
      const { dans, vers } = chez(l, ouvert);
      return { ...l, modele: ajouterSegment(l.modele, vers(v3(1, 0, 0)), vers(DEPART), dans ? { dans } : {}).modele };
    };
    /** Arête de la racine qui finit au même point du monde, à angle droit de l'autre. */
    const avecLeurre = (l: Lieu): Lieu => ({ ...l, modele: ajouterSegment(l.modele, v3(4, -1, 0), DEPART).modele });
    const gestes3 = [clic(3, 1), touche("Alt"), clic(5, 3), survol(4, 6), clic(4, 6)];

    for (const [nomLieu, lieu] of LIEUX) {
      it(`Arc 3 points sur une arête, ${nomLieu} : même arc qu'à la racine, malgré une arête de la racine au même point`, () => {
        const a = avecLeurre(avecLigne(lieu(), true)), b = avecLigne(lieu(), false);
        const dedans = jouer(arc3, a, true).jouer(...gestes3.slice(0, 2));
        expect(dist(tangente(dedans.etat)!, normalize(v3(2, 1, 0)))).toBeLessThan(1e-9);
        dedans.jouer(...gestes3.slice(2));
        const dehors = jouer(arc3, b, false).jouer(...gestes3);
        expect(dedans.modele.racine).toEqual(a.modele.racine);
        memes(neuves(dedans.modele, a.modele, a.chemin), neuves(dehors.modele, b.modele, []));
      });
    }

    for (const [nomLieu, lieu] of LIEUX) {
      it(`Arcs 2 et 3 points au bout d'un arc, ${nomLieu} : même suite qu'à la racine`, () => {
        const premier = [clic(1, 1), clic(2, 1.6), survol(3, 1), clic(3, 1)];
        const pose = (ouvert: boolean) => {
          const l = lieu();
          return { ...l, modele: jouer(arc3, l, ouvert).jouer(...premier).modele };
        };
        const a = avecLeurre(pose(true)), b = pose(false);
        for (const [machine, gestes] of [
          [arc2, [clic(3, 1), survol(5, 2), clic(5, 2, true)]],
          [arc3, gestes3],
        ] as const) {
          const dedans = jouer(machine, a, true).jouer(...gestes), dehors = jouer(machine, b, false).jouer(...gestes);
          expect(dedans.historique).toHaveLength(2);
          memes(neuves(dedans.modele, a.modele, a.chemin), neuves(dehors.modele, b.modele, []));
        }
      });
    }

    it("arc étiré avec son groupe : la suite prolonge la courbe telle qu'elle est vue", () => {
      // Arc de rayon 1 qui finit en (0,6;0,8), puis étiré trois fois en x.
      const arc = partie(MACHINE_ARC_3_POINTS).jouer(clic(0, -1), clic(1, 0), survol(0.6, 0.8), clic(0.6, 0.8)).modele;
      const g = grouper(arc, Object.keys(arc.racine.aretes), { nom: "G" });
      const m = mettreAEchelle(g.modele, [g.occurrence], v3(0, 0, 0), { x: 3, y: 1, z: 1 }).modele;
      const attendue = normalize(v3(-0.8 * 3, 0.6, 0));
      for (const [machine, gestes] of [[arc2, [clic(1.8, 0.8)]], [arc3, [clic(1.8, 0.8), touche("Alt")]]] as const) {
        const p = jouer(machine, { modele: m, chemin: [g.occurrence] }, true).jouer(...gestes);
        expect(dist(tangente(p.etat)!, attendue)).toBeLessThan(1e-9);
      }
    });

    it("arc rond dans le monde, dernier côté symétrique par rapport à l'axe d'étirement : tangente du cercle", () => {
      const l = simple((m, id) => mettreAEchelle(m, [id], v3(0, 0, 0), { x: 3, y: 1, z: 1 }).modele);
      const p = (degres: number): readonly [number, number] => [2 * Math.cos((degres * Math.PI) / 180), 2 * Math.sin((degres * Math.PI) / 180)];
      const points = Array.from({ length: 7 }, (_, i) => v3(...p(30 * i - 165), 0));
      const inv = inverserMatrice(matriceChemin(l.modele, l.chemin)!)!;
      const m = ajouterArc(l.modele, points, { centre: v3(0, 0, 0), rayon: 2, normale: v3(0, 0, 1) }, { dans: l.chemin[0]!, vers: inv }).modele;
      const t = tangenteDepuisExtremite(m, points[6]!, { dans: l.chemin[0]!, chemin: l.chemin })!;
      expect(dist(t.tangente, v3(-Math.sin(Math.PI / 12), Math.cos(Math.PI / 12), 0))).toBeLessThan(1e-9);
    });

    for (const [nomLieu, lieu] of LIEUX) {
      it(`flèche tapée sans bouger après un arc, ${nomLieu} : du même côté qu'à la racine`, () => {
        const premier = [clic(1, 1), clic(2, 1.6), survol(3, 1), clic(3, 1)], suite = [clic(3, 1), clic(5, 4), saisie("0.5")];
        const pose = (ouvert: boolean) => {
          const l = lieu();
          return { ...l, modele: jouer(arc3, l, ouvert).jouer(...premier).modele };
        };
        const a = pose(true), b = pose(false);
        const dedans = jouer(arc2, a, true).jouer(...suite), dehors = jouer(arc2, b, false).jouer(...suite);
        memes(neuves(dedans.modele, a.modele, a.chemin), neuves(dehors.modele, b.modele, []));
      });
    }

    it("une arête de la racine seule ne donne pas de tangente dans le groupe ouvert", () => {
      const p = jouer(arc3, avecLeurre(simple()), true).jouer(clic(3, 1), touche("Alt"));
      expect([tangente(p.etat), p.vue().erreur]).toEqual([null, MSG_SANS_TANGENTE]);
    });
  });
});
