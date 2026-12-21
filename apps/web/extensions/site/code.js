// Extension « Site et terrain » (catalogue des extensions de la Planche, cas 1 de la feuille de route, extension n° 7 ;
// maquette validée le 27 novembre 2026). Cinq onglets, un par entrée du catalogue :
//   Terrain depuis des points (n° 8, N-D6-1) · Courbes de niveau (n° 26, S-D6-1) · Unité foncière (n° 23, D6-F8-107) ·
//   Pleine terre et biotope (n° 12, D6-F20b-016) · Volumes du contexte (n° 25, D6-F8-062).
//
// Rien n'est fourni par défaut : les points et les courbes viennent des fichiers de l'utilisateur, les contenances
// cadastrales et les coefficients de biotope sont saisis avec leur référence, les hauteurs du contexte viennent d'un
// attribut déclaré ou d'une valeur saisie. Une valeur absente est « non évaluée ». La surface mesurée dans le dessin et
// la contenance cadastrale sont toujours affichées à part, jamais confondues.

var VERSION = "1.10.1";
var PANNEAU = "site";
var ONGLETS = ["terrain", "courbes", "unite", "biotope", "volumes", "analyse", "draper", "perimetre", "ratios", "retouches", "terrassement", "disperser", "giration"];
var MAX_POINTS = 1000;
var MAX_CONTRAINTES = 200;
var MAX_SEGMENTS = 60000;
var SEGMENTS_PAR_APPEL = 20000;
var MAX_TRIANGLES_PAR_APPEL = 5000;
var MAX_PARCELLES = 30;
var MAX_REVETEMENTS = 9;
var MAX_EMPRISES = 60;
var MAX_LIGNES_IGNOREES = 50;
var LIGNES_PAR_PAGE = 80;
var EPS = 1e-9;

var onglet = "terrain";
var page = 0;
var langue = "fr";
var choisie = null;
var valeurs = { recaler: "oui", calque: "", source: "attribut", etage: "", hauteur: "", terrainAnalyse: "naturel", analyse: "pente", classes: "", tranche: "", equidistance: "", pasGrille: "", chaussee: "", trottoir: "", bordure: "", devers: "", horsPerimetre: "masquer", calqueArbres: "", baliseProjet: "", retouche: "sommet", pinceauCible: "", pinceauRayon: "", pinceauDelta: "", cotePlateforme: "", talusDeblai: "", talusRemblai: "", densite: "", espacement: "", distanceMin: "0", rotationMax: "360", echelleMin: "1", echelleMax: "1", proportions: "", graine: "1", vehicule: "" };
// Fichiers chargés : gardés le temps de la session, jamais dans le dessin (trop gros pour ses données).
var releve = null;
var dxf = null;

// ——————————————————————————————————————————————— Textes (français, langue source ; anglais)

var T = {
  fr: {
    onglets: { terrain: "Terrain depuis des points", courbes: "Courbes de niveau", unite: "Unité foncière", biotope: "Pleine terre et biotope", volumes: "Volumes du contexte", analyse: "Analyse du terrain" },
    champs: { recaler: "Recaler à l'origine", calque: "Calque", source: "Hauteur lue dans", etage: "Hauteur d'étage (m)", hauteur: "Hauteur unique (m)", terrainAnalyse: "Terrain analysé", analyse: "Couleur selon", classes: "Limites des classes de pente (%)", tranche: "Hauteur des tranches (m)", equidistance: "Équidistance des courbes (m)", pasGrille: "Pas de la grille (m)" },
    oui: "oui", non: "non",
    tousCalques: "tous les calques",
    sources: { attribut: "l'attribut déclaré", niveaux: "le nombre de niveaux", unique: "une hauteur unique" },
    col: {
      terrain: ["Ligne", "Motif"],
      courbes: ["Calque", "Polylignes", "Altitudes"],
      unite: ["Parcelle", "Surface mesurée", "Contenance", "Écart"],
      biotope: ["Revêtement", "Surface", "Coefficient", "Pondérée"],
      volumes: ["Emprise", "Aire", "Source", "Hauteur"],
      analyse: ["Classe", "Intervalle", "Surface en plan", "Part"],
    },
    note: {
      terrain: "Fichier texte ou CSV : sections « # points » (x y z, ou n° x y z), « # ruptures » et « # contour » (numéros de points). Séparateur point-virgule, tabulation ou espace.",
      courbes: "DXF de courbes (export GeoData ou autre) : chaque polyligne est posée à sa cote, dans un groupe. Le repère et la référence verticale du fichier sont rappelés, jamais convertis.",
      unite: "Sélectionnez la face d'une parcelle, déclarez-la avec sa référence et sa contenance cadastrale, puis réunissez les parcelles en une unité foncière.",
      biotope: "Peignez chaque surface horizontale d'une matière (pleine terre, dalle végétalisée, bâti…), puis saisissez les coefficients du règlement local.",
      volumes: "Sélectionnez les emprises (faces horizontales) : chacune est extrudée à sa propre hauteur, dans un groupe. Une emprise sans hauteur est signalée, jamais extrudée.",
      analyse: "Colorez le terrain selon la pente ou par tranches d'altitude (légende ci-dessous), tracez ses courbes de niveau, ou une grille de coordonnées dans le système du projet (axes locaux s'il n'est pas déclaré). « Lire le terrain » donne au pointage le dénivelé et l'orientation.",
    },
    encart: {
      terrain: "Les altitudes sont celles du fichier, sans conversion ; un recalage à l'origine est noté avec son décalage.",
      courbes: "Les courbes gardent leurs altitudes ; un recalage à l'origine est noté avec son décalage.",
      unite: "La surface mesurée vient du dessin, la contenance de l'acte ou du cadastre : les deux restent séparées.",
      biotope: "Les coefficients sont saisis depuis le règlement local, avec la référence de l'article ; rien n'est fourni par défaut.",
      volumes: "La hauteur vient d'un attribut déclaré ou d'une valeur saisie ; aucune hauteur n'est supposée.",
      analyse: "Classes et pas sont saisis ; rien n'est fourni par défaut. Les altitudes sont celles du dessin (z, en m), les pentes celles de chaque triangle du terrain.",
    },
    vide: {
      terrain: "Aucun relevé chargé : « Charger le relevé ».",
      courbes: "Aucun DXF chargé : « Charger le DXF ».",
      unite: "Aucune parcelle déclarée : sélectionnez sa face, puis « Déclarer la parcelle ».",
      biotope: "Aucune surface horizontale peinte d'une matière dans ce contexte.",
      volumes: "Sélectionnez une ou plusieurs emprises (faces horizontales).",
      analyse: "Tracez d'abord le terrain (onglet « Terrain depuis des points »), puis colorez-le, tracez ses courbes ou une grille de coordonnées.",
    },
    res: {
      fichier: "Fichier", points: "Points", ruptures: "Lignes de rupture", contour: "Contour", altitudes: "Altitudes", decalage: "Décalage appliqué",
      triangles: "Triangles", naturel: "Terrain naturel", fini: "Terrain fini", analyse: "Analyse affichée", terrainAnalyse: "Terrain analysé", altitudesTerrain: "Altitudes du terrain", courbesTerrain: "Courbes du terrain", grille: "Grille de coordonnées", aucune: "aucune", respectees: "Lignes de rupture respectées", airePlan: "Aire en plan", sansFace: "Triangles restés sans face",
      polylignes: "Polylignes", segments: "Segments", repere: "Repère horizontal", referenceVerticale: "Référence verticale", source: "Source", equidistance: "Équidistance",
      unite: "Unité foncière", mesuree: "Surface mesurée cumulée", contenance: "Contenance cadastrale cumulée",
      pleineTerre: "Pleine terre", biotope: "Coefficient de biotope", seuil: function (a) { return a ? "Seuil saisi (" + a + ")" : "Seuil saisi"; },
      emprises: "Emprises", extrudables: "Extrudables", sansHauteur: "Non extrudables",
    },
    oui1: "oui", aucun: "aucun", nonEvalue: "non évalué", nonEvaluee: "non évaluée",
    marge: function (v) { return "marge " + v; }, manque: function (v) { return "manque " + v; },
    total: "Total",
    effacee: "face effacée",
    lu: { fermee: "fermée" },
    motifs: {
      illisible: "ligne illisible", doublon: "numéro de point déjà lu", confondu: "point confondu en plan avec un autre", inconnu: function (n) { return "point « " + n + " » inconnu"; },
      court: "moins de deux points", tropDeRuptures: function (n) { return "au-delà de " + n + " lignes de rupture : non prise en compte"; }, contourCourt: "contour de moins de trois points", contourDouble: "un seul contour est lu",
    },
    trop: function (n) { return "Plus de " + n + " points : réduisez le semis (le tracé resterait trop lourd)."; },
    pasAssez: "Moins de trois points lus : rien à trianguler.",
    releveCharge: function (n) { return "Relevé chargé : " + n + " points."; },
    releveRefuse: "Relevé refusé : ",
    alignes: "Les points sont alignés : aucun triangle.",
    terrainTrace: function (t) { return "Terrain tracé : " + t + " triangles."; },
    nomTerrain: "Terrain naturel",
    // Analyse du terrain (famille F09, lot 1)
    naturel: "terrain naturel", fini: "terrain fini",
    valeursAnalyse: { pente: "la pente", altitude: "l'altitude" },
    sansTerrain: "Aucun terrain : tracez d'abord le terrain depuis les points.",
    classesVides: "Saisissez les limites des classes de pente, en %, séparées par des points-virgules (par exemple 5 ; 10 ; 20).",
    classesInvalides: "Limites des classes : nombres positifs croissants, en %, séparés par des points-virgules.",
    trancheInvalide: "Hauteur des tranches : un nombre positif, en mètres.",
    tropDeClasses: function (n) { return "Plus de " + n + " classes : augmentez la hauteur des tranches ou réduisez le nombre de limites."; },
    equidistanceInvalide: "Équidistance : un nombre positif, en mètres.",
    pasInvalide: "Pas de la grille : un nombre positif, en mètres.",
    tropDeCourbes: function (n) { return "Plus de " + n + " segments de courbes : augmentez l'équidistance."; },
    tropDeTriangles: function (n) { return "Plus de " + n + " triangles : le terrain est trop lourd pour cette analyse."; },
    tropDeLignes: function (n) { return "Plus de " + n + " lignes de grille : augmentez le pas."; },
    aucuneCourbe: "Aucune courbe à cette équidistance dans l'étendue des altitudes du terrain.",
    colore: function (n, v) { return "Terrain coloré selon " + v + " : " + n + " classes, légende dans le panneau. Le terrain analysé est masqué le temps de l'analyse."; },
    rienARetirer: "Aucune analyse du terrain à retirer.",
    retireeAnalyse: "Analyse retirée : le terrain analysé est de nouveau visible.",
    courbesTracees: function (n, e) { return n + " courbes tracées depuis le terrain, équidistance " + e + "."; },
    grilleTracee: function (n, local) { return "Grille tracée : " + n + " lignes, " + (local ? "axes locaux du dessin (système du projet non déclaré)." : "coordonnées du système du projet."); },
    nomAnalyse: function (v) { return "Analyse du terrain — " + v; },
    nomClasse: function (k, i) { return "Classe " + k + " — " + i; },
    nomCourbesTerrain: function (e) { return "Courbes du terrain — " + e; },
    nomGrille: function (p) { return "Grille de coordonnées — " + p; },
    baliseAnalyse: "Analyse du terrain", baliseCourbes: "Courbes du terrain", baliseGrille: "Grille de coordonnées",
    sous: function (b) { return "moins de " + b; }, dela: function (b) { return b + " et plus"; },
    nonEvaluee: "non évaluée",
    nordAbsent: "orientation non évaluée",
    nordManquant: "Orientation non évaluée : nord non renseigné dans l'Emplacement.",
    horsTerrain: "Hors du terrain analysé.",
    lireConsigne: "Survolez le terrain : altitude, pente et orientation. Cliquez deux points pour le dénivelé ; Échap recommence.",
    lirePoint: function (z, p, o) { return "z " + z + " · pente " + p + " · " + o; },
    lireDenivele: function (dz, d, p) { return "dénivelé " + dz + " · distance " + d + " · pente " + p; },
    orientation: function (s, a) { return "orientée " + s + " (" + a + ")"; },
    plat: "plat",
    resumeCourbes: function (n, e) { return n + " courbes, équidistance " + e; },
    nomFini: "Terrain fini",
    baliseNaturel: "Terrain naturel",
    baliseFini: "Terrain fini",
    sansNaturel: "Aucun terrain naturel : tracez d'abord le terrain depuis les points.",
    groupeOuvert: "Fermez le groupe ouvert en édition : le terrain fini se crée à la racine du dessin.",
    groupeOuvertAnalyse: "Fermez le groupe ouvert en édition : l'analyse du terrain se dessine à la racine du dessin.",
    finiExiste: "Le terrain fini existe déjà.",
    naturelVide: "Le terrain naturel n'a aucune face : rien à copier.",
    finiCree: function (n) { return "Terrain fini créé : copie du terrain naturel (" + n + " triangles). Le terrain naturel est verrouillé et sa balise masquée ; les outils de terrassement agiront sur le terrain fini."; },
    etatNaturel: function (verrou, balise, visible) { return (verrou ? "verrouillé" : "modifiable") + (balise ? ", balise « " + balise + " » " + (visible ? "visible" : "masquée") : ""); },
    etatFini: function (n, balise) { return n + " triangles" + (balise ? ", balise « " + balise + " »" : ""); },
    sansReleve: "Chargez d'abord un relevé.",
    dxfCharge: function (n, k) { return "DXF chargé : " + n + " polylignes" + (k ? ", " + k + (k > 1 ? " points, cercles ou blocs" : " point, cercle ou bloc") : "") + "."; },
    dxfRefuse: "DXF refusé : ",
    uniteLue: function (u, declaree) { return "Coordonnées converties en mètres depuis l'unité " + (declaree ? "déclarée par le fichier" : "choisie") + " : " + u + "."; },
    titreUnite: "Unité du fichier DXF",
    champUnite: "Unité non déclarée : choisissez-la",
    unites: { m: "mètre", dm: "décimètre", cm: "centimètre", mm: "millimètre", ft: "pied", in: "pouce" },
    sansUnite: "l'unité des coordonnées n'est pas déclarée et n'a pas été choisie",
    dxfVide: "aucune ligne ni polyligne dans la section ENTITIES",
    dxfIllisible: "le fichier n'est pas un DXF texte (ASCII) lisible",
    sansDxf: "Chargez d'abord un DXF.",
    tropSegments: function (n) { return "Plus de " + n + " segments : choisissez un seul calque."; },
    courbesPosees: function (n) { return "Courbes posées : " + n + " polylignes."; },
    nomCourbes: function (c) { return "Courbes de niveau — " + c; },
    ignores: function (l) { return "Ignorés : " + l + "."; },
    arrondis: "arrondis de polyligne lus comme des segments droits",
    choisirFace: "Sélectionnez une seule face horizontale.",
    pasHorizontale: "La face choisie n'est pas horizontale.",
    declarerParcelle: "Déclarer la parcelle",
    champRef: "Référence cadastrale",
    champContenance: "Contenance cadastrale (m², vide = inconnue)",
    contenanceInvalide: "La contenance doit être un nombre positif, en m², ou vide.",
    refVide: "La référence cadastrale est attendue.",
    tropParcelles: "Trente parcelles au plus.",
    parcelleDeclaree: function (r) { return "Parcelle « " + r + " » déclarée."; },
    dejaDeclaree: "Cette face est déjà une parcelle déclarée : sa référence et sa contenance sont mises à jour.",
    reunir: "Réunir en unité foncière",
    champNomUnite: "Nom de l'unité foncière",
    nomUniteDefaut: function (refs) { return "Parcelles " + refs.join(", ") + " réunies"; },
    unePlusieurs: "Déclarez au moins deux parcelles pour les réunir.",
    reunies: function (n) { return n + " parcelles réunies."; },
    retiree: "Parcelle retirée.",
    coefficients: "Coefficients de biotope",
    champCoef: function (n) { return "Coefficient — " + n; },
    champPleine: "Matière de pleine terre",
    champArticle: "Référence de l'article",
    champSeuil: "Seuil (vide = aucun)",
    aucune: "aucune",
    tropRevetements: function (n) { return "Plus de " + n + " revêtements : regroupez les matières."; },
    coefInvalide: function (n) { return "Coefficient de « " + n + " » : nombre de 0 à 1, ou vide."; },
    seuilInvalide: "Le seuil doit être un nombre de 0 à 1, ou vide.",
    coefsSaisis: "Coefficients enregistrés.",
    declarerHauteur: "Déclarer la hauteur",
    champH: "Hauteur (m, vide = inconnue)",
    champNiveaux: "Nombre de niveaux (vide = inconnu)",
    hauteurInvalide: "Hauteur et niveaux : nombres positifs, ou vides.",
    hauteursDeclarees: function (n) { return n + (n > 1 ? " emprises déclarées." : " emprise déclarée."); },
    tropEmprises: function (n) { return "Plus de " + n + " emprises : sélectionnez-en moins."; },
    rienAExtruder: "Aucune emprise extrudable : déclarez l'attribut ou saisissez la hauteur (une emprise avec une ouverture n'est pas extrudée).",
    extrudes: function (n, k) { return n + (n > 1 ? " volumes posés" : " volume posé") + (k ? " ; " + k + " non extrudée" + (k > 1 ? "s" : "") : "") + "."; },
    nomVolume: function (h) { return "Volume — " + h + " m"; },
    emprise: function (i) { return "Emprise " + i; },
    srcAttribut: "attribut", srcNiveaux: function (n) { return n + " niveaux"; }, srcUnique: "saisie",
    attributAbsent: "non évaluée (attribut absent)",
    avecCour: "non extrudée (emprise avec une ouverture)",
    op: { terrain: "Tracer le terrain", fini: "Créer le terrain fini", colorer: "Colorer le terrain", retirerAnalyse: "Retirer l'analyse du terrain", courbesTerrain: "Courbes depuis le terrain", grille: "Grille de coordonnées", courbes: "Poser les courbes de niveau", parcelle: "Déclarer une parcelle", unite: "Réunir les parcelles", retirer: "Retirer une parcelle", biotope: "Coefficients de biotope", hauteur: "Déclarer la hauteur des emprises", volumes: "Extruder le contexte" },
  },
  en: {
    onglets: { terrain: "Terrain from points", courbes: "Contour lines", unite: "Land unit", biotope: "Open ground and biotope", volumes: "Context volumes", analyse: "Terrain analysis" },
    champs: { recaler: "Move to the origin", calque: "Layer", source: "Height read from", etage: "Storey height (m)", hauteur: "Single height (m)", terrainAnalyse: "Analysed terrain", analyse: "Colour by", classes: "Slope class limits (%)", tranche: "Band height (m)", equidistance: "Contour interval (m)", pasGrille: "Grid spacing (m)" },
    oui: "yes", non: "no",
    tousCalques: "all layers",
    sources: { attribut: "the declared attribute", niveaux: "the number of levels", unique: "a single height" },
    col: {
      terrain: ["Line", "Reason"],
      courbes: ["Layer", "Polylines", "Elevations"],
      unite: ["Parcel", "Measured area", "Legal area", "Difference"],
      biotope: ["Surface type", "Area", "Factor", "Weighted"],
      volumes: ["Footprint", "Area", "Source", "Height"],
      analyse: ["Class", "Interval", "Plan area", "Share"],
    },
    note: {
      terrain: "Text or CSV file: sections « # points » (x y z, or no. x y z), « # ruptures » and « # contour » (point numbers). Semicolon, tab or space separator.",
      courbes: "DXF of contour lines (GeoData export or other): each polyline is laid at its elevation, in a group. The file's coordinate system and vertical datum are recalled, never converted.",
      unite: "Select a parcel's face, declare it with its cadastral reference and legal area, then join the parcels into a land unit.",
      biotope: "Paint each horizontal surface with a material (open ground, green roof slab, built…), then type the factors of the local regulation.",
      volumes: "Select the footprints (horizontal faces): each one is extruded to its own height, in a group. A footprint without a height is reported, never extruded.",
      analyse: "Colour the terrain by slope or by altitude band (legend below), draw contour lines from the terrain, or a coordinate grid in the project system (local axes when it is not declared). « Read the terrain » gives the height difference and orientation by pointing.",
    },
    encart: {
      terrain: "Elevations are those of the file, unconverted; moving to the origin is noted with its offset.",
      courbes: "Contour lines keep their elevations; moving to the origin is noted with its offset.",
      unite: "The measured area comes from the drawing, the legal area from the deed or the cadastre: the two stay separate.",
      biotope: "The factors are typed from the local regulation, with the article reference; nothing is provided by default.",
      volumes: "The height comes from a declared attribute or a typed value; no height is assumed.",
      analyse: "Classes and spacings are typed; nothing is provided by default. Altitudes are the drawing's (z, in m), slopes come from each triangle of the terrain.",
    },
    vide: {
      terrain: "No survey loaded: « Load the survey ».",
      courbes: "No DXF loaded: « Load the DXF ».",
      unite: "No parcel declared: select its face, then « Declare the parcel ».",
      biotope: "No horizontal surface painted with a material in this context.",
      volumes: "Select one or more footprints (horizontal faces).",
      analyse: "Draw the terrain first (« Terrain from points » tab), then colour it, draw its contour lines or a coordinate grid.",
    },
    res: {
      fichier: "File", points: "Points", ruptures: "Breaklines", contour: "Boundary", altitudes: "Elevations", decalage: "Offset applied",
      triangles: "Triangles", naturel: "Natural terrain", fini: "Finished terrain", analyse: "Analysis shown", terrainAnalyse: "Analysed terrain", altitudesTerrain: "Terrain altitudes", courbesTerrain: "Terrain contour lines", grille: "Coordinate grid", aucune: "none", respectees: "Breaklines kept", airePlan: "Plan area", sansFace: "Triangles left without a face",
      polylignes: "Polylines", segments: "Segments", repere: "Horizontal coordinate system", referenceVerticale: "Vertical datum", source: "Source", equidistance: "Interval",
      unite: "Land unit", mesuree: "Total measured area", contenance: "Total legal area",
      pleineTerre: "Open ground", biotope: "Biotope factor", seuil: function (a) { return a ? "Threshold typed (" + a + ")" : "Threshold typed"; },
      emprises: "Footprints", extrudables: "Can be extruded", sansHauteur: "Cannot be extruded",
    },
    oui1: "yes", aucun: "none", nonEvalue: "not assessed", nonEvaluee: "not assessed",
    marge: function (v) { return "margin " + v; }, manque: function (v) { return "short by " + v; },
    total: "Total",
    effacee: "face erased",
    lu: { fermee: "closed" },
    motifs: {
      illisible: "unreadable line", doublon: "point number already read", confondu: "point at the same plan position as another", inconnu: function (n) { return "unknown point « " + n + " »"; },
      court: "fewer than two points", tropDeRuptures: function (n) { return "beyond " + n + " breaklines: not taken into account"; }, contourCourt: "boundary of fewer than three points", contourDouble: "only one boundary is read",
    },
    trop: function (n) { return "More than " + n + " points: thin out the survey (the drawing would stay too heavy)."; },
    pasAssez: "Fewer than three points read: nothing to triangulate.",
    releveCharge: function (n) { return "Survey loaded: " + n + " points."; },
    releveRefuse: "Survey refused: ",
    alignes: "The points are aligned: no triangle.",
    terrainTrace: function (t) { return "Terrain drawn: " + t + " triangles."; },
    nomTerrain: "Natural terrain",
    // Terrain analysis (family F09, lot 1)
    naturel: "natural terrain", fini: "finished terrain",
    valeursAnalyse: { pente: "slope", altitude: "altitude" },
    sansTerrain: "No terrain: first draw the terrain from the points.",
    classesVides: "Type the slope class limits, in %, separated by semicolons (for example 5; 10; 20).",
    classesInvalides: "Class limits: increasing positive numbers, in %, separated by semicolons.",
    trancheInvalide: "Band height: a positive number, in metres.",
    tropDeClasses: function (n) { return "More than " + n + " classes: increase the band height or reduce the number of limits."; },
    equidistanceInvalide: "Contour interval: a positive number, in metres.",
    pasInvalide: "Grid spacing: a positive number, in metres.",
    tropDeCourbes: function (n) { return "More than " + n + " contour segments: increase the interval."; },
    tropDeTriangles: function (n) { return "More than " + n + " triangles: the terrain is too heavy for this analysis."; },
    tropDeLignes: function (n) { return "More than " + n + " grid lines: increase the spacing."; },
    aucuneCourbe: "No contour line at this interval within the terrain's altitude range.",
    colore: function (n, v) { return "Terrain coloured by " + v + ": " + n + " classes, legend in the panel. The analysed terrain is hidden while the analysis is shown."; },
    rienARetirer: "No terrain analysis to remove.",
    retireeAnalyse: "Analysis removed: the analysed terrain is visible again.",
    courbesTracees: function (n, e) { return n + " contour lines drawn from the terrain, interval " + e + "."; },
    grilleTracee: function (n, local) { return "Grid drawn: " + n + " lines, " + (local ? "local drawing axes (project system not declared)." : "project system coordinates."); },
    nomAnalyse: function (v) { return "Terrain analysis — " + v; },
    nomClasse: function (k, i) { return "Class " + k + " — " + i; },
    nomCourbesTerrain: function (e) { return "Terrain contour lines — " + e; },
    nomGrille: function (p) { return "Coordinate grid — " + p; },
    baliseAnalyse: "Terrain analysis", baliseCourbes: "Terrain contour lines", baliseGrille: "Coordinate grid",
    sous: function (b) { return "under " + b; }, dela: function (b) { return b + " and over"; },
    nonEvaluee: "not evaluated",
    nordAbsent: "orientation not evaluated",
    nordManquant: "Orientation not evaluated: north not set in the Location.",
    horsTerrain: "Outside the analysed terrain.",
    lireConsigne: "Hover the terrain: altitude, slope and orientation. Click two points for the height difference; Esc starts again.",
    lirePoint: function (z, p, o) { return "z " + z + " · slope " + p + " · " + o; },
    lireDenivele: function (dz, d, p) { return "height difference " + dz + " · distance " + d + " · slope " + p; },
    orientation: function (s, a) { return "facing " + s + " (" + a + ")"; },
    plat: "flat",
    resumeCourbes: function (n, e) { return n + " lines, interval " + e; },
    nomFini: "Finished terrain",
    baliseNaturel: "Natural terrain",
    baliseFini: "Finished terrain",
    sansNaturel: "No natural terrain: first draw the terrain from the points.",
    groupeOuvert: "Close the group open for editing: the finished terrain is created at the root of the drawing.",
    groupeOuvertAnalyse: "Close the group open for editing: the terrain analysis is drawn at the root of the drawing.",
    finiExiste: "The finished terrain already exists.",
    naturelVide: "The natural terrain has no face: nothing to copy.",
    finiCree: function (n) { return "Finished terrain created: copy of the natural terrain (" + n + " triangles). The natural terrain is locked and its tag hidden; the earthwork tools will act on the finished terrain."; },
    etatNaturel: function (verrou, balise, visible) { return (verrou ? "locked" : "editable") + (balise ? ", tag « " + balise + " » " + (visible ? "shown" : "hidden") : ""); },
    etatFini: function (n, balise) { return n + " triangles" + (balise ? ", tag « " + balise + " »" : ""); },
    sansReleve: "Load a survey first.",
    dxfCharge: function (n, k) { return "DXF loaded: " + n + " polylines" + (k ? ", " + k + (k > 1 ? " points, circles or blocks" : " point, circle or block") : "") + "."; },
    dxfRefuse: "DXF refused: ",
    uniteLue: function (u, declaree) { return "Coordinates converted to metres from the " + (declaree ? "unit declared by the file" : "chosen unit") + ": " + u + "."; },
    titreUnite: "DXF file unit",
    champUnite: "Unit not declared: choose it",
    unites: { m: "metre", dm: "decimetre", cm: "centimetre", mm: "millimetre", ft: "foot", in: "inch" },
    sansUnite: "the coordinate unit is not declared and was not chosen",
    dxfVide: "no line or polyline in the ENTITIES section",
    dxfIllisible: "the file is not a readable text (ASCII) DXF",
    sansDxf: "Load a DXF first.",
    tropSegments: function (n) { return "More than " + n + " segments: choose a single layer."; },
    courbesPosees: function (n) { return "Contour lines laid: " + n + " polylines."; },
    nomCourbes: function (c) { return "Contour lines — " + c; },
    ignores: function (l) { return "Ignored: " + l + "."; },
    arrondis: "polyline arcs read as straight segments",
    choisirFace: "Select a single horizontal face.",
    pasHorizontale: "The chosen face is not horizontal.",
    declarerParcelle: "Declare the parcel",
    champRef: "Cadastral reference",
    champContenance: "Legal area (m², empty = unknown)",
    contenanceInvalide: "The legal area must be a positive number, in m², or empty.",
    refVide: "The cadastral reference is expected.",
    tropParcelles: "Thirty parcels at most.",
    parcelleDeclaree: function (r) { return "Parcel « " + r + " » declared."; },
    dejaDeclaree: "This face is already a declared parcel: its reference and legal area are updated.",
    reunir: "Join into a land unit",
    champNomUnite: "Name of the land unit",
    nomUniteDefaut: function (refs) { return "Parcels " + refs.join(", ") + " joined"; },
    unePlusieurs: "Declare at least two parcels to join them.",
    reunies: function (n) { return n + " parcels joined."; },
    retiree: "Parcel removed.",
    coefficients: "Biotope factors",
    champCoef: function (n) { return "Factor — " + n; },
    champPleine: "Open ground material",
    champArticle: "Article reference",
    champSeuil: "Threshold (empty = none)",
    aucune: "none",
    tropRevetements: function (n) { return "More than " + n + " surface types: group the materials."; },
    coefInvalide: function (n) { return "Factor of « " + n + " »: number from 0 to 1, or empty."; },
    seuilInvalide: "The threshold must be a number from 0 to 1, or empty.",
    coefsSaisis: "Factors saved.",
    declarerHauteur: "Declare the height",
    champH: "Height (m, empty = unknown)",
    champNiveaux: "Number of levels (empty = unknown)",
    hauteurInvalide: "Height and levels: positive numbers, or empty.",
    hauteursDeclarees: function (n) { return n + (n > 1 ? " footprints declared." : " footprint declared."); },
    tropEmprises: function (n) { return "More than " + n + " footprints: select fewer."; },
    rienAExtruder: "No footprint can be extruded: declare the attribute or type the height (a footprint with an opening is not extruded).",
    extrudes: function (n, k) { return n + (n > 1 ? " volumes laid" : " volume laid") + (k ? "; " + k + " not extruded" : "") + "."; },
    nomVolume: function (h) { return "Volume — " + h + " m"; },
    emprise: function (i) { return "Footprint " + i; },
    srcAttribut: "attribute", srcNiveaux: function (n) { return n + " levels"; }, srcUnique: "typed",
    attributAbsent: "not assessed (attribute missing)",
    avecCour: "not extruded (footprint with an opening)",
    op: { terrain: "Draw the terrain", fini: "Create the finished terrain", colorer: "Colour the terrain", retirerAnalyse: "Remove the terrain analysis", courbesTerrain: "Contour lines from the terrain", grille: "Coordinate grid", courbes: "Lay the contour lines", parcelle: "Declare a parcel", unite: "Join the parcels", retirer: "Remove a parcel", biotope: "Biotope factors", hauteur: "Declare the footprints' height", volumes: "Extrude the context" },
  },
};
// ——— Poser et voirie (famille F09, lot 2 ; le drapage est la commande draper-trace) : textes ajoutés aux deux langues.
(function () {
  var fr = T.fr, en = T.en;
  fr.onglets.draper = "Poser et voirie";
  en.onglets.draper = "Place and road";
  fr.champs.terrainDraper = "Terrain de référence";
  en.champs.terrainDraper = "Reference terrain";
  fr.champs.chaussee = "Largeur de la chaussée (m)";
  en.champs.chaussee = "Carriageway width (m)";
  fr.champs.trottoir = "Largeur de chaque trottoir (m)";
  en.champs.trottoir = "Width of each footway (m)";
  fr.champs.bordure = "Hauteur de bordure (m)";
  en.champs.bordure = "Kerb height (m)";
  fr.champs.devers = "Dévers de la chaussée (%)";
  en.champs.devers = "Carriageway crossfall (%)";
  fr.col.draper = ["Résultat", "Valeur"];
  en.col.draper = ["Result", "Value"];
  fr.note.draper = "Drapez sur le terrain les lignes choisies (le tracé suit le relief, coupé à chaque arête du terrain), posez les objets choisis sur le relief, ou balayez un profil de voirie le long d'une ligne choisie.";
  en.note.draper = "Drape the chosen lines on the terrain (the path follows the relief, cut at each terrain edge), place the chosen objects on the relief, or sweep a road profile along a chosen line.";
  fr.encart.draper = "Les dimensions du profil sont saisies ; rien n'est fourni par défaut. Le terrain n'est jamais modifié : le tracé drapé et la voirie sont des groupes à part ; une ligne d'origine reste en place.";
  en.encart.draper = "The profile's dimensions are typed; nothing is provided by default. The terrain is never modified: the draped path and the road are separate groups; an original line stays in place.";
  fr.vide.draper = "Tracez d'abord le terrain (onglet « Terrain depuis des points »), puis choisissez des lignes ou des objets dans le dessin.";
  en.vide.draper = "Draw the terrain first (« Terrain from points » tab), then choose lines or objects in the drawing.";
  fr.op.poser = "Poser sur le terrain";
  en.op.poser = "Place on the terrain";
  fr.op.voirie = "Profil de voirie";
  en.op.voirie = "Road profile";
  var D = {
    fr: {
      groupeOuvert: "Fermez le groupe ouvert en édition : le drapé et la pose se font à la racine du dessin.",
      sansObjets: "Choisissez d'abord des groupes ou des composants dans le dessin (le terrain lui-même n'est pas posé).",
      sansAxe: "Choisissez d'abord la ligne de l'axe de la voie (une suite de lignes bout à bout).",
      axeNonContinu: "L'axe de la voie doit être une seule suite de lignes bout à bout, ouverte, sans embranchement.",
      poser: function (n, h, v) { return n + (n > 1 ? " objets posés" : " objet posé") + " sur le terrain" + (h ? " ; " + h + " hors du terrain, laissé" + (h > 1 ? "s" : "") + " en place" : "") + (v ? " ; " + v + " verrouillé" + (v > 1 ? "s" : "") + ", non déplacé" + (v > 1 ? "s" : "") : "") + "."; },
      rienAPoser: "Aucun objet choisi n'est au-dessus du terrain (ou tous sont verrouillés) : rien n'est déplacé.",
      dejaPoses: "Les objets choisis sont déjà posés sur le terrain.",
      chausseeInvalide: "Saisissez la largeur de la chaussée : un nombre de mètres plus grand que zéro.",
      trottoirInvalide: "Saisissez la largeur de chaque trottoir : un nombre de mètres, 0 pour une voie sans trottoir.",
      bordureInvalide: "Saisissez la hauteur de bordure : un nombre de mètres, 0 pour des trottoirs au niveau de la chaussée.",
      deversInvalide: "Saisissez le dévers de la chaussée : un pourcentage de 0 à 10.",
      axeHorsTerrain: "L'axe de la voie sort du terrain : choisissez un axe entièrement au-dessus du terrain.",
      voirie: function (l, p) { return "Profil de voirie balayé sur " + l + " le long de l'axe drapé ; pente en long jusqu'à " + p + ". Le terrain n'est pas modifié."; },
      nomVoirie: function (c) { return "Voirie — chaussée " + c; },
      nomChaussee: "Chaussée",
      nomTrottoirs: "Trottoirs et bordures",
      baliseVoirie: "Voirie",
      res: { selection: "Sélection", terrain: "Terrain de référence", voirie: "Dernière voirie" },
      selection: function (l, o) { return l + (l > 1 ? " lignes" : " ligne") + ", " + o + (o > 1 ? " objets" : " objet"); },
      resumeVoirie: function (l, p) { return l + ", pente en long " + p + " au plus"; },
    },
    en: {
      groupeOuvert: "Close the group open for editing: draping and placing happen at the root of the drawing.",
      sansObjets: "Choose groups or components first in the drawing (the terrain itself is not placed).",
      sansAxe: "Choose the line of the road's axis first (a chain of lines end to end).",
      axeNonContinu: "The road's axis must be a single open chain of lines end to end, without branches.",
      poser: function (n, h, v) { return n + (n > 1 ? " objects placed" : " object placed") + " on the terrain" + (h ? "; " + h + " outside the terrain, left in place" : "") + (v ? "; " + v + " locked, not moved" : "") + "."; },
      rienAPoser: "No chosen object is above the terrain (or all are locked): nothing is moved.",
      dejaPoses: "The chosen objects already sit on the terrain.",
      chausseeInvalide: "Type the carriageway width: a number of metres greater than zero.",
      trottoirInvalide: "Type the width of each footway: a number of metres, 0 for a road without footways.",
      bordureInvalide: "Type the kerb height: a number of metres, 0 for footways level with the carriageway.",
      deversInvalide: "Type the carriageway crossfall: a percentage from 0 to 10.",
      axeHorsTerrain: "The road's axis leaves the terrain: choose an axis entirely above the terrain.",
      voirie: function (l, p) { return "Road profile swept over " + l + " along the draped axis; longitudinal slope up to " + p + ". The terrain is not modified."; },
      nomVoirie: function (c) { return "Road — carriageway " + c; },
      nomChaussee: "Carriageway",
      nomTrottoirs: "Footways and kerbs",
      baliseVoirie: "Road",
      res: { selection: "Selection", terrain: "Reference terrain", voirie: "Last road" },
      selection: function (l, o) { return l + (l > 1 ? " lines" : " line") + ", " + o + (o > 1 ? " objects" : " object"); },
      resumeVoirie: function (l, p) { return l + ", longitudinal slope up to " + p; },
    },
  };
  fr.draper = D.fr;
  en.draper = D.en;
})();
// ——— Périmètre et arbres (famille F09, lot 3) : textes ajoutés aux deux langues.
(function () {
  var fr = T.fr, en = T.en;
  fr.onglets.perimetre = "Périmètre et arbres";
  en.onglets.perimetre = "Perimeter and trees";
  fr.champs.horsPerimetre = "Hors du périmètre";
  en.champs.horsPerimetre = "Outside the perimeter";
  fr.champs.calqueArbres = "Calque des arbres (DXF)";
  en.champs.calqueArbres = "Tree layer (DXF)";
  fr.col.perimetre = ["Arbre", "Houppier", "Hauteur", "Tronc"];
  en.col.perimetre = ["Tree", "Crown", "Height", "Trunk"];
  fr.note.perimetre = "Choisissez un contour fermé (une face, ou des lignes en boucle) pour rogner le terrain et le contexte au périmètre d'étude. Les arbres du relevé viennent du DXF chargé dans l'onglet « Courbes de niveau » : choisissez leur calque.";
  en.note.perimetre = "Choose a closed outline (a face, or lines in a loop) to trim the terrain and the context to the study perimeter. The survey's trees come from the DXF loaded in the « Contour lines » tab: choose their layer.";
  fr.encart.perimetre = "Rien n'est perdu en « masquer » : la part hors du périmètre reste dans le dessin, sur la balise « Hors périmètre » masquée. Les tailles des arbres sont lues dans leurs attributs (en mètres) ou le diamètre du cercle ; une taille absente n'est jamais devinée.";
  en.encart.perimetre = "Nothing is lost with « hide »: the part outside the perimeter stays in the drawing, on the hidden « Outside the perimeter » tag. Tree sizes are read from their attributes (in metres) or the circle's diameter; a missing size is never guessed.";
  fr.vide.perimetre = "Tracez d'abord le terrain, ou chargez le DXF du relevé (onglet « Courbes de niveau »).";
  en.vide.perimetre = "Draw the terrain first, or load the survey's DXF (« Contour lines » tab).";
  fr.op.rogner = "Rogner selon un périmètre";
  en.op.rogner = "Trim to a perimeter";
  fr.op.arbres = "Arbres existants";
  en.op.arbres = "Existing trees";
  fr.perimetre = {
    groupeOuvert: "Fermez le groupe ouvert en édition : le périmètre et les arbres se traitent à la racine du dessin.",
    sansContour: "Choisissez d'abord le contour du périmètre : une face sans trou, ou des lignes formant une seule boucle fermée.",
    rienDehors: "Rien ne dépasse du périmètre : ni terrain ni objet à rogner.",
    terrainDehors: "Le terrain est entièrement hors du périmètre : choisissez un contour qui le recoupe.",
    rogne: function (t, o, c, m) { return "Périmètre appliqué : " + t + (t > 1 ? " terrains coupés" : " terrain coupé") + ", " + o + (o > 1 ? " objets" : " objet") + " hors du périmètre " + (m ? "masqué" + (o > 1 ? "s" : "") + " (balise « Hors périmètre »)" : "effacé" + (o > 1 ? "s" : "")) + (c ? " ; " + c + " à cheval, gardé" + (c > 1 ? "s" : "") : "") + "."; },
    baliseHors: "Hors périmètre",
    nomHors: function (n) { return n + " — hors périmètre"; },
    masquer: "masquer (balise « Hors périmètre »)",
    effacer: "effacer",
    sansDxf: "Chargez d'abord le DXF du relevé (onglet « Courbes de niveau »).",
    sansCalque: "Choisissez le calque des arbres : un calque du DXF qui porte des points, des cercles ou des blocs.",
    tropArbres: function (n) { return "Plus de " + n + " arbres sur ce calque : posez-les en plusieurs fois."; },
    arbresHors: "Aucun arbre du calque n'est au-dessus du terrain : rien n'est posé.",
    arbres: function (n, nd, h) { return (n ? n + (n > 1 ? " arbres posés" : " arbre posé") + " à la cote du terrain" : "Aucun arbre dimensionné") + (nd ? " ; " + nd + " non dimensionné" + (nd > 1 ? "s" : "") + " (texte à leur place)" : "") + (h ? " ; " + h + " hors du terrain, non posé" + (h > 1 ? "s" : "") : "") + "."; },
    nomArbre: function (d, h) { return "Arbre — houppier " + d + " · " + h; },
    nomArbres: "Arbres existants",
    baliseArbres: "Arbres existants",
    matHouppier: "Houppier",
    matTronc: "Tronc",
    nonDimensionne: "Arbre non dimensionné",
    nonEvalue: "non évalué",
    res: { terrain: "Terrain de référence", dxf: "Relevé DXF", arbres: "Derniers arbres" },
    resumeArbres: function (n, nd) { return n + " posé" + (n > 1 ? "s" : "") + (nd ? ", " + nd + " non dimensionné" + (nd > 1 ? "s" : "") : ""); },
  };
  en.perimetre = {
    groupeOuvert: "Close the group open for editing: the perimeter and the trees are handled at the root of the drawing.",
    sansContour: "Choose the perimeter's outline first: a face without holes, or lines forming a single closed loop.",
    rienDehors: "Nothing extends beyond the perimeter: no terrain or object to trim.",
    terrainDehors: "The terrain lies entirely outside the perimeter: choose an outline that overlaps it.",
    rogne: function (t, o, c, m) { return "Perimeter applied: " + t + (t > 1 ? " terrains cut" : " terrain cut") + ", " + o + (o > 1 ? " objects" : " object") + " outside the perimeter " + (m ? "hidden (« Outside the perimeter » tag)" : "erased") + (c ? "; " + c + " straddling, kept" : "") + "."; },
    baliseHors: "Outside the perimeter",
    nomHors: function (n) { return n + " — outside the perimeter"; },
    masquer: "hide (« Outside the perimeter » tag)",
    effacer: "erase",
    sansDxf: "Load the survey's DXF first (« Contour lines » tab).",
    sansCalque: "Choose the tree layer: a DXF layer carrying points, circles or blocks.",
    tropArbres: function (n) { return "More than " + n + " trees on this layer: place them in several goes."; },
    arbresHors: "No tree of the layer is above the terrain: nothing is placed.",
    arbres: function (n, nd, h) { return (n ? n + (n > 1 ? " trees placed" : " tree placed") + " at the terrain's level" : "No sized tree") + (nd ? "; " + nd + " not sized (text in their place)" : "") + (h ? "; " + h + " outside the terrain, not placed" : "") + "."; },
    nomArbre: function (d, h) { return "Tree — crown " + d + " · " + h; },
    nomArbres: "Existing trees",
    baliseArbres: "Existing trees",
    matHouppier: "Crown",
    matTronc: "Trunk",
    nonDimensionne: "Tree not sized",
    nonEvalue: "not assessed",
    res: { terrain: "Reference terrain", dxf: "Survey DXF", arbres: "Last trees" },
    resumeArbres: function (n, nd) { return n + " placed" + (nd ? ", " + nd + " not sized" : ""); },
  };
})();
// ——— Ratios d'urbanisme (famille F09, lot 4) : textes ajoutés aux deux langues.
(function () {
  var fr = T.fr, en = T.en;
  fr.onglets.ratios = "Ratios d'urbanisme";
  en.onglets.ratios = "Planning ratios";
  fr.champs.baliseProjet = "Volumes du projet (balise)";
  en.champs.baliseProjet = "Project volumes (tag)";
  fr.col.ratios = ["Ratio", "Projet", "Règle", "État"];
  en.col.ratios = ["Ratio", "Project", "Rule", "Status"];
  fr.note.ratios = "Chaque ratio du projet rapporté au terrain (l'unité foncière mesurée) est comparé à la règle de la table chargée : maximum pour l'emprise et la densité, minimum pour la pleine terre.";
  en.note.ratios = "Each project ratio over the site (the measured land unit) is compared with the rule of the loaded table: a maximum for footprint and density, a minimum for open ground.";
  fr.encart.ratios = "Aucune règle n'est fournie par défaut : la table (commune, version, date, source de chaque valeur) est chargée et archivée. La surface coupée des niveaux approche la densité ; ce n'est pas la surface de plancher au sens du code de l'urbanisme. Une valeur ou une règle absente est « non évaluée ».";
  en.encart.ratios = "No rule is provided by default: the table (municipality, version, date, source of each value) is loaded and archived. The area cut at each storey approximates density; it is not the statutory floor area. A missing value or rule is « not assessed ».";
  fr.vide.ratios = "Déclarez d'abord l'unité foncière (onglet « Unité foncière »).";
  en.vide.ratios = "Declare the land unit first (« Land unit » tab).";
  fr.op.reglesUrbanisme = "Table des règles d'urbanisme";
  en.op.reglesUrbanisme = "Planning rules table";
  var R = {
    fr: {
      ratios: { emprise: "Emprise au sol / terrain", densite: "Surface coupée des niveaux / terrain", pleineTerre: "Pleine terre / terrain" },
      etats: { conforme: "Conforme", hors: "Hors règle", nonEvalue: "Non évalué" },
      maximum: function (v) { return "≤ " + v; },
      minimum: function (v) { return "≥ " + v; },
      nonRelue: "non relue",
      sansRegle: "–",
      aucuneBalise: "–",
      res: { terrain: "Terrain (unité foncière mesurée)", emprise: "Emprise au sol", surface: "Surface coupée des niveaux", pleineTerre: "Pleine terre", table: "Table de règles", hauteurCoupe: "Hauteur de coupe" },
      table: function (t) { return (t.commune || "–") + (t.zone ? " · " + t.zone : "") + " · v" + t.version + " · " + t.date; },
      sansTable: "aucune chargée",
      raisons: { balise: "choisissez la balise des volumes du projet", niveaux: "aucun niveau déclaré", coupe: "hauteur de coupe absente de la table", pleineTerre: "revêtement de pleine terre non désigné (onglet « Pleine terre et biotope »)" },
      reglesChargees: function (n) { return "Table de règles chargée et archivée : " + n + (n > 1 ? " règles lues." : " règle lue."); },
      reglesRefusees: "Table de règles refusée : ",
      archiveRefusee: "Le fichier n'a pas pu être archivé : la table n'est pas chargée.",
      erreurs: {
        json: "le fichier n'est pas un JSON lisible.",
        format: "le format attendu est « fadi-regles-urbanisme/1 ».",
        entete: "commune, version et date (AAAA-MM-JJ) sont obligatoires.",
        regle: function (k) { return "la règle « " + k + " » doit avoir une valeur (nombre positif, au plus 100 pour un pourcentage) et une source."; },
        vide: "aucune règle n'a de valeur.",
      },
      modeleEnregistre: "Modèle de table enregistré : remplissez les valeurs et leurs sources, puis chargez-le.",
      fichierModele: "modele-regles-urbanisme.json",
      fichierCsv: "ratios-urbanisme.csv",
      exporte: "Tableau des ratios exporté.",
      csvEntete: "Ratio;Projet;Règle;Source;Relue;État",
      csvQuantites: "Quantité;Valeur",
      oui: "oui",
      non: "non",
      unites: { emprise: "% du terrain, maximum", densite: "m² de surface coupée par m² de terrain, maximum", pleineTerre: "% du terrain, minimum", hauteurCoupe: "m au-dessus de chaque niveau" },
    },
    en: {
      ratios: { emprise: "Footprint / site", densite: "Area cut at each storey / site", pleineTerre: "Open ground / site" },
      etats: { conforme: "Compliant", hors: "Outside the rule", nonEvalue: "Not assessed" },
      maximum: function (v) { return "≤ " + v; },
      minimum: function (v) { return "≥ " + v; },
      nonRelue: "not reviewed",
      sansRegle: "–",
      aucuneBalise: "–",
      res: { terrain: "Site (measured land unit)", emprise: "Footprint", surface: "Area cut at each storey", pleineTerre: "Open ground", table: "Rules table", hauteurCoupe: "Cut height" },
      table: function (t) { return (t.commune || "–") + (t.zone ? " · " + t.zone : "") + " · v" + t.version + " · " + t.date; },
      sansTable: "none loaded",
      raisons: { balise: "choose the tag of the project volumes", niveaux: "no storey declared", coupe: "cut height missing from the table", pleineTerre: "open-ground finish not designated (« Open ground and biotope » tab)" },
      reglesChargees: function (n) { return "Rules table loaded and archived: " + n + (n > 1 ? " rules read." : " rule read."); },
      reglesRefusees: "Rules table refused: ",
      archiveRefusee: "The file could not be archived: the table is not loaded.",
      erreurs: {
        json: "the file is not readable JSON.",
        format: "the expected format is « fadi-regles-urbanisme/1 ».",
        entete: "municipality, version and date (YYYY-MM-DD) are required.",
        regle: function (k) { return "the rule « " + k + " » needs a value (a positive number, at most 100 for a percentage) and a source."; },
        vide: "no rule has a value.",
      },
      modeleEnregistre: "Table template saved: fill in the values and their sources, then load it.",
      fichierModele: "planning-rules-template.json",
      fichierCsv: "planning-ratios.csv",
      exporte: "Ratios table exported.",
      csvEntete: "Ratio;Project;Rule;Source;Reviewed;Status",
      csvQuantites: "Quantity;Value",
      oui: "yes",
      non: "no",
      unites: { emprise: "% of the site, maximum", densite: "m² of cut area per m² of site, maximum", pleineTerre: "% of the site, minimum", hauteurCoupe: "m above each storey" },
    },
  };
  fr.ratios = R.fr;
  en.ratios = R.en;
})();
// ——— Retoucher le terrain (famille F09, lot 5) : textes ajoutés aux deux langues.
(function () {
  var fr = T.fr, en = T.en;
  fr.onglets.retouches = "Retouches du terrain";
  en.onglets.retouches = "Terrain edits";
  fr.champs.retouche = "Au pointage (outil Maj+T, M)";
  en.champs.retouche = "By pointing (tool Shift+T, M)";
  fr.col.retouches = ["", ""];
  en.col.retouches = ["", ""];
  fr.note.retouches = "Retouchez le terrain fini : la cote d'un sommet ou une arête retournée au pointage (outil Maj+T, M), ou une rupture imposée le long des lignes choisies (pied ou crête de talus, bordure, fil d'eau) : elle prend la cote des lignes.";
  en.note.retouches = "Edit the finished terrain: a vertex level or a flipped edge by pointing (tool Shift+T, M), or a breakline forced along the chosen lines (toe or crest of slope, kerb, gutter): it takes the lines' level.";
  fr.encart.retouches = "Seul le terrain fini se retouche ; le terrain naturel reste celui du relevé. Chaque retouche se fait en un pas, annulable ; les analyses posées avant sont à refaire.";
  en.encart.retouches = "Only the finished terrain is edited; the natural terrain stays as surveyed. Each edit is one undoable step; analyses laid before must be redone.";
  fr.op.coteSommet = "Cote d'un sommet du terrain";
  en.op.coteSommet = "Terrain vertex level";
  fr.op.retourner = "Retourner une arête du terrain";
  en.op.retourner = "Flip a terrain edge";
  fr.op.rupture = "Imposer une rupture";
  en.op.rupture = "Force a breakline";
  var R = {
    fr: {
      groupeOuvert: "Fermez le groupe ouvert en édition : le terrain se retouche à la racine du dessin.",
      sansFini: "Créez d'abord le terrain fini (Maj+T, Maj+F) : le terrain naturel n'est jamais retouché.",
      modeSommet: "Cote d'un sommet",
      modeArete: "Retourner une arête",
      consigneSans: "Aucun terrain fini à retoucher.",
      horsTerrain: "Survolez le terrain fini.",
      consigneSommet: "Cliquez un sommet du terrain fini pour saisir sa cote.",
      consigneArete: "Cliquez une arête du terrain fini pour la retourner.",
      sommet: function (z) { return "sommet · z " + z; },
      areteRetourner: "retourner cette arête",
      areteBord: "Arête du bord du terrain : elle ne se retourne pas.",
      areteConcave: "Les deux triangles de cette arête ne forment pas un quadrilatère convexe : elle ne se retourne pas.",
      areteConcaveCourt: "quadrilatère non convexe : ne se retourne pas",
      titreCote: "Cote du sommet",
      champCote: "Cote (m)",
      coteInvalide: "Saisissez la cote du sommet : un nombre de mètres.",
      coteFixee: function (a, b) { return "Sommet porté de " + a + " à " + b + "."; },
      retournee: "Arête retournée.",
      sansLignes: "Choisissez d'abord les lignes de la rupture dans le dessin.",
      ruptureDehors: "Une extrémité des lignes choisies est hors du terrain fini : une rupture reste sur le terrain.",
      ruptureImposee: function (n, m) { return (n === m ? (m > 1 ? m + " segments de rupture imposés" : "Segment de rupture imposé") : n + " segments de rupture sur " + m + " imposés") + ", à la cote des lignes."; },
      res: { terrain: "Terrain retouché", sommets: "Sommets", triangles: "Triangles", altitudes: "Altitudes" },
    },
    en: {
      groupeOuvert: "Close the group open for editing: the terrain is edited at the root of the drawing.",
      sansFini: "Create the finished terrain first (Shift+T, Shift+F): the natural terrain is never edited.",
      modeSommet: "Vertex level",
      modeArete: "Flip an edge",
      consigneSans: "No finished terrain to edit.",
      horsTerrain: "Hover over the finished terrain.",
      consigneSommet: "Click a vertex of the finished terrain to type its level.",
      consigneArete: "Click an edge of the finished terrain to flip it.",
      sommet: function (z) { return "vertex · z " + z; },
      areteRetourner: "flip this edge",
      areteBord: "Edge on the terrain's boundary: it cannot be flipped.",
      areteConcave: "The two triangles of this edge do not form a convex quadrilateral: it cannot be flipped.",
      areteConcaveCourt: "non-convex quadrilateral: cannot be flipped",
      titreCote: "Vertex level",
      champCote: "Level (m)",
      coteInvalide: "Type the vertex level: a number of metres.",
      coteFixee: function (a, b) { return "Vertex moved from " + a + " to " + b + "."; },
      retournee: "Edge flipped.",
      sansLignes: "Choose the breakline's lines in the drawing first.",
      ruptureDehors: "An end of the chosen lines is outside the finished terrain: a breakline stays on the terrain.",
      ruptureImposee: function (n, m) { return (n === m ? (m > 1 ? m + " breakline segments forced" : "Breakline segment forced") : n + " of " + m + " breakline segments forced") + ", at the lines' level."; },
      res: { terrain: "Edited terrain", sommets: "Vertices", triangles: "Triangles", altitudes: "Levels" },
    },
  };
  fr.retouches = R.fr;
  en.retouches = R.en;
})();
// ——— Terrasser (famille F09, lot 6) : textes ajoutés aux deux langues.
(function () {
  var fr = T.fr, en = T.en;
  fr.onglets.terrassement = "Terrassement";
  en.onglets.terrassement = "Earthworks";
  fr.champs.cotePlateforme = "Cote de la plateforme (m)";
  en.champs.cotePlateforme = "Platform level (m)";
  fr.champs.talusDeblai = "Talus en déblai : base pour 1 m de haut";
  en.champs.talusDeblai = "Cut slope: run per 1 m of rise";
  fr.champs.talusRemblai = "Talus en remblai : base pour 1 m de haut";
  en.champs.talusRemblai = "Fill slope: run per 1 m of rise";
  fr.col.terrassement = ["Volume", "m³"];
  en.col.terrassement = ["Volume", "m³"];
  fr.note.terrassement = "Posez une plateforme sur l'emprise choisie (une face, ou des lignes en boucle) à la cote saisie, raccordée au terrain par des talus en déblai et en remblai. Les volumes comparent le terrain fini au terrain naturel ; la cote d'équilibre est celle qui égalise déblais et remblais.";
  en.note.terrassement = "Lay a platform on the chosen footprint (a face, or lines in a loop) at the typed level, joined to the terrain by cut and fill slopes. The volumes compare the finished terrain with the natural terrain; the balance level is the one that evens out cut and fill.";
  fr.encart.terrassement = "Seul le terrain fini est terrassé ; le terrain naturel reste celui du relevé. Les talus sont tracés par anneaux autour de l'emprise : leur pied suit le terrain à l'écart d'un anneau près. Les volumes sont exacts entre les deux surfaces.";
  en.encart.terrassement = "Only the finished terrain is graded; the natural terrain stays as surveyed. Slopes are built in rings around the footprint: their toe follows the terrain to within one ring. Volumes are exact between the two surfaces.";
  fr.op.plateforme = "Poser une plateforme";
  en.op.plateforme = "Lay a platform";
  var R = {
    fr: {
      sansEmprise: "Choisissez d'abord l'emprise de la plateforme : une face sans trou, ou des lignes en boucle.",
      coteAbsente: "Saisissez la cote de la plateforme, ou faites proposer la cote d'équilibre.",
      talusAbsent: "Saisissez la base des talus en déblai et en remblai pour 1 m de haut : des nombres plus grands que zéro.",
      emprisDehors: "L'emprise sort du terrain fini : une plateforme se pose sur le terrain.",
      tropDePoints: function (n) { return "Talus trop étendus (plus de " + n + " points) : choisissez une emprise plus petite ou des talus plus raides."; },
      posee: function (c, a) { return "Plateforme posée à " + c + " (" + a + "), talus raccordés au terrain fini."; },
      sansNaturel: "Aucun terrain naturel : les volumes comparent le terrain fini au terrain naturel.",
      volumes: function (d, r) { return "Volumes : déblai " + d + ", remblai " + r + "."; },
      equilibre: function (c) { return "Cote d'équilibre proposée : " + c + ". Elle est placée dans le champ ; posez la plateforme pour l'appliquer."; },
      sansEquilibre: "Aucune cote ne fait l'équilibre dans l'étendue du terrain : déblais et remblais ne s'égalisent pas.",
      lignes: { deblai: "Déblai", remblai: "Remblai", solde: "Solde (remblai − déblai)" },
      res: { plateforme: "Dernière plateforme", talus: "Talus déblai / remblai", nonCalcule: "Volumes non calculés : lancez le calcul." },
    },
    en: {
      sansEmprise: "Choose the platform footprint first: a face without holes, or lines in a loop.",
      coteAbsente: "Type the platform level, or have the balance level proposed.",
      talusAbsent: "Type the run of the cut and fill slopes per 1 m of rise: numbers greater than zero.",
      emprisDehors: "The footprint leaves the finished terrain: a platform is laid on the terrain.",
      tropDePoints: function (n) { return "Slopes too wide (more than " + n + " points): choose a smaller footprint or steeper slopes."; },
      posee: function (c, a) { return "Platform laid at " + c + " (" + a + "), slopes joined to the finished terrain."; },
      sansNaturel: "No natural terrain: volumes compare the finished terrain with the natural terrain.",
      volumes: function (d, r) { return "Volumes: cut " + d + ", fill " + r + "."; },
      equilibre: function (c) { return "Balance level proposed: " + c + ". It is placed in the field; lay the platform to apply it."; },
      sansEquilibre: "No level balances within the terrain's range: cut and fill do not even out.",
      lignes: { deblai: "Cut", remblai: "Fill", solde: "Balance (fill − cut)" },
      res: { plateforme: "Last platform", talus: "Cut / fill slopes", nonCalcule: "Volumes not computed: run the calculation." },
    },
  };
  fr.terrassement = R.fr;
  en.terrassement = R.en;
})();
// ——— Disperser des composants (famille F09, lot 7) : textes ajoutés aux deux langues.
(function () {
  var fr = T.fr, en = T.en;
  fr.onglets.disperser = "Disperser";
  en.onglets.disperser = "Scatter";
  fr.champs.densite = "Densité (instances pour 100 m²)";
  en.champs.densite = "Density (instances per 100 m²)";
  fr.champs.espacement = "Espacement le long de la courbe (m)";
  en.champs.espacement = "Spacing along the curve (m)";
  fr.champs.distanceMin = "Distance minimale entre instances (m)";
  en.champs.distanceMin = "Minimum distance between instances (m)";
  fr.champs.rotationMax = "Rotation aléatoire, étendue (degrés)";
  en.champs.rotationMax = "Random rotation, range (degrees)";
  fr.champs.echelleMin = "Échelle minimale";
  en.champs.echelleMin = "Minimum scale";
  fr.champs.echelleMax = "Échelle maximale";
  en.champs.echelleMax = "Maximum scale";
  fr.champs.proportions = "Proportions du mélange (ex. 2 ; 1)";
  en.champs.proportions = "Mix proportions (e.g. 2 ; 1)";
  fr.champs.graine = "Graine du tirage";
  en.champs.graine = "Draw seed";
  fr.col.disperser = ["Composant", "Part", "Instances"];
  en.col.disperser = ["Component", "Share", "Instances"];
  fr.note.disperser = "Prenez les composants à disperser, puis la zone : une face ou des lignes en boucle (surface), ou des lignes ouvertes (le long d'une courbe). Les exclusions sont d'autres contours. Le même réglage et la même graine redonnent la même dispersion.";
  en.note.disperser = "Take the components to scatter, then the zone: a face or lines in a loop (area), or open lines (along a curve). Exclusions are other outlines. The same settings and seed give the same scatter again.";
  fr.encart.disperser = "Chaque instance est une copie du composant choisi (même définition) posée à la cote du terrain, tournée et mise à l'échelle au hasard dans les étendues saisies. La dispersion entière porte la balise « Dispersion », qui se masque d'un geste.";
  en.encart.disperser = "Each instance is a copy of the chosen component (same definition) placed at the terrain's level, turned and scaled at random within the typed ranges. The whole scatter carries the « Scatter » tag, which can be hidden in one move.";
  fr.op.disperser = "Disperser des composants";
  en.op.disperser = "Scatter components";
  fr.op.retirage = "Nouveau tirage de la dispersion";
  en.op.retirage = "New scatter draw";
  var R = {
    fr: {
      groupeOuvert: "Fermez le groupe ouvert en édition : la dispersion se fait à la racine du dessin.",
      sansComposant: "Choisissez d'abord un ou plusieurs composants dans le dessin, puis « Prendre les composants ».",
      pasComposant: "Seuls des composants se dispersent (instances d'une même définition) : un groupe ou une géométrie libre n'est pas pris.",
      composantsPris: function (n) { return n + (n > 1 ? " composants pris" : " composant pris") + " pour la dispersion."; },
      sansZone: "Choisissez la zone : une face sans trou, des lignes en boucle, ou des lignes ouvertes formant une seule courbe.",
      zonePrise: function (genre, v) { return genre === "courbe" ? "Courbe prise : " + v + "." : "Zone prise : " + v + "."; },
      sansExclusion: "Choisissez le contour à exclure : une face sans trou ou des lignes en boucle.",
      exclusionAjoutee: function (n) { return n + (n > 1 ? " exclusions" : " exclusion") + " dans la zone."; },
      exclusionsVidees: "Exclusions retirées.",
      zoneAbsente: "Prenez d'abord la zone de dispersion.",
      composantsAbsents: "Prenez d'abord les composants à disperser.",
      composantDisparu: "Un composant pris n'est plus dans le dessin : reprenez les composants.",
      densiteAbsente: "Saisissez la densité : un nombre d'instances pour 100 m², plus grand que zéro.",
      espacementAbsent: "Saisissez l'espacement le long de la courbe, en mètres, plus grand que zéro.",
      echelleFausse: "Saisissez des échelles plus grandes que zéro, la minimale au plus égale à la maximale.",
      rotationFausse: "Saisissez l'étendue de rotation, de 0 à 360 degrés.",
      proportionsFausses: function (n) { return "Proportions : " + n + " nombres plus grands que zéro, séparés par « ; », un par composant pris (ou laissez vide pour des parts égales)."; },
      graineFausse: "La graine est un nombre entier positif.",
      trop: function (n, max) { return n + " instances dépasseraient le plafond de " + max + " par dispersion : baissez la densité ou réduisez la zone."; },
      aucune: "Aucune instance ne tombe dans la zone hors exclusions et au-dessus du terrain : rien n'est posé.",
      posee: function (n, h) { return n + (n > 1 ? " instances posées" : " instance posée") + (h ? " ; " + h + " hors du terrain, non posée" + (h > 1 ? "s" : "") : "") + "."; },
      sansDerniere: "Aucune dispersion à refaire : dispersez d'abord.",
      masquee: "Dispersion masquée (balise « Dispersion »).",
      montree: "Dispersion montrée.",
      nomGroupe: function (n) { return "Dispersion — " + n + " instances"; },
      balise: "Dispersion",
      res: { composants: "Composants pris", zone: "Zone", courbe: "Courbe", exclusions: "Exclusions", derniere: "Dernière dispersion", aucune: "aucune" },
      resume: function (n, g) { return n + " instances · graine " + g; },
      vide: "Prenez les composants et la zone pour disperser.",
    },
    en: {
      groupeOuvert: "Close the group open for editing: scattering happens at the drawing's root.",
      sansComposant: "First choose one or more components in the drawing, then « Take the components ».",
      pasComposant: "Only components are scattered (instances of one definition): a group or loose geometry is not taken.",
      composantsPris: function (n) { return n + (n > 1 ? " components taken" : " component taken") + " for the scatter."; },
      sansZone: "Choose the zone: a face without holes, lines in a loop, or open lines forming a single curve.",
      zonePrise: function (genre, v) { return genre === "courbe" ? "Curve taken: " + v + "." : "Zone taken: " + v + "."; },
      sansExclusion: "Choose the outline to exclude: a face without holes or lines in a loop.",
      exclusionAjoutee: function (n) { return n + (n > 1 ? " exclusions" : " exclusion") + " in the zone."; },
      exclusionsVidees: "Exclusions removed.",
      zoneAbsente: "First take the scatter zone.",
      composantsAbsents: "First take the components to scatter.",
      composantDisparu: "A taken component is no longer in the drawing: take the components again.",
      densiteAbsente: "Type the density: a number of instances per 100 m², greater than zero.",
      espacementAbsent: "Type the spacing along the curve, in metres, greater than zero.",
      echelleFausse: "Type scales greater than zero, the minimum no greater than the maximum.",
      rotationFausse: "Type the rotation range, from 0 to 360 degrees.",
      proportionsFausses: function (n) { return "Proportions: " + n + " numbers greater than zero, separated by « ; », one per taken component (or leave empty for equal shares)."; },
      graineFausse: "The seed is a positive whole number.",
      trop: function (n, max) { return n + " instances would exceed the cap of " + max + " per scatter: lower the density or shrink the zone."; },
      aucune: "No instance falls in the zone outside the exclusions and above the terrain: nothing is placed.",
      posee: function (n, h) { return n + (n > 1 ? " instances placed" : " instance placed") + (h ? "; " + h + " outside the terrain, not placed" : "") + "."; },
      sansDerniere: "No scatter to redo: scatter first.",
      masquee: "Scatter hidden (« Scatter » tag).",
      montree: "Scatter shown.",
      nomGroupe: function (n) { return "Scatter — " + n + " instances"; },
      balise: "Scatter",
      res: { composants: "Components taken", zone: "Zone", courbe: "Curve", exclusions: "Exclusions", derniere: "Last scatter", aucune: "none" },
      resume: function (n, g) { return n + " instances · seed " + g; },
      vide: "Take the components and the zone to scatter.",
    },
  };
  fr.disperser = R.fr;
  en.disperser = R.en;
})();
// ——— Giration de véhicules (famille F09, lot 8) : textes ajoutés aux deux langues.
(function () {
  var fr = T.fr, en = T.en;
  fr.onglets.giration = "Giration";
  en.onglets.giration = "Swept path";
  fr.champs.vehicule = "Véhicule (table chargée)";
  en.champs.vehicule = "Vehicle (loaded table)";
  fr.col.giration = ["Contrôle", "Valeur"];
  en.col.giration = ["Check", "Value"];
  fr.note.giration = "Chargez une table de véhicules sourcée, choisissez le véhicule, puis le tracé : des lignes ouvertes suivies par le milieu de l'essieu avant. Les obstacles sont des contours (faces ou lignes en boucle) à ne pas empiéter.";
  en.note.giration = "Load a sourced vehicle table, choose the vehicle, then the path: open lines followed by the middle of the front axle. Obstacles are outlines (faces or lines in a loop) not to be encroached.";
  fr.encart.giration = "Aucun véhicule n'est fourni : leurs dimensions viennent de la table chargée, avec sa source. L'essieu arrière suit l'avant à l'empattement près (modèle à deux essieux, pas de 20 cm). L'enveloppe est la trace des quatre coins de la caisse ; un empiètement est signalé, jamais corrigé.";
  en.encart.giration = "No vehicle is provided: their dimensions come from the loaded table, with its source. The rear axle follows the front one at the wheelbase (two-axle model, 20 cm step). The envelope is the trace of the body's four corners; an encroachment is flagged, never corrected.";
  fr.op.giration = "Tracer la giration";
  en.op.giration = "Draw the swept path";
  fr.op.vehicules = "Charger la table de véhicules";
  en.op.vehicules = "Load the vehicle table";
  var R = {
    fr: {
      groupeOuvert: "Fermez le groupe ouvert en édition : la giration se trace à la racine du dessin.",
      archiveRefusee: "Le fichier n'a pas pu être archivé : la table n'est pas chargée.",
      tableRefusee: "Table de véhicules refusée : ",
      erreurs: {
        json: "le fichier n'est pas un JSON lisible.",
        format: "format attendu « fadi-vehicules/1 ».",
        entete: "il faut la source de la table (norme, constructeur ou guide) et sa date AAAA-MM-JJ.",
        vide: "aucun véhicule.",
        vehicule: function (i, k) { return "véhicule " + i + " : « " + k + " » manquant ou faux (nombres en mètres plus grands que zéro, braquage en degrés de 1 à 89)."; },
      },
      tableChargee: function (n) { return n + (n > 1 ? " véhicules chargés." : " véhicule chargé."); },
      fichierModele: "modele-vehicules.json",
      modeleEnregistre: "Modèle de table enregistré : remplissez chaque véhicule et la source, puis chargez-le.",
      sansTable: "Chargez d'abord une table de véhicules sourcée : aucun véhicule n'est fourni.",
      sansVehicule: "Choisissez le véhicule dans la table chargée.",
      sansTrace: "Choisissez le tracé : des lignes ouvertes formant une seule courbe.",
      tracePris: function (l) { return "Tracé pris : " + l + "."; },
      sansObstacle: "Choisissez les obstacles : des faces, ou des lignes en boucle.",
      obstacleTroue: "Une face d'obstacle est trouée : son ouverture compterait comme obstacle. Prenez des faces pleines, ou les lignes en boucle de chaque obstacle.",
      obstaclesPris: function (n) { return n + (n > 1 ? " obstacles pris." : " obstacle pris."); },
      obstaclesVides: "Obstacles retirés.",
      traceAbsent: "Prenez d'abord le tracé.",
      tropCourt: "Le tracé est plus court que l'empattement : rien n'est tracé.",
      tracee: function (v) { return "Giration tracée pour « " + v + " »."; },
      empiete: function (n, de, a) { return "Empiètement sur " + n + (n > 1 ? " obstacles" : " obstacle") + ", de " + de + " à " + a + " du départ."; },
      tropSerre: function (r, m) { return "Tracé trop serré : braquage requis " + r + ", le véhicule n'en permet que " + m + "."; },
      nomGroupe: function (v) { return "Giration — " + v; },
      nomEnveloppe: "Enveloppe balayée",
      nomRoues: "Traces de roues",
      nomCaisse: "Caisse au départ et à l'arrivée",
      balise: "Giration",
      lignes: { longueur: "Longueur du tracé", braquage: "Braquage requis / permis", largeur: "Largeur balayée maximale", empietement: "Empiètement", aucun: "aucun", roues: "Traces de roues", nonEvaluee: "non évaluées (voie absente de la table)" },
      res: { table: "Table", source: "Source", vehicule: "Véhicule", trace: "Tracé", obstacles: "Obstacles", aucun: "aucun" },
      vide: "Chargez une table de véhicules, prenez le tracé, puis tracez la giration.",
    },
    en: {
      groupeOuvert: "Close the group open for editing: the swept path is drawn at the drawing's root.",
      archiveRefusee: "The file could not be archived: the table is not loaded.",
      tableRefusee: "Vehicle table refused: ",
      erreurs: {
        json: "the file is not readable JSON.",
        format: "expected format « fadi-vehicules/1 ».",
        entete: "the table needs its source (standard, maker or guide) and its date YYYY-MM-DD.",
        vide: "no vehicle.",
        vehicule: function (i, k) { return "vehicle " + i + ": « " + k + " » missing or wrong (numbers in metres greater than zero, steering in degrees from 1 to 89)."; },
      },
      tableChargee: function (n) { return n + (n > 1 ? " vehicles loaded." : " vehicle loaded."); },
      fichierModele: "vehicle-template.json",
      modeleEnregistre: "Table template saved: fill in each vehicle and the source, then load it.",
      sansTable: "First load a sourced vehicle table: no vehicle is provided.",
      sansVehicule: "Choose the vehicle in the loaded table.",
      sansTrace: "Choose the path: open lines forming a single curve.",
      tracePris: function (l) { return "Path taken: " + l + "."; },
      sansObstacle: "Choose the obstacles: faces, or lines in a loop.",
      obstacleTroue: "An obstacle face has holes: its opening would count as an obstacle. Take solid faces, or the lines in a loop of each obstacle.",
      obstaclesPris: function (n) { return n + (n > 1 ? " obstacles taken." : " obstacle taken."); },
      obstaclesVides: "Obstacles removed.",
      traceAbsent: "First take the path.",
      tropCourt: "The path is shorter than the wheelbase: nothing is drawn.",
      tracee: function (v) { return "Swept path drawn for « " + v + " »."; },
      empiete: function (n, de, a) { return "Encroachment on " + n + (n > 1 ? " obstacles" : " obstacle") + ", from " + de + " to " + a + " from the start."; },
      tropSerre: function (r, m) { return "Path too tight: steering needed " + r + ", the vehicle allows only " + m + "."; },
      nomGroupe: function (v) { return "Swept path — " + v; },
      nomEnveloppe: "Swept envelope",
      nomRoues: "Wheel tracks",
      nomCaisse: "Body at start and end",
      balise: "Swept path",
      lignes: { longueur: "Path length", braquage: "Steering needed / allowed", largeur: "Greatest swept width", empietement: "Encroachment", aucun: "none", roues: "Wheel tracks", nonEvaluee: "not assessed (track width missing from the table)" },
      res: { table: "Table", source: "Source", vehicule: "Vehicle", trace: "Path", obstacles: "Obstacles", aucun: "none" },
      vide: "Load a vehicle table, take the path, then draw the swept path.",
    },
  };
  fr.giration = R.fr;
  en.giration = R.en;
})();
var tx = function () { return T[langue === "en" ? "en" : "fr"]; };
var retenirLangue = function (d) { if (d && (d.langue === "fr" || d.langue === "en")) langue = d.langue; };
var alerte = function (m) { return planche.message.afficher(m, "alerte"); };
var info = function (m) { return planche.message.afficher(m); };
var texte = function (v) { return v === undefined || v === null ? "" : String(v); };
var lireNombre = function (s) {
  var t = texte(s).replace(/[\s  ]/g, "").replace(",", ".");
  return t === "" || !/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(t) ? NaN : Number(t);
};
// Arrondi au plus proche (le demi monte), sans l'écart binaire de toFixed ; milliers séparés par une espace fine.
var fixe = function (v, n, sep) {
  var f = Math.pow(10, n);
  var s = (Math.round(v * f + (v >= 0 ? 1e-7 : -1e-7)) / f).toFixed(n);
  var p = s.split(".");
  p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return p.join(sep);
};
var aire = function (v, sep) { return fixe(v, 1, sep) + " m²"; };
var contenanceTexte = function (v, sep) { return fixe(v, v === Math.round(v) ? 0 : 2, sep) + " m²"; };

async function enUnPas(nom, fn) {
  await planche.operation.ouvrir(nom);
  try {
    var r = await fn();
    await planche.operation.valider();
    return r;
  } catch (e) {
    await planche.operation.abandonner();
    throw e;
  }
}

// ——————————————————————————————————————————————— Géométrie

var orient = function (a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };

/** Normale d'un contour (méthode de Newell), unitaire. */
function normaleDe(points) {
  var n = [0, 0, 0];
  for (var i = 0; i < points.length; i++) {
    var p = points[i];
    var q = points[(i + 1) % points.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  }
  var l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
  return l > 0 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, 0];
}
var horizontale = function (f) { return Math.abs(normaleDe(f.points)[2]) > 1 - 1e-6; };

function dansPolygone(p, poly) {
  var dedans = false;
  for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    var a = poly[i];
    var b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dedans = !dedans;
  }
  return dedans;
}

/**
 * Triangulation de Delaunay (Bowyer–Watson) d'un semis en plan. Rend des triangles [i, j, k] tournant dans le sens
 * direct. Les coordonnées sont ramenées autour de leur centre pour garder la précision.
 */
function delaunay(P) {
  var n = P.length;
  var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  P.forEach(function (p) { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); });
  var cx = (minx + maxx) / 2;
  var cy = (miny + maxy) / 2;
  var d = Math.max(maxx - minx, maxy - miny) || 1;
  var Q = P.map(function (p) { return [p[0] - cx, p[1] - cy]; });
  Q.push([-30 * d, -30 * d], [30 * d, -30 * d], [0, 30 * d]);
  var cercle = function (a, b, c) {
    var A = Q[a], B = Q[b], C = Q[c];
    var D = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1]));
    var a2 = A[0] * A[0] + A[1] * A[1], b2 = B[0] * B[0] + B[1] * B[1], c2 = C[0] * C[0] + C[1] * C[1];
    var ux = (a2 * (B[1] - C[1]) + b2 * (C[1] - A[1]) + c2 * (A[1] - B[1])) / D;
    var uy = (a2 * (C[0] - B[0]) + b2 * (A[0] - C[0]) + c2 * (B[0] - A[0])) / D;
    return { t: [a, b, c], x: ux, y: uy, r2: (A[0] - ux) * (A[0] - ux) + (A[1] - uy) * (A[1] - uy) };
  };
  var tris = [cercle(n, n + 1, n + 2)];
  for (var i = 0; i < n; i++) {
    var p = Q[i];
    var garde = [];
    var bord = {};
    tris.forEach(function (t) {
      var dx = p[0] - t.x, dy = p[1] - t.y;
      if (dx * dx + dy * dy < t.r2 * (1 - 1e-12)) {
        for (var k = 0; k < 3; k++) {
          var u = t.t[k], v = t.t[(k + 1) % 3];
          var inv = v + "," + u;
          if (bord[inv]) delete bord[inv];
          else bord[u + "," + v] = [u, v];
        }
      } else garde.push(t);
    });
    Object.keys(bord).forEach(function (k) { var e = bord[k]; if (Math.abs(orient(Q[e[0]], Q[e[1]], p)) > 0) garde.push(cercle(e[0], e[1], i)); });
    tris = garde;
  }
  return tris.filter(function (t) { return t.t[0] < n && t.t[1] < n && t.t[2] < n; }).map(function (t) { return t.t; });
}

var cleArete = function (u, v) { return u < v ? u + "," + v : v + "," + u; };
var croisent = function (a, b, c, d) {
  var d1 = orient(a, b, c), d2 = orient(a, b, d), d3 = orient(c, d, a), d4 = orient(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};

/** Découpe une contrainte aux points du semis posés exactement dessus. */
function decouperContrainte(P, a, b) {
  var A = P[a], B = P[b];
  var l2 = (B[0] - A[0]) * (B[0] - A[0]) + (B[1] - A[1]) * (B[1] - A[1]);
  var sur = [];
  for (var i = 0; i < P.length; i++) {
    if (i === a || i === b) continue;
    var t = ((P[i][0] - A[0]) * (B[0] - A[0]) + (P[i][1] - A[1]) * (B[1] - A[1])) / l2;
    if (t > 1e-9 && t < 1 - 1e-9 && Math.abs(orient(A, B, P[i])) / Math.sqrt(l2) < 1e-6) sur.push({ i: i, t: t });
  }
  sur.sort(function (x, y) { return x.t - y.t; });
  var l = [a].concat(sur.map(function (s) { return s.i; }), [b]);
  var r = [];
  for (var k = 0; k + 1 < l.length; k++) r.push([l[k], l[k + 1]]);
  return r;
}

/** Table des arêtes d'une triangulation, tenue à jour à chaque bascule : clé « i,j » → triangles qui la portent. */
function tableAretes(T) {
  var A = {};
  var poser = function (i) { var t = T[i]; for (var k = 0; k < 3; k++) { var c = cleArete(t[k], t[(k + 1) % 3]); (A[c] = A[c] || []).push(i); } };
  var oter = function (i) {
    var t = T[i];
    for (var k = 0; k < 3; k++) {
      var c = cleArete(t[k], t[(k + 1) % 3]);
      var l = A[c].filter(function (j) { return j !== i; });
      if (l.length) A[c] = l;
      else delete A[c];
    }
  };
  for (var i = 0; i < T.length; i++) poser(i);
  return { A: A, poser: poser, oter: oter };
}

/**
 * Fait passer une arête (a, b) dans la triangulation (Sloan) : chaque arête qui la croise est basculée quand son
 * quadrilatère est convexe, sinon remise en file ; une diagonale nouvelle qui la croise encore revient en file.
 */
function forcerArete(P, T, E, a, b) {
  if (E.A[cleArete(a, b)]) return true;
  var file = Object.keys(E.A).filter(function (c) {
    var uv = c.split(",").map(Number);
    return uv[0] !== a && uv[0] !== b && uv[1] !== a && uv[1] !== b && croisent(P[a], P[b], P[uv[0]], P[uv[1]]);
  });
  var garde = 0;
  var sansBascule = 0;
  while (file.length && garde++ < 200000 && sansBascule <= file.length) {
    var c = file.shift();
    var tr = E.A[c];
    if (!tr || tr.length !== 2) continue;
    var uv = c.split(",").map(Number);
    var u = uv[0], v = uv[1];
    var p = T[tr[0]].filter(function (x) { return x !== u && x !== v; })[0];
    var q = T[tr[1]].filter(function (x) { return x !== u && x !== v; })[0];
    // Quadrilatère strictement convexe : ses deux diagonales se croisent.
    if (!croisent(P[u], P[v], P[p], P[q])) { file.push(c); sansBascule++; continue; }
    sansBascule = 0;
    var i1 = tr[0], i2 = tr[1];
    E.oter(i1);
    E.oter(i2);
    T[i1] = orient(P[p], P[q], P[u]) > 0 ? [p, q, u] : [q, p, u];
    T[i2] = orient(P[p], P[q], P[v]) > 0 ? [p, q, v] : [q, p, v];
    E.poser(i1);
    E.poser(i2);
    if (p !== a && p !== b && q !== a && q !== b && croisent(P[a], P[b], P[p], P[q])) file.push(cleArete(p, q));
  }
  return !!E.A[cleArete(a, b)];
}

// ——————————————————————————————————————————————— Terrain depuis des points (n° 8)

/** Champs d'une ligne : point-virgule ou tabulation, sinon espaces, sinon virgules ; virgule décimale admise. */
function champsDe(l) {
  var c = /[;\t]/.test(l) ? l.split(/[;\t]/) : l.trim().split(/\s+/);
  if (c.length === 1 && /,/.test(l)) c = l.split(",");
  return c.map(function (s) { return s.trim(); }).filter(function (s, i, t) { return s !== "" || i < t.length - 1; });
}

function lireReleve(nom, brut) {
  var x = tx();
  var lignes = texte(brut).replace(/^﻿/, "").split(/\r?\n/);
  var section = "points";
  var points = [];
  var ids = {};
  var plan = {};
  var chaines = { ruptures: [], contour: [] };
  var ignorees = [];
  var ignorer = function (n, m) { if (ignorees.length < MAX_LIGNES_IGNOREES) ignorees.push({ ligne: n, motif: m }); else ignorees.plus = (ignorees.plus || 0) + 1; };
  var enTete = true;
  for (var n = 0; n < lignes.length; n++) {
    var l = lignes[n].trim();
    if (!l) continue;
    var s = /^#\s*([a-zA-Zéè]+)/.exec(l);
    if (s) {
      var mot = s[1].toLowerCase();
      section = /^point/.test(mot) ? "points" : /^rupture|^breakline/.test(mot) ? "ruptures" : /^contour|^boundary/.test(mot) ? "contour" : "autre";
      enTete = true;
      continue;
    }
    if (section === "autre") continue;
    var c = champsDe(l);
    if (section === "points") {
      var v = c.map(lireNombre);
      var ok = (c.length === 3 && v.every(isFinite)) || (c.length === 4 && v.slice(1).every(isFinite) && c[0] !== "");
      if (!ok) {
        if (!enTete) ignorer(n + 1, x.motifs.illisible);
        enTete = false;
        continue;
      }
      enTete = false;
      var id = c.length === 4 ? c[0] : String(points.length + 1);
      var xyz = c.length === 4 ? v.slice(1) : v;
      if (Object.prototype.hasOwnProperty.call(ids, id)) { ignorer(n + 1, x.motifs.doublon); continue; }
      var k = Math.round(xyz[0] * 1e4) + ":" + Math.round(xyz[1] * 1e4);
      if (plan[k]) { ignorer(n + 1, x.motifs.confondu); continue; }
      if (points.length >= MAX_POINTS) return { erreur: x.trop(MAX_POINTS) };
      plan[k] = true;
      ids[id] = points.length;
      points.push(xyz);
    } else {
      enTete = false;
      chaines[section].push({ ligne: n + 1, ids: c });
    }
  }
  if (points.length < 3) return { erreur: x.pasAssez };
  var chaine = function (ch, min, motifCourt) {
    var inconnu = ch.ids.filter(function (i) { return !Object.prototype.hasOwnProperty.call(ids, i); })[0];
    if (inconnu !== undefined) { ignorer(ch.ligne, x.motifs.inconnu(inconnu)); return null; }
    var l = ch.ids.map(function (i) { return ids[i]; });
    if (l.length < min) { ignorer(ch.ligne, motifCourt); return null; }
    return l;
  };
  chaines.ruptures.slice(MAX_CONTRAINTES).forEach(function (ch) { ignorer(ch.ligne, x.motifs.tropDeRuptures(MAX_CONTRAINTES)); });
  var ruptures = chaines.ruptures.slice(0, MAX_CONTRAINTES).map(function (ch) { return chaine(ch, 2, x.motifs.court); }).filter(Boolean);
  var contour = null;
  chaines.contour.forEach(function (ch, i) {
    if (i > 0) return ignorer(ch.ligne, x.motifs.contourDouble);
    contour = chaine(ch, 3, x.motifs.contourCourt);
    if (contour && contour[0] === contour[contour.length - 1]) contour.pop();
  });
  return { nom: nom, points: points, ruptures: ruptures, contour: contour, ignorees: ignorees };
}

async function chargerReleve() {
  var x = tx();
  var f = await planche.fichiers.ouvrir([".csv", ".txt", ".tsv"]);
  if (!f) return;
  var r = lireReleve(f.nom, f.texte);
  if (r.erreur) return alerte(x.releveRefuse + r.erreur);
  releve = r;
  releve.trace = null;
  return info(x.releveCharge(r.points.length));
}

function aretesFinales(T) {
  var a = {};
  T.forEach(function (t) { for (var k = 0; k < 3; k++) a[cleArete(t[k], t[(k + 1) % 3])] = true; });
  return a;
}

/** Triangule le relevé : Delaunay, lignes de rupture et contour forcés, triangles hors du contour retirés. */
function triangulerReleve(r) {
  var P = r.points;
  var T = delaunay(P);
  if (!T.length) return null;
  var contraintes = [];
  r.ruptures.forEach(function (l) { for (var i = 0; i + 1 < l.length; i++) contraintes.push({ a: l[i], b: l[i + 1], rupture: true }); });
  if (r.contour) r.contour.forEach(function (a, i) { contraintes.push({ a: a, b: r.contour[(i + 1) % r.contour.length], rupture: false }); });
  var E = tableAretes(T);
  var parRupture = r.ruptures.map(function () { return true; });
  var k = 0;
  r.ruptures.forEach(function (l, ir) {
    for (var i = 0; i + 1 < l.length; i++, k++) {
      var morceaux = decouperContrainte(P, contraintes[k].a, contraintes[k].b);
      morceaux.forEach(function (m) { if (!forcerArete(P, T, E, m[0], m[1])) parRupture[ir] = false; });
    }
  });
  var contourForce = true;
  for (; k < contraintes.length; k++) {
    decouperContrainte(P, contraintes[k].a, contraintes[k].b).forEach(function (m) { if (!forcerArete(P, T, E, m[0], m[1])) contourForce = false; });
  }
  if (r.contour) {
    var poly = r.contour.map(function (i) { return P[i]; });
    T = T.filter(function (t) {
      var g = [(P[t[0]][0] + P[t[1]][0] + P[t[2]][0]) / 3, (P[t[0]][1] + P[t[1]][1] + P[t[2]][1]) / 3];
      return dansPolygone(g, poly);
    });
  }
  // Contrôle sur la triangulation finale : une rupture qui en croise une autre sans point commun peut avoir été défaite.
  var finales = aretesFinales(T);
  parRupture = r.ruptures.map(function (l) {
    for (var i = 0; i + 1 < l.length; i++) {
      var morceaux = decouperContrainte(P, l[i], l[i + 1]);
      if (!morceaux.every(function (m) { return finales[cleArete(m[0], m[1])]; })) return false;
    }
    return true;
  });
  var airePlan = T.reduce(function (s, t) { return s + Math.abs(orient(P[t[0]], P[t[1]], P[t[2]])) / 2; }, 0);
  return { triangles: T, respectees: parRupture.filter(Boolean).length, contourForce: contourForce, airePlan: airePlan };
}

var decalageDe = function (pts) {
  if (valeurs.recaler !== "oui") return [0, 0];
  var mx = Infinity, my = Infinity;
  pts.forEach(function (p) { mx = Math.min(mx, p[0]); my = Math.min(my, p[1]); });
  return [mx, my];
};

/** Abscisse au-delà de tout le dessin du contexte : on y trace avant de grouper, pour ne rien souder au dessin. */
async function bordDroit() {
  var m = await planche.modele.lire();
  var x0 = 0;
  m.faces.forEach(function (f) { f.points.forEach(function (q) { x0 = Math.max(x0, q[0]); }); });
  m.aretes.forEach(function (e) { e.points.forEach(function (q) { x0 = Math.max(x0, q[0]); }); });
  return { modele: m, x: x0 + 2 };
}
async function lignesEnLots(segments) {
  for (var i = 0; i < segments.length; i += SEGMENTS_PAR_APPEL) await planche.modele.lignes(segments.slice(i, i + SEGMENTS_PAR_APPEL));
}

/** Une face de trois arêtes qui n'est pas un triangle du terrain entoure au moins un point du semis. */
function entoureUnPoint(f, pts) {
  if (f.points.length !== 3) return true;
  var a = f.points[0], b = f.points[1], c = f.points[2];
  var aire2 = orient(a, b, c);
  if (Math.abs(aire2) < EPS) return false;
  var tol = 1e-6 * Math.abs(aire2);
  var minx = Math.min(a[0], b[0], c[0]), maxx = Math.max(a[0], b[0], c[0]), miny = Math.min(a[1], b[1], c[1]), maxy = Math.max(a[1], b[1], c[1]);
  for (var i = 0; i < pts.length; i++) {
    var p = pts[i];
    if (p[0] <= minx || p[0] >= maxx || p[1] <= miny || p[1] >= maxy) continue;
    var s1 = orient(a, b, p) * Math.sign(aire2), s2 = orient(b, c, p) * Math.sign(aire2), s3 = orient(c, a, p) * Math.sign(aire2);
    if (s1 > tol && s2 > tol && s3 > tol) return true;
  }
  return false;
}

var proche = function (p, q) { return Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6 && Math.abs(p[2] - q[2]) < 1e-6; };

/** Triangles dont le centre ne tombe dans aucune face posée. */
function trianglesSansFace(T, pts, faces) {
  var boites = faces.map(function (f) {
    var xs = f.points.map(function (q) { return q[0]; }), ys = f.points.map(function (q) { return q[1]; });
    return { f: f, x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) };
  });
  return T.filter(function (t) {
    var g = [(pts[t[0]][0] + pts[t[1]][0] + pts[t[2]][0]) / 3, (pts[t[0]][1] + pts[t[1]][1] + pts[t[2]][1]) / 3];
    return !boites.some(function (b) { return g[0] >= b.x0 && g[0] <= b.x1 && g[1] >= b.y0 && g[1] <= b.y1 && dansPolygone(g, b.f.points); });
  });
}

async function tracerTerrain() {
  var x = tx();
  if (!releve) return alerte(x.sansReleve);
  var t = triangulerReleve(releve);
  if (!t || !t.triangles.length) return alerte(x.alignes);
  var P = releve.points;
  var dec = decalageDe(P);
  var b = await bordDroit();
  var minx = Infinity;
  P.forEach(function (p) { minx = Math.min(minx, p[0] - dec[0]); });
  var ecart = Math.max(0, b.x - minx);
  var vu = {};
  var segments = [];
  var pt = function (i) { return [P[i][0] - dec[0] + ecart, P[i][1] - dec[1], P[i][2]]; };
  t.triangles.forEach(function (tr) {
    for (var k = 0; k < 3; k++) {
      var c = cleArete(tr[k], tr[(k + 1) % 3]);
      if (vu[c]) continue;
      vu[c] = true;
      segments.push([pt(tr[k]), pt(tr[(k + 1) % 3])]);
    }
  });
  var poses = P.map(function (q, i) { return pt(i); });
  var avant = {};
  var avantA = {};
  b.modele.faces.forEach(function (f) { avant[f.id] = true; });
  b.modele.aretes.forEach(function (a) { avantA[a.id] = true; });
  var sansFace = 0;
  var g = await enUnPas(x.op.terrain, async function () {
    await lignesEnLots(segments);
    // Trois arêtes qui entourent d'autres points forment parfois une face plane à la place des triangles qu'elles
    // entourent : cette face est effacée, puis les arêtes des triangles restés sans face sont retracées une à une.
    var nouvelles = [];
    for (var tour = 0; tour < 5; tour++) {
      var m2 = await planche.modele.lire();
      nouvelles = m2.faces.filter(function (f) { return !avant[f.id]; });
      var fantomes = nouvelles.filter(function (f) { return entoureUnPoint(f, poses); }).map(function (f) { return f.id; });
      if (fantomes.length) {
        await planche.modele.effacer(fantomes);
        nouvelles = nouvelles.filter(function (f) { return fantomes.indexOf(f.id) < 0; });
      }
      var manquants = trianglesSansFace(t.triangles, poses, nouvelles);
      sansFace = manquants.length;
      if (!sansFace || tour === 4) break;
      var aretes = m2.aretes.filter(function (a) { return !avantA[a.id]; });
      var ids = [];
      var aRetracer = [];
      manquants.forEach(function (tr) {
        for (var k = 0; k < 3; k++) {
          var A = poses[tr[k]], B = poses[tr[(k + 1) % 3]];
          var e = aretes.filter(function (a) { return (proche(a.points[0], A) && proche(a.points[1], B)) || (proche(a.points[0], B) && proche(a.points[1], A)); })[0];
          if (e && ids.indexOf(e.id) < 0) { ids.push(e.id); aRetracer.push([A, B]); }
        }
      });
      if (ids.length) await planche.modele.effacer(ids);
      for (var r = 0; r < aRetracer.length; r++) await planche.modele.ligne(aRetracer[r][0], aRetracer[r][1]);
    }
    var g2 = await planche.modele.grouper(nouvelles.map(function (f) { return f.id; }), x.nomTerrain);
    if (ecart) await planche.modele.deplacer([g2], [-ecart, 0, 0]);
    await planche.donnees.ecrire(g2, "terrain", { fichier: releve.nom.slice(0, 80), points: P.length, triangles: t.triangles.length, ruptures: releve.ruptures.length, respectees: t.respectees, contour: !!releve.contour, decalage: dec, sansFace: sansFace });
    return g2;
  });
  t.sansFace = sansFace;
  releve.trace = t;
  await planche.selection.definir([g]).catch(function () {});
  return info(x.terrainTrace(t.triangles.length));
}

// ——————————————————————————————————————————————— Terrain fini (famille F09, lot 0)
// Le terrain naturel n'est jamais modifié : le terrain fini en est une copie séparée, refaite en triangles (copier le
// groupe partagerait sa définition), sur sa propre balise. Le terrain naturel est alors verrouillé et sa balise masquée.

/** Terrains posés par l'extension, à la racine du dessin : naturel (donnée « terrain ») et fini (« terrain-fini »). */
async function terrains() {
  var lus = (await planche.objets.lire()).objets.filter(function (o) { return o.parent === null && o.genre === "groupe"; });
  // Groupe ou composant ouvert en édition : les terrains sont à la racine, le terrain fini s'y crée aussi.
  var r = { naturels: [], finis: [], dans: (await planche.modele.lire()).dans || null };
  for (var i = 0; i < lus.length; i++) {
    var d = await planche.donnees.lire(lus[i].id).catch(function () { return null; });
    if (!d) continue;
    if (d["terrain-fini"]) r.finis.push({ objet: lus[i], donnee: d["terrain-fini"] });
    else if (d.terrain) r.naturels.push({ objet: lus[i], donnee: d.terrain });
  }
  return r;
}

/** Motif qui empêche de créer le terrain fini, ou null. */
function motifTerrainFini(t) {
  var x = tx();
  if (t.dans) return x.groupeOuvert;
  if (!t.naturels.length) return x.sansNaturel;
  var n = t.naturels[0].objet.id;
  if (t.finis.some(function (f) { return f.donnee.source === n; })) return x.finiExiste;
  return null;
}

async function creerTerrainFini() {
  var x = tx();
  var t = await terrains();
  var motif = motifTerrainFini(t);
  if (motif) return alerte(motif);
  var naturel = t.naturels[0].objet;
  var monde = await planche.modele.lire({ portee: "monde", details: true });
  var tris = [];
  monde.faces.forEach(function (f) {
    if (f.chemin.indexOf(naturel.id) < 0 || f.points.length < 3) return;
    // Faces du terrain : des triangles ; une face plane plus grande est découpée en éventail.
    for (var k = 1; k + 1 < f.points.length; k++) tris.push([f.points[0], f.points[k], f.points[k + 1]]);
  });
  if (!tris.length) return alerte(x.naturelVide);
  var minx = Infinity;
  tris.forEach(function (tr) { tr.forEach(function (q) { minx = Math.min(minx, q[0]); }); });
  var b = await bordDroit();
  var ecart = Math.max(0, b.x - minx);
  var avant = {};
  b.modele.faces.forEach(function (f) { avant[f.id] = true; });
  var balises = (await planche.balises.lire()) || [];
  await enUnPas(x.op.fini, async function () {
    for (var i = 0; i < tris.length; i += MAX_TRIANGLES_PAR_APPEL) {
      await planche.modele.triangles(tris.slice(i, i + MAX_TRIANGLES_PAR_APPEL).map(function (tr) { return tr.map(function (q) { return [q[0] + ecart, q[1], q[2]]; }); }));
    }
    var nouvelles = (await planche.modele.lire()).faces.filter(function (f) { return !avant[f.id]; }).map(function (f) { return f.id; });
    var gr = await planche.modele.grouper(nouvelles, x.nomFini);
    if (ecart) await planche.modele.deplacer([gr], [-ecart, 0, 0]);
    // Balise du terrain naturel : celle qu'il porte déjà, sinon « Terrain naturel ».
    var bn = naturel.balise && balises.some(function (k) { return k.id === naturel.balise; }) ? naturel.balise : await planche.balises.creer(x.baliseNaturel);
    if (bn !== naturel.balise) await planche.balises.appliquer([naturel.id], bn);
    var bf = await planche.balises.creer(x.baliseFini);
    await planche.balises.appliquer([gr], bf);
    await planche.donnees.ecrire(gr, "terrain-fini", { source: naturel.id, triangles: tris.length });
    await planche.objets.verrouiller([naturel.id], true);
    await planche.balises.afficher(bn, false);
    return gr;
  });
  return info(x.finiCree(tris.length));
}

/** Lignes de résultat des terrains naturel et fini, quand le terrain fini existe. */
async function resultatsTerrainFini() {
  var x = tx();
  var t = await terrains();
  if (!t.finis.length) return { lignes: [], motif: motifTerrainFini(t) };
  var balises = {};
  ((await planche.balises.lire()) || []).forEach(function (k) { balises[k.id] = k; });
  var f = t.finis[0];
  var n = t.naturels.filter(function (k) { return k.objet.id === f.donnee.source; })[0];
  var lignes = [];
  if (n) {
    var bn = balises[n.objet.balise];
    lignes.push({ libelle: x.res.naturel, valeur: x.etatNaturel(n.objet.verrouille, bn ? bn.nom : null, bn ? bn.visible : true) });
  }
  var bf = balises[f.objet.balise];
  lignes.push({ libelle: x.res.fini, valeur: x.etatFini(f.donnee.triangles, bf ? bf.nom : null) });
  return { lignes: lignes, motif: motifTerrainFini(t) };
}

function etatTerrain(sep) {
  var x = tx();
  var e = { lignes: [], resultats: [], vide: null };
  if (!releve) { e.vide = x.vide.terrain; return e; }
  var r = x.res;
  var z = releve.points.map(function (p) { return p[2]; });
  var dec = decalageDe(releve.points);
  e.resultats.push(
    { libelle: r.fichier, valeur: releve.nom },
    { libelle: r.points, valeur: String(releve.points.length) },
    { libelle: r.ruptures, valeur: String(releve.ruptures.length) },
    { libelle: r.contour, valeur: releve.contour ? x.oui1 : x.aucun },
    { libelle: r.altitudes, valeur: fixe(Math.min.apply(null, z), 2, sep) + " – " + fixe(Math.max.apply(null, z), 2, sep) + " m" }
  );
  if (dec[0] || dec[1]) e.resultats.push({ libelle: r.decalage, valeur: "x −" + fixe(dec[0], 2, sep) + " · y −" + fixe(dec[1], 2, sep) + " m" });
  if (releve.trace) {
    e.resultats.push(
      { libelle: r.triangles, valeur: String(releve.trace.triangles.length) },
      { libelle: r.respectees, valeur: releve.trace.respectees + " / " + releve.ruptures.length, ton: releve.trace.respectees === releve.ruptures.length ? "ok" : "alerte" },
      { libelle: r.airePlan, valeur: aire(releve.trace.airePlan, sep) }
    );
    if (releve.trace.sansFace) e.resultats.push({ libelle: r.sansFace, valeur: String(releve.trace.sansFace), ton: "alerte" });
  }
  e.lignes = releve.ignorees.map(function (i) { return { genre: "ligne", ton: "gris", cellules: [String(i.ligne), i.motif] }; });
  return e;
}

// ——————————————————————————————————————————————— Courbes de niveau DXF (n° 26)

/** Lecteur DXF texte réduit aux lignes et polylignes de la section ENTITIES ; commentaires 999 gardés (repère, source…). */
/** Unités DXF ($INSUNITS) reconnues : facteur vers le mètre. Toute autre valeur (0 compris) n'est pas une déclaration. */
var UNITES = { m: 1, dm: 0.1, cm: 0.01, mm: 0.001, ft: 0.3048, in: 0.0254 };
var INSUNITS = { 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m", 14: "dm" };

function lireDxf(nom, brut) {
  var x = tx();
  var l = texte(brut).replace(/^﻿/, "").split(/\r?\n/);
  if (l.length < 4) return { erreur: x.dxfIllisible };
  var paires = [];
  for (var i = 0; i + 1 < l.length; i += 2) {
    var c = Number(l[i].trim());
    if (!isFinite(c) || l[i].trim() === "") return { erreur: x.dxfIllisible };
    paires.push([c, l[i + 1].trim()]);
  }
  var meta = {};
  paires.forEach(function (p) {
    if (p[0] !== 999) return;
    var m = /^([^:]+?)\s*:\s*(.+)$/.exec(p[1]);
    if (!m) return;
    var k = m[1].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (/^repere horizontal|^crs/.test(k)) meta.repere = m[2].slice(0, 80);
    else if (/^reference verticale|^vertical/.test(k)) meta.referenceVerticale = m[2].slice(0, 80);
    else if (/^source/.test(k)) meta.source = m[2].slice(0, 80);
    else if (/^equidistance|^interval/.test(k)) meta.equidistance = m[2].slice(0, 20);
  });
  // Unité déclarée dans l'en-tête ($INSUNITS) : null si absente ou sans unité.
  var unite = null;
  for (var u = 0; u + 1 < paires.length; u++) {
    if (paires[u][0] === 9 && paires[u][1] === "$INSUNITS" && paires[u + 1][0] === 70) { unite = INSUNITS[Number(paires[u + 1][1])] || null; break; }
    if (paires[u][0] === 2 && paires[u][1] === "ENTITIES") break;
  }
  var debut = -1;
  for (var j = 0; j + 1 < paires.length; j++) if (paires[j][0] === 0 && paires[j][1] === "SECTION" && paires[j + 1][0] === 2 && paires[j + 1][1] === "ENTITIES") { debut = j + 2; break; }
  if (debut < 0) return { erreur: x.dxfVide };
  var polylignes = [];
  var ponctuels = [];
  var ignores = {};
  var arrondis = false;
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var k = debut;
  var entite = function () {
    var e = { type: paires[k][1], g: [] };
    k++;
    while (k < paires.length && paires[k][0] !== 0) { e.g.push(paires[k]); k++; }
    return e;
  };
  var val = function (e, code) { for (var i = 0; i < e.g.length; i++) if (e.g[i][0] === code) return e.g[i][1]; return null; };
  while (k < paires.length) {
    if (paires[k][0] !== 0) { k++; continue; }
    if (paires[k][1] === "ENDSEC" || paires[k][1] === "EOF") break;
    var e = entite();
    var calque = (val(e, 8) || "0").slice(0, 60);
    if (e.type === "LINE") {
      polylignes.push({ calque: calque, ferme: false, points: [[num(val(e, 10)), num(val(e, 20)), num(val(e, 30))], [num(val(e, 11)), num(val(e, 21)), num(val(e, 31))]] });
    } else if (e.type === "LWPOLYLINE") {
      var z = num(val(e, 38));
      var pts = [];
      e.g.forEach(function (g) {
        if (g[0] === 10) pts.push([num(g[1]), 0, z]);
        else if (g[0] === 20 && pts.length) pts[pts.length - 1][1] = num(g[1]);
        else if (g[0] === 42 && num(g[1]) !== 0) arrondis = true;
      });
      if (pts.length >= 2) polylignes.push({ calque: calque, ferme: (num(val(e, 70)) & 1) === 1, points: pts });
    } else if (e.type === "POLYLINE") {
      var drap = num(val(e, 70));
      var trois = (drap & 8) === 8;
      var elev = num(val(e, 30));
      var sommets = [];
      while (k < paires.length && paires[k][0] === 0 && paires[k][1] === "VERTEX") {
        var v = entite();
        if ((num(val(v, 70)) & 16) === 16) continue;
        if (num(val(v, 42)) !== 0) arrondis = true;
        sommets.push([num(val(v, 10)), num(val(v, 20)), trois ? num(val(v, 30)) : elev]);
      }
      if (k < paires.length && paires[k][1] === "SEQEND") entite();
      if ((drap & (16 | 64)) !== 0) ignores.POLYLINE = (ignores.POLYLINE || 0) + 1;
      else if (sommets.length >= 2) polylignes.push({ calque: calque, ferme: (drap & 1) === 1, points: sommets });
    } else if (e.type === "POINT" || e.type === "CIRCLE") {
      // (Lot 3) Points et cercles : arbres possibles ; le rayon d'un cercle est gardé (diamètre du houppier).
      ponctuels.push({ calque: calque, point: [num(val(e, 10)), num(val(e, 20)), num(val(e, 30))], rayon: e.type === "CIRCLE" ? num(val(e, 40)) : null, attributs: {} });
    } else if (e.type === "INSERT") {
      // Bloc inséré : ses attributs (ATTRIB, étiquette 2, valeur 1) suivent jusqu'à SEQEND.
      var attributs = {};
      while (k < paires.length && paires[k][0] === 0 && paires[k][1] === "ATTRIB") {
        var at = entite();
        var etiquette = val(at, 2);
        if (etiquette) attributs[etiquette.slice(0, 40)] = (val(at, 1) || "").slice(0, 40);
      }
      if (k < paires.length && paires[k][0] === 0 && paires[k][1] === "SEQEND") entite();
      ponctuels.push({ calque: calque, point: [num(val(e, 10)), num(val(e, 20)), num(val(e, 30))], rayon: null, attributs: attributs });
    } else {
      ignores[e.type] = (ignores[e.type] || 0) + 1;
    }
  }
  if (!polylignes.length && !ponctuels.length) return { erreur: x.dxfVide };
  return { nom: nom, polylignes: polylignes, ponctuels: ponctuels, meta: meta, ignores: ignores, arrondis: arrondis, unite: unite };
}

async function chargerDxf() {
  var x = tx();
  var f = await planche.fichiers.ouvrir([".dxf"], { flux: true });
  if (!f) return;
  var r = lireDxf(f.nom, await f.texte());
  if (r.erreur) return alerte(x.dxfRefuse + r.erreur);
  // Unité : celle du fichier, sinon un choix explicite ; jamais supposée. Altitudes comprises.
  var unite = r.unite;
  if (!unite) {
    var u = await planche.saisie.demander(x.titreUnite, [
      { id: "unite", libelle: x.champUnite, genre: "choix", valeur: "-", choix: [{ valeur: "-", libelle: "–" }].concat(Object.keys(UNITES).map(function (k) { return { valeur: k, libelle: x.unites[k] }; })) },
    ]);
    if (!u || !UNITES[u.unite]) return alerte(x.dxfRefuse + x.sansUnite);
    unite = u.unite;
  }
  var fu = UNITES[unite];
  r.polylignes.forEach(function (p) { p.points = p.points.map(function (q) { return [q[0] * fu, q[1] * fu, q[2] * fu]; }); });
  r.ponctuels.forEach(function (p) { p.point = p.point.map(function (v) { return v * fu; }); if (p.rayon) p.rayon *= fu; });
  dxf = r;
  valeurs.calque = "";
  valeurs.calqueArbres = "";
  var ign = Object.keys(r.ignores).map(function (k) { return r.ignores[k] + " " + k; });
  if (r.arrondis) ign.push(x.arrondis);
  await info(x.dxfCharge(r.polylignes.length, r.ponctuels.length));
  if (unite !== "m" || !r.unite) await info(x.uniteLue(x.unites[unite], !!r.unite));
  if (ign.length) await info(x.ignores(ign.join(", ")));
}

var polylignesChoisies = function () { return dxf ? dxf.polylignes.filter(function (p) { return !valeurs.calque || p.calque === valeurs.calque; }) : []; };
var segmentsDe = function (p) { return p.points.length - 1 + (p.ferme ? 1 : 0); };

async function poserCourbes() {
  var x = tx();
  if (!dxf) return alerte(x.sansDxf);
  var l = polylignesChoisies();
  var n = l.reduce(function (s, p) { return s + segmentsDe(p); }, 0);
  if (n > MAX_SEGMENTS) return alerte(x.tropSegments(MAX_SEGMENTS));
  var tous = [];
  l.forEach(function (p) { tous = tous.concat(p.points); });
  var dec = decalageDe(tous);
  var b = await bordDroit();
  var minx = Infinity;
  tous.forEach(function (p) { minx = Math.min(minx, p[0] - dec[0]); });
  var ecart = Math.max(0, b.x - minx);
  var pt = function (q) { return [q[0] - dec[0] + ecart, q[1] - dec[1], q[2]]; };
  var segments = [];
  l.forEach(function (p) {
    for (var i = 0; i + 1 < p.points.length; i++) segments.push([pt(p.points[i]), pt(p.points[i + 1])]);
    if (p.ferme) segments.push([pt(p.points[p.points.length - 1]), pt(p.points[0])]);
  });
  var avantF = {};
  var avantA = {};
  b.modele.faces.forEach(function (f) { avantF[f.id] = true; });
  b.modele.aretes.forEach(function (a) { avantA[a.id] = true; });
  var nom = x.nomCourbes(valeurs.calque || x.tousCalques);
  var g = await enUnPas(x.op.courbes, async function () {
    await lignesEnLots(segments);
    // Une courbe fermée forme une face : on l'efface, la courbe reste (ses arêtes).
    var m2 = await planche.modele.lire();
    var faces = m2.faces.filter(function (f) { return !avantF[f.id]; }).map(function (f) { return f.id; });
    if (faces.length) await planche.modele.effacer(faces);
    var m3 = await planche.modele.lire();
    var g2 = await planche.modele.grouper(m3.aretes.filter(function (a) { return !avantA[a.id]; }).map(function (a) { return a.id; }), nom);
    if (ecart) await planche.modele.deplacer([g2], [-ecart, 0, 0]);
    var meta = { fichier: dxf.nom.slice(0, 80), calque: valeurs.calque || null, polylignes: l.length, decalage: dec };
    Object.keys(dxf.meta).forEach(function (k) { meta[k] = dxf.meta[k]; });
    await planche.donnees.ecrire(g2, "courbes", meta);
    return g2;
  });
  await planche.selection.definir([g]).catch(function () {});
  return info(x.courbesPosees(l.length));
}

function etatCourbes(sep) {
  var x = tx();
  var e = { lignes: [], resultats: [], vide: null };
  if (!dxf) { e.vide = x.vide.courbes; return e; }
  var calques = {};
  dxf.polylignes.forEach(function (p) {
    var c = calques[p.calque] || (calques[p.calque] = { n: 0, zmin: Infinity, zmax: -Infinity });
    c.n++;
    p.points.forEach(function (q) { c.zmin = Math.min(c.zmin, q[2]); c.zmax = Math.max(c.zmax, q[2]); });
  });
  Object.keys(calques).sort().forEach(function (k) {
    var c = calques[k];
    var alt = c.zmin === c.zmax ? fixe(c.zmin, 2, sep) + " m" : fixe(c.zmin, 2, sep) + " – " + fixe(c.zmax, 2, sep) + " m";
    e.lignes.push({ genre: "ligne", id: "calque:" + k, choisi: valeurs.calque === k, cellules: [k, String(c.n), alt] });
  });
  var r = x.res;
  var l = polylignesChoisies();
  var tous = [];
  l.forEach(function (p) { tous = tous.concat(p.points); });
  var dec = decalageDe(tous);
  e.resultats.push({ libelle: r.fichier, valeur: dxf.nom }, { libelle: r.polylignes, valeur: String(l.length) }, { libelle: r.segments, valeur: String(l.reduce(function (s, p) { return s + segmentsDe(p); }, 0)) });
  ["repere", "referenceVerticale", "source", "equidistance"].forEach(function (k) { if (dxf.meta[k]) e.resultats.push({ libelle: r[k], valeur: dxf.meta[k] }); });
  if (dec[0] || dec[1]) e.resultats.push({ libelle: r.decalage, valeur: "x −" + fixe(dec[0], 2, sep) + " · y −" + fixe(dec[1], 2, sep) + " m" });
  e.calques = Object.keys(calques).sort();
  return e;
}

// ——————————————————————————————————————————————— Unité foncière (n° 23)

async function parcellesGardees() {
  var l = await planche.donnees.lire("projet", "parcelles");
  return Array.isArray(l) ? l : [];
}
async function faceChoisie() {
  var x = tx();
  var m = await planche.modele.lire();
  var sel = await planche.selection.lire();
  var f = m.faces.filter(function (y) { return sel.indexOf(y.id) >= 0; });
  if (f.length !== 1 || sel.length !== 1) { await alerte(x.choisirFace); return null; }
  if (!horizontale(f[0])) { await alerte(x.pasHorizontale); return null; }
  return f[0];
}

async function declarerParcelle() {
  var x = tx();
  var f = await faceChoisie();
  if (!f) return;
  var l = await parcellesGardees();
  var i = l.map(function (p) { return p.face; }).indexOf(f.id);
  if (i < 0 && l.length >= MAX_PARCELLES) return alerte(x.tropParcelles);
  var actuel = i >= 0 ? l[i] : null;
  var r = await planche.saisie.demander(x.declarerParcelle, [
    { id: "reference", libelle: x.champRef, genre: "texte", valeur: actuel ? actuel.reference : "" },
    { id: "contenance", libelle: x.champContenance, genre: "texte", valeur: actuel && typeof actuel.contenance === "number" ? String(actuel.contenance) : "" },
  ]);
  if (!r) return;
  var ref = texte(r.reference).trim().slice(0, 40);
  if (!ref) return alerte(x.refVide);
  var c = texte(r.contenance).trim() === "" ? null : lireNombre(r.contenance);
  if (c !== null && !(c > 0)) return alerte(x.contenanceInvalide);
  var p = { face: f.id, reference: ref, contenance: c, aire: f.aire };
  var n = l.slice();
  if (i >= 0) n[i] = p;
  else n.push(p);
  await enUnPas(x.op.parcelle, function () { return planche.donnees.ecrire("projet", "parcelles", n); });
  if (i >= 0) await info(x.dejaDeclaree);
  return info(x.parcelleDeclaree(ref));
}

async function reunirParcelles() {
  var x = tx();
  var l = await parcellesGardees();
  if (l.length < 2) return alerte(x.unePlusieurs);
  var actuel = await planche.donnees.lire("projet", "unite");
  var r = await planche.saisie.demander(x.reunir, [{ id: "nom", libelle: x.champNomUnite, genre: "texte", valeur: actuel && actuel.nom ? actuel.nom : x.nomUniteDefaut(l.map(function (p) { return p.reference; })).slice(0, 120) }]);
  if (!r) return;
  var nom = texte(r.nom).trim().slice(0, 120) || x.nomUniteDefaut(l.map(function (p) { return p.reference; })).slice(0, 120);
  await enUnPas(x.op.unite, function () { return planche.donnees.ecrire("projet", "unite", { nom: nom, parcelles: l.map(function (p) { return p.reference; }), date: new Date().toISOString().slice(0, 10) }); });
  return info(x.reunies(l.length));
}

async function retirerParcelle(d) {
  var x = tx();
  var l = await parcellesGardees();
  var i = typeof d.id === "string" ? l.map(function (p) { return p.face; }).indexOf(d.id) : -1;
  if (i < 0) return;
  var n = l.slice(0, i).concat(l.slice(i + 1));
  await enUnPas(x.op.retirer, async function () {
    await planche.donnees.ecrire("projet", "parcelles", n);
    var u = await planche.donnees.lire("projet", "unite");
    if (u && n.length < 2) await planche.donnees.effacer("projet", "unite");
    else if (u) await planche.donnees.ecrire("projet", "unite", { nom: u.nom, parcelles: n.map(function (p) { return p.reference; }), date: u.date });
  });
  choisie = null;
  return info(x.retiree);
}

/** Parcelles avec leur surface mesurée en direct (la face existe) ou effacée ; cumuls à part. */
async function uniteFonciere() {
  var l = await parcellesGardees();
  var m = await planche.modele.lire();
  var parId = {};
  m.faces.forEach(function (f) { parId[f.id] = f; });
  var lignes = l.map(function (p) { var f = parId[p.face]; return { face: p.face, reference: p.reference, contenance: p.contenance, aire: f ? f.aire : null }; });
  var mesuree = lignes.every(function (p) { return p.aire !== null; }) ? lignes.reduce(function (s, p) { return s + p.aire; }, 0) : null;
  var contenance = lignes.length && lignes.every(function (p) { return typeof p.contenance === "number"; }) ? lignes.reduce(function (s, p) { return s + p.contenance; }, 0) : null;
  return { parcelles: lignes, mesuree: mesuree, contenance: contenance, unite: await planche.donnees.lire("projet", "unite") };
}

function ecartTexte(mes, cont, sep) {
  if (mes === null || cont === null) return { texte: "–", ton: "" };
  var d = mes - cont;
  var pct = (d / cont) * 100;
  return { texte: (d >= 0 ? "+" : "−") + fixe(Math.abs(d), 1, sep) + " m² (" + (d >= 0 ? "+" : "−") + fixe(Math.abs(pct), 1, sep) + " %)", ton: "" };
}

async function etatUnite(sep) {
  var x = tx();
  var u = await uniteFonciere();
  var e = { lignes: [], resultats: [], vide: null, pied: null };
  if (!u.parcelles.length) { e.vide = x.vide.unite; return e; }
  u.parcelles.forEach(function (p) {
    var ec = ecartTexte(p.aire, typeof p.contenance === "number" ? p.contenance : null, sep);
    e.lignes.push({ genre: "ligne", id: p.face, choisi: choisie === p.face, ton: p.aire === null ? "gris" : "", cellules: [p.reference, p.aire === null ? x.effacee : aire(p.aire, sep), typeof p.contenance === "number" ? contenanceTexte(p.contenance, sep) : x.nonEvaluee, ec.texte] });
  });
  e.pied = [u.unite ? x.res.unite : x.total, u.mesuree === null ? "–" : aire(u.mesuree, sep), u.contenance === null ? "–" : contenanceTexte(u.contenance, sep), ecartTexte(u.mesuree, u.contenance, sep).texte];
  if (u.unite) e.resultats.push({ libelle: x.res.unite, valeur: u.unite.nom });
  e.resultats.push({ libelle: x.res.mesuree, valeur: u.mesuree === null ? x.nonEvaluee : aire(u.mesuree, sep) }, { libelle: x.res.contenance, valeur: u.contenance === null ? x.nonEvaluee : contenanceTexte(u.contenance, sep) });
  return e;
}

// ——————————————————————————————————————————————— Pleine terre et biotope (n° 12)

/** Surfaces horizontales peintes, par matière, mesurées en direct. */
async function revetements() {
  var m = await planche.modele.lire();
  var mats = await planche.matieres.lire();
  var nom = {};
  mats.forEach(function (x) { nom[x.id] = x.nom; });
  var par = {};
  var ordre = [];
  m.faces.forEach(function (f) {
    if (!f.matiere || !horizontale(f)) return;
    if (!par[f.matiere]) { par[f.matiere] = { id: f.matiere, nom: nom[f.matiere] || f.matiere, surface: 0, faces: [] }; ordre.push(f.matiere); }
    par[f.matiere].surface += f.aire;
    par[f.matiere].faces.push(f.id);
  });
  return ordre.map(function (k) { return par[k]; }).sort(function (a, b) { return b.surface - a.surface; });
}
async function biotopeGarde() {
  var b = await planche.donnees.lire("projet", "biotope");
  return b && typeof b === "object" ? b : { coefficients: {}, pleineTerre: null, article: "", seuil: null };
}

async function saisirCoefficients() {
  var x = tx();
  var l = await revetements();
  if (!l.length) return alerte(x.vide.biotope);
  if (l.length > MAX_REVETEMENTS) return alerte(x.tropRevetements(MAX_REVETEMENTS));
  var b = await biotopeGarde();
  var champs = l.map(function (r, i) {
    var c = b.coefficients[r.id];
    return { id: "c" + i, libelle: x.champCoef(r.nom.slice(0, 44)), genre: "texte", valeur: typeof c === "number" ? String(c) : "" };
  });
  champs.push(
    { id: "pleine", libelle: x.champPleine, genre: "choix", valeur: b.pleineTerre && l.some(function (r) { return r.id === b.pleineTerre; }) ? b.pleineTerre : "-", choix: [{ valeur: "-", libelle: x.aucune }].concat(l.map(function (r) { return { valeur: r.id, libelle: r.nom.slice(0, 60) }; })) },
    { id: "article", libelle: x.champArticle, genre: "texte", valeur: b.article || "" },
    { id: "seuil", libelle: x.champSeuil, genre: "texte", valeur: typeof b.seuil === "number" ? String(b.seuil) : "" }
  );
  var r = await planche.saisie.demander(x.coefficients, champs);
  if (!r) return;
  var coefficients = {};
  Object.keys(b.coefficients || {}).forEach(function (k) { coefficients[k] = b.coefficients[k]; });
  for (var i = 0; i < l.length; i++) {
    var s = texte(r["c" + i]).trim();
    if (s === "") { delete coefficients[l[i].id]; continue; }
    var v = lireNombre(s);
    if (!(v >= 0 && v <= 1)) return alerte(x.coefInvalide(l[i].nom));
    coefficients[l[i].id] = v;
  }
  var seuil = texte(r.seuil).trim() === "" ? null : lireNombre(r.seuil);
  if (seuil !== null && !(seuil >= 0 && seuil <= 1)) return alerte(x.seuilInvalide);
  var garde = { coefficients: coefficients, pleineTerre: texte(r.pleine) && r.pleine !== "-" ? texte(r.pleine) : null, article: texte(r.article).trim().slice(0, 60), seuil: seuil };
  await enUnPas(x.op.biotope, function () { return planche.donnees.ecrire("projet", "biotope", garde); });
  return info(x.coefsSaisis);
}

async function etatBiotope(sep) {
  var x = tx();
  var l = await revetements();
  var e = { lignes: [], resultats: [], vide: null, pied: null };
  if (!l.length) { e.vide = x.vide.biotope; return e; }
  var b = await biotopeGarde();
  var total = 0;
  var pondere = 0;
  var complet = true;
  l.forEach(function (r) {
    var c = b.coefficients[r.id];
    var a = typeof c === "number";
    total += r.surface;
    if (a) pondere += r.surface * c;
    else complet = false;
    e.lignes.push({ genre: "ligne", id: "mat:" + r.id, choisi: choisie === "mat:" + r.id, ton: a ? "" : "gris", cellules: [r.nom, aire(r.surface, sep), a ? fixe(c, 1, sep) : "–", a ? fixe(r.surface * c, 1, sep) : x.nonEvaluee] });
  });
  var u = await uniteFonciere();
  e.pied = [u.unite ? x.res.unite : x.total, aire(total, sep), "", complet ? fixe(pondere, 1, sep) : "–"];
  var pt = b.pleineTerre ? l.filter(function (r) { return r.id === b.pleineTerre; })[0] : null;
  e.resultats.push({ libelle: x.res.pleineTerre, valeur: b.pleineTerre ? fixe(((pt ? pt.surface : 0) / total) * 100, 1, sep) + " %" : x.nonEvaluee });
  var cbs = complet ? pondere / total : null;
  e.resultats.push({ libelle: x.res.biotope, valeur: cbs === null ? x.nonEvalue : fixe(cbs, 2, sep) });
  if (typeof b.seuil === "number") {
    var ok = cbs !== null && cbs >= b.seuil - EPS;
    e.resultats.push({ libelle: x.res.seuil(b.article), valeur: fixe(b.seuil, 2, sep) + (cbs === null ? "" : " · " + (ok ? x.marge(fixe(cbs - b.seuil, 2, sep)) : x.manque(fixe(b.seuil - cbs, 2, sep)))), ton: cbs === null ? "" : ok ? "ok" : "alerte" });
  }
  if (u.contenance !== null) e.resultats.push({ libelle: x.res.contenance, valeur: contenanceTexte(u.contenance, sep) });
  return e;
}

// ——————————————————————————————————————————————— Volumes du contexte (n° 25)

async function empriseesChoisies() {
  var m = await planche.modele.lire();
  var sel = await planche.selection.lire();
  return m.faces.filter(function (f) { return sel.indexOf(f.id) >= 0 && horizontale(f); });
}
async function attributsGardes() {
  var a = await planche.donnees.lire("projet", "emprises");
  return a && typeof a === "object" ? a : {};
}

async function declarerHauteurs() {
  var x = tx();
  var l = await empriseesChoisies();
  if (!l.length) return alerte(x.vide.volumes);
  if (l.length > MAX_EMPRISES) return alerte(x.tropEmprises(MAX_EMPRISES));
  var a = await attributsGardes();
  var actuel = l.length === 1 ? a[l[0].id] : null;
  var r = await planche.saisie.demander(x.declarerHauteur, [
    { id: "hauteur", libelle: x.champH, genre: "texte", valeur: actuel && typeof actuel.hauteur === "number" ? String(actuel.hauteur) : "" },
    { id: "niveaux", libelle: x.champNiveaux, genre: "texte", valeur: actuel && typeof actuel.niveaux === "number" ? String(actuel.niveaux) : "" },
  ]);
  if (!r) return;
  var h = texte(r.hauteur).trim() === "" ? null : lireNombre(r.hauteur);
  var n = texte(r.niveaux).trim() === "" ? null : lireNombre(r.niveaux);
  if ((h !== null && !(h > 0)) || (n !== null && !(n > 0 && n === Math.floor(n)))) return alerte(x.hauteurInvalide);
  var garde = {};
  // Les attributs des faces effacées depuis sont oubliés (lecture du modèle entier : une face dans un autre groupe
  // n'est pas effacée) ; la donnée reste petite.
  var m = await planche.modele.lire({ portee: "monde", details: true });
  m.faces.forEach(function (f) { if (a[f.id]) garde[f.id] = a[f.id]; });
  l.forEach(function (f) { garde[f.id] = { hauteur: h, niveaux: n }; });
  await enUnPas(x.op.hauteur, function () { return planche.donnees.ecrire("projet", "emprises", garde); });
  return info(x.hauteursDeclarees(l.length));
}

/** Hauteur d'une emprise selon la source choisie ; `null` si elle n'est pas connue. */
function hauteurDe(f, attributs) {
  var x = tx();
  var a = attributs[f.id] || {};
  if (valeurs.source === "unique") {
    var h = lireNombre(valeurs.hauteur);
    return h > 0 ? { h: h, source: x.srcUnique } : null;
  }
  if (valeurs.source === "niveaux") {
    var e = lireNombre(valeurs.etage);
    return typeof a.niveaux === "number" && e > 0 ? { h: a.niveaux * e, source: x.srcNiveaux(a.niveaux) } : null;
  }
  return typeof a.hauteur === "number" ? { h: a.hauteur, source: x.srcAttribut } : null;
}

async function extruder() {
  var x = tx();
  var l = await empriseesChoisies();
  if (!l.length) return alerte(x.vide.volumes);
  if (l.length > MAX_EMPRISES) return alerte(x.tropEmprises(MAX_EMPRISES));
  var a = await attributsGardes();
  // Une emprise à cour intérieure (une ouverture) n'est pas extrudée : son volume comblerait la cour.
  var faire = l.map(function (f) { return { f: f, h: f.trous ? null : hauteurDe(f, a) }; }).filter(function (y) { return y.h; });
  if (!faire.length) return alerte(x.rienAExtruder);
  var sep = (await planche.unites.lire()).separateur;
  var b = await bordDroit();
  var groupes = await enUnPas(x.op.volumes, async function () {
    var g = [];
    var xc = b.x;
    for (var i = 0; i < faire.length; i++) {
      var f = faire[i].f;
      var h = faire[i].h.h;
      var minx = Infinity, maxx = -Infinity;
      f.points.forEach(function (q) { minx = Math.min(minx, q[0]); maxx = Math.max(maxx, q[0]); });
      var ecart = xc - minx;
      xc += maxx - minx + 2;
      var m0 = await planche.modele.lire();
      var avant = {};
      m0.faces.forEach(function (y) { avant[y.id] = true; });
      var pts = f.points.map(function (q) { return [q[0] + ecart, q[1], q[2]]; });
      var segs = pts.map(function (q, k) { return [q, pts[(k + 1) % pts.length]]; });
      await planche.modele.lignes(segs);
      var m1 = await planche.modele.lire();
      var base = m1.faces.filter(function (y) { return !avant[y.id]; })[0];
      if (!base) continue;
      await planche.modele.pousser(base.id, normaleDe(base.points)[2] < 0 ? -h : h);
      var m2 = await planche.modele.lire();
      var gg = await planche.modele.grouper(m2.faces.filter(function (y) { return !avant[y.id]; }).map(function (y) { return y.id; }), x.nomVolume(fixe(h, 2, sep)));
      await planche.modele.deplacer([gg], [-ecart, 0, 0]);
      await planche.donnees.ecrire(gg, "volume", { hauteur: h, source: faire[i].h.source, emprise: f.id });
      g.push(gg);
    }
    return g;
  });
  if (groupes.length) await planche.selection.definir(groupes).catch(function () {});
  return info(x.extrudes(groupes.length, l.length - groupes.length));
}

async function etatVolumes(sep) {
  var x = tx();
  var l = await empriseesChoisies();
  var e = { lignes: [], resultats: [], vide: null };
  if (!l.length) { e.vide = x.vide.volumes; return e; }
  var a = await attributsGardes();
  var n = 0;
  l.slice(0, MAX_EMPRISES).forEach(function (f, i) {
    var h = f.trous ? null : hauteurDe(f, a);
    if (h) n++;
    e.lignes.push({ genre: "ligne", id: f.id, ton: h ? "" : f.trous ? "alerte" : "gris", cellules: [x.emprise(i + 1), aire(f.aire, sep), h ? h.source : "–", h ? fixe(h.h, 2, sep) + " m" : f.trous ? x.avecCour : x.attributAbsent] });
  });
  e.resultats.push({ libelle: x.res.emprises, valeur: String(l.length) }, { libelle: x.res.extrudables, valeur: String(n) });
  if (n < l.length) e.resultats.push({ libelle: x.res.sansHauteur, valeur: String(l.length - n), ton: "alerte" });
  return e;
}

// ——————————————————————————————————————————————— Analyse du terrain (famille F09, lot 1, mission M7)
// Couleurs selon la pente ou par tranches d'altitude (légende), courbes de niveau depuis le terrain triangulé, grille de
// coordonnées dans le système du projet, et lecture au pointage (outil « Lire le terrain »). Classes, tranches,
// équidistance et pas sont saisis : rien n'est fourni par défaut. Le terrain analysé n'est jamais modifié : les
// couleurs sont posées sur une copie (une classe par groupe, sur la balise « Analyse du terrain »), le terrain analysé
// est masqué le temps de l'analyse et réaffiché quand elle est retirée.

var MAX_CLASSES = 12;
var MAX_LIGNES_GRILLE = 200;
var MAX_TRIANGLES_ANALYSE = 20000;
// Palette séquentielle lisible par les daltoniens (« viridis »), interpolée selon le nombre de classes ; la légende
// donne aussi le numéro et l'intervalle de chaque classe (elle ne repose pas sur la couleur seule).
var VIRIDIS = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
var SECTEURS_FR = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"];
var SECTEURS_EN = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

function couleurs(n) {
  var hex = function (v) { var h = Math.round(v).toString(16); return h.length < 2 ? "0" + h : h; };
  var r = [];
  for (var i = 0; i < n; i++) {
    var t = n === 1 ? 0.5 : i / (n - 1);
    var u = t * (VIRIDIS.length - 1), k = Math.min(VIRIDIS.length - 2, Math.floor(u)), f = u - k;
    var a = VIRIDIS[k], b = VIRIDIS[k + 1];
    r.push("#" + hex(a[0] + (b[0] - a[0]) * f) + hex(a[1] + (b[1] - a[1]) * f) + hex(a[2] + (b[2] - a[2]) * f));
  }
  return r;
}

// Nombre saisi positif ; `zero` admet 0 (une largeur de trottoir nulle, par exemple). Vide ou autre chose : null.
var lireNombreSaisi = function (s, zero) {
  var t = String(s || "").trim().replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  var v = Number(t);
  return isFinite(v) && (v > 0 || (zero && v === 0)) ? v : null;
};
/** Limites de classes saisies « 5 ; 10 ; 20 » : nombres positifs strictement croissants, ou un motif de refus. */
function lireLimites(texte) {
  var x = tx();
  var bruts = String(texte || "").split(";").map(function (b) { return b.trim(); }).filter(Boolean);
  if (!bruts.length) return { erreur: x.classesVides };
  var l = bruts.map(lireNombreSaisi);
  if (l.some(function (v) { return v === null; })) return { erreur: x.classesInvalides };
  for (var i = 1; i < l.length; i++) if (l[i] <= l[i - 1]) return { erreur: x.classesInvalides };
  if (l.length + 1 > MAX_CLASSES) return { erreur: x.tropDeClasses(MAX_CLASSES) };
  return { limites: l };
}

/** Terrain analysé : le terrain fini quand il existe et qu'il est choisi, sinon le terrain naturel. */
function terrainAnalyse(t) {
  var fini = t.finis[0] || null, naturel = t.naturels[0] || null;
  if (fini && (valeurs.terrainAnalyse === "fini" || !naturel)) return { objet: fini.objet, genre: "fini" };
  return naturel ? { objet: naturel.objet, genre: "naturel" } : null;
}

/**
 * Triangulation par oreilles d'une face (sommets 3D, trous éventuels), projetée sur le plan de sa plus grande composante
 * de normale. La Planche fusionne les triangles coplanaires : une face lue peut être un polygone non convexe, voire
 * troué ; l'éventail ne suffit pas.
 */
function trianglerFace(ext, trous) {
  var n = [0, 0, 0], tous = [ext].concat(trous || []);
  for (var i = 0; i < ext.length; i++) {
    var a = ext[i], b = ext[(i + 1) % ext.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  var ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  var u = (ax + 1) % 3, w = (ax + 2) % 3;
  var P = [], anneaux = tous.map(function (c) { return c.map(function (q) { P.push(q); return P.length - 1; }); });
  var p2 = function (k) { return [P[k][u], P[k][w]]; };
  var aireA = function (r) { var s = 0; for (var i = 0; i < r.length; i++) { var a = p2(r[i]), b = p2(r[(i + 1) % r.length]); s += a[0] * b[1] - b[0] * a[1]; } return s; };
  var boucle = anneaux[0].slice();
  if (aireA(boucle) < 0) boucle.reverse();
  // Trous : chacun relié au contour par un pont vers un sommet visible (du plus à droite au plus à gauche).
  var segCoupe = function (a, b, c, d) {
    var o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
    return ((o1 > 1e-12 && o2 < -1e-12) || (o1 < -1e-12 && o2 > 1e-12)) && ((o3 > 1e-12 && o4 < -1e-12) || (o3 < -1e-12 && o4 > 1e-12));
  };
  anneaux.slice(1).map(function (r) { return aireA(r) > 0 ? r.slice().reverse() : r.slice(); })
    .sort(function (r1, r2) { return Math.max.apply(null, r2.map(function (k) { return p2(k)[0]; })) - Math.max.apply(null, r1.map(function (k) { return p2(k)[0]; })); })
    .forEach(function (h) {
      var im = 0;
      h.forEach(function (k, i) { if (p2(k)[0] > p2(h[im])[0]) im = i; });
      var M = p2(h[im]);
      var cand = boucle.map(function (k, i) { return i; }).sort(function (i, j) { var A = p2(boucle[i]), B = p2(boucle[j]); return Math.hypot(A[0] - M[0], A[1] - M[1]) - Math.hypot(B[0] - M[0], B[1] - M[1]); });
      var aretes = [];
      var ajouter = function (r) { for (var i = 0; i < r.length; i++) aretes.push([p2(r[i]), p2(r[(i + 1) % r.length])]); };
      ajouter(boucle); anneaux.slice(1).forEach(ajouter);
      var j = cand.find(function (i) { var V = p2(boucle[i]); return !aretes.some(function (e) { return segCoupe(M, V, e[0], e[1]); }); });
      if (j === undefined) j = cand[0];
      var hr = h.slice(im).concat(h.slice(0, im + 1));
      boucle = boucle.slice(0, j + 1).concat(hr, [boucle[j]], boucle.slice(j + 1));
    });
  // Oreilles.
  var r = boucle.slice(), tris = [], garde = 0;
  var dansTri = function (q, a, b, c) { return orient(a, b, q) >= -1e-12 && orient(b, c, q) >= -1e-12 && orient(c, a, q) >= -1e-12; };
  while (r.length > 3 && garde++ < 100000) {
    var trouve = false;
    for (var i2 = 0; i2 < r.length; i2++) {
      var ia = r[(i2 + r.length - 1) % r.length], ib = r[i2], ic = r[(i2 + 1) % r.length];
      var A = p2(ia), B = p2(ib), C = p2(ic), o = orient(A, B, C);
      if (o <= 1e-12) continue;
      var bloque = r.some(function (k) {
        if (k === ia || k === ib || k === ic) return false;
        var Q = p2(k);
        if ((Q[0] === A[0] && Q[1] === A[1]) || (Q[0] === B[0] && Q[1] === B[1]) || (Q[0] === C[0] && Q[1] === C[1])) return false;
        return dansTri(Q, A, B, C);
      });
      if (bloque) continue;
      tris.push([P[ia], P[ib], P[ic]]);
      r.splice(i2, 1);
      trouve = true;
      break;
    }
    // Plus d'oreille franche (sommets alignés, polygone dégénéré) : le sommet le moins saillant part en éventail.
    if (!trouve) { tris.push([P[r[r.length - 1]], P[r[0]], P[r[1]]]); r.splice(0, 1); }
  }
  if (r.length === 3) tris.push([P[r[0]], P[r[1]], P[r[2]]]);
  return tris.filter(function (t) { return Math.abs(orient([t[0][u], t[0][w]], [t[1][u], t[1][w]], [t[2][u], t[2][w]])) > 1e-14; });
}

/** Triangles (coordonnées du modèle) d'un objet, lus en portée « monde » (avec détails pour les trous). */
function trianglesDe(monde, id) {
  var tris = [];
  monde.faces.forEach(function (f) {
    if (f.chemin.indexOf(id) < 0 || f.points.length < 3) return;
    if (f.points.length === 3 && !f.trous) { tris.push([f.points[0], f.points[1], f.points[2]]); return; }
    trianglerFace(f.points, f.contoursTrous || []).forEach(function (t) { tris.push(t); });
  });
  return tris;
}
var aireEnPlan = function (tr) { return Math.abs(orient(tr[0], tr[1], tr[2])) / 2; };
/** Pente d'un triangle, en % (montée / course × 100) ; `null` s'il est vertical. */
function penteTriangle(tr) {
  var u = [tr[1][0] - tr[0][0], tr[1][1] - tr[0][1], tr[1][2] - tr[0][2]], v = [tr[2][0] - tr[0][0], tr[2][1] - tr[0][1], tr[2][2] - tr[0][2]];
  var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  var h = Math.hypot(n[0], n[1]), z = Math.abs(n[2]);
  if (z < EPS * Math.max(1, h)) return { pente: null, descente: null };
  // Descente : sens horizontal de la plus grande pente (-gradient de z).
  var s = n[2] > 0 ? 1 : -1;
  return { pente: (h / z) * 100, descente: h < EPS ? null : [s * n[0] / h, s * n[1] / h] };
}
/** Partie d'un polygone (sommets 3D) comprise entre les cotes a et b (Sutherland-Hodgman sur deux demi-espaces). */
function entreCotes(poly, a, b) {
  var couper = function (p, garde, cote) {
    var r = [];
    for (var i = 0; i < p.length; i++) {
      var A = p[i], B = p[(i + 1) % p.length], ga = garde(A[2]), gb = garde(B[2]);
      if (ga) r.push(A);
      if (ga !== gb) {
        var t = (cote - A[2]) / (B[2] - A[2]);
        r.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, cote]);
      }
    }
    return r;
  };
  var p = couper(poly, function (z) { return z >= a; }, a);
  if (p.length < 3) return [];
  p = couper(p, function (z) { return z <= b; }, b);
  return p.length < 3 ? [] : p;
}
// Découpe en éventail d'un polygone découpé ; les éclats d'aire quasi nulle (sommet sur une cote de tranche) sont laissés
// de côté : la Planche refuse un triangle sans normale, et leur surface est négligeable (moins de 1 mm² en plan).
var eventail = function (p) {
  var r = [];
  for (var k = 1; k + 1 < p.length; k++) {
    var a = p[0], b = p[k], c = p[k + 1];
    var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) >= 2e-6) r.push([a, b, c]);
  }
  return r;
};

/** Classes de l'analyse : triangles, intervalle lisible et surface en plan de chacune. */
function classesAnalyse(tris, sep) {
  var x = tx();
  var u = function (v, unite) { return fixe(v, v === Math.round(v) ? 0 : 2, sep) + " " + unite; };
  var r = [];
  if (valeurs.analyse === "altitude") {
    var pas = lireNombreSaisi(valeurs.tranche);
    if (pas === null) return { erreur: x.trancheInvalide };
    var zmin = Infinity, zmax = -Infinity;
    tris.forEach(function (tr) { tr.forEach(function (q) { zmin = Math.min(zmin, q[2]); zmax = Math.max(zmax, q[2]); }); });
    var k0 = Math.floor(zmin / pas + 1e-9), k1 = Math.max(k0 + 1, Math.ceil(zmax / pas - 1e-9));
    if (k1 - k0 > MAX_CLASSES) return { erreur: x.tropDeClasses(MAX_CLASSES) };
    for (var k = k0; k < k1; k++) {
      var a = k * pas, b = (k + 1) * pas, part = [];
      tris.forEach(function (tr) { part = part.concat(eventail(entreCotes(tr, a, b))); });
      r.push({ intervalle: u(a, "m") + " – " + u(b, "m"), tris: part });
    }
  } else {
    var l = lireLimites(valeurs.classes);
    if (l.erreur) return { erreur: l.erreur };
    var bornes = l.limites;
    for (var c = 0; c <= bornes.length; c++) r.push({ intervalle: c === 0 ? x.sous(u(bornes[0], "%")) : c === bornes.length ? x.dela(u(bornes[c - 1], "%")) : u(bornes[c - 1], "%") + " – " + u(bornes[c], "%"), tris: [] });
    tris.forEach(function (tr) {
      var p = penteTriangle(tr).pente;
      if (p === null) return;
      var c2 = 0;
      while (c2 < bornes.length && p >= bornes[c2]) c2++;
      r[c2].tris.push(tr);
    });
  }
  var total = 0;
  r.forEach(function (cl) { cl.aire = cl.tris.reduce(function (s, tr) { return s + aireEnPlan(tr); }, 0); total += cl.aire; });
  var pal = couleurs(r.length);
  r.forEach(function (cl, i) { cl.numero = i + 1; cl.couleur = pal[i]; cl.part = total > 0 ? cl.aire / total : 0; });
  return { classes: r };
}

/** Objets posés par l'analyse (donnée « analyse-terrain », « courbes-terrain » ou « grille »), à la racine. */
async function objetsAnalyse(cle) {
  var lus = (await planche.objets.lire()).objets.filter(function (o) { return o.parent === null; });
  var r = [];
  for (var i = 0; i < lus.length; i++) {
    var d = await planche.donnees.lire(lus[i].id, cle).catch(function () { return null; });
    if (d) r.push({ objet: lus[i], donnee: d });
  }
  return r;
}

/** Balise du terrain analysé : celle qu'il porte, sinon celle de son genre, posée maintenant (dans l'opération). */
async function baliseDuTerrain(choix) {
  var x = tx();
  var balises = (await planche.balises.lire()) || [];
  var b = choix.objet.balise ? balises.filter(function (k) { return k.id === choix.objet.balise; })[0] : null;
  if (b) return b;
  var id = await planche.balises.creer(choix.genre === "fini" ? x.baliseFini : x.baliseNaturel);
  await planche.balises.appliquer([choix.objet.id], id);
  return { id: id, visible: true };
}

/** Dessine des triangles à côté du dessin, peint leurs faces, les groupe et ramène le groupe ; rend son identifiant. */
async function groupeDeTriangles(tris, nom, matiere) {
  var b = await bordDroit();
  var minx = Infinity;
  tris.forEach(function (tr) { tr.forEach(function (q) { minx = Math.min(minx, q[0]); }); });
  var ecart = Math.max(0, b.x - minx);
  var avant = {};
  b.modele.faces.forEach(function (f) { avant[f.id] = true; });
  for (var i = 0; i < tris.length; i += MAX_TRIANGLES_PAR_APPEL) {
    await planche.modele.triangles(tris.slice(i, i + MAX_TRIANGLES_PAR_APPEL).map(function (tr) { return tr.map(function (q) { return [q[0] + ecart, q[1], q[2]]; }); }));
  }
  var nouvelles = (await planche.modele.lire()).faces.filter(function (f) { return !avant[f.id]; }).map(function (f) { return f.id; });
  if (matiere) await planche.matieres.appliquer(nouvelles, matiere);
  var g = await planche.modele.grouper(nouvelles, nom);
  if (ecart) await planche.modele.deplacer([g], [-ecart, 0, 0]);
  return g;
}

/** Garde-fous communs : racine du dessin, terrain présent ; rend { terrains, choix, monde, tris } ou null (alerte posée). */
async function preparerAnalyse() {
  var x = tx();
  var t = await terrains();
  if (t.dans) { await alerte(x.groupeOuvertAnalyse); return null; }
  var choix = terrainAnalyse(t);
  if (!choix) { await alerte(x.sansTerrain); return null; }
  var monde = await planche.modele.lire({ portee: "monde", details: true });
  var tris = trianglesDe(monde, choix.objet.id);
  if (!tris.length) { await alerte(x.naturelVide); return null; }
  if (tris.length > MAX_TRIANGLES_ANALYSE) { await alerte(x.tropDeTriangles(MAX_TRIANGLES_ANALYSE)); return null; }
  return { terrains: t, choix: choix, monde: monde, tris: tris };
}

async function colorerTerrain() {
  var x = tx();
  var sep = (await planche.unites.lire()).separateur;
  var p = await preparerAnalyse();
  if (!p) return;
  var c = classesAnalyse(p.tris, sep);
  if (c.erreur) return alerte(c.erreur);
  var anciennes = await objetsAnalyse("analyse-terrain");
  var valeur = valeurs.analyse === "altitude" ? "altitude" : "pente";
  await enUnPas(x.op.colorer, async function () {
    // Une analyse déjà affichée est remplacée ; la visibilité d'origine de sa source est gardée.
    var visibleAvant = null;
    for (var i = 0; i < anciennes.length; i++) {
      if (anciennes[i].donnee.source === p.choix.objet.id && visibleAvant === null) visibleAvant = anciennes[i].donnee.visibleAvant;
      if (anciennes[i].donnee.source !== p.choix.objet.id && anciennes[i].donnee.balise) await planche.balises.afficher(anciennes[i].donnee.balise, anciennes[i].donnee.visibleAvant !== false);
    }
    if (anciennes.length) await planche.modele.effacer(anciennes.map(function (a) { return a.objet.id; }));
    var groupes = [];
    for (var k = 0; k < c.classes.length; k++) {
      var cl = c.classes[k];
      if (!cl.tris.length) continue;
      var mat = await planche.matieres.creer(x.nomClasse(cl.numero, cl.intervalle).slice(0, 60), cl.couleur);
      groupes.push(await groupeDeTriangles(cl.tris, x.nomClasse(cl.numero, cl.intervalle), mat));
    }
    var g = await planche.modele.grouper(groupes, x.nomAnalyse(x.valeursAnalyse[valeur]));
    await planche.balises.appliquer([g], await planche.balises.creer(x.baliseAnalyse));
    var bt = await baliseDuTerrain(p.choix);
    var legende = c.classes.map(function (cl) { return { numero: cl.numero, intervalle: cl.intervalle, couleur: cl.couleur, aire: cl.aire, part: cl.part }; });
    await planche.donnees.ecrire(g, "analyse-terrain", { source: p.choix.objet.id, genre: p.choix.genre, valeur: valeur, balise: bt.id, visibleAvant: visibleAvant === null ? bt.visible !== false : visibleAvant, legende: legende });
    await planche.balises.afficher(bt.id, false);
  });
  return info(x.colore(c.classes.length, x.valeursAnalyse[valeur]));
}

async function retirerAnalyse() {
  var x = tx();
  var t = await terrains();
  if (t.dans) return alerte(x.groupeOuvertAnalyse);
  var anciennes = await objetsAnalyse("analyse-terrain");
  if (!anciennes.length) return alerte(x.rienARetirer);
  await enUnPas(x.op.retirerAnalyse, async function () {
    await planche.modele.effacer(anciennes.map(function (a) { return a.objet.id; }));
    for (var i = 0; i < anciennes.length; i++) if (anciennes[i].donnee.balise) await planche.balises.afficher(anciennes[i].donnee.balise, anciennes[i].donnee.visibleAvant !== false);
  });
  return info(x.retireeAnalyse);
}

/** Segments des courbes de niveau d'un ensemble de triangles, aux cotes multiples de l'équidistance. */
function segmentsCourbes(tris, e) {
  var zmin = Infinity, zmax = -Infinity;
  tris.forEach(function (tr) { tr.forEach(function (q) { zmin = Math.min(zmin, q[2]); zmax = Math.max(zmax, q[2]); }); });
  var segs = [], cotes = {};
  for (var k = Math.ceil(zmin / e - 1e-9); k * e <= zmax + 1e-9; k++) {
    var z = k * e;
    tris.forEach(function (tr) {
      var pts = [];
      for (var i = 0; i < 3; i++) {
        var A = tr[i], B = tr[(i + 1) % 3];
        var da = A[2] - z, db = B[2] - z;
        // Un sommet exactement à la cote compte une fois (côté « au-dessus ») ; une arête à la cote est ignorée.
        if ((da >= 0) !== (db >= 0)) {
          var t = da / (da - db);
          pts.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, z]);
        }
      }
      if (pts.length === 2 && Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) > 1e-6) { segs.push(pts); cotes[k] = true; }
    });
  }
  return { segments: segs, courbes: Object.keys(cotes).length, zmin: zmin, zmax: zmax };
}

async function tracerCourbesTerrain() {
  var x = tx();
  var sep = (await planche.unites.lire()).separateur;
  var e = lireNombreSaisi(valeurs.equidistance);
  if (e === null) return alerte(x.equidistanceInvalide);
  var p = await preparerAnalyse();
  if (!p) return;
  var s = segmentsCourbes(p.tris, e);
  if (!s.segments.length) return alerte(x.aucuneCourbe);
  if (s.segments.length > MAX_SEGMENTS) return alerte(x.tropDeCourbes(MAX_SEGMENTS));
  var anciennes = (await objetsAnalyse("courbes-terrain")).filter(function (a) { return a.donnee.source === p.choix.objet.id; });
  var texteE = fixe(e, e === Math.round(e) ? 0 : 2, sep) + " m";
  await enUnPas(x.op.courbesTerrain, async function () {
    if (anciennes.length) await planche.modele.effacer(anciennes.map(function (a) { return a.objet.id; }));
    var b = await bordDroit();
    var minx = Infinity;
    s.segments.forEach(function (sg) { minx = Math.min(minx, sg[0][0], sg[1][0]); });
    var ecart = Math.max(0, b.x - minx);
    var avantF = {}, avantA = {};
    b.modele.faces.forEach(function (f) { avantF[f.id] = true; });
    b.modele.aretes.forEach(function (a) { avantA[a.id] = true; });
    await lignesEnLots(s.segments.map(function (sg) { return sg.map(function (q) { return [q[0] + ecart, q[1], q[2]]; }); }));
    // Une courbe fermée forme une face : on l'efface, la courbe reste (ses arêtes).
    var m2 = await planche.modele.lire();
    var faces = m2.faces.filter(function (f) { return !avantF[f.id]; }).map(function (f) { return f.id; });
    if (faces.length) await planche.modele.effacer(faces);
    var m3 = await planche.modele.lire();
    var g = await planche.modele.grouper(m3.aretes.filter(function (a) { return !avantA[a.id]; }).map(function (a) { return a.id; }), x.nomCourbesTerrain(texteE));
    if (ecart) await planche.modele.deplacer([g], [-ecart, 0, 0]);
    await planche.balises.appliquer([g], await planche.balises.creer(x.baliseCourbes));
    await planche.donnees.ecrire(g, "courbes-terrain", { source: p.choix.objet.id, equidistance: e, courbes: s.courbes, segments: s.segments.length });
  });
  return info(x.courbesTracees(s.courbes, texteE));
}

/** Axes de la grille : système du projet (point de base déclaré) ou axes locaux du dessin. */
function axesGrille(pb) {
  if (!pb) return { local: true, vers: function (q) { return [q[0], q[1]]; }, depuis: function (e, n) { return [e, n]; } };
  var r = (pb.rotation * Math.PI) / 180, si = Math.sin(r), co = Math.cos(r);
  var est = [co, -si], nord = [si, co];
  return {
    local: false,
    systeme: pb.systeme,
    vers: function (q) { return [pb.e + est[0] * q[0] + est[1] * q[1], pb.n + nord[0] * q[0] + nord[1] * q[1]]; },
    depuis: function (e, n) { var de = e - pb.e, dn = n - pb.n; return [est[0] * de + nord[0] * dn, est[1] * de + nord[1] * dn]; },
  };
}

async function tracerGrille() {
  var x = tx();
  var sep = (await planche.unites.lire()).separateur;
  var pas = lireNombreSaisi(valeurs.pasGrille);
  if (pas === null) return alerte(x.pasInvalide);
  var p = await preparerAnalyse();
  if (!p) return;
  var pb = ((await planche.calage.lire()) || {}).pointDeBase || null;
  var ax = axesGrille(pb);
  var e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity, zmin = Infinity;
  p.tris.forEach(function (tr) { tr.forEach(function (q) { var c = ax.vers(q); e0 = Math.min(e0, c[0]); e1 = Math.max(e1, c[0]); n0 = Math.min(n0, c[1]); n1 = Math.max(n1, c[1]); zmin = Math.min(zmin, q[2]); }); });
  var ke0 = Math.floor(e0 / pas), ke1 = Math.ceil(e1 / pas), kn0 = Math.floor(n0 / pas), kn1 = Math.ceil(n1 / pas);
  var nLignes = (ke1 - ke0 + 1) + (kn1 - kn0 + 1);
  if (nLignes > MAX_LIGNES_GRILLE) return alerte(x.tropDeLignes(MAX_LIGNES_GRILLE));
  var segs = [], etiquettes = [];
  var pt = function (e, n) { var q = ax.depuis(e, n); return [q[0], q[1], zmin]; };
  var nombre = function (v) { return fixe(v, v === Math.round(v) ? 0 : 2, sep); };
  for (var i = ke0; i <= ke1; i++) {
    var E = i * pas;
    segs.push([pt(E, kn0 * pas), pt(E, kn1 * pas)]);
    etiquettes.push({ ancre: pt(E, kn0 * pas), texte: (ax.local ? "x " : "E ") + nombre(E) });
  }
  for (var j = kn0; j <= kn1; j++) {
    var N = j * pas;
    segs.push([pt(ke0 * pas, N), pt(ke1 * pas, N)]);
    etiquettes.push({ ancre: pt(ke0 * pas, N), texte: (ax.local ? "y " : "N ") + nombre(N) });
  }
  var anciennes = (await objetsAnalyse("grille")).filter(function (a) { return a.donnee.source === p.choix.objet.id; });
  var texteP = nombre(pas) + " m";
  await enUnPas(x.op.grille, async function () {
    if (anciennes.length) {
      await planche.modele.effacer(anciennes.map(function (a) { return a.objet.id; }));
      var vieux = [];
      anciennes.forEach(function (a) { vieux = vieux.concat(a.donnee.textes || []); });
      var existants = {};
      ((await planche.annotations.lire()).textes || []).forEach(function (t2) { existants[t2.id] = true; });
      vieux = vieux.filter(function (id) { return existants[id]; });
      if (vieux.length) await planche.annotations.effacer(vieux);
    }
    var b = await bordDroit();
    var minx = Infinity;
    segs.forEach(function (sg) { minx = Math.min(minx, sg[0][0], sg[1][0]); });
    var ecart = Math.max(0, b.x - minx);
    var avantF = {}, avantA = {};
    b.modele.faces.forEach(function (f) { avantF[f.id] = true; });
    b.modele.aretes.forEach(function (a) { avantA[a.id] = true; });
    await lignesEnLots(segs.map(function (sg) { return sg.map(function (q) { return [q[0] + ecart, q[1], q[2]]; }); }));
    // Les lignes qui se croisent ferment des cases : ces faces sont effacées, la grille reste (ses arêtes).
    var m2 = await planche.modele.lire();
    var faces = m2.faces.filter(function (f) { return !avantF[f.id]; }).map(function (f) { return f.id; });
    if (faces.length) await planche.modele.effacer(faces);
    var m3 = await planche.modele.lire();
    var g = await planche.modele.grouper(m3.aretes.filter(function (a) { return !avantA[a.id]; }).map(function (a) { return a.id; }), x.nomGrille(texteP));
    if (ecart) await planche.modele.deplacer([g], [-ecart, 0, 0]);
    var bal = await planche.balises.creer(x.baliseGrille);
    await planche.balises.appliquer([g], bal);
    var textes = [];
    for (var k = 0; k < etiquettes.length; k++) {
      var a = etiquettes[k].ancre;
      textes.push(await planche.textes.creer(a, [a[0] - pas * 0.15, a[1] - pas * 0.15, a[2]], etiquettes[k].texte, bal));
    }
    await planche.donnees.ecrire(g, "grille", { source: p.choix.objet.id, pas: pas, local: ax.local, systeme: ax.local ? null : ax.systeme, lignes: segs.length, textes: textes });
  });
  return info(x.grilleTracee(segs.length, ax.local));
}

// ——————————————————————————————— Draper une copie du tracé (F09, lot 2a)

var DRAPAGE = {
  fr: { selection: "Sélectionnez un tracé continu à la racine (une arête ou une polyligne, sans branche).", vertical: "Le tracé contient une arête sans longueur en plan.", hors: "Le tracé sort du terrain actif ou traverse une lacune. Aucune copie créée.", continuite: "Le terrain actif présente une discontinuité d’altitude sous le tracé. Aucune copie créée.", limite: "Le tracé ou sa projection est trop complexe. Aucune copie créée.", nom: "Tracé drapé", operation: "Draper une copie sur le terrain", succes: "Copie drapée sur le terrain actif ; tracé original conservé." },
  en: { selection: "Select a continuous path at the drawing root (an edge or a polyline, without branches).", vertical: "The path contains an edge with no plan length.", hors: "The path leaves the active terrain or crosses a gap. No copy was created.", continuite: "The active terrain has an elevation discontinuity under the path. No copy was created.", limite: "The path or its projection is too complex. No copy was created.", nom: "Draped path", operation: "Drape a copy on the terrain", succes: "The copy was draped onto the active terrain; the original path was kept." },
};

var DRAPAGE_TOL = 1e-7; // mètres, tolérance de raccord ; pas d'extrapolation à travers les lacunes
var DRAPAGE_MAX_INTERSECTIONS = 1000000;

/** Une sélection d'arêtes seules, formant une chaîne (ouverte ou fermée) sans branche. */
function traceSelectionne(m, ids) {
  if (!ids.length) return null;
  var ens = new Set(ids);
  var aretes = m.aretes.filter(function (a) { return ens.has(a.id); });
  if (aretes.length !== ens.size) return null;
  var parSommet = new Map();
  var ajouter = function (q, i) {
    var k = q.join(",");
    var l = parSommet.get(k) || [];
    l.push(i);
    parSommet.set(k, l);
    return k;
  };
  var sommets = aretes.map(function (a, i) { return [ajouter(a.points[0], i), ajouter(a.points[1], i)]; });
  if (Array.from(parSommet.values()).some(function (l) { return l.length > 2; })) return null;
  var visites = new Set([0]), file = [0];
  for (var k = 0; k < file.length; k++) {
    sommets[file[k]].forEach(function (v) {
      parSommet.get(v).forEach(function (j) { if (!visites.has(j)) { visites.add(j); file.push(j); } });
    });
  }
  return visites.size === aretes.length ? aretes : null;
}

/** Paramètres d'entrée/sortie de la projection XY dans un triangle, avec altitudes barycentriques aux deux bouts. */
function intervalleDrapage(a, b, tr) {
  var p = tr[0], q = tr[1], r = tr[2], d = orient(p, q, r);
  if (Math.abs(d) <= EPS) return null;
  var poids = function (s) {
    var u = orient(q, r, s) / d, v = orient(r, p, s) / d;
    return [u, v, 1 - u - v];
  };
  var wa = poids(a), wb = poids(b), lo = 0, hi = 1;
  for (var k = 0; k < 3; k++) {
    var w = wa[k], v = wb[k];
    if (w < -EPS && v < -EPS) return null;
    if (w < -EPS) lo = Math.max(lo, w / (w - v));
    else if (v < -EPS) hi = Math.min(hi, w / (w - v));
  }
  if (hi <= lo) return null;
  var za = wa[0] * p[2] + wa[1] * q[2] + wa[2] * r[2];
  var zb = wb[0] * p[2] + wb[1] * q[2] + wb[2] * r[2];
  return { lo: lo, hi: hi, z: function (t) { return za + (zb - za) * t; } };
}

/** Assemble les intervalles couverts, sans relier deux triangles par-dessus une lacune. */
function projeterAreteDrapage(a, b, tris) {
  var dx = b[0] - a[0], dy = b[1] - a[1], longueur = Math.hypot(dx, dy);
  if (longueur <= DRAPAGE_TOL) return { erreur: "vertical" };
  var tol = DRAPAGE_TOL / longueur;
  var intervalles = tris.map(function (tr) { return intervalleDrapage(a, b, tr); }).filter(Boolean);
  intervalles.sort(function (u, v) { return u.lo - v.lo || v.hi - u.hi; });
  var fin = 0, segments = [];
  for (var k = 0; k < intervalles.length && fin < 1; k++) {
    var i = intervalles[k];
    if (i.hi <= fin) continue;
    if (i.lo > fin + tol) return { erreur: "hors" };
    var t = i.hi > 1 - tol ? 1 : i.hi;
    var point = function (u) { return [a[0] + dx * u, a[1] + dy * u, i.z(u)]; };
    var p = point(fin), q = point(t);
    var precedent = segments.length ? segments[segments.length - 1][1] : null;
    if (precedent) {
      if (Math.abs(precedent[2] - p[2]) > DRAPAGE_TOL) return { erreur: "continuite" };
      p = precedent;
    }
    segments.push([p, q]);
    fin = t;
  }
  return fin === 1 ? { segments: segments } : { erreur: "hors" };
}

async function draperTrace() {
  var x = DRAPAGE[langue] || DRAPAGE.fr;
  var m = await planche.modele.lire();
  var aretes = traceSelectionne(m, await planche.selection.lire());
  if (m.dans || !aretes) return alerte(x.selection);
  var p = await preparerAnalyse();
  if (!p) return;
  if (aretes.length * p.tris.length > DRAPAGE_MAX_INTERSECTIONS) return alerte(x.limite);
  var segments = [], minx = Infinity;
  for (var i = 0; i < aretes.length; i++) {
    var a = aretes[i].points;
    var projete = projeterAreteDrapage(a[0], a[1], p.tris);
    if (projete.erreur) return alerte(x[projete.erreur]);
    for (var k = 0; k < projete.segments.length; k++) {
      var s = projete.segments[k];
      minx = Math.min(minx, s[0][0], s[1][0]);
      segments.push(s);
    }
    if (segments.length > MAX_SEGMENTS) return alerte(x.limite);
  }
  var b = await bordDroit();
  var ecart = Math.max(0, b.x - minx);
  var anciennesAretes = new Set(b.modele.aretes.map(function (a) { return a.id; }));
  var anciennesFaces = new Set(b.modele.faces.map(function (f) { return f.id; }));
  var groupe = await enUnPas(x.operation, async function () {
    // On trace hors du dessin avant de grouper et ramener : aucune fusion avec l'original ou le terrain.
    await lignesEnLots(segments.map(function (s) { return s.map(function (q) { return [q[0] + ecart, q[1], q[2]]; }); }));
    var copie = await planche.modele.lire();
    var faces = copie.faces.filter(function (f) { return !anciennesFaces.has(f.id); });
    if (faces.length) await planche.modele.effacer(faces.map(function (f) { return f.id; }));
    var nouvelles = (await planche.modele.lire()).aretes.filter(function (a) { return !anciennesAretes.has(a.id); });
    var g = await planche.modele.grouper(nouvelles.map(function (a) { return a.id; }), x.nom);
    if (ecart) await planche.modele.deplacer([g], [-ecart, 0, 0]);
    return g;
  });
  await planche.selection.definir([groupe]).catch(function () {});
  return info(x.succes);
}

async function etatAnalyse(sep) {
  var x = tx();
  var e = { lignes: [], resultats: [], vide: null, formulaire: [] };
  var t = await terrains();
  var choix = terrainAnalyse(t);
  e.inactifs = {};
  var motif = t.dans ? x.groupeOuvertAnalyse : !choix ? x.sansTerrain : null;
  ["colorer-terrain", "retirer-analyse", "courbes-terrain", "grille-coordonnees", "draper-trace"].forEach(function (a) { e.inactifs[a] = motif; });
  if (t.naturels.length && t.finis.length) e.formulaire.push({ id: "terrainAnalyse", libelle: x.champs.terrainAnalyse, valeur: choix && choix.genre === "fini" ? "fini" : "naturel", choix: [{ valeur: "naturel", libelle: x.naturel }, { valeur: "fini", libelle: x.fini }] });
  e.formulaire.push({ id: "analyse", libelle: x.champs.analyse, valeur: valeurs.analyse, choix: [{ valeur: "pente", libelle: x.valeursAnalyse.pente }, { valeur: "altitude", libelle: x.valeursAnalyse.altitude }] });
  if (valeurs.analyse === "altitude") e.formulaire.push({ id: "tranche", libelle: x.champs.tranche, valeur: valeurs.tranche });
  else e.formulaire.push({ id: "classes", libelle: x.champs.classes, valeur: valeurs.classes });
  e.formulaire.push({ id: "equidistance", libelle: x.champs.equidistance, valeur: valeurs.equidistance }, { id: "pasGrille", libelle: x.champs.pasGrille, valeur: valeurs.pasGrille });
  if (!choix) { e.vide = x.vide.analyse; return e; }
  var r = x.res;
  e.resultats.push({ libelle: r.terrainAnalyse, valeur: choix.genre === "fini" ? x.fini : x.naturel });
  var analyses = t.dans ? [] : await objetsAnalyse("analyse-terrain");
  var a = analyses.filter(function (k) { return k.donnee.source === choix.objet.id; })[0] || analyses[0] || null;
  if (!a) e.inactifs["retirer-analyse"] = x.rienARetirer;
  e.resultats.push({ libelle: r.analyse, valeur: a ? x.valeursAnalyse[a.donnee.valeur] : r.aucune });
  if (a) {
    e.lignes = a.donnee.legende.map(function (l) { return { genre: "ligne", couleur: l.couleur, cellules: [String(l.numero), l.intervalle, aire(l.aire, sep), fixe(l.part * 100, 1, sep) + " %"] }; });
  }
  var courbes = t.dans ? [] : (await objetsAnalyse("courbes-terrain")).filter(function (k) { return k.donnee.source === choix.objet.id; });
  if (courbes.length) e.resultats.push({ libelle: r.courbesTerrain, valeur: x.resumeCourbes(courbes[0].donnee.courbes, fixe(courbes[0].donnee.equidistance, 2, sep) + " m") });
  var grilles = t.dans ? [] : (await objetsAnalyse("grille")).filter(function (k) { return k.donnee.source === choix.objet.id; });
  if (grilles.length) e.resultats.push({ libelle: r.grille, valeur: fixe(grilles[0].donnee.pas, 2, sep) + " m · " + (grilles[0].donnee.local ? "x / y" : "E / N " + (grilles[0].donnee.systeme || "")) });
  return e;
}

// ——————————————————————————————— Outil « Lire le terrain » : altitude, pente, orientation ; dénivelé entre deux points

var lecture = { tris: null, nord: null, a: null, b: null, sep: ",", choix: null };

async function activerLecture(d) {
  retenirLangue(d);
  lecture.a = null;
  lecture.b = null;
  lecture.sep = (await planche.unites.lire()).separateur;
  var t = await terrains();
  lecture.choix = t.dans ? null : terrainAnalyse(t);
  lecture.tris = lecture.choix ? trianglesDe(await planche.modele.lire({ portee: "monde", details: true }), lecture.choix.objet.id) : [];
  var site = await planche.site.lire();
  lecture.nord = site && site.emplacement && typeof site.emplacement.nord === "number" ? site.emplacement.nord : null;
  var x = tx();
  if (t.dans) await alerte(x.groupeOuvertAnalyse);
  else if (!lecture.choix) await alerte(x.sansTerrain);
  return { apercu: { segments: [], pointilles: [], points: [], contours: [], textes: [] }, etat: x.lireConsigne, curseur: "cible" };
}

/** Triangle du terrain sous un point (en plan) et altitude du terrain à sa verticale. */
function sousLePoint(q) {
  var tris = lecture.tris || [];
  for (var i = 0; i < tris.length; i++) {
    var tr = tris[i], a = tr[0], b = tr[1], c = tr[2];
    var d = orient(a, b, c);
    if (Math.abs(d) < EPS) continue;
    var l1 = orient(b, c, q) / d, l2 = orient(c, a, q) / d, l3 = 1 - l1 - l2;
    if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) return { tri: tr, z: l1 * a[2] + l2 * b[2] + l3 * c[2] };
  }
  return null;
}

function texteOrientation(desc) {
  var x = tx();
  if (!desc) return x.plat;
  if (lecture.nord === null) return x.nordAbsent;
  var az = (Math.atan2(desc[0], desc[1]) * 180) / Math.PI - lecture.nord;
  az = ((az % 360) + 360) % 360;
  var s = (langue === "en" ? SECTEURS_EN : SECTEURS_FR)[Math.round(az / 45) % 8];
  return x.orientation(s, fixe(az, 0, lecture.sep) + "°");
}

function apercuLecture(q) {
  var x = tx();
  var sep = lecture.sep;
  var vide = { segments: [], pointilles: [], points: [], contours: [], textes: [] };
  var ici = q ? sousLePoint(q) : null;
  var pt = ici ? [q[0], q[1], ici.z] : null;
  var textes = [], segments = [], points = [];
  if (pt) {
    var pe = penteTriangle(ici.tri);
    textes.push({ point: pt, texte: x.lirePoint(fixe(ici.z, 2, sep) + " m", pe.pente === null ? x.nonEvaluee : fixe(pe.pente, 1, sep) + " %", texteOrientation(pe.descente)).slice(0, 80) });
    points.push(pt);
  }
  var fin = lecture.b || pt;
  if (lecture.a) {
    points.push(lecture.a);
    // Le second point confondu avec le premier ne donne aucun dénivelé (rien à mesurer).
    if (fin && Math.hypot(fin[0] - lecture.a[0], fin[1] - lecture.a[1], fin[2] - lecture.a[2]) > EPS) {
      segments.push([lecture.a, fin]);
      var dz = fin[2] - lecture.a[2], dh = Math.hypot(fin[0] - lecture.a[0], fin[1] - lecture.a[1]);
      var milieu = [(lecture.a[0] + fin[0]) / 2, (lecture.a[1] + fin[1]) / 2, (lecture.a[2] + fin[2]) / 2];
      textes.push({ point: milieu, texte: x.lireDenivele((dz >= 0 ? "+" : "−") + fixe(Math.abs(dz), 2, sep) + " m", fixe(dh, 2, sep) + " m", dh > EPS ? fixe((Math.abs(dz) / dh) * 100, 1, sep) + " %" : x.nonEvaluee).slice(0, 80) });
      if (lecture.b) points.push(lecture.b);
    }
  }
  vide.segments = segments;
  vide.points = points;
  vide.textes = textes;
  return { apercu: vide, etat: (pt || lecture.a ? x.lireConsigne : x.horsTerrain) + (lecture.nord === null ? " " + x.nordManquant : ""), curseur: "cible" };
}

var pointDe = function (d) { var p = d && (d.point || d.vise); return Array.isArray(p) && p.length === 3 ? p : null; };

planche.outil.sur("lire-terrain", "activation", activerLecture);
planche.outil.sur("lire-terrain", "deplacement", function (d) { retenirLangue(d); return apercuLecture(pointDe(d)); });
planche.outil.sur("lire-terrain", "clic", function (d) {
  retenirLangue(d);
  var q = pointDe(d);
  var ici = q ? sousLePoint(q) : null;
  if (!ici) return apercuLecture(q);
  var pt = [q[0], q[1], ici.z];
  if (!lecture.a || lecture.b) { lecture.a = pt; lecture.b = null; }
  else lecture.b = pt;
  return apercuLecture(q);
});
planche.outil.sur("lire-terrain", "annulation", function (d) {
  retenirLangue(d);
  lecture.a = null;
  lecture.b = null;
  return apercuLecture(null);
});

// ——————————————————————————————————————————————— Panneau

// ——————————————————————————————— Poser sur le terrain et voirie (famille F09, lot 2, mission M3)
//
// Le terrain de référence (naturel, ou fini s'il existe et qu'il est choisi) n'est jamais modifié : le tracé drapé et la
// voirie sont des groupes à part, posés sur leur balise ; une ligne d'origine reste en place. La cote du terrain sous un
// point est celle du triangle qui le contient (plan du triangle), sans lissage ni valeur supposée hors du terrain.

var COULEUR_CHAUSSEE = "#6f7378";
var COULEUR_TROTTOIRS = "#cfc8b8";

/** Index en grille des triangles du terrain (en plan), pour trouver vite ceux qu'un point ou un segment touche. */
function indexTerrain(tris) {
  var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  tris.forEach(function (tr) { tr.forEach(function (q) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }); });
  var n = Math.max(1, Math.ceil(Math.sqrt(tris.length)));
  var cx = Math.max((x1 - x0) / n, 1e-6), cy = Math.max((y1 - y0) / n, 1e-6);
  var cases = {};
  var col = function (x) { return Math.min(n - 1, Math.max(0, Math.floor((x - x0) / cx))); };
  var lig = function (y) { return Math.min(n - 1, Math.max(0, Math.floor((y - y0) / cy))); };
  tris.forEach(function (tr, k) {
    var a = col(Math.min(tr[0][0], tr[1][0], tr[2][0])), b = col(Math.max(tr[0][0], tr[1][0], tr[2][0]));
    var c = lig(Math.min(tr[0][1], tr[1][1], tr[2][1])), d = lig(Math.max(tr[0][1], tr[1][1], tr[2][1]));
    for (var i = a; i <= b; i++) for (var j = c; j <= d; j++) (cases[i + "," + j] = cases[i + "," + j] || []).push(k);
  });
  return {
    tris: tris,
    dans: function (xa, ya, xb, yb) {
      if (Math.max(xa, xb) < x0 - 1e-9 || Math.min(xa, xb) > x1 + 1e-9 || Math.max(ya, yb) < y0 - 1e-9 || Math.min(ya, yb) > y1 + 1e-9) return [];
      var vus = {}, r = [];
      for (var i = col(Math.min(xa, xb)); i <= col(Math.max(xa, xb)); i++) {
        for (var j = lig(Math.min(ya, yb)); j <= lig(Math.max(ya, yb)); j++) {
          (cases[i + "," + j] || []).forEach(function (k) { if (!vus[k]) { vus[k] = true; r.push(k); } });
        }
      }
      return r;
    },
  };
}

/** Cote du terrain à la verticale d'un point (plan du triangle qui le contient), ou null hors du terrain. */
function coteSous(idx, q) {
  var ks = idx.dans(q[0], q[1], q[0], q[1]);
  for (var i = 0; i < ks.length; i++) {
    var tr = idx.tris[ks[i]], a = tr[0], b = tr[1], c = tr[2];
    var d = orient(a, b, c);
    if (Math.abs(d) < EPS) continue;
    var l1 = orient(b, c, q) / d, l2 = orient(c, a, q) / d, l3 = 1 - l1 - l2;
    if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) return l1 * a[2] + l2 * b[2] + l3 * c[2];
  }
  return null;
}

/**
 * Segment drapé : coupé à chaque arête du terrain qu'il traverse en plan, chaque morceau à la cote du terrain. Rend les
 * morceaux au-dessus du terrain (`segments`) et dit si une partie en sort (`dehors`).
 */
function draperSegment(idx, A, B) {
  var ts = [0, 1];
  var dx = B[0] - A[0], dy = B[1] - A[1];
  idx.dans(A[0], A[1], B[0], B[1]).forEach(function (k) {
    var tr = idx.tris[k];
    for (var i = 0; i < 3; i++) {
      var p = tr[i], q = tr[(i + 1) % 3];
      var ex = q[0] - p[0], ey = q[1] - p[1];
      var den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      var t = ((p[0] - A[0]) * ey - (p[1] - A[1]) * ex) / den;
      var u = ((p[0] - A[0]) * dy - (p[1] - A[1]) * dx) / den;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
    }
  });
  ts.sort(function (a, b) { return a - b; });
  var uniques = [];
  ts.forEach(function (t) { if (!uniques.length || t - uniques[uniques.length - 1] > 1e-9) uniques.push(t); });
  var pt = function (t) { return [A[0] + dx * t, A[1] + dy * t]; };
  var segments = [], dehors = false;
  for (var i = 0; i + 1 < uniques.length; i++) {
    var t0 = uniques[i], t1 = uniques[i + 1];
    var p0 = pt(t0), p1 = pt(t1);
    var z0 = coteSous(idx, p0), z1 = coteSous(idx, p1), zm = coteSous(idx, pt((t0 + t1) / 2));
    if (z0 === null || z1 === null || zm === null) { dehors = true; continue; }
    if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 1e-6) continue;
    segments.push([[p0[0], p0[1], z0], [p1[0], p1[1], z1]]);
  }
  return { segments: segments, dehors: dehors };
}

/** Lignes choisies (arêtes, et contour des faces choisies) du contexte courant, sans doublon. */
async function lignesChoisies() {
  var sel = await planche.selection.lire();
  var pris = {};
  sel.forEach(function (id) { pris[id] = true; });
  var m = await planche.modele.lire();
  var r = [], vues = {};
  var cle = function (a, b) { var u = a.map(function (v) { return v.toFixed(6); }).join(","), w = b.map(function (v) { return v.toFixed(6); }).join(","); return u < w ? u + "|" + w : w + "|" + u; };
  var ajouter = function (a, b) { var k = cle(a, b); if (!vues[k] && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) { vues[k] = true; r.push([a, b]); } };
  m.aretes.forEach(function (e) { if (pris[e.id]) ajouter(e.points[0], e.points[1]); });
  m.faces.forEach(function (f) { if (pris[f.id]) for (var i = 0; i < f.points.length; i++) ajouter(f.points[i], f.points[(i + 1) % f.points.length]); });
  return r;
}

/** Objets choisis à la racine (groupes et composants), sans les terrains eux-mêmes. */
async function objetsChoisis(t) {
  var sel = await planche.selection.lire();
  var pris = {};
  sel.forEach(function (id) { pris[id] = true; });
  var terrainsIds = {};
  t.naturels.concat(t.finis).forEach(function (k) { terrainsIds[k.objet.id] = true; });
  return (await planche.objets.lire()).objets.filter(function (o) { return o.parent === null && pris[o.id] && !terrainsIds[o.id]; });
}

/** Terrain de référence et son index ; null (alerte posée) si le contexte ou le terrain ne le permet pas. */
async function preparerDrape() {
  var x = tx(), y = x.draper;
  var t = await terrains();
  if (t.dans) { await alerte(y.groupeOuvert); return null; }
  var choix = terrainAnalyse(t);
  if (!choix) { await alerte(x.sansTerrain); return null; }
  var tris = trianglesDe(await planche.modele.lire({ portee: "monde", details: true }), choix.objet.id);
  if (!tris.length) { await alerte(x.naturelVide); return null; }
  if (tris.length > MAX_TRIANGLES_ANALYSE) { await alerte(x.tropDeTriangles(MAX_TRIANGLES_ANALYSE)); return null; }
  return { terrains: t, choix: choix, idx: indexTerrain(tris) };
}

/** Lignes en groupe : tracées à droite du dessin (rien ne se soude), faces fermées effacées, groupe ramené en place. */
async function groupeDeLignes(segs, nom) {
  var b = await bordDroit();
  var minx = Infinity;
  segs.forEach(function (sg) { minx = Math.min(minx, sg[0][0], sg[1][0]); });
  var ecart = Math.max(0, b.x - minx);
  var avantF = {}, avantA = {};
  b.modele.faces.forEach(function (f) { avantF[f.id] = true; });
  b.modele.aretes.forEach(function (a) { avantA[a.id] = true; });
  await lignesEnLots(segs.map(function (sg) { return sg.map(function (q) { return [q[0] + ecart, q[1], q[2]]; }); }));
  var m2 = await planche.modele.lire();
  var faces = m2.faces.filter(function (f) { return !avantF[f.id]; }).map(function (f) { return f.id; });
  if (faces.length) await planche.modele.effacer(faces);
  var m3 = await planche.modele.lire();
  var g = await planche.modele.grouper(m3.aretes.filter(function (a) { return !avantA[a.id]; }).map(function (a) { return a.id; }), nom);
  if (ecart) await planche.modele.deplacer([g], [-ecart, 0, 0]);
  return g;
}

/** Point d'insertion : origine d'un composant ; pour un groupe, centre du bas de sa boîte (coordonnées du modèle). */
function pointInsertion(o, monde) {
  if (o.genre === "composant") return o.origine;
  var x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  var voir = function (q) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); z0 = Math.min(z0, q[2]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); };
  monde.faces.forEach(function (f) { if (f.chemin && f.chemin.indexOf(o.id) >= 0) f.points.forEach(voir); });
  (monde.aretes || []).forEach(function (e) { if (e.chemin && e.chemin.indexOf(o.id) >= 0) e.points.forEach(voir); });
  return z0 === Infinity ? o.origine : [(x0 + x1) / 2, (y0 + y1) / 2, z0];
}

async function poserSelection() {
  var x = tx(), y = x.draper;
  var p = await preparerDrape();
  if (!p) return;
  var objets = await objetsChoisis(p.terrains);
  if (!objets.length) return alerte(y.sansObjets);
  var monde = await planche.modele.lire({ portee: "monde", details: true });
  var faire = [], hors = 0, verrous = 0, deja = 0;
  objets.forEach(function (o) {
    if (o.verrouille) { verrous++; return; }
    var q = pointInsertion(o, monde);
    var z = coteSous(p.idx, q);
    if (z === null) { hors++; return; }
    if (Math.abs(z - q[2]) < 1e-6) { deja++; return; }
    faire.push({ id: o.id, dz: z - q[2] });
  });
  if (!faire.length) return alerte(deja && !hors && !verrous ? y.dejaPoses : y.rienAPoser);
  await enUnPas(x.op.poser, async function () {
    for (var i = 0; i < faire.length; i++) await planche.modele.deplacer([faire[i].id], [0, 0, faire[i].dz]);
  });
  return info(y.poser(faire.length + deja, hors, verrous));
}

/** Lignes bout à bout en une suite ordonnée de points ; null si elles ne forment pas une seule suite ouverte. */
function suiteDe(lignes) {
  var cle = function (q) { return q[0].toFixed(6) + "," + q[1].toFixed(6) + "," + q[2].toFixed(6); };
  var voisins = {}, points = {};
  lignes.forEach(function (l, i) {
    [0, 1].forEach(function (k) {
      var c = cle(l[k]);
      points[c] = l[k];
      (voisins[c] = voisins[c] || []).push(i);
    });
  });
  var bouts = Object.keys(voisins).filter(function (c) { return voisins[c].length === 1; });
  if (bouts.length !== 2 || Object.keys(voisins).some(function (c) { return voisins[c].length > 2; })) return null;
  var suite = [points[bouts[0]]], courant = bouts[0], pris = {};
  for (var n = 0; n < lignes.length; n++) {
    var i = voisins[courant].filter(function (k) { return !pris[k]; })[0];
    if (i === undefined) return null;
    pris[i] = true;
    var l = lignes[i];
    var suivant = cle(l[0]) === courant ? l[1] : l[0];
    suite.push(suivant);
    courant = cle(suivant);
  }
  return suite.length === lignes.length + 1 ? suite : null;
}

/** Profil de voirie : triangles balayés le long de l'axe drapé ; { chaussee (en toit), trottoirs (bordures comprises) }. */
function trianglesVoirie(axe, w, t, h, d) {
  var n = axe.length;
  var dir = [];
  for (var i = 0; i + 1 < n; i++) {
    var dx = axe[i + 1][0] - axe[i][0], dy = axe[i + 1][1] - axe[i][1], l = Math.hypot(dx, dy);
    dir.push([dx / l, dy / l]);
  }
  // Profil en travers, de l'axe vers l'extérieur : [décalage en plan, écart de cote].
  var profil = [[0, 0], [w / 2, -(w / 2) * d]];
  if (t > 0) {
    if (h > 0) profil.push([w / 2, -(w / 2) * d + h]);
    profil.push([w / 2 + t, -(w / 2) * d + h]);
  }
  var stations = axe.map(function (q, i) {
    var a = dir[Math.max(0, i - 1)], b = dir[Math.min(dir.length - 1, i)];
    var tx2 = a[0] + b[0], ty2 = a[1] + b[1], lt = Math.hypot(tx2, ty2);
    var tg = lt < 1e-9 ? b : [tx2 / lt, ty2 / lt];
    var nrm = [-tg[1], tg[0]];
    // Onglet : le décalage reste perpendiculaire aux deux segments voisins (borné pour un angle très fermé).
    var k = 1 / Math.max(0.25, nrm[0] * -b[1] + nrm[1] * b[0]);
    var cote = function (s) { return profil.map(function (pr) { return [q[0] + s * nrm[0] * pr[0] * k, q[1] + s * nrm[1] * pr[0] * k, q[2] + pr[1]]; }); };
    return { gauche: cote(1), droite: cote(-1) };
  });
  var r = { chaussee: [], trottoirs: [] };
  var tris;
  var garder = function (a, b, c) {
    var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) >= 2e-6) tris.push([a, b, c]);
  };
  for (var s = 0; s + 1 < n; s++) {
    for (var j = 0; j + 1 < profil.length; j++) {
      // Premier pan : la chaussée ; les suivants : bordures et trottoirs.
      tris = j === 0 ? r.chaussee : r.trottoirs;
      var G = stations[s].gauche, G2 = stations[s + 1].gauche, D = stations[s].droite, D2 = stations[s + 1].droite;
      // Côté gauche (vers +n) : sens trigonométrique vu de dessus ; côté droit : sens inverse.
      garder(G[j], G2[j], G2[j + 1]);
      garder(G[j], G2[j + 1], G[j + 1]);
      garder(D[j], D2[j + 1], D2[j]);
      garder(D[j], D[j + 1], D2[j + 1]);
    }
  }
  return r;
}

async function tracerVoirie() {
  var x = tx(), y = x.draper;
  var sep = (await planche.unites.lire()).separateur;
  var w = lireNombreSaisi(valeurs.chaussee);
  if (w === null) return alerte(y.chausseeInvalide);
  var t = lireNombreSaisi(valeurs.trottoir, true);
  if (t === null) return alerte(y.trottoirInvalide);
  var h = lireNombreSaisi(valeurs.bordure, true);
  if (h === null) return alerte(y.bordureInvalide);
  var d = lireNombreSaisi(valeurs.devers, true);
  if (d === null || d > 10) return alerte(y.deversInvalide);
  var p = await preparerDrape();
  if (!p) return;
  var lignes = await lignesChoisies();
  if (!lignes.length) return alerte(y.sansAxe);
  var suite = suiteDe(lignes);
  if (!suite) return alerte(y.axeNonContinu);
  // Axe drapé : chaque segment coupé aux arêtes du terrain ; l'axe entier doit être au-dessus du terrain.
  var axe = [];
  for (var i = 0; i + 1 < suite.length; i++) {
    var r = draperSegment(p.idx, suite[i], suite[i + 1]);
    if (r.dehors || !r.segments.length) return alerte(y.axeHorsTerrain);
    r.segments.forEach(function (sg) {
      if (!axe.length || Math.hypot(axe[axe.length - 1][0] - sg[0][0], axe[axe.length - 1][1] - sg[0][1]) > 1e-6) axe.push(sg[0]);
      axe.push(sg[1]);
    });
  }
  var longueur = 0, penteMax = 0;
  for (var k = 0; k + 1 < axe.length; k++) {
    var dh = Math.hypot(axe[k + 1][0] - axe[k][0], axe[k + 1][1] - axe[k][1]);
    longueur += dh;
    if (dh > 1e-9) penteMax = Math.max(penteMax, Math.abs(axe[k + 1][2] - axe[k][2]) / dh);
  }
  var tv = trianglesVoirie(axe, w, t, h, d / 100);
  if (tv.chaussee.length + tv.trottoirs.length > MAX_TRIANGLES_ANALYSE) return alerte(x.tropDeTriangles(MAX_TRIANGLES_ANALYSE));
  var texteW = fixe(w, w === Math.round(w) ? 0 : 2, sep) + " m";
  var texteL = fixe(longueur, 2, sep) + " m", texteP = fixe(penteMax * 100, 1, sep) + " %";
  await enUnPas(x.op.voirie, async function () {
    // Teintes d'affichage seulement (gris de chaussée, pierre des trottoirs) : chaque pan dans son groupe, puis la voie.
    var parts = [await groupeDeTriangles(tv.chaussee, y.nomChaussee, await planche.matieres.creer(y.nomChaussee, COULEUR_CHAUSSEE))];
    if (tv.trottoirs.length) parts.push(await groupeDeTriangles(tv.trottoirs, y.nomTrottoirs, await planche.matieres.creer(y.nomTrottoirs, COULEUR_TROTTOIRS)));
    var g = await planche.modele.grouper(parts, y.nomVoirie(texteW));
    await planche.balises.appliquer([g], await planche.balises.creer(y.baliseVoirie));
    await planche.donnees.ecrire(g, "voirie", { source: p.choix.objet.id, chaussee: w, trottoir: t, bordure: h, devers: d, longueur: longueur, penteMax: penteMax });
  });
  return info(y.voirie(texteL, texteP));
}

async function etatDraper(sep) {
  var x = tx(), y = x.draper;
  var e = { lignes: [], resultats: [], vide: null, formulaire: [], inactifs: {} };
  var t = await terrains();
  var choix = terrainAnalyse(t);
  var motif = t.dans ? y.groupeOuvert : !choix ? x.sansTerrain : null;
  ["poser-selection", "profil-voirie"].forEach(function (a) { e.inactifs[a] = motif; });
  if (t.naturels.length && t.finis.length) e.formulaire.push({ id: "terrainAnalyse", libelle: x.champs.terrainDraper, valeur: choix && choix.genre === "fini" ? "fini" : "naturel", choix: [{ valeur: "naturel", libelle: x.naturel }, { valeur: "fini", libelle: x.fini }] });
  e.formulaire.push({ id: "chaussee", libelle: x.champs.chaussee, valeur: valeurs.chaussee }, { id: "trottoir", libelle: x.champs.trottoir, valeur: valeurs.trottoir }, { id: "bordure", libelle: x.champs.bordure, valeur: valeurs.bordure }, { id: "devers", libelle: x.champs.devers, valeur: valeurs.devers });
  if (!choix) { e.vide = x.vide.draper; return e; }
  var r = y.res;
  e.resultats.push({ libelle: r.terrain, valeur: choix.genre === "fini" ? x.fini : x.naturel });
  if (t.dans) return e;
  var lignes = await lignesChoisies();
  var objets = await objetsChoisis(t);
  e.resultats.push({ libelle: r.selection, valeur: y.selection(lignes.length, objets.length) });
  if (!motif && !lignes.length) e.inactifs["profil-voirie"] = y.sansAxe;
  if (!motif && !objets.length) e.inactifs["poser-selection"] = y.sansObjets;
  var voies = await objetsAnalyse("voirie");
  if (voies.length) { var v = voies[voies.length - 1].donnee; e.resultats.push({ libelle: r.voirie, valeur: y.resumeVoirie(fixe(v.longueur, 2, sep) + " m", fixe(v.penteMax * 100, 1, sep) + " %") }); }
  return e;
}

// ——————————————————————————————— Périmètre d'étude et arbres existants (famille F09, lot 3, missions M4 et M5)
//
// Rogner : le terrain (naturel et fini) est coupé au contour choisi ; ce qui sort du périmètre (part du terrain, objets
// du contexte entièrement dehors) est masqué sur la balise « Hors périmètre » ou effacé, au choix, en un seul pas.
// Arbres : chaque point, cercle ou bloc du calque choisi du DXF chargé devient un arbre posé à la cote du terrain, à la
// taille lue dans ses attributs (houppier, hauteur, tronc) ; une valeur absente donne un arbre « non dimensionné »,
// marqué par un texte, jamais une taille devinée.

var MAX_ARBRES = 150;
var COULEUR_HOUPPIER = "#5f8f4e";
var COULEUR_TRONC = "#7a5a3c";

/**
 * Contour choisi : une face sans trou (son contour) ou des lignes formant une seule boucle fermée ; null sinon. Une face
 * trouée est refusée : rogner ou terrasser sur son seul contour extérieur changerait la géométrie choisie.
 */
async function contourChoisi() {
  var sel = await planche.selection.lire();
  var pris = {};
  sel.forEach(function (id) { pris[id] = true; });
  var m = await planche.modele.lire();
  var faces = m.faces.filter(function (f) { return pris[f.id]; });
  if (faces.length === 1 && faces[0].trous > 0) return null;
  if (faces.length === 1) return { points: faces[0].points.map(function (q) { return [q[0], q[1]]; }), faces: [faces[0].id], aretes: [] };
  if (faces.length > 1) return null;
  var lignes = m.aretes.filter(function (e) { return pris[e.id]; });
  if (lignes.length < 3) return null;
  var cle = function (q) { return q[0].toFixed(6) + "," + q[1].toFixed(6); };
  var voisins = {};
  lignes.forEach(function (e, i) { [0, 1].forEach(function (k) { (voisins[cle(e.points[k])] = voisins[cle(e.points[k])] || []).push(i); }); });
  if (Object.keys(voisins).some(function (c) { return voisins[c].length !== 2; })) return null;
  var pts = [], pris2 = {}, courant = cle(lignes[0].points[0]);
  for (var n = 0; n < lignes.length; n++) {
    var i = voisins[courant].filter(function (k) { return !pris2[k]; })[0];
    if (i === undefined) return null;
    pris2[i] = true;
    var e = lignes[i];
    var a = cle(e.points[0]) === courant ? e.points[0] : e.points[1];
    var b = a === e.points[0] ? e.points[1] : e.points[0];
    pts.push([a[0], a[1]]);
    courant = cle(b);
  }
  return Object.keys(pris2).length === lignes.length ? { points: pts, faces: [], aretes: lignes.map(function (e) { return e.id; }) } : null;
}

/** Morceaux convexes d'un triangle coupé par les droites des côtés du contour qui le traversent, classés dedans / dehors. */
function couperTriangle(tr, contour) {
  var morceaux = [tr];
  var xs = tr.map(function (q) { return q[0]; }), ys = tr.map(function (q) { return q[1]; });
  var bx0 = Math.min.apply(null, xs), bx1 = Math.max.apply(null, xs), by0 = Math.min.apply(null, ys), by1 = Math.max.apply(null, ys);
  for (var i = 0; i < contour.length; i++) {
    var a = contour[i], b = contour[(i + 1) % contour.length];
    if (Math.max(a[0], b[0]) < bx0 || Math.min(a[0], b[0]) > bx1 || Math.max(a[1], b[1]) < by0 || Math.min(a[1], b[1]) > by1) continue;
    var nx = b[1] - a[1], ny = a[0] - b[0], l = Math.hypot(nx, ny);
    if (l < 1e-12) continue;
    nx /= l; ny /= l;
    var c = nx * a[0] + ny * a[1];
    var suivants = [];
    morceaux.forEach(function (p) {
      var d = p.map(function (q) { return nx * q[0] + ny * q[1] - c; });
      if (d.every(function (v) { return v >= -1e-9; }) || d.every(function (v) { return v <= 1e-9; })) { suivants.push(p); return; }
      var gauche = [], droite = [];
      for (var k = 0; k < p.length; k++) {
        var P = p[k], Q = p[(k + 1) % p.length], dp = d[k], dq = d[(k + 1) % p.length];
        if (dp >= -1e-9) gauche.push(P);
        if (dp <= 1e-9) droite.push(P);
        if ((dp > 1e-9 && dq < -1e-9) || (dp < -1e-9 && dq > 1e-9)) {
          var t = dp / (dp - dq);
          var I = [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t, P[2] + (Q[2] - P[2]) * t];
          gauche.push(I);
          droite.push(I);
        }
      }
      if (gauche.length >= 3) suivants.push(gauche);
      if (droite.length >= 3) suivants.push(droite);
    });
    morceaux = suivants;
  }
  var r = { dedans: [], dehors: [] };
  morceaux.forEach(function (p) {
    var g = [0, 0];
    p.forEach(function (q) { g[0] += q[0] / p.length; g[1] += q[1] / p.length; });
    eventail(p).forEach(function (t) { (dansPolygone(g, contour) ? r.dedans : r.dehors).push(t); });
  });
  return r;
}

/** Position d'un objet par rapport au contour, en plan : « dedans », « dehors » (entièrement) ou « cheval ». */
function placeObjet(id, monde, contour) {
  var pts = [];
  monde.faces.forEach(function (f) { if (f.chemin && f.chemin.indexOf(id) >= 0) pts = pts.concat(f.points); });
  (monde.aretes || []).forEach(function (e) { if (e.chemin && e.chemin.indexOf(id) >= 0) pts = pts.concat(e.points); });
  if (!pts.length) return "dedans";
  var dedans = 0;
  pts.forEach(function (q) { if (dansPolygone(q, contour)) dedans++; });
  if (dedans === pts.length) return "dedans";
  if (dedans > 0) return "cheval";
  // Aucun sommet dedans : à cheval si le contour entre dans l'objet (un de ses sommets dans une face, ou deux côtés qui
  // se croisent en plan), dehors sinon.
  var cotes = [];
  monde.faces.forEach(function (f) { if (f.chemin && f.chemin.indexOf(id) >= 0) for (var i = 0; i < f.points.length; i++) cotes.push([f.points[i], f.points[(i + 1) % f.points.length]]); });
  (monde.aretes || []).forEach(function (e) { if (e.chemin && e.chemin.indexOf(id) >= 0) cotes.push(e.points); });
  var dansUneFace = monde.faces.some(function (f) { return f.chemin && f.chemin.indexOf(id) >= 0 && contour.some(function (q) { return dansPolygone(q, f.points); }); });
  if (dansUneFace) return "cheval";
  for (var k = 0; k < contour.length; k++) {
    var a = contour[k], b = contour[(k + 1) % contour.length];
    if (cotes.some(function (s) { return croisent(a, b, s[0], s[1]); })) return "cheval";
  }
  return "dehors";
}

async function rognerPerimetre() {
  var x = tx(), y = x.perimetre;
  var t = await terrains();
  if (t.dans) return alerte(y.groupeOuvert);
  var c = await contourChoisi();
  if (!c) return alerte(y.sansContour);
  var contour = c.points;
  var aire2 = 0;
  for (var i = 0; i < contour.length; i++) aire2 += contour[i][0] * contour[(i + 1) % contour.length][1] - contour[(i + 1) % contour.length][0] * contour[i][1];
  if (Math.abs(aire2) < 1e-6) return alerte(y.sansContour);
  var monde = await planche.modele.lire({ portee: "monde", details: true });
  var listeT = t.naturels.concat(t.finis);
  var coupes = listeT.map(function (k) {
    var r = { objet: k.objet, dedans: [], dehors: [] };
    trianglesDe(monde, k.objet.id).forEach(function (tr) { var q = couperTriangle(tr, contour); r.dedans = r.dedans.concat(q.dedans); r.dehors = r.dehors.concat(q.dehors); });
    return r;
  });
  if (coupes.some(function (k) { return k.dedans.length + k.dehors.length > MAX_TRIANGLES_ANALYSE; })) return alerte(x.tropDeTriangles(MAX_TRIANGLES_ANALYSE));
  var terrainsIds = {};
  listeT.forEach(function (k) { terrainsIds[k.objet.id] = true; });
  var autres = (await planche.objets.lire()).objets.filter(function (o) { return o.parent === null && !terrainsIds[o.id]; });
  var dehors = [], cheval = 0;
  autres.forEach(function (o) { var p = placeObjet(o.id, monde, contour); if (p === "dehors") dehors.push(o.id); else if (p === "cheval") cheval++; });
  var masquer = valeurs.horsPerimetre !== "effacer";
  var coupesUtiles = coupes.filter(function (k) { return k.dehors.length; });
  if (!coupesUtiles.length && !dehors.length) return alerte(y.rienDehors);
  if (coupes.some(function (k) { return !k.dedans.length; })) return alerte(y.terrainDehors);
  var nouveaux = {};
  await enUnPas(x.op.rogner, async function () {
    var bHors = masquer ? await planche.balises.creer(y.baliseHors) : null;
    // Chaque terrain coupé est refait : sa part dedans garde son nom, ses données, sa balise et son verrou.
    for (var k = 0; k < coupesUtiles.length; k++) {
      var ct = coupesUtiles[k];
      var donnees = (await planche.donnees.lire(ct.objet.id)) || {};
      var g = await groupeDeTriangles(ct.dedans, ct.objet.nom, ct.objet.matiere || null);
      nouveaux[ct.objet.id] = g;
      for (var cle in donnees) await planche.donnees.ecrire(g, cle, donnees[cle]);
      if (ct.objet.balise) await planche.balises.appliquer([g], ct.objet.balise);
      if (masquer) {
        var h = await groupeDeTriangles(ct.dehors, y.nomHors(ct.objet.nom), ct.objet.matiere || null);
        await planche.balises.appliquer([h], bHors);
      }
    }
    // Un terrain verrouillé (le naturel l'est dès que le terrain fini existe) est déverrouillé le temps de l'effacer ;
    // sa part gardée reprend son verrou plus bas.
    var verrouilles = coupesUtiles.filter(function (k) { return k.objet.verrouille; }).map(function (k) { return k.objet.id; });
    if (verrouilles.length) await planche.objets.verrouiller(verrouilles, false);
    await planche.modele.effacer(coupesUtiles.map(function (k) { return k.objet.id; }));
    // Le terrain fini garde le lien vers son terrain naturel refait.
    for (var f in nouveaux) {
      var d2 = (await planche.donnees.lire(nouveaux[f])) || {};
      if (d2["terrain-fini"] && nouveaux[d2["terrain-fini"].source]) {
        var tf = d2["terrain-fini"];
        tf.source = nouveaux[tf.source];
        await planche.donnees.ecrire(nouveaux[f], "terrain-fini", tf);
      }
    }
    for (var v in nouveaux) {
      var o = listeT.filter(function (k) { return k.objet.id === v; })[0].objet;
      if (o.verrouille) await planche.objets.verrouiller([nouveaux[v]], true);
    }
    if (dehors.length) {
      if (masquer) await planche.balises.appliquer(dehors, bHors);
      else await planche.modele.effacer(dehors);
    }
    if (masquer) await planche.balises.afficher(bHors, false);
  });
  return info(y.rogne(coupesUtiles.length, dehors.length, cheval, masquer));
}

// ——— Arbres existants depuis le relevé (DXF)

/** Attributs d'un arbre, lus par nom (sans accents ni casse) ; valeurs en mètres, sinon absentes. */
function tailleArbre(p) {
  var a = {};
  Object.keys(p.attributs || {}).forEach(function (k) {
    var n = k.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    var v = lireNombreSaisi(p.attributs[k]);
    if (v === null) return;
    if (/^(houppier|couronne|diametre_?houppier|crown)/.test(n)) a.houppier = v;
    else if (/^(hauteur|haut|height|h)$/.test(n)) a.hauteur = v;
    else if (/^(tronc|diametre_?tronc|trunk)/.test(n)) a.tronc = v;
    else if (/^(circonference|circ)/.test(n)) a.tronc = v / Math.PI;
  });
  // Un cercle dessiné donne le houppier par son diamètre (géométrie lue, pas devinée).
  if (a.houppier === undefined && p.rayon) a.houppier = 2 * p.rayon;
  return a;
}

var ponctuelsChoisis = function () { return dxf && dxf.ponctuels ? dxf.ponctuels.filter(function (p) { return p.calque === valeurs.calqueArbres; }) : []; };

/** Triangles d'un arbre : houppier en icosaèdre subdivisé, tronc en prisme octogonal (s'il est dimensionné). */
function trianglesArbre(q, a) {
  var r = a.houppier / 2;
  var cz = q[2] + Math.max(a.hauteur - r, r);
  var phi = (1 + Math.sqrt(5)) / 2;
  var v = [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]];
  var f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  var unit = function (p) { var l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; };
  var place = function (p) { return [q[0] + p[0] * r, q[1] + p[1] * r, cz + p[2] * r]; };
  var houppier = [];
  f.forEach(function (t) {
    var A = unit(v[t[0]]), B = unit(v[t[1]]), C = unit(v[t[2]]);
    var ab = unit([A[0] + B[0], A[1] + B[1], A[2] + B[2]]), bc = unit([B[0] + C[0], B[1] + C[1], B[2] + C[2]]), ca = unit([C[0] + A[0], C[1] + A[1], C[2] + A[2]]);
    [[A, ab, ca], [ab, B, bc], [ca, bc, C], [ab, bc, ca]].forEach(function (s) { houppier.push(s.map(place)); });
  });
  var tronc = [];
  if (a.tronc) {
    var rt = a.tronc / 2, haut = cz - r * 0.6;
    for (var k = 0; k < 8; k++) {
      var t0 = (k * Math.PI) / 4, t1 = ((k + 1) * Math.PI) / 4;
      var p0 = [q[0] + rt * Math.cos(t0), q[1] + rt * Math.sin(t0)], p1 = [q[0] + rt * Math.cos(t1), q[1] + rt * Math.sin(t1)];
      tronc.push([[p0[0], p0[1], q[2]], [p1[0], p1[1], q[2]], [p1[0], p1[1], haut]]);
      tronc.push([[p0[0], p0[1], q[2]], [p1[0], p1[1], haut], [p0[0], p0[1], haut]]);
    }
  }
  return { houppier: houppier, tronc: tronc };
}

async function poserArbres() {
  var x = tx(), y = x.perimetre;
  var sep = (await planche.unites.lire()).separateur;
  if (!dxf) return alerte(y.sansDxf);
  if (!valeurs.calqueArbres) return alerte(y.sansCalque);
  var l = ponctuelsChoisis();
  if (!l.length) return alerte(y.sansCalque);
  if (l.length > MAX_ARBRES) return alerte(y.tropArbres(MAX_ARBRES));
  var p = await preparerDrape();
  if (!p) return;
  var tous = [];
  dxf.polylignes.forEach(function (pl) { tous = tous.concat(pl.points); });
  var dec = decalageDe(tous.length ? tous : l.map(function (k) { return k.point; }));
  var faire = [], hors = 0;
  l.forEach(function (k) {
    var q = [k.point[0] - dec[0], k.point[1] - dec[1]];
    var z = coteSous(p.idx, q);
    if (z === null) { hors++; return; }
    faire.push({ q: [q[0], q[1], z], a: tailleArbre(k) });
  });
  if (!faire.length) return alerte(y.arbresHors);
  var dimensionnes = faire.filter(function (k) { return k.a.houppier && k.a.hauteur; });
  var nd = faire.length - dimensionnes.length;
  await enUnPas(x.op.arbres, async function () {
    var bA = await planche.balises.creer(y.baliseArbres);
    var groupes = [];
    var mH = dimensionnes.length ? await planche.matieres.creer(y.matHouppier, COULEUR_HOUPPIER) : null;
    var mT = dimensionnes.some(function (k) { return k.a.tronc; }) ? await planche.matieres.creer(y.matTronc, COULEUR_TRONC) : null;
    for (var i = 0; i < dimensionnes.length; i++) {
      var k = dimensionnes[i];
      var tr = trianglesArbre(k.q, k.a);
      var parts = [await groupeDeTriangles(tr.houppier, y.matHouppier, mH)];
      if (tr.tronc.length) parts.push(await groupeDeTriangles(tr.tronc, y.matTronc, mT));
      var g = await planche.modele.grouper(parts, y.nomArbre(fixe(k.a.houppier, 1, sep) + " m", fixe(k.a.hauteur, 1, sep) + " m"));
      await planche.donnees.ecrire(g, "arbre", { houppier: k.a.houppier, hauteur: k.a.hauteur, tronc: k.a.tronc === undefined ? null : k.a.tronc });
      groupes.push(g);
    }
    if (groupes.length) {
      var tout = await planche.modele.grouper(groupes, y.nomArbres);
      await planche.balises.appliquer([tout], bA);
      await planche.donnees.ecrire(tout, "arbres", { calque: valeurs.calqueArbres, poses: groupes.length, nonDimensionnes: nd, hors: hors });
    }
    // Non dimensionnés : un texte à leur place, sans volume (aucune taille n'est devinée).
    for (var j = 0; j < faire.length; j++) {
      if (faire[j].a.houppier && faire[j].a.hauteur) continue;
      var q = faire[j].q;
      await planche.textes.creer(q, [q[0], q[1], q[2] + 1.5], y.nonDimensionne, bA);
    }
  });
  return info(y.arbres(dimensionnes.length, nd, hors));
}

async function etatPerimetre(sep) {
  var x = tx(), y = x.perimetre;
  var e = { lignes: [], resultats: [], vide: null, formulaire: [], inactifs: {} };
  var t = await terrains();
  var choix = terrainAnalyse(t);
  e.formulaire.push({ id: "horsPerimetre", libelle: x.champs.horsPerimetre, valeur: valeurs.horsPerimetre, choix: [{ valeur: "masquer", libelle: y.masquer }, { valeur: "effacer", libelle: y.effacer }] });
  var calques = {};
  ((dxf && dxf.ponctuels) || []).forEach(function (p) { calques[p.calque] = (calques[p.calque] || 0) + 1; });
  e.formulaire.push({ id: "calqueArbres", libelle: x.champs.calqueArbres, valeur: valeurs.calqueArbres, choix: [{ valeur: "", libelle: "–" }].concat(Object.keys(calques).sort().map(function (k) { return { valeur: k, libelle: k + " (" + calques[k] + ")" }; })) });
  e.inactifs["rogner-perimetre"] = t.dans ? y.groupeOuvert : null;
  e.inactifs["poser-arbres"] = t.dans ? y.groupeOuvert : !choix ? x.sansTerrain : !dxf ? y.sansDxf : !ponctuelsChoisis().length ? y.sansCalque : null;
  if (!t.dans && !(await contourChoisi())) e.inactifs["rogner-perimetre"] = y.sansContour;
  if (!choix && !dxf) { e.vide = x.vide.perimetre; return e; }
  if (choix) e.resultats.push({ libelle: y.res.terrain, valeur: choix.genre === "fini" ? x.fini : x.naturel });
  if (dxf) e.resultats.push({ libelle: y.res.dxf, valeur: dxf.nom });
  // Arbres du calque choisi : une ligne par arbre, tailles lues ou « non évaluée ».
  ponctuelsChoisis().forEach(function (p, i) {
    var a = tailleArbre(p);
    var m = function (v) { return v === undefined ? y.nonEvalue : fixe(v, 2, sep) + " m"; };
    e.lignes.push({ genre: "ligne", ton: a.houppier && a.hauteur ? undefined : "alerte", cellules: [String(i + 1), m(a.houppier), m(a.hauteur), m(a.tronc)] });
  });
  var poses = await objetsAnalyse("arbres");
  if (poses.length) { var d = poses[poses.length - 1].donnee; e.resultats.push({ libelle: y.res.arbres, valeur: y.resumeArbres(d.poses, d.nonDimensionnes) }); }
  return e;
}

// ——————————————————————————————————————————————— Ratios d'urbanisme (lot 4)

var FORMAT_URBANISME = "fadi-regles-urbanisme/1";
// Clés de la table : sens de la comparaison et pourcentage ou non (la hauteur de coupe n'est pas comparée).
var REGLES_URBANISME = [
  { cle: "emprise", sens: "max", pourcent: true },
  { cle: "densite", sens: "max", pourcent: false },
  { cle: "pleineTerre", sens: "min", pourcent: true },
  { cle: "hauteurCoupe", sens: null, pourcent: false },
];

/** Table lue et vérifiée : chaque règle présente a une valeur et une source ; une règle vide du modèle est absente. */
function lireTableUrbanisme(brut) {
  var e = tx().ratios.erreurs;
  var d;
  try { d = JSON.parse(texte(brut).replace(/^﻿/, "")); } catch (err) { return { erreur: e.json }; }
  if (!d || d.format !== FORMAT_URBANISME) return { erreur: e.format };
  if (!["commune", "version"].every(function (k) { return typeof d[k] === "string" && d[k].trim(); }) || typeof d.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return { erreur: e.entete };
  var r = d.regles && typeof d.regles === "object" ? d.regles : {};
  var regles = {};
  var n = 0;
  for (var i = 0; i < REGLES_URBANISME.length; i++) {
    var k = REGLES_URBANISME[i];
    var v = r[k.cle];
    if (v === undefined || v === null || (v && (v.valeur === null || v.valeur === undefined) && !texte(v.source).trim())) continue;
    var ok = v && typeof v.valeur === "number" && isFinite(v.valeur) && v.valeur >= 0 && (!k.pourcent || v.valeur <= 100) && typeof v.source === "string" && v.source.trim();
    if (!ok) return { erreur: e.regle(k.cle) };
    regles[k.cle] = { valeur: v.valeur, source: v.source.trim().slice(0, 160), relu: v.relu === true };
    n++;
  }
  if (!n) return { erreur: e.vide };
  return { table: { commune: d.commune.trim().slice(0, 60), zone: texte(d.zone).trim().slice(0, 40), article: texte(d.article).trim().slice(0, 120), version: d.version.trim().slice(0, 20), date: d.date, regles: regles }, n: n };
}

async function chargerReglesUrbanisme() {
  var x = tx(), y = x.ratios;
  var f = await planche.fichiers.ouvrir([".json"], { archiver: true });
  if (!f) return;
  if (!f.archive) return alerte(y.archiveRefusee);
  var r = lireTableUrbanisme(f.texte);
  if (r.erreur) return alerte(y.reglesRefusees + r.erreur);
  r.table.archive = { id: f.archive.id, empreinte: f.archive.empreinte, nom: String(f.nom || "").slice(0, 80) };
  await enUnPas(x.op.reglesUrbanisme, function () { return planche.donnees.ecrire("projet", "urbanisme.regles", r.table); });
  return info(y.reglesChargees(r.n));
}

async function enregistrerModeleUrbanisme() {
  var y = tx().ratios;
  var vide = function () { return { valeur: null, source: "", relu: false }; };
  var modele = { format: FORMAT_URBANISME, commune: "", zone: "", article: "", version: "1", date: new Date().toISOString().slice(0, 10), unites: y.unites, regles: { emprise: vide(), densite: vide(), pleineTerre: vide(), hauteurCoupe: vide() } };
  if (await planche.fichiers.enregistrer(y.fichierModele, JSON.stringify(modele, null, 2) + "\n")) await info(y.modeleEnregistre);
}

/** Quantités mesurées en direct : terrain, emprise et surface coupée des volumes de la balise choisie, pleine terre. */
async function quantitesUrbanisme(table) {
  var u = await uniteFonciere();
  var q = { terrain: u.parcelles.length ? u.mesuree : null, emprise: null, surface: null, pleineTerre: null, raisons: {} };
  var balise = valeurs.baliseProjet;
  var ids = [];
  if (balise) {
    var p = await planche.geometrie.projection(null, []);
    ids = p.solides.filter(function (s) { return s.balise === balise; }).map(function (s) { return s.id; });
    q.emprise = ids.length ? (await planche.geometrie.projection(ids)).aire : 0;
  } else q.raisons.emprise = q.raisons.surface = "balise";
  var h = table && table.regles.hauteurCoupe ? table.regles.hauteurCoupe.valeur : null;
  var niveaux = (await planche.niveaux.lire()).niveaux;
  if (balise && h === null) q.raisons.surface = "coupe";
  else if (balise && !niveaux.length) q.raisons.surface = "niveaux";
  else if (balise) {
    q.surface = 0;
    for (var k = 0; k < niveaux.length && ids.length; k++) q.surface += (await planche.geometrie.coupe(niveaux[k].altitude + h, ids)).aire;
  }
  var b = await biotopeGarde();
  if (b.pleineTerre) {
    var rv = (await revetements()).filter(function (r) { return r.id === b.pleineTerre; })[0];
    q.pleineTerre = rv ? rv.surface : 0;
  } else q.raisons.pleineTerre = "pleineTerre";
  return q;
}

/** Une ligne par ratio : valeur du projet, règle citée, état « conforme / hors règle / non évalué ». */
function lignesRatios(q, table, sep) {
  var y = tx().ratios;
  var l = [];
  var vals = { emprise: q.emprise, densite: q.surface, pleineTerre: q.pleineTerre };
  REGLES_URBANISME.forEach(function (k) {
    if (!k.sens) return;
    var regle = table ? table.regles[k.cle] || null : null;
    var ratio = q.terrain > 0 && vals[k.cle] !== null ? vals[k.cle] / q.terrain : null;
    var projet = ratio === null ? tx().nonEvalue : k.pourcent ? fixe(ratio * 100, 1, sep) + " %" : fixe(ratio, 2, sep);
    var texteRegle = regle ? (k.sens === "max" ? y.maximum : y.minimum)(k.pourcent ? fixe(regle.valeur, 1, sep) + " %" : fixe(regle.valeur, 2, sep)) + (regle.relu ? "" : " · " + y.nonRelue) : y.sansRegle;
    var etat = "nonEvalue";
    if (ratio !== null && regle) {
      var cible = k.pourcent ? regle.valeur / 100 : regle.valeur;
      etat = (k.sens === "max" ? ratio <= cible + 1e-9 : ratio >= cible - 1e-9) ? "conforme" : "hors";
    }
    l.push({ cle: k.cle, regle: regle, ratio: ratio, etat: etat, cellules: [y.ratios[k.cle], projet, texteRegle, y.etats[etat]], ton: etat === "conforme" ? "ok" : etat === "hors" ? "alerte" : "gris" });
  });
  return l;
}

async function tableUrbanisme() {
  var t = await planche.donnees.lire("projet", "urbanisme.regles");
  return t && t.regles ? t : null;
}

async function etatRatios(sep) {
  var x = tx(), y = x.ratios;
  var e = { lignes: [], resultats: [], vide: null, formulaire: [], inactifs: {} };
  var balises = await planche.balises.lire();
  if (valeurs.baliseProjet && !balises.some(function (b) { return b.id === valeurs.baliseProjet; })) valeurs.baliseProjet = "";
  e.formulaire.push({ id: "baliseProjet", libelle: x.champs.baliseProjet, valeur: valeurs.baliseProjet, choix: [{ valeur: "", libelle: y.aucuneBalise }].concat(balises.map(function (b) { return { valeur: b.id, libelle: b.nom.slice(0, 60) }; })) });
  var table = await tableUrbanisme();
  var q = await quantitesUrbanisme(table);
  if (q.terrain === null) { e.vide = x.vide.ratios; e.inactifs["exporter-ratios"] = x.vide.ratios; }
  else lignesRatios(q, table, sep).forEach(function (r) { e.lignes.push({ genre: "ligne", ton: r.ton, cellules: r.cellules }); });
  var m2 = function (v, cle) { return v === null ? x.nonEvaluee + (q.raisons[cle] ? " (" + y.raisons[q.raisons[cle]] + ")" : "") : aire(v, sep); };
  e.resultats.push({ libelle: y.res.terrain, valeur: m2(q.terrain, "terrain") });
  e.resultats.push({ libelle: y.res.emprise, valeur: m2(q.emprise, "emprise") });
  e.resultats.push({ libelle: y.res.surface, valeur: m2(q.surface, "surface") });
  e.resultats.push({ libelle: y.res.pleineTerre, valeur: m2(q.pleineTerre, "pleineTerre") });
  e.resultats.push({ libelle: y.res.table, valeur: table ? y.table(table) : y.sansTable });
  return e;
}

async function exporterRatios() {
  var x = tx(), y = x.ratios;
  var sep = (await planche.unites.lire()).separateur;
  var table = await tableUrbanisme();
  var q = await quantitesUrbanisme(table);
  if (q.terrain === null) return alerte(x.vide.ratios);
  var champ = function (s) { return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var lignes = [y.csvEntete].concat(lignesRatios(q, table, sep).map(function (r) {
    return [r.cellules[0], r.cellules[1], r.regle ? r.cellules[2].split(" · ")[0] : "", r.regle ? r.regle.source : "", r.regle ? (r.regle.relu ? y.oui : y.non) : "", r.cellules[3]].map(champ).join(";");
  }));
  var v = function (n) { return n === null ? x.nonEvaluee : fixe(n, 2, sep); };
  lignes.push("", y.csvQuantites, [y.res.terrain + " (m²)", v(q.terrain)].map(champ).join(";"), [y.res.emprise + " (m²)", v(q.emprise)].map(champ).join(";"), [y.res.surface + " (m²)", v(q.surface)].map(champ).join(";"), [y.res.pleineTerre + " (m²)", v(q.pleineTerre)].map(champ).join(";"));
  if (table) lignes.push([y.res.table, y.table(table)].map(champ).join(";"));
  if (await planche.fichiers.enregistrer(y.fichierCsv, lignes.join("\n") + "\n")) await info(y.exporte);
}

// ——————————————————————————————— Retoucher le terrain (famille F09, lot 5, mission M2)
//
// Seul le terrain fini se retouche : le terrain naturel reste celui du relevé. Chaque retouche refait le groupe du terrain
// fini (nom, données, balise et verrou gardés) en un seul pas d'annulation ; les analyses posées avant sont à refaire.

var retouche = { maillage: null, objet: null, sep: ",", vise: null };

/** Maillage indexé d'une soupe de triangles : sommets fusionnés par leur position en plan, triangles dans le sens direct. */
function maillageDe(tris) {
  var V = [], T = [], index = {};
  var cle = function (q) { return Math.round(q[0] * 1e5) + "," + Math.round(q[1] * 1e5); };
  var sommet = function (q) { var k = cle(q); if (index[k] === undefined) { index[k] = V.length; V.push([q[0], q[1], q[2]]); } return index[k]; };
  tris.forEach(function (tr) {
    var t = tr.map(sommet);
    if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) return;
    var o = orient(V[t[0]], V[t[1]], V[t[2]]);
    if (Math.abs(o) < 2e-6) return;
    T.push(o > 0 ? t : [t[0], t[2], t[1]]);
  });
  return { V: V, T: T };
}
var trianglesDuMaillage = function (M) { return M.T.map(function (t) { return t.map(function (i) { return M.V[i].slice(); }); }); };

/** Triangle du maillage qui contient le point en plan : { k, l } (coordonnées barycentriques) ou null. */
function triangleSous(M, q) {
  for (var k = 0; k < M.T.length; k++) {
    var t = M.T[k], a = M.V[t[0]], b = M.V[t[1]], c = M.V[t[2]];
    var d = orient(a, b, c);
    var l = [orient(b, c, q) / d, orient(c, a, q) / d];
    l.push(1 - l[0] - l[1]);
    if (l[0] >= -1e-9 && l[1] >= -1e-9 && l[2] >= -1e-9) return { k: k, l: l };
  }
  return null;
}
var coteMaillage = function (M, s) { var t = M.T[s.k]; return s.l[0] * M.V[t[0]][2] + s.l[1] * M.V[t[1]][2] + s.l[2] * M.V[t[2]][2]; };

/** Insère un point (cote donnée, sinon celle du terrain) : sommet existant, arête coupée en deux, ou triangle en trois. */
function insererPoint(M, q, z) {
  var s = triangleSous(M, q);
  if (!s) return -1;
  var t = M.T[s.k];
  var zz = typeof z === "number" ? z : coteMaillage(M, s);
  for (var i = 0; i < 3; i++) {
    var v = M.V[t[i]];
    if (Math.hypot(v[0] - q[0], v[1] - q[1]) < 1e-6) { if (typeof z === "number") v[2] = z; return t[i]; }
  }
  var n = M.V.length;
  M.V.push([q[0], q[1], zz]);
  // Sur une arête : le coefficient du sommet opposé est nul.
  var nul = -1;
  for (var j = 0; j < 3; j++) if (Math.abs(s.l[j]) < 1e-9) nul = j;
  if (nul < 0) {
    M.T.splice(s.k, 1, [t[0], t[1], n], [t[1], t[2], n], [t[2], t[0], n]);
    return n;
  }
  // Sommet opposé à l'arête (u, v) : t[nul] ; l[j] est le poids de t[j] dans le triangle (t[1], t[2]) pour j = 0, etc.
  var opp = t[nul], u = t[(nul + 1) % 3], w = t[(nul + 2) % 3];
  M.T.splice(s.k, 1, [opp, u, n], [opp, n, w]);
  for (var k = 0; k < M.T.length; k++) {
    var r = M.T[k];
    for (var e = 0; e < 3; e++) {
      if (r[e] === w && r[(e + 1) % 3] === u) {
        var o2 = r[(e + 2) % 3];
        M.T.splice(k, 1, [o2, w, n], [o2, n, u]);
        return n;
      }
    }
  }
  return n;
}

/** Retourne l'arête (u, v) : refusé au bord, ou quand le quadrilatère n'est pas strictement convexe. */
function retournerArete(M, u, v) {
  var E = tableAretes(M.T);
  var tr = E.A[cleArete(u, v)];
  if (!tr || tr.length !== 2) return "bord";
  var p = M.T[tr[0]].filter(function (x) { return x !== u && x !== v; })[0];
  var q = M.T[tr[1]].filter(function (x) { return x !== u && x !== v; })[0];
  if (!croisent(M.V[u], M.V[v], M.V[p], M.V[q])) return "concave";
  M.T[tr[0]] = orient(M.V[p], M.V[q], M.V[u]) > 0 ? [p, q, u] : [q, p, u];
  M.T[tr[1]] = orient(M.V[p], M.V[q], M.V[v]) > 0 ? [p, q, v] : [q, p, v];
  return null;
}

/** Terrain fini et son maillage (coordonnées du modèle), ou un motif de refus. */
async function terrainARetoucher(t, monde) {
  var x = tx(), y = x.retouches;
  t = t || await terrains();
  if (t.dans) return { motif: y.groupeOuvert };
  if (!t.finis.length) return { motif: t.naturels.length ? y.sansFini : x.sansTerrain };
  var f = t.finis[0];
  var tris = trianglesDe(monde || await planche.modele.lire({ portee: "monde", details: true }), f.objet.id);
  if (tris.length > MAX_TRIANGLES_ANALYSE) return { motif: x.tropDeTriangles(MAX_TRIANGLES_ANALYSE) };
  return { fini: f, maillage: maillageDe(tris) };
}

/** Refait le terrain fini depuis le maillage retouché, en un pas : nom, données, balise et verrou gardés. */
async function refaireTerrainFini(fini, M, op) {
  var o = fini.objet;
  var donnees = (await planche.donnees.lire(o.id)) || {};
  return enUnPas(op, async function () {
    var g = await groupeDeTriangles(trianglesDuMaillage(M), o.nom, o.matiere || null);
    for (var cle in donnees) await planche.donnees.ecrire(g, cle, cle === "terrain-fini" ? Object.assign({}, donnees[cle], { triangles: M.T.length }) : donnees[cle]);
    if (o.balise) await planche.balises.appliquer([g], o.balise);
    if (o.verrouille) await planche.objets.verrouiller([o.id], false);
    await planche.modele.effacer([o.id]);
    if (o.verrouille) await planche.objets.verrouiller([g], true);
    return g;
  });
}

// ——— Outil « Retoucher le terrain » : cote d'un sommet, ou arête retournée, selon le réglage de l'onglet.

async function activerRetouche(d) {
  retenirLangue(d);
  retouche.sep = (await planche.unites.lire()).separateur;
  retouche.vise = null;
  var r = await terrainARetoucher();
  retouche.maillage = r.maillage || null;
  retouche.objet = r.fini || null;
  if (r.motif) await alerte(r.motif);
  return apercuRetouche(null);
}

/** Élément visé sous le point : le sommet le plus proche du triangle survolé, ou son arête la plus proche. */
function viseRetouche(q) {
  var M = retouche.maillage;
  if (!M || !q) return null;
  var s = triangleSous(M, q);
  if (!s) return null;
  var t = M.T[s.k];
  if (valeurs.retouche === "arete") {
    var best = null;
    for (var i = 0; i < 3; i++) {
      var a = M.V[t[i]], b = M.V[t[(i + 1) % 3]];
      var dd = Math.abs(orient(a, b, q)) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
      if (!best || dd < best.d) best = { d: dd, u: t[i], v: t[(i + 1) % 3] };
    }
    return { genre: "arete", u: best.u, v: best.v };
  }
  var k = 0;
  for (var j = 1; j < 3; j++) if (s.l[j] > s.l[k]) k = j;
  return { genre: "sommet", i: t[k] };
}

function apercuRetouche(q) {
  var y = tx().retouches;
  var M = retouche.maillage;
  var vide = { segments: [], pointilles: [], points: [], contours: [], textes: [] };
  if (!M) return { apercu: vide, etat: y.consigneSans, curseur: "cible" };
  var v = viseRetouche(q);
  retouche.vise = v;
  if (!v) return { apercu: vide, etat: !q ? (valeurs.retouche === "arete" ? y.consigneArete : y.consigneSommet) : y.horsTerrain, curseur: "cible" };
  if (v.genre === "sommet") {
    var p = M.V[v.i];
    vide.points.push(p);
    vide.textes.push({ point: p, texte: y.sommet(fixe(p[2], 2, retouche.sep) + " m") });
    return { apercu: vide, etat: y.consigneSommet, curseur: "cible" };
  }
  var a = M.V[v.u], b = M.V[v.v];
  vide.segments.push([a, b]);
  var E = tableAretes(M.T);
  var tr = E.A[cleArete(v.u, v.v)];
  var ok = tr && tr.length === 2;
  if (ok) {
    var p1 = M.T[tr[0]].filter(function (x) { return x !== v.u && x !== v.v; })[0];
    var p2 = M.T[tr[1]].filter(function (x) { return x !== v.u && x !== v.v; })[0];
    vide.pointilles.push([M.V[p1], M.V[p2]]);
    ok = croisent(a, b, M.V[p1], M.V[p2]);
  }
  vide.textes.push({ point: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], texte: !tr || tr.length !== 2 ? y.areteBord : ok ? y.areteRetourner : y.areteConcaveCourt });
  return { apercu: vide, etat: y.consigneArete, curseur: "cible" };
}

async function clicRetouche(d) {
  retenirLangue(d);
  var x = tx(), y = x.retouches;
  var q = pointDe(d);
  var v = viseRetouche(q);
  if (!v || !retouche.maillage) return apercuRetouche(q);
  var M = retouche.maillage;
  if (v.genre === "sommet") {
    var p = M.V[v.i];
    var r = await planche.saisie.demander(y.titreCote, [{ id: "cote", libelle: y.champCote, genre: "texte", valeur: fixe(p[2], 2, retouche.sep) }]);
    if (!r) return apercuRetouche(q);
    var z = lireNombre(r.cote);
    if (!isFinite(z)) { await alerte(y.coteInvalide); return apercuRetouche(q); }
    var avant = p[2];
    p[2] = z;
    await refaireTerrainFini(retouche.objet, M, x.op.coteSommet);
    await info(y.coteFixee(fixe(avant, 2, retouche.sep) + " m", fixe(z, 2, retouche.sep) + " m"));
  } else {
    var motif = retournerArete(M, v.u, v.v);
    if (motif) { await alerte(motif === "bord" ? y.areteBord : y.areteConcave); return apercuRetouche(q); }
    await refaireTerrainFini(retouche.objet, M, x.op.retourner);
    await info(y.retournee);
  }
  // Le groupe est refait : le maillage est relu pour la retouche suivante.
  var r2 = await terrainARetoucher();
  retouche.maillage = r2.maillage || null;
  retouche.objet = r2.fini || null;
  await rafraichir();
  return apercuRetouche(q);
}

planche.outil.sur("retoucher-terrain", "activation", activerRetouche);
planche.outil.sur("retoucher-terrain", "deplacement", function (d) { retenirLangue(d); return apercuRetouche(pointDe(d)); });
planche.outil.sur("retoucher-terrain", "clic", clicRetouche);
planche.outil.sur("retoucher-terrain", "annulation", function (d) { retenirLangue(d); return apercuRetouche(null); });

// ——— Rupture imposée dans le terrain déjà fait (pied ou crête de talus, bordure, fil d'eau).

async function imposerRupture() {
  var x = tx(), y = x.retouches;
  var r = await terrainARetoucher();
  if (r.motif) return alerte(r.motif);
  var segs = await lignesChoisies();
  if (!segs.length) return alerte(y.sansLignes);
  var M = r.maillage;
  // Toutes les extrémités doivent être au-dessus du terrain : une rupture n'en sort pas.
  var dehors = segs.some(function (s) { return !triangleSous(M, s[0]) || !triangleSous(M, s[1]); });
  if (dehors) return alerte(y.ruptureDehors);
  // Chaque segment coupe le terrain là où il croise une arête (cote prise sur la ligne) : des triangles courts le long
  // de la rupture, plutôt qu'un éventail de triangles effilés ; les morceaux restants sont forcés.
  var chaines = segs.map(function (sg) {
    var a = sg[0], b = sg[1], ts = [];
    Object.keys(tableAretes(M.T).A).forEach(function (k) {
      var uv = k.split(","), c = M.V[+uv[0]], d = M.V[+uv[1]];
      var den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (Math.abs(den) < 1e-12) return;
      var t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
      var u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
      if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) ts.push(t);
    });
    ts.sort(function (p, q) { return p - q; });
    var pts = [0].concat(ts, [1]).filter(function (t, i, l) { return i === 0 || t - l[i - 1] > 1e-6; });
    return pts.map(function (t) { return insererPoint(M, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], a[2] + t * (b[2] - a[2])); });
  });
  var E = tableAretes(M.T);
  var forcees = 0;
  chaines.forEach(function (ch) {
    var ok = true;
    for (var i = 0; i + 1 < ch.length; i++) decouperContrainte(M.V, ch[i], ch[i + 1]).forEach(function (m) { if (!forcerArete(M.V, M.T, E, m[0], m[1])) ok = false; });
    if (ok) forcees++;
  });
  await refaireTerrainFini(r.fini, M, x.op.rupture);
  return info(y.ruptureImposee(forcees, segs.length));
}

async function etatRetouches(sep) {
  var x = tx(), y = x.retouches;
  var e = { lignes: [], resultats: [], vide: null, formulaire: [], inactifs: {} };
  e.formulaire.push({ id: "retouche", libelle: x.champs.retouche, valeur: valeurs.retouche, choix: [{ valeur: "sommet", libelle: y.modeSommet }, { valeur: "arete", libelle: y.modeArete }] });
  var t = await terrains();
  var yp = textePinceau(), cible = ciblePinceau(t);
  e.formulaire.push(
    { id: "pinceauCible", libelle: yp.cible, valeur: cible ? cible.objet.id : "", choix: [{ valeur: "", libelle: yp.choix }].concat(t.finis.map(function (v) { return { valeur: v.objet.id, libelle: v.objet.nom }; })) },
    { id: "pinceauRayon", libelle: yp.rayon, valeur: valeurs.pinceauRayon },
    { id: "pinceauDelta", libelle: yp.delta, valeur: valeurs.pinceauDelta }
  );
  var a = pinceau.apercu;
  var resultatPinceau = { libelle: yp.titre, valeur: pinceau.motif || (!a ? yp.consigne : yp.synthese(a.touches.size, (a.delta > 0 ? "+" : "") + fixe(a.delta, decimalesExactes(a.delta), sep) + " m")) };
  e.inactifs["pinceau-appliquer"] = !pinceau.actif || !a ? yp.consigne : null;
  e.inactifs["pinceau-annuler"] = !a && !pinceau.geste ? yp.aucun : null;
  var motif = t.dans ? y.groupeOuvert : !t.finis.length ? (t.naturels.length ? y.sansFini : x.sansTerrain) : null;
  e.inactifs["imposer-rupture"] = motif || (!(await lignesChoisies()).length ? y.sansLignes : null);
  if (motif) { e.vide = motif; e.resultats.push(resultatPinceau); return e; }
  var f = t.finis[0];
  var M = maillageDe(trianglesDe(await planche.modele.lire({ portee: "monde", details: true }), f.objet.id));
  var zs = M.V.map(function (v) { return v[2]; });
  e.resultats.push({ libelle: y.res.terrain, valeur: f.objet.nom });
  e.resultats.push({ libelle: y.res.sommets, valeur: String(M.V.length) });
  e.resultats.push({ libelle: y.res.triangles, valeur: String(M.T.length) });
  if (zs.length) e.resultats.push({ libelle: y.res.altitudes, valeur: fixe(Math.min.apply(null, zs), 2, sep) + " – " + fixe(Math.max.apply(null, zs), 2, sep) + " m" });
  e.resultats.push(resultatPinceau);
  return e;
}

// ——— F09.5 : pinceau du terrain fini (Maj+T, J). Le geste n'écrit jamais ; seul Appliquer appelle l'hôte.
var pinceau = { actif: false, generation: 0, terrain: null, geste: null, apercu: null, motif: null };
var P_EPS = 1e-8, P_LIMITE = 1024;
var messagesPinceau = {
  fr: {
    titre: "Pinceau du terrain fini", rayon: "Rayon au sol (m)", delta: "Variation signée (m)", cible: "Terrain fini",
    consigne: "Maj+T, J : cliquez ou glissez sur le terrain fini, puis appliquez.", choix: "Choisissez le terrain fini à retoucher.",
    hors: "Le geste doit rester sur le terrain fini, sans traverser de trou.", aucun: "Aucun sommet touché.",
    rayonInvalide: "Saisissez un rayon positif et une variation non nulle, en mètres.", perime: "Le dessin ou la cible a changé : recommencez le geste.",
    verrouille: "Ce terrain fini est verrouillé.", invisible: "Affichez le terrain fini avant de le retoucher.",
    indisponible: "Le terrain partage sa définition avec un autre objet.", geometrie: "Ce terrain ne peut pas être retouché sans modifier sa structure.",
    trop: "Terrain ou geste trop détaillé pour le pinceau.", connectivite: "La retouche modifierait la connectivité du terrain : rien n’a changé.",
    positions: "La retouche ne contient aucun déplacement valable.", fini: "Pinceau appliqué ; les analyses antérieures sont à recalculer.",
    soutien: "Survol : cercle et sommets. Glisser puis relâcher : aperçu. Échap : annuler.",
    synthese: function (n, v) { return n + (n === 1 ? " sommet · " : " sommets · ") + v; },
  },
  en: {
    titre: "Finished terrain brush", rayon: "Radius on ground (m)", delta: "Signed change (m)", cible: "Finished terrain",
    consigne: "Shift+T, J: click or drag over the finished terrain, then apply.", choix: "Choose the finished terrain to edit.",
    hors: "The stroke must stay on the finished terrain without crossing a hole.", aucun: "No vertices affected.",
    rayonInvalide: "Enter a positive radius and a non-zero change, in metres.", perime: "The drawing or target changed: start the stroke again.",
    verrouille: "This finished terrain is locked.", invisible: "Show the finished terrain before editing it.",
    indisponible: "The terrain shares its definition with another object.", geometrie: "This terrain cannot be edited without changing its structure.",
    trop: "The terrain or stroke is too detailed for the brush.", connectivite: "The edit would change terrain connectivity: nothing was changed.",
    positions: "The edit contains no valid displacement.", fini: "Terrain brush applied; recompute earlier analyses.",
    soutien: "Hover: circle and vertices. Drag and release: preview. Escape: cancel.",
    synthese: function (n, v) { return n + (n === 1 ? " vertex · " : " vertices · ") + v; },
  },
};
/** Revue F2 (#866) : la variation affichée est celle appliquée (jusqu'au micromètre), jamais arrondie à zéro. */
function decimalesExactes(v) {
  var n = 2;
  while (n < 6 && Number(v.toFixed(n)) !== v) n++;
  return n;
}
var textePinceau = function () { return messagesPinceau[langue] || messagesPinceau.fr; };
function motifPinceau(motif) {
  var y = textePinceau(), r = tx().retouches;
  return motif === "contexte" ? r.groupeOuvert : motif === "absent" ? r.sansFini : y[motif] || y.perime;
}
function reglerPinceau() {
  var rayon = lireNombre(valeurs.pinceauRayon), delta = lireNombre(valeurs.pinceauDelta);
  return isFinite(rayon) && rayon > 0 && rayon <= 1e6 && isFinite(delta) && Math.abs(delta) >= 1e-6 && Math.abs(delta) <= 1e6
    ? { rayon: rayon, delta: delta } : null;
}
/** Grille bornée, locale au geste : une recherche ne parcourt pas toutes les faces du relevé. */
function indexPinceau(items) {
  if (!items.length) return function () { return []; };
  var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  items.forEach(function (i) { x0 = Math.min(i.minX, x0); y0 = Math.min(i.minY, y0); x1 = Math.max(i.maxX, x1); y1 = Math.max(i.maxY, y1); });
  var n = Math.min(64, Math.ceil(Math.sqrt(items.length))), dx = Math.max(P_EPS, (x1 - x0) / n), dy = Math.max(P_EPS, (y1 - y0) / n);
  var cellule = function (v, a, d) { return Math.min(n - 1, Math.max(0, Math.floor((v - a) / d))); };
  var grille = new Map(), larges = [];
  items.forEach(function (item) {
    var ix = cellule(item.minX - P_EPS, x0, dx), jx = cellule(item.maxX + P_EPS, x0, dx);
    var iy = cellule(item.minY - P_EPS, y0, dy), jy = cellule(item.maxY + P_EPS, y0, dy);
    if ((jx - ix + 1) * (jy - iy + 1) > 128) { larges.push(item); return; }
    for (var x = ix; x <= jx; x++) for (var y = iy; y <= jy; y++) {
      var k = x * n + y;
      if (!grille.has(k)) grille.set(k, []);
      grille.get(k).push(item);
    }
  });
  return function (minX, minY, maxX, maxY) {
    if (maxX < x0 - P_EPS || maxY < y0 - P_EPS || minX > x1 + P_EPS || minY > y1 + P_EPS) return [];
    var ix = cellule(minX, x0, dx), jx = cellule(maxX, x0, dx), iy = cellule(minY, y0, dy), jy = cellule(maxY, y0, dy);
    if (ix === jx && iy === jy) {
      var liste = grille.get(ix * n + iy) || [];
      return larges.length ? liste.concat(larges) : liste;
    }
    var resultats = new Set(larges);
    for (var x = ix; x <= jx; x++) for (var y = iy; y <= jy; y++) {
      var v = grille.get(x * n + y);
      if (v) v.forEach(function (item) { resultats.add(item); });
    }
    return Array.from(resultats);
  };
}
/** Calcul XY dans le repère du dessin, avec les vrais contours extérieurs et intérieurs (aucun éventail fictif). */
function surfacePinceau(lu) {
  var points = new Map(lu.sommets.map(function (s) { return [s.id, s.point]; }));
  var bord = new Map();
  var faces = lu.faces.map(function (anneaux) {
    anneaux.forEach(function (a) {
      for (var i = 0; i < a.length; i++) {
        var u = a[i], v = a[(i + 1) % a.length], cle = u < v ? u + "\0" + v : v + "\0" + u;
        var r = bord.get(cle);
        if (r) r.n++;
        else bord.set(cle, { n: 1, a: points.get(u), b: points.get(v) });
      }
    });
    var lignes = anneaux.map(function (a) { return a.map(function (id) { return points.get(id); }); });
    var ext = lignes[0], o = ext[0], relatif = ext.map(function (q) { return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; });
    var n = normaleDe(relatif);
    return {
      anneaux: lignes, o: o, n: n,
      minX: Math.min.apply(null, ext.map(function (q) { return q[0]; })), maxX: Math.max.apply(null, ext.map(function (q) { return q[0]; })),
      minY: Math.min.apply(null, ext.map(function (q) { return q[1]; })), maxY: Math.max.apply(null, ext.map(function (q) { return q[1]; })),
    };
  });
  if (faces.some(function (f) { return Math.abs(f.n[2]) < P_EPS; }) || Array.from(bord.values()).some(function (e) { return e.n > 2; })) return null;
  var bords = Array.from(bord.values()).filter(function (e) { return e.n === 1; }).map(function (e) {
    return { a: e.a, b: e.b, minX: Math.min(e.a[0], e.b[0]), maxX: Math.max(e.a[0], e.b[0]), minY: Math.min(e.a[1], e.b[1]), maxY: Math.max(e.a[1], e.b[1]) };
  });
  return { id: lu.id, version: lu.version, sommets: lu.sommets, faces: indexPinceau(faces), bords: indexPinceau(bords) };
}
function pointSurSegmentPinceau(q, a, b) {
  var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  if (l < P_EPS) return Math.hypot(q[0] - a[0], q[1] - a[1]) <= P_EPS;
  var t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l;
  return t >= -P_EPS && t <= l + P_EPS && Math.abs(orient(a, b, q)) <= P_EPS * l;
}
function contientAnneauPinceau(q, a) {
  if (a.some(function (x, i) { return pointSurSegmentPinceau(q, x, a[(i + 1) % a.length]); })) return 0;
  return dansPolygone(q, a) ? 1 : -1;
}
function cotePinceau(s, q) {
  var choix = null;
  var candidates = s.faces(q[0], q[1], q[0], q[1]);
  for (var i = 0; i < candidates.length; i++) {
    var f = candidates[i];
    if (q[0] < f.minX - P_EPS || q[0] > f.maxX + P_EPS || q[1] < f.minY - P_EPS || q[1] > f.maxY + P_EPS) continue;
    if (contientAnneauPinceau(q, f.anneaux[0]) < 0 || f.anneaux.slice(1).some(function (a) { return contientAnneauPinceau(q, a) > 0; })) continue;
    var z = f.o[2] - (f.n[0] * (q[0] - f.o[0]) + f.n[1] * (q[1] - f.o[1])) / f.n[2];
    // Superposition de deux surfaces distinctes : aucun choix d'altitude arbitraire.
    if (!isFinite(z) || (choix !== null && Math.abs(choix - z) > P_EPS)) return null;
    choix = z;
  }
  return choix;
}
function pointEntrePinceau(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
/** Coupe le segment aux vrais bords, puis examine chaque intervalle : un trou même plus étroit qu'un pas est refusé. */
function segmentDansPinceau(s, a, b) {
  var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  if (l2 <= P_EPS * P_EPS) return cotePinceau(s, a) !== null;
  if (cotePinceau(s, a) === null || cotePinceau(s, b) === null) return false;
  var ts = [0, 1], minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]), minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]);
  s.bords(minX, minY, maxX, maxY).forEach(function (e) {
    if (e.maxX < minX - P_EPS || e.minX > maxX + P_EPS || e.maxY < minY - P_EPS || e.minY > maxY + P_EPS) return;
    var x = e.a[0] - a[0], y = e.a[1] - a[1], ex = e.b[0] - e.a[0], ey = e.b[1] - e.a[1];
    var det = dx * ey - dy * ex;
    if (Math.abs(det) > P_EPS) {
      var t = (x * ey - y * ex) / det, u = (x * dy - y * dx) / det;
      if (t > 0 && t < 1 && u >= -P_EPS && u <= 1 + P_EPS) ts.push(t);
    } else if (Math.abs(x * dy - y * dx) <= P_EPS * Math.sqrt(l2)) {
      var t0 = (x * dx + y * dy) / l2, t1 = t0 + (ex * dx + ey * dy) / l2;
      if (t0 > 0 && t0 < 1) ts.push(t0);
      if (t1 > 0 && t1 < 1) ts.push(t1);
    }
  });
  ts.sort(function (x, y) { return x - y; });
  for (var i = 1; i < ts.length; i++) if ((ts[i] - ts[i - 1]) * Math.sqrt(l2) > P_EPS && cotePinceau(s, pointEntrePinceau(a, b, (ts[i] + ts[i - 1]) / 2)) === null) return false;
  return true;
}
/** Le maximum d'influence d'un segment dépend de la trajectoire, pas de la densité des événements. */
function influencePinceau(s, a, b, r, touches) {
  var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  var minX = Math.min(a[0], b[0]) - r, maxX = Math.max(a[0], b[0]) + r, minY = Math.min(a[1], b[1]) - r, maxY = Math.max(a[1], b[1]) + r;
  s.sommets.forEach(function (v) {
    var q = v.point;
    if (q[0] < minX || q[0] > maxX || q[1] < minY || q[1] > maxY) return;
    var t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    var p = pointEntrePinceau(a, b, t);
    var u = Math.hypot(q[0] - p[0], q[1] - p[1]) / r;
    if (u >= 1) return;
    var poids = Math.pow(1 - u * u, 2);
    if (poids <= (touches.get(v.id) || 0) || !segmentDansPinceau(s, p, q)) return;
    touches.set(v.id, poids);
  });
}
function pointPinceau(d) {
  var q = d && (d.nature === "libre" ? d.vise || d.point : d.point || d.vise);
  return Array.isArray(q) && q.length === 3 && q.every(Number.isFinite) ? q : null;
}
function presentationPinceau(q) {
  var s = pinceau.terrain, y = textePinceau(), r = reglerPinceau();
  var dessin = { contours: [], points: [] }, z = q && s ? cotePinceau(s, q) : null;
  var a = pinceau.apercu || pinceau.geste, touches = pinceau.apercu ? a.touches : new Map();
  if (r && s && q && z !== null) {
    var cercle = [];
    for (var i = 0; i < 32; i++) {
      var theta = i * 2 * Math.PI / 32;
      cercle.push([q[0] + r.rayon * Math.cos(theta), q[1] + r.rayon * Math.sin(theta), z]);
    }
    if (cercle.every(function (p) { return p.every(function (c) { return Math.abs(c) <= 1e6; }); })) dessin.contours.push(cercle);
    if (!pinceau.apercu && (!a || !a.motif)) influencePinceau(s, q, q, r.rayon, touches);
  }
  if (s && touches.size) dessin.points = s.sommets.filter(function (v) { return touches.has(v.id); }).slice(0, 200).map(function (v) { return v.point; });
  var etat = pinceau.motif || (!r ? y.rayonInvalide : a && a.motif ? a.motif : q && z === null ? y.hors : y.soutien);
  if (pinceau.apercu) etat = y.synthese(touches.size, y.consigne);
  return { apercu: dessin, etat: etat, curseur: "cible" };
}
function reinitialiserPinceau() {
  pinceau.generation++;
  pinceau.terrain = null;
  pinceau.geste = null;
  pinceau.apercu = null;
  pinceau.motif = null;
}
function ciblePinceau(t) {
  if (valeurs.pinceauCible) return t.finis.find(function (f) { return f.objet.id === valeurs.pinceauCible; });
  return t.finis.length === 1 ? t.finis[0] : null;
}
async function chargerPinceau() {
  reinitialiserPinceau();
  var g = pinceau.generation, y = textePinceau(), t = await terrains(), cible = ciblePinceau(t);
  if (g !== pinceau.generation || !pinceau.actif) return;
  if (t.dans) { pinceau.motif = motifPinceau("contexte"); return; }
  if (!t.finis.length) { pinceau.motif = motifPinceau("absent"); return; }
  if (!cible) { pinceau.motif = y.choix; return; }
  var lu = await planche.demander("site.terrain-fini-lire", { id: cible.objet.id });
  if (g !== pinceau.generation || !pinceau.actif) return;
  if (lu.motif) { pinceau.motif = motifPinceau(lu.motif); return; }
  pinceau.terrain = surfacePinceau(lu);
  if (!pinceau.terrain) pinceau.motif = y.geometrie;
}
async function activerPinceau(d) {
  retenirLangue(d);
  pinceau.actif = true;
  if (onglet !== "retouches") { onglet = "retouches"; page = 0; choisie = null; }
  await chargerPinceau();
  await planche.panneau.ouvrir(PANNEAU);
  await rafraichir();
  return presentationPinceau(null);
}
function commencerPinceau(d) {
  var q = pointPinceau(d), s = pinceau.terrain, r = reglerPinceau();
  pinceau.apercu = null;
  pinceau.geste = null;
  if (!q || !r || !s || cotePinceau(s, q) === null) return presentationPinceau(q);
  pinceau.geste = { chemin: [q], rayon: r.rayon, delta: r.delta, motif: null, touches: new Map() };
  return presentationPinceau(q);
}
function etendrePinceau(q) {
  var g = pinceau.geste, s = pinceau.terrain, y = textePinceau();
  if (!g || g.motif || !s) return;
  var n = g.chemin.length, dernier = g.chemin[n - 1];
  if (!q || !segmentDansPinceau(s, dernier, q)) { g.motif = y.hors; return; }
  if (Math.hypot(q[0] - dernier[0], q[1] - dernier[1]) <= P_EPS) return;
  // Éliminer les subdivisions collinéaires : la visibilité radiale près d'un trou est calculée sur les mêmes segments.
  if (n > 1 && pointSurSegmentPinceau(dernier, g.chemin[n - 2], q)) g.chemin[n - 1] = q;
  else if (n >= P_LIMITE || n * s.sommets.length > 1_000_000) g.motif = y.trop;
  else g.chemin.push(q);
}
async function terminerPinceau(d) {
  var q = pointPinceau(d);
  etendrePinceau(q);
  var g = pinceau.geste, s = pinceau.terrain;
  pinceau.geste = null;
  if (g && s && !g.motif) {
    if (g.chemin.length === 1) influencePinceau(s, g.chemin[0], g.chemin[0], g.rayon, g.touches);
    else for (var i = 1; i < g.chemin.length; i++) influencePinceau(s, g.chemin[i - 1], g.chemin[i], g.rayon, g.touches);
  }
  if (g && g.motif) await alerte(g.motif);
  else if (g && g.touches.size) pinceau.apercu = g;
  else if (g) await alerte(textePinceau().aucun);
  await rafraichir();
  return presentationPinceau(q);
}
async function annulerPinceau() {
  pinceau.geste = null;
  pinceau.apercu = null;
  await rafraichir();
  return presentationPinceau(null);
}
async function appliquerPinceau() {
  var a = pinceau.apercu, s = pinceau.terrain, y = textePinceau();
  if (!a || !s || !a.touches.size) return alerte(y.aucun);
  pinceau.apercu = null; // Un seul appel, y compris en cas de double-clic sur Appliquer.
  var altitudes = s.sommets.filter(function (v) { return a.touches.has(v.id); }).map(function (v) { return [v.id, v.point[2] + a.delta * a.touches.get(v.id)]; });
  var lu = await planche.demander("site.terrain-fini-relever", { id: s.id, version: s.version, altitudes: altitudes, langue: langue });
  if (lu.motif) {
    await chargerPinceau();
    if (lu.motif === "perime") pinceau.motif = y.perime;
    return alerte(motifPinceau(lu.motif));
  }
  // L'extension à l'origine de l'écriture ne reçoit pas son propre événement modèle.
  terrassement.plateforme = null;
  terrassement.volumes = null;
  await chargerPinceau();
  return info(y.fini);
}
planche.outil.sur("pinceau-terrain", "activation", activerPinceau);
planche.outil.sur("pinceau-terrain", "reprise", activerPinceau);
planche.outil.sur("pinceau-terrain", "appui", commencerPinceau);
planche.outil.sur("pinceau-terrain", "deplacement", function (d) {
  retenirLangue(d);
  var q = pointPinceau(d);
  if (d && d.appuye) etendrePinceau(q);
  return presentationPinceau(q);
});
planche.outil.sur("pinceau-terrain", "relachement", terminerPinceau);
planche.outil.sur("pinceau-terrain", "annulation", annulerPinceau);
planche.outil.sur("pinceau-terrain", "pause", annulerPinceau);
planche.outil.sur("pinceau-terrain", "desactivation", async function () {
  pinceau.actif = false;
  reinitialiserPinceau();
  await rafraichir();
});

// ——————————————————————————————— Terrasser (famille F09, lot 6, mission M1)
//
// Plateforme posée à une cote saisie sur une emprise choisie, raccordée au terrain fini par des talus de pente saisie
// (base pour 1 m de haut, en déblai et en remblai) ; volumes exacts entre terrain naturel et terrain fini ; cote
// d'équilibre proposée par dichotomie. Aucune pente ni cote n'est fournie par Fadi.

var ANNEAUX_TALUS = 24;
var MAX_POINTS_TALUS = 4000;
var terrassement = { volumes: null, plateforme: null };

/** Distance en plan d'un point au contour (fermé) d'un polygone. */
function distanceContour(q, poly) {
  var best = Infinity;
  for (var i = 0; i < poly.length; i++) {
    var a = poly[i], b = poly[(i + 1) % poly.length];
    var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    var t = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy));
  }
  return best;
}

/** Polygone en plan dans le sens direct, sommets confondus retirés. */
function sensDirect(pts) {
  var p = pts.filter(function (q, i) { var r = pts[(i + 1) % pts.length]; return Math.hypot(r[0] - q[0], r[1] - q[1]) > 1e-9; });
  var s = 0;
  for (var i = 0; i < p.length; i++) { var a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s < 0 ? p.slice().reverse() : p;
}

/** Cote du terrain retouché en un point hors de l'emprise : talus descendant (remblai) ou montant (déblai) depuis la cote. */
var coteTalus = function (z, d, c, hD, hR) { return z < c ? Math.max(z, c - d / hR) : Math.min(z, c + d / hD); };

/** Le point d est-il strictement dans le cercle circonscrit au triangle direct (a, b, c) ? */
function dansCercle(a, b, c, d) {
  var ax = a[0] - d[0], ay = a[1] - d[1], bx = b[0] - d[0], by = b[1] - d[1], cx = c[0] - d[0], cy = c[1] - d[1];
  var det = (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
  return det > 1e-12 * Math.max(1, ax * ax + ay * ay + bx * bx + by * by + cx * cx + cy * cy);
}

/**
 * Bascules de Lawson limitées aux quadrilatères plans : la surface est inchangée, chaque facette plane devient de
 * Delaunay (les arêtes du terrain qui portent un pli ne bougent jamais).
 */
function legaliserPlan(M) {
  var V = M.V, T = M.T, E = tableAretes(T);
  var file = Object.keys(E.A), garde = 0;
  while (file.length && garde++ < 500000) {
    var cle = file.pop();
    var tr = E.A[cle];
    if (!tr || tr.length !== 2) continue;
    var uv = cle.split(",").map(Number), u = uv[0], v = uv[1];
    var p = T[tr[0]].filter(function (x) { return x !== u && x !== v; })[0];
    var q = T[tr[1]].filter(function (x) { return x !== u && x !== v; })[0];
    if (!croisent(V[u], V[v], V[p], V[q])) continue;
    var pl = planDe([V[u], V[v], V[p]]);
    if (!pl || Math.abs(pl[0] * V[q][0] + pl[1] * V[q][1] + pl[2] - V[q][2]) > 1e-7) continue;
    var a = orient(V[u], V[v], V[p]) > 0 ? [V[u], V[v], V[p]] : [V[v], V[u], V[p]];
    if (!dansCercle(a[0], a[1], a[2], V[q])) continue;
    var i1 = tr[0], i2 = tr[1];
    E.oter(i1);
    E.oter(i2);
    T[i1] = orient(V[p], V[q], V[u]) > 0 ? [p, q, u] : [q, p, u];
    T[i2] = orient(V[p], V[q], V[v]) > 0 ? [p, q, v] : [q, p, v];
    E.poser(i1);
    E.poser(i2);
    file.push(cleArete(u, p), cleArete(u, q), cleArete(v, p), cleArete(v, q));
  }
}

/**
 * Retire les sommets ajoutés dont l'étoile est plane (cotes finales) : le trou est re-triangulé par oreilles, la surface
 * reste exactement la même, avec bien moins de triangles. Les sommets de `garder` restent.
 */
function simplifierPlan(M, garder) {
  var V = M.V;
  for (var passe = 0; passe < 20; passe++) {
    var inc = V.map(function () { return []; });
    M.T.forEach(function (t, i) { if (t) t.forEach(function (k) { inc[k].push(i); }); });
    var touche = {}, retires = 0, ajouts = [];
    for (var v = 0; v < V.length; v++) {
      if (garder[v] || touche[v] || !inc[v].length) continue;
      // Lien ordonné : chaque triangle (v, b, c) donne b → c ; un sommet du bord n'a pas de cycle fermé.
      var suiv = {}, debut = null, ok = true;
      inc[v].forEach(function (i) {
        var t = M.T[i], j = t.indexOf(v), b = t[(j + 1) % 3], c = t[(j + 2) % 3];
        if (suiv[b] !== undefined) ok = false;
        suiv[b] = c;
        if (debut === null) debut = b;
      });
      if (!ok) continue;
      var lien = [debut], garde = 0;
      while (garde++ < 1000) { var n = suiv[lien[lien.length - 1]]; if (n === undefined) { ok = false; break; } if (n === debut) break; lien.push(n); }
      if (!ok || lien.length !== inc[v].length || lien.some(function (k) { return touche[k] === "retire"; })) continue;
      var pl = planDe([V[v], V[lien[0]], V[lien[1]]]);
      if (!pl || lien.some(function (k) { return Math.abs(pl[0] * V[k][0] + pl[1] * V[k][1] + pl[2] - V[k][2]) > 1e-7; })) continue;
      // Oreilles sur le lien (sens direct), aucun autre sommet du lien dans l'oreille.
      var r = lien.slice(), tris = [], g2 = 0;
      while (r.length > 3 && g2++ < 10000) {
        var pris = false;
        for (var i2 = 0; i2 < r.length && !pris; i2++) {
          var ia = r[(i2 + r.length - 1) % r.length], ib = r[i2], ic = r[(i2 + 1) % r.length];
          if (orient(V[ia], V[ib], V[ic]) <= 1e-12) continue;
          var dedans = r.some(function (k) { return k !== ia && k !== ib && k !== ic && orient(V[ia], V[ib], V[k]) >= -1e-12 && orient(V[ib], V[ic], V[k]) >= -1e-12 && orient(V[ic], V[ia], V[k]) >= -1e-12; });
          if (dedans) continue;
          tris.push([ia, ib, ic]); r.splice(i2, 1); pris = true;
        }
        if (!pris) break;
      }
      if (r.length !== 3 || orient(V[r[0]], V[r[1]], V[r[2]]) <= 1e-12) continue;
      tris.push(r.slice());
      inc[v].forEach(function (i) { M.T[i] = null; });
      tris.forEach(function (t) { ajouts.push(t); });
      touche[v] = "retire";
      lien.forEach(function (k) { if (!touche[k]) touche[k] = true; });
      retires++;
    }
    M.T = M.T.filter(function (t) { return t; }).concat(ajouts);
    if (!retires) break;
  }
  // Les sommets orphelins sont retirés et les indices recompactés.
  var nouveau = [], map = {};
  M.T.forEach(function (t) { t.forEach(function (k) { if (map[k] === undefined) { map[k] = nouveau.length; nouveau.push(V[k]); } }); });
  M.V = nouveau;
  M.T = M.T.map(function (t) { return t.map(function (k) { return map[k]; }); });
  legaliserPlan(M);
}

/**
 * Pose la plateforme dans le maillage (modifié sur place) : bord de l'emprise forcé, anneaux de points autour, puis
 * chaque sommet porté à la cote (dedans) ou à celle du talus (dehors). Rend null, ou un motif de refus.
 */
function poserPlateforme(M, poly, c, hD, hR) {
  var y = tx().terrassement;
  if (poly.some(function (q) { return !triangleSous(M, q); })) return y.emprisDehors;
  // Le terrain avant la plateforme : chaque sommet nouveau ou ancien y lit sa cote d'origine.
  var M0 = copieMaillage(M);
  // Étendue des talus : le plus grand écart de cote du terrain, à la pente la plus douce.
  var ecart = 0;
  M.V.forEach(function (v) { ecart = Math.max(ecart, Math.abs(v[2] - c)); });
  var portee = ecart * Math.max(hD, hR);
  var pas = portee / ANNEAUX_TALUS;
  var pts = [];
  if (pas > 1e-6) {
    for (var k = 1; k <= ANNEAUX_TALUS; k++) {
      var d = k * pas;
      for (var i = 0; i < poly.length; i++) {
        var a = poly[i], b = poly[(i + 1) % poly.length], o = poly[(i + poly.length - 1) % poly.length];
        var l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        var n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
        // Le talus est plan le long d'un côté droit : le pas le long du côté peut être plus lâche qu'entre anneaux.
        var m = Math.max(1, Math.ceil(l / Math.max(pas, l / 8, portee / 8)));
        for (var j = 0; j < m; j++) pts.push([a[0] + (b[0] - a[0]) * j / m + n[0] * d, a[1] + (b[1] - a[1]) * j / m + n[1] * d]);
        // Angle saillant : arc de l'ancienne normale à la nouvelle, par pas de 15° au plus.
        var lo = Math.hypot(a[0] - o[0], a[1] - o[1]);
        var n0 = [(a[1] - o[1]) / lo, -(a[0] - o[0]) / lo];
        if (orient(o, a, b) > 0) {
          var a0 = Math.atan2(n0[1], n0[0]), a1 = Math.atan2(n[1], n[0]);
          var ouv = a1 - a0;
          while (ouv < 0) ouv += 2 * Math.PI;
          var s = Math.ceil(ouv / (Math.PI / 12));
          for (var r = 1; r < s; r++) pts.push([a[0] + Math.cos(a0 + ouv * r / s) * d, a[1] + Math.sin(a0 + ouv * r / s) * d]);
        }
      }
    }
  }
  // Seuls comptent les points dehors, sur le terrain, que le talus atteint encore.
  var zDe = function (q) { var t = triangleSous(M, q); return t ? coteMaillage(M, t) : null; };
  pts = pts.filter(function (q) {
    if (dansPolygone(q, poly)) return false;
    var z = zDe(q);
    if (z === null) return false;
    var d = distanceContour(q, poly);
    // Le premier anneau où le talus a rejoint le terrain est gardé : il borne la zone retouchée.
    return Math.abs(coteTalus(z, Math.max(0, d - pas), c, hD, hR) - z) > 1e-6 || d <= pas + 1e-9;
  });
  if (pts.length > MAX_POINTS_TALUS) return y.tropDePoints(MAX_POINTS_TALUS);
  // Bord de l'emprise : coupé à chaque arête croisée, puis forcé, à la cote de la plateforme.
  var chaines = poly.map(function (a, i) {
    var b = poly[(i + 1) % poly.length], ts = [];
    Object.keys(tableAretes(M.T).A).forEach(function (cle) {
      var uv = cle.split(","), p = M.V[+uv[0]], q = M.V[+uv[1]];
      var den = (b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0]);
      if (Math.abs(den) < 1e-12) return;
      var t = ((p[0] - a[0]) * (q[1] - p[1]) - (p[1] - a[1]) * (q[0] - p[0])) / den;
      var u = ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / den;
      if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) ts.push(t);
    });
    ts.sort(function (p, q) { return p - q; });
    return [0].concat(ts).filter(function (t, j, l) { return j === 0 || t - l[j - 1] > 1e-6; }).map(function (t) { return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; });
  });
  // Tous les points entrent d'abord à la cote du terrain : la surface ne change pas, puis les arêtes sont rendues
  // de Delaunay dans chaque facette plane (aucun long triangle ne saute les anneaux), enfin le bord est forcé.
  var bord = [];
  chaines.forEach(function (ch) { ch.forEach(function (q) { bord.push(insererPoint(M, q, null)); }); });
  pts.forEach(function (q) { insererPoint(M, q, null); });
  legaliserPlan(M);
  var E = tableAretes(M.T);
  for (var e2 = 0; e2 < bord.length; e2++) decouperContrainte(M.V, bord[e2], bord[(e2 + 1) % bord.length]).forEach(function (mm) { forcerArete(M.V, M.T, E, mm[0], mm[1]); });
  M.V.forEach(function (v) {
    var d = distanceContour(v, poly);
    if (d < 1e-6 || dansPolygone(v, poly)) { v[2] = c; return; }
    var t0 = triangleSous(M0, v);
    v[2] = coteTalus(t0 ? coteMaillage(M0, t0) : v[2], d, c, hD, hR);
  });
  var garder = {};
  for (var k0 = 0; k0 < M0.V.length; k0++) garder[k0] = true;
  bord.forEach(function (k) { garder[k] = true; });
  simplifierPlan(M, garder);
  return null;
}

// ——— Volumes exacts entre deux surfaces triangulées : chaque paire de triangles qui se recouvrent en plan est découpée
// (polygone convexe commun), l'écart de cote y est linéaire et se partage selon son signe.

function planDe(t) {
  var a = t[0], b = t[1], c = t[2];
  var d = orient(a, b, c);
  if (Math.abs(d) < 1e-12) return null;
  var A = ((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / d;
  var B = ((c[2] - a[2]) * (b[0] - a[0]) - (b[2] - a[2]) * (c[0] - a[0])) / d;
  return [A, B, a[2] - A * a[0] - B * a[1]];
}
function couperConvexe(poly, a, b) {
  var r = [];
  for (var i = 0; i < poly.length; i++) {
    var p = poly[i], q = poly[(i + 1) % poly.length];
    var sp = orient(a, b, p), sq = orient(a, b, q);
    if (sp >= 0) r.push(p);
    if ((sp >= 0) !== (sq >= 0)) { var t = sp / (sp - sq); r.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
  }
  return r;
}
function couperDemiPlan(poly, f) {
  var r = [];
  for (var i = 0; i < poly.length; i++) {
    var p = poly[i], q = poly[(i + 1) % poly.length];
    var fp = f(p), fq = f(q);
    if (fp >= 0) r.push(p);
    if ((fp >= 0) !== (fq >= 0)) { var t = fp / (fp - fq); r.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
  }
  return r;
}
/** Intégrale d'une fonction affine sur un polygone : aire × valeur au centre de gravité. */
function integrer(poly, f) {
  var s = 0, cx = 0, cy = 0;
  for (var i = 0; i < poly.length; i++) {
    var p = poly[i], q = poly[(i + 1) % poly.length], k = p[0] * q[1] - q[0] * p[1];
    s += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k;
  }
  if (Math.abs(s) < 1e-12) return 0;
  return Math.abs(s / 2) * f([cx / (3 * s), cy / (3 * s)]);
}
/** Déblai (le fini sous le naturel) et remblai (au-dessus), en m³. */
function volumesEntre(naturel, fini) {
  var oriente = function (t) { return orient(t[0], t[1], t[2]) > 0 ? t : [t[0], t[2], t[1]]; };
  var N = naturel.map(oriente).map(function (t) {
    var xs = t.map(function (q) { return q[0]; }), ys = t.map(function (q) { return q[1]; });
    return { t: t, p: planDe(t), x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) };
  }).filter(function (n) { return n.p; });
  if (!N.length) return { deblai: 0, remblai: 0 };
  var X0 = Math.min.apply(null, N.map(function (n) { return n.x0; })), Y0 = Math.min.apply(null, N.map(function (n) { return n.y0; }));
  var X1 = Math.max.apply(null, N.map(function (n) { return n.x1; })), Y1 = Math.max.apply(null, N.map(function (n) { return n.y1; }));
  var g = Math.max(1, Math.ceil(Math.sqrt(N.length)));
  var cx = (X1 - X0) / g || 1, cy = (Y1 - Y0) / g || 1;
  var cases = {};
  var cle = function (i, j) { return i + "," + j; };
  N.forEach(function (n, k) {
    for (var i = Math.floor((n.x0 - X0) / cx); i <= Math.floor((n.x1 - X0) / cx); i++) for (var j = Math.floor((n.y0 - Y0) / cy); j <= Math.floor((n.y1 - Y0) / cy); j++) (cases[cle(i, j)] = cases[cle(i, j)] || []).push(k);
  });
  var deblai = 0, remblai = 0;
  fini.map(oriente).forEach(function (t) {
    var pf = planDe(t);
    if (!pf) return;
    var xs = t.map(function (q) { return q[0]; }), ys = t.map(function (q) { return q[1]; });
    var vus = {};
    for (var i = Math.floor((Math.min.apply(null, xs) - X0) / cx); i <= Math.floor((Math.max.apply(null, xs) - X0) / cx); i++) {
      for (var j = Math.floor((Math.min.apply(null, ys) - Y0) / cy); j <= Math.floor((Math.max.apply(null, ys) - Y0) / cy); j++) {
        (cases[cle(i, j)] || []).forEach(function (k) {
          if (vus[k]) return;
          vus[k] = true;
          var n = N[k];
          if (n.x1 < Math.min.apply(null, xs) || n.x0 > Math.max.apply(null, xs) || n.y1 < Math.min.apply(null, ys) || n.y0 > Math.max.apply(null, ys)) return;
          var poly = t.map(function (q) { return [q[0], q[1]]; });
          for (var e = 0; e < 3 && poly.length >= 3; e++) poly = couperConvexe(poly, n.t[e], n.t[(e + 1) % 3]);
          if (poly.length < 3) return;
          var dz = function (q) { return pf[0] * q[0] + pf[1] * q[1] + pf[2] - (n.p[0] * q[0] + n.p[1] * q[1] + n.p[2]); };
          remblai += integrer(couperDemiPlan(poly, dz), dz);
          deblai -= integrer(couperDemiPlan(poly, function (q) { return -dz(q); }), dz);
        });
      }
    }
  });
  return { deblai: deblai, remblai: remblai };
}

/** Terrain naturel et terrain fini, en triangles du modèle, ou un motif de refus. */
async function deuxTerrains() {
  var x = tx(), y = x.terrassement;
  var t = await terrains();
  var monde = await planche.modele.lire({ portee: "monde", details: true });
  var r = await terrainARetoucher(t, monde);
  if (r.motif) return r;
  if (!t.naturels.length) return { motif: y.sansNaturel };
  return { fini: r.fini, maillage: r.maillage, naturel: trianglesDe(monde, t.naturels[0].objet.id), cle: cleTerrains(t) };
}

/** Réglages de la plateforme lus et contrôlés : { poly, c, hD, hR } ou un motif. */
async function reglagesPlateforme(sansCote) {
  var y = tx().terrassement;
  var ct = await contourChoisi();
  if (!ct) return { motif: y.sansEmprise };
  var hD = lireNombreSaisi(valeurs.talusDeblai), hR = lireNombreSaisi(valeurs.talusRemblai);
  if (hD === null || hR === null) return { motif: y.talusAbsent };
  var c = lireNombre(valeurs.cotePlateforme);
  if (!sansCote && !isFinite(c)) return { motif: y.coteAbsente };
  return { poly: sensDirect(ct.points), c: c, hD: hD, hR: hR };
}

var copieMaillage = function (M) { return { V: M.V.map(function (v) { return v.slice(); }), T: M.T.map(function (t) { return t.slice(); }) }; };

async function poserLaPlateforme() {
  var x = tx(), y = x.terrassement;
  var sep = (await planche.unites.lire()).separateur;
  var r = await terrainARetoucher();
  if (r.motif) return alerte(r.motif);
  var g = await reglagesPlateforme(false);
  if (g.motif) return alerte(g.motif);
  var M = r.maillage;
  var motif = poserPlateforme(M, g.poly, g.c, g.hD, g.hR);
  if (motif) return alerte(motif);
  await refaireTerrainFini(r.fini, M, x.op.plateforme);
  var s = 0;
  for (var i = 0; i < g.poly.length; i++) { var a = g.poly[i], b = g.poly[(i + 1) % g.poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  terrassement.plateforme = { cote: g.c, aire: Math.abs(s) / 2, hD: g.hD, hR: g.hR, cle: cleTerrains(await terrains()) };
  terrassement.volumes = null;
  await info(y.posee(fixe(g.c, 2, sep) + " m", aire(Math.abs(s) / 2, sep)));
  await calculerVolumes(true);
}

/**
 * Clé des terrains d'où viennent les résultats : chaque retouche refait le terrain fini (nouvel objet), une annulation
 * rend l'ancien. Un résultat dont la clé n'est plus celle des terrains présents n'est plus affiché.
 */
var cleTerrains = function (t) { return (t.finis[0] ? t.finis[0].objet.id : "") + "|" + (t.naturels[0] ? t.naturels[0].objet.id : ""); };

async function calculerVolumes(silencieux) {
  var y = tx().terrassement;
  var sep = (await planche.unites.lire()).separateur;
  var d = await deuxTerrains();
  if (d.motif) { terrassement.volumes = null; return silencieux ? null : alerte(d.motif); }
  terrassement.volumes = volumesEntre(d.naturel, trianglesDuMaillage(d.maillage));
  terrassement.volumes.cle = d.cle;
  if (!silencieux) await info(y.volumes(fixe(terrassement.volumes.deblai, 1, sep) + " m³", fixe(terrassement.volumes.remblai, 1, sep) + " m³"));
}

async function proposerEquilibre() {
  var y = tx().terrassement;
  var sep = (await planche.unites.lire()).separateur;
  var d = await deuxTerrains();
  if (d.motif) return alerte(d.motif);
  var g = await reglagesPlateforme(true);
  if (g.motif) return alerte(g.motif);
  var solde = function (c) {
    var M = copieMaillage(d.maillage);
    if (poserPlateforme(M, g.poly, c, g.hD, g.hR)) return null;
    var v = volumesEntre(d.naturel, trianglesDuMaillage(M));
    return v.remblai - v.deblai;
  };
  var zs = d.maillage.V.map(function (v) { return v[2]; });
  var lo = Math.min.apply(null, zs), hi = Math.max.apply(null, zs);
  var slo = solde(lo), shi = solde(hi);
  if (slo === null || shi === null) return alerte(y.emprisDehors);
  if (slo > 0 || shi < 0) return alerte(y.sansEquilibre);
  // Le solde croît avec la cote : dichotomie jusqu'au centimètre.
  for (var k = 0; k < 30 && hi - lo > 0.005; k++) {
    var m = (lo + hi) / 2, s = solde(m);
    if (s === null) return alerte(y.emprisDehors);
    if (s < 0) lo = m; else hi = m;
  }
  var c = Math.round((lo + hi) / 2 * 100) / 100;
  valeurs.cotePlateforme = fixe(c, 2, sep);
  return info(y.equilibre(fixe(c, 2, sep) + " m"));
}

async function etatTerrassement(sep) {
  var x = tx(), y = x.terrassement;
  var e = { lignes: [], resultats: [], vide: null, formulaire: [], inactifs: {} };
  e.formulaire.push({ id: "cotePlateforme", libelle: x.champs.cotePlateforme, valeur: valeurs.cotePlateforme });
  e.formulaire.push({ id: "talusDeblai", libelle: x.champs.talusDeblai, valeur: valeurs.talusDeblai });
  e.formulaire.push({ id: "talusRemblai", libelle: x.champs.talusRemblai, valeur: valeurs.talusRemblai });
  var t = await terrains();
  var motif = t.dans ? x.retouches.groupeOuvert : !t.finis.length ? (t.naturels.length ? x.retouches.sansFini : x.sansTerrain) : null;
  var emprise = motif || (!(await contourChoisi()) ? y.sansEmprise : null);
  var talus = lireNombreSaisi(valeurs.talusDeblai) === null || lireNombreSaisi(valeurs.talusRemblai) === null ? y.talusAbsent : null;
  e.inactifs["poser-plateforme"] = emprise || talus || (!isFinite(lireNombre(valeurs.cotePlateforme)) ? y.coteAbsente : null);
  e.inactifs["cote-equilibre"] = emprise || talus || (!t.naturels.length ? y.sansNaturel : null);
  e.inactifs["calculer-volumes"] = motif || (!t.naturels.length ? y.sansNaturel : null);
  if (motif) { e.vide = motif; return e; }
  var p = terrassement.plateforme && terrassement.plateforme.cle === cleTerrains(t) ? terrassement.plateforme : null;
  if (p) {
    e.resultats.push({ libelle: y.res.plateforme, valeur: fixe(p.cote, 2, sep) + " m · " + aire(p.aire, sep) });
    e.resultats.push({ libelle: y.res.talus, valeur: fixe(p.hD, 2, sep) + " / " + fixe(p.hR, 2, sep) });
  }
  var v = terrassement.volumes && terrassement.volumes.cle === cleTerrains(t) ? terrassement.volumes : null;
  if (!v) { e.vide = y.res.nonCalcule; return e; }
  e.lignes.push({ genre: "ligne", cellules: [y.lignes.deblai, fixe(v.deblai, 1, sep)] });
  e.lignes.push({ genre: "ligne", cellules: [y.lignes.remblai, fixe(v.remblai, 1, sep)] });
  e.lignes.push({ genre: "ligne", ton: Math.abs(v.remblai - v.deblai) < 0.05 ? "ok" : undefined, cellules: [y.lignes.solde, (v.remblai - v.deblai > 0 ? "+" : "") + fixe(v.remblai - v.deblai, 1, sep)] });
  return e;
}

// ——————————————————————————————————————— Disperser des composants (famille F09, lot 7, mission M10)
//
// Les composants pris sont copiés (instances de la même définition) en un pas par « modele.disposer » (protocole 1.13) :
// sur une zone en plan, à la densité saisie (tirage uniforme reproductible par sa graine, distance minimale facultative,
// exclusions) ; ou le long d'une courbe, à l'espacement saisi. Chaque instance est posée à la cote du terrain (sinon à
// celle de la zone), tournée autour de la verticale et mise à l'échelle au hasard dans les étendues saisies. Rien n'est
// fourni : densité, espacement, étendues et proportions sont saisis.

var MAX_INSTANCES = 2000;
var MAX_CANDIDATS = 200000;
var dispersion = { composants: [], zone: null, exclusions: [], derniere: null, baliseVisible: true };

/** Tirage pseudo-aléatoire reproductible (mulberry32) : même graine, même suite. */
function tirage(graine) {
  var a = graine >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

var airePolygone = function (poly) {
  var s = 0;
  for (var i = 0; i < poly.length; i++) { var a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2;
};

/** Lignes choisies formant une seule courbe ouverte, ordonnée : points [x, y, z], ou null. */
async function courbeChoisie() {
  var sel = await planche.selection.lire();
  var m = await planche.modele.lire();
  var aretes = traceSelectionne(m, sel);
  if (!aretes || !aretes.length) return null;
  var cle = function (q) { return q.map(function (v) { return v.toFixed(6); }).join(","); };
  var deg = {};
  aretes.forEach(function (e) { e.points.forEach(function (q) { deg[cle(q)] = (deg[cle(q)] || 0) + 1; }); });
  var bout = null;
  aretes.forEach(function (e) { e.points.forEach(function (q) { if (deg[cle(q)] === 1 && !bout) bout = q; }); });
  if (!bout) return null;
  var pts = [bout], pris = {}, courant = cle(bout);
  for (var n = 0; n < aretes.length; n++) {
    var i = -1;
    for (var k = 0; k < aretes.length; k++) if (!pris[k] && (cle(aretes[k].points[0]) === courant || cle(aretes[k].points[1]) === courant)) { i = k; break; }
    if (i < 0) return null;
    pris[i] = true;
    var e = aretes[i];
    var b = cle(e.points[0]) === courant ? e.points[1] : e.points[0];
    pts.push(b);
    courant = cle(b);
  }
  return { points: pts, aretes: aretes.map(function (a) { return a.id; }) };
}

/** Cote d'un point du plan sur le contour de la zone (plan de Newell), pour une zone sans terrain. */
function plandeContour(pts3) {
  var n = [0, 0, 0], c = [0, 0, 0];
  for (var i = 0; i < pts3.length; i++) {
    var a = pts3[i], b = pts3[(i + 1) % pts3.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    c[0] += a[0] / pts3.length; c[1] += a[1] / pts3.length; c[2] += a[2] / pts3.length;
  }
  if (Math.abs(n[2]) < EPS) return function () { return c[2]; };
  return function (q) { return c[2] - (n[0] * (q[0] - c[0]) + n[1] * (q[1] - c[1])) / n[2]; };
}

async function prendreComposants() {
  var y = tx().disperser;
  var t = await terrains();
  if (t.dans) return alerte(y.groupeOuvert);
  var l = await objetsChoisis(t);
  if (!l.length) return alerte(y.sansComposant);
  if (l.some(function (o) { return o.genre !== "composant"; })) return alerte(y.pasComposant);
  dispersion.composants = l.map(function (o) { return { id: o.id, nom: o.nom }; });
  return info(y.composantsPris(l.length));
}

async function prendreZone() {
  var y = tx().disperser;
  var sep = (await planche.unites.lire()).separateur;
  var t = await terrains();
  if (t.dans) return alerte(y.groupeOuvert);
  var ct = await contourChoisi();
  if (ct) {
    var m = await planche.modele.lire();
    var pts3 = ct.faces.length ? m.faces.filter(function (f) { return f.id === ct.faces[0]; })[0].points : null;
    dispersion.zone = { genre: "surface", poly: ct.points, pts3: pts3 || null, aire: airePolygone(ct.points) };
    if (!pts3) {
      var z = {};
      m.aretes.forEach(function (e) { if (ct.aretes.indexOf(e.id) >= 0) e.points.forEach(function (q) { z[q[0].toFixed(6) + "," + q[1].toFixed(6)] = q[2]; }); });
      dispersion.zone.pts3 = ct.points.map(function (q) { var k = z[q[0].toFixed(6) + "," + q[1].toFixed(6)]; return [q[0], q[1], k === undefined ? 0 : k]; });
    }
    dispersion.exclusions = [];
    return info(y.zonePrise("surface", aire(dispersion.zone.aire, sep)));
  }
  var c = await courbeChoisie();
  if (!c) return alerte(y.sansZone);
  var L = 0;
  for (var i = 1; i < c.points.length; i++) L += Math.hypot(c.points[i][0] - c.points[i - 1][0], c.points[i][1] - c.points[i - 1][1]);
  dispersion.zone = { genre: "courbe", points: c.points, longueur: L };
  dispersion.exclusions = [];
  return info(y.zonePrise("courbe", fixe(L, 2, sep) + " m"));
}

async function ajouterExclusion() {
  var y = tx().disperser;
  var ct = await contourChoisi();
  if (!ct) return alerte(y.sansExclusion);
  dispersion.exclusions.push(ct.points);
  return info(y.exclusionAjoutee(dispersion.exclusions.length));
}

async function viderExclusions() {
  dispersion.exclusions = [];
  return info(tx().disperser.exclusionsVidees);
}

/** Réglages lus et contrôlés : { densite | espacement, dmin, rot, e0, e1, parts, graine } ou un motif. */
function reglagesDispersion() {
  var y = tx().disperser;
  if (!dispersion.zone) return { motif: y.zoneAbsente };
  if (!dispersion.composants.length) return { motif: y.composantsAbsents };
  var r = {};
  if (dispersion.zone.genre === "surface") {
    r.densite = lireNombreSaisi(valeurs.densite);
    if (r.densite === null) return { motif: y.densiteAbsente };
  } else {
    r.espacement = lireNombreSaisi(valeurs.espacement);
    if (r.espacement === null) return { motif: y.espacementAbsent };
  }
  r.dmin = lireNombreSaisi(valeurs.distanceMin, true);
  if (r.dmin === null) r.dmin = 0;
  r.rot = lireNombreSaisi(valeurs.rotationMax, true);
  if (r.rot === null || r.rot > 360) return { motif: y.rotationFausse };
  r.e0 = lireNombreSaisi(valeurs.echelleMin);
  r.e1 = lireNombreSaisi(valeurs.echelleMax);
  if (r.e0 === null || r.e1 === null || r.e0 > r.e1) return { motif: y.echelleFausse };
  var n = dispersion.composants.length;
  var brut = String(valeurs.proportions || "").trim();
  if (!brut) r.parts = dispersion.composants.map(function () { return 1; });
  else {
    r.parts = brut.split(";").map(function (b) { return lireNombreSaisi(b.trim()); });
    if (r.parts.length !== n || r.parts.some(function (v) { return v === null; })) return { motif: y.proportionsFausses(n) };
  }
  var g = String(valeurs.graine || "").trim();
  if (!/^\d{1,9}$/.test(g) || Number(g) < 1) return { motif: y.graineFausse };
  r.graine = Number(g);
  return r;
}

/** Points tirés en plan (sans cote) : sur la zone à la densité, ou le long de la courbe à l'espacement. */
function tirerPoints(r, hasard) {
  var z = dispersion.zone, l = [];
  if (z.genre === "courbe") {
    var p = z.points, reste = 0, longueur = 0;
    for (var m = 1; m < p.length; m++) longueur += Math.hypot(p[m][0] - p[m - 1][0], p[m][1] - p[m - 1][1]);
    // Nombre de points connu avant l'échantillonnage : un espacement minuscule est refusé tout de suite, sans allouer.
    var attendus = Math.floor(longueur / r.espacement + 1e-9) + 1;
    if (attendus > MAX_INSTANCES) return { trop: attendus };
    l.push([p[0][0], p[0][1], p[0][2]]);
    for (var i = 1; i < p.length; i++) {
      var a = p[i - 1], b = p[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      var s = r.espacement - reste;
      while (s <= d + 1e-9) {
        var u = d > 0 ? s / d : 0;
        l.push([a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1]), a[2] + u * (b[2] - a[2])]);
        s += r.espacement;
      }
      reste = d - (s - r.espacement);
    }
    return { points: l };
  }
  // Les hôtes plus anciens sans cet utilitaire local conservent le tirage historique.
  if (typeof planche.geometrie.tirerSurfaceSite === "function") {
    var partage = planche.geometrie.tirerSurfaceSite(z, dispersion.exclusions, r);
    if (partage) return partage;
  }
  var xs = z.poly.map(function (q) { return q[0]; }), ys = z.poly.map(function (q) { return q[1]; });
  var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
  // Tirage uniforme sur la boîte de la zone : la densité attendue est la même partout dans la zone.
  var k = Math.round((r.densite * (x1 - x0) * (y1 - y0)) / 100);
  if (k > MAX_CANDIDATS) return { trop: Math.round((r.densite * z.aire) / 100) };
  for (var j = 0; j < k; j++) {
    var q = [x0 + hasard() * (x1 - x0), y0 + hasard() * (y1 - y0)];
    if (!dansPolygone(q, z.poly)) continue;
    if (dispersion.exclusions.some(function (e) { return dansPolygone(q, e); })) continue;
    if (r.dmin > 0 && l.some(function (o) { return Math.hypot(o[0] - q[0], o[1] - q[1]) < r.dmin; })) continue;
    l.push(q);
    if (l.length > MAX_INSTANCES) return { trop: l.length };
  }
  return { points: l };
}

/** Poses par composant : [[x, y, z, angle, échelle]…] ; cote du terrain, sinon de la zone. */
async function posesDispersion(r) {
  var hasard = tirage(r.graine);
  var tp = tirerPoints(r, hasard);
  if (tp.trop) return { trop: tp.trop };
  if (tp.suivant) hasard = tp.suivant;
  var t = await terrains();
  var choix = terrainAnalyse(t);
  var idx = null;
  if (choix) {
    var tris = trianglesDe(await planche.modele.lire({ portee: "monde", details: true }), choix.objet.id);
    if (tris.length) idx = indexTerrain(tris);
  }
  var cote = dispersion.zone.genre === "surface" ? plandeContour(dispersion.zone.pts3) : null;
  var total = r.parts.reduce(function (a, b) { return a + b; }, 0);
  var parComposant = dispersion.composants.map(function () { return []; });
  var hors = 0;
  tp.points.forEach(function (q) {
    var z = idx ? coteSous(idx, q) : q.length > 2 ? q[2] : cote(q);
    // Le tirage avance toujours de trois nombres par point : un point hors du terrain ne décale pas les suivants.
    var u = hasard() * total, a = (hasard() - 0.5) * r.rot, e = r.e0 + hasard() * (r.e1 - r.e0);
    if (z === null) { hors++; return; }
    var c = 0;
    while (c < r.parts.length - 1 && u >= r.parts[c]) { u -= r.parts[c]; c++; }
    parComposant[c].push([q[0], q[1], z, Math.round(a * 100) / 100, Math.round(e * 1000) / 1000]);
  });
  return { poses: parComposant, hors: hors };
}

async function dernieresDispersions() {
  return objetsAnalyse("dispersion");
}

async function disperser(refaire) {
  var x = tx(), y = x.disperser;
  var t = await terrains();
  if (t.dans) return alerte(y.groupeOuvert);
  var r = reglagesDispersion();
  if (r.motif) return alerte(r.motif);
  var places = (await planche.objets.lire()).objets;
  var origines = {};
  places.forEach(function (o) { origines[o.id] = o; });
  if (dispersion.composants.some(function (c) { return !origines[c.id]; })) return alerte(y.composantDisparu);
  var anciennes = refaire ? await dernieresDispersions() : [];
  if (refaire && !anciennes.length) return alerte(y.sansDerniere);
  var p = await posesDispersion(r);
  if (p.trop) return alerte(y.trop(p.trop, MAX_INSTANCES));
  var n = p.poses.reduce(function (a, l) { return a + l.length; }, 0);
  if (n > MAX_INSTANCES) return alerte(y.trop(n, MAX_INSTANCES));
  if (!n) return alerte(y.aucune);
  var parts = dispersion.composants.map(function (c, i) { return { nom: c.nom, part: r.parts[i], instances: p.poses[i].length }; });
  await enUnPas(refaire ? x.op.retirage : x.op.disperser, async function () {
    if (refaire) await planche.modele.effacer([anciennes[anciennes.length - 1].objet.id]);
    var avant = {};
    (await planche.objets.lire()).objets.forEach(function (o) { avant[o.id] = true; });
    // Point d'insertion : centre du bas de la boîte du composant (un composant créé garde souvent l'origine du dessin).
    var monde = await planche.modele.lire({ portee: "monde" });
    for (var i = 0; i < dispersion.composants.length; i++) {
      if (!p.poses[i].length) continue;
      var o = origines[dispersion.composants[i].id];
      await planche.modele.disposer([o.id], pointInsertion({ genre: "groupe", id: o.id, origine: o.origine }, monde), p.poses[i]);
    }
    var nouveaux = (await planche.objets.lire()).objets.filter(function (o) { return o.parent === null && !avant[o.id]; }).map(function (o) { return o.id; });
    var g = await planche.modele.grouper(nouveaux, y.nomGroupe(n));
    var b = await planche.balises.creer(y.balise);
    await planche.balises.appliquer([g], b);
    await planche.donnees.ecrire(g, "dispersion", { versionAlgorithme: "dispersion@" + VERSION, graine: r.graine, instances: n, hors: p.hors, mode: dispersion.zone.genre, densite: r.densite === undefined ? null : r.densite, espacement: r.espacement === undefined ? null : r.espacement, distanceMin: r.dmin, rotation: r.rot, echelle: [r.e0, r.e1], composants: parts, balise: b });
    dispersion.baliseVisible = true;
    await planche.balises.afficher(b, true);
  });
  dispersion.derniere = { instances: n, graine: r.graine, parts: parts };
  return info(y.posee(n, p.hors));
}

async function nouveauTirage() {
  var g = Number(String(valeurs.graine || "").trim());
  valeurs.graine = String(isFinite(g) && g >= 1 ? Math.floor(g) + 1 : 1);
  return disperser(true);
}

async function basculerDispersion() {
  var y = tx().disperser;
  var l = await dernieresDispersions();
  if (!l.length) return alerte(y.sansDerniere);
  var b = l[l.length - 1].donnee.balise;
  dispersion.baliseVisible = !dispersion.baliseVisible;
  await enUnPas(y.balise, function () { return planche.balises.afficher(b, dispersion.baliseVisible); });
  return info(dispersion.baliseVisible ? y.montree : y.masquee);
}

async function etatDisperser(sep) {
  var x = tx(), y = x.disperser;
  var e = { lignes: [], resultats: [], vide: null, formulaire: [], inactifs: {} };
  var courbe = dispersion.zone && dispersion.zone.genre === "courbe";
  if (courbe) e.formulaire.push({ id: "espacement", libelle: x.champs.espacement, valeur: valeurs.espacement });
  else {
    e.formulaire.push({ id: "densite", libelle: x.champs.densite, valeur: valeurs.densite });
    e.formulaire.push({ id: "distanceMin", libelle: x.champs.distanceMin, valeur: valeurs.distanceMin });
  }
  ["rotationMax", "echelleMin", "echelleMax", "proportions", "graine"].forEach(function (k) { e.formulaire.push({ id: k, libelle: x.champs[k], valeur: valeurs[k] }); });
  var t = await terrains();
  var r = reglagesDispersion();
  var dernieres = await dernieresDispersions();
  e.inactifs["disperser"] = t.dans ? y.groupeOuvert : r.motif || null;
  e.inactifs["nouveau-tirage"] = t.dans ? y.groupeOuvert : r.motif || (!dernieres.length ? y.sansDerniere : null);
  e.inactifs["basculer-dispersion"] = !dernieres.length ? y.sansDerniere : null;
  e.inactifs["vider-exclusions"] = !dispersion.exclusions.length ? y.sansExclusion : null;
  if (dispersion.composants.length) e.resultats.push({ libelle: y.res.composants, valeur: String(dispersion.composants.length) });
  if (dispersion.zone) e.resultats.push(courbe ? { libelle: y.res.courbe, valeur: fixe(dispersion.zone.longueur, 2, sep) + " m" } : { libelle: y.res.zone, valeur: aire(dispersion.zone.aire, sep) });
  if (dispersion.zone && !courbe) e.resultats.push({ libelle: y.res.exclusions, valeur: dispersion.exclusions.length ? dispersion.exclusions.length + " · " + aire(dispersion.exclusions.reduce(function (a, p) { return a + airePolygone(p); }, 0), sep) : y.res.aucune });
  if (dernieres.length) { var d = dernieres[dernieres.length - 1].donnee; e.resultats.push({ libelle: y.res.derniere, valeur: y.resume(d.instances, d.graine) }); }
  var parts = dernieres.length ? dernieres[dernieres.length - 1].donnee.composants || [] : [];
  var total = parts.reduce(function (a, c) { return a + c.part; }, 0);
  if (parts.length) parts.forEach(function (c) { e.lignes.push({ genre: "ligne", cellules: [c.nom, fixe((c.part / total) * 100, 0, sep) + " %", String(c.instances)] }); });
  else dispersion.composants.forEach(function (c) { e.lignes.push({ genre: "ligne", cellules: [c.nom, "–", "–"] }); });
  if (!e.lignes.length && !e.resultats.length) e.vide = y.vide;
  return e;
}

// ——————————————————————————————————————— Giration de véhicules (famille F09, lot 8, mission M9)
//
// Aucun véhicule fourni : la table « fadi-vehicules/1 » chargée (archivée telle quelle) donne pour chaque véhicule son
// empattement, ses porte-à-faux, sa largeur, sa voie (facultative) et son braquage maximal, avec la source de la table.
// Modèle à deux essieux : le milieu de l'essieu avant suit le tracé, l'arrière le suit à l'empattement (tractrice, pas de
// 20 cm). L'enveloppe est la trace des quatre coins de la caisse, les traces de roues celles des quatre roues ; un
// empiètement sur un obstacle (contour) est signalé avec ses abscisses, jamais corrigé.

var FORMAT_VEHICULES = "fadi-vehicules/1";
var CHAMPS_VEHICULE = ["empattement", "porteAFauxAvant", "porteAFauxArriere", "largeur", "braquage"];
var PAS_GIRATION = 0.2;
var MAX_PAS_GIRATION = 20000;
var giration = { trace: null, obstacles: [], resultat: null };

function lireTableVehicules(brut) {
  var e = tx().giration.erreurs;
  var d;
  try { d = JSON.parse(texte(brut).replace(/^﻿/, "")); } catch (err) { return { erreur: e.json }; }
  if (!d || d.format !== FORMAT_VEHICULES) return { erreur: e.format };
  if (typeof d.source !== "string" || !d.source.trim() || typeof d.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return { erreur: e.entete };
  if (!Array.isArray(d.vehicules) || !d.vehicules.length) return { erreur: e.vide };
  var l = [];
  for (var i = 0; i < d.vehicules.length && i < 50; i++) {
    var v = d.vehicules[i] || {};
    if (typeof v.nom !== "string" || !v.nom.trim()) return { erreur: e.vehicule(i + 1, "nom") };
    var r = { nom: v.nom.trim().slice(0, 60) };
    for (var k = 0; k < CHAMPS_VEHICULE.length; k++) {
      var c = CHAMPS_VEHICULE[k], n = v[c];
      var ok = typeof n === "number" && isFinite(n) && (c === "braquage" ? n >= 1 && n <= 89 : n > 0 || ((c === "porteAFauxAvant" || c === "porteAFauxArriere") && n === 0));
      if (!ok) return { erreur: e.vehicule(i + 1, c) };
      r[c] = n;
    }
    if (v.voie !== undefined && v.voie !== null) {
      if (typeof v.voie !== "number" || !(v.voie > 0) || v.voie > r.largeur) return { erreur: e.vehicule(i + 1, "voie") };
      r.voie = v.voie;
    } else r.voie = null;
    l.push(r);
  }
  return { table: { source: d.source.trim().slice(0, 160), date: d.date, vehicules: l }, n: l.length };
}

async function chargerVehicules() {
  var x = tx(), y = x.giration;
  var f = await planche.fichiers.ouvrir([".json"], { archiver: true });
  if (!f) return;
  if (!f.archive) return alerte(y.archiveRefusee);
  var r = lireTableVehicules(f.texte);
  if (r.erreur) return alerte(y.tableRefusee + r.erreur);
  r.table.archive = { id: f.archive.id, empreinte: f.archive.empreinte, nom: String(f.nom || "").slice(0, 80) };
  await enUnPas(x.op.vehicules, function () { return planche.donnees.ecrire("projet", "giration.vehicules", r.table); });
  if (!r.table.vehicules.some(function (v) { return v.nom === valeurs.vehicule; })) valeurs.vehicule = r.table.vehicules[0].nom;
  return info(y.tableChargee(r.n));
}

async function enregistrerModeleVehicules() {
  var y = tx().giration;
  var modele = { format: FORMAT_VEHICULES, source: "", date: new Date().toISOString().slice(0, 10), unites: "m, degrés", vehicules: [{ nom: "", empattement: null, porteAFauxAvant: null, porteAFauxArriere: null, largeur: null, voie: null, braquage: null }] };
  if (await planche.fichiers.enregistrer(y.fichierModele, JSON.stringify(modele, null, 2) + "\n")) await info(y.modeleEnregistre);
}

var tableVehicules = async function () { return planche.donnees.lire("projet", "giration.vehicules").catch(function () { return null; }); };

async function prendreTrace() {
  var y = tx().giration;
  var sep = (await planche.unites.lire()).separateur;
  if ((await terrains()).dans) return alerte(y.groupeOuvert);
  var c = await courbeChoisie();
  if (!c) return alerte(y.sansTrace);
  var L = 0;
  for (var i = 1; i < c.points.length; i++) L += Math.hypot(c.points[i][0] - c.points[i - 1][0], c.points[i][1] - c.points[i - 1][1]);
  giration.trace = { points: c.points, longueur: L };
  giration.resultat = null;
  return info(y.tracePris(fixe(L, 2, sep) + " m"));
}

async function prendreObstacles() {
  var y = tx().giration;
  var sel = await planche.selection.lire();
  var pris = {};
  sel.forEach(function (id) { pris[id] = true; });
  var m = await planche.modele.lire();
  var faces = m.faces.filter(function (f) { return pris[f.id]; });
  // Une face trouée est refusée (comme pour le contour choisi) : son ouverture serait sinon comptée comme obstacle.
  if (faces.some(function (f) { return f.trous > 0; })) return alerte(y.obstacleTroue);
  var l = faces.map(function (f) { return f.points.map(function (q) { return [q[0], q[1]]; }); });
  if (!l.length) {
    var ct = await contourChoisi();
    if (ct) l = [ct.points];
  }
  if (!l.length) return alerte(y.sansObstacle);
  giration.obstacles = giration.obstacles.concat(l);
  giration.resultat = null;
  return info(y.obstaclesPris(giration.obstacles.length));
}

async function viderObstacles() {
  giration.obstacles = [];
  giration.resultat = null;
  return info(tx().giration.obstaclesVides);
}

/** Tracé rééchantillonné au pas : points [x, y, z] et abscisses. */
function reechantillonner(pts, pas) {
  var r = [[pts[0][0], pts[0][1], pts[0][2]]], s = [0], reste = 0, cumul = 0;
  for (var i = 1; i < pts.length; i++) {
    var a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    var t = pas - reste;
    while (t <= d + 1e-9) {
      var u = d > 0 ? t / d : 0;
      r.push([a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1]), a[2] + u * (b[2] - a[2])]);
      s.push(cumul + t);
      t += pas;
    }
    reste = d - (t - pas);
    cumul += d;
  }
  var fin = pts[pts.length - 1], der = r[r.length - 1];
  if (Math.hypot(fin[0] - der[0], fin[1] - der[1]) > 1e-6) { r.push([fin[0], fin[1], fin[2]]); s.push(cumul); }
  return { points: r, abscisses: s };
}

var segmentsCoupes = function (a, b, c, d) {
  var o = function (p, q, r) { return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); };
  var d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};
/** Deux polygones du plan se touchent : un sommet dans l'autre, ou deux côtés qui se coupent. */
function polygonesSeTouchent(p, q) {
  if (p.some(function (a) { return dansPolygone(a, q); }) || q.some(function (a) { return dansPolygone(a, p); })) return true;
  for (var i = 0; i < p.length; i++) for (var j = 0; j < q.length; j++) if (segmentsCoupes(p[i], p[(i + 1) % p.length], q[j], q[(j + 1) % q.length])) return true;
  return false;
}

/**
 * Simulation : { pas: [{ F, R, h, n, s, braquage }], coins, roues, empietements, braquageMax, largeurMax } ou un motif.
 * F suit le tracé ; R = F − empattement × (F − R précédent) normalisé (tractrice) ; départ aligné sur le premier pas.
 */
function simulerGiration(v, trace, obstacles) {
  var y = tx().giration;
  if (trace.longueur <= v.empattement) return { motif: y.tropCourt };
  var e = reechantillonner(trace.points, PAS_GIRATION);
  if (e.points.length > MAX_PAS_GIRATION) return { motif: y.tropCourt };
  var P = e.points, L = v.empattement;
  var t0 = [P[1][0] - P[0][0], P[1][1] - P[0][1]], l0 = Math.hypot(t0[0], t0[1]);
  var R = [P[0][0] - (L * t0[0]) / l0, P[0][1] - (L * t0[1]) / l0];
  var res = { pas: [], braquageMax: 0, largeurMax: 0, touches: {}, empietement: null };
  var w = v.largeur / 2;
  for (var i = 0; i < P.length; i++) {
    var F = P[i];
    var hx = F[0] - R[0], hy = F[1] - R[1], hl = Math.hypot(hx, hy);
    if (hl > 1e-12) { R = [F[0] - (L * hx) / hl, F[1] - (L * hy) / hl]; hx /= hl; hy /= hl; }
    var n = [-hy, hx];
    // Braquage : angle entre l'axe du véhicule et la tangente du tracé au point avant.
    var a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], tx_ = b[0] - a[0], ty_ = b[1] - a[1], tl = Math.hypot(tx_, ty_);
    var br = tl > 1e-12 ? Math.abs(Math.atan2(hx * ty_ - hy * tx_, hx * tx_ + hy * ty_)) * 180 / Math.PI : 0;
    res.braquageMax = Math.max(res.braquageMax, br);
    var av = [F[0] + hx * v.porteAFauxAvant, F[1] + hy * v.porteAFauxAvant], ar = [R[0] - hx * v.porteAFauxArriere, R[1] - hy * v.porteAFauxArriere];
    var coins = [[av[0] + n[0] * w, av[1] + n[1] * w], [av[0] - n[0] * w, av[1] - n[1] * w], [ar[0] - n[0] * w, ar[1] - n[1] * w], [ar[0] + n[0] * w, ar[1] + n[1] * w]];
    var pas = { F: F, R: R, n: n, s: e.abscisses[i], coins: coins };
    if (v.voie) { var u = v.voie / 2; pas.roues = [[F[0] + n[0] * u, F[1] + n[1] * u], [F[0] - n[0] * u, F[1] - n[1] * u], [R[0] + n[0] * u, R[1] + n[1] * u], [R[0] - n[0] * u, R[1] - n[1] * u]]; }
    obstacles.forEach(function (o, k) {
      if (!polygonesSeTouchent(coins, o)) return;
      res.touches[k] = true;
      if (!res.empietement) res.empietement = { de: pas.s, a: pas.s };
      res.empietement.a = pas.s;
    });
    res.pas.push(pas);
  }
  // Largeur balayée : à chaque pas, écart latéral extrême des quatre coins de tous les pas voisins, mesuré
  // perpendiculairement au tracé au point avant (approximation au pas près).
  res.pas.forEach(function (p) {
    var mn = Infinity, mx = -Infinity;
    res.pas.forEach(function (q) {
      if (Math.abs(q.s - p.s) > v.empattement + v.porteAFauxAvant + v.porteAFauxArriere) return;
      q.coins.forEach(function (c) {
        var dx = c[0] - p.F[0], dy = c[1] - p.F[1];
        if (Math.abs(dx * -p.n[1] + dy * p.n[0]) > PAS_GIRATION / 2) return;
        var d = dx * p.n[0] + dy * p.n[1];
        mn = Math.min(mn, d); mx = Math.max(mx, d);
      });
    });
    if (mx > mn) res.largeurMax = Math.max(res.largeurMax, mx - mn);
  });
  return res;
}

async function tracerGiration() {
  var x = tx(), y = x.giration;
  var sep = (await planche.unites.lire()).separateur;
  var t = await terrains();
  if (t.dans) return alerte(y.groupeOuvert);
  var table = await tableVehicules();
  if (!table) return alerte(y.sansTable);
  var v = table.vehicules.filter(function (k) { return k.nom === valeurs.vehicule; })[0];
  if (!v) return alerte(y.sansVehicule);
  if (!giration.trace) return alerte(y.traceAbsent);
  var r = simulerGiration(v, giration.trace, giration.obstacles);
  if (r.motif) return alerte(r.motif);
  // Cotes : terrain sous le point s'il y en a un, sinon cote du tracé au point avant.
  var choix = terrainAnalyse(t), idx = null;
  if (choix) { var tris = trianglesDe(await planche.modele.lire({ portee: "monde", details: true }), choix.objet.id); if (tris.length) idx = indexTerrain(tris); }
  var z = function (q, p) { var k = idx ? coteSous(idx, q) : null; return (k === null ? p.F[2] : k) + 0.02; };
  var trace = function (ix) {
    var segs = [];
    for (var i = 1; i < r.pas.length; i++) {
      var a = ix(r.pas[i - 1]), b = ix(r.pas[i]);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
      segs.push([[a[0], a[1], z(a, r.pas[i - 1])], [b[0], b[1], z(b, r.pas[i])]]);
    }
    return segs;
  };
  var env = [], roues = [], caisse = [];
  [0, 1, 2, 3].forEach(function (k) { env = env.concat(trace(function (p) { return p.coins[k]; })); });
  if (v.voie) [0, 1, 2, 3].forEach(function (k) { roues = roues.concat(trace(function (p) { return p.roues[k]; })); });
  [r.pas[0], r.pas[r.pas.length - 1]].forEach(function (p) {
    for (var k = 0; k < 4; k++) { var a = p.coins[k], b = p.coins[(k + 1) % 4]; caisse.push([[a[0], a[1], z(a, p)], [b[0], b[1], z(b, p)]]); }
  });
  var anciens = await objetsAnalyse("giration");
  await enUnPas(x.op.giration, async function () {
    if (anciens.length) await planche.modele.effacer(anciens.map(function (o) { return o.objet.id; }));
    var parts = [await groupeDeLignes(env, y.nomEnveloppe), await groupeDeLignes(caisse, y.nomCaisse)];
    if (roues.length) parts.push(await groupeDeLignes(roues, y.nomRoues));
    var g = await planche.modele.grouper(parts, y.nomGroupe(v.nom));
    var b = await planche.balises.creer(y.balise);
    await planche.balises.appliquer([g], b);
    await planche.donnees.ecrire(g, "giration", { vehicule: v, source: table.source, longueur: giration.trace.longueur, braquageMax: r.braquageMax, largeurMax: r.largeurMax, empietement: r.empietement, obstaclesTouches: Object.keys(r.touches).length });
  });
  giration.resultat = { vehicule: v.nom, braquageMax: r.braquageMax, braquage: v.braquage, largeurMax: r.largeurMax, empietement: r.empietement, touches: Object.keys(r.touches).length, voie: v.voie, longueur: giration.trace.longueur };
  await info(y.tracee(v.nom));
  if (r.braquageMax > v.braquage) await alerte(y.tropSerre(fixe(r.braquageMax, 1, sep) + "°", fixe(v.braquage, 1, sep) + "°"));
  if (r.empietement) await alerte(y.empiete(Object.keys(r.touches).length, fixe(r.empietement.de, 1, sep) + " m", fixe(r.empietement.a, 1, sep) + " m"));
}

async function etatGiration(sep) {
  var x = tx(), y = x.giration;
  var e = { lignes: [], resultats: [], vide: null, formulaire: [], inactifs: {} };
  var table = await tableVehicules();
  var t = await terrains();
  if (table) {
    e.formulaire.push({ id: "vehicule", libelle: x.champs.vehicule, valeur: valeurs.vehicule, choix: [{ valeur: "", libelle: "–" }].concat(table.vehicules.map(function (v) { return { valeur: v.nom, libelle: v.nom }; })) });
    e.resultats.push({ libelle: y.res.table, valeur: (table.archive && table.archive.nom ? table.archive.nom + " · " : "") + table.date });
    e.resultats.push({ libelle: y.res.source, valeur: table.source });
  }
  var v = table ? table.vehicules.filter(function (k) { return k.nom === valeurs.vehicule; })[0] : null;
  if (v) e.resultats.push({ libelle: y.res.vehicule, valeur: fixe(v.empattement, 2, sep) + " · " + fixe(v.largeur, 2, sep) + " m · " + fixe(v.braquage, 0, sep) + "°" });
  if (giration.trace) e.resultats.push({ libelle: y.res.trace, valeur: fixe(giration.trace.longueur, 2, sep) + " m" });
  e.resultats.push({ libelle: y.res.obstacles, valeur: giration.obstacles.length ? String(giration.obstacles.length) : y.res.aucun });
  e.inactifs["tracer-giration"] = t.dans ? y.groupeOuvert : !table ? y.sansTable : !v ? y.sansVehicule : !giration.trace ? y.traceAbsent : null;
  e.inactifs["vider-obstacles"] = giration.obstacles.length ? null : y.sansObstacle;
  var r = giration.resultat;
  if (r) {
    e.lignes.push({ genre: "ligne", cellules: [y.lignes.longueur, fixe(r.longueur, 2, sep) + " m"] });
    e.lignes.push({ genre: "ligne", ton: r.braquageMax > r.braquage ? "alerte" : "ok", cellules: [y.lignes.braquage, fixe(r.braquageMax, 1, sep) + "° / " + fixe(r.braquage, 1, sep) + "°"] });
    e.lignes.push({ genre: "ligne", cellules: [y.lignes.largeur, fixe(r.largeurMax, 2, sep) + " m"] });
    e.lignes.push({ genre: "ligne", ton: r.empietement ? "alerte" : "ok", cellules: [y.lignes.empietement, r.empietement ? r.touches + " · " + fixe(r.empietement.de, 1, sep) + " – " + fixe(r.empietement.a, 1, sep) + " m" : y.lignes.aucun] });
    if (!r.voie) e.lignes.push({ genre: "ligne", cellules: [y.lignes.roues, y.lignes.nonEvaluee] });
  }
  if (!table && !giration.trace) e.vide = y.vide;
  return e;
}

async function etat() {
  var x = tx();
  var sep = (await planche.unites.lire()).separateur;
  var formulaire = [];
  var ouiNon = [{ valeur: "oui", libelle: x.oui }, { valeur: "non", libelle: x.non }];
  var inactifs = {};
  var e;
  if (onglet === "terrain") {
    formulaire.push({ id: "recaler", libelle: x.champs.recaler, valeur: valeurs.recaler, choix: ouiNon });
    e = etatTerrain(sep);
    var tf = await resultatsTerrainFini();
    if (tf.lignes.length) { e.resultats = e.resultats.concat(tf.lignes); e.vide = null; }
    inactifs["terrain-fini"] = tf.motif;
  } else if (onglet === "courbes") {
    e = etatCourbes(sep);
    formulaire.push({ id: "calque", libelle: x.champs.calque, valeur: valeurs.calque, choix: [{ valeur: "", libelle: x.tousCalques }].concat((e.calques || []).map(function (c) { return { valeur: c, libelle: c }; })) });
    formulaire.push({ id: "recaler", libelle: x.champs.recaler, valeur: valeurs.recaler, choix: ouiNon });
  } else if (onglet === "unite") {
    e = await etatUnite(sep);
  } else if (onglet === "biotope") {
    e = await etatBiotope(sep);
  } else if (onglet === "analyse") {
    e = await etatAnalyse(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else if (onglet === "perimetre") {
    e = await etatPerimetre(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else if (onglet === "retouches") {
    e = await etatRetouches(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else if (onglet === "terrassement") {
    e = await etatTerrassement(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else if (onglet === "disperser") {
    e = await etatDisperser(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else if (onglet === "giration") {
    e = await etatGiration(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else if (onglet === "ratios") {
    e = await etatRatios(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else if (onglet === "draper") {
    e = await etatDraper(sep);
    formulaire = e.formulaire;
    Object.keys(e.inactifs).forEach(function (k) { inactifs[k] = e.inactifs[k]; });
  } else {
    formulaire.push({ id: "source", libelle: x.champs.source, valeur: valeurs.source, choix: ["attribut", "niveaux", "unique"].map(function (k) { return { valeur: k, libelle: x.sources[k] }; }) });
    if (valeurs.source === "niveaux") formulaire.push({ id: "etage", libelle: x.champs.etage, valeur: valeurs.etage });
    if (valeurs.source === "unique") formulaire.push({ id: "hauteur", libelle: x.champs.hauteur, valeur: valeurs.hauteur });
    e = await etatVolumes(sep);
  }
  var lignes = e.lignes;
  var pages = Math.max(1, Math.ceil(lignes.length / LIGNES_PAR_PAGE));
  if (page >= pages) page = pages - 1;
  return {
    onglet: onglet,
    note: x.note[onglet],
    formulaire: formulaire,
    resultats: e.resultats,
    encart: x.encart[onglet],
    colonnes: x.col[onglet],
    lignes: lignes.slice(page * LIGNES_PAR_PAGE, (page + 1) * LIGNES_PAR_PAGE),
    choisie: choisie,
    pied: e.pied || null,
    vide: e.vide,
    page: page,
    pages: pages,
    inactifs: inactifs,
    version: VERSION,
  };
}
async function rafraichir() {
  await planche.panneau.envoyer(PANNEAU, await etat());
}

var retenirValeurs = function (d) {
  var v = d && d.valeurs;
  if (!v || typeof v !== "object") return;
  Object.keys(valeurs).forEach(function (k) { if (typeof v[k] === "string") valeurs[k] = v[k].slice(0, 120); });
};

var action = function (nom, fn) {
  planche.panneau.sur(PANNEAU, nom, async function (d) {
    retenirLangue(d);
    var avantPinceau = [valeurs.pinceauCible, valeurs.pinceauRayon, valeurs.pinceauDelta];
    retenirValeurs(d);
    if (pinceau.actif && (valeurs.pinceauCible !== avantPinceau[0] || valeurs.pinceauRayon !== avantPinceau[1] || valeurs.pinceauDelta !== avantPinceau[2])) await chargerPinceau();
    if (d && ONGLETS.indexOf(d.onglet) >= 0 && d.onglet !== onglet) {
      onglet = d.onglet;
      page = 0;
      choisie = null;
    }
    try {
      if (fn) await fn(d || {});
    } catch (e) {
      await alerte(e && e.message ? e.message : String(e));
    }
    return etat();
  });
};

action("etat", null);
action("page", function (d) { page = Math.max(0, Math.floor(Number(d.page) || 0)); });
// Une ligne choisie : le calque à poser, la parcelle ou l'emprise dans le dessin, ou les surfaces d'un revêtement.
action("choisir", async function (d) {
  if (typeof d.id !== "string") return;
  choisie = d.id;
  if (d.id.indexOf("calque:") === 0) { valeurs.calque = d.id.slice(7); return; }
  var m = await planche.modele.lire();
  if (d.id.indexOf("mat:") === 0) {
    var mat = d.id.slice(4);
    var ids = m.faces.filter(function (f) { return f.matiere === mat && horizontale(f); }).map(function (f) { return f.id; });
    if (ids.length) await planche.selection.definir(ids);
    return;
  }
  if (onglet === "volumes") return;
  if (m.faces.some(function (f) { return f.id === d.id; })) await planche.selection.definir([d.id]);
});
action("charger-releve", chargerReleve);
action("tracer-terrain", tracerTerrain);
action("charger-dxf", chargerDxf);
action("poser-courbes", poserCourbes);
action("declarer-parcelle", declarerParcelle);
action("reunir-parcelles", reunirParcelles);
action("retirer-parcelle", retirerParcelle);
action("saisir-coefficients", saisirCoefficients);
action("declarer-hauteurs", declarerHauteurs);
action("extruder", extruder);
action("terrain-fini", creerTerrainFini);
action("colorer-terrain", colorerTerrain);
action("retirer-analyse", retirerAnalyse);
action("courbes-terrain", tracerCourbesTerrain);
action("grille-coordonnees", tracerGrille);
action("draper-trace", draperTrace);
action("poser-selection", poserSelection);
action("profil-voirie", tracerVoirie);
action("rogner-perimetre", rognerPerimetre);
action("poser-arbres", poserArbres);
action("exporter-ratios", exporterRatios);
action("imposer-rupture", imposerRupture);
action("pinceau-appliquer", appliquerPinceau);
action("pinceau-annuler", annulerPinceau);
action("poser-plateforme", poserLaPlateforme);
action("calculer-volumes", function () { return calculerVolumes(false); });
action("cote-equilibre", proposerEquilibre);
action("disperser", function () { return disperser(false); });
action("prendre-composants", prendreComposants);
action("prendre-zone", prendreZone);
action("ajouter-exclusion", ajouterExclusion);
action("vider-exclusions", viderExclusions);
action("nouveau-tirage", nouveauTirage);
action("basculer-dispersion", basculerDispersion);
action("tracer-giration", tracerGiration);
action("charger-vehicules", chargerVehicules);
action("modele-vehicules", enregistrerModeleVehicules);
action("prendre-trace", prendreTrace);
action("prendre-obstacles", prendreObstacles);
action("vider-obstacles", viderObstacles);
action("charger-regles-urbanisme", chargerReglesUrbanisme);
action("modele-regles-urbanisme", enregistrerModeleUrbanisme);

var commande = function (nom, ong) {
  planche.sur("commande." + nom, async function (d) {
    retenirLangue(d);
    if (onglet !== ong) { page = 0; choisie = null; }
    onglet = ong;
    await planche.panneau.ouvrir(PANNEAU);
    await rafraichir();
  });
};
commande("ouvrir-panneau", "terrain");
commande("terrain", "terrain");
commande("courbes", "courbes");
commande("unite-fonciere", "unite");
commande("biotope", "biotope");
commande("volumes", "volumes");
commande("ratios-urbanisme", "ratios");
// Analyse du terrain (lot 1) : la commande ouvre l'onglet, choisit la valeur et lance le calcul ; un réglage absent est
// dit par son motif, le panneau ouvert sur le champ à remplir.
var commandeAnalyse = function (nom, fn, valeur, ong) {
  planche.sur("commande." + nom, async function (d) {
    retenirLangue(d);
    var cible = ong || "analyse";
    if (onglet !== cible) { page = 0; choisie = null; }
    onglet = cible;
    if (valeur) valeurs.analyse = valeur;
    try {
      await fn();
    } catch (e) {
      await alerte(e && e.message ? e.message : String(e));
    }
    await planche.panneau.ouvrir(PANNEAU);
    await rafraichir();
  });
};
commandeAnalyse("couleurs-pente", colorerTerrain, "pente");
commandeAnalyse("couleurs-altitude", colorerTerrain, "altitude");
commandeAnalyse("courbes-terrain", tracerCourbesTerrain, null);
commandeAnalyse("grille-coordonnees", tracerGrille, null);
commandeAnalyse("draper-trace", draperTrace, null);
// Poser et voirie (lot 2) : même conduite, dans l'onglet « Poser et voirie » (le drapage est celui de #655, Maj+T R).
commandeAnalyse("poser-terrain", poserSelection, null, "draper");
commandeAnalyse("profil-voirie", tracerVoirie, null, "draper");
// Périmètre et arbres (lot 3).
commandeAnalyse("rogner-perimetre", rognerPerimetre, null, "perimetre");
commandeAnalyse("arbres-releve", poserArbres, null, "perimetre");
// Retouches du terrain fini (lot 5).
commandeAnalyse("imposer-rupture", imposerRupture, null, "retouches");
// Terrasser (lot 6) : même conduite, dans l'onglet « Terrassement ».
commandeAnalyse("plateforme", poserLaPlateforme, null, "terrassement");
commandeAnalyse("volumes-terrassement", function () { return calculerVolumes(false); }, null, "terrassement");
commandeAnalyse("cote-equilibre", proposerEquilibre, null, "terrassement");
// Disperser (lot 7) : la commande ouvre l'onglet et disperse si tout est pris et saisi, sinon dit ce qui manque.
commandeAnalyse("disperser-composants", function () { return disperser(false); }, null, "disperser");
// Giration (lot 8) : la commande ouvre l'onglet et trace si tout est chargé et pris, sinon dit ce qui manque.
commandeAnalyse("giration-vehicule", tracerGiration, null, "giration");
// « Créer le terrain fini » (Maj+T, Maj+F) : crée, puis montre le résultat dans l'onglet Terrain.
planche.sur("commande.terrain-fini", async function (d) {
  retenirLangue(d);
  if (onglet !== "terrain") { page = 0; choisie = null; }
  onglet = "terrain";
  try {
    await creerTerrainFini();
  } catch (e) {
    await alerte(e && e.message ? e.message : String(e));
  }
  await planche.panneau.ouvrir(PANNEAU);
  await rafraichir();
});
planche.sur("modele.change", function (d) {
  // Un déplacement natif ou une annulation peut garder les mêmes identifiants en changeant le terrain.
  var touches = d ? (d.modifies || []).concat(d.supprimes || []) : [];
  var perime = function (r) {
    return r && d && (d.tronque || r.cle.split("|").some(function (id) { return id && touches.indexOf(id) >= 0; }));
  };
  if (perime(terrassement.plateforme)) terrassement.plateforme = null;
  if (perime(terrassement.volumes)) terrassement.volumes = null;
  if (d && pinceau.actif && pinceau.terrain && (d.tronque || touches.indexOf(pinceau.terrain.id) >= 0)) {
    return chargerPinceau().then(rafraichir);
  }
  return rafraichir();
});
planche.sur("selection.change", rafraichir);
