/** Modifier un objet de structure posé (O62) : poutre, plaque, trame, assemblage structurel, soudure, armature, coulage. */
import { AVEC_AILE, AVEC_EPAISSEUR, aireSection, estBetonDeclare, FORMES_SECTION, LIBELLES_FORME, longueurBarre, longueurPoutre, maillageObjet, volumeMaillage, type FormeSection, type ModeleAtelier, type Occurrence, type OccurrenceQuelconque, type SectionStructure } from "@parcours/atelier-model";
import { champsOrigine, choixChamp, DEG, ecrireNombre, ecrireOrigine, enMm, fmt, L, libelleDe, nombreChamp, optionDe, optionsObjets, PT, SAISIE, texteChamp, type Avertissement, type Brouillon, type Champ, type ChampSimple, type Ecriture, type Ligne, type Modification, type Morceau, type Section } from "./modele";

export const MATERIAUX = [["acier", "Acier"], ["beton", "Béton"], ["bois", "Bois"], ["autre", "Autre (déclaré)"]] as const;
export const ROLES = [["poutre", "Poutre"], ["longrine", "Longrine"], ["contreventement", "Contreventement"], ["tirant", "Tirant"], ["lisse", "Lisse"], ["panne", "Panne"], ["chevron", "Chevron"], ["diagonale", "Diagonale"]] as const;
export const TYPES_ASSEMBLAGE = [["platine-about", "Platine d'about"], ["platine-pied", "Platine de pied"], ["gousset", "Gousset"], ["cornieres", "Cornières"], ["eclisse", "Éclisse"]] as const;
export const TYPES_SOUDURE = [["angle", "Soudure d'angle"], ["bout-a-bout", "Bout à bout"], ["bouchon", "Bouchon"]] as const;
export const FORMES_ARMATURE = [["droite", "Barre droite"], ["cadre", "Cadre"], ["etrier", "Étrier"], ["epingle", "Épingle"], ["u", "U"]] as const;
const FORMES = FORMES_SECTION.map((f) => [f, LIBELLES_FORME[f]] as const);
const SANS_MASSE = "non évaluée (aucune densité sourcée)";

// --- Morceaux communs aux familles ----------------------------------------------------------------------------------

export const donnee = (t: string | null | undefined, sinon: string): Morceau => (t ? { donnee: t } : sinon);
export const lireAxe = (p: { a: { x: number; y: number }; b: { x: number; y: number }; za: number; zb: number }): Brouillon => ({
  "axe.ax": ecrireNombre(p.a.x), "axe.ay": ecrireNombre(p.a.y), "axe.za": ecrireNombre(p.za),
  "axe.bx": ecrireNombre(p.b.x), "axe.by": ecrireNombre(p.b.y), "axe.zb": ecrireNombre(p.zb),
});
export function sectionAxe(o: { params: { za: number; zb: number } }, longueur: number): Section {
  const { za, zb } = o.params;
  return {
    id: "axe", titre: "Axe et altitudes", icone: "studio-line",
    resume: [`${fmt(longueur, 2)} m`, Math.abs(za - zb) > 1e-9 ? "incliné" : "horizontal", `altitude ${fmt(za, 2)} m`],
    champs: [
      nombreChamp("axe.ax", "Début : x", "m"), nombreChamp("axe.ay", "Début : y", "m"), nombreChamp("axe.za", "Début : altitude", "m", "Depuis le niveau."),
      nombreChamp("axe.bx", "Fin : x", "m"), nombreChamp("axe.by", "Fin : y", "m"), nombreChamp("axe.zb", "Fin : altitude", "m", "Depuis le niveau."),
      nombreChamp("rotation", "Rotation de la section", "°"),
    ],
  };
}
export function ecrireAxe(e: Ecriture, p: { a: { x: number; y: number }; b: { x: number; y: number }; za: number; zb: number; rotation: { value: number } }): void {
  const n = (cle: string, original: number) => e.nombre(cle, { original, longueur: true, exige: true }) ?? 0;
  e.groupe("a", ["axe.ax", "axe.ay"], () => PT(n("axe.ax", p.a.x), n("axe.ay", p.a.y)));
  e.groupe("b", ["axe.bx", "axe.by"], () => PT(n("axe.bx", p.b.x), n("axe.by", p.b.y)));
  e.groupe("za", ["axe.za"], () => n("axe.za", p.za));
  e.groupe("zb", ["axe.zb"], () => n("axe.zb", p.zb));
  e.groupe("rotation", ["rotation"], () => DEG(e.nombre("rotation", { original: p.rotation.value, exige: true }) ?? 0));
}
/** Sommets d'un contour ou d'un tracé, en mètres. */
export const lirePoints = (pts: readonly { x: number; y: number }[]): Ligne[] => pts.map((q, i) => ({ _id: String(i), x: ecrireNombre(q.x), y: ecrireNombre(q.y) }));
export const champPoints = (cle: string, min: number): Champ => ({ cle, libelle: "Sommets", genre: "liste", ligne: "Sommet", colonnes: [nombreChamp("x", "x", "m"), nombreChamp("y", "y", "m")], nouvelle: () => ({ x: "", y: "" }), min, max: 500, ajouter: "Ajouter un sommet" });
export const ecrirePoints = (e: Ecriture, cle: string, pts: readonly { x: number; y: number }[]) => e.liste(cle).map((l) => PT(e.cellule(cle, l, "x", { original: (i) => pts[i]?.x, longueur: true, exige: true }) ?? 0, e.cellule(cle, l, "y", { original: (i) => pts[i]?.y, longueur: true, exige: true }) ?? 0));
export const resumePoints = (b: Brouillon, cle: string): string => `${(b[cle] as readonly Ligne[]).length} sommets`;

const MATERIAU: Champ[] = [choixChamp("materiau", "Matériau", MATERIAUX), texteChamp("materiauNom", "Nuance ou classe", 80, "Nom déclaré, sans propriété déduite."), { cle: "prefabrique", libelle: "Élément préfabriqué", genre: "case" }];
const sectionMateriau = (b: Brouillon): Section => ({ id: "materiau", titre: "Matériau", icone: "studio-appearance", resume: [libelleDe(MATERIAUX, b["materiau"]), donnee(String(b["materiauNom"]).trim(), "nuance non évaluée"), ...(b["prefabrique"] ? ["préfabriqué"] : [])], champs: MATERIAU });
function ecrireMateriau(e: Ecriture): void {
  e.groupe("materiau", ["materiau"], () => e.brut("materiau"));
  e.groupe("materiauNom", ["materiauNom"], () => e.texte("materiauNom"));
  e.groupe("prefabrique", ["prefabrique"], () => e.case("prefabrique"));
}
export const texteNomme = (b: Brouillon, cle: string): Morceau => donnee(String(b[cle] ?? "").trim(), "sans nom");
export const position3 = (p: { position: { x: number; y: number }; z: number }): Brouillon => ({ "pos.x": ecrireNombre(p.position.x), "pos.y": ecrireNombre(p.position.y), "pos.z": ecrireNombre(p.z) });
export const champsPosition = (): ChampSimple[] => [nombreChamp("pos.x", "x", "m"), nombreChamp("pos.y", "y", "m"), nombreChamp("pos.z", "Altitude", "m", "Depuis le niveau.")];
export const resumePosition = (b: Brouillon): string => `x ${String(b["pos.x"]) || "?"} · y ${String(b["pos.y"]) || "?"} · altitude ${String(b["pos.z"]) || "?"} m`;
export function ecrirePosition(e: Ecriture, p: { position: { x: number; y: number }; z: number }): void {
  const n = (cle: string, original: number) => e.nombre(cle, { original, longueur: true, exige: true }) ?? 0;
  e.groupe("position", ["pos.x", "pos.y"], () => PT(n("pos.x", p.position.x), n("pos.y", p.position.y)));
  e.groupe("z", ["pos.z"], () => n("pos.z", p.z));
}
export const lirePlatine = (p: { largeur: { value: number }; hauteur: { value: number }; epaisseur: { value: number } } | null): Brouillon => ({ "platine.largeur": enMm(p?.largeur), "platine.hauteur": enMm(p?.hauteur), "platine.epaisseur": enMm(p?.epaisseur) });
export const CHAMPS_PLATINE: Champ[] = [nombreChamp("platine.largeur", "Largeur", "mm"), nombreChamp("platine.hauteur", "Hauteur", "mm"), nombreChamp("platine.epaisseur", "Épaisseur", "mm")];
export function ecrirePlatine(e: Ecriture, p: { largeur: { value: number }; hauteur: { value: number }; epaisseur: { value: number } } | null) {
  const n = (k: "largeur" | "hauteur" | "epaisseur") => L(e.nombre(`platine.${k}`, { original: p?.[k].value ?? null, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0);
  return { largeur: n("largeur"), hauteur: n("hauteur"), epaisseur: n("epaisseur") };
}
export const resumePlatine = (b: Brouillon): string => `${["largeur", "hauteur", "epaisseur"].map((k) => String(b[`platine.${k}`]) || "?").join(" × ")} mm`;

const ELEMENTS = ["poutre", "poteau", "plaque"];
const BETON = ["poutre", "poteau", "plaque", "dalle"];
const tous = (etat: ModeleAtelier) => Object.values(etat.objets) as OccurrenceQuelconque[];

/** Objets de structure qui gardent leur place quand un élément change : assemblages, soudures, armatures, coulages. */
export function avertirLies(etat: ModeleAtelier, id: string, beton: boolean): Avertissement[] {
  const fixes: Avertissement["liens"] = [], coulages: Avertissement["liens"] = [];
  for (const x of tous(etat)) {
    if (x.classe === "assemblage-structurel" && x.params.elements.includes(id)) fixes.push({ icone: "studio-constraint", objetId: x.id });
    else if (x.classe === "assemblage-bois" && (x.params.a === id || x.params.b === id)) fixes.push({ icone: "studio-constraint", objetId: x.id });
    else if (x.classe === "soudure" && (x.params.a === id || x.params.b === id)) fixes.push({ icone: "studio-line", objetId: x.id });
    else if (x.classe === "armature" && x.params.hoteId === id) fixes.push({ icone: "studio-line", objetId: x.id });
    else if (x.classe === "reservation" && x.params.hoteId === id) fixes.push({ icone: "studio-rectangle", objetId: x.id });
    else if (x.classe === "annotation-fabrication" && x.params.objetId === id) fixes.push({ icone: "studio-text", objetId: x.id });
    else if (x.classe === "coulage" && x.params.elements.includes(id)) coulages.push({ icone: "studio-component", objetId: x.id });
  }
  const liens = [...fixes, ...coulages];
  if (!liens.length) return [];
  const texte = [
    fixes.length ? "Les assemblages, soudures, armatures, réservations et annotations liés gardent leur place et leurs dimensions." : "",
    coulages.length ? (beton ? "Le volume du coulage est recalculé." : "Un coulage n'accepte que du béton déclaré : retirez-en cet élément avant de modifier le coulage.") : "",
  ].filter(Boolean).join(" ");
  return [{ titre: liens.length === 1 ? "1 objet lié à vérifier" : `${liens.length} objets liés à vérifier`, texte, liens }];
}

// --- Section de structure -------------------------------------------------------------------------------------------

export const lireSection = (s: SectionStructure): Brouillon => ({
  "section.origine": s.profil?.catalogueId ?? SAISIE, "section.designation": s.profil?.designation ?? "", "section.forme": s.forme,
  "section.largeur": enMm(s.largeur), "section.hauteur": enMm(s.hauteur), "section.epaisseur": enMm(s.epaisseur), "section.epaisseurAile": enMm(s.epaisseurAile),
});
const sectionSection = (b: Brouillon, etat: ModeleAtelier): Section => {
  const forme = b["section.forme"] as FormeSection, saisie = b["section.origine"] === SAISIE;
  const v = (k: string) => String(b[`section.${k}`]) || "?";
  return {
    id: "section", titre: "Section", icone: "studio-structure",
    resume: saisie ? [LIBELLES_FORME[forme], forme === "cercle" ? `Ø ${v("largeur")} mm` : `${v("largeur")} × ${v("hauteur")} mm`] : [donnee(String(b["section.designation"]), "désignation à choisir")],
    champs: [
      ...champsOrigine("section", b, etat, "structure"),
      ...(saisie ? [
        choixChamp("section.forme", "Forme", FORMES),
        nombreChamp("section.largeur", forme === "cercle" ? "Diamètre" : "Largeur", "mm"),
        ...(forme === "cercle" ? [] : [nombreChamp("section.hauteur", "Hauteur", "mm")]),
        ...(AVEC_EPAISSEUR.includes(forme) ? [nombreChamp("section.epaisseur", "Épaisseur d'âme ou de paroi", "mm")] : []),
        ...(AVEC_AILE.includes(forme) ? [nombreChamp("section.epaisseurAile", "Épaisseur d'aile", "mm")] : []),
      ] : []),
    ],
  };
};
export function ecrireSection(e: Ecriture, s: SectionStructure): void {
  e.groupe("section", ["section"], () => {
    const catalogue = ecrireOrigine(e, "section");
    if (catalogue) return catalogue;
    const forme = e.brut("section.forme") as FormeSection;
    const n = (k: "largeur" | "hauteur" | "epaisseur" | "epaisseurAile") => e.nombre(`section.${k}`, { original: s[k]?.value ?? null, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0;
    const largeur = n("largeur"), hauteur = forme === "cercle" ? largeur : n("hauteur");
    const epaisseur = AVEC_EPAISSEUR.includes(forme) ? n("epaisseur") : null, aile = AVEC_AILE.includes(forme) ? n("epaisseurAile") : null;
    if (epaisseur && epaisseur * 2 >= Math.min(largeur, hauteur)) e.refuser("section.epaisseur", "Trop épais pour les dimensions de la section.");
    return { forme, largeur: L(largeur), hauteur: L(hauteur), ...(epaisseur ? { epaisseur: L(epaisseur) } : {}), ...(aile ? { epaisseurAile: L(aile) } : {}) };
  });
}
/** Une section de catalogue remplacée par des dimensions saisies perd sa source et sa masse linéique : dit avant d'appliquer. */
export const avertirCatalogue = (perdu: boolean, b: Brouillon, texte: string): Avertissement[] => (perdu && b["section.origine"] === SAISIE ? [{ titre: "La section quitte son catalogue", texte, liens: [] }] : []);

// --- Classes --------------------------------------------------------------------------------------------------------

const poutre: Modification<Occurrence<"poutre">> = {
  commande: "poutre.modifier", attribut: "data-fiche-poutre",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", role: p.role, ...lireAxe(p), rotation: ecrireNombre(p.rotation.value), ...lireSection(p.section), materiau: p.materiau, materiauNom: p.materiauNom ?? "", prefabrique: p.prefabrique }),
  sections: (b, o, etat) => [
    { id: "nom", titre: "Nom et rôle", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(ROLES, b["role"])], champs: [texteChamp("nom", "Nom"), choixChamp("role", "Rôle", ROLES)] },
    sectionAxe(o, longueurPoutre(o.params)),
    sectionSection(b, etat),
    sectionMateriau(b),
  ],
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom"));
    e.groupe("role", ["role"], () => e.brut("role"));
    ecrireAxe(e, p);
    ecrireSection(e, p.section);
    ecrireMateriau(e);
  },
  avertissements: (change, o, etat, b) => [
    ...(change("section") ? avertirCatalogue(!!o.params.section.profil, b, "Sa source et sa masse linéique ne s'appliquent plus : la masse devient non évaluée.") : []),
    ...(change("axe", "rotation", "section", "materiau") ? avertirLies(etat, o.id, b["materiau"] === "beton") : []),
    ...(o.params.trameId && etat.objets[o.params.trameId] && change("axe") ? [{ titre: "Cette poutre vient d'une trame", texte: "La trame ne bouge pas, et une nouvelle génération peut recréer une poutre à l'ancienne place.", liens: [{ icone: "studio-structure" as const, objetId: o.params.trameId }] }] : []),
  ],
  resultats: (o, etat) => {
    const s = o.params.section, l = longueurPoutre(o.params);
    const coulage = tous(etat).find((c): c is Occurrence<"coulage"> => c.classe === "coulage" && c.params.elements.includes(o.id));
    const trame = o.params.trameId ? etat.objets[o.params.trameId] : undefined;
    return [
      ...(s.profil ? [{ libelle: "Source du profil", valeur: s.profil.source, selon: ["section"], attribut: "data-poutre-source", donnee: true }] : []),
      { libelle: "Longueur", valeur: `${fmt(l)} m`, selon: ["axe"], attribut: "data-poutre-longueur" },
      { libelle: "Volume", valeur: `${fmt(aireSection(s) * l)} m³`, selon: ["axe", "section"] },
      { libelle: "Masse", valeur: s.masseLineique === null ? "non évaluée (aucune masse linéique sourcée)" : `${fmt(s.masseLineique * l, 1)} kg`, selon: ["axe", "section"], attribut: "data-poutre-masse" },
      ...(trame?.classe === "trame" ? [{ libelle: "Trame", valeur: trame.params.nom, selon: [], donnee: true }] : []),
      ...(coulage ? [{ libelle: "Coulage", valeur: coulage.params.nom, selon: [], donnee: true }] : []),
    ];
  },
};

const plaque: Modification<Occurrence<"plaque">> = {
  commande: "plaque.modifier", attribut: "data-fiche-plaque",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", epaisseur: enMm(p.epaisseur), z: ecrireNombre(p.z), contour: lirePoints(p.contour), materiau: p.materiau, materiauNom: p.materiauNom ?? "", prefabrique: p.prefabrique }),
  sections: (b, o) => [
    { id: "nom", titre: "Nom", icone: "studio-text", resume: [texteNomme(b, "nom")], champs: [texteChamp("nom", "Nom")] },
    { id: "epaisseur", titre: "Épaisseur et base", icone: "studio-flatten", resume: [`${String(b["epaisseur"]) || "?"} mm`, `base ${String(b["z"]) || "?"} m`], champs: [nombreChamp("epaisseur", "Épaisseur", "mm"), nombreChamp("z", "Base", "m", "Depuis le niveau.")] },
    { id: "contour", titre: "Contour", icone: "studio-polyline", resume: [resumePoints(b, "contour"), ...(o.params.trous?.length ? [o.params.trous.length === 1 ? "1 trou conservé" : `${o.params.trous.length} trous conservés`] : [])], champs: [champPoints("contour", 3)] },
    sectionMateriau(b),
  ],
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom"));
    e.groupe("epaisseur", ["epaisseur"], () => L(e.nombre("epaisseur", { original: p.epaisseur.value, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0));
    e.groupe("z", ["z"], () => e.nombre("z", { original: p.z, longueur: true, exige: true }));
    e.groupe("contour", ["contour"], () => ecrirePoints(e, "contour", p.contour));
    ecrireMateriau(e);
  },
  avertissements: (change, o, etat, b) => (change("epaisseur", "z", "contour", "materiau") ? avertirLies(etat, o.id, b["materiau"] === "beton") : []),
  resultats: (o, etat) => {
    const m = maillageObjet(etat, o);
    return [...(m ? [{ libelle: "Volume", valeur: `${fmt(volumeMaillage(m))} m³`, selon: ["epaisseur", "contour"] }] : []), { libelle: "Masse", valeur: SANS_MASSE, selon: [] }];
  },
};

const AXES = [nombreChamp("position", "Position", "m")];
const champAxes = (cle: string, ligne: string, ajouter: string): Champ => ({ cle, libelle: ligne, genre: "liste", ligne, colonnes: [{ cle: "nom", libelle: "Nom", genre: "texte", max: 20 }, ...AXES], nouvelle: () => ({ nom: "", position: "" }), min: 1, max: 200, ajouter });
const resumeAxes = (b: Brouillon, cle: string): Morceau => ({ donnee: (b[cle] as readonly Ligne[]).map((l) => l["nom"] || "?").join(", ") });
const trame: Modification<Occurrence<"trame">> = {
  commande: "trame.modifier", attribut: "data-modifier-trame",
  lire: ({ params: p }) => {
    const axes = (l: readonly { nom: string; position: number }[]) => l.map((x, i) => ({ _id: String(i), nom: x.nom, position: ecrireNombre(x.position) }));
    return { nom: p.nom, "origine.x": ecrireNombre(p.origine.x), "origine.y": ecrireNombre(p.origine.y), angle: ecrireNombre(p.angle.value), files: axes(p.files), rangs: axes(p.rangs) };
  },
  sections: (b) => [
    { id: "nom", titre: "Nom", icone: "studio-text", resume: [texteNomme(b, "nom")], champs: [texteChamp("nom", "Nom")] },
    { id: "origine", titre: "Origine et orientation", icone: "studio-angular-dimension", resume: [`x ${String(b["origine.x"]) || "?"} · y ${String(b["origine.y"]) || "?"} m`, `${String(b["angle"]) || "?"}°`], champs: [nombreChamp("origine.x", "Origine : x", "m"), nombreChamp("origine.y", "Origine : y", "m"), nombreChamp("angle", "Orientation", "°")] },
    { id: "files", titre: "Files", icone: "studio-line", resume: [resumeAxes(b, "files")], champs: [champAxes("files", "Axe de file", "Ajouter une file")] },
    { id: "rangs", titre: "Rangs", icone: "studio-line", resume: [resumeAxes(b, "rangs")], champs: [champAxes("rangs", "Axe de rang", "Ajouter un rang")] },
  ],
  ecrire: (e, { params: p }) => {
    const n = (cle: string, original: number) => e.nombre(cle, { original, longueur: cle !== "angle", exige: true }) ?? 0;
    e.groupe("nom", ["nom"], () => e.texte("nom", "Une trame porte un nom."));
    e.groupe("origine", ["origine"], () => PT(n("origine.x", p.origine.x), n("origine.y", p.origine.y)));
    e.groupe("angle", ["angle"], () => DEG(n("angle", p.angle.value)));
    for (const cle of ["files", "rangs"] as const) e.groupe(cle, [cle], () => {
      const vus = new Set<string>();
      return e.liste(cle).map((l) => {
        const nom = (l["nom"] ?? "").trim();
        if (!nom) e.refuser(`${cle}.${l["_id"]}.nom`, "Un axe porte un nom.");
        else if (vus.has(nom)) e.refuser(`${cle}.${l["_id"]}.nom`, "Ce nom est déjà pris.");
        vus.add(nom);
        return { nom, position: e.cellule(cle, l, "position", { original: (i) => p[cle][i]?.position, longueur: true, exige: true }) ?? 0 };
      });
    });
  },
  avertissements: (change, o, etat) => {
    if (!change("origine", "angle", "files", "rangs")) return [];
    const n = tous(etat).filter((x) => (x.classe === "poutre" && x.params.trameId === o.id) || (x.classe === "poteau" && x.proprietes["trame"]?.valeur === o.id)).length;
    return n ? [{ titre: n === 1 ? "1 élément déjà généré ne bouge pas" : `${n} éléments déjà générés ne bougent pas`, texte: "Les poteaux et poutres créés depuis cette trame gardent leur place. Une nouvelle génération ajoute ce qui manque aux nouvelles intersections.", liens: [] }] : [];
  },
  resultats: (o) => [{ libelle: "Intersections", valeur: fmt(o.params.files.length * o.params.rangs.length), selon: ["files", "rangs"] }],
};

const assemblageStructurel: Modification<Occurrence<"assemblage-structurel">> = {
  commande: "assemblageStructurel.modifier", attribut: "data-fiche-assemblage-structurel",
  lire: ({ params: p }) => ({
    nom: p.nom ?? "", type: p.type, elements: p.elements, ...position3(p), angle: ecrireNombre(p.angle.value), ...lirePlatine(p.platine), "boulons.actif": !!p.boulons,
    "boulons.rangees": ecrireNombre(p.boulons?.rangees), "boulons.parRangee": ecrireNombre(p.boulons?.parRangee), "boulons.diametre": enMm(p.boulons?.diametre), "boulons.entraxe": enMm(p.boulons?.entraxe), "boulons.longueur": enMm(p.boulons?.longueur),
  }),
  sections: (b, o, etat) => {
    const elements = b["elements"] as readonly string[];
    const options = optionsObjets(etat, o.niveauId, (x) => ELEMENTS.includes(x.classe), elements);
    return [
      { id: "nom", titre: "Nom et type", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(TYPES_ASSEMBLAGE, b["type"])], champs: [texteChamp("nom", "Nom"), choixChamp("type", "Type", TYPES_ASSEMBLAGE)] },
      { id: "elements", titre: "Éléments reliés", icone: "studio-component", resume: elements.length ? elements.map((x) => optionDe(options, x)) : ["aucun"], champs: [{ cle: "elements", libelle: "Éléments", genre: "objets", options, max: 4, ajouter: "Ajouter un élément" }] },
      { id: "position", titre: "Position", icone: "studio-polyline", resume: [resumePosition(b)], champs: [...champsPosition(), nombreChamp("angle", "Orientation", "°")] },
      { id: "platine", titre: "Platine", icone: "studio-rectangle", resume: [resumePlatine(b)], champs: CHAMPS_PLATINE },
      { id: "boulons", titre: "Boulons", icone: "studio-circle", resume: b["boulons.actif"] ? [`${String(b["boulons.rangees"]) || "?"} × ${String(b["boulons.parRangee"]) || "?"}`, `Ø ${String(b["boulons.diametre"]) || "?"} mm`] : ["aucun"], champs: [
        { cle: "boulons.actif", libelle: "Assemblage boulonné", genre: "case" },
        ...(b["boulons.actif"] ? [nombreChamp("boulons.rangees", "Rangées"), nombreChamp("boulons.parRangee", "Boulons par rangée"), nombreChamp("boulons.diametre", "Diamètre", "mm"), nombreChamp("boulons.entraxe", "Entraxe", "mm"), nombreChamp("boulons.longueur", "Longueur", "mm")] : []),
      ] },
    ];
  },
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom"));
    e.groupe("type", ["type"], () => e.brut("type"));
    e.groupe("elements", ["elements"], () => { if (!e.objets("elements").length) e.refuser("elements", "Un assemblage relie au moins un élément."); return e.objets("elements"); });
    ecrirePosition(e, p);
    e.groupe("angle", ["angle"], () => DEG(e.nombre("angle", { original: p.angle.value, exige: true }) ?? 0));
    e.groupe("platine", ["platine"], () => ecrirePlatine(e, p.platine));
    e.groupe("boulons", ["boulons"], () => {
      if (!e.case("boulons.actif")) return null;
      const entier = (k: "rangees" | "parRangee") => e.nombre(`boulons.${k}`, { original: p.boulons?.[k] ?? null, exige: true, entier: true, min: 1, max: 20 });
      const mm = (k: "diametre" | "entraxe" | "longueur") => e.nombre(`boulons.${k}`, { original: p.boulons?.[k].value ?? null, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0;
      const diametre = mm("diametre"), entraxe = mm("entraxe");
      if (diametre > 0 && entraxe > 0 && entraxe <= diametre) e.refuser("boulons.entraxe", "L'entraxe doit dépasser le diamètre.");
      return { rangees: entier("rangees"), parRangee: entier("parRangee"), diametre: L(diametre), entraxe: L(entraxe), longueur: L(mm("longueur")) };
    });
  },
  resultats: (o) => [
    { libelle: "Boulons", valeur: o.params.boulons ? fmt(o.params.boulons.rangees * o.params.boulons.parRangee) : "aucun", selon: ["boulons"], attribut: "data-assemblage-structurel-boulons" },
    { libelle: "Résistance", valeur: "non évaluée (géométrie seulement)", selon: [] },
  ],
};

const soudure: Modification<Occurrence<"soudure">> = {
  commande: "soudure.modifier", attribut: "data-fiche-soudure",
  lire: ({ params: p }) => ({ type: p.type, intermittente: p.intermittente, a: p.a, b: p.b, gorge: enMm(p.gorge), longueur: ecrireNombre(p.longueur.value), ...position3(p) }),
  sections: (b, o, etat) => {
    const options = optionsObjets(etat, o.niveauId, (x) => ELEMENTS.includes(x.classe), [o.params.a, o.params.b]);
    return [
      { id: "type", titre: "Type", icone: "studio-text", resume: [libelleDe(TYPES_SOUDURE, b["type"]), ...(b["intermittente"] ? ["intermittente"] : [])], champs: [choixChamp("type", "Type", TYPES_SOUDURE), { cle: "intermittente", libelle: "Soudure intermittente", genre: "case" }] },
      { id: "elements", titre: "Éléments soudés", icone: "studio-component", resume: [optionDe(options, String(b["a"])), optionDe(options, String(b["b"]))], champs: [{ cle: "a", libelle: "Premier élément", genre: "choix", options }, { cle: "b", libelle: "Second élément", genre: "choix", options }] },
      { id: "cordon", titre: "Cordon", icone: "studio-line", resume: [`gorge ${String(b["gorge"]) || "?"} mm`, `${String(b["longueur"]) || "?"} m`], champs: [nombreChamp("gorge", "Gorge", "mm"), nombreChamp("longueur", "Longueur", "m")] },
      { id: "position", titre: "Position", icone: "studio-polyline", resume: [resumePosition(b)], champs: champsPosition() },
    ];
  },
  ecrire: (e, { params: p }) => {
    e.groupe("type", ["type"], () => e.brut("type"));
    e.groupe("intermittente", ["intermittente"], () => e.case("intermittente"));
    if (e.change("a", "b") && e.brut("a") === e.brut("b")) e.refuser(e.change("b") ? "b" : "a", "Une soudure relie deux éléments différents.");
    else for (const k of ["a", "b"] as const) e.groupe(k, [k], () => e.brut(k));
    e.groupe("gorge", ["gorge"], () => L(e.nombre("gorge", { original: p.gorge.value, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0));
    e.groupe("longueur", ["longueur"], () => L(e.nombre("longueur", { original: p.longueur.value, longueur: true, exige: true, positif: true }) ?? 0));
    ecrirePosition(e, p);
  },
};

const armature: Modification<Occurrence<"armature">> = {
  commande: "armature.modifier", attribut: "data-fiche-armature",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", hoteId: p.hoteId ?? "", forme: p.forme, diametre: enMm(p.diametre), nuance: p.nuance ?? "", nombre: ecrireNombre(p.nombre), espacement: enMm(p.espacement), points: lirePoints(p.points), z: ecrireNombre(p.z) }),
  sections: (b, o, etat) => {
    const options = optionsObjets(etat, o.niveauId, (x) => BETON.includes(x.classe), o.params.hoteId ? [o.params.hoteId] : []);
    return [
      { id: "nom", titre: "Nom et hôte", icone: "studio-text", resume: [texteNomme(b, "nom"), b["hoteId"] ? optionDe(options, String(b["hoteId"])) : "sans hôte"], champs: [texteChamp("nom", "Nom"), { cle: "hoteId", libelle: "Élément qui la contient", genre: "choix", options: [{ valeur: "", libelle: "Aucun" }, ...options] }] },
      { id: "barre", titre: "Barre", icone: "studio-circle", resume: [libelleDe(FORMES_ARMATURE, b["forme"]), `Ø ${String(b["diametre"]) || "?"} mm`, donnee(String(b["nuance"]).trim(), "nuance non évaluée")], champs: [choixChamp("forme", "Forme", FORMES_ARMATURE), nombreChamp("diametre", "Diamètre", "mm"), texteChamp("nuance", "Nuance", 80, "Nom déclaré, sans propriété déduite.")] },
      { id: "repartition", titre: "Répartition", icone: "studio-structure", resume: [`${String(b["nombre"]) || "?"} × Ø ${String(b["diametre"]) || "?"} mm`, b["espacement"] ? `espacement ${String(b["espacement"])} mm` : "sans espacement"], champs: [nombreChamp("nombre", "Nombre de barres"), nombreChamp("espacement", "Espacement", "mm")] },
      { id: "trace", titre: "Tracé", icone: "studio-polyline", resume: [resumePoints(b, "points"), `altitude ${String(b["z"]) || "?"} m`], champs: [nombreChamp("z", "Altitude", "m", "Depuis le niveau."), champPoints("points", 2)] },
    ];
  },
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom"));
    e.groupe("hoteId", ["hoteId"], () => e.brut("hoteId") || null);
    e.groupe("forme", ["forme"], () => e.brut("forme"));
    if (e.change("forme", "points") && ["cadre", "etrier"].includes(e.brut("forme")) && e.liste("points").length < 3) e.refuser("forme", "Un cadre ou un étrier compte au moins trois sommets.");
    e.groupe("diametre", ["diametre"], () => L(e.nombre("diametre", { original: p.diametre.value, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0));
    e.groupe("nuance", ["nuance"], () => e.texte("nuance"));
    const n = e.nombre("nombre", { original: p.nombre, exige: true, entier: true, min: 1, max: 400 });
    const esp = e.nombre("espacement", { original: p.espacement?.value ?? null, echelle: 1000, longueur: true, positif: true });
    if (n !== null && n > 1 && !e.brut("espacement").trim()) e.refuser("espacement", "Plusieurs barres : l'espacement est nécessaire.");
    e.groupe("nombre", ["nombre"], () => n);
    e.groupe("espacement", ["espacement"], () => (esp === null ? null : L(esp)));
    e.groupe("points", ["points"], () => ecrirePoints(e, "points", p.points));
    e.groupe("z", ["z"], () => e.nombre("z", { original: p.z, longueur: true, exige: true }));
  },
  resultats: (o) => {
    const l = longueurBarre(o.params);
    return [
      { libelle: "Longueur d'une barre", valeur: `${fmt(l)} m`, selon: ["points", "forme"] },
      { libelle: "Longueur totale", valeur: `${fmt(l * o.params.nombre)} m`, selon: ["points", "forme", "nombre"], attribut: "data-armature-longueur" },
      { libelle: "Masse", valeur: SANS_MASSE, selon: [] },
    ];
  },
};

const coulage: Modification<Occurrence<"coulage">> = {
  commande: "coulage.modifier", attribut: "data-fiche-coulage",
  lire: ({ params: p }) => ({ nom: p.nom, numero: p.numero ?? "", prefabrique: p.prefabrique, elements: p.elements }),
  sections: (b, _o, etat) => {
    const elements = b["elements"] as readonly string[];
    const options = optionsObjets(etat, null, (x) => BETON.includes(x.classe) && estBetonDeclare(x), elements);
    return [
      { id: "nom", titre: "Nom et numéro", icone: "studio-text", resume: [texteNomme(b, "nom"), donnee(String(b["numero"]).trim(), "sans numéro"), ...(b["prefabrique"] ? ["lot préfabriqué"] : [])], champs: [texteChamp("nom", "Nom"), texteChamp("numero", "Numéro", 40), { cle: "prefabrique", libelle: "Lot préfabriqué", genre: "case" }] },
      { id: "elements", titre: "Éléments", icone: "studio-component", resume: elements.length ? elements.map((x) => optionDe(options, x)) : ["aucun"], champs: [{ cle: "elements", libelle: "Éléments en béton déclaré", genre: "objets", options, max: 500, ajouter: "Ajouter un élément" }] },
    ];
  },
  ecrire: (e, o) => {
    e.groupe("nom", ["nom"], () => e.texte("nom", "Un coulage porte un nom."));
    e.groupe("numero", ["numero"], () => e.texte("numero"));
    e.groupe("prefabrique", ["prefabrique"], () => e.case("prefabrique"));
    // Affecter, et non modifier : un élément pris à un autre coulage le quitte.
    if (e.change("elements")) e.autres.push({ type: "coulage.affecter", params: { id: o.id, elements: [...e.objets("elements")] } });
  },
  avertissements: (change, o, etat, b) => {
    if (!change("elements")) return [];
    const pris = tous(etat).filter((c) => c.classe === "coulage" && c.id !== o.id && c.params.elements.some((x) => (b["elements"] as readonly string[]).includes(x)));
    return pris.length ? [{ titre: "Des éléments changent de coulage", texte: "Ils quittent le coulage où ils étaient.", liens: pris.map((c) => ({ icone: "studio-component" as const, objetId: c.id })) }] : [];
  },
  resultats: (o, etat) => [{ libelle: "Volume des éléments", valeur: `${fmt(o.params.elements.reduce((s, id) => { const x = etat.objets[id], m = x ? maillageObjet(etat, x) : null; return s + (m ? volumeMaillage(m) : 0); }, 0))} m³`, selon: ["elements"], attribut: "data-coulage-volume" }],
};
export const MODIFICATIONS_STRUCTURE = { poutre, plaque, trame, "assemblage-structurel": assemblageStructurel, soudure, armature, coulage };
