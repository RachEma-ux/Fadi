/**
 * Métrés (famille F11, lots 0 et 1) : parcours du monde, imbrications et échelle comprises ; une ligne par définition ;
 * volume non évalué motivé ; total partiel annoncé ; CSV français ; menu Aire sur le même calcul.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterRectangle, appliquer, baliserOccurrences, copier, deplacer, echelle, grouper, modeleVide, modifierAnnotations, peindreFaces, peindreOccurrences, pousserTirer, rotation, transformer, volume } from "./geometrie-libre.js";
import { aireMetree, BUDGET_METRE_AGENT, csvMetre, metre, metrePourAgent, texteCopieMetre } from "./metres.js";
import { add, v3 } from "./vecteur.js";

const nouvelles = (avant: Modele, apres: Modele): Id[] => Object.keys(apres.racine.faces).filter((k) => !(k in avant.racine.faces));
const racineEntites = (m: Modele): Id[] => [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)];

/** Boîte (lx × ly × lz) groupée à l'origine o ; rend le modèle et l'occurrence. */
function boite(m: Modele, o: { x: number; y: number }, lx: number, ly: number, lz: number, nom: string, genre: "groupe" | "composant" = "groupe", materiau?: string): { modele: Modele; occurrence: Id } {
  const avant = racineEntites(m);
  let r = ajouterRectangle(m, v3(o.x, o.y, 0), v3(lx, 0, 0), v3(0, ly, 0)).modele;
  const f = nouvelles(m, r)[0]!;
  r = pousserTirer(r, f, lz).modele;
  const neuves = racineEntites(r).filter((id) => !avant.includes(id));
  if (materiau) r = peindreFaces(r, neuves.filter((id) => id in r.racine.faces), materiau).modele;
  const g = grouper(r, neuves, { nom, genre });
  return { modele: g.modele, occurrence: g.occurrence };
}

/** Modèle des maquettes : volume 8 × 5 × 3, terrasse (une face) 4 × 3, table 1,6 × 0,8 × 0,75 posée deux fois. */
function modeleEssai() {
  let m = modifierAnnotations(modeleVide(), (a) => {
    a.materiaux.mc = { id: "mc", nom: "Chêne", couleur: "#b98a55" };
    a.materiaux.mt = { id: "mt", nom: "Terrasse bois", couleur: "#8a6a48" };
  }).modele;
  const vol = boite(m, { x: 0, y: 0 }, 8, 5, 3, "Volume principal");
  m = vol.modele;
  const avant = m;
  m = ajouterRectangle(m, v3(8.5, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const ft = nouvelles(avant, m)[0]!;
  m = peindreFaces(m, [ft], "mt").modele;
  const ter = grouper(m, racineEntites(m), { nom: "Terrasse" });
  m = ter.modele;
  const tab = boite(m, { x: 9, y: 0.5 }, 1.6, 0.8, 0.75, "Table", "composant", "mc");
  m = tab.modele;
  const avantCopie = new Set(Object.keys(m.racine.occurrences));
  m = copier(m, [tab.occurrence], v3(0, 1.5, 0)).modele;
  const tab2 = Object.keys(m.racine.occurrences).find((id) => !avantCopie.has(id))!;
  return { m, vol: vol.occurrence, ter: ter.occurrence, tab: tab.occurrence, tab2 };
}

/** Une même sous-occurrence sous deux parents ; seul le deuxième est mis à l'échelle. */
function deuxChemins() {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 3, 0)).modele;
  const face = Object.keys(m.racine.faces)[0]!;
  const enfant = grouper(m, [face], { nom: "Face imbriquée" });
  const parent = grouper(enfant.modele, [enfant.occurrence], { nom: "Ensemble", genre: "composant" });
  m = copier(parent.modele, [parent.occurrence], v3(8, 0, 0)).modele;
  const copie = Object.keys(m.racine.occurrences).find((id) => id !== parent.occurrence)!;
  m = transformer(m, [copie], echelle(v3(8, 0, 0), v3(2, 2, 2))).modele;
  return { m, face, enfant: enfant.occurrence, premier: parent.occurrence, second: copie };
}

const libellesCopie = {
  nombre: "Objets", aretes: "Arêtes", faces: "Faces", volume: "Volume", encombrement: "Encombrement", nonEvalue: "non évalué",
  volumePartiel: (evalues: number, nombre: number, exclus: readonly string[]) => `Volume de ${evalues} objets sur ${nombre} ; non compté : ${exclus.join(", ")}.`,
};

describe("métrés", () => {
  it("les métrés sont invariants quand un solide oblique est placé loin de l’origine", () => {
    const { modele, occurrence } = boite(modeleVide(), { x: 0, y: 0 }, 1.6, 0.8, 0.75, "Composant");
    const oblique = transformer(modele, [occurrence], rotation(v3(0, 0, 0), v3(1, 2, 3), 0.713)).modele;
    const portee = { portee: "selection", ids: [occurrence] } as const;
    const proche = metre(oblique, portee);
    const decalage = v3(4_500_000, 3_600_000, 700);
    const loin = metre(deplacer(oblique, [occurrence], decalage).modele, portee);
    expect(proche.total.volume).toBeCloseTo(0.96, 10);
    expect(loin.total.volume).toBeCloseTo(0.96, 9);
    expect(loin.total.faces).toBeCloseTo(proche.total.faces, 9);
    expect(loin.total.aretes).toBeCloseTo(proche.total.aretes, 9);
    expect(loin.encombrement!.min.x - proche.encombrement!.min.x).toBeCloseTo(decalage.x, 8);
    expect(loin.encombrement!.max.y - proche.encombrement!.max.y).toBeCloseTo(decalage.y, 8);
  });

  it("Info entité et Métrés concordent sur un solide dont les sommets sont géoréférencés", () => {
    const { modele, occurrence } = boite(modeleVide(), { x: 0, y: 0 }, 16, 8, 7.5, "Volume importé");
    const id = modele.racine.occurrences[occurrence]!.definition;
    const def = modele.definitions[id]!;
    const R = rotation(v3(0, 0, 0), v3(1, 2, 3), 0.1);
    const origine = v3(4_500_000, 3_600_000, 700);
    const importe: Modele = {
      ...modele,
      definitions: {
        ...modele.definitions,
        [id]: {
          ...def,
          contenu: {
            ...def.contenu,
            sommets: Object.fromEntries(Object.entries(def.contenu.sommets).map(([id, s]) =>
              [id, { ...s, position: add(appliquer(R, s.position), origine) }])),
            faces: Object.fromEntries(Object.entries(def.contenu.faces).map(([id, f]) =>
              [id, { ...f, normale: appliquer(R, f.normale) }])),
          },
        },
      },
    };
    const metrage = metre(importe, { portee: "selection", ids: [occurrence] }).total.volume;
    if (metrage === null) throw new Error("Le métré doit retourner un volume pour cette coque fermée.");
    expect(metrage).toBeCloseTo(960, 6);
    expect(volume(importe, occurrence)).toBeCloseTo(metrage, 6);
  });

  it("sélection et Aire suivent l'instance imbriquée ouverte : 6 m² et 24 m²", () => {
    const { m, face, enfant, premier, second } = deuxChemins();
    expect(metre(m, { portee: "selection", ids: [face], chemin: [premier, enfant] }).total.faces).toBeCloseTo(6);
    expect(metre(m, { portee: "selection", ids: [face], chemin: [second, enfant] }).total.faces).toBeCloseTo(24);
    expect(aireMetree(m, "selection", [face], [premier, enfant])).toEqual({ aire: 6, nombre: 1 });
    expect(aireMetree(m, "selection", [face], [second, enfant])).toEqual({ aire: 24, nombre: 1 });
    expect(aireMetree(m, "selection", [face], [enfant])).toBeNull();
  });

  it("Aire par matériau ou balise : face et objet héritent de l'instance active, pas de l'autre copie", () => {
    const { m: initial, face, enfant, premier, second } = deuxChemins();
    let m = peindreOccurrences(initial, [second], "chene").modele;
    m = baliserOccurrences(m, [second], "terrasse").modele;
    for (const quoi of ["materiau", "balise"] as const) {
      expect(aireMetree(m, quoi, [face], [second, enfant])).toEqual({ aire: 24, nombre: 1 });
      expect(aireMetree(m, quoi, [enfant], [second])).toEqual({ aire: 24, nombre: 1 });
      expect(aireMetree(m, quoi, [face], [premier, enfant])).toEqual({ aire: 6, nombre: 1 });
    }
  });

  it("sélection des maquettes : une ligne par définition, table comptée deux fois, totaux et encombrement", () => {
    const { m, vol, ter, tab, tab2 } = modeleEssai();
    const r = metre(m, { portee: "selection", ids: [vol, ter, tab, tab2] });
    const parNom = Object.fromEntries(r.lignes.map((l) => [l.nom, l]));
    expect(r.lignes.map((l) => l.nom)).toEqual(["Volume principal", "Terrasse", "Table"]);
    expect(parNom["Volume principal"]!.aretes).toBeCloseTo(64, 9);
    expect(parNom["Volume principal"]!.faces).toBeCloseTo(158, 9);
    expect(parNom["Volume principal"]!.volume).toBeCloseTo(120, 9);
    expect(parNom["Table"]!.nombre).toBe(2);
    expect(parNom["Table"]!.genre).toBe("composant");
    expect(parNom["Table"]!.faces).toBeCloseTo(12.32, 9);
    expect(parNom["Table"]!.volume).toBeCloseTo(1.92, 9);
    expect(parNom["Terrasse"]!.volume).toBeNull();
    expect(parNom["Terrasse"]!.motifVolume).toBe("non-solide");
    expect(r.total.nombre).toBe(4);
    expect(r.total.aretes).toBeCloseTo(103.2, 9);
    expect(r.total.faces).toBeCloseTo(182.32, 9);
    expect(r.total.volume).toBeCloseTo(121.92, 9);
    expect(r.total.volumesEvalues).toBe(3);
    expect(r.total.nonEvalues).toEqual(["Terrasse"]);
    expect(r.encombrement!.max.x - r.encombrement!.min.x).toBeCloseTo(12.5, 9);
    expect(r.encombrement!.max.y - r.encombrement!.min.y).toBeCloseTo(5, 9);
    expect(r.encombrement!.max.z - r.encombrement!.min.z).toBeCloseTo(3, 9);
  });

  it("portée « tout le modèle » = toutes les occurrences de la racine", () => {
    const { m, vol, ter, tab, tab2 } = modeleEssai();
    const tout = metre(m, { portee: "tout" });
    const sel = metre(m, { portee: "selection", ids: [vol, ter, tab, tab2] });
    expect(tout.total).toEqual(sel.total);
  });

  it("mise à l'échelle comprise : surface × 4 et volume × 8 pour un facteur 2 ; non uniforme lue dans le monde", () => {
    let { m, tab } = modeleEssai();
    const avant = metre(m, { portee: "selection", ids: [tab] }).lignes[0]!;
    m = transformer(m, [tab], echelle(v3(9, 0.5, 0), v3(2, 2, 2))).modele;
    const apres = metre(m, { portee: "selection", ids: [tab] }).lignes[0]!;
    expect(apres.faces).toBeCloseTo(avant.faces * 4, 9);
    expect(apres.volume).toBeCloseTo(avant.volume! * 8, 9);
    expect(apres.aretes).toBeCloseTo(avant.aretes * 2, 9);
    m = transformer(m, [tab], echelle(v3(9, 0.5, 0), v3(1, 1, 3))).modele;
    expect(metre(m, { portee: "selection", ids: [tab] }).lignes[0]!.volume).toBeCloseTo(avant.volume! * 24, 9);
  });

  it("groupe imbriqué : le contenu des sous-groupes est mesuré, le volume additionne les solides", () => {
    const { m: m0, vol, tab, tab2 } = modeleEssai();
    const g = grouper(m0, [vol, tab, tab2], { nom: "Ensemble" });
    const r = metre(g.modele, { portee: "selection", ids: [g.occurrence] });
    expect(r.lignes).toHaveLength(1);
    expect(r.lignes[0]!.nom).toBe("Ensemble");
    expect(r.lignes[0]!.faces).toBeCloseTo(158 + 12.32, 9);
    expect(r.lignes[0]!.volume).toBeCloseTo(121.92, 9);
  });

  it("faces choisies une à une : ligne « géométrie », arêtes de bord comptées une fois, volume non évalué", () => {
    let m = modeleVide();
    m = ajouterRectangle(m, v3(0, 0, 0), v3(2, 0, 0), v3(0, 3, 0)).modele;
    const f = Object.keys(m.racine.faces)[0]!;
    const r = metre(m, { portee: "selection", ids: [f, ...Object.keys(m.racine.aretes)] });
    expect(r.lignes).toHaveLength(1);
    expect(r.lignes[0]!.genre).toBe("geometrie");
    expect(r.lignes[0]!.faces).toBeCloseTo(6, 9);
    expect(r.lignes[0]!.aretes).toBeCloseTo(10, 9);
    expect(r.lignes[0]!.volume).toBeNull();
    expect(r.total.volume).toBeNull();
  });

  it("portée vide : aucune ligne, pas d'encombrement", () => {
    const { m } = modeleEssai();
    const r = metre(m, { portee: "selection", ids: [] });
    expect(r.lignes).toEqual([]);
    expect(r.encombrement).toBeNull();
    expect(r.total.volume).toBeNull();
  });

  it("CSV français : BOM, « ; », virgule décimale, « non évalué », total", () => {
    const { m, vol, ter, tab, tab2 } = modeleEssai();
    const csv = csvMetre(metre(m, { portee: "selection", ids: [vol, ter, tab, tab2] }), {
      entetes: ["Objet", "Genre", "Nombre", "Arêtes (m)", "Faces (m²)", "Volume (m³)"],
      genre: { groupe: "groupe", composant: "composant", geometrie: "géométrie" },
      geometrie: "Géométrie choisie",
      total: "Total",
      nonEvalue: "non évalué",
      volumePartiel: libellesCopie.volumePartiel,
    });
    expect(csv.startsWith("﻿Objet;Genre;Nombre;Arêtes (m);Faces (m²);Volume (m³)\r\n")).toBe(true);
    expect(csv).toContain("Volume principal;groupe;1;64,00;158,00;120,00\r\n");
    expect(csv).toContain("Table;composant;2;25,20;12,32;1,92\r\n");
    expect(csv).toContain("Terrasse;groupe;1;14,00;12,00;non évalué\r\n");
    // Le tableur dit que le total des volumes est partiel ; complet, ou non évalué en entier, il ne dit rien de plus.
    expect(csv).toContain('Total;"Volume de 3 objets sur 4 ; non compté : Terrasse.";4;103,20;182,32;121,92\r\n');
    const total = (ids: Id[]) => csvMetre(metre(m, { portee: "selection", ids }), { entetes: ["", "", "", "", "", ""], genre: { groupe: "", composant: "", geometrie: "" }, geometrie: "", total: "Total", nonEvalue: "non évalué", volumePartiel: libellesCopie.volumePartiel }).trimEnd().split("\r\n").at(-1);
    expect(total([vol])).toBe("Total;;1;64,00;158,00;120,00");
    expect(total([ter])).toBe("Total;;1;14,00;12,00;non évalué");
  });

  it("texte copié : totaux tabulés et encombrement", () => {
    const { m, vol } = modeleEssai();
    const t = texteCopieMetre(metre(m, { portee: "selection", ids: [vol] }), libellesCopie);
    expect(t).toBe("Objets\t1\nArêtes\t64,00 m\nFaces\t158,00 m²\nVolume\t120,00 m³\nEncombrement\t8,00 × 5,00 × 3,00 m");
  });

  it("texte copié : le volume partiel indique le nombre évalué et nomme les objets exclus", () => {
    const { m, vol, ter, tab, tab2 } = modeleEssai();
    const r = metre(m, { portee: "selection", ids: [vol, ter, tab, tab2] });
    expect(texteCopieMetre(r, libellesCopie).split("\n")).toContain("Volume\t121,92 m³\tVolume de 3 objets sur 4 ; non compté : Terrasse.");
  });

  it("menu Aire, même calcul : sélection d'objets, matière dans les groupes imbriqués, échelle comprise", () => {
    let { m, vol, tab, tab2 } = modeleEssai();
    expect(aireMetree(m, "selection", [vol, tab])!.aire).toBeCloseTo(158 + 6.16, 9);
    // Matière : une face de la table (dans le composant) — toutes les faces en chêne du modèle, les deux tables.
    const defTable = m.definitions[m.racine.occurrences[tab]!.definition]!;
    const faceChene = Object.keys(defTable.contenu.faces)[0]!;
    const r = aireMetree(m, "materiau", [faceChene], [tab])!;
    expect(r.nombre).toBe(12);
    expect(r.aire).toBeCloseTo(12.32, 9);
    m = transformer(m, [tab2], echelle(v3(9, 2, 0), v3(2, 2, 2))).modele;
    expect(aireMetree(m, "materiau", [faceChene], [tab])!.aire).toBeCloseTo(6.16 * 5, 9);
    expect(aireMetree(m, "materiau", [], [tab])).toBeNull();
  });
});


describe("métré Agents borné", () => {
  it("conserve à l'identique le métré natif géoréférencé sous la borne", () => {
    const temoin = boite(modeleVide(), { x: 700_000, y: 400_000 }, 12, 5, 3, "Bâtiment", "composant").modele;
    const r = metrePourAgent(temoin);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.motif);
    expect(r.unites).toBeGreaterThan(0);
    expect(r.mesures).toEqual(metre(temoin, { portee: "tout" }));
    expect(r.mesures.total.volume).toBeCloseTo(180);
  });

  it("accepte la borne exacte et refuse la première unité de trop, sans résultat partiel", () => {
    const r = ajouterRectangle(modeleVide(), v3(0,0,0), v3(1,0,0), v3(0,1,0)).modele;
    const ar = Object.values(r.racine.aretes)[0]!;
    const temoin = (n: number): Modele => ({ ...r, racine: { ...r.racine, faces: {},
      aretes: Object.fromEntries(Array.from({ length: n }, (_, i) => {
        const id = "a-" + i;
        return [id, { ...ar, id }];
      })),
    } });
    expect(metrePourAgent(temoin(BUDGET_METRE_AGENT - 1))).toMatchObject({ ok: true, unites: BUDGET_METRE_AGENT });
    expect(metrePourAgent(temoin(BUDGET_METRE_AGENT))).toEqual({
      ok: false, motif: "budget_metres_depasse", unites: BUDGET_METRE_AGENT,
    });
    expect(metrePourAgent(r)).toMatchObject({ ok: true });
  });

  it("compte les occurrences et les trous sans réinitialiser la garde entre les copies", () => {
    const t = boite(modeleVide(), { x: 0, y: 0 }, 1, 1, 1, "Composant répété", "composant");
    const occ = t.modele.racine.occurrences[t.occurrence]!;
    const grand: Modele = { ...t.modele, racine: { ...t.modele.racine,
      occurrences: Object.fromEntries(Array.from({ length: 3000 }, (_, i) => {
        const id = "o-" + i;
        return [id, { ...occ, id }];
      })),
    } };
    expect(metrePourAgent(grand)).toMatchObject({ ok: false, motif: "budget_metres_depasse" });
    const f = ajouterRectangle(modeleVide(), v3(0,0,0), v3(1,0,0), v3(0,1,0)).modele;
    const face = Object.values(f.racine.faces)[0]!;
    const trou = Array.from({ length: BUDGET_METRE_AGENT }, () => face.exterieur[0]!);
    const long: Modele = { ...f, racine: { ...f.racine, faces: { [face.id]: { ...face, trous: [trou] } } } };
    expect(metrePourAgent(long)).toMatchObject({ ok: false, motif: "budget_metres_depasse" });
  });

  it("annonce les imbrications au-delà de la profondeur native au lieu d'un total tronqué", () => {
    const t = boite(modeleVide(), { x: 0, y: 0 }, 1, 1, 1, "Composant", "composant");
    const occ = t.modele.racine.occurrences[t.occurrence]!;
    const def = t.modele.definitions[occ.definition]!;
    const profond: Modele = { ...t.modele, definitions: { ...t.modele.definitions,
      [def.id]: { ...def, contenu: { ...def.contenu, occurrences: { [occ.id]: occ } } },
    } };
    expect(metrePourAgent(profond)).toMatchObject({ ok: false, motif: "profondeur_metres_depassee" });
  });
});

it("CSV Planche : explique le volume partiel sans changer le schéma ou la valeur numérique",()=>{
  const {m,vol,ter}=modeleEssai();
  const lib={
    entetes:["Objet","Genre","Nombre","Arêtes (m)","Faces (m²)","Volume (m³)"] as const,
    genre:{groupe:"groupe",composant:"composant",geometrie:"géométrie"},geometrie:"Géométrie",
    total:"Total",nonEvalue:"non évalué",volumePartiel:libellesCopie.volumePartiel,
  };
  const r=metre(m,{portee:"selection",ids:[vol,ter]});
  const lignes=csvMetre(r,lib).trimEnd().split("\r\n");
  expect(lignes[0]).toBe("﻿Objet;Genre;Nombre;Arêtes (m);Faces (m²);Volume (m³)");
  expect(lignes[2]).toBe("Terrasse;groupe;1;14,00;12,00;non évalué");
  expect(lignes.at(-1)).toBe('Total;"Volume de 1 objets sur 2 ; non compté : Terrasse.";2;78,00;170,00;120,00');
  expect(csvMetre(metre(m,{portee:"selection",ids:[vol]}),lib)).toContain("Total;;1;64,00;158,00;120,00");
  expect(csvMetre(metre(m,{portee:"selection",ids:[ter]}),lib)).toContain("Total;;1;14,00;12,00;non évalué");
});
