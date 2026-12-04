import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { previsualiserGardeEscalierV2 } from "./escaliers-garde-corps-v2.js";
import { type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { appliquer, contexte, deplacer, effacerEntites, matriceMonde, modeleVide, type Id } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { ouvrirObjetEscalierV2, poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { poserEscalierV2AvecGardeEtude, type ChoixGardeEtudeEscalierV2 } from "./poser-garde-etude-escalier-v2.js";
import { v3 } from "./vecteur.js";

function ok<T extends { readonly ok:boolean }>(r:T): Extract<T,{ok:true}> {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T,{ok:true}>;
}
function present<T>(v:T | null | undefined): T {
  if (v === null || v === undefined) throw new Error("absent");
  return v;
}

const base = { hauteurM:3.2, contremarches:16, gironM:.30, largeurM:1, epaisseurM:.10, materiau:"bois", contexte:"interieur" } as const;
const courbe = { ...base, type:"courbe", rayonInterieurM:1.5, sens:"gauche" } as const;
const helicoidal = { ...base, type:"helicoidal", hauteurM:4.8, contremarches:24, gironM:.32, rayonInterieurM:.35, sens:"droite", degagementEntreToursM:2 } as const;
const divergent = { ...base, type:"divergent", contremarchesAvantPalier:8, profondeurPalierM:1.25 } as const;
const garde: ChoixGardeEtudeEscalierV2 = { rive:{ volee:"principale", cote:"gauche" }, parametres:{hauteurM:1,retraitM:.1,sectionM:.04} };

function fixture(p:ParametresTypologieEscalierV2) {
  const bas = ok(ajouterNiveau(modeleVide(), { nom:"RDC", altitude:1.2, hauteur:p.hauteurM }));
  const haut = ok(ajouterNiveau(bas.modele, { nom:"Haut", altitude:1.2+p.hauteurM, hauteur:3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(haut.modele,bas.id,.08)).modele,haut.id,.08)).modele;
  return {m, pose:{xM:10,yM:-4,angleRad:Math.PI/2,depart:bas.id,arrivee:haut.id}};
}

describe("Pose atomique d’une étude avec un tronçon choisi", () => {
  it.each([courbe,helicoidal,divergent])("les appuis et la géométrie de $type gardent leurs IDs à la réouverture et aux deltas", (p) => {
    const f = fixture(p);
    const avant = empreintePlanche(f.m);
    const choix: ChoixGardeEtudeEscalierV2 = p.type === "divergent" ? { ...garde, rive:{ volee:"palier-arriere" } } : garde;
    const r = ok(poserEscalierV2AvecGardeEtude(f.m,p,f.pose,choix));
    expect(empreintePlanche(f.m)).toBe(avant);
    const lecture = present(ouvrirObjetEscalierV2(r.modele,r.occurrence));
    expect(lecture.gardeEtude).toBe("pose-etude");
    expect(lecture.supports).toBe("non-evalues");
    expect(lecture.tremie).toBe("non-proposee");
    const lie = present(lecture.objet.gardeEtude), id = lie.occurrence;
    expect(lie.rive).toEqual(choix.rive);
    expect(lie.parametres).toEqual(choix.parametres);
    expect(Object.keys(r.modele.racine.occurrences)).toEqual([r.occurrence]);
    expect(contexte(r.modele,r.occurrence).occurrences[id]).toBeDefined();
    expect(Object.keys(contexte(r.modele,id).faces).length).toBeGreaterThan(0);
    const verifie = ok(previsualiserGardeEscalierV2(r.modele,{ escalier:r.id, occurrence:r.occurrence, rive:lie.rive },lie.parametres));
    const monde = present(matriceMonde(r.modele,id));
    const zMax = Math.max(...Object.values(contexte(r.modele,id).sommets).map(s => appliquer(monde,s.position).z));
    expect(zMax).toBeCloseTo(Math.max(...verifie.appuis.map(a => a.piedMondeM.z)) + lie.parametres.hauteurM);
    expect(verifie.appuis.every(a => a.occurrence !== id)).toBe(true);
    expect(r.modele.annotations?.gardeCorps).toBeUndefined();
    expect(r.modele.annotations?.dalles).toEqual(f.m.annotations?.dalles);
    expect(ouvrirObjetEscalierV2(r.modele,id)).toBeNull();

    const recharge = present(lireModelePlanche(JSON.parse(JSON.stringify(r.modele))));
    const liaison = (m:typeof r.modele, occ:Id) => ouvrirObjetEscalierV2(m,occ)?.objet.gardeEtude?.occurrence;
    expect(liaison(recharge,r.occurrence)).toBe(id);
    const delta = present(differencePlanche(f.m,recharge)), inverse = present(differencePlanche(recharge,f.m));
    expect(estDeltaPlanche(delta) && estDeltaPlanche(inverse)).toBe(true);
    const annule = appliquerDeltaPlanche(recharge,inverse);
    expect(empreintePlanche(annule)).toBe(avant);
    expect(liaison(appliquerDeltaPlanche(annule,delta),r.occurrence)).toBe(id);

    const railEfface = effacerEntites(recharge,[id],{dans:r.occurrence}).modele;
    expect(ouvrirObjetEscalierV2(railEfface,r.occurrence)?.gardeEtude).toBe("modifiee");
    const railDeplace = deplacer(recharge,[id],v3(1,0,0),{dans:r.occurrence}).modele;
    expect(ouvrirObjetEscalierV2(railDeplace,r.occurrence)?.gardeEtude).toBe("modifiee");
  });

  it("détecte les faces retirées à sommets inchangés et à occurrence toujours présente", () => {
    const f = fixture(courbe);
    const r = ok(poserEscalierV2AvecGardeEtude(f.m,courbe,f.pose,garde));
    const lecture = present(ouvrirObjetEscalierV2(r.modele,r.occurrence));
    const rail = present(contexte(r.modele,r.occurrence).occurrences[present(lecture.objet.gardeEtude).occurrence]);
    const definition = present(r.modele.definitions[rail.definition]);
    const original = definition.contenu;
    const [seule] = Object.values(original.faces);
    const face = present(seule);
    expect(Object.keys(original.faces).length).toBeGreaterThan(2);
    const avecFaces = (faces: typeof original.faces) => ({
      ...r.modele, definitions:{...r.modele.definitions, [rail.definition]:{
        ...definition, contenu:{...original, faces},
      }},
    });
    const reduit = avecFaces({[face.id]:face});
    expect(contexte(reduit,rail.id).sommets).toBe(original.sommets);
    expect(ouvrirObjetEscalierV2(reduit,r.occurrence)?.gardeEtude).toBe("modifiee");
    const autreBoucle = [...face.exterieur].reverse();
    const inverse = avecFaces({...original.faces, [face.id]:{...face, exterieur:autreBoucle}});
    expect(ouvrirObjetEscalierV2(inverse,r.occurrence)?.gardeEtude).toBe("modifiee");
    const reordonne = avecFaces(Object.fromEntries(Object.entries(original.faces).reverse().map(([id, v]) => [
      id, {...v, exterieur:[...v.exterieur.slice(1),v.exterieur[0]!]},
    ])));
    expect(ouvrirObjetEscalierV2(reordonne,r.occurrence)?.gardeEtude).toBe("pose-etude");
  });

  it("aucun ajout implicite et aucune pose partielle si un tronçon a des appuis invalides", () => {
    const f = fixture(courbe);
    const avant = JSON.stringify(f.m);
    const aucun = ok(poserObjetEscalierV2(f.m,courbe,f.pose));
    expect(ouvrirObjetEscalierV2(aucun.modele,aucun.occurrence)?.gardeEtude).toBe("absent");
    expect(poserEscalierV2AvecGardeEtude(f.m,courbe,f.pose,{ ...garde, rive:{ volee:"palier-arriere" } }))
      .toEqual({ ok:false, erreur:"garde-etude", motif:"rive" });
    expect(poserEscalierV2AvecGardeEtude(f.m,courbe,f.pose,{ ...garde,parametres:{ hauteurM:1, sectionM:.3, retraitM:.3 } }))
      .toEqual({ ok:false, erreur:"garde-etude", motif:"appui" });
    expect(JSON.stringify(f.m)).toBe(avant);
  });

  it("relit un garde de préversion sans attester sa topologie", () => {
    const f = fixture(courbe);
    const r = ok(poserEscalierV2AvecGardeEtude(f.m,courbe,f.pose,garde));
    const e = present(ouvrirObjetEscalierV2(r.modele,r.occurrence)).objet;
    const { signatureTopologique, ...ancienneLiaison } = present(e.gardeEtude);
    expect(signatureTopologique).toMatch(/^faces-v1:/);
    const ancien = { ...r.modele, annotations:{ ...r.modele.annotations, escaliersV2:{
      [r.id]:{ ...e, gardeEtude:ancienneLiaison },
    } } };
    const recharge = present(lireModelePlanche(JSON.parse(JSON.stringify(ancien))));
    expect(ouvrirObjetEscalierV2(recharge,r.occurrence)).toMatchObject({geometrie:"modifiee", gardeEtude:"modifiee"});
  });

  it("rejette la liaison de garde mal formée à la réouverture", () => {
    const f = fixture(courbe);
    const r = ok(poserEscalierV2AvecGardeEtude(f.m,courbe,f.pose,garde));
    const e = present(ouvrirObjetEscalierV2(r.modele,r.occurrence)).objet;
    const invalide = { ...r.modele, annotations:{ ...r.modele.annotations, escaliersV2:{
      [r.id]:{ ...e, gardeEtude:{ ...e.gardeEtude, occurrence:e.occurrence } },
    } } };
    expect(lireModelePlanche(JSON.parse(JSON.stringify(invalide))) === null).toBe(true);
  });
});
