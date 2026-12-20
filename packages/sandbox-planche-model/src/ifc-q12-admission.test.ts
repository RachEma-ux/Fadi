import { describe, expect, test } from "vitest";
import {
  facteurQuantiteIfcQ12, lireGrapheIfcQ12, verifierBaieIfcQ12, verifierProduitIfcQ12, verifierTremieIfcQ12,
} from "./ifc-q12-admission.js";
import { lireStep } from "./ifc-step.js";

const guid = (step: number): string => step.toString().padStart(22, "0");
function racine(step: number, classe: string, attributs: string, globalId = guid(step)): string {
  return `#${step}=${classe}('${globalId}',$,$,$,${attributs});`;
}

const entites = [
  "#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);",
  "#2=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);",
  "#3=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);",
  "#4=IFCUNITASSIGNMENT((#1,#2,#3));",
  racine(5, "IFCPROJECT", "$,$,$,$,#4"),
  racine(6, "IFCBUILDINGSTOREY", "$,$,$,$,.ELEMENT.,0."),
  racine(7, "IFCWALL", "$,$,$,$,.STANDARD."),
  racine(8, "IFCOPENINGELEMENT", "$,$,$,$,.OPENING."),
  racine(9, "IFCDOOR", "$,$,$,$,2.1,1.2,.DOOR.,$,$"),
  racine(10, "IFCRELCONTAINEDINSPATIALSTRUCTURE", "(#7,#9,#13),#6"),
  racine(11, "IFCRELVOIDSELEMENT", "#7,#8"),
  racine(12, "IFCRELFILLSELEMENT", "#8,#9"),
  racine(13, "IFCSLAB", "$,$,$,$,.FLOOR."),
  racine(14, "IFCOPENINGELEMENT", "$,$,$,$,.OPENING."),
  racine(15, "IFCRELVOIDSELEMENT", "#13,#14"),
];
function fichier(lignes = entites, schema = "IFC4X3_ADD2"): string {
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('DATA; #700=IGNORER(1.);'),'2;1');
FILE_SCHEMA(('${schema}'));
ENDSEC;
DATA;
${lignes.join("\n")}
ENDSEC;
END-ISO-10303-21;`;
}

function graphe(texte = fichier()) {
  const resultat = lireGrapheIfcQ12(texte);
  if (!resultat.ok) throw new Error(`Fixture IFC refusée : ${resultat.motif} #${resultat.step ?? "?"}`);
  return resultat.graphe;
}

function ajouter(...lignes: string[]): string {
  return fichier([...entites, ...lignes]);
}

function sans(step: number): string {
  return fichier(entites.filter((e) => !e.startsWith(`#${step}=`)));
}

describe("Admission du chemin IFC relationnel", () => {
  test("indexe par STEP et GlobalId, prouve niveau, hôte, vide et remplissage; l’ordre des entités est libre", () => {
    const g = graphe(fichier([...entites].reverse()));
    expect(g.parGlobalId.get(guid(7))).toBe(g.entites.get(7));
    expect(g.unites).toEqual({ longueur: 1, aire: 1, volume: 1 });
    expect(verifierProduitIfcQ12(g, 7)).toMatchObject({ ok: true, produit: { id: 7 }, niveau: { id: 6 } });
    expect(verifierBaieIfcQ12(g, 9, 7)).toMatchObject({
      ok: true, remplissage: { id: 9 }, vide: { id: 8 }, hote: { id: 7 }, niveau: { id: 6 },
      relationVide: { id: 11 }, relationRemplissage: { id: 12 },
    });
    expect(verifierTremieIfcQ12(g, 14, 13)).toMatchObject({ ok: true, hote: { id: 13 }, vide: { id: 14 }, niveau: { id: 6 } });
    expect(verifierTremieIfcQ12(g, 31)).toEqual({ ok: false, motif: "objet-absent", step: 31 });
  });

  test("refuse un numéro STEP dupliqué avant écrasement, même avec des zéros en tête", () => {
    // Le parcours historique conserve le dernier enregistrement et ne change pas.
    const duplique = ajouter("#01=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);");
    const historique = duplique.replace("'DATA; #700=IGNORER(1.);'", "'Titre'");
    expect(lireStep(historique).entites.get(1)?.args[2]).toEqual({ enum: "MILLI" });
    expect(lireGrapheIfcQ12(duplique)).toEqual({ ok: false, motif: "indice-step-duplique", step: 1 });
  });

  test.each(["#0", "#9007199254740992"])("refuse une référence STEP hors domaine %s", (ref) => {
    expect(lireGrapheIfcQ12(ajouter(`#21=IFCPOLYLINE((${ref}));`))).toMatchObject({ ok: false, motif: "indice-step-invalide" });
  });

  test("refuse une référence orpheline dans un argument imbriqué et respecte les littéraux", () => {
    const commentaire = "/* #404=IFCDOOR('donnée-de-commentaire'); */";
    const chaine = "#20=IFCMATERIAL('référence #404 et ; dans le texte',$,$);";
    expect(lireGrapheIfcQ12(ajouter(commentaire, chaine))).toMatchObject({ ok: true });
    expect(lireGrapheIfcQ12(ajouter(chaine, "#21=IFCEXEMPLE((IFCEXEMPLE(#404)));")))
      .toEqual({ ok: false, motif: "reference-step-absente", step: 21 });
  });

  test("exige la section STEP complète et une syntaxe sans fragment ignoré", () => {
    for (const texte of [
      fichier().replace("END-ISO-10303-21;", ""),
      ajouter("#20=IFCMATERIAL('a',$,$) fragment;"),
      ajouter("#20=IFCMATERIAL(IFCLABEL('a','b'),$,$);"),
      ajouter("#20=IFCMATERIAL(#A,$,$);"),
      ajouter("#20=IFCCARTESIANPOINT((1.E+999,0.,0.));"),
    ]) expect(lireGrapheIfcQ12(texte)).toEqual({ ok: false, motif: "step-illisible" });
    expect(lireGrapheIfcQ12(fichier(entites, "IFC-INCONNU"))).toEqual({ ok: false, motif: "schema-ifc-non-pris-en-charge" });
  });

  test("contrôle tous les IfcRoot, dont propriétés et relations, sans prendre les textes pour des identifiants", () => {
    expect(lireGrapheIfcQ12(ajouter(`#20=IFCMATERIAL('${guid(7)}',$,$);`))).toMatchObject({ ok: true });
    expect(lireGrapheIfcQ12(ajouter(
      "#20=IFCPROPERTYSINGLEVALUE('Référence',$,IFCLABEL('Témoin'),$);",
      racine(21, "IFCPROPERTYSET", "(#20)", guid(8)),
    ))).toEqual({ ok: false, motif: "global-id-duplique", step: 21 });
    expect(lireGrapheIfcQ12(ajouter(racine(21, "IFCRELASSIGNSTOGROUP", "(#7),$,#13", guid(12)))))
      .toEqual({ ok: false, motif: "global-id-duplique", step: 21 });
    expect(lireGrapheIfcQ12(ajouter(racine(21, "IFCANNOTATION", "$,$,$,$,.TEXT.", "pas-un-global-id"))))
      .toEqual({ ok: false, motif: "global-id-invalide", step: 21 });
  });

  test("distingue les relations de vide et de remplissage absentes, ambiguës et contradictoires", () => {
    expect(verifierBaieIfcQ12(graphe(sans(11)), 9)).toEqual({ ok: false, motif: "relation-vide-absente", step: 8 });
    expect(verifierBaieIfcQ12(graphe(sans(12)), 9)).toEqual({ ok: false, motif: "relation-remplissage-absente", step: 9 });
    expect(verifierBaieIfcQ12(graphe(ajouter(racine(20, "IFCRELVOIDSELEMENT", "#7,#8"))), 9))
      .toEqual({ ok: false, motif: "relation-vide-ambigue", step: 8 });
    expect(verifierBaieIfcQ12(graphe(ajouter(racine(20, "IFCRELFILLSELEMENT", "#14,#9"))), 9))
      .toEqual({ ok: false, motif: "relation-remplissage-ambigue", step: 9 });
    expect(verifierBaieIfcQ12(graphe(ajouter(
      racine(20, "IFCWINDOW", "$,$,$,$,1.2,1.2,.WINDOW.,$,$"), racine(21, "IFCRELFILLSELEMENT", "#8,#20"),
    )), 9)).toEqual({ ok: false, motif: "relation-remplissage-ambigue", step: 8 });
    expect(verifierBaieIfcQ12(graphe(fichier().replace("#7,#8);", "#13,#8);")), 9))
      .toEqual({ ok: false, motif: "hote-contradictoire", step: 8 });
    expect(verifierBaieIfcQ12(graphe(), 9, 13)).toEqual({ ok: false, motif: "hote-contradictoire", step: 8 });
    expect(verifierTremieIfcQ12(graphe(ajouter(racine(20, "IFCRELFILLSELEMENT", "#14,#7"))), 14))
      .toEqual({ ok: false, motif: "tremie-remplie", step: 14 });
  });

  test.each(["IFC4", "IFC4X3_ADD2"])("refuse un renfoncement déclaré pour une baie ou une trémie traversante en %s", (schema) => {
    const nominal = fichier(entites, schema);
    expect(verifierBaieIfcQ12(graphe(nominal), 9, 7).ok).toBe(true);
    expect(verifierTremieIfcQ12(graphe(nominal), 14, 13).ok).toBe(true);

    const baieRecess = nominal.replace(entites[7]!, entites[7]!.replace(".OPENING.", ".RECESS."));
    const tremieRecess = nominal.replace(entites[13]!, entites[13]!.replace(".OPENING.", ".RECESS."));
    expect(verifierBaieIfcQ12(graphe(baieRecess), 9, 7)).toEqual({ ok: false, motif: "nature-vide-contradictoire", step: 8 });
    expect(verifierTremieIfcQ12(graphe(tremieRecess), 14, 13)).toEqual({ ok: false, motif: "nature-vide-contradictoire", step: 14 });
    expect(verifierBaieIfcQ12(graphe(baieRecess.replace(entites[10]!, "")), 9, 7))
      .toEqual({ ok: false, motif: "relation-vide-absente", step: 8 });
    expect(verifierBaieIfcQ12(graphe(baieRecess), 9, 13)).toEqual({ ok: false, motif: "hote-contradictoire", step: 8 });
  });

  test("n'attend aucun type prédéfini d'un IfcOpeningElement IFC2X3", () => {
    const nominal = fichier(entites, "IFC2X3").replaceAll(",.OPENING.", "");
    expect(verifierBaieIfcQ12(graphe(nominal), 9, 7).ok).toBe(true);
    expect(verifierTremieIfcQ12(graphe(nominal), 14, 13).ok).toBe(true);
    expect(verifierTremieIfcQ12(graphe(fichier(entites, "IFC2X3").replaceAll(".OPENING.", ".RECESS.")), 14, 13))
      .toEqual({ ok: false, motif: "nature-vide-contradictoire", step: 14 });
  });

  test("ne remplace pas l’étage manquant et ne passe pas outre une contenance contradictoire", () => {
    expect(verifierBaieIfcQ12(graphe(sans(10)), 9)).toEqual({ ok: false, motif: "niveau-absent", step: 7 });
    expect(verifierBaieIfcQ12(graphe(ajouter(racine(20, "IFCRELCONTAINEDINSPATIALSTRUCTURE", "(#7),#6"))), 9))
      .toEqual({ ok: false, motif: "niveau-ambigu", step: 7 });
    const nouveauNiveau = racine(20, "IFCBUILDINGSTOREY", "$,$,$,$,.ELEMENT.,0.");
    const autreContenance = racine(21, "IFCRELCONTAINEDINSPATIALSTRUCTURE", "(#9),#20");
    const niveauxDistincts = ajouter(nouveauNiveau, autreContenance).replace("(#7,#9,#13)", "(#7,#13)");
    expect(verifierBaieIfcQ12(graphe(niveauxDistincts), 9)).toEqual({ ok: false, motif: "niveau-contradictoire", step: 9 });
    const videAutreNiveau = ajouter(nouveauNiveau, racine(21, "IFCRELCONTAINEDINSPATIALSTRUCTURE", "(#14),#20"));
    expect(verifierTremieIfcQ12(graphe(videAutreNiveau), 14)).toEqual({ ok: false, motif: "niveau-contradictoire", step: 14 });
  });
});

describe("Unités attestées par le projet", () => {
  test("calcule les facteurs SI à la puissance de leur grandeur et respecte l’unité propre aux quantités", () => {
    const texte = ajouter(
      "#20=IFCSIUNIT(*,.LENGTHUNIT.,.CENTI.,.METRE.);",
      "#21=IFCSIUNIT(*,.AREAUNIT.,.MILLI.,.SQUARE_METRE.);",
      "#22=IFCQUANTITYAREA('Aire',$,#21,20.,$);",
      "#23=IFCQUANTITYVOLUME('Volume',$,$,30.,$);",
      "#24=IFCQUANTITYLENGTH('Longueur',$,#21,40.,$);",
    ).replace(".LENGTHUNIT.,$", ".LENGTHUNIT.,.MILLI.")
      .replace(".AREAUNIT.,$", ".AREAUNIT.,.CENTI.")
      .replace(".VOLUMEUNIT.,$", ".VOLUMEUNIT.,.DECI.");
    const g = graphe(texte);
    expect(g.unites.longueur).toBe(0.001);
    expect(g.unites.aire).toBeCloseTo(1e-4, 15);
    expect(g.unites.volume).toBeCloseTo(1e-3, 15);
    expect(facteurQuantiteIfcQ12(g, g.entites.get(22)!)).toEqual({ ok: true, genre: "aire", facteur: 1e-6 });
    expect(facteurQuantiteIfcQ12(g, g.entites.get(23)!)).toEqual({ ok: true, genre: "volume", facteur: g.unites.volume });
    expect(facteurQuantiteIfcQ12(g, g.entites.get(24)!)).toEqual({ ok: false, genreUnite: "longueur", motif: "unite-invalide", step: 24 });
  });

  test("refuse les déclarations contradictoires indépendamment de leur ordre et ne supplée pas une unité absente", () => {
    const texte = ajouter("#20=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);");
    for (const liste of ["#1,#20,#2,#3", "#20,#1,#2,#3"]) {
      expect(lireGrapheIfcQ12(texte.replace("#1,#2,#3", liste)))
        .toEqual({ ok: false, motif: "unite-ambigue", genreUnite: "longueur", step: 4 });
    }
    expect(lireGrapheIfcQ12(texte.replace("#1,#2,#3", "#1,#2")))
      .toEqual({ ok: false, motif: "unite-absente", genreUnite: "volume", step: 4 });
    expect(lireGrapheIfcQ12(texte.replace(".LENGTHUNIT.,$", ".LENGTHUNIT.,.INCONNU.")))
      .toEqual({ ok: false, motif: "unite-invalide", genreUnite: "longueur", step: 1 });
    expect(lireGrapheIfcQ12(texte.replace("$,$,$,$,#4);", "$,$,$,$,$);")))
      .toEqual({ ok: false, motif: "affectation-unites-invalide", step: 5 });
  });

  test("suit une conversion mesurée, refuse un cycle ainsi qu’une conversion de dimension incohérente", () => {
    const texte = ajouter(
      "#20=IFCCONVERSIONBASEDUNIT(#21,.LENGTHUNIT.,'FOOT',#22);",
      "#21=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);",
      "#22=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(.3048),#1);",
    ).replace("#1,#2,#3", "#20,#2,#3");
    expect(graphe(texte).unites.longueur).toBe(0.3048);
    for (const invalide of [
      texte.replace("(.3048),#1", "(.3048),#20"),
      texte.replace("(1,0,0,0,0,0,0)", "(2,0,0,0,0,0,0)"),
      texte.replace("IFCLENGTHMEASURE(.3048)", "IFCAREAMEASURE(.3048)"),
    ]) expect(lireGrapheIfcQ12(invalide)).toEqual({ ok: false, motif: "unite-invalide", genreUnite: "longueur", step: 20 });
  });
});
