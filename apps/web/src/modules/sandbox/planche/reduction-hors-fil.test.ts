import { describe, expect, it } from "vitest";
import { construireMaillageImporte, modeleVide, poserObjetsImportes, v3 } from "@parcours/sandbox-planche-model";
import { ErreurHote } from "../../../lib/calcul/hote-worker";
import { calculerReduction, issueDepuisErreur } from "./reduction-hors-fil";
import { NATURE_REDUCTION, TRAITEMENTS_REDUCTION } from "./reduction-traitements";
import { validerValeurReduction } from "./validation-reduction";
import { NATURE_VOLUME } from "./volume-traitements";

/** Contenu d'une sphère de 16 × 8 facettes, tel que l'import le pose. */
function maillage() {
  const p = (i: number, j: number) => v3(Math.sin(Math.PI * j / 8) * Math.cos(Math.PI * i / 8), Math.sin(Math.PI * j / 8) * Math.sin(Math.PI * i / 8), Math.cos(Math.PI * j / 8));
  const triangles: [ReturnType<typeof v3>, ReturnType<typeof v3>, ReturnType<typeof v3>][] = [];
  for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) {
    if (j > 0) triangles.push([p(i, j), p(i, j + 1), p(i + 1, j)]);
    if (j < 7) triangles.push([p(i + 1, j), p(i, j + 1), p(i + 1, j + 1)]);
  }
  const pose = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const { modele, occurrences } = poserObjetsImportes(modeleVide(), [{ contenu: construireMaillageImporte("Sphère", triangles), genre: "groupe", poses: [pose] }], {});
  return modele.definitions[modele.racine.occurrences[occurrences[0]!]!.definition]!.contenu;
}

/** Pilote B3 (ADR-COMPUTE-01) : le contrat de la Planche (« fini », « trop long », erreur, annulé = rien) est gardé. */
describe("Réduire le maillage hors du fil principal, sur l'hôte commun des Workers", () => {
  it("issues : annulée ou remplacée → rien ; délai → trop long ; plantage ou calcul → erreur avec son message", () => {
    expect(issueDepuisErreur(new ErreurHote("annulee", "a"))).toBeNull();
    expect(issueDepuisErreur(new ErreurHote("remplacee", "r"))).toBeNull();
    expect(issueDepuisErreur(new ErreurHote("delai", "d"))).toEqual({ genre: "trop-long" });
    // Le motif de l'hôte est dit dans la langue de l'interface (dictionnaire de la Planche), jamais tel quel.
    expect(issueDepuisErreur(new ErreurHote("interrompu", "Worker interrompu"))).toEqual({ genre: "erreur", message: "Calcul interrompu ; il sera relancé à la prochaine demande." });
    expect(issueDepuisErreur(new Error("calcul impossible"))).toEqual({ genre: "erreur", message: "calcul impossible" });
  });

  it("la table de traitements ne porte que la réduction, sous une nature stable", () => {
    expect(Object.keys(TRAITEMENTS_REDUCTION)).toEqual([NATURE_REDUCTION]);
  });

  it("Worker disponible mais impossible à construire : erreur avec le motif, jamais un calcul direct silencieux (revue de Dot)", async () => {
    let creations = 0;
    const calcul = calculerReduction({} as never, "objet", {} as never, 1, 1, {
      workerDisponible: true,
      creer: () => { creations += 1; throw new Error("construction du Worker refusée"); },
    });
    expect(await calcul.issue).toEqual({ genre: "erreur", message: "construction du Worker refusée" });
    expect(creations).toBe(1);
  });

  it("Worker construit : le calcul passe par lui (message posté), pas par le calcul direct", async () => {
    const postes: unknown[] = [];
    const faux = { postMessage: (m: unknown) => postes.push(m), addEventListener: () => undefined, terminate: () => undefined } as unknown as Worker;
    const calcul = calculerReduction({} as never, "objet", {} as never, 1, 1, { workerDisponible: true, creer: () => faux });
    await Promise.resolve();
    expect(postes).toHaveLength(1);
    calcul.annuler();
    expect(await calcul.issue).toBeNull();
  });

  it("une réponse incomplète du Worker est une erreur, jamais « fini » ni un écart de 0 (audit de #756)", async () => {
    const repondre = async (valeur: unknown) => {
      let ecoute: (e: unknown) => void = () => undefined;
      const faux = { postMessage: (m: { id: number }) => queueMicrotask(() => ecoute({ data: { id: m.id, valeur } })),
        addEventListener: (type: string, f: (e: unknown) => void) => { if (type === "message") ecoute = f; }, terminate: () => undefined } as unknown as Worker;
      return calculerReduction({} as never, "objet", {} as never, 1, 1, { workerDisponible: true, creer: () => faux }).issue;
    };
    const vide = { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} };
    const apercu = { facesAvant: 8, facesApres: 4, trianglesAvant: 8, trianglesApres: 4, ecart: 0.01, aretesVives: 0, aretesVivesGardees: 0, occurrences: 1, matieres: [], frontieres: 0, adoucir: false, contenu: vide };
    for (const valeur of [null, {}, { resultat: { ok: true, ...apercu } }, { ms: 1, resultat: { ok: true } }, { ms: 1, resultat: { ok: true, ...apercu, ecart: Number.NaN } },
      { ms: 1, resultat: { ok: false, erreur: "ecart" } }, { ms: 1, resultat: { ok: false, erreur: "ecart", apercu: { ...apercu, ecart: undefined } } }, { ms: 1, resultat: { ok: false, erreur: "autre" } }]) {
      expect(await repondre(valeur)).toMatchObject({ genre: "erreur" });
    }
    for (const resultat of [{ ok: true, ...apercu }, { ok: false, erreur: "ecart", apercu }, { ok: false, erreur: "verrouille" }]) {
      expect(await repondre({ ms: 1, resultat })).toEqual({ genre: "fini", ms: 1, resultat });
    }
  });

  it("un vrai calcul, réduit, refusé ou recomposé, passe la même garde", async () => {
    const sphere = maillage();
    const direct = await calculerReduction(sphere, "Sphère", { part: 0.5, ecartMax: 1, angleVif: 30 }, 1, 1, { workerDisponible: false, creer: () => { throw new Error("jamais"); } }).issue;
    expect(direct).toMatchObject({ genre: "fini", resultat: { ok: true } });
    const strict = await calculerReduction(sphere, "Sphère", { part: 0.1, ecartMax: 1e-6, angleVif: 30 }, 1, 1, { workerDisponible: false, creer: () => { throw new Error("jamais"); } }).issue;
    expect(strict).toMatchObject({ genre: "fini", resultat: { ok: false, erreur: "ecart" } });
    expect(validerValeurReduction(NATURE_VOLUME, { ms: 1, resultat: { ok: true, contenu: sphere, prochainId: 9 } })).toBeNull();
    expect(validerValeurReduction(NATURE_VOLUME, { ms: 1, resultat: { ok: false, motif: "vide" } })).toBeNull();
    for (const resultat of [{ ok: true, contenu: sphere }, { ok: true, prochainId: 9 }, { ok: false }]) expect(validerValeurReduction(NATURE_VOLUME, { ms: 1, resultat })).not.toBeNull();
  });
});
