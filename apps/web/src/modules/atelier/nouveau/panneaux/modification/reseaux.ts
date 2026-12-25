/** Modifier un objet de réseau posé (O62) : segment, raccord, vanne, équipement, support. */
import { connexions, designationReseau, longueurSegment, PORTS_PAR_RACCORD, specifications, supportsDe, type ModeleAtelier, type Occurrence, type OccurrenceQuelconque, type PortReseau, type ProfilReseau, type SectionReseau, type TypeRaccordReseau } from "@parcours/atelier-model";
import { champsOrigine, choixChamp, DEG, ecrireNombre, ecrireOrigine, enMm, fmt, L, libelleDe, NECESSAIRE, nombreChamp, optionDe, optionsObjets, texteChamp, type Avertissement, type Brouillon, type Champ, type Ecriture, type Lien, type Ligne, type Modification, type Morceau, type Resultat, type Section } from "./modele";
import { avertirCatalogue, champsPosition, donnee, ecrirePosition, position3, resumePosition, texteNomme } from "./structure";

export const SYSTEMES = [["tuyau", "Tuyau"], ["gaine", "Gaine"], ["chemin-de-cables", "Chemin de câbles"], ["conduit", "Conduit"]] as const;
export const TYPES_RACCORD = [["coude", "Coude"], ["te", "Té"], ["croix", "Croix"], ["reduction", "Réduction"], ["manchon", "Manchon"], ["bouchon", "Bouchon"]] as const;
export const TYPES_VANNE = [["arret", "Vanne d'arrêt"], ["reglage", "Vanne de réglage"], ["anti-retour", "Clapet anti-retour"], ["securite", "Soupape de sécurité"], ["trois-voies", "Vanne trois voies"]] as const;
export const CATEGORIES = [["terminal", "Terminal (bouche, radiateur, appareil)"], ["mouvement", "Mise en mouvement (pompe, ventilateur)"], ["conversion", "Conversion d'énergie (chaudière, échangeur)"], ["stockage", "Stockage (ballon, réservoir)"], ["traitement", "Traitement (centrale, filtre)"], ["controle", "Contrôle (régulateur, compteur)"]] as const;
export const TYPES_SUPPORT = [["collier", "Collier"], ["suspente", "Suspente"], ["rail", "Rail"], ["console", "Console"]] as const;
export const SENS = [["indifferent", "Indifférent"], ["entree", "Entrée"], ["sortie", "Sortie"]] as const;
const SENS_SEGMENT = [["indifferent", "Indifférent"], ["a-vers-b", "Du premier sommet vers le dernier"], ["b-vers-a", "Du dernier sommet vers le premier"]] as const;

const CIRC = "circulaire", RECT = "rectangulaire";
const SAISIES = [{ valeur: CIRC, libelle: "Circulaire saisie" }, { valeur: RECT, libelle: "Rectangulaire saisie" }] as const;
const TUYAU_ROND = "Un tuyau est circulaire.", TROP_EPAIS = "Trop épaisse pour ce diamètre.";
const VIDE_HERITE = "Vide : la valeur de la spécification ou du catalogue, sinon non évalué.";

// --- Section --------------------------------------------------------------------------------------------------------

const lireDimensions = (s: SectionReseau | null) => ({
  diametre: s?.forme === CIRC ? enMm(s.diametre) : "", epaisseur: s?.forme === CIRC ? enMm(s.epaisseur) : "",
  largeur: s?.forme === RECT ? enMm(s.largeur) : "", hauteur: s?.forme === RECT ? enMm(s.hauteur) : "",
});
const lireSection = (s: SectionReseau, profil: ProfilReseau | null): Brouillon => ({
  "section.origine": profil?.catalogueId ?? s.forme, "section.designation": profil?.designation ?? "",
  ...Object.fromEntries(Object.entries(lireDimensions(s)).map(([k, v]) => [`section.${k}`, v])),
});
const resumeDimensions = (forme: string, v: (k: string) => string): string => (forme === CIRC ? `Ø ${v("diametre") || "?"} mm` : `${v("largeur") || "?"} × ${v("hauteur") || "?"} mm`);
function sectionSection(b: Brouillon, etat: ModeleAtelier, systeme: string): Section {
  const origine = String(b["section.origine"]);
  // Un tuyau est circulaire ; une section rectangulaire déjà choisie reste montrée, avec son refus.
  const saisies = SAISIES.filter((s) => s.valeur === CIRC || systeme !== "tuyau" || origine === RECT);
  return {
    id: "section", titre: "Section", icone: "studio-circle",
    resume: origine === CIRC || origine === RECT ? [resumeDimensions(origine, (k) => String(b[`section.${k}`]))] : [donnee(String(b["section.designation"]), "désignation à choisir")],
    champs: [
      ...champsOrigine("section", b, etat, "mep", saisies),
      ...(origine === CIRC ? [nombreChamp("section.diametre", "Diamètre extérieur", "mm"), nombreChamp("section.epaisseur", "Épaisseur (facultative)", "mm")] : []),
      ...(origine === RECT ? [nombreChamp("section.largeur", "Largeur", "mm"), nombreChamp("section.hauteur", "Hauteur", "mm")] : []),
    ],
  };
}
const REGLES_MM = { echelle: 1000, longueur: true, positif: true } as const;
function ecrireSection(e: Ecriture, s: SectionReseau, systeme: string): void {
  if (e.brut("section.origine") === RECT && systeme === "tuyau") e.refuser("section.origine", TUYAU_ROND);
  e.groupe("section", ["section"], () => {
    const catalogue = ecrireOrigine(e, "section", [CIRC, RECT]);
    if (catalogue) return catalogue;
    const n = (k: string, original: number | undefined, exige = true) => e.nombre(`section.${k}`, { ...REGLES_MM, original: original ?? null, exige });
    if (e.brut("section.origine") === RECT) return { forme: RECT, largeur: L(n("largeur", s.forme === RECT ? s.largeur.value : undefined) ?? 0), hauteur: L(n("hauteur", s.forme === RECT ? s.hauteur.value : undefined) ?? 0) };
    const d = n("diametre", s.forme === CIRC ? s.diametre.value : undefined), ep = n("epaisseur", s.forme === CIRC ? s.epaisseur?.value : undefined, false);
    if (d && ep && ep * 2 >= d) e.refuser("section.epaisseur", TROP_EPAIS);
    return { forme: CIRC, diametre: L(d ?? 0), ...(ep ? { epaisseur: L(ep) } : {}) };
  });
}

// --- Système, fluide, matériau, spécification -----------------------------------------------------------------------

const lireDeclare = (p: { fluide: string | null; materiau: string | null; specificationId: string | null }): Brouillon => ({ fluide: p.fluide ?? "", materiau: p.materiau ?? "", specificationId: p.specificationId ?? "" });
function sectionDeclare(b: Brouillon, etat: ModeleAtelier, systeme: string): Section {
  const actuelle = String(b["specificationId"]);
  const options = [{ valeur: "", libelle: "Aucune" }, ...specifications(etat).filter((d) => d.params["systeme"] === systeme || d.id === actuelle).map((d) => ({ valeur: d.id, libelle: d.nom, donnee: true }))];
  const texte = (k: string, sinon: string): Morceau => donnee(String(b[k]).trim(), sinon);
  return {
    id: "declare", titre: "Fluide et matériau", icone: "drop",
    resume: [texte("fluide", "fluide non évalué"), texte("materiau", "matériau non évalué"), ...(actuelle ? [optionDe(options, actuelle)] : [])],
    champs: [texteChamp("fluide", "Fluide", 60, VIDE_HERITE), texteChamp("materiau", "Matériau", 60, VIDE_HERITE), { cle: "specificationId", libelle: "Spécification", genre: "choix", options, aide: "Avec un catalogue, la section se prend dans ce catalogue." }],
  };
}
const ecrireTextes = (e: Ecriture, ...cles: string[]) => { for (const k of cles) e.groupe(k, [k], () => e.texte(k)); };
const ecrireBruts = (e: Ecriture, ...cles: string[]) => { for (const k of cles) e.groupe(k, [k], () => e.brut(k)); };

// --- Ports ----------------------------------------------------------------------------------------------------------

const lirePorts = (ports: readonly PortReseau[]): Ligne[] => ports.map((p, i) => ({ _id: String(i), id: p.id, dx: ecrireNombre(p.dx), dy: ecrireNombre(p.dy), dz: ecrireNombre(p.dz), sens: p.sens, systeme: p.systeme, forme: p.section?.forme ?? "", ...lireDimensions(p.section), fluide: p.fluide ?? "" }));
/** `propre` : le port d'un équipement déclare son système et sa section ; celui d'un raccord les tient du raccord. */
function sectionPorts(b: Brouillon, propre: boolean, resume: string[] = []): Section {
  const ports = b["ports"] as readonly Ligne[];
  const colonnes: Extract<Champ, { genre: "liste" }>["colonnes"] = [
    { cle: "id", libelle: "Nom du port", genre: "texte", max: 20 },
    nombreChamp("dx", "dx", "m"), nombreChamp("dy", "dy", "m"), nombreChamp("dz", "dz", "m"),
    choixChamp("sens", "Sens", SENS),
    ...(propre ? [choixChamp("systeme", "Système", [["", "À choisir"], ...SYSTEMES])] : []),
    choixChamp("forme", "Section du port", [["", propre ? "À choisir" : "Celle du raccord"], [CIRC, "Circulaire"], [RECT, "Rectangulaire"]]),
    { ...nombreChamp("diametre", "Diamètre", "mm"), si: (l) => l["forme"] === CIRC }, { ...nombreChamp("epaisseur", "Épaisseur", "mm"), si: (l) => l["forme"] === CIRC },
    { ...nombreChamp("largeur", "Largeur", "mm"), si: (l) => l["forme"] === RECT }, { ...nombreChamp("hauteur", "Hauteur", "mm"), si: (l) => l["forme"] === RECT },
    { cle: "fluide", libelle: "Fluide", genre: "texte", max: 60 },
  ];
  return {
    id: "ports", titre: "Ports", icone: "studio-constraint", resume: [ports.length === 1 ? "1 port" : `${ports.length} ports`, ...resume],
    champs: [{
      cle: "ports", libelle: "Ports", genre: "liste", ligne: "Port", min: 1, max: 8, ajouter: "Ajouter un port", colonnes,
      nouvelle: (lignes) => { let n = lignes.length + 1; while (lignes.some((l) => l["id"] === String(n))) n++; return { id: String(n), dx: "", dy: "", dz: "", sens: "indifferent", systeme: "", forme: "", diametre: "", epaisseur: "", largeur: "", hauteur: "", fluide: "" }; },
    }],
  };
}
/** `systeme` : celui du raccord ; ses ports le suivent quand il change. `null` : chaque port déclare le sien. */
function ecrirePorts(e: Ecriture, ports: readonly PortReseau[], systeme: { avant: string; apres: string } | null) {
  const pris = new Set<string>();
  return e.liste("ports").map((l) => {
    const cle = (k: string) => `ports.${l["_id"]}.${k}`, texte = (k: string) => (l[k] ?? "").trim();
    const m = (k: "dx" | "dy" | "dz") => e.cellule("ports", l, k, { original: (i) => ports[i]?.[k], longueur: true, exige: true }) ?? 0;
    const mm = (k: "diametre" | "epaisseur" | "largeur" | "hauteur", exige = true) => e.cellule("ports", l, k, { ...REGLES_MM, exige, original: (i) => (ports[i]?.section as Record<string, { value: number } | null | undefined> | null | undefined)?.[k]?.value });
    const id = texte("id"), forme = texte("forme");
    if (!id) e.refuser(cle("id"), "Un port porte un nom.");
    else if (pris.has(id)) e.refuser(cle("id"), "Ce nom est déjà celui d'un autre port.");
    pris.add(id);
    const sys = !systeme ? texte("systeme") : texte("systeme") === systeme.avant || !texte("systeme") ? systeme.apres : texte("systeme");
    if (!sys) e.refuser(cle("systeme"), "Choisissez le système de ce port.");
    if (!forme && !systeme) e.refuser(cle("forme"), "Choisissez la section de ce port.");
    if (forme === RECT && sys === "tuyau") e.refuser(cle("forme"), TUYAU_ROND);
    let section: Record<string, unknown> | null = null;
    if (forme === CIRC) {
      const d = mm("diametre"), ep = mm("epaisseur", false);
      if (d && ep && ep * 2 >= d) e.refuser(cle("epaisseur"), TROP_EPAIS);
      section = { forme, diametre: L(d ?? 0), ...(ep ? { epaisseur: L(ep) } : {}) };
    } else if (forme === RECT) section = { forme, largeur: L(mm("largeur") ?? 0), hauteur: L(mm("hauteur") ?? 0) };
    return { id, dx: m("dx"), dy: m("dy"), dz: m("dz"), sens: l["sens"], systeme: sys, section, fluide: texte("fluide") || null };
  });
}

// --- Ce qui en dépend -----------------------------------------------------------------------------------------------

/** Raccordements, supports, réservations et annotations d'un objet de réseau. Rien n'est corrigé : c'est dit avant d'appliquer. */
function avertirReseau(etat: ModeleAtelier, id: string, raccords: boolean, place: boolean): Avertissement[] {
  const relies = [...new Set(connexions(etat).flatMap((r) => (r.sourceId === id ? [r.targetId] : r.targetId === id ? [r.sourceId] : [])))];
  const fixes: Lien[] = supportsDe(etat, id).map((s) => ({ icone: "studio-structure", objetId: s.id }));
  for (const x of Object.values(etat.objets) as OccurrenceQuelconque[]) {
    if (x.classe === "reservation" && x.params.pourId === id) fixes.push({ icone: "studio-rectangle", objetId: x.id });
    else if (x.classe === "annotation-fabrication" && x.params.objetId === id) fixes.push({ icone: "studio-text", objetId: x.id });
  }
  return [
    ...(raccords && relies.length ? [{ titre: relies.length === 1 ? "1 raccordement à vérifier" : `${relies.length} raccordements à vérifier`, texte: "Une place, une section, un sens ou un fluide différents peuvent rendre ces raccordements incompatibles. Fadi le signale et ne corrige rien.", liens: relies.map((objetId): Lien => ({ icone: "studio-constraint", objetId })) }] : []),
    ...(place && fixes.length ? [{ titre: fixes.length === 1 ? "1 objet lié à vérifier" : `${fixes.length} objets liés à vérifier`, texte: "Les supports, réservations et annotations liés gardent leur place et leurs dimensions.", liens: fixes }] : []),
  ];
}
const avertirSection = (change: boolean, profil: ProfilReseau | null, b: Brouillon) => avertirCatalogue(change && !!profil && (b["section.origine"] === CIRC || b["section.origine"] === RECT), { "section.origine": "saisie" }, "Sa source et son diamètre nominal ne s'appliquent plus.");
const resultatSection = (s: SectionReseau, profil: ProfilReseau | null): Resultat[] => [
  { libelle: "Section", valeur: designationReseau(s, profil), selon: ["section"], attribut: "data-reseau-section", donnee: true },
  ...(profil ? [{ libelle: "Source de la section", valeur: profil.source, selon: ["section"], attribut: "data-reseau-source", donnee: true }] : []),
];
const sectionPosition = (b: Brouillon): Section => ({ id: "position", titre: "Position", icone: "studio-polyline", resume: [resumePosition(b)], champs: [...champsPosition(), nombreChamp("angle", "Orientation", "°")] });
function ecrirePose(e: Ecriture, p: { position: { x: number; y: number }; z: number; angle: { value: number } }): void {
  ecrirePosition(e, p);
  e.groupe("angle", ["angle"], () => DEG(e.nombre("angle", { original: p.angle.value, exige: true }) ?? 0));
}

// --- Classes --------------------------------------------------------------------------------------------------------

/** Points « x ; y ; z » d'un tracé ou d'un semis, en mètres. */
export const lirePoints3 = (pts: readonly { x: number; y: number; z: number }[]): Ligne[] => pts.map((q, i) => ({ _id: String(i), x: ecrireNombre(q.x), y: ecrireNombre(q.y), z: ecrireNombre(q.z) }));
export const champPoints3 = (cle: string, libelle: string, ligne: string, ajouter: string, min: number, max: number): Champ => ({ cle, libelle, genre: "liste", points: true, ligne, colonnes: ["x", "y", "z"].map((k) => nombreChamp(k, k, "m")), nouvelle: () => ({ x: "", y: "", z: "" }), min, max, ajouter });
export const ecrirePoints3 = (e: Ecriture, cle: string, pts: readonly { x: number; y: number; z: number }[]) => e.liste(cle).map((l) => {
  const n = (k: "x" | "y" | "z") => e.cellule(cle, l, k, { original: (i) => pts[i]?.[k], longueur: true, exige: true }) ?? 0;
  return { x: n("x"), y: n("y"), z: n("z") };
});

const segment: Modification<Occurrence<"segment-reseau">> = {
  commande: "segmentReseau.modifier", attribut: "data-modifier-segment",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", repere: p.repere ?? "", systeme: p.systeme, sens: p.sens, sommets: lirePoints3(p.sommets), ...lireSection(p.section, p.profil), ...lireDeclare(p) }),
  sections: (b, o, etat) => [
    { id: "nom", titre: "Nom et système", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(SYSTEMES, b["systeme"])], champs: [texteChamp("nom", "Nom"), texteChamp("repere", "Repère", 40), choixChamp("systeme", "Système", SYSTEMES)] },
    { id: "trace", titre: "Tracé", icone: "studio-polyline", resume: [`${(b["sommets"] as readonly Ligne[]).length} sommets`, `${fmt(longueurSegment(o.params), 2)} m`], champs: [choixChamp("sens", "Sens", SENS_SEGMENT), champPoints3("sommets", "Sommets", "Sommet", "Ajouter un sommet", 2, 500)] },
    sectionSection(b, etat, String(b["systeme"])),
    sectionDeclare(b, etat, String(b["systeme"])),
  ],
  ecrire: (e, { params: p }) => {
    ecrireTextes(e, "nom", "repere", "fluide", "materiau", "specificationId");
    ecrireBruts(e, "systeme", "sens");
    e.groupe("sommets", ["sommets"], () => {
      const pts = ecrirePoints3(e, "sommets", p.sommets);
      const i = pts.findIndex((q, k) => k > 0 && Math.hypot(q.x - pts[k - 1]!.x, q.y - pts[k - 1]!.y, q.z - pts[k - 1]!.z) < 1e-6);
      if (i > 0) e.refuser("sommets", `Les sommets ${i} et ${i + 1} sont au même endroit.`);
      return pts;
    });
    ecrireSection(e, p.section, e.brut("systeme"));
  },
  avertissements: (change, o, etat, b) => [...avertirSection(change("section"), o.params.profil, b), ...avertirReseau(etat, o.id, change("sommets", "section", "systeme", "sens", "fluide"), change("sommets", "section"))],
  resultats: (o, etat) => [
    { libelle: "Longueur", valeur: `${fmt(longueurSegment(o.params), 2)} m`, selon: ["sommets"], attribut: "data-reseau-longueur" },
    ...resultatSection(o.params.section, o.params.profil),
    { libelle: "Supports", valeur: String(supportsDe(etat, o.id).length), selon: [], attribut: "data-reseau-supports" },
  ],
};

const raccord: Modification<Occurrence<"raccord-reseau">> = {
  commande: "raccordReseau.modifier", attribut: "data-modifier-raccord",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", type: p.type, systeme: p.systeme, ports: lirePorts(p.ports), ...lireSection(p.section, p.profil), ...lireDeclare(p), ...position3(p), angle: ecrireNombre(p.angle.value) }),
  sections: (b, _o, etat) => [
    { id: "nom", titre: "Nom et type", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(TYPES_RACCORD, b["type"]), libelleDe(SYSTEMES, b["systeme"])], champs: [texteChamp("nom", "Nom"), choixChamp("type", "Type", TYPES_RACCORD), choixChamp("systeme", "Système", SYSTEMES)] },
    sectionSection(b, etat, String(b["systeme"])),
    sectionPorts(b, false),
    sectionDeclare(b, etat, String(b["systeme"])),
    sectionPosition(b),
  ],
  ecrire: (e, { params: p }) => {
    ecrireTextes(e, "nom", "fluide", "materiau", "specificationId");
    ecrireBruts(e, "type", "systeme");
    e.groupe("ports", ["ports", "systeme"], () => ecrirePorts(e, p.ports, { avant: p.systeme, apres: e.brut("systeme") }));
    if (e.change("type", "ports")) {
      const voulu = PORTS_PAR_RACCORD[e.brut("type") as TypeRaccordReseau], lignes = e.liste("ports");
      if (lignes.length !== voulu) e.refuser("ports", voulu === 1 ? "Ce type de raccord porte 1 port : ajoutez ou retirez des ports." : `Ce type de raccord porte ${voulu} ports : ajoutez ou retirez des ports.`);
      else if (e.brut("type") === "reduction" && !lignes.some((l) => l["forme"])) e.refuser("ports", "Une réduction déclare la section propre d'au moins un port.");
    }
    ecrireSection(e, p.section, e.brut("systeme"));
    ecrirePose(e, p);
  },
  avertissements: (change, o, etat, b) => [...avertirSection(change("section"), o.params.profil, b), ...avertirReseau(etat, o.id, change("type", "ports", "section", "systeme", "fluide", "pos", "angle"), change("type", "ports", "section", "pos", "angle"))],
  resultats: (o) => resultatSection(o.params.section, o.params.profil),
};

const vanne: Modification<Occurrence<"vanne">> = {
  commande: "vanne.modifier", attribut: "data-modifier-vanne",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", repere: p.repere ?? "", type: p.type, longueur: enMm(p.longueur), ...lireSection(p.section, p.profil), ...lireDeclare(p), ...position3(p), angle: ecrireNombre(p.angle.value) }),
  sections: (b, _o, etat) => {
    const section = sectionSection(b, etat, "tuyau");
    return [
      { id: "nom", titre: "Nom et type", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(TYPES_VANNE, b["type"])], champs: [texteChamp("nom", "Nom"), texteChamp("repere", "Repère", 40), choixChamp("type", "Type", TYPES_VANNE)] },
      { ...section, resume: [...section.resume, `face à face ${String(b["longueur"]) || "?"} mm`], champs: [...section.champs, nombreChamp("longueur", "Longueur face à face", "mm")] },
      sectionDeclare(b, etat, "tuyau"),
      sectionPosition(b),
    ];
  },
  ecrire: (e, { params: p }) => {
    ecrireTextes(e, "nom", "repere", "fluide", "materiau", "specificationId");
    ecrireBruts(e, "type");
    ecrireSection(e, p.section, "tuyau");
    e.groupe("longueur", ["longueur"], () => L(e.nombre("longueur", { ...REGLES_MM, original: p.longueur.value, exige: true }) ?? 0));
    ecrirePose(e, p);
  },
  avertissements: (change, o, etat, b) => [...avertirSection(change("section"), o.params.profil, b), ...avertirReseau(etat, o.id, change("type", "longueur", "section", "fluide", "pos", "angle"), change("longueur", "section", "pos", "angle"))],
  resultats: (o) => resultatSection(o.params.section, o.params.profil),
};

const equipement: Modification<Occurrence<"equipement-reseau">> = {
  commande: "equipementReseau.modifier", attribut: "data-modifier-equipement",
  lire: ({ params: p }) => ({ nom: p.nom, repere: p.repere ?? "", type: p.type, categorie: p.categorie, "boite.longueur": enMm(p.longueur), "boite.largeur": enMm(p.largeur), "boite.hauteur": enMm(p.hauteur), ports: lirePorts(p.ports), ...position3(p), angle: ecrireNombre(p.angle.value) }),
  sections: (b) => [
    { id: "nom", titre: "Nom et type", icone: "studio-text", resume: [texteNomme(b, "nom"), donnee(String(b["type"]).trim(), "type à déclarer")], champs: [texteChamp("nom", "Nom"), texteChamp("repere", "Repère", 40), texteChamp("type", "Type déclaré", 60), choixChamp("categorie", "Catégorie", CATEGORIES)] },
    { id: "boite", titre: "Encombrement", icone: "studio-solid-box", resume: [`${["longueur", "largeur", "hauteur"].map((k) => String(b[`boite.${k}`]) || "?").join(" × ")} mm`], champs: [nombreChamp("boite.longueur", "Longueur", "mm"), nombreChamp("boite.largeur", "Largeur", "mm"), nombreChamp("boite.hauteur", "Hauteur", "mm")] },
    sectionPorts(b, true),
    sectionPosition(b),
  ],
  ecrire: (e, { params: p }) => {
    e.groupe("nom", ["nom"], () => e.texte("nom", "Un équipement porte un nom."));
    e.groupe("type", ["type"], () => e.texte("type", "Déclarez le type de cet équipement."));
    ecrireTextes(e, "repere");
    ecrireBruts(e, "categorie");
    for (const k of ["longueur", "largeur", "hauteur"] as const) e.groupe(k, [`boite.${k}`], () => L(e.nombre(`boite.${k}`, { ...REGLES_MM, original: p[k].value, exige: true }) ?? 0));
    e.groupe("ports", ["ports"], () => ecrirePorts(e, p.ports, null));
    ecrirePose(e, p);
  },
  avertissements: (change, o, etat) => avertirReseau(etat, o.id, change("ports", "pos", "angle"), change("boite", "ports", "pos", "angle")),
  resultats: () => [{ libelle: "Performances", valeur: "non évaluées (aucune donnée de débit ni de puissance)", selon: [] }],
};

const support: Modification<Occurrence<"support-reseau">> = {
  commande: "supportReseau.modifier", attribut: "data-fiche-support-reseau",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", type: p.type, porteId: p.porteId, longueur: enMm(p.longueur), ...position3(p) }),
  sections: (b, o, etat) => {
    const segments = optionsObjets(etat, o.niveauId, (x) => x.classe === "segment-reseau", [o.params.porteId]);
    return [
      { id: "nom", titre: "Nom et type", icone: "studio-text", resume: [texteNomme(b, "nom"), libelleDe(TYPES_SUPPORT, b["type"])], champs: [texteChamp("nom", "Nom"), choixChamp("type", "Type", TYPES_SUPPORT)] },
      { id: "porte", titre: "Segment porté", icone: "studio-polyline", resume: [optionDe(segments, String(b["porteId"]))], champs: [{ cle: "porteId", libelle: "Segment", genre: "choix", options: segments }] },
      { id: "suspente", titre: "Longueur de suspente", icone: "studio-dimension", resume: [b["longueur"] ? `${String(b["longueur"])} mm` : "non évaluée"], champs: [nombreChamp("longueur", "Longueur", "mm", "Nécessaire pour une suspente, facultative sinon.")] },
      { id: "position", titre: "Position", icone: "studio-polyline", resume: [resumePosition(b)], champs: champsPosition() },
    ];
  },
  ecrire: (e, { params: p }) => {
    ecrireTextes(e, "nom");
    ecrireBruts(e, "type", "porteId");
    e.groupe("longueur", ["longueur"], () => { const v = e.nombre("longueur", { ...REGLES_MM, original: p.longueur?.value ?? null }); return v === null ? null : L(v); });
    if (e.brut("type") === "suspente" && !e.brut("longueur").trim()) e.refuser("longueur", NECESSAIRE);
    ecrirePosition(e, p);
  },
};

export const MODIFICATIONS_RESEAUX = { "segment-reseau": segment, "raccord-reseau": raccord, vanne, "equipement-reseau": equipement, "support-reseau": support };
