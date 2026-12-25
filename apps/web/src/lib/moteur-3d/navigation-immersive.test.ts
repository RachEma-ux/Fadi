import { describe, expect, it } from "vitest";
import { avancerVisite, commencerVisite, franchirVisite, guiderVisite, preparerParcoursVisite, type MondeImmersif, type PassageImmersif, type PointImmersif } from "./navigation-immersive";

const p = (x: number, y = 0, z = 0): PointImmersif => ({ x, y, z });

/** Appuis synthétiques pour éprouver le contrat sans démarrer un moteur WebGL. */
function monde(obstacle: MondeImmersif["obstacle"] = () => null): MondeImmersif {
  const limites = new Map([
    ["a", [0, 2, 0]], ["porte", [2, 3, 0]], ["b", [3, 6, 0]], ["c", [3, 6, 3]],
  ]);
  const liaisons: readonly PassageImmersif[] = [
    { id: "porte", source: "ouverture", de: "a", vers: "b", genre: "baie", chemin: [p(2), p(3)], hauteur: 2.1 },
    { id: "escalier", source: "volee", de: "b", vers: "c", genre: "escalier", chemin: [p(5), p(5.5, 0, 1), p(6, 0, 3)], hauteur: null },
  ];
  const contient = (appui: string, point: PointImmersif) => {
    const l = limites.get(appui);
    return !!l && l[0]! <= point.x && point.x <= l[1]! && point.z === l[2] && Math.abs(point.y) <= 1;
  };
  return {
    locaux: [
      { id: "a", face: "face-a", niveau: "bas", centre: p(1), hauteur: 3 },
      { id: "b", face: "face-b", niveau: "bas", centre: p(4), hauteur: 3 },
      { id: "c", face: "face-c", niveau: "haut", centre: p(5, 0, 3), hauteur: 3 },
    ],
    liaisons, contient, obstacle,
    segmentPraticable(appuis, depart, arrivee) {
      return contient(appuis[0]!, depart) && contient(appuis.at(-1)!, arrivee);
    },
    trajetLocal(id, depart, arrivee) {
      return contient(id, depart) && contient(id, arrivee) ? [depart, arrivee] : null;
    },
  };
}

function valeur<T>(r: { ok: true; valeur: T } | { ok: false; motif: string }): T {
  if (!r.ok) throw new Error(r.motif);
  return r.valeur;
}

describe("A12 · navigation immersive pure", () => {
  it("entre dans un local disponible avec la hauteur demandée et garde l'état en cas de refus", () => {
    const g = monde();
    const d = valeur(commencerVisite(g, "a", 1.6));
    expect(d.sol).toEqual(p(1));
    expect(commencerVisite(g, "inconnu", 1.6)).toEqual({ ok: false, motif: "local-indisponible" });
    expect(commencerVisite(g, "a", 3)).toEqual({ ok: false, motif: "hauteur-indisponible" });
    expect(avancerVisite(g, d, p(1, 2))).toEqual({ ok: false, motif: "hors-circulation" });
    expect(d.sol).toEqual(p(1));
  });

  it("traverse une baie dans les deux sens en gardant l'appui intermédiaire", () => {
    const g = monde();
    const d = valeur(commencerVisite(g, "a", 1.6));
    const sousBaie = valeur(avancerVisite(g, d, p(2.5)));
    expect(sousBaie.appui).toBe("porte");
    const b = valeur(avancerVisite(g, sousBaie, p(4)));
    expect(b.appui).toBe("b");
    expect(valeur(avancerVisite(g, b, p(1))).appui).toBe("a");
  });

  it("garde la position lorsqu'un obstacle se trouve au milieu du déplacement", () => {
    const g = monde((a, b) => a.x < 1.5 && b.x > 1.5 && a.z >= 1.6 ? "face-obstacle" : null);
    const etat = valeur(commencerVisite(g, "a", 1.6));
    expect(avancerVisite(g, etat, p(4))).toEqual({ ok: false, motif: "obstacle", obstacle: "face-obstacle" });
    expect(etat.sol).toEqual(p(1));
  });

  it("contrôle les hauteurs issues de l'ouverture et exige une liaison pour changer de niveau", () => {
    const g = monde();
    const tropHaut = valeur(commencerVisite(g, "a", 2.4));
    expect(franchirVisite(g, tropHaut, "porte")).toEqual({ ok: false, motif: "hauteur-indisponible" });
    const depart = valeur(commencerVisite(g, "b", 1.6));
    expect(avancerVisite(g, depart, p(5, 0, 3))).toEqual({ ok: false, motif: "hors-circulation" });
    const trajet = valeur(franchirVisite(g, depart, "escalier"));
    expect(trajet.troncons.map((t) => t.source)).toEqual(["face-b", "volee"]);
    expect(trajet.troncons[1]?.points).toEqual([p(5), p(5.5, 0, 1), p(6, 0, 3)]);
    expect(trajet.arrivee.appui).toBe("c");
  });

  it("guide vers le local d'un autre niveau par les seules liaisons attestées", () => {
    const g = monde();
    const d = valeur(commencerVisite(g, "a", 1.6));
    const trajet = valeur(guiderVisite(g, d, "c"));
    expect(trajet.troncons.map((t) => t.source)).toEqual(["face-a", "ouverture", "face-b", "volee", "face-c"]);
    expect(trajet.arrivee.sol).toEqual(p(5, 0, 3));
    const coupe = monde((a, b) => a.x < 2.5 && b.x > 2.5 ? "baie-obstruee" : null);
    const dCoupe = valeur(commencerVisite(coupe, "a", 1.6));
    expect(guiderVisite(coupe, dCoupe, "c")).toEqual({ ok: false, motif: "destination-inaccessible" });
  });

  it("traverse un dégagement sans local, à la marche et en visite guidée", () => {
    const base = monde();
    const g: MondeImmersif = {
      ...base,
      locaux: base.locaux.filter((l) => l.id !== "b"),
      degagements: base.locaux.filter((l) => l.id === "b"),
      liaisons: base.liaisons.map((l) => (l.id === "porte" ? { ...l, genre: "libre" as const, hauteur: null } : l)),
    };
    const d = valeur(commencerVisite(g, "a", 1.6));
    expect(valeur(avancerVisite(g, d, p(4))).appui).toBe("b");
    expect(valeur(guiderVisite(g, d, "c")).arrivee.appui).toBe("c");
  });

  it("refuse de réutiliser une position ou un guidage avec un graphe révisé", () => {
    const g = monde();
    const d = valeur(commencerVisite(g, "a", 1.6));
    const nouveau = monde();
    expect(avancerVisite(nouveau, d, p(2))).toEqual({ ok: false, motif: "revision-modifiee" });
    expect(franchirVisite(nouveau, d, "porte")).toEqual({ ok: false, motif: "revision-modifiee" });
    expect(guiderVisite(nouveau, d, "c")).toEqual({ ok: false, motif: "revision-modifiee" });
  });
});

describe("A16b · parcours de visite ordonné", () => {
  it("enchaîne les stations dans l'ordre, emprunte les marches et autorise un retour", () => {
    const g = monde();
    const trajet = valeur(preparerParcoursVisite(g, ["a", "b", "c", "b"], 1.6));
    expect(trajet.depart.sol).toEqual(p(1));
    expect(trajet.etapes.map((etape) => etape.arrivee.appui)).toEqual(["b", "c", "b"]);
    expect(trajet.etapes[0]?.troncons.map((t) => t.source)).toEqual(["face-a", "ouverture", "face-b"]);
    expect(trajet.etapes[1]?.troncons.find((t) => t.source === "volee")?.points).toEqual([p(5), p(5.5, 0, 1), p(6, 0, 3)]);
    expect(trajet.etapes[2]?.troncons.find((t) => t.source === "volee")?.points).toEqual([p(6, 0, 3), p(5.5, 0, 1), p(5)]);
  });

  it("désigne la première étape devenue inaccessible sans retourner de parcours partiel", () => {
    const g = monde((a, b) => a.z < 2 && b.z > 2 ? "volee-obstruee" : null);
    expect(preparerParcoursVisite(g, ["a", "b", "c"], 1.6)).toEqual({ ok: false, motif: "destination-inaccessible", etape: 2 });
    expect(preparerParcoursVisite(g, ["a", "absent"], 1.6)).toEqual({ ok: false, motif: "local-indisponible", etape: 1 });
    expect(preparerParcoursVisite(g, ["absent", "a"], 1.6)).toEqual({ ok: false, motif: "local-indisponible", etape: 0 });
    expect(preparerParcoursVisite(g, ["a"], 1.6)).toEqual({ ok: false, motif: "parcours-incomplet", etape: 0 });
  });

  it("garde les points du détour fourni par le graphe", () => {
    const g = monde();
    const detour: MondeImmersif = {
      ...g,
      trajetLocal(id, depart, arrivee) {
        const chemin = g.trajetLocal(id, depart, arrivee);
        return id === "a" && chemin ? [depart, p(1.5, 0.7), arrivee] : chemin;
      },
    };
    const trajet = valeur(preparerParcoursVisite(detour, ["a", "b"], 1.6));
    expect(trajet.etapes[0]?.troncons[0]?.points).toEqual([p(1), p(1.5, 0.7), p(2)]);
  });
});
