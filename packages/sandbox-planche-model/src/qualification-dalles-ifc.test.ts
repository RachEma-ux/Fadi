import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { poserDalle } from "./dalles.js";
import { deplacer, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { guidIfc } from "./echanges-ifc.js";
import { exporterIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc } from "./ifc-structure.js";
import { creerLecteurQualificationIfc } from "./lecture-qualification-ifc.js";
import { ajouterNiveau } from "./niveaux.js";
import { creerReleveDallesIfc, qualifierDalleIfc, type AttestationDalleIfc, type DemandeDalleIfc } from "./qualification-dalles-ifc.js";
import { v3, type Vec3 } from "./vecteur.js";

const rect = (x: number, y: number, w: number, h: number) => [v3(x, y, 0), v3(x + w, y, 0), v3(x + w, y + h, 0), v3(x, y + h, 0)];
const contour = rect(0, 0, 5, 4);
const quatreTrous = [rect(0.5, 0.5, 1, 1), rect(2, 0.5, 1, 1), rect(0.5, 2, 1, 1), rect(2, 2, 1, 1)];

function temoin(schema: SchemaIfc = "IFC4X3_ADD2", trous = quatreTrous) {
  const niveau = ajouterNiveau(modeleVide(), { nom: "Témoin", altitude: 3, hauteur: 3 });
  assert(niveau.ok);
  const rez = niveau.modele.annotations?.niveaux?.[niveau.id];
  assert(rez);
  const dalle = poserDalle(niveau.modele, contour, trous, { usage: null, epaisseur: 0.25, decalage: 0.5 }, rez);
  assert(dalle.ok);
  const m = dalle.modele;
  const occurrence = m.annotations?.dalles?.[dalle.id]?.occurrence;
  assert(occurrence);
  const options = { schema, georef: false, reference: null, nom: "Dalle LOD-P3", maintenant: new Date("2026-12-20T00:00:00Z") };
  const contenu = exporterIfcStructure(m, options).contenu;
  const lue = lireIfcStructure(contenu).objets.find(o => o.classe === "IfcSlab");
  assert(lue);
  const source = { piece: "temoin", revision: "rev-1", dalleId: "dalle-temoin" };
  const demande: DemandeDalleIfc = { source, occurrenceId: occurrence, globalId: lue.globalId,
    niveau: { id: niveau.id, altitude: rez.altitude } };
  const preuve: AttestationDalleIfc = { source, occurrenceId: occurrence, niveauId: niveau.id,
    contour: { points: contour, ferme: true }, altitudeBaseM: 3.25, epaisseurM: 0.25,
    trous: trous.map((points, i) => ({ id: `trou-${i}`, hoteId: source.dalleId, points, ferme: true })),
  };
  return { m, contenu, options, demande, preuve, lecteur: creerLecteurQualificationIfc(contenu, lireIfcStructure) };
}

describe("LOD-P3 · qualification pure d'une dalle IFC Planche", () => {
  it("un niveau renommé à l'export par un étage reçu garde sa dalle qualifiable", () => {
    const { m, options, demande, preuve } = temoin();
    const autre = ajouterNiveau(m, { nom: "Reçu", altitude: 9, hauteur: 3 });
    assert(autre.ok);
    const conflit = modifierAnnotations(autre.modele, (a) => { a.niveaux[autre.id] = { ...a.niveaux[autre.id]!, ifc: { globalId: guidIfc(`niveau|${demande.niveau!.id}`) } }; }).modele;
    expect(creerReleveDallesIfc(conflit, options).qualifier(demande, preuve)).toMatchObject({ motifs: [], aireNetteM2: 16 });
  });
  it.each(SCHEMAS_IFC)("%s relit les flancs extérieurs et ceux des trémies après JSON et export", schema => {
    for (const trous of [[], [rect(1, 1, 1, 1)]]) {
      const { m, options, demande, preuve } = temoin(schema, trous);
      const relire = () => creerReleveDallesIfc(JSON.parse(JSON.stringify(m)), options).qualifier(demande, preuve);
      expect(relire()).toMatchObject({ motifs: [], epaisseurM: 0.25, aireBruteM2: 20,
        aireVidesM2: trous.length, aireNetteM2: 20 - trous.length });

      // Permutation cyclique des seuls sommets bas. Les deux contours horizontaux restent identiques.
      const occurrence = m.racine.occurrences[demande.occurrenceId]!;
      const sommets = Object.values(m.definitions[occurrence.definition]!.contenu.sommets);
      const bas = sommets.filter(({ position: p }) => p.z === preuve.altitudeBaseM &&
        (!trous.length || (p.x >= 1 && p.x <= 2 && p.y >= 1 && p.y <= 2)));
      expect(bas).toHaveLength(4);
      for (const { position } of bas) {
        const { x, y } = position;
        Object.assign(position, trous.length ? { x: 3 - y, y: x } : { x: 5 - 1.25 * y, y: 0.8 * x });
      }
      const tordue = relire();
      expect(tordue).toMatchObject({ motifs: ["flancs-non-verticaux"], epaisseurM: null,
        aireBruteM2: null, aireVidesM2: null, aireNetteM2: null });
      expect(tordue.trous.map(t => t.aireM2)).toEqual(trous.map(() => null));
    }
  });
  it.each(SCHEMAS_IFC)("%s relit le contour et les trous et compte 16 m² nets une fois", schema => {
    const { lecteur, demande, preuve, m, contenu, options } = temoin(schema);
    const avant = JSON.stringify({ m, preuve });
    const lu = qualifierDalleIfc(lecteur, demande, preuve);
    expect(lu).toMatchObject({ globalId: demande.globalId, niveauId: demande.niveau?.id, motifs: [], motifsHote: [],
      epaisseurM: 0.25, aireBruteM2: 20, aireVidesM2: 4, aireNetteM2: 16 });
    expect(lu.trous.map(t => [t.aireM2, t.fonction])).toEqual([[1, null], [1, null], [1, null], [1, null]]);
    expect(JSON.stringify({ m, preuve })).toBe(avant);
    expect(exporterIfcStructure(m, options).contenu).toBe(contenu);
  });

  it("distingue une dalle attestée sans trou d'une aire non évaluée", () => {
    const normal = temoin("IFC4", []);
    expect(qualifierDalleIfc(normal.lecteur, normal.demande, normal.preuve)).toMatchObject({ aireVidesM2: 0, aireNetteM2: 20, trous: [] });
    expect(qualifierDalleIfc(normal.lecteur, normal.demande, null)).toMatchObject({ aireVidesM2: null, aireNetteM2: null,
      motifs: ["preuve-non-concordante"] });
  });

  it("refuse le contour brut non fermé ou dégénéré et conserve tous ses trous non évalués", () => {
    const { lecteur, demande, preuve } = temoin();
    for (const mauvais of [{ ...preuve.contour, ferme: false }, { ...preuve.contour, points: [v3(0.0005, 0, 0), ...contour] }]) {
      const lu = qualifierDalleIfc(lecteur, demande, { ...preuve, contour: mauvais });
      expect(lu).toMatchObject({ motifs: ["hote-invalide"], aireBruteM2: null, aireVidesM2: null, aireNetteM2: null, fonction: null });
      expect(lu.trous).toEqual(preuve.trous.map(t => ({ id: t.id, aireM2: null, fonction: null, motifs: ["hote-invalide"] })));
    }
  });

  it.each(SCHEMAS_IFC)("%s : un sommet répété à la suite est lu une seule fois ; la dalle et ses trous sont évalués, la mention reste", schema => {
    const { lecteur, demande, preuve } = temoin(schema);
    const net = qualifierDalleIfc(lecteur, demande, preuve);
    expect(net).not.toHaveProperty("sommetsRepetes");
    for (const [points, n] of [[[contour[0]!, ...contour], 1], [[...contour, contour[0]!], 1], [contour.flatMap(p => [p, p]), 4]] as const) {
      const attestation = { ...preuve, contour: { ferme: true, points } };
      expect(qualifierDalleIfc(lecteur, demande, attestation)).toEqual({ ...net, sommetsRepetes: n });
      expect(attestation.contour.points).toBe(points);
    }
  });

  it("un sommet répété n'excuse aucun autre défaut du contour", () => {
    const { lecteur, demande, preuve } = temoin();
    const essai = (points: Vec3[], ferme = true) => qualifierDalleIfc(lecteur, demande, { ...preuve, contour: { ferme, points } });
    const double = contour[0]!, refus = { sommetsRepetes: 1, motifs: ["hote-invalide"], aireBruteM2: null, aireVidesM2: null, aireNetteM2: null };
    expect(essai([double, ...contour], false)).toMatchObject(refus);
    expect(essai([double, v3(0, 0, 0), v3(5, 0, 0), v3(5, 0.0005, 0), v3(5, 4, 0), v3(0, 4, 0)])).toMatchObject({ ...refus, motifsHote: ["segment-sous-tolerance", "contact-non-adjacent"] });
    expect(essai([double, v3(0, 0, 0), v3(5, 0, 0), v3(5, 4, 0), v3(2.5, 0.0005, 0), v3(0, 4, 0)])).toMatchObject({ ...refus, motifsHote: ["contact-non-adjacent"] });
    expect(essai([double, v3(0, 0, 0), v3(5, 4, 0), v3(5, 0, 0), v3(0, 3, 0)])).toMatchObject({ ...refus, motifsHote: ["auto-croisement"] });
    // Deux sommets distincts seulement : rien n'est relu, le contour reste dégénéré.
    expect(essai([double, double, v3(5, 0, 0)])).toMatchObject({ motifs: ["hote-invalide"], aireNetteM2: null });
  });

  it("relit l'identité, l'étage et la version avant de qualifier la géométrie", () => {
    const { lecteur, demande, preuve } = temoin();
    expect(qualifierDalleIfc(lecteur, { ...demande, niveau: null }, preuve).motifs).toContain("niveau-non-resolu");
    expect(qualifierDalleIfc(lecteur, { ...demande, globalId: "guid-inconnu" }, preuve).motifs).toContain("lien-ifc-non-concordant");
    expect(qualifierDalleIfc(lecteur, demande, { ...preuve, source: { ...preuve.source, revision: "ancienne-revision" } }))
      .toMatchObject({ motifs: ["preuve-non-concordante"], aireNetteM2: null });
  });

  it("refuse l'épaisseur absente et le corps dont l'épaisseur relue est différente", () => {
    const { lecteur, demande, preuve } = temoin();
    const absente = qualifierDalleIfc(lecteur, demande, { ...preuve, epaisseurM: null });
    expect(absente).toMatchObject({ motifs: ["epaisseur-non-attestee"], epaisseurM: null, aireNetteM2: null });
    const discordante = qualifierDalleIfc(lecteur, demande, { ...preuve, epaisseurM: 0.5 });
    expect(discordante).toMatchObject({ motifs: ["corps-ifc-non-concordant"], epaisseurM: null, aireNetteM2: null });
  });

  it("refuse un trou du mauvais hôte, hors du contour, dupliqué ou recouvrant un autre", () => {
    const { lecteur, demande, preuve } = temoin();
    const premier = preuve.trous[0]!;
    const suivants = preuve.trous.slice(1);
    for (const [trou, motif] of [
      [{ ...premier, hoteId: "dalle-voisine" }, "hote-invalide"],
      [{ ...premier, points: rect(-1, 0, 1, 1) }, "hors-dalle"],
      [{ ...premier, id: suivants[0]!.id }, "recouvrement"],
      [{ ...premier, points: rect(2.5, 0.5, 1, 1) }, "recouvrement"],
    ] as const) {
      const lu = qualifierDalleIfc(lecteur, demande, { ...preuve, trous: [trou, ...suivants] });
      expect(lu.aireNetteM2).toBeNull();
      expect(lu.trous[0]?.motifs).toContain(motif);
    }
  });

  it("refuse un trou déplacé malgré une aire totale identique", () => {
    const { lecteur, demande, preuve } = temoin();
    const [premier, ...autres] = preuve.trous;
    expect(qualifierDalleIfc(lecteur, demande, { ...preuve, trous: [{ ...premier!, points: rect(0.6, 0.6, 1, 1) }, ...autres] }))
      .toMatchObject({ motifs: ["corps-ifc-non-concordant"], aireNetteM2: null });
  });

  it("écarte l'attestation de l'ancienne géométrie après un déplacement conservant le GlobalId", () => {
    const { m, options, contenu, demande, preuve } = temoin();
    const optionsPassees = { ...options };
    const avant = creerReleveDallesIfc(m, optionsPassees);
    optionsPassees.schema = "IFC2X3";
    expect(avant.contenu).toBe(contenu);
    expect(avant.qualifier(demande, preuve)).toMatchObject({ aireNetteM2: 16, schemaIfc: options.schema });
    const deplace = deplacer(m, [demande.occurrenceId], v3(3, 0, 0)).modele;
    const apres = creerReleveDallesIfc(deplace, options);
    expect(apres.globalIds).toEqual(avant.globalIds);
    expect(apres.qualifier(demande, preuve)).toMatchObject({ aireNetteM2: null, motifs: ["corps-ifc-non-concordant"] });
  });

  it("refuse la relecture d'un corps ouvert au niveau de la face inférieure", () => {
    const { demande, preuve, contenu } = temoin();
    const lecteur = creerLecteurQualificationIfc(contenu, original => ({ objets: lireIfcStructure(original).objets.map(o => {
      const triangles: number[] = [];
      for (let i = 0; i < o.triangles.length; i += 3) {
        const t = o.triangles.slice(i, i + 3);
        if (!t.every(index => o.positions[3 * index + 2] === preuve.altitudeBaseM)) triangles.push(...t);
      }
      return { ...o, triangles };
    }) }));
    expect(qualifierDalleIfc(lecteur, demande, preuve)).toMatchObject({ motifs: ["corps-ifc-non-concordant"], aireNetteM2: null });
  });
});

describe("Seconde lecture #878 · projet IFC répété (L+L, L+L+M)", () => {
  // Le projet porte l'unité de longueur : une définition répétée, même remise sous un autre numéro avec son
  // GlobalId, laisse l'unité ambiguë. Aucune surface n'est attribuée et le motif est celui du lecteur.
  it.each(SCHEMAS_IFC)("%s : refus « definition-step-dupliquee », jamais 16 m²", schema => {
    const { contenu, demande, preuve } = temoin(schema);
    const ligne = contenu.split("\n").find(l => /^#\d+=IFCPROJECT\(/.test(l));
    assert(ligne);
    const autre = ligne.replace(/^#\d+=/, "#99999=");
    for (const variante of [ligne + "\n" + ligne, ligne + "\n" + ligne + "\n" + autre]) {
      const lu = qualifierDalleIfc(creerLecteurQualificationIfc(contenu.replace(ligne, () => variante), lireIfcStructure), demande, preuve);
      expect(lu).toMatchObject({ aireBruteM2: null, aireVidesM2: null, aireNetteM2: null, epaisseurM: null });
      expect(lu.motifs).toContain("definition-step-dupliquee");
    }
  });
});

describe("Revue D #878 · l'unité de la dalle est attestée par le projet de son étage", () => {
  it.each(SCHEMAS_IFC)("%s : projet exclu et autre projet lisible, refus « definition-step-dupliquee »", schema => {
    const { contenu, demande, preuve } = temoin(schema);
    const ligne = contenu.split("\n").find(l => /^#\d+=IFCPROJECT\(/.test(l));
    assert(ligne);
    // Le projet de l'étage est défini deux fois ; un autre projet, d'identité distincte, porte la même unité.
    const autre = ligne.replace(/^#\d+=/, "#99999=").replace(/'[0-9A-Za-z_$]{22}'/, () => `'${"A".repeat(22)}'`);
    const lu = qualifierDalleIfc(creerLecteurQualificationIfc(
      contenu.replace(ligne, () => ligne + "\n" + ligne + "\n" + autre), lireIfcStructure), demande, preuve);
    expect(lu).toMatchObject({ aireBruteM2: null, aireVidesM2: null, aireNetteM2: null, epaisseurM: null });
    expect(lu.motifs).toContain("definition-step-dupliquee");
  });

  it.each(SCHEMAS_IFC)("%s : étage non rattaché au projet, refus « lien-ifc-non-concordant »", schema => {
    const { contenu, demande, preuve } = temoin(schema);
    const projet = /^#(\d+)=IFCPROJECT\(/m.exec(contenu)?.[1];
    assert(projet);
    // La relation projet → site vise une entité absente : la chaîne étage → bâtiment → site → projet est rompue.
    const relation = contenu.split("\n").find(l => /^#\d+=IFCRELAGGREGATES\(/.test(l) && l.includes(`,#${projet},(`));
    assert(relation);
    const lu = qualifierDalleIfc(creerLecteurQualificationIfc(
      contenu.replace(relation, () => relation.replace(`,#${projet},(`, ",#999998,(")), lireIfcStructure), demande, preuve);
    expect(lu).toMatchObject({ aireBruteM2: null, aireVidesM2: null, aireNetteM2: null, epaisseurM: null });
    expect(lu.motifs).toEqual(["lien-ifc-non-concordant"]);
  });
});

describe("Contre-revue D #878 · chaîne complète des ascendants de l'étage", () => {
  // Relit la ligne de l'unique site et la relation projet → site du témoin exporté.
  function chaine(contenu: string) {
    const projet = /^#(\d+)=IFCPROJECT\(/m.exec(contenu)?.[1];
    const site = /^#(\d+)=IFCSITE\(/m.exec(contenu)?.[1];
    assert(projet && site);
    const ligneSite = contenu.split("\n").find(l => l.startsWith(`#${site}=`));
    const relation = contenu.split("\n").find(l => /^#\d+=IFCRELAGGREGATES\(/.test(l) && l.includes(`,#${projet},(#${site})`));
    assert(ligneSite && relation);
    return { projet, site, ligneSite, relation };
  }

  it.each(SCHEMAS_IFC)("%s : un site intermédiaire relu entre le projet et le site garde les métrages", schema => {
    const { contenu, demande, preuve } = temoin(schema);
    const { projet, site, ligneSite, relation } = chaine(contenu);
    // Projet → site englobant #99990 → site de l'étage : deux niveaux d'imbrication spatiale, tous relus.
    const englobant = ligneSite.replace(`#${site}=`, "#99990=").replace(/'[0-9A-Za-z_$]{22}'/, () => `'${"S".repeat(22)}'`);
    const relations = relation.replace(`,#${projet},(#${site})`, ",#99990,(#" + site + ")")
      + "\n" + `#99991=IFCRELAGGREGATES('${"R".repeat(22)}',$,$,$,#${projet},(#99990));`;
    const lu = qualifierDalleIfc(creerLecteurQualificationIfc(
      contenu.replace(relation, () => relations).replace(ligneSite, () => ligneSite + "\n" + englobant), lireIfcStructure), demande, preuve);
    expect(lu).toMatchObject({ motifs: [], aireBruteM2: 20, aireNetteM2: 16, epaisseurM: 0.25 });
  });

  it.each(SCHEMAS_IFC)("%s : un ascendant absent de la carte rompt le rattachement, même si l'index atteint le projet", schema => {
    const { contenu, demande, preuve } = temoin(schema);
    const { ligneSite } = chaine(contenu);
    // Le site disparaît ; ses relations (bâtiment → site, site → projet) restent dans l'index.
    const lu = qualifierDalleIfc(creerLecteurQualificationIfc(contenu.replace(ligneSite + "\n", ""), lireIfcStructure), demande, preuve);
    expect(lu).toMatchObject({ aireBruteM2: null, aireVidesM2: null, aireNetteM2: null, epaisseurM: null });
    expect(lu.motifs).toEqual(["lien-ifc-non-concordant"]);
  });

  it.each(SCHEMAS_IFC)("%s : un ascendant non spatial rompt le rattachement", schema => {
    const { contenu, demande, preuve } = temoin(schema);
    const { ligneSite } = chaine(contenu);
    const autre = ligneSite.replace("=IFCSITE(", "=IFCBUILDINGELEMENTPROXY(");
    const lu = qualifierDalleIfc(creerLecteurQualificationIfc(contenu.replace(ligneSite, () => autre), lireIfcStructure), demande, preuve);
    expect(lu.motifs).toEqual(["lien-ifc-non-concordant"]);
    expect(lu.aireNetteM2).toBeNull();
  });
});
