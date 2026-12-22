/** Modifier un objet de bois posé (O62) : pièce, ossature, panneau CLT, assemblage. */
import { longueurElementBois, volumePanneauClt, type ModeleAtelier, type Occurrence, type OccurrenceQuelconque, type SectionBois } from "@parcours/atelier-model";
import { champsOrigine, choixChamp, ecrireNombre, ecrireOrigine, enMm, fmt, L, libelleDe, nombreChamp, optionDe, optionsObjets, PT, SAISIE, texteChamp, type Brouillon, type Champ, type Ecriture, type Ligne, type Modification, type Section } from "./modele";
import { avertirCatalogue, avertirLies, champPoints, CHAMPS_PLATINE, champsPosition, donnee, ecrireAxe, ecrirePlatine, ecrirePoints, ecrirePosition, lireAxe, lirePlatine, lirePoints, position3, resumePlatine, resumePoints, resumePosition, sectionAxe, texteNomme } from "./structure";

export const ROLES_BOIS = [["montant", "Montant"], ["lisse", "Lisse"], ["sabliere", "Sablière"], ["traverse", "Traverse"], ["linteau", "Linteau"], ["appui", "Appui"], ["poteau", "Poteau"], ["poutre", "Poutre"], ["solive", "Solive"], ["entretoise", "Entretoise"], ["panne", "Panne"], ["chevron", "Chevron"], ["faitiere", "Faîtière"], ["diagonale", "Diagonale"], ["autre", "Autre"]] as const;
export const TYPES_ASSEMBLAGE_BOIS = [["tenon-mortaise", "Tenon-mortaise (bois–bois)"], ["mi-bois", "Mi-bois (bois–bois)"], ["embrevement", "Embrèvement (bois–bois)"], ["queue-d-aronde", "Queue d'aronde (bois–bois)"], ["enture", "Enture (bois–bois)"], ["equerre", "Équerre (bois–métal)"], ["sabot", "Sabot (bois–métal)"], ["plaque", "Plaque (bois–métal)"], ["ferrure", "Ferrure (bois–métal)"], ["boulon-broche", "Boulon ou broche (bois–métal)"], ["vis", "Vis (bois–métal)"]] as const;
/** Assemblages taillés dans le bois : ils ne portent pas de platine. */
export const BOIS_BOIS: readonly string[] = ["tenon-mortaise", "mi-bois", "embrevement", "queue-d-aronde", "enture"];
const PIECES = ["element-bois", "panneau-clt", "poteau", "poutre"];
const SANS_MASSE = "non évaluée (aucune densité sourcée)";
const tous = (etat: ModeleAtelier) => Object.values(etat.objets) as OccurrenceQuelconque[];

/** Section de bois sous un préfixe (`section`, `montant`, `lisse`). */
const lireSectionBois = (x: string, s: SectionBois | null): Brouillon => ({ [`${x}.origine`]: s?.profil?.catalogueId ?? SAISIE, [`${x}.designation`]: s?.profil?.designation ?? "", [`${x}.largeur`]: enMm(s?.largeur), [`${x}.hauteur`]: enMm(s?.hauteur), [`${x}.essence`]: s?.essence ?? "", [`${x}.classe`]: s?.classe ?? "" });
const champsSectionBois = (x: string, b: Brouillon, etat: ModeleAtelier): Champ[] => [
  ...champsOrigine(x, b, etat, "timber"),
  ...(b[`${x}.origine`] === SAISIE ? [nombreChamp(`${x}.largeur`, "Largeur", "mm"), nombreChamp(`${x}.hauteur`, "Hauteur", "mm"), texteChamp(`${x}.essence`, "Essence", 60, "Nom déclaré, sans propriété déduite."), texteChamp(`${x}.classe`, "Classe de résistance", 40)] : []),
];
const resumeSectionBois = (x: string, b: Brouillon) => (b[`${x}.origine`] === SAISIE
  ? [`${String(b[`${x}.largeur`]) || "?"} × ${String(b[`${x}.hauteur`]) || "?"} mm`, donnee(String(b[`${x}.essence`]).trim(), "essence non évaluée")]
  : [donnee(String(b[`${x}.designation`]), "désignation à choisir")]);
function composerSectionBois(e: Ecriture, x: string, s: SectionBois | null): unknown {
  const catalogue = ecrireOrigine(e, x);
  if (catalogue) return catalogue;
  const n = (k: "largeur" | "hauteur") => L(e.nombre(`${x}.${k}`, { original: s?.[k].value ?? null, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0);
  return { largeur: n("largeur"), hauteur: n("hauteur"), essence: e.texte(`${x}.essence`), classe: e.texte(`${x}.classe`) };
}
const CATALOGUE_PERDU = "Sa source ne s'applique plus ; l'essence et la classe restent celles que vous déclarez.";

const element: Modification<Occurrence<"element-bois">> = {
  commande: "elementBois.modifier", attribut: "data-fiche-element-bois",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", repere: p.repere ?? "", role: p.role, ...lireAxe(p), rotation: ecrireNombre(p.rotation.value), ...lireSectionBois("section", p.section) }),
  sections: (b, o, etat) => [
    { id: "nom", titre: "Nom et rôle", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(ROLES_BOIS, b["role"])], champs: [texteChamp("nom", "Nom"), texteChamp("repere", "Repère de débit", 40), choixChamp("role", "Rôle", ROLES_BOIS)] },
    sectionAxe(o, longueurElementBois(o.params)),
    { id: "section", titre: "Section et essence", icone: "studio-structure", resume: resumeSectionBois("section", b), champs: champsSectionBois("section", b, etat) },
  ],
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom"));
    e.groupe("repere", ["repere"], () => e.texte("repere"));
    e.groupe("role", ["role"], () => e.brut("role"));
    ecrireAxe(e, p);
    e.groupe("section", ["section"], () => composerSectionBois(e, "section", p.section));
  },
  avertissements: (change, o, etat, b) => [
    ...(change("section") ? avertirCatalogue(!!o.params.section.profil, b, CATALOGUE_PERDU) : []),
    ...(change("axe", "rotation", "section") ? avertirLies(etat, o.id, true) : []),
    ...(o.params.ossatureId && etat.objets[o.params.ossatureId] && change("axe", "section") ? [{ titre: "Cette pièce vient d'une ossature", texte: "L'ossature ne change pas, et une nouvelle génération peut recréer une pièce à l'ancienne place.", liens: [{ icone: "studio-structure" as const, objetId: o.params.ossatureId }] }] : []),
  ],
  resultats: (o, etat) => {
    const s = o.params.section, l = longueurElementBois(o.params), oss = o.params.ossatureId ? etat.objets[o.params.ossatureId] : undefined;
    return [
      { libelle: "Essence", valeur: `${s.essence ?? "non évaluée"}${s.classe ? ` · ${s.classe}` : ""}`, selon: ["section"], donnee: !!s.essence },
      ...(s.profil ? [{ libelle: "Source", valeur: s.profil.source, selon: ["section"], donnee: true }] : []),
      { libelle: "Longueur", valeur: `${fmt(l)} m`, selon: ["axe"], attribut: "data-bois-longueur" },
      { libelle: "Volume", valeur: `${fmt(s.largeur.value * s.hauteur.value * l, 4)} m³`, selon: ["axe", "section"] },
      { libelle: "Masse", valeur: SANS_MASSE, selon: [] },
      ...(oss?.classe === "ossature" ? [{ libelle: "Ossature", valeur: oss.params.nom, selon: [], donnee: true }] : []),
    ];
  },
};

const ossature: Modification<Occurrence<"ossature">> = {
  commande: "ossature.modifier", attribut: "data-modifier-ossature",
  lire: ({ params: p }) => ({ nom: p.nom, hoteId: p.hoteId, entraxe: enMm(p.entraxe), ...lireSectionBois("montant", p.sectionMontant), "lisse.propre": !!p.sectionLisse, ...lireSectionBois("lisse", p.sectionLisse) }),
  sections: (b, o, etat) => {
    const mur = o.params.genre === "mur", options = optionsObjets(etat, o.niveauId, (x) => x.classe === (mur ? "mur" : "toiture"), [o.params.hoteId]);
    return [
      { id: "nom", titre: "Nom et hôte", icone: "studio-text", resume: [texteNomme(b, "nom"), optionDe(options, String(b["hoteId"]))], champs: [texteChamp("nom", "Nom"), { cle: "hoteId", libelle: mur ? "Mur hôte" : "Toiture hôte", genre: "choix", options }] },
      { id: "entraxe", titre: "Entraxe", icone: "studio-line", resume: [`${String(b["entraxe"]) || "?"} mm`], champs: [nombreChamp("entraxe", "Entraxe", "mm")] },
      { id: "montant", titre: mur ? "Section des montants" : "Section des chevrons", icone: "studio-structure", resume: resumeSectionBois("montant", b), champs: champsSectionBois("montant", b, etat) },
      { id: "lisse", titre: mur ? "Lisses, linteaux et appuis" : "Pannes", icone: "studio-structure", resume: b["lisse.propre"] ? resumeSectionBois("lisse", b) : [mur ? "même section que les montants" : "même section que les chevrons"], champs: [{ cle: "lisse.propre", libelle: "Section différente", genre: "case" }, ...(b["lisse.propre"] ? champsSectionBois("lisse", b, etat) : [])] },
    ];
  },
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom", "Une ossature porte un nom."));
    e.groupe("hoteId", ["hoteId"], () => e.brut("hoteId"));
    e.groupe("entraxe", ["entraxe"], () => L(e.nombre("entraxe", { original: p.entraxe.value, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0));
    e.groupe("sectionMontant", ["montant"], () => composerSectionBois(e, "montant", p.sectionMontant));
    e.groupe("sectionLisse", ["lisse"], () => (e.case("lisse.propre") ? composerSectionBois(e, "lisse", p.sectionLisse) : null));
  },
  avertissements: (change, o, etat) => {
    const n = tous(etat).filter((x) => x.classe === "element-bois" && x.params.ossatureId === o.id).length;
    return n && change("hoteId", "entraxe", "montant", "lisse") ? [{ titre: n === 1 ? "1 pièce déjà générée ne change pas" : `${n} pièces déjà générées ne changent pas`, texte: "Une nouvelle génération ajoute ce qui manque aux nouvelles places, sans retirer les pièces existantes.", liens: [] }] : [];
  },
};

const clt: Modification<Occurrence<"panneau-clt">> = {
  commande: "panneauClt.modifier", attribut: "data-fiche-clt",
  lire: ({ params: p }) => ({
    nom: p.nom ?? "", epaisseur: enMm(p.epaisseur), couches: ecrireNombre(p.couches), essence: p.essence ?? "", classe: p.classe ?? "", z: ecrireNombre(p.z),
    ...(p.pose === "mur" && p.a && p.b ? { "axe.ax": ecrireNombre(p.a.x), "axe.ay": ecrireNombre(p.a.y), "axe.bx": ecrireNombre(p.b.x), "axe.by": ecrireNombre(p.b.y), hauteur: ecrireNombre(p.hauteur?.value) } : { contour: lirePoints(p.contour) }),
  }),
  sections: (b, o) => {
    const mur = o.params.pose === "mur";
    const pose: Section = mur
      ? { id: "pose", titre: "Axe et hauteur", icone: "studio-line", resume: ["vertical", `hauteur ${String(b["hauteur"]) || "?"} m`], champs: [nombreChamp("axe.ax", "Début : x", "m"), nombreChamp("axe.ay", "Début : y", "m"), nombreChamp("axe.bx", "Fin : x", "m"), nombreChamp("axe.by", "Fin : y", "m"), nombreChamp("hauteur", "Hauteur", "m"), nombreChamp("z", "Base", "m", "Depuis le niveau.")] }
      : { id: "pose", titre: "Contour et base", icone: "studio-polyline", resume: ["plancher", resumePoints(b, "contour")], champs: [nombreChamp("z", "Base", "m", "Depuis le niveau."), champPoints("contour", 3)] };
    return [
      { id: "nom", titre: "Nom", icone: "studio-text", resume: [texteNomme(b, "nom")], champs: [texteChamp("nom", "Nom")] },
      { id: "epaisseur", titre: "Épaisseur et couches", icone: "studio-flatten", resume: [`${String(b["epaisseur"]) || "?"} mm`, `${String(b["couches"]) || "?"} couches`], champs: [nombreChamp("epaisseur", "Épaisseur", "mm"), nombreChamp("couches", "Nombre de couches")] },
      { id: "matiere", titre: "Essence et classe", icone: "studio-appearance", resume: [donnee(String(b["essence"]).trim(), "essence non évaluée"), donnee(String(b["classe"]).trim(), "classe non évaluée")], champs: [texteChamp("essence", "Essence", 60, "Nom déclaré, sans propriété déduite."), texteChamp("classe", "Classe de résistance", 40)] },
      pose,
    ];
  },
  ecrire: (e, { params: p }) => {
    const m = (cle: string, original: number | null | undefined, positif = false) => e.nombre(cle, { original: original ?? null, longueur: true, exige: true, positif }) ?? 0;
    e.groupe("nom", ["nom"], () => e.texte("nom"));
    e.groupe("epaisseur", ["epaisseur"], () => L(e.nombre("epaisseur", { original: p.epaisseur.value, echelle: 1000, longueur: true, exige: true, positif: true }) ?? 0));
    e.groupe("couches", ["couches"], () => e.nombre("couches", { original: p.couches, exige: true, entier: true, min: 1, max: 15 }));
    // Épaisseur ou couches différentes : le panneau n'est plus la ligne du catalogue dont il venait.
    if (p.profil && e.change("epaisseur", "couches")) e.params["profil"] = null;
    e.groupe("essence", ["essence"], () => e.texte("essence"));
    e.groupe("classe", ["classe"], () => e.texte("classe"));
    e.groupe("z", ["z"], () => m("z", p.z));
    if (p.pose === "mur") {
      e.groupe("a", ["axe.ax", "axe.ay"], () => PT(m("axe.ax", p.a?.x), m("axe.ay", p.a?.y)));
      e.groupe("b", ["axe.bx", "axe.by"], () => PT(m("axe.bx", p.b?.x), m("axe.by", p.b?.y)));
      e.groupe("hauteur", ["hauteur"], () => L(m("hauteur", p.hauteur?.value, true)));
    } else e.groupe("contour", ["contour"], () => ecrirePoints(e, "contour", p.contour));
  },
  avertissements: (change, o, etat) => [
    ...(o.params.profil && change("epaisseur", "couches") ? [{ titre: "Le panneau quitte son catalogue", texte: "Sa source ne s'applique plus à cette épaisseur ou à ce nombre de couches.", liens: [] }] : []),
    ...(change("epaisseur", "z", "axe", "hauteur", "contour") ? avertirLies(etat, o.id, true) : []),
  ],
  resultats: (o) => [
    ...(o.params.profil ? [{ libelle: "Source", valeur: o.params.profil.source, selon: ["epaisseur", "couches"], donnee: true }] : []),
    { libelle: "Volume", valeur: `${fmt(volumePanneauClt(o.params))} m³`, selon: ["epaisseur", "axe", "hauteur", "contour"], attribut: "data-clt-volume" },
    { libelle: "Masse", valeur: SANS_MASSE, selon: [] },
  ],
};

const assemblage: Modification<Occurrence<"assemblage-bois">> = {
  commande: "assemblageBois.modifier", attribut: "data-fiche-assemblage-bois",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", type: p.type, a: p.a, b: p.b, ...position3(p), quincaillerie: p.quincaillerie.map((q, i) => ({ _id: String(i), designation: q.designation, nombre: ecrireNombre(q.nombre), source: q.source ?? "" })), "platine.active": !!p.platine, ...lirePlatine(p.platine) }),
  sections: (b, o, etat) => {
    const options = optionsObjets(etat, o.niveauId, (x) => PIECES.includes(x.classe), [o.params.a, o.params.b]);
    const articles = b["quincaillerie"] as readonly Ligne[], metal = !BOIS_BOIS.includes(String(b["type"]));
    return [
      { id: "nom", titre: "Nom et type", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(TYPES_ASSEMBLAGE_BOIS, b["type"])], champs: [texteChamp("nom", "Nom"), choixChamp("type", "Type", TYPES_ASSEMBLAGE_BOIS)] },
      { id: "pieces", titre: "Pièces assemblées", icone: "studio-component", resume: [optionDe(options, String(b["a"])), optionDe(options, String(b["b"]))], champs: [{ cle: "a", libelle: "Première pièce", genre: "choix", options }, { cle: "b", libelle: "Seconde pièce", genre: "choix", options }] },
      ...(metal ? [{ id: "platine", titre: "Platine ou ferrure", icone: "studio-rectangle" as const, resume: [b["platine.active"] ? resumePlatine(b) : "aucune"], champs: [{ cle: "platine.active", libelle: "Platine ou ferrure dessinée", genre: "case" as const }, ...(b["platine.active"] ? CHAMPS_PLATINE : [])] }] : []),
      { id: "quincaillerie", titre: "Quincaillerie", icone: "studio-circle", resume: [articles.length === 0 ? "aucune déclarée" : articles.length === 1 ? "1 article" : `${articles.length} articles`], champs: [{ cle: "quincaillerie", libelle: "Quincaillerie", genre: "liste", ligne: "Article", colonnes: [{ cle: "designation", libelle: "Désignation", genre: "texte", max: 80 }, nombreChamp("nombre", "Nombre"), { cle: "source", libelle: "Source", genre: "texte", max: 120 }], nouvelle: () => ({ designation: "", nombre: "", source: "" }), min: 0, max: 50, ajouter: "Ajouter un article" }] },
      { id: "position", titre: "Position", icone: "studio-polyline", resume: [resumePosition(b)], champs: champsPosition() },
    ];
  },
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom"));
    e.groupe("type", ["type"], () => e.brut("type"));
    if (e.change("a", "b") && e.brut("a") === e.brut("b")) e.refuser(e.change("b") ? "b" : "a", "Un assemblage relie deux pièces différentes.");
    else for (const k of ["a", "b"] as const) e.groupe(k, [k], () => e.brut(k));
    // Un assemblage taillé dans le bois n'a pas de platine : elle part avec le changement de type.
    if (BOIS_BOIS.includes(e.brut("type"))) { if (p.platine) e.params["platine"] = null; } else e.groupe("platine", ["platine"], () => (e.case("platine.active") ? ecrirePlatine(e, p.platine) : null));
    e.groupe("quincaillerie", ["quincaillerie"], () => e.liste("quincaillerie").map((l) => {
      const designation = (l["designation"] ?? "").trim();
      if (!designation) e.refuser(`quincaillerie.${l["_id"]}.designation`, "Un article porte une désignation.");
      return { designation, nombre: e.cellule("quincaillerie", l, "nombre", { original: (i) => p.quincaillerie[i]?.nombre, exige: true, entier: true, min: 1 }), source: (l["source"] ?? "").trim() || null };
    }));
    ecrirePosition(e, p);
  },
  avertissements: (change, o, _etat, b) => (change("type") && o.params.platine && BOIS_BOIS.includes(String(b["type"])) ? [{ titre: "La platine est retirée", texte: "Un assemblage taillé dans le bois n'a pas de platine.", liens: [] }] : []),
  resultats: () => [{ libelle: "Résistance", valeur: "non évaluée (géométrie seulement)", selon: [] }],
};

export const MODIFICATIONS_BOIS = { "element-bois": element, ossature, "panneau-clt": clt, "assemblage-bois": assemblage };
