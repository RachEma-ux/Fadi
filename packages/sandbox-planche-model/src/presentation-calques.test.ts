/** Calques animés déclarés dans la Planche : une balise, des objets, une scène ; rien n'est ajouté sans déclaration. */
import { describe, expect, it } from "vitest";
import { type Modele, baliserOccurrences, creerGroupeDepuisFaces, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { accepterPlanDeVol, planDeVolDe } from "./plan-de-vol.js";
import { calquesDuModele } from "./presentation-calques.js";
import { cleDuPlan, estReglagesPresentation, reglagesPresentationDe, reglerCalquesAnimes } from "./presentation.js";
import { presentationSansPosition } from "./presentation-sans-position.js";
import { lireSceneLecteur } from "./lecteur-presentation.js";
import { glbDeScene, preparerScenePresentation } from "./scene-presentation.js";
import { v3 } from "./vecteur.js";

const plans = [
  { nature: "arrivee" as const, position: v3(9, 2, 4), cible: v3(0, 0, 0), duree: 1 },
  { nature: "entree" as const, position: v3(1, 9, 3), cible: v3(0, 0, 0), duree: 1 },
  { nature: "ensemble" as const, position: v3(9, 9, 5), cible: v3(0, 0, 0), duree: 1 },
];
const ajouterBalise = (m: Modele, { nom }: { nom: string }) => {
  const balise = `b-${nom.split(" ")[0]}`;
  return { modele: modifierAnnotations(m, (a) => { a.balises[balise] = { id: balise, nom, couleur: "#888888", visible: true }; }).modele, balise };
};
const [arrivee, entree] = plans.map(cleDuPlan) as [string, string];
/** Deux objets de balise « Étage », un de balise « Toiture », un sans balise ; trois plans acceptés. */
function maison() {
  let m: Modele = modeleVide();
  const objets = [0, 3, 6, 9].map((x) => {
    const g = creerGroupeDepuisFaces(m, [[[v3(x, 0, 0), v3(x + 1, 0, 0), v3(x + 1, 1, 0), v3(x, 1, 0)]]], { nom: `Objet ${x}`, tolerance: 1e-6 });
    m = g.modele;
    return g.occurrence;
  });
  const balise = (nom: string, liste: string[]) => {
    const b = ajouterBalise(m, { nom });
    m = baliserOccurrences(b.modele, liste, b.balise).modele;
    return b.balise;
  };
  const etage = balise("Étage secret", objets.slice(0, 2)), toiture = balise("Toiture", [objets[2]!]);
  return { m: accepterPlanDeVol(m, { plans, champDeVision: 50 }), objets, etage, toiture };
}
const calque = (balise: string, fin = 3, montree = true) => ({ balise, montree, debut: 0, fin });

describe("calques animés de la présentation", () => {
  it("se règlent par plan, dans l'ordre, et refusent balise absente, doublon ou décalage hors bornes", () => {
    const { m, etage, toiture } = maison();
    const r = reglerCalquesAnimes(m, entree, [calque(etage), calque(toiture, 0, false)])!;
    expect(reglagesPresentationDe(r).calques).toEqual({ [entree]: [calque(etage), calque(toiture, 0, false)] });
    expect(planDeVolDe(r)).toEqual(planDeVolDe(m));
    expect(r.racine).toEqual(m.racine);
    expect(reglerCalquesAnimes(m, entree, [calque("absente")])).toBeNull();
    expect(reglerCalquesAnimes(m, entree, [calque(etage), calque(etage)])).toBeNull();
    expect(reglerCalquesAnimes(m, entree, [calque(etage, 10001)])).toBeNull();
    expect(reglerCalquesAnimes(m, entree, [calque(etage, NaN)])).toBeNull();
    expect(reglerCalquesAnimes(r, entree, [])!.annotations?.presentation).toBeUndefined();
    expect(estReglagesPresentation({ calques: { a: [calque("b1")] } })).toBe(true);
    expect(estReglagesPresentation({ calques: { a: [{ balise: "b1" }] } })).toBe(false);
  });

  it("donnent à la scène des identifiants neutres : tous les objets de la balise, sans son nom", () => {
    const { m, objets, etage, toiture } = maison();
    const r = reglerCalquesAnimes(m, entree, [calque(etage), calque(toiture, 5, false)])!;
    expect(calquesDuModele(r)).toEqual({
      animation: { calques: [{ id: "c1", locaux: [] }, { id: "c2", locaux: [] }], chapitres: [{ clePlan: entree, calques: [
        { calqueId: "c1", visible: true, decalageDebutM: 0, decalageFinM: 3 },
        // Cachée : ses décalages ne sortent pas.
        { calqueId: "c2", visible: false, decalageDebutM: 0, decalageFinM: 0 },
      ] }] },
      occurrences: new Map([[objets[0], "c1"], [objets[1], "c1"], [objets[2], "c2"]]),
    });
    const s = preparerScenePresentation(r);
    for (const v of [s.complete, s.allegee]) {
      expect(lireSceneLecteur(v.json)?.animationCalquesC2).toEqual(calquesDuModele(r)!.animation);
      expect(JSON.stringify(v.json)).not.toMatch(/secret/);
      expect(JSON.stringify(v.json).match(/"calquePresentation":"c1"/g)).toMatchObject({ length: 2 });
    }
  });

  it("sans calque jouable, la scène ne change pas d'un octet", () => {
    const { m, etage } = maison();
    const avant = glbDeScene(preparerScenePresentation(m).complete);
    const retires = reglerCalquesAnimes(reglerCalquesAnimes(m, arrivee, [calque(etage)])!, arrivee, [])!;
    const autrePlan = reglerCalquesAnimes(m, "local:absent", [calque(etage)])!;
    const { modele: sansObjet, balise } = ajouterBalise(m, { nom: "Vide" });
    for (const x of [retires, autrePlan, reglerCalquesAnimes(sansObjet, arrivee, [calque(balise)])!]) expect(glbDeScene(preparerScenePresentation(x).complete)).toEqual(avant);
  });

  it("restent dans la copie sans position, avec leurs seuls décalages ; un identifiant inconnu est retiré", () => {
    const { m, etage } = maison();
    const s = preparerScenePresentation(reglerCalquesAnimes(m, entree, [calque(etage)])!);
    const publie = (complete: Uint8Array) => presentationSansPosition({ nom: "Essai", scenes: { complete, allegee: glbDeScene(s.allegee) }, ambiance: {}, sons: {} } as never);
    const copie = publie(glbDeScene(s.complete));
    if (!copie.ok) throw new Error(copie.motif);
    const texte = new TextDecoder().decode(copie.scenes.complete);
    expect(texte).toMatch(/"calquePresentation":"c1"/);
    expect(texte).toMatch(/"decalageFinM":3/);
    const force = structuredClone(s.complete);
    (force.json as { nodes: { extras?: { fadi?: { calquePresentation?: string } } }[] }).nodes.forEach((n) => { if (n.extras?.fadi?.calquePresentation) n.extras.fadi.calquePresentation = "texte libre"; });
    const net = publie(glbDeScene(force));
    if (!net.ok) throw new Error(net.motif);
    expect(new TextDecoder().decode(net.scenes.complete)).not.toMatch(/texte libre|animationCalquesC2/);
  });
});
