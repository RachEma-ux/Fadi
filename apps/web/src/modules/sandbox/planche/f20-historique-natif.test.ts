import { describe, expect, it } from "vitest";
import { aire, ajouterRectangle, machineParId, modeleVide, normalize, pousserTirer, scale, v3, type EvenementOutil } from "@parcours/sandbox-planche-model";
import { lireBrouillon, serialiserBrouillon } from "./brouillon";
import { annuler, enregistrer, historiqueInitial, operationAAnnuler, operationARetablir, retablir, pasDOrigine } from "./historique";

/** Les transitions des outils natifs alimentent le vrai historique local, sans navigateur ni serveur. */
function ouvrirOutil(id = "rectangle", initial = modeleVide(), selection: readonly string[] = []) {
  const machine = machineParId(id)!;
  let etat = machine.initial();
  let h = historiqueInitial(initial);
  const avancer = (...evenements: EvenementOutil[]) => {
    for (const ev of evenements) {
      const modele = h.present.modele;
      const tr = machine.traiter(etat, ev, { modele, selection, separateurDecimal: "," });
      etat = tr.etat;
      if (tr.selection) selection = tr.selection;
      if (tr.modele && tr.modele !== modele) {
        h = enregistrer(h, tr.modele, tr.operation ?? "Rectangle", tr.remplaceDernier === true, tr.operationRejouable ?? null);
      }
    }
    return h;
  };
  return { initial, avancer };
}

const rayon = (x: number, y: number) => ({ origine: v3(x, y, 10), direction: v3(0, 0, -1) });
const clic = (x: number, y: number): EvenementOutil => ({ genre: "clic", rayon: rayon(x, y), tolerance: .01 });
const survol = (x: number, y: number): EvenementOutil => ({ genre: "survol", rayon: rayon(x, y), tolerance: .01 });
const mesures = (texte: string): EvenementOutil => ({ genre: "saisie", texte });

describe("F20.1 : invariants à conserver lors du raccord des opérations", () => {
  it("commet un pas par clic/saisie validé et remplace ce même pas si les mesures sont corrigées", () => {
    const { initial, avancer } = ouvrirOutil();
    const amorce = avancer(clic(0, 0), survol(1, 1));
    expect(amorce.passe).toHaveLength(0);
    expect(amorce.present.modele).toBe(initial);

    const premier = avancer(mesures("4;3"));
    expect(premier.passe).toHaveLength(1);
    expect(premier.present.modele).not.toBe(initial);
    expect(premier.present.operationRejouable).toMatchObject({ genre: "rectangle", cote1: { x: 4 }, cote2: { y: 3 } });

    const corrige = avancer(mesures("8;2"));
    expect(corrige.passe).toHaveLength(1);
    expect(corrige.present.operationRejouable).toMatchObject({ genre: "rectangle", cote1: { x: 8 }, cote2: { y: 2 }, ancrage: { genre: "depart-fourni" } });
    const m = corrige.present.modele;
    const faces = Object.values(m.racine.faces);
    expect(faces).toHaveLength(1);
    expect(aire(m, faces[0]!.id)).toBeCloseTo(16, 10);
    const annule = annuler(corrige)!;
    expect(operationAAnnuler(corrige)).toBe("Rectangle");
    expect(operationARetablir(annule)).toBe("Rectangle");
    expect(pasDOrigine(annule.present).modele).toBe(initial);
    expect(annule.present.operationRejouable).toBeUndefined();
    expect(retablir(annule)?.present.modele).toBe(m);
    expect(retablir(annule)?.present.operationRejouable).toEqual(corrige.present.operationRejouable);
    const instant = new Date("2026-01-01T00:00:00Z");
    const brouillon = serialiserBrouillon(m, instant);
    expect(lireBrouillon(brouillon)).toEqual(m);
    expect(brouillon).not.toContain("operationRejouable");
  });

  it("copie répétée : changer l'espacement d'un réseau ne laisse pas un deuxième pas", () => {
    const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const boite = pousserTirer(sol, Object.keys(sol.racine.faces)[0]!, 1).modele;
    const selection = [...Object.keys(boite.racine.faces), ...Object.keys(boite.racine.aretes)];
    const { avancer } = ouvrirOutil("deplacer", boite, selection);
    const regard = scale(normalize(v3(-1, -1, -1)), 20);
    const pointsX = (m: typeof boite) => [...new Set(Object.values(m.racine.sommets)
      .map((s) => Math.round(s.position.x * 1e9) / 1e9))].sort((a, b) => a - b);
    const simple = avancer({ genre: "touche", touche: "Ctrl", etat: "enfoncee" },
      { genre: "clic", rayon: { origine: regard, direction: scale(regard, -1 / 20) }, tolerance: .01 },
      { genre: "touche", touche: "FlecheDroite", etat: "enfoncee" }, mesures("5"));
    expect(pointsX(simple.present.modele)).toEqual([0, 1, 5, 6]);
    expect(simple.present.operationRejouable).toEqual({ genre: "copier", delta: v3(5, 0, 0), reseau: { copies: 1 } });
    const reseau = avancer(mesures("x3"));
    expect(pointsX(reseau.present.modele)).toEqual([0, 1, 5, 6, 10, 11, 15, 16]);
    const corrige = avancer(mesures("2"));
    expect(pointsX(corrige.present.modele)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(reseau.passe).toHaveLength(1);
    expect(corrige.passe).toHaveLength(1);
    expect(corrige.present.operationRejouable).toEqual({ genre: "copier", delta: v3(2, 0, 0), reseau: { copies: 3 } });
    expect(pasDOrigine(annuler(corrige)!.present).modele).toBe(boite);
  });

  it("sortir de l'aperçu et refuser des dimensions invalides ne crée aucun pas", () => {
    const { initial, avancer } = ouvrirOutil();
    const avant = avancer(clic(0, 0), survol(1, 1));
    expect(avancer(mesures("abracadabra"))).toBe(avant);
    expect(avancer({ genre: "echap" })).toBe(avant);
    expect(avant.present.modele).toBe(initial);
    expect(annuler(avant)).toBeNull();
  });
});
