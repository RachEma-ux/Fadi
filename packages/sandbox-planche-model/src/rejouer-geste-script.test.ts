import { describe, expect, it } from "vitest";
import { ajouterRectangle, aire, grouper, modeleVide, modifierAnnotations, verrouillerOccurrences } from "./geometrie-libre.js";
import { lireGesteScript } from "./rejouer-geste-script.js";
import { creerFonctionsPlanche, executerScript, MAX_COPIES_SCRIPT } from "./scripts.js";
import { v3 } from "./vecteur.js";
const delta = v3(2, 0, 0);
const appeler = (t: unknown, depart?: readonly number[]) => `planche.rejouerGeste(${JSON.stringify(t)}${depart ? ", " + JSON.stringify(depart) : ""});`;
const plat = () => ajouterRectangle(modeleVide(), v3(0,0,0), v3(4,0,0), v3(0,3,0)).modele;
const face = (m: ReturnType<typeof plat>) => Object.keys(m.racine.faces)[0]!;

describe("F20.3 : script personnel d'un geste décrit", () => {
  it("déplace la sélection courante en repère local, sans mémoriser un identifiant", () => {
    const m = plat();
    const r = executerScript(appeler({ genre: "deplacer", delta }), m, { selection: [face(m)] });
    expect(r.erreur).toBeNull();
    expect(Math.min(...Object.values(r.modele.racine.sommets).map(s => s.position.x))).toBe(2);
    const variante = ajouterRectangle(modeleVide(), v3(15,2,0), v3(2,0,0), v3(0,1,0)).modele;
    const r2 = executerScript(appeler({ genre: "deplacer", delta }), variante, { selection: [face(variante)] });
    expect(r2.erreur).toBeNull();
    expect(Math.min(...Object.values(r2.modele.racine.sommets).map(s => s.position.x))).toBe(17);
  });
  it("sans départ ne dessine pas à l'origine ; un départ explicite prend le même écart", () => {
    const m = modeleVide(), geste = { genre: "ligne", delta, ancrage: { genre: "depart-fourni" } };
    const refuse = executerScript(appeler(geste), m);
    expect(refuse.erreur?.args.prise).toBe("geste-depart");
    expect(refuse.modele).toBe(m);
    const r = executerScript(appeler(geste, [100, 12, 3]), m);
    expect(r.erreur).toBeNull();
    expect(Object.values(r.modele.racine.sommets).map(x=>x.position.x).sort()).toEqual([100,102]);
  });
  it("rejoue le rectangle autour de la sélection, sans coordonnées du document enregistré", () => {
    const m = plat(), sel = [face(m)];
    const g = { genre: "rectangle", ancrage: { genre: "centre-selection", decalage: v3(10,0,0) }, cote1: v3(2,0,0), cote2: v3(0,1,0) };
    const r = executerScript(appeler(g), m, { selection: sel });
    expect(r.erreur).toBeNull();
    const f = Object.keys(r.modele.racine.faces).find(f => !m.racine.faces[f])!;
    expect(aire(r.modele, f)).toBeCloseTo(2);
  });
  it("après copie, un second geste s’applique à la copie sans déplacer la source", () => {
    const m = plat();
    const code = [
      appeler({ genre: "copier", delta: v3(7,0,0), reseau: { copies: 1 } }),
      appeler({ genre: "deplacer", delta }),
    ].join("\n");
    const r = executerScript(code, m, { selection: [face(m)] });
    expect(r.erreur).toBeNull();
    expect(Object.values(r.modele.racine.sommets).map(s=>s.position.x)).toEqual(expect.arrayContaining([0, 4, 9, 13]));
  });
  it("rotation de copie et redimensionnement anisotrope conservent les options du geste", () => {
    const m = plat();
    const code = [
      appeler({ genre: "tourner", pivotRelatif: v3(0,12,0), axe: v3(0,0,1), angle: Math.PI, copie: true, reseau: { copies: 1 } }),
      appeler({ genre: "echelle", ancreRelative: v3(0,0,0), facteurs: v3(2,1,1), axes: "contexte" }),
    ].join("\n");
    const r = executerScript(code, m, { selection: [face(m)] });
    expect(r.erreur).toBeNull();
    expect(Object.keys(r.modele.racine.faces).map(id=>aire(r.modele,id)).sort((a,b)=>a-b)).toEqual([12,24]);
  });
  it("la peinture, l'étiquette et l'extrusion utilisent les ressources et fonctions natives", () => {
    const m = modifierAnnotations(plat(), a => {
      a.materiaux.mt = { id: "mt", nom: "Chêne", couleur: "#964b00" };
      a.balises.bl = { id: "bl", nom: "Travail", couleur: "#334455", visible: true };
    }).modele;
    const code = [
      appeler({ genre: "peindre", materiau: "mt", cible: "face" }),
      appeler({ genre: "baliser", balise: "bl" }),
    ].join("\n");
    const r = executerScript(code, m, { selection: [face(m)] });
    expect(r.erreur).toBeNull();
    expect(Object.values(r.modele.racine.faces).some(f=>f.materiauRecto==="mt" && f.balise==="bl")).toBe(true);
    const extrusion = executerScript(appeler({ genre: "pousser-tirer", distance: 2, nouvelleFace: false, lier: false, mode: "normal", faces: "une" }), r.modele, { selection: [face(r.modele)] });
    expect(extrusion.erreur).toBeNull();
    expect(Math.max(...Object.values(extrusion.modele.racine.sommets).map(s=>s.position.z))).toBe(2);
  });
  it("un refus à la deuxième étape annule tout, même si le script intercepte l'exception", () => {
    const m = plat();
    const code = appeler({genre:"deplacer",delta}) + '\ntry { ' + appeler({genre:"baliser",balise:"inconnue"}) + ' } catch {}';
    const r = executerScript(code, m, { selection: [face(m)] });
    expect(r.erreur?.args.prise).toBe("geste-ressource");
    expect(r.modele).toBe(m);
  });
  it("sans sélection, sur une occurrence verrouillée ou en dehors de l’API publique", () => {
    const a=plat();
    expect(executerScript(appeler({genre:"deplacer",delta}), a).erreur?.args.prise).toBe("geste-selection");
    const r=grouper(a,[face(a)],{genre:"groupe"});
    const m=verrouillerOccurrences(r.modele,[r.occurrence],true).modele;
    expect(executerScript(appeler({genre:"deplacer",delta}), m, { selection:[r.occurrence] }).erreur?.args.prise).toBe("geste-selection");
    expect(creerFonctionsPlanche(m).api).not.toHaveProperty("rejouerGeste");
  });
  it("garde les limites des copies et renvoie un descripteur canonique sans donnée hors contrat", () => {
    expect(lireGesteScript({genre:"copier",delta,reseau:{copies:MAX_COPIES_SCRIPT+1}}, MAX_COPIES_SCRIPT)).toBeNull();
    expect(lireGesteScript({genre:"deplacer",delta,selection:["id-prive"],coordonnees:v3(23,23,23)}, MAX_COPIES_SCRIPT)).toEqual({genre:"deplacer",delta});
    expect(lireGesteScript({genre:"echelle",ancreRelative:delta,facteurs:v3(Infinity,1,1),axes:"contexte"}, MAX_COPIES_SCRIPT)).toBeNull();
  });
});
