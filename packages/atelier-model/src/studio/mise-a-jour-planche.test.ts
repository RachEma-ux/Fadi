/** IP-2 : mise à jour depuis la Planche. Études synthétiques ; `base` est la copie d'origine. */
import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, type StudioCommand, type StudioDocument } from "./document-2d.js";
import { studioMettreAJourDepuisPlanche } from "./mise-a-jour-planche.js";

const cmd = (toolId: string, params: Record<string, unknown>) => ({ toolId, params }) as StudioCommand;
const mur = (id: string, y: number, over = {}) => cmd("studio.architecture.mur", { id, type: "wall", layerId: "c", niveauId: "n", axis: [{ x: 0, y }, { x: 6, y }], thickness: 0.2, height: 3, base: 0, justification: "center", ...over });
const porte = (id: string, hostId: string, over = {}) => cmd("studio.architecture.ouverture", { id, type: "opening", hostId, position: 1, width: 0.9, height: 2.1, sill: 0, kind: "porte", ...over });
const couleur = (id: string, color = "#aabbcc") => cmd("studio.apparence.definir", { id: `couleur-${id}`, type: "appearance", target: { kind: "object", id }, color });
const SOCLE = [cmd("studio.niveau.definir", { id: "n", nom: "Rez", cote: 0 }), cmd("studio.calque.creer", { id: "c", name: "Rez", visible: true, locked: false })];
const doc = (...l: StudioCommand[]) => applyStudioCommands(newStudioDocument("d"), l);
const COPIE = [...SOCLE, mur("a", 0), porte("p", "a"), couleur("a"), mur("b", 5)];
const base = doc(...COPIE);
/** Remplace, ajoute ou retire des commandes de la copie : la Planche d'aujourd'hui. */
const planche = (remplace: Record<string, StudioCommand | null>, ...plus: StudioCommand[]) => doc(...COPIE.flatMap((c) => { const id = (c.params as { id: string }).id; return id in remplace ? (remplace[id] ? [remplace[id]!] : []) : [c]; }), ...plus);
const objet = (d: StudioDocument, id: string) => d.architecture?.find((x) => x.id === id) as Record<string, unknown> | undefined;
const modifier = (d: StudioDocument, id: string, over: Record<string, unknown>) => applyStudioCommands(d, [cmd("studio.architecture.modifier", { ...objet(d, id), ...over })]);
const supprimer = (d: StudioDocument, id: string) => applyStudioCommands(d, [cmd("studio.architecture.supprimer", { ids: [id], cascade: true })]);
const cles = (l: readonly { cle: string; etat: string }[]) => l.map((x) => `${x.etat} ${x.cle}`).sort();

describe("Mettre à jour une variante depuis sa Planche", () => {
  it("changé dans la Planche seulement : suit la Planche ; changé dans Studio seulement, ou dessiné dans Studio : reste", () => {
    const source = planche({ b: null }, mur("neuf", 9)), cible = applyStudioCommands(modifier(base, "a", { thickness: 0.3 }), [mur("moi", 12)]);
    const r = studioMettreAJourDepuisPlanche(base, source, cible, [], { neuf: "Refend" });
    expect(r.desaccords).toEqual([]);
    expect(cles(r.suivra)).toEqual(["ajoute architecture:neuf", "supprime architecture:b"]);
    expect(r.suivra.find((x) => x.cle === "architecture:neuf")).toMatchObject({ type: "wall", nom: "Refend", niveau: "Rez" });
    expect(cles(r.reste)).toEqual(["ajoute architecture:moi", "modifie architecture:a"]);
    expect(r.reste.find((x) => x.etat === "modifie")!.proprietes).toEqual([{ nom: "thickness", studio: 0.3, planche: 0.2 }]);
    expect(objet(r.document, "a")).toMatchObject({ thickness: 0.3 });
  });

  it("propriétés différentes d'un même ouvrage : les deux changements sont gardés, sans désaccord", () => {
    const r = studioMettreAJourDepuisPlanche(base, planche({ a: mur("a", 0, { height: 2.8 }) }), modifier(base, "a", { thickness: 0.3 }));
    expect(r.desaccords).toEqual([]);
    expect(objet(r.document, "a")).toMatchObject({ thickness: 0.3, height: 2.8 });
    expect([r.suivra[0]!.proprietes.map((p) => p.nom), r.reste[0]!.proprietes.map((p) => p.nom)]).toEqual([["height"], ["thickness"]]);
  });

  it("bouts coupés en biais apportés à une copie ancienne : comptés à part, volumes égaux ; un mur déplacé dans Studio se tranche", () => {
    const source = planche({ a: mur("a", 0, { bouts: { fin: -1 } }), b: mur("b", 5, { bouts: { debut: 1 }, height: 2.8 }) });
    const r = studioMettreAJourDepuisPlanche(base, source, modifier(base, "a", { thickness: 0.3 }));
    expect([r.desaccords, r.coupes!.cles]).toEqual([[], ["architecture:a"]]);
    expect(r.coupes!.volumeApres).toBeCloseTo(r.coupes!.volumeAvant, 9);
    expect(objet(r.document, "a")).toMatchObject({ thickness: 0.3, bouts: { fin: -1 } });
    expect(r.suivra.map((x) => x.proprietes.map((p) => p.nom))).toEqual([["bouts"], ["bouts", "height"]]);
    const deplace = studioMettreAJourDepuisPlanche(base, source, modifier(base, "a", { axis: [{ x: 0, y: 0 }, { x: 6, y: 2 }] }));
    expect(deplace.desaccords.map((d) => [d.objet.cle, d.propriete?.nom, d.prendre])).toEqual([["architecture:a", "axis", false]]);
    expect(objet(deplace.document, "a")!.bouts).toBeUndefined();
    expect(studioMettreAJourDepuisPlanche(base, base, base).coupes).toBeNull();
  });

  it("vantaux apportés à une copie qui n'en avait pas : pris si le mur est intact, à vérifier s'il a été retouché dans Studio", () => {
    const swing = { leaves: 1, hinge: "start", side: "left" }, source = planche({ p: porte("p", "a", { swing }) });
    const intact = studioMettreAJourDepuisPlanche(base, source, modifier(base, "a", { thickness: 0.3 }));
    expect([intact.desaccords, objet(intact.document, "p")!.swing]).toEqual([[], swing]);

    const symetrie = modifier(base, "a", { axis: [{ x: 6, y: 0 }, { x: 0, y: 0 }] }), r = studioMettreAJourDepuisPlanche(base, source, symetrie);
    expect(objet(r.document, "p")!.swing).toBeUndefined();
    expect(r.desaccords).toMatchObject([{ genre: "vantaux-a-verifier", objet: { cle: "architecture:p", type: "porte" }, prendre: false }]);
    expect(cles(r.suivra)).toEqual([]);
    const pris = studioMettreAJourDepuisPlanche(base, source, symetrie, r.desaccords[0]!.ids);
    expect([objet(pris.document, "p")!.swing, pris.desaccords[0]!.prendre, objet(pris.document, "a")!.axis]).toEqual([swing, true, [{ x: 6, y: 0 }, { x: 0, y: 0 }]]);
  });

  it("un ouvrage change de nom et de classe : l'ancien et le nouveau se disent, chacun à part", () => {
    const S = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map(([x, y, z]) => ({ x, y, z })), F = [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]];
    const ouvrage = (nom: string, classe: string | null) => cmd("studio.subdivision.creer", { id: "o", type: "surface-subdivision", ouvrage: { nom, classe, type: "GC-1" }, sommets: S, faces: F, niveau: 0 });
    const avant = doc(...COPIE, ouvrage("Garde-corps", null)), apres = doc(...COPIE, ouvrage("Main courante", "IfcRailing"));
    const r = studioMettreAJourDepuisPlanche(avant, apres, avant);
    expect(r.suivra).toMatchObject([{ etat: "modifie", proprietes: [{ nom: "ouvrage-nom", studio: "Garde-corps", planche: "Main courante" }, { nom: "ouvrage-classe", studio: null, planche: "IfcRailing" }] }]);
    expect(r.document.subdivisions![0]!.ouvrage).toEqual({ nom: "Main courante", classe: "IfcRailing", type: "GC-1" });
  });

  it("même propriété : désaccord, Studio gardé par défaut, la Planche sur choix", () => {
    const source = planche({ p: porte("p", "a", { width: 1.1 }) }), cible = modifier(base, "p", { width: 0.8 });
    const r = studioMettreAJourDepuisPlanche(base, source, cible);
    expect(r.desaccords).toMatchObject([{ genre: "propriete", objet: { type: "porte", hote: { type: "wall" }, niveau: "Rez" }, propriete: { nom: "width", studio: 0.8, planche: 1.1 }, prendre: false }]);
    expect(objet(r.document, "p")).toMatchObject({ width: 0.8 });
    expect([r.suivra, r.reste]).toEqual([[], []]);
    const pris = studioMettreAJourDepuisPlanche(base, source, cible, r.desaccords[0]!.ids);
    expect(objet(pris.document, "p")).toMatchObject({ width: 1.1 });
    expect(pris.desaccords[0]!.prendre).toBe(true);
    expect(pris.empreinte).not.toBe(r.empreinte);
  });

  it("la copie suivante est la Planche d'hier : un désaccord gardé ne revient pas si la Planche n'a pas bougé", () => {
    const source = planche({ p: porte("p", "a", { width: 1.1 }) });
    const garde = studioMettreAJourDepuisPlanche(base, source, modifier(base, "p", { width: 0.8 })).document;
    const encore = studioMettreAJourDepuisPlanche(source, source, garde);
    expect([encore.plancheChangee, encore.desaccords, encore.suivra]).toEqual([false, [], []]);
    const ailleurs = studioMettreAJourDepuisPlanche(source, planche({ p: porte("p", "a", { width: 1.1 }), b: null }), garde);
    expect(ailleurs.desaccords).toEqual([]);
    expect(cles(ailleurs.suivra)).toEqual(["supprime architecture:b"]);
    expect(objet(ailleurs.document, "p")).toMatchObject({ width: 0.8 });
    // Avec le résultat de la fusion comme copie, la largeur serait redevenue celle de la Planche sans rien demander.
    expect(objet(studioMettreAJourDepuisPlanche(garde, source, garde).document, "p")).toMatchObject({ width: 1.1 });
  });

  it("mur retiré de la Planche mais modifié dans Studio : gardé avec sa porte et sa couleur, ou retiré sur choix", () => {
    const source = planche({ a: null, p: null, "couleur-a": null }), cible = modifier(base, "a", { thickness: 0.3 });
    const r = studioMettreAJourDepuisPlanche(base, source, cible);
    expect(r.desaccords).toMatchObject([{ genre: "retire-planche", objet: { cle: "architecture:a" } }]);
    expect(r.document.architecture).toEqual(cible.architecture);
    expect(r.document.scenes).toEqual(cible.scenes);
    const pris = studioMettreAJourDepuisPlanche(base, source, cible, r.desaccords[0]!.ids);
    expect(pris.document.architecture?.map((x) => x.id)).toEqual(["b"]);
    expect(pris.document.scenes ?? []).toEqual([]);
  });

  it("mur retiré de la Planche, porteur de deux portes ajoutées dans Studio : un seul choix", () => {
    const source = planche({ b: null }), cible = applyStudioCommands(base, [porte("x", "b"), porte("y", "b", { position: 3 })]);
    const r = studioMettreAJourDepuisPlanche(base, source, cible);
    expect(r.desaccords).toMatchObject([{ genre: "retire-planche", objet: { cle: "architecture:b" }, lies: [{ type: "porte" }, { type: "porte" }] }]);
    expect(r.document.architecture).toHaveLength(5);
    expect(studioMettreAJourDepuisPlanche(base, source, cible, r.desaccords[0]!.ids).document.architecture?.map((x) => x.id)).toEqual(["a", "p"]);
  });

  it("supprimé dans Studio : reste supprimé ; s'il a changé dans la Planche, désaccord, et le choix le remet avec sa porte", () => {
    const sans = supprimer(base, "a");
    const rien = studioMettreAJourDepuisPlanche(base, planche({ b: null }), sans);
    expect([rien.desaccords, rien.document.architecture]).toEqual([[], undefined]);
    const source = planche({ p: porte("p", "a", { width: 1.1 }) }), r = studioMettreAJourDepuisPlanche(base, source, sans);
    expect(r.desaccords).toMatchObject([{ genre: "supprime-studio", objet: { cle: "architecture:p" } }]);
    expect(r.document.architecture?.map((x) => x.id)).toEqual(["b"]);
    expect(studioMettreAJourDepuisPlanche(base, source, sans, r.desaccords[0]!.ids).document.architecture?.map((x) => x.id).sort()).toEqual(["a", "b", "p"]);
  });

  it("niveau retiré de la Planche mais encore employé par Studio : il reste, sans question", () => {
    const cible = applyStudioCommands(base, [mur("moi", 12)]), source = doc(cmd("studio.niveau.definir", { id: "m", nom: "Étage", cote: 3 }), cmd("studio.calque.creer", { id: "e", name: "Étage", visible: true, locked: false }), mur("z", 0, { layerId: "e", niveauId: "m" }));
    const r = studioMettreAJourDepuisPlanche(base, source, cible);
    expect(r.desaccords).toEqual([]);
    expect(r.document.architecture?.map((x) => x.id).sort()).toEqual(["moi", "z"]);
    expect(r.document.niveaux?.map((n) => n.id).sort()).toEqual(["m", "n"]);
  });
});
