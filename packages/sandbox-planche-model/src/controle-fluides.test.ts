import { expect, it } from "vitest";
import { ajouterRectangle, grouper, modifierAnnotations, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
import { conduitsNonEvalues, controleFluides, coordinationFluides, porteursDeclares } from "./controle-fluides.js";
function essai(z: number | null) {
  const base = ajouterRectangle(modeleVide(), v3(0,0,0), v3(1,0,0), v3(0,1,0)).modele;
  const cube = pousserTirer(base, Object.keys(base.racine.faces)[0]!, 1).modele;
  const groupe = grouper(cube, [...Object.keys(cube.racine.faces),...Object.keys(cube.racine.aretes)], {nom:"Objet", genre:"composant", description:"Essai"}).modele;
  const id = Object.keys(groupe.racine.occurrences)[0]!;
  const m = modifierAnnotations(groupe, a => {
    a.fluides = {
      reseaux:[{id:"r",nom:"Essai",nature:"Essai",couleur:"#224466",ecoulement:false}],
      equipements:[{id:"A",origine:{genre:"composant",instance:id},ports:[
        {id:"a",x:-1,y:0.5,section:null},{id:"b",x:2,y:0.5,section:null},
      ]}],
      piquages:[], conduits:[{id:"c",reseau:"r",section:{forme:"gaine",largeur:100,hauteur:100},pente:0,altitude:z,
        depart:{equipement:"A",port:"a"},arrivee:{equipement:"A",port:"b"},coins:[]}],
    };
  }).modele;
  return {m,id};
}
it("Coordination · distingue traversée, contact et absence de mesures", () => {
  const {m,id} = essai(0.5);
  expect(porteursDeclares(m).size).toBe(0);
  expect(coordinationFluides(m,new Set())).toBeNull();
  expect(coordinationFluides(m,new Set([id]))?.traversees).toEqual([{conduit:"c",porteur:id}]);
  expect(coordinationFluides(essai(1.05).m,new Set([id]))?.traversees).toEqual([]);
  expect(coordinationFluides(essai(null).m,new Set([id]))?.nonEvalues).toEqual(["c"]);
});

it("ne classe un objet porteur que si sa propriété est renseignée explicitement", () => {
  const {m,id} = essai(0.5);
  const definition = m.definitions[m.racine.occurrences[id]!.definition]!;
  for (const valeur of [null, false, true]) {
    const objet = {...definition, proprietesIfc:[
      { nom:"Essai", proprietes:[{ nom:"LoadBearing", genre:"booleen" as const, valeur }] },
    ]};
    const etude = {...m, definitions:{...m.definitions,[objet.id]:objet}};
    expect(porteursDeclares(etude).has(id)).toBe(valeur===true);
  }
});

it("distingue pente nulle, absente, montante et réseau sans écoulement, sans écriture", () => {
  const {m} = essai(0);
  const f = m.annotations!.fluides!;
  const e = f.equipements[0]!;
  for (const pente of [null, 0, -1, 1]) {
    for (const ecoulement of [true, false]) {
      const fluides = {
        ...f,
        reseaux: [{...f.reseaux[0]!, ecoulement}],
        conduits: [{...f.conduits[0]!, pente}],
        equipements: [{...e, ports: [
          {...e.ports[0]!, section: {forme:"tuyau" as const, diametre:42}},
          e.ports[1]!, {id:"libre", x:4, y:0, section:null},
        ]}],
      };
      const modele = {...m, annotations: {...m.annotations!, fluides}};
      const avant = structuredClone(modele);
      const constats = controleFluides(modele);
      expect(modele).toEqual(avant);
      const genres = constats.map(c => c.genre);
      expect(genres.includes("contre-pente")).toBe(ecoulement && pente === 1);
      expect(genres.includes("pente-inconnue")).toBe(ecoulement && pente === null);
      expect(genres).toContain("coordination-absente");
      expect(constats.filter(c => c.genre === "sections-differentes")).toMatchObject([{bout:{port:"a"}}]);
      expect(constats.filter(c => c.genre === "section-inconnue")).toMatchObject([{bout:{port:"b"}}]);
      expect(constats.filter(c => c.genre === "port-libre")).toMatchObject([{bout:{port:"libre"}}]);
    }
  }
});

it.each([1.05, 1.0499999, 1.0500001])("signale une seule ambiguïté de contact à z=%s", z => {
  const {m,id} = essai(z);
  const d = m.definitions[m.racine.occurrences[id]!.definition]!;
  const porteur = {...d, proprietesIfc:[{nom:"Essai", proprietes:[
    {nom:"LoadBearing",genre:"booleen" as const,valeur:true},
  ]}]};
  const etude = {...m, definitions:{...m.definitions,[d.id]:porteur}};
  const paire = {conduit:"c",porteur:id};
  expect(coordinationFluides(etude,porteursDeclares(etude))).toMatchObject({
    traversees:[], contacts:[paire], nonEvalues:["c"], tronque:false,
  });
  expect(controleFluides(etude).filter(c => "conduit" in c)).toEqual([{genre:"contact-ambigu",...paire}]);
  expect(conduitsNonEvalues(etude)).toBe(1);
  expect(conduitsNonEvalues(m)).toBe(0);
});

it("ne double pas une traversée franche et respecte les distances hors tolérance", () => {
  for (const z of [1.04999,1.05001]) {
    const {m,id} = essai(z);
    expect(coordinationFluides(m,new Set([id]))).toMatchObject({
      traversees:z < 1.05 ? [{conduit:"c",porteur:id}] : [], contacts:[], nonEvalues:[],
    });
  }
});

it("distingue le contact latéral d'un simple recouvrement des boîtes en diagonale", () => {
  const {m,id} = essai(0.5);
  const f = m.annotations!.fluides!, e = f.equipements[0]!;
  for (const decalage of [0.05 * Math.SQRT2, 0.3]) {
    // La droite y = x + 1 + décalage longe le sommet (0,1) du cube.
    const ports = e.ports.map(p => ({...p, y:p.x + 1 + decalage}));
    const fluides = {...f, equipements:[{...e,ports}]};
    const modele = {...m, annotations:{...m.annotations!,fluides}};
    expect(coordinationFluides(modele,new Set([id]))).toMatchObject({
      traversees:[], contacts:decalage === 0.3 ? [] : [{conduit:"c",porteur:id}],
    });
  }
});

function tuyauSurArete(angle: number, ecart: number, diametre = 100) {
  const theta = angle * Math.PI / 180;
  const distance = diametre / 2000 + ecart;
  const {m,id} = essai(1 + distance * Math.sin(theta));
  const d = m.definitions[m.racine.occurrences[id]!.definition]!;
  const porteur = {...d, proprietesIfc:[{nom:"Essai", proprietes:[
    {nom:"LoadBearing",genre:"booleen" as const,valeur:true},
  ]}]};
  const f = m.annotations!.fluides!, e = f.equipements[0]!;
  const ports = e.ports.map(p => ({...p, y:1 + distance * Math.cos(theta)}));
  const section = {forme:"tuyau" as const, diametre};
  const fluides = {...f, equipements:[{...e,ports}], conduits:[{...f.conduits[0]!,section}]};
  const modele = {...m,definitions:{...m.definitions,[d.id]:porteur},annotations:{...m.annotations!,fluides}};
  return {modele, paire:{conduit:"c",porteur:id}};
}

// Sommets du polygone inscrit et milieux de facettes de part et d'autre de la diagonale.
for (const angle of [0, 3.75, 7.5, 86.25]) {
  it.each([0, -1e-7, 1e-7, -10e-6, -120e-6])(`tuyau à ${angle} degrés, écart radial %s m`, ecart => {
    const {modele,paire} = tuyauSurArete(angle,ecart);
    const traverse = ecart === -120e-6 || (ecart === -10e-6 && (angle === 0 || angle === 7.5));
    expect(coordinationFluides(modele,porteursDeclares(modele))).toMatchObject({
      traversees:traverse ? [paire] : [], contacts:traverse ? [] : [paire],
      nonEvalues:traverse ? [] : ["c"], tronque:false,
    });
    expect(controleFluides(modele).filter(c => "conduit" in c)).toEqual([
      {genre:traverse ? "traversee" : "contact-ambigu", ...paire},
    ]);
  });
}

it.each([20, 100, 400])("respecte la tangence et la séparation à mi-facette pour un diamètre de %s mm", diametre => {
  for (const ecart of [0, 5e-6]) {
    const {modele,paire} = tuyauSurArete(3.75,ecart,diametre);
    expect(coordinationFluides(modele,porteursDeclares(modele))).toMatchObject({
      traversees:[], contacts:ecart ? [] : [paire], nonEvalues:ecart ? [] : ["c"],
    });
  }
});

it("conserve un tuyau tangent parallèle à Y pendant le balayage en X", () => {
  const {modele,paire} = tuyauSurArete(3.75,0);
  const f = modele.annotations!.fluides!, e = f.equipements[0]!;
  const ports = e.ports.map(p => ({...p,x:p.y,y:p.x}));
  const fluides = {...f,equipements:[{...e,ports}]};
  const m = {...modele,annotations:{...modele.annotations!,fluides}};
  expect(coordinationFluides(m,porteursDeclares(m))).toMatchObject({
    traversees:[], contacts:[paire], nonEvalues:["c"],
  });
});
