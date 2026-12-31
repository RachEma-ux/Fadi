import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { resumeScenarios, ScenariosSite, SegmentsEcartes, textePoint, titreSegment, type Recu } from "./ScenariosSite";

const recu = (revisionEtude: number): Recu => ({
  id: String(revisionEtude), revisionEtude, producteur: "00", sourceId: "p", revisionSource: "3", objetId: "e1", auteurDisponible: true,
  segment: { repere: "local-3d", unite: "m", debut: { x: 1, y: 2, z: 0 }, fin: { x: 4, y: 6, z: 0 } },
});

describe("ScenariosSite", () => {
  it("résume la section pliée pour la révision ouverte", () => {
    expect(resumeScenarios({ etat: "chargement" }, 2)).toBe("Chargement…");
    expect(resumeScenarios({ etat: "erreur" }, 2)).toBe("Lecture des scénarios indisponible.");
    expect(resumeScenarios({ etat: "prete", valeur: [recu(1)] }, 2)).toBe("Aucun segment rattaché à la révision 2");
    expect(resumeScenarios({ etat: "prete", valeur: [recu(2)] }, 2)).toBe("1 segment rattaché à la révision 2");
    expect(resumeScenarios({ etat: "prete", valeur: [recu(2), { ...recu(2), id: "x" }] }, 2)).toBe("2 segments rattachés à la révision 2");
  });

  it("écrit les points dans le repère natif, sans troisième coordonnée inventée", () => {
    expect(textePoint({ x: 1, y: 2 })).toBe("(1 ; 2)");
    expect(textePoint({ x: 1, y: 2, z: 3 })).toBe("(1 ; 2 ; 3)");
    expect(textePoint({ x: 4.5, y: 0 })).toBe("(4,5 ; 0)");
  });

  it("désigne un segment par son rang et ses deux bouts, jamais par son identifiant", () => {
    const s = { id: "7c0f3a52", repere: "local-3d", unite: "m" };
    expect(titreSegment({ ...s, debut: { x: 0, y: 0 }, fin: { x: 4.5, y: 0 } }, 1)).toBe("2 · (0 ; 0) → (4,5 ; 0) · m");
    expect(titreSegment(s, 0)).toBe("1 · m");
  });

  it("est pliée par défaut et refuse le rattachement d’un brouillon modifié", () => {
    const html = renderToStaticMarkup(<ScenariosSite etude={{ id: "1", revision: 2 }} enregistree={false} />);
    expect(html).toMatch(/^<details class="as-scenarios">/);
    expect(html).not.toContain("open");
    expect(html).toContain("Enregistrez le brouillon avant de rattacher un scénario.");
    expect(html).toContain("Repère du site : non évalué.");
    expect(html).toMatch(/<fieldset disabled/);
  });

  it("dit combien d’éléments ne sont pas proposés et pourquoi, section pliée ; rien quand tout l’est", () => {
    expect(renderToStaticMarkup(<SegmentsEcartes ecartes={[]} />)).toBe("");
    const html = renderToStaticMarkup(<SegmentsEcartes ecartes={[{ motif: "autre-geometrie", nombre: 2, exemples: ["mur-1", "mur-2"] }, { motif: "inconnu", nombre: 1, exemples: [] }]} />);
    expect(html).toContain("3 éléments non proposés");
    expect(html).toContain("Autre objet qu’une ligne");
    expect(html).toContain("mur-1, mur-2");
    expect(html).toContain("Exemples :");
    expect(renderToStaticMarkup(<SegmentsEcartes ecartes={[{ motif: "longueur-nulle", nombre: 1, exemples: ["l"] }]} />)).toContain("Exemple :");
    expect(html).toContain("Géométrie non prise en charge");
    expect(html).not.toContain("open");
  });
});
