import { describe, expect, it } from "vitest";
import type { PlanDeCoupe } from "./annotations.js";
import { composerFeuille, estFeuille, pdfFeuilles, projectionFenetre, relirePdf, type LibellesFeuille } from "./feuilles.js";
import { donneesFicheObjet, estVueFicheObjet, projeterVueFicheObjet } from "./fiche-objet-geometrie.js";
import { preparerFichesObjet } from "./fiche-objet.js";
import { ajouterRectangle, grouper, modeleVide, modifierAnnotations, pousserTirer, rotation, transformer, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const labels: LibellesFeuille = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "Numéro", indice: "Indice", echelles: "Échelles", vueDessus: "Plan" };
const plan: PlanDeCoupe = { id: "pc", origine: v3(0,0,0.25), normale: v3(0,0,1), u: v3(1,0,0), w: v3(0,1,0), demiU: 12, demiW: 12, actif: false, inverse: false, nom: "A–A" };
const opts = { plan: plan.id, echelle: 20, projet: "Atelier A", titre: "Fiche" } as const;
function boite(m: Modele, x: number, longueur: number, largeur: number, h: number, nom: string) {
  const r = ajouterRectangle(m, v3(x,0,0), v3(longueur,0,0), v3(0,largeur,0)).modele;
  const f = Object.values(r.racine.faces).find(f => !m.racine.faces[f.id])!;
  const b = pousserTirer(r,f.id,f.normale.z > 0 ? h : -h).modele;
  const g = grouper(b,Object.keys(b.racine.faces).filter(x => !m.racine.faces[x]),{ genre:"composant",nom });
  if (!g.occurrence) throw Error("fixture");
  return { modele:g.modele,id:g.occurrence };
}
function jeu() {
  const a = boite(modeleVide(),0,1.2,.45,.75,"Banquette");
  const b = boite(a.modele,3,1.8,.65,.60,"Console");
  const c = boite(b.modele,30,6,4,5,"Voisin");
  const tourne = transformer(c.modele,[a.id],rotation(v3(0,0,0),v3(0,0,1),Math.PI/3)).modele;
  const m = modifierAnnotations(tourne, a => { a.plansDeCoupe[plan.id] = plan; }).modele;
  return { m,a:a.id,b:b.id,voisin:c.id };
}
describe("F10.C2.1 — fiche native et catalogue", () => {
  it("isole l'objet tourné dans ses axes ; le voisin n'entre pas dans les fenêtres et le modèle n'est pas touché", () => {
    const { m,a,voisin } = jeu();
    const avant = JSON.stringify(m);
    const d = donneesFicheObjet(m,a);
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(d.donnees.dimensions.map(n => Math.round(n*1000))).toEqual([1200,450,750]);
    expect(d.donnees.reference).toBeNull();
    const face = projeterVueFicheObjet(m,{ occurrence:a,genre:"face" },20);
    expect(face.ok).toBe(true);
    if (face.ok) expect(face.cotes.map(c => c.texte)).toEqual(["1200 mm","750 mm"]);
    const iso = projeterVueFicheObjet(m,{ occurrence:a,genre:"isometrique" },20);
    expect(iso.ok && iso.cotes).toEqual([]);
    const r = preparerFichesObjet(m,{ ...opts,mode:"selection",occurrences:[a] },labels);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.pages[0]!;
    expect(p.fiche.fenetres.map(w => w.ficheObjet?.genre)).toEqual(["face","dessus","coupe","isometrique"]);
    expect(p.fiche.fenetres.every(w => w.ficheObjet?.occurrence === a)).toBe(true);
    expect(p.composition.primitives.some(p => p.genre === "texte" && p.texte === "Non renseigné")).toBe(true);
    expect(r.modele.racine).toEqual(m.racine);
    expect(r.modele.racine.occurrences[voisin]).toBeDefined();
    expect(JSON.stringify(m)).toBe(avant);
  });
  it("génère une page A3 par occurrence valide, dans l'ordre demandé, puis un PDF groupé", () => {
    const { m,a,b } = jeu();
    const r = preparerFichesObjet(m,{ ...opts,mode:"catalogue",occurrences:[b,a,b] },labels);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pages.map(p => [p.occurrence,p.donnees.designation,p.fiche.numero])).toEqual([[b,"Console","1"],[a,"Banquette","2"]]);
    expect(r.pages.every(p => p.composition.fenetres.every(w => !w.depasse && !w.vide))).toBe(true);
    for (const p of r.pages) expect(estFeuille(p.fiche.id,JSON.parse(JSON.stringify(p.fiche)))).toBe(true);
    const relu = relirePdf(pdfFeuilles(r.pages.map(p => p.composition),"Catalogue"));
    expect(relu?.pages.map(f => [Math.round(f.largeur),Math.round(f.hauteur)])).toEqual([[420,297],[420,297]]);
    expect(relu?.sansAjustement).toBe(true);
  });
  it("refuse sans émettre une partie du catalogue si une source ou une coupe est indisponible", () => {
    const { m,a,b } = jeu();
    expect(preparerFichesObjet(m,{ ...opts,mode:"catalogue",occurrences:[a,"perdu"] },labels)).toMatchObject({ ok:false,erreur:"objet" });
    const haut = modifierAnnotations(m,x=>{x.plansDeCoupe[plan.id]={...plan,origine:v3(0,0,.70)};}).modele;
    expect(preparerFichesObjet(haut,{ ...opts,mode:"catalogue",occurrences:[a,b] },labels))
      .toMatchObject({ ok:false,erreur:"coupe-vide",occurrence:b });
    expect(Object.keys(haut.annotations?.feuilles ?? {})).toHaveLength(0);
  });
  it("refuse une section ouverte sans matérialiser ni combler la coupe", () => {
    const r = ajouterRectangle(modeleVide(), v3(0,0,0), v3(2,0,0), v3(0,0,1)).modele;
    const g = grouper(r,Object.keys(r.racine.faces),{ genre:"composant",nom:"Paroi ouverte" });
    const m = modifierAnnotations(g.modele,a => { a.plansDeCoupe[plan.id] = plan; }).modele;
    expect(projeterVueFicheObjet(m,{ occurrence:g.occurrence!,genre:"coupe",plan:plan.id },20)).toMatchObject({ ok:false,erreur:"coupe-ouverte" });
  });
  it("propose une échelle plus petite sans l'imposer, puis permet de l'appliquer", () => {
    const { m,voisin } = jeu();
    const r = preparerFichesObjet(m,{ ...opts,mode:"selection",occurrences:[voisin],echelle:5 },labels);
    expect(r).toMatchObject({ok:false,erreur:"position",proposition:expect.any(Number)});
    if (!r.ok && r.proposition) {
      const z = preparerFichesObjet(m,{ ...opts,echelle:r.proposition,mode:"selection",occurrences:[voisin] },labels);
      expect(z.ok).toBe(true);
      if (z.ok) expect(z.pages[0]?.fiche.fenetres.every(w => w.echelle === r.proposition)).toBe(true);
    }
  });
  it("une vue isolée ne se rabat pas sur le dessin entier si sa source est perdue", () => {
    const { m,a } = jeu();
    const r = preparerFichesObjet(m,{ ...opts,mode:"selection",occurrences:[a] },labels);
    if (!r.ok) throw Error(r.erreur);
    const { fiche } = r.pages[0]!;
    const disparaît = modifierAnnotations(r.modele,x=>{delete x.plansDeCoupe[plan.id];}).modele;
    expect(composerFeuille(disparaît,fiche,labels).fenetres[2]?.perimee).toBe(true);
    const plusObjet = {...disparaît,racine:{...disparaît.racine,occurrences:{}}};
    expect(projectionFenetre(plusObjet,fiche.fenetres[0]!).plan.traits).toHaveLength(0);
  });
  it("valide strictement les références et ne lit pas un plan sur une fenêtre non coupée", () => {
    expect(estVueFicheObjet({ occurrence:"o1",genre:"face",plan:"p1" })).toBe(false);
    expect(estVueFicheObjet({ occurrence:"",genre:"coupe",plan:"p1" })).toBe(false);
    expect(estVueFicheObjet({ occurrence:"o1",genre:"coupe" })).toBe(false);
    expect(estVueFicheObjet({ occurrence:"o1",genre:"coupe",plan:"p1" })).toBe(true);
  });
});
