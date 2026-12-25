import { ajouterRectangle, ajouterSegment, ajouterSegments, effacerEntites, machineParId, modeleVide, type ContexteOutil, type EvenementOutil, type Modele } from "@parcours/sandbox-planche-model";
import { expect, it } from "vitest";
import { gesteTient, sansCorrection } from "./geste-conserve";

const v = (x: number, y: number, z = 0) => ({ x, y, z });
const base = ajouterRectangle(modeleVide(), v(0, 0), v(2, 0), v(0, 2)).modele;
const [face] = Object.keys(base.racine.faces) as [string];
const ligne = (m: Modele, a: ReturnType<typeof v>, b: ReturnType<typeof v>) => ajouterSegments(m, [[a, b]]).modele;

it("l'extension dessine ailleurs : premier point posé ou face choisie, le geste continue", () => {
  const apres = ligne(base, v(5, 5), v(6, 5));
  expect(gesteTient({ phase: "suite", points: [v(0, 0)] }, base, apres)).toBe(true);
  expect(gesteTient({ entites: [face], depart: v(0, 0) }, base, apres)).toBe(true);
  expect(gesteTient(null, base, apres)).toBe(true);
});

it("l'extension efface, coupe ou déplace ce que le geste désigne : il ne continue pas", () => {
  expect(gesteTient({ entites: [face] }, base, effacerEntites(base, [face]).modele)).toBe(false);
  expect(gesteTient({ cible: { face } }, base, ligne(base, v(1, 0), v(1, 2)))).toBe(false);
  const s = base.racine.faces[face]!.exterieur[0]!;
  const deplacee: Modele = { ...base, racine: { ...base.racine, sommets: { ...base.racine.sommets, [s]: { ...base.racine.sommets[s]!, position: v(-1, 0) } } } };
  expect(gesteTient({ choix: new Set([face]) }, base, deplacee)).toBe(false);
  // Le dessin gardé pour corriger la dernière opération ne désigne rien.
  expect(gesteTient({ derniere: { avant: base, apres: base, params: { face } } }, base, effacerEntites(base, [face]).modele)).toBe(true);
});

const rayon = (x: number, y: number) => ({ rayon: { origine: v(x, y, 10), direction: v(0, 0, -1) }, tolerance: 0.1 });
const ev = (genre: string, x: number, y: number) => ({ genre, ...rayon(x, y) }) as EvenementOutil;
const saisie = (texte: string) => ({ genre: "saisie", texte }) as EvenementOutil;
const touche = (t: string) => ({ genre: "touche", touche: t, etat: "enfoncee" }) as EvenementOutil;
it.each([
  ["Ligne, longueur retapée", "ligne", [ev("clic", 0, 0), ev("clic", 4, 0), ev("clic", 4, 3), ev("clic", 0, 0)], saisie("2")],
  ["Ligne à pente retapée", "ligne", [ev("clic", 0, 0), ev("survol", 2, 0), touche("Tab"), saisie("5 % ; 3 m")], saisie("5 % ; 4 m")],
  ["Main levée, Ctrl +", "main-levee", [ev("appui", 0, 0), ev("glisser", 1, 0.4), ev("glisser", 2, 1), ev("glisser", 3, 0.5), ev("glisser", 4, 2), ev("relache", 5, 2)], touche("CtrlPlus")],
] as [string, string, EvenementOutil[], EvenementOutil][])("%s : la correction n'efface pas ce que l'extension a dessiné entre-temps", (_nom, outil, avant, correction) => {
  const machine = machineParId(outil)!;
  const jouer = (suite: (m: Modele, etat: unknown) => readonly [Modele, unknown]) => {
    let etat: unknown = machine.initial(), m = modeleVide();
    const envoyer = (e: EvenementOutil) => { const r = machine.traiter(etat as never, e, { modele: m, selection: [], separateurDecimal: "," } as unknown as ContexteOutil); etat = r.etat; m = r.modele ?? m; };
    avant.forEach(envoyer);
    [m, etat] = suite(m, etat);
    const pose = m;
    envoyer(correction);
    return { pose, m };
  };
  // Sans extension, la correction refait bien la dernière opération.
  const seul = jouer((m, etat) => [m, etat]);
  expect(seul.m).not.toBe(seul.pose);
  const { pose, m } = jouer((x, etat) => { const suivant = ajouterSegment(x, v(50, 50), v(57, 50)).modele; expect(gesteTient(etat, x, suivant)).toBe(true); return [suivant, sansCorrection(etat)]; });
  expect(m).toBe(pose);
});
