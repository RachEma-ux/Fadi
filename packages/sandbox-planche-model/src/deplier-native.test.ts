import { expect, it } from "vitest";
import { adoucirAretes, afficherEntites, masquerEntites, modeleVide, creerGroupeDepuisFaces } from "./geometrie-libre.js";
import { dxfGabarit, svgGabarit, contoursEnMillimetres, estGabarit, plisGabarit, tailleGabarit } from "./fabrication.js";
import { apercuDepliage, appliquerActionPatronNatif, cibleDepliage, editerApercuPatron, lireEtatPatronNatif, poserPatronDepliage, relireApercuPatron } from "./deplier-native.js";
const p=(x:number,y:number,z=0)=>({x,y,z});

it("pose un groupe indépendant, soude le pli et garde le bord de coupe à l’échelle",()=>{
  const origine=creerGroupeDepuisFaces(modeleVide(),[
    [[p(0,0),p(1,0),p(1,1),p(0,1)],[p(.25,.25),p(.25,.5),p(.5,.5),p(.5,.25)]],
    [[p(1,0),p(1,0,1),p(1,1,1),p(1,1)]],
  ],{nom:"Équerre"});
  const c=cibleDepliage(origine.modele,[origine.occurrence]);
  if(!c.ok)throw Error(c.raison);
  const a=apercuDepliage(c.cible,c.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  expect(a.apercu.ilots).toBe(1);
  expect(a.apercu.plis).toHaveLength(1);
  const r=poserPatronDepliage(origine.modele,a.apercu,"Patron")!;
  expect(r).not.toBeNull();
  expect(r.modele.racine.occurrences[origine.occurrence]).toBe(origine.modele.racine.occurrences[origine.occurrence]);
  expect(r.modele.definitions[origine.definition]).toBe(origine.modele.definitions[origine.definition]);
  expect(estGabarit(r.modele,r.definition)).toBe(true);
  expect(plisGabarit(r.modele,r.definition)).toHaveLength(1);
  const g=contoursEnMillimetres(r.modele,r.definition,[r.occurrence]);
  expect(g.contours.map(c=>c.classe).sort()).toEqual(["exterieure","interieure"]);
  expect(g.plis).toHaveLength(1);
  expect(g.fentes).toEqual([]);
  expect([g.largeur,g.hauteur].sort((a,b)=>a-b)).toEqual([1000,2000]);
  const svg=svgGabarit(r.modele,r.definition,{},[r.occurrence]);
  expect(svg).toContain('id="pli" data-classe="pli"');
  expect(svg.match(/data-classe="pli"[\s\S]*?<\/g>/)?.[0]).not.toContain(" Z");
  expect(svg).toContain('data-classe="interieure"');
  const dxf=dxfGabarit(r.modele,r.definition,[r.occurrence]);
  expect(dxf).toContain("PLI");
  expect(dxf.split("\n0\n").filter(e=>e.startsWith("LINE\n")&&e.includes("\n8\nPLI\n"))).toHaveLength(1);
  expect(()=>svgGabarit(r.modele,r.definition,{defonceuse:true})).toThrow(/pli-defonceuse/);
});

it("pose le vrai témoin de recette à deux îlots et en exporte cinq plis",()=>{
  const c=Math.cos(Math.PI/4), h=Math.sqrt((c-.5)/(c+1)), r=Math.sqrt(1-h*h);
  const rayons=Array.from({length:8},(_,i)=>p(r*Math.cos(i*Math.PI/4),r*Math.sin(i*Math.PI/4),i%2?-h:h));
  const m=creerGroupeDepuisFaces(modeleVide(),rayons.slice(0,-1).map((a,i)=>[[p(0,0),a,rayons[i+1]!]]),{nom:"Éventail"});
  const c0=cibleDepliage(m.modele,[m.occurrence]);
  if(!c0.ok)throw Error(c0.raison);
  const a=apercuDepliage(c0.cible,c0.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  expect(a.apercu.ilots).toBe(2);
  const g=poserPatronDepliage(m.modele,a.apercu,"Patron")!;
  expect(g).not.toBeNull();
  const e=contoursEnMillimetres(g.modele,g.definition);
  expect(e.contours.filter(c=>c.classe==="exterieure")).toHaveLength(2);
  expect(e.plis).toHaveLength(5);
  expect(svgGabarit(g.modele,g.definition)).toContain("stroke-dasharray");
});

it("réédite le patron placé et rouvert, avec pli de languette et deux repères hors coupe",()=>{
  const origine=creerGroupeDepuisFaces(modeleVide(),[
    [[p(0,0),p(1,0),p(1,1),p(0,1)]],
    [[p(1,0),p(1,0,1),p(1,1,1),p(1,1)]],
  ],{nom:"Équerre"});
  const c=cibleDepliage(origine.modele,[origine.occurrence]);
  if(!c.ok)throw Error(c.raison);
  const a=apercuDepliage(c.cible,c.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  const g=poserPatronDepliage(origine.modele,a.apercu,"Patron")!;
  const source=JSON.stringify(origine.modele.definitions[origine.definition]);
  const recharge=JSON.parse(JSON.stringify(g.modele)) as typeof g.modele;
  const etat=lireEtatPatronNatif(recharge,g.definition);
  expect(etat).toEqual(a.apercu.etat);
  const cle=a.apercu.paires[0]!.cle;
  const separe=appliquerActionPatronNatif(recharge,g.occurrence,{type:"separer",paire:cle});
  if(!separe.ok)throw Error(separe.raison);
  expect(relireApercuPatron(separe.modele,g.definition)?.ilots).toBe(2);
  expect(contoursEnMillimetres(separe.modele,g.definition).reperes?.map(x=>x.numero)).toEqual([1,1]);
  const r=appliquerActionPatronNatif(separe.modele,g.occurrence,{type:"languette",paire:cle,
    reglage:{forme:"triangle",largeur:.01,face:a.apercu.paires[0]!.bords[0].face}});
  if(!r.ok)throw Error(r.raison);
  expect(JSON.stringify(r.modele.definitions[origine.definition])).toBe(source);
  expect(r.modele.racine.occurrences[g.occurrence]?.definition).toBe(g.definition);
  const x=contoursEnMillimetres(r.modele,g.definition);
  expect(x.plis).toHaveLength(1);
  expect(x.fentes).toEqual([]);
  expect(x.contours).toHaveLength(2);
  expect(x.reperes?.map(x=>x.numero)).toEqual([1,1]);
  expect(svgGabarit(r.modele,g.definition).match(/<text[^>]+>1<\/text>/g)).toHaveLength(2);
  const dxf = dxfGabarit(r.modele,g.definition).split("\n");
  const paires = dxf.flatMap((v,i)=>i%2===0?[[v,dxf[i+1]]]:[]);
  expect(paires.filter(([code,valeur])=>code==="8"&&valeur==="REPERE_COLLAGE")).toHaveLength(2);
  const reuni=appliquerActionPatronNatif(r.modele,g.occurrence,{type:"reunir",paire:cle});
  if(!reuni.ok)throw Error(reuni.raison);
  expect(contoursEnMillimetres(reuni.modele,g.definition).reperes).toBeUndefined();
  expect(relireApercuPatron(reuni.modele,g.definition)?.languettes).toEqual([]);
  expect(lireEtatPatronNatif(r.modele,g.definition)?.languettes).toHaveLength(1);

  const d=r.modele.definitions[g.definition]!;
  const sommet=Object.values(d.contenu.sommets)[0]!;
  const edite=JSON.parse(JSON.stringify(r.modele)) as typeof r.modele;
  (edite.definitions[g.definition]!.contenu.sommets[sommet.id]!.position as {x:number}).x+=.005;
  expect(relireApercuPatron(edite, g.definition)).toBeNull();
  expect(svgGabarit(edite, g.definition)).not.toBe(svgGabarit(r.modele, g.definition));
  expect(appliquerActionPatronNatif(edite,g.occurrence,{type:"reunir",paire:cle})).toEqual({ok:false,raison:"patron-modifie"});
  const deja=appliquerActionPatronNatif(separe.modele,g.occurrence,{type:"separer",paire:cle});
  expect(deja.ok&&deja.modele).toBe(separe.modele);
});


function equerreSeparee(cote: number, largeurSol: number, hauteurMur: number) {
  const origine = creerGroupeDepuisFaces(modeleVide(), [
    [[p(0, 0), p(largeurSol, 0), p(largeurSol, cote), p(0, cote)]],
    [[p(largeurSol, 0), p(largeurSol, 0, hauteurMur), p(largeurSol, cote, hauteurMur), p(largeurSol, cote)]],
  ], { nom: "Équerre" });
  const cible = cibleDepliage(origine.modele, [origine.occurrence]);
  if (!cible.ok) throw Error(cible.raison);
  const a = apercuDepliage(cible.cible, cible.cible.faces[0]!.id);
  if (!a.ok) throw Error(a.raison);
  const g = poserPatronDepliage(origine.modele, a.apercu, "Patron")!;
  const paire = a.apercu.paires[0]!;
  const coupe = appliquerActionPatronNatif(g.modele, g.occurrence, { type: "separer", paire: paire.cle });
  if (!coupe.ok) throw Error(coupe.raison);
  return { ...g, modele: coupe.modele, paire };
}

it("ne coupe qu'une fois la portion commune à une languette et à l'îlot voisin (SVG et DXF)", () => {
  const g = equerreSeparee(1, 1, 1);
  const poser = (largeur: number) => appliquerActionPatronNatif(g.modele, g.occurrence, {
    type: "languette", paire: g.paire.cle,
    reglage: { forme: "trapeze", largeur, face: g.paire.bords[1].face },
  });
  const presque = poser(.01999);
  if (!presque.ok) throw Error(presque.raison);
  expect(contoursEnMillimetres(presque.modele, g.definition).coupesExterieures).toBeUndefined();
  expect(dxfGabarit(presque.modele, g.definition).match(/LWPOLYLINE/g)).toHaveLength(2);
  expect(poser(.02001)).toEqual({ ok: false, raison: "recouvrement-languette" });
  const joint = poser(.02);
  if (!joint.ok) throw Error(joint.raison);
  const seg = contoursEnMillimetres(joint.modele, g.definition);
  expect(seg.coupesExterieures?.filter(([a, b]) => a.x === 1020 && b.x === 1020)
    .reduce((n, [a, b]) => n + Math.abs(a.y - b.y), 0)).toBe(1000);
  const svg = svgGabarit(joint.modele, g.definition);
  const longueursSvg = [...svg.matchAll(/d="M1020 ([\d.]+) L1020 ([\d.]+)"/g)]
    .reduce((n, m) => n + Math.abs(Number(m[1]) - Number(m[2])), 0);
  expect(longueursSvg).toBe(1000);
  const dxf = dxfGabarit(joint.modele, g.definition).trimEnd().split("\n");
  const entites: Map<string, string>[] = [];
  let entite = new Map<string, string>();
  for (let i = 0; i < dxf.length; i += 2) {
    const code = dxf[i]!, valeur = dxf[i + 1]!;
    if (code === "0") {
      entite = new Map();
      entites.push(entite);
    }
    entite.set(code, valeur);
  }
  expect(entites.some(e => e.get("0") === "LWPOLYLINE" && e.get("8") === "DECOUPE_EXTERIEURE")).toBe(false);
  const longueursDxf = entites.filter(e => e.get("0") === "LINE" && e.get("8") === "DECOUPE_EXTERIEURE" && e.get("10") === "1020" && e.get("11") === "1020")
    .reduce((n, e) => n + Math.abs(Number(e.get("20")) - Number(e.get("21"))), 0);
  expect(longueursDxf).toBe(1000);
  expect(() => svgGabarit(joint.modele, g.definition, { defonceuse: true })).toThrow(/pli-defonceuse/);
});

it("omet les deux repères et compte une paire quand l'un des supports est trop étroit", () => {
  const g = equerreSeparee(.1, .0008, .1);
  const coupe = contoursEnMillimetres(g.modele, g.definition);
  expect(coupe.reperes).toBeUndefined();
  expect(coupe.reperesCollageNonPlaces).toBe(1);
  expect(tailleGabarit(g.modele, g.definition)).toMatchObject({ reperesCollageNonPlaces: 1 });
  expect(svgGabarit(g.modele, g.definition)).not.toContain("<text ");
  expect(dxfGabarit(g.modele, g.definition)).not.toContain("REPERE_COLLAGE");
});

it("réduit les repères jusqu'à ce qu'ils tiennent chacun dans sa face", () => {
  const g = equerreSeparee(.1, .004, .1);
  const coupe = contoursEnMillimetres(g.modele, g.definition);
  expect(coupe.reperesCollageNonPlaces).toBeUndefined();
  expect(coupe.reperes?.map(r => r.hauteur).sort((a, b) => a - b)).toEqual([1.25, 2.5]);
});


it("refuse une languette qui disparaît sur la grille d'export sans modifier le patron", () => {
  const g = equerreSeparee(1, 1, 1);
  const normal = JSON.stringify(g.modele);
  const poser = (largeur: number, forme: "triangle" | "trapeze") => appliquerActionPatronNatif(g.modele, g.occurrence, {
    type: "languette", paire: g.paire.cle, reglage: { forme, largeur, face: g.paire.bords[1].face },
  });
  for (const forme of ["triangle", "trapeze"] as const) {
    expect(poser(0.0000002, forme)).toEqual({ ok: false, raison: "languette" });
    const resultat = poser(0.000001, forme);
    if (!resultat.ok) throw Error(resultat.raison);
    expect(svgGabarit(resultat.modele, g.definition)).toContain("L1000.001 ");
    expect(dxfGabarit(resultat.modele, g.definition)).toContain("\n1000.001\n");
  }
  expect(JSON.stringify(g.modele)).toBe(normal);
});

it("refuse l'export d'une languette héritée dégénérée et permet de la retirer", () => {
  const g = equerreSeparee(1, 1, 1);
  const ancienApercu = relireApercuPatron(g.modele, g.definition)!;
  const ancien = editerApercuPatron(ancienApercu, {
    type: "languette", paire: g.paire.cle,
    reglage: { forme: "triangle", largeur: 0.0000002, face: g.paire.bords[1].face },
  });
  if (!ancien.ok) throw Error(ancien.raison);
  const ancienPatron = poserPatronDepliage(modeleVide(), ancien.apercu, "Patron ancien")!;
  const modele = JSON.parse(JSON.stringify(ancienPatron.modele)) as typeof ancienPatron.modele;
  expect(() => svgGabarit(modele, ancienPatron.definition)).toThrow("fabrication:contour");
  expect(() => dxfGabarit(modele, ancienPatron.definition)).toThrow("fabrication:contour");
  const repare = appliquerActionPatronNatif(modele, ancienPatron.occurrence, {
    type: "languette", paire: g.paire.cle, reglage: null,
  });
  if (!repare.ok) throw Error(repare.raison);
  expect(lireEtatPatronNatif(repare.modele, ancienPatron.definition)?.languettes).toEqual([]);
  expect(svgGabarit(repare.modele, ancienPatron.definition)).toBe(svgGabarit(g.modele, g.definition));
  expect(dxfGabarit(repare.modele, ancienPatron.definition)).toBe(dxfGabarit(g.modele, g.definition));
});

it("protège les masques natifs et ne relit l'aperçu qu'après réaffichage", () => {
  const g = equerreSeparee(1, 1, 1);
  const c = g.modele.definitions[g.definition]!.contenu;
  const arete = Object.keys(c.aretes)[0]!;
  const face = Object.keys(c.faces)[0]!;
  const options = { dans: g.occurrence };
  const masque = masquerEntites(g.modele, [arete, face], options).modele;
  const recharge = JSON.parse(JSON.stringify(masque)) as typeof masque;
  expect(recharge.definitions[g.definition]?.contenu.aretes[arete]?.masquee).toBe(true);
  expect(recharge.definitions[g.definition]?.contenu.faces[face]?.masquee).toBe(true);
  const reunir = { type: "reunir", paire: g.paire.cle } as const;
  expect(relireApercuPatron(recharge, g.definition)).toBeNull();
  expect(appliquerActionPatronNatif(recharge, g.occurrence, reunir)).toEqual({ ok: false, raison: "patron-modifie" });
  expect(svgGabarit(recharge, g.definition)).toBe(svgGabarit(g.modele, g.definition));

  const adouci = adoucirAretes(g.modele, [arete], true, options).modele;
  expect(relireApercuPatron(adouci, g.definition)).toBeNull();
  expect(appliquerActionPatronNatif(adouci, g.occurrence, reunir)).toEqual({ ok: false, raison: "patron-modifie" });

  const visible = afficherEntites(recharge, [arete, face], options).modele;
  expect(relireApercuPatron(visible, g.definition)).toBeTruthy();
  expect(appliquerActionPatronNatif(visible, g.occurrence, reunir).ok).toBe(true);
});
