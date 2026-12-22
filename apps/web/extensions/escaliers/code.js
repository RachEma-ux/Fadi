// Extension « Escaliers » (catalogue des extensions de la Planche, cas 1 de la feuille de route, extension n° 3 ;
// maquette validée le 27 novembre 2026). Cinq onglets, un par entrée du catalogue :
//   Générer (n° 7, D4-F5-011) · Solutions dans la règle (n° 15, D4-F5-068) · Vérifier (n° 9, D4-F5-012) ·
//   Accessibilité (n° 22, D4-F5-104) · Rouvrir (n° 37, D4-F5-134).
//
// Aucune valeur réglementaire n'est écrite ici. Les règles (hauteur de marche, giron, module de Blondel, échappée,
// largeur, exigences d'accessibilité) viennent d'un fichier de règles chargé par l'utilisateur, où chaque règle cite sa
// source ; une règle non relue est marquée « à vérifier ». Sans règle, le critère est « non évaluable ».

var VERSION = "2.1.0";
var PANNEAU = "escaliers";
var ONGLETS = ["generer", "solutions", "verifier", "accessibilite", "rouvrir"];
var FORMAT_REGLES = "fadi-regles-escaliers/1";
var TYPES = ["droit", "palier", "l", "u", "balance"];
var TYPES_ETUDE=["helicoidal","courbe","divergent"];
var NUMERIQUES = ["hauteurMarche", "giron", "blondel", "echappee", "largeur", "prolongementMainCourante"];
var EXIGENCES = ["mainsCourantesDeuxCotes", "nezContrastes", "contremarchesExtremes", "bandeEveil"];
var MAX_PORTEES = 20;
var MAX_MARCHES = 40;
var LIGNES_PAR_PAGE = 80;
var EPS = 1e-9;

var onglet = "generer";
var page = 0;
var langue = "fr";
var choisie = null;
var valeurs = {
  type: "droit", hauteur: "", nombre: "", giron: "", largeur: "", portee: "",
  tremie: "", epaisseur: "",
  vh: "", vg: "", vl: "", ve: "",
  matiere:"",materiau:"",revetement:"",construction:"",usage:"",fonction:"",exposition:"",depart:"",arrivee:"",afficherDalles:"non",
  modeHauteur:"fixe",hauteurCible:"",sens:"",rangPalier:"",profondeurPalier:"",videCentral:"",rayon:"",rotation:"",foulee:"",
  epaisseurMarche:"",longueurDisponible:"",largeurDisponible:"",ouverture:"",echappeeCible:"",gardeCote:"",gardeHauteur:"",
  implantationX:"",implantationY:"",implantationAngle:"",inverserTrajet:"non",
};

// ——————————————————————————————————————————————— Textes (français, langue source ; anglais)

var T = {
  fr: {
    onglets: { generer: "Générer", solutions: "Solutions dans la règle", verifier: "Vérifier", accessibilite: "Accessibilité", rouvrir: "Rouvrir" },
    champs: {
      type: "Type", hauteur: "Hauteur à franchir (m)", nombre: "Nombre de hauteurs de marche", giron: "Giron (m)", largeur: "Largeur (m)",
      portee: "Portée", tremie: "Trémie longueur × largeur (m)", epaisseur: "Épaisseur du plancher haut (m)",
      vh: "Hauteur de marche (m)", vg: "Giron (m)", vl: "Largeur (m)", ve: "Échappée (m)",
    },
    types: { droit: "Droit", palier: "Droit à palier", l: "En L (palier)", u: "En U (palier)", balance: "Balancé (quart tournant)" },
    aucunePortee: "Aucune règle chargée",
    note: {
      generer: "L'escalier est posé à droite du dessin, dans un groupe nommé qui garde ses paramètres (onglet Rouvrir).",
      solutions: "Choisir une ligne, puis « Générer la solution choisie ». Classement : du plus proche au plus loin du milieu du module de Blondel ; hors règle en dernier.",
      verifier: "Sélectionnez un escalier généré pour reprendre ses valeurs, ou saisissez celles d'un escalier dessiné ou relevé.",
      accessibilite: "Sélectionnez un escalier généré, puis déclarez ce qui est prévu ; chaque exigence vient du fichier de règles.",
      rouvrir: "Sélectionnez un escalier généré : ses paramètres reviennent ici ; « Régénérer » le remplace en un seul pas d'annulation.",
    },
    regles: function (n, f) { return "Règles chargées : " + n + (n > 1 ? " portées" : " portée") + (f ? " (" + f + ")" : "") + ". Chaque règle cite sa source, « à vérifier » tant que le texte n'a pas été relu."; },
    sansRegles: "Aucun fichier de règles : les critères sont non évaluables. Chargez un fichier de règles sourcé, ou enregistrez un modèle à remplir.",
    dans: "dans la règle", limite: "à la limite", hors: "hors règle", nonEvaluable: "non évaluable", aVerifier: "à vérifier",
    conforme: "conforme", nonConforme: "non conforme",
    criteres: {
      hauteurMarche: "Hauteur de marche", giron: "Giron", blondel: "Module de Blondel (2h + g)", echappee: "Échappée", largeur: "Largeur",
      prolongementMainCourante: "Prolongement des mains courantes", mainsCourantesDeuxCotes: "Mains courantes des deux côtés",
      nezContrastes: "Nez de marche contrastés", contremarchesExtremes: "Première et dernière contremarches visibles", bandeEveil: "Bande d'éveil en haut",
    },
    colSolutions: ["n", "h (cm)", "g (cm)", "2h + g", "Échappée", "Règle"],
    colVerifier: ["Critère", "Valeur", "Règle", "Source"],
    colAccessibilite: ["Exigence", "Déclaré", "Résultat", "Source"],
    marches: function (n, h, g, b) { return n + " hauteurs · h " + h + " cm · g " + g + " cm · 2h + g = " + b + " cm"; },
    resume: "Escalier",
    longueur: "Longueur au sol",
    resultat: "Résultat",
    oui: "oui", non: "non",
    // Messages
    nombresInvalides: "Hauteur, nombre de marches, giron et largeur doivent être des nombres positifs.",
    tropDeMarches: "Entre 2 et 40 hauteurs de marche.",
    marchesEtude: "Entre 3 et 150 hauteurs de marche pour cette forme.",
    tropPeuPourType: "Ce type demande au moins 6 hauteurs de marche (deux volées et le tournant).",
    opGenerer: "Générer un escalier",
    opRegenerer: "Régénérer l'escalier",
    genere: "Escalier généré : ",
    regenere: "Escalier régénéré : ",
    tremieInvalide: "La trémie s'écrit « longueur × largeur » en mètres, par exemple 3,20 × 1,00.",
    chargerDabord: "Chargez d'abord un fichier de règles sourcé : sans lui, les solutions ne sont pas évaluables.",
    choisirLigne: "Choisissez d'abord une ligne du tableau.",
    choisirEscalier: "Sélectionnez un escalier généré par cette extension (un seul groupe).",
    pasUnEscalier: "Ce groupe n'a pas été généré par l'extension Escaliers : ses paramètres sont inconnus.",
    reglesChargees: "Règles chargées : ",
    reglesRefusees: "Fichier de règles refusé : ",
    archiveRefusee: "Chargement refusé : le fichier n'a pas pu être archivé en base (",
    motifsArchive: { indisponible: "archivage indisponible dans cette Planche", impossible: "archivage impossible", reseau: "réseau indisponible", connexion: "connexion requise", extension_inconnue: "extension non installée pour ce compte", trop_lourd: "fichier trop lourd", serveur: "refus du serveur", illisible: "réponse du serveur illisible" },
    modeleEnregistre: "Modèle de fichier de règles enregistré : à remplir avec les valeurs et leurs sources.",
    titreAccessibilite: "Accessibilité de l'escalier",
    accessibiliteEnregistree: "Accessibilité déclarée pour l'escalier.",
    prolongementDeclare: "Prolongement des mains courantes (m)",
    nomEscalier: "Escalier",
    pasDeValeur: "Saisissez au moins une valeur, ou sélectionnez un escalier généré.",
    erreurs: {
      format: "le format doit être « " + FORMAT_REGLES + " »",
      portees: "une liste « portees » de 1 à 20 portées est attendue",
      portee: function (i) { return "portée " + (i + 1) + " : identifiant et libellé attendus"; },
      regle: function (p, r) { return "« " + p + " », règle « " + r + " » : nombres positifs ou null, et une source non vide"; },
      inconnue: function (p, r) { return "« " + p + " » : règle inconnue « " + r + " »"; },
      json: "fichier JSON illisible",
      taille: "fichier trop gros pour être gardé avec le dessin",
    },
    fichierModele: "regles-escaliers-modele.json",
  },
  en: {
    onglets: { generer: "Generate", solutions: "Solutions within the rules", verifier: "Check", accessibilite: "Accessibility", rouvrir: "Reopen" },
    champs: {
      type: "Type", hauteur: "Height to climb (m)", nombre: "Number of risers", giron: "Going (m)", largeur: "Width (m)",
      portee: "Scope", tremie: "Stairwell length × width (m)", epaisseur: "Upper floor thickness (m)",
      vh: "Riser height (m)", vg: "Going (m)", vl: "Width (m)", ve: "Headroom (m)",
    },
    types: { droit: "Straight", palier: "Straight with landing", l: "L-shaped (landing)", u: "U-shaped (landing)", balance: "Winders (quarter turn)" },
    aucunePortee: "No rules loaded",
    note: {
      generer: "The stair is laid to the right of the drawing, in a named group that keeps its parameters (Reopen tab).",
      solutions: "Choose a line, then « Generate the chosen solution ». Ranking: closest to farthest from the middle of the Blondel module; out of rules last.",
      verifier: "Select a generated stair to take its values, or enter those of a drawn or surveyed stair.",
      accessibilite: "Select a generated stair, then declare what is planned; each requirement comes from the rules file.",
      rouvrir: "Select a generated stair: its parameters come back here; « Regenerate » replaces it in a single undo step.",
    },
    regles: function (n, f) { return "Rules loaded: " + n + (n > 1 ? " scopes" : " scope") + (f ? " (" + f + ")" : "") + ". Each rule cites its source, « to check » until the text has been reread."; },
    sansRegles: "No rules file: the criteria cannot be assessed. Load a sourced rules file, or save a template to fill in.",
    dans: "within the rules", limite: "at the limit", hors: "out of rules", nonEvaluable: "cannot be assessed", aVerifier: "to check",
    conforme: "compliant", nonConforme: "not compliant",
    criteres: {
      hauteurMarche: "Riser height", giron: "Going", blondel: "Blondel module (2h + g)", echappee: "Headroom", largeur: "Width",
      prolongementMainCourante: "Handrail extension", mainsCourantesDeuxCotes: "Handrails on both sides",
      nezContrastes: "Contrasting nosings", contremarchesExtremes: "First and last risers visible", bandeEveil: "Warning strip at the top",
    },
    colSolutions: ["n", "h (cm)", "g (cm)", "2h + g", "Headroom", "Rule"],
    colVerifier: ["Criterion", "Value", "Rule", "Source"],
    colAccessibilite: ["Requirement", "Declared", "Result", "Source"],
    marches: function (n, h, g, b) { return n + " risers · h " + h + " cm · g " + g + " cm · 2h + g = " + b + " cm"; },
    resume: "Stair",
    longueur: "Length on plan",
    resultat: "Result",
    oui: "yes", non: "no",
    nombresInvalides: "Height, number of risers, going and width must be positive numbers.",
    tropDeMarches: "Between 2 and 40 risers.",
    marchesEtude: "Between 3 and 150 risers for this shape.",
    tropPeuPourType: "This type needs at least 6 risers (two flights and the turn).",
    opGenerer: "Generate a stair",
    opRegenerer: "Regenerate the stair",
    genere: "Stair generated: ",
    regenere: "Stair regenerated: ",
    tremieInvalide: "The stairwell is written « length × width » in metres, for example 3.20 × 1.00.",
    chargerDabord: "Load a sourced rules file first: without it, the solutions cannot be assessed.",
    choisirLigne: "Choose a line of the table first.",
    choisirEscalier: "Select a stair generated by this extension (a single group).",
    pasUnEscalier: "This group was not generated by the Stairs extension: its parameters are unknown.",
    reglesChargees: "Rules loaded: ",
    reglesRefusees: "Rules file refused: ",
    archiveRefusee: "Loading refused: the file could not be archived in the database (",
    motifsArchive: { indisponible: "archiving unavailable in this Planche", impossible: "archiving failed", reseau: "network unavailable", connexion: "sign-in required", extension_inconnue: "extension not installed for this account", trop_lourd: "file too large", serveur: "refused by the server", illisible: "unreadable server response" },
    modeleEnregistre: "Rules file template saved: fill it in with the values and their sources.",
    titreAccessibilite: "Stair accessibility",
    accessibiliteEnregistree: "Accessibility declared for the stair.",
    prolongementDeclare: "Handrail extension (m)",
    nomEscalier: "Stair",
    pasDeValeur: "Enter at least one value, or select a generated stair.",
    erreurs: {
      format: "the format must be « " + FORMAT_REGLES + " »",
      portees: "a « portees » list of 1 to 20 scopes is expected",
      portee: function (i) { return "scope " + (i + 1) + ": id and label expected"; },
      regle: function (p, r) { return "« " + p + " », rule « " + r + " »: positive numbers or null, and a non-empty source"; },
      inconnue: function (p, r) { return "« " + p + " »: unknown rule « " + r + " »"; },
      json: "unreadable JSON file",
      taille: "file too large to be kept with the drawing",
    },
    fichierModele: "stair-rules-template.json",
  },
};
var tx = function () { return T[langue === "en" ? "en" : "fr"]; };
var retenirLangue = function (d) { if (d && (d.langue === "fr" || d.langue === "en")) langue = d.langue; };
var alerte = function (m) { return planche.message.afficher(m, "alerte"); };
var info = function (m) { return planche.message.afficher(m); };
var texte = function (v) { return v === undefined || v === null ? "" : String(v); };
var lireNombre = function (s) {
  var t = texte(s).replace(/[\s  ]/g, "").replace(",", ".");
  return t === "" || !/^-?\d*\.?\d+$/.test(t) ? NaN : Number(t);
};
// Arrondi au plus proche (le demi monte), sans l'écart binaire de toFixed (61,75 → 61,8).
var fixe = function (v, n, sep) { var f = Math.pow(10, n); return (Math.round(v * f + (v >= 0 ? 1e-7 : -1e-7)) / f).toFixed(n).replace(".", sep); };
var cm = function (v, sep) { return fixe(v * 100, 1, sep); };

// ——————————————————————————————————————————————— Règles (fichier sourcé, gardé avec le dessin)

var estNombreOuNul = function (v) { return v === null || v === undefined || (typeof v === "number" && isFinite(v) && v >= 0); };

/** Relit un fichier de règles ; rend { portees } ou { erreur }. Rien n'est complété : une valeur absente reste absente. */
function lireRegles(brut) {
  var e = tx().erreurs;
  var d;
  try {
    d = JSON.parse(texte(brut).replace(/^﻿/, ""));
  } catch (err) {
    return { erreur: e.json };
  }
  if (!d || d.format !== FORMAT_REGLES) return { erreur: e.format };
  if (!Array.isArray(d.portees) || !d.portees.length || d.portees.length > MAX_PORTEES) return { erreur: e.portees };
  var portees = [];
  for (var i = 0; i < d.portees.length; i++) {
    var p = d.portees[i];
    if (!p || typeof p.id !== "string" || !p.id.trim() || typeof p.libelle !== "string" || !p.libelle.trim()) return { erreur: e.portee(i) };
    var regles = {};
    var r = p.regles && typeof p.regles === "object" ? p.regles : {};
    var cles = Object.keys(r);
    for (var j = 0; j < cles.length; j++) {
      var k = cles[j];
      var v = r[k];
      if (NUMERIQUES.indexOf(k) < 0 && EXIGENCES.indexOf(k) < 0) return { erreur: e.inconnue(p.libelle, k) };
      if (!v || typeof v.source !== "string" || !v.source.trim()) return { erreur: e.regle(p.libelle, k) };
      if (NUMERIQUES.indexOf(k) >= 0) {
        if (!estNombreOuNul(v.min) || !estNombreOuNul(v.max) || !estNombreOuNul(v.milieu)) return { erreur: e.regle(p.libelle, k) };
        // Une règle numérique sans aucune valeur ne dit rien : elle est ignorée, pas inventée.
        if (typeof v.min !== "number" && typeof v.max !== "number") continue;
        regles[k] = { min: typeof v.min === "number" ? v.min : null, max: typeof v.max === "number" ? v.max : null, milieu: typeof v.milieu === "number" ? v.milieu : null, source: v.source.trim().slice(0, 200), relu: v.relu === true };
      } else {
        if (v.exige !== true && v.exige !== false && v.exige !== null && v.exige !== undefined) return { erreur: e.regle(p.libelle, k) };
        if (typeof v.exige !== "boolean") continue;
        regles[k] = { exige: v.exige, source: v.source.trim().slice(0, 200), relu: v.relu === true };
      }
    }
    var marge = typeof p.marge === "number" && p.marge >= 0 && p.marge < 1 ? p.marge : 0;
    portees.push({ id: p.id.trim().slice(0, 60), libelle: p.libelle.trim().slice(0, 60), regles: regles, marge: marge });
  }
  return { portees: portees };
}

async function reglesGardees() {
  var toutes = (await planche.donnees.lire("projet")) || {};
  var cles = Object.keys(toutes).filter(function (k) { return /^regles\.\d+$/.test(k); });
  cles.sort(function (a, b) { return Number(a.slice(7)) - Number(b.slice(7)); });
  return { portees: cles.map(function (k) { return toutes[k]; }).filter(function (p) { return p && p.id; }), cles: cles, fichier: texte(toutes["regles-fichier"]) };
}

async function chargerRegles() {
  var x = tx();
  // Protocole 1.2 : le fichier chargé est archivé tel quel en base ; sans archive, il n'est pas chargé.
  var f = await planche.fichiers.ouvrir([".json"], { archiver: true });
  if (!f) return;
  if (!f.archive) return alerte(x.archiveRefusee + (x.motifsArchive[f.archiveRefus] || x.motifsArchive.impossible) + ")");
  var r = lireRegles(f.texte);
  if (r.erreur) return alerte(x.reglesRefusees + r.erreur);
  var anciennes = await reglesGardees();
  for (var i = 0; i < r.portees.length; i++) {
    if (JSON.stringify(r.portees[i]).length > 3900) return alerte(x.reglesRefusees + x.erreurs.taille);
  }
  await planche.operation.ouvrir(x.reglesChargees.replace(/ : $|: $/, ""));
  try {
    for (var j = 0; j < r.portees.length; j++) await planche.donnees.ecrire("projet", "regles." + j, r.portees[j]);
    for (var k = r.portees.length; k < anciennes.cles.length; k++) await planche.donnees.effacer("projet", "regles." + k);
    await planche.donnees.ecrire("projet", "regles-fichier", texte(f.nom).slice(0, 80));
    await planche.donnees.ecrire("projet", "regles-archive", { id: f.archive.id, empreinte: f.archive.empreinte, nom: texte(f.nom).slice(0, 80) });
    await planche.operation.valider();
  } catch (e) {
    await planche.operation.abandonner();
    throw e;
  }
  if (!r.portees.some(function (p) { return p.id === valeurs.portee; })) valeurs.portee = r.portees[0].id;
  return info(x.reglesChargees + r.portees.map(function (p) { return p.libelle; }).join(", "));
}

async function enregistrerModele() {
  var x = tx();
  var vide = function () { return { min: null, max: null, source: "", relu: false }; };
  var modele = {
    format: FORMAT_REGLES,
    portees: [{
      id: "portee-1",
      libelle: x.champs.portee + " 1",
      marge: 0,
      regles: {
        hauteurMarche: vide(), giron: vide(), blondel: { min: null, max: null, milieu: null, source: "", relu: false }, echappee: vide(), largeur: vide(), prolongementMainCourante: vide(),
        mainsCourantesDeuxCotes: { exige: null, source: "", relu: false }, nezContrastes: { exige: null, source: "", relu: false },
        contremarchesExtremes: { exige: null, source: "", relu: false }, bandeEveil: { exige: null, source: "", relu: false },
      },
    }],
  };
  if (await planche.fichiers.enregistrer(x.fichierModele, JSON.stringify(modele, null, 2) + "\n")) await info(x.modeleEnregistre);
}

var juger = FadiEscaliersCalcul.juger;
var pire = FadiEscaliersCalcul.pire;
var libelleEtat = function (e, relu) {
  var x = tx();
  if (!e) return x.nonEvaluable;
  return x[e] + (relu === false ? " · " + x.aVerifier : "");
};
var tonEtat = function (e) { return e === "dans" ? "ok" : e === "limite" ? "limite" : e === "hors" ? "alerte" : ""; };

function porteeChoisie(regles) {
  return regles.portees.filter(function (p) { return p.id === valeurs.portee; })[0] || regles.portees[0] || null;
}

var evaluer = FadiEscaliersCalcul.evaluer;

// ——————————————————————————————————————————————— Géométrie de l'escalier

/**
 * Marches d'un escalier : liste de { contour (points du plan), dessus (cote du dessus) }. La dernière hauteur arrive
 * sur le plancher haut : n hauteurs, n − 1 marches (le palier compte pour une marche).
 */
var marches = FadiEscaliersCalcul.marchesHistoriques;

/** Longueur au sol (encombrement en x et en y). */
function encombrement(l) {
  var xs = [];
  var ys = [];
  l.forEach(function (m) { m.contour.forEach(function (q) { xs.push(q[0]); ys.push(q[1]); }); });
  return { x: Math.max.apply(null, xs) - Math.min.apply(null, xs), y: Math.max.apply(null, ys) - Math.min.apply(null, ys) };
}

/** Prisme : contour au sol (z = z0) poussé de `hauteur`, groupé ; reconnaît le nouveau par ses identifiants. */
async function prisme(contour, origine, hauteur, nom) {
  var m0 = await planche.modele.lire();
  var avant = {};
  m0.faces.forEach(function (f) { avant[f.id] = true; });
  m0.aretes.forEach(function (e) { avant[e.id] = true; });
  var nouveau = function (x) { return !avant[x.id]; };
  await planche.modele.lignes(contour.map(function (a, i) {
    var b = contour[(i + 1) % contour.length];
    return [[origine[0] + a[0], origine[1] + a[1], origine[2]], [origine[0] + b[0], origine[1] + b[1], origine[2]]];
  }));
  var m = await planche.modele.lire();
  var face = m.faces.filter(nouveau)[0];
  if (!face) throw new Error(tx().nombresInvalides);
  var nz = 0;
  for (var j = 0; j < face.points.length; j++) {
    var p = face.points[j];
    var q = face.points[(j + 1) % face.points.length];
    nz += (p[0] - q[0]) * (p[1] + q[1]);
  }
  await planche.modele.pousser(face.id, nz < 0 ? -hauteur : hauteur);
  var m2 = await planche.modele.lire();
  var ids = m2.faces.filter(nouveau).map(function (f) { return f.id; }).concat(m2.aretes.filter(nouveau).map(function (e) { return e.id; }));
  return planche.modele.grouper(ids, nom);
}

/** Dessine l'escalier `p` à `origine` ; rend le groupe. Appelé dans une opération ouverte. */
async function dessiner(p, origine) {
  var x = tx();
  var l = marches(p);
  var groupes = [];
  for(var i=0;i<l.length;i++){
    var hauteur=p.epaisseur>0?p.epaisseur:l[i].dessus;
    var base=[origine[0],origine[1],origine[2]+l[i].dessus-hauteur];
    groupes.push(await prisme(l[i].contour,base,hauteur,x.nomEscalier+" "+(i+1)));
  }
  var g = await planche.modele.grouper(groupes, x.nomEscalier + " " + x.types[p.type].toLowerCase() + " " + p.n + " × " + (Math.round((p.H / p.n) * 1000) / 10) + " cm");
  if(p.design&&p.design.matiere){
    var mats=await planche.matieres.lire();
    if(!mats.some(function(m){return m.id===p.design.matiere;}))throw new Error(tr("Matière du dessin introuvable.","Drawing material not found."));
    await planche.matieres.appliquer([g],p.design.matiere);
  }
  await planche.donnees.ecrire(g,"escalier",{type:p.type,H:p.H,n:p.n,g:p.g,w:p.w,portee:p.portee,origine:origine,design:p.design});
  return g;
}

function lireParametres() {
  var x = tx();
  if(TYPES.indexOf(valeurs.type)<0&&TYPES_ETUDE.indexOf(valeurs.type)<0)return {erreur:x.nombresInvalides};
  var p={type:valeurs.type,H:lireNombre(valeurs.hauteur),n:lireNombre(valeurs.nombre),g:lireNombre(valeurs.giron),w:lireNombre(valeurs.largeur),portee:valeurs.portee};
  if(valeurs.modeHauteur==="cible"){
    var cible=lireNombre(valeurs.hauteurCible);
    if(!(cible>0))return {erreur:x.nombresInvalides};
    p.n=Math.round(p.H/cible);
  }
  p.etude=TYPES_ETUDE.indexOf(p.type)>=0;
  // Sens jamais complété : non déclaré, il reste vide et la pose native est refusée côté hôte.
  p.sens=valeurs.sens==="droite"||valeurs.sens==="gauche"?valeurs.sens:"";
  p.rangPalier=lireNombre(valeurs.rangPalier);
  p.profondeurPalier=lireNombre(valeurs.profondeurPalier);
  p.videCentral=lireNombre(valeurs.videCentral);
  p.epaisseur=lireNombre(valeurs.epaisseurMarche);
  p.design={};CLES_DESIGN.forEach(function(k){p.design[k]=valeurs[k];});
  if(valeurs.epaisseurMarche&&(!(p.epaisseur>0)||p.epaisseur>p.H/p.n))return {erreur:tr("Épaisseur de marche incompatible avec la hauteur de contremarche.","Tread thickness incompatible with riser height.")};
  if(valeurs.rangPalier&&p.type!=="droit"&&(!Number.isInteger(p.rangPalier)||p.rangPalier<2||p.rangPalier>p.n-(p.type==="balance"?4:2)))return {erreur:tr("Répartition des volées invalide.","Invalid flight split.")};
  if((valeurs.profondeurPalier&&!(p.profondeurPalier>0))||(valeurs.videCentral&&!(p.videCentral>=0)))return {erreur:x.nombresInvalides};
  // Études hélicoïdale et courbe : une rotation déclarée fixe le giron, comme dans le calcul affiché.
  if(TYPES_SIMULATION_PAQUET.indexOf(p.type)>=0&&lireNombre(valeurs.rotation)>0){
    var gironRotation=simulationEtudeRadiale(p.type,valeurs).giron;
    if(gironRotation>0)p.g=gironRotation;
  }
  if (![p.H, p.n, p.g, p.w].every(function (v) { return Number.isFinite(v) && v > 0; })) return { erreur: x.nombresInvalides };
  // Bornes du calcul des études (conception v2), distinctes de celles des escaliers générés.
  if (p.etude) return Number.isSafeInteger(p.n) && p.n >= 3 && p.n <= 150 ? p : { erreur: x.marchesEtude };
  if (p.n !== Math.floor(p.n) || p.n < 2 || p.n > MAX_MARCHES) return { erreur: x.tropDeMarches };
  if (p.type !== "droit" && p.n < 6) return { erreur: x.tropPeuPourType };
  return p;
}

/** Abscisse la plus grande de tout le dessin, contenu des groupes compris (lecture du modèle entier, protocole 1.1). */
async function xMax() {
  var m = await planche.modele.lire({ portee: "monde" });
  var v = -Infinity;
  m.faces.forEach(function (f) { f.points.forEach(function (q) { if (q[0] > v) v = q[0]; }); });
  m.aretes.forEach(function (e) { e.points.forEach(function (q) { if (q[0] > v) v = q[0]; }); });
  return v === -Infinity ? 0 : v;
}

// ——————————————————————————————————————————————— Placement gardé à la régénération

/** Garde le repère de l'escalier posé (avant tout déplacement) avec ses paramètres. */
async function garderRepere(g) {
  var d = await planche.donnees.lire(g, "escalier");
  var r = await repereDe(g);
  if (d && r) {
    d.repere = r;
    await planche.donnees.ecrire(g, "escalier", d);
  }
}

var moins = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };
var vect = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
var unit = function (a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : null; };

/**
 * Repère d'un escalier qui vient d'être posé : une face de son contenu (identifiée par son chemin d'occurrences et son
 * identifiant, qui ne changent pas quand le groupe est déplacé ou tourné) et trois de ses sommets, en coordonnées du dessin.
 */
async function repereDe(g) {
  var m = await planche.modele.lire({ portee: "monde" });
  var f = m.faces.filter(function (y) { return y.chemin[0] === g && y.points.length >= 3; })[0];
  if (!f) return null;
  // Trois sommets formant le plus grand triangle : jamais alignés.
  var best = null;
  for (var i = 0; i < f.points.length; i++) for (var j = i + 1; j < f.points.length; j++) for (var k = j + 1; k < f.points.length; k++) {
    var n = vect(moins(f.points[j], f.points[i]), moins(f.points[k], f.points[i]));
    var a = n[0] * n[0] + n[1] * n[1] + n[2] * n[2];
    if (!best || a > best.a) best = { a: a, k: [i, j, k] };
  }
  if (!best || best.a < 1e-12) return null;
  return { chemin: f.chemin.slice(1), face: f.id, indices: best.k, points: best.k.map(function (i) { return f.points[i]; }) };
}

var cadre = function (p) {
  var e1 = unit(moins(p[1], p[0]));
  var e3 = e1 && unit(vect(e1, moins(p[2], p[0])));
  return e1 && e3 ? [e1, vect(e3, e1), e3] : null;
};

/** Rotation et translation qui mènent le repère gardé à sa position actuelle ; `null` si l'escalier n'a pas bougé. */
async function deplacementDepuis(id, r) {
  if (!r || !Array.isArray(r.points) || !Array.isArray(r.indices)) return null;
  var m = await planche.modele.lire({ portee: "monde" });
  var chemin = [id].concat(r.chemin || []);
  var f = m.faces.filter(function (y) { return y.id === r.face && y.chemin.length === chemin.length && y.chemin.every(function (c, i) { return c === chemin[i]; }); })[0];
  if (!f) return null;
  var q = r.indices.map(function (i) { return f.points[i]; });
  if (q.some(function (v) { return !v; })) return null;
  var A = cadre(r.points);
  var B = cadre(q);
  if (!A || !B) return null;
  // R = B·Aᵀ (colonnes des cadres) ; t = q0 − R·p0.
  var R = [0, 1, 2].map(function (i) { return [0, 1, 2].map(function (j) { return B[0][i] * A[0][j] + B[1][i] * A[1][j] + B[2][i] * A[2][j]; }); });
  var Rp = [0, 1, 2].map(function (i) { return R[i][0] * r.points[0][0] + R[i][1] * r.points[0][1] + R[i][2] * r.points[0][2]; });
  var t = moins(q[0], Rp);
  var c = Math.max(-1, Math.min(1, (R[0][0] + R[1][1] + R[2][2] - 1) / 2));
  var angle = Math.acos(c);
  var axe = [0, 0, 1];
  if (angle > 1e-9) {
    var s = [R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]];
    var u = unit(s);
    if (u && Math.sin(angle) > 1e-6) axe = u;
    else {
      // Demi-tour : l'axe est la colonne la plus forte de (R + I) / 2.
      var M = [0, 1, 2].map(function (i) { return [0, 1, 2].map(function (j) { return (R[i][j] + (i === j ? 1 : 0)) / 2; }); });
      var col = [0, 1, 2].map(function (j) { return [M[0][j], M[1][j], M[2][j]]; }).sort(function (a, b) { return (b[0] * b[0] + b[1] * b[1] + b[2] * b[2]) - (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); })[0];
      axe = unit(col) || [0, 0, 1];
    }
  }
  if (angle < 1e-9 && Math.abs(t[0]) + Math.abs(t[1]) + Math.abs(t[2]) < 1e-9) return null;
  return { axe: axe, degres: (angle * 180) / Math.PI, t: t };
}

async function generer() {
  var x = tx();
  var p = lireParametres();
  if (p.erreur) return alerte(p.erreur);
  if(p.etude)return alerte(tr("Utilisez la pose native de cette typologie.","Use native placement for this stair type."));
  var origine = [(await xMax()) + 2, 0, 0];
  await planche.operation.ouvrir(x.opGenerer);
  var g;
  try {
    g = await dessiner(p, origine);
    await garderRepere(g);
    await planche.operation.valider();
  } catch (e) {
    await planche.operation.abandonner();
    throw e;
  }
  var sep = (await planche.unites.lire()).separateur;
  await planche.selection.definir([g]).catch(function () {});
  return info(x.genere + x.marches(p.n, cm(p.H / p.n, sep), cm(p.g, sep), cm((2 * p.H) / p.n + p.g, sep)));
}

// ——————————————————————————————————————————————— Escalier sélectionné

async function escalierChoisi() {
  var sel = await planche.selection.lire();
  var m = await planche.modele.lire();
  var objets = m.objets.filter(function (o) { return sel.indexOf(o.id) >= 0; });
  if (sel.length !== 1 || objets.length !== 1) return { erreur: tx().choisirEscalier };
  var d = await planche.donnees.lire(objets[0].id, "escalier");
  if (!d || TYPES.indexOf(d.type) < 0) return { erreur: tx().pasUnEscalier };
  return { id: objets[0].id, nom: objets[0].nom, p: d, v2: await planche.donnees.lire(objets[0].id, "escalier-v2") };
}

async function regenerer() {
  var x = tx();
  var e = await escalierChoisi();
  if (e.erreur) return alerte(e.erreur);
  var p = lireParametres();
  if (p.erreur) return alerte(p.erreur);
  if(p.etude)return alerte(tr("La réouverture native est requise.","Native reopening is required."));
  // Le service 1.7 ne sait pas remplacer le contenu en gardant l'identité native.
  if (e.v2) {
    var certificat = e.v2.etatGeometrie;
    var actuel = e.v2.format === "fadi-escalier/2" && certificat ? await lireEmpreinte(e.id).catch(function () { return null; }) : null;
    return alerte(actuel && actuel === certificat.empreinte ? textesV2().miseAJour : textesV2().geometrie);
  }
  var origine = Array.isArray(e.p.origine) && e.p.origine.length === 3 ? e.p.origine : [(await xMax()) + 2, 0, 0];
  var acces = await planche.donnees.lire(e.id, "accessibilite");
  await planche.operation.ouvrir(x.opRegenerer);
  var g;
  try {
    // L'escalier déplacé ou tourné avec les outils de la Planche garde sa place : même rotation, même translation.
    var bouge = await deplacementDepuis(e.id, e.p.repere);
    await planche.modele.effacer([e.id]);
    g = await dessiner(p, origine);
    await garderRepere(g);
    if (bouge) {
      if (bouge.degres > 1e-9) await planche.modele.tourner([g], [0, 0, 0], bouge.axe, bouge.degres);
      await planche.modele.deplacer([g], bouge.t);
    }
    if (acces) await planche.donnees.ecrire(g, "accessibilite", acces);
    await planche.operation.valider();
  } catch (err) {
    await planche.operation.abandonner();
    throw err;
  }
  await planche.selection.definir([g]).catch(function () {});
  var sep = (await planche.unites.lire()).separateur;
  return info(x.regenere + x.marches(p.n, cm(p.H / p.n, sep), cm(p.g, sep), cm((2 * p.H) / p.n + p.g, sep)));
}

/** Reprend dans le formulaire les paramètres de l'escalier sélectionné. */
function reprendre(p) {
  valeurs.type = p.type;
  valeurs.hauteur = String(p.H);
  valeurs.nombre = String(p.n);
  valeurs.giron = String(p.g);
  valeurs.largeur = String(p.w);
  if(p.portee)valeurs.portee=p.portee;
  CLES_DESIGN.forEach(function(k){valeurs[k]=p.design&&typeof p.design[k]==="string"?p.design[k]:DESIGN_INITIAL[k];});
  valeurs.modeHauteur="fixe";
}

// ——————————————————————————————————————————————— Solutions dans la règle

function lireTremie() {
  var m = texte(valeurs.tremie).split(/[×x*]/i);
  if (m.length !== 2) return null;
  var l = lireNombre(m[0]);
  var w = lireNombre(m[1]);
  return l > 0 && w > 0 ? { l: l, w: w } : null;
}

/**
 * Solutions droites pour la hauteur et la trémie : pour chaque nombre de hauteurs n dont la hauteur de marche entre dans
 * la règle de la portée, giron = milieu du module de Blondel − 2h, échappée mesurée à l'aplomb du bord de la trémie sur
 * la ligne des nez : L × h / g − épaisseur du plancher haut. Classées par écart au milieu du module, hors règle à la fin.
 */
function solutions(H, tremie, e, portee) {
  var r = portee.regles;
  var hm = r.hauteurMarche;
  var milieu = r.blondel && r.blondel.milieu !== null ? r.blondel.milieu : null;
  if (!hm || milieu === null) return null;
  var hmin = hm.min !== null ? hm.min : null;
  var hmax = hm.max !== null ? hm.max : null;
  // Une marge d'un cran de part et d'autre montre aussi les solutions voisines, hors règle.
  var nmin = Math.max(2, hmax !== null ? Math.ceil(H / hmax - EPS) - 1 : 2);
  var nmax = Math.min(MAX_MARCHES, hmin !== null ? Math.floor(H / hmin + EPS) + 1 : nmin + 6);
  var l = [];
  for (var n = nmin; n <= nmax; n++) {
    var h = H / n;
    var g = Math.round((milieu - 2 * h) * 1000) / 1000;
    if (!(g > 0)) continue;
    var echappee = (tremie.l * h) / g - e;
    var ev = evaluer({ h: h, g: g, largeur: tremie.w, echappee: echappee }, portee);
    l.push({ n: n, h: h, g: g, blondel: 2 * h + g, echappee: echappee, etat: ev.etat, relu: ev.relu });
  }
  var rang = function (e) { return e === "dans" ? 0 : e === "limite" ? 1 : e === "hors" ? 2 : 3; };
  l.sort(function (a, b) { return rang(a.etat) - rang(b.etat) || Math.abs(a.blondel - milieu) - Math.abs(b.blondel - milieu) || a.n - b.n; });
  return l;
}

async function genererSolution(id) {
  var x = tx();
  var regles = await reglesGardees();
  var portee = porteeChoisie(regles);
  if (!portee) return alerte(x.chargerDabord);
  var tremie = lireTremie();
  if (!tremie) return alerte(x.tremieInvalide);
  var H = lireNombre(valeurs.hauteur);
  var e = lireNombre(valeurs.epaisseur);
  var l = solutions(H, tremie, e >= 0 ? e : 0, portee) || [];
  var s = l.filter(function (y) { return "n" + y.n === id; })[0];
  if (!s) return alerte(x.choisirLigne);
  valeurs.type = "droit";
  valeurs.modeHauteur="fixe";
  valeurs.nombre = String(s.n);
  valeurs.giron = String(s.g);
  valeurs.largeur = String(tremie.w);
  return generer();
}

// ——————————————————————————————————————————————— Accessibilité

async function declarerAccessibilite() {
  var x = tx();
  var e = await escalierChoisi();
  if (e.erreur) return alerte(e.erreur);
  var a = (await planche.donnees.lire(e.id, "accessibilite")) || {};
  var c = x.criteres;
  var r = await planche.saisie.demander(x.titreAccessibilite, [
    { id: "mainsCourantesDeuxCotes", libelle: c.mainsCourantesDeuxCotes, genre: "case", valeur: a.mainsCourantesDeuxCotes === true },
    { id: "prolongementMainCourante", libelle: x.prolongementDeclare, genre: "nombre", valeur: typeof a.prolongementMainCourante === "number" ? a.prolongementMainCourante : 0, min: 0, max: 5, unite: "m" },
    { id: "nezContrastes", libelle: c.nezContrastes, genre: "case", valeur: a.nezContrastes === true },
    { id: "contremarchesExtremes", libelle: c.contremarchesExtremes, genre: "case", valeur: a.contremarchesExtremes === true },
    { id: "bandeEveil", libelle: c.bandeEveil, genre: "case", valeur: a.bandeEveil === true },
  ]);
  if (!r) return;
  await planche.donnees.ecrire(e.id, "accessibilite", { mainsCourantesDeuxCotes: r.mainsCourantesDeuxCotes === true, prolongementMainCourante: r.prolongementMainCourante, nezContrastes: r.nezContrastes === true, contremarchesExtremes: r.contremarchesExtremes === true, bandeEveil: r.bandeEveil === true });
  return info(x.accessibiliteEnregistree);
}

// ——————————————————————————————————————————————— États des onglets

var CLES_DESIGN=["matiere","materiau","revetement","construction","usage","fonction","exposition","depart","arrivee","afficherDalles","modeHauteur","hauteurCible","sens","rangPalier","profondeurPalier","videCentral","rayon","rotation","foulee","epaisseurMarche","longueurDisponible","largeurDisponible","ouverture","echappeeCible","epaisseur","gardeCote","gardeHauteur","implantationX","implantationY","implantationAngle","inverserTrajet"];
var DESIGN_INITIAL={};CLES_DESIGN.forEach(function(k){DESIGN_INITIAL[k]=valeurs[k];});
function tr(fr,en){return langue==="en"?en:fr;}
function choixDesign(id,fr,en,options){
  return {id:id,libelle:tr(fr,en),valeur:valeurs[id],choix:options.map(function(o){return {valeur:o[0],libelle:tr(o[1],o[2])};})};
}
function champDesign(id,fr,en){return {id:id,libelle:tr(fr,en),valeur:valeurs[id]};}
async function champsGenerer(regles) {
  var x = tx();
  var c = x.champs;
  var mats=await planche.matieres.lire().catch(function(){return [];});
  var niv=await planche.niveaux.lire().catch(function(){return {niveaux:[]};});
  var vide={valeur:"",libelle:tr("Non renseigné","Not specified")};
  var niveaux=[vide].concat(niv.niveaux.map(function(n){return {valeur:n.id,libelle:n.nom};}));
  return [
    { id: "type", libelle: c.type, valeur: valeurs.type, choix: TYPES.map(function (t) { return { valeur: t, libelle: x.types[t] }; }).concat([{valeur:"helicoidal",libelle:tr("Hélicoïdal","Helical")},{valeur:"courbe",libelle:tr("Courbe","Curved")},{valeur:"divergent",libelle:tr("Double volée divergente","Bifurcating")}]) },
    { id: "hauteur", libelle: c.hauteur, valeur: valeurs.hauteur },
    { id: "nombre", libelle: c.nombre, valeur: valeurs.nombre },
    { id: "giron", libelle: c.giron, valeur: valeurs.giron },
    { id: "largeur", libelle: c.largeur, valeur: valeurs.largeur },
    choixDesign("materiau","Famille de matière","Material family",[["","Non renseignée","Not specified"],["beton","Béton armé","Reinforced concrete"],["bois","Bois","Timber"],["acier","Acier","Steel"],["pierre","Pierre","Stone"],["verre","Verre","Glass"],["mixte","Mixte","Mixed"],["autre","Autre","Other"]]),
    {id:"matiere",libelle:tr("Matière native (apparence)","Native drawing material (appearance)"),valeur:valeurs.matiere,choix:[vide].concat(mats.map(function(m){return {valeur:m.id,libelle:m.nom};}))},
    choixDesign("revetement","Revêtement (déclaré)","Finish (declared)",[["","Non renseigné","Not specified"],["bois","Bois","Timber"],["pierre","Pierre naturelle","Natural stone"],["marbre","Marbre","Marble"],["carrelage","Carrelage","Tile"],["metal","Métal","Metal"],["apparent","Apparent / aucun","Exposed / none"]]),
    choixDesign("construction","Mode constructif (déclaré)","Construction type (declared)",[["","Non renseigné","Not specified"],["paillasse","Paillasse","Waist slab"],["plaques","Marches en plaques","Tread plates"],["limon-central","Limon central","Central stringer"],["limons","Limons latéraux","Side stringers"],["console","Console","Cantilever"]]),
    champDesign("epaisseurMarche","Épaisseur de marche (m)","Tread thickness (m)"),
    choixDesign("usage","Destination du bâtiment","Building use",[["","Non renseignée","Not specified"],["habitation","Habitation","Residential"],["bureaux","Bureaux","Offices"],["enseignement","Enseignement / formation","Education / training"],["commerce-hotellerie","Commerce / hôtellerie","Retail / hospitality"],["sante","Santé","Healthcare"],["industrie","Industrie","Industrial"],["mixte","Mixte","Mixed"],["autre","Autre","Other"]]),
    choixDesign("fonction","Fonction de l’escalier","Stair function",[["","Non renseignée","Not specified"],["principal","Principal","Main"],["secondaire","Secondaire","Secondary"],["secours","Secours","Emergency"],["service","Service","Service"],["privatif","Privatif","Private"],["monumental","Monumental","Monumental"]]),
    choixDesign("exposition","Exposition","Exposure",[["","Non renseignée","Not specified"],["interieur","Intérieur","Interior"],["exterieur-abrite","Extérieur abrité","Sheltered exterior"],["exterieur-expose","Extérieur exposé","Exposed exterior"]]),
    {id:"depart",libelle:tr("Niveau de départ","Start level"),valeur:valeurs.depart,choix:niveaux},
    {id:"arrivee",libelle:tr("Niveau d’arrivée","Arrival level"),valeur:valeurs.arrivee,choix:niveaux},
    choixDesign("modeHauteur","Méthode de calcul","Rise calculation",[["fixe","Nombre fixe","Fixed count"],["cible","Hauteur cible","Target rise"]]),
    champDesign("hauteurCible","Hauteur cible (m)","Target rise (m)"),
    choixDesign("sens","Sens de montée","Direction",[["","Non renseigné","Not specified"],["gauche","Gauche / antihoraire","Left / anticlockwise"],["droite","Droite / horaire","Right / clockwise"]]),
    champDesign("rangPalier","Contremarches jusqu’au palier","Risers to landing"),
    champDesign("profondeurPalier","Profondeur de palier (m)","Landing depth (m)"),
    champDesign("videCentral","Vide central (m)","Flight gap (m)"),
    champDesign("rayon","Rayon intérieur (m)","Inner radius (m)"),
    champDesign("rotation","Rotation totale (°)","Total rotation (°)"),
    champDesign("foulee","Distance de foulée depuis le bord intérieur (m)","Walking-line offset (m)"),
    ...(valeurs.type === "courbe" ? [choixDesign("inverserTrajet","Inverser le tracé sélectionné","Reverse selected path",[["non","Non","No"],["oui","Oui","Yes"]])] : []),
    ...(["palier", "l", "u", "balance", "helicoidal"].indexOf(valeurs.type) >= 0 ? [
      champDesign("implantationX","Origine de pose X (m)","Placement origin X (m)"),
      champDesign("implantationY","Origine de pose Y (m)","Placement origin Y (m)"),
      champDesign("implantationAngle","Orientation de pose (°)","Placement angle (°)"),
    ] : []),
    choixDesign("gardeCote","Rive de garde-corps (axe indicatif)","Guard side (indicative axis)",[["","Non renseignée","Not specified"],["gauche","Gauche","Left"],["droite","Droite","Right"],["deux","Deux côtés","Both sides"]]),
    champDesign("gardeHauteur","Hauteur de garde-corps (m)","Guard height (m)"),
    champDesign("longueurDisponible","Longueur disponible (m)","Available length (m)"),
    champDesign("largeurDisponible","Largeur disponible (m)","Available width (m)"),
    champDesign("ouverture","Ouverture depuis le haut (m)","Opening from top (m)"),
    champDesign("epaisseur","Épaisseur du plancher haut (m)","Upper slab thickness (m)"),
    champDesign("echappeeCible","Échappée cible (m)","Target headroom (m)"),
    champPortee(regles),
  ];
}
function champPortee(regles) {
  var x = tx();
  var choix = regles.portees.map(function (p) { return { valeur: p.id, libelle: p.libelle }; });
  if (!choix.length) choix = [{ valeur: "", libelle: x.aucunePortee }];
  var p = porteeChoisie(regles);
  return { id: "portee", libelle: x.champs.portee, valeur: p ? p.id : "", choix: choix };
}
var ligneRegles = function (regles) { var x = tx(); return regles.portees.length ? x.regles(regles.portees.length, regles.fichier) : x.sansRegles; };

async function etatGenerer(sep, regles) {
  var x = tx();
  var p = lireParametres();
  var resultats = [];
  var encart = ligneRegles(regles);
  if (p.erreur) encart = p.erreur;
  else {
    var h = p.H / p.n;
    var enc = p.etude?null:encombrement(marches(p));
    resultats.push({ libelle: x.resume, valeur: x.marches(p.n, cm(h, sep), cm(p.g, sep), cm(2 * h + p.g, sep)) });
    if(enc)resultats.push({ libelle: x.longueur, valeur: fixe(enc.x, 2, sep) + " × " + fixe(enc.y, 2, sep) + " m" });
    if(!p.etude){var ev = evaluer({ h: h, g: p.g, largeur: p.w, echappee: null }, porteeChoisie(regles));
    resultats.push({ libelle: x.resultat, valeur: libelleEtat(ev.etat, ev.relu), ton: tonEtat(ev.etat) });}
    else resultats.push({libelle:x.resultat,valeur:tr("Contrôle réglementaire de l’étude non évalué.","Study regulatory check not assessed.")});
  }
  return { formulaire: await champsGenerer(regles), resultats: resultats, encart: encart, simulation: TYPES_SIMULATION_PAQUET.indexOf(valeurs.type)>=0 ? simulationEtudeRadiale(valeurs.type, valeurs) : p.erreur ? null : p.etude?{type:p.type,hauteur:p.H,nombre:p.n,giron:p.g,largeur:p.w}:simulationV2(p) };
}

// Simulation hors ligne des études hélicoïdale et courbe sur rayon : même lecture des champs et
// mêmes contrôles que la simulation de l’hôte (conception v2), marches de la librairie commune.
// La courbe sur tracé et le divergent restent calculés par l’hôte.
var TYPES_SIMULATION_PAQUET=["helicoidal","courbe"];
function nombreSimulation(d,k,defaut,min,max){
  var s=d[k];var v=s&&s.trim()?Number(s.replace(",",".")):NaN;
  return Number.isFinite(v)&&v>=min&&v<=max?v:defaut;
}
function simulationEtudeRadiale(type,valeursFormulaire){
  var d={};
  Object.keys(valeursFormulaire||{}).forEach(function(k){var x=valeursFormulaire[k];if(k.length<=40&&typeof x==="string"&&x.length<=120)d[k]=x;});
  var n=function(k){return nombreSimulation(d,k,NaN,0,1e4);};
  var H=n("hauteur"),N=n("nombre"),w=n("largeur");
  var r=nombreSimulation(d,"rayon",type==="helicoidal"?0.35:1.5,0.01,100);
  var offset=nombreSimulation(d,"foulee",w/2,0.001,w);
  var angle=n("rotation");
  var g=angle>0?(r+offset)*angle*Math.PI/180/(N-1):n("giron");
  var epaisseur=nombreSimulation(d,"epaisseurMarche",NaN,0.001,1);
  var garde=d.gardeCote==="gauche"||d.gardeCote==="droite"||d.gardeCote==="deux";
  var refus=function(erreur){return {erreur:erreur,source:"paquet"};};
  var dimension=function(v){return Number.isFinite(v)&&v>1e-6&&v<=1e4;};
  if(![H,g,w,epaisseur].every(dimension))return refus("dimensions");
  if(!(Number.isSafeInteger(N)&&N>=3&&N<=150))return refus("hauteurs");
  var h=H/N;
  if(h<=1e-6||epaisseur>h)return refus("dimensions");
  if(garde&&!dimension(nombreSimulation(d,"gardeHauteur",NaN,0.001,100)))return refus("garde-corps");
  var entree={type:type,n:N,H:H,g:g,w:w,epaisseur:epaisseur,rayonInterieur:r,sens:d.sens==="droite"?"droite":"gauche",foulee:offset};
  if(type==="helicoidal")entree.degagementEntreTours=nombreSimulation(d,"echappeeCible",NaN,0.01,20);
  var calc=FadiEscaliersCalcul.marchesRadiales(entree);
  if(!calc.ok)return refus(calc.erreur);
  var marchesEtude=calc.marches.map(function(m,i){return {contour:m.contour,dessus:m.dessus,role:"marche",volee:"principale",rang:i+1};});
  var aire=function(m){return Math.abs(m.contour.reduce(function(a,q,i){var b=m.contour[(i+1)%m.contour.length];return a+q[0]*b[1]-q[1]*b[0];},0))/2;};
  var surfaceM2=marchesEtude.reduce(function(a,m){return a+aire(m);},0);
  // Coupe développée le long de la foulée, découpée en traits de 150 points comme côté hôte.
  var profil=[[0,0]],abscisse=0;
  marchesEtude.forEach(function(m){profil.push([abscisse,m.dessus],[abscisse+g,m.dessus]);abscisse+=g;});
  profil.push([abscisse,H]);
  var coupe=[];
  for(var i=0;i<profil.length-1;i+=149)coupe.push(profil.slice(i,i+150));
  return {type:type,unite:"m",hauteur:H,nombre:N,giron:g,largeur:w,marches:marchesEtude,surfaceM2:surfaceM2,volumeM3:surfaceM2*epaisseur,
    coupe:coupe,coupeDeveloppee:true,voleesProfil:1,
    detail:marchesEtude.length?[marchesEtude[0].contour.concat([marchesEtude[0].contour[0]])]:[],
    tableau:marchesEtude.map(function(m){return {rang:m.rang,altitude:m.dessus,surface:aire(m)};}),
    source:"paquet"};
}

async function etatSolutions(sep, regles) {
  var x = tx();
  var c = x.champs;
  var formulaire = [
    { id: "hauteur", libelle: c.hauteur, valeur: valeurs.hauteur },
    { id: "tremie", libelle: c.tremie, valeur: valeurs.tremie },
    { id: "epaisseur", libelle: c.epaisseur, valeur: valeurs.epaisseur },
    champPortee(regles),
  ];
  var portee = porteeChoisie(regles);
  var tremie = lireTremie();
  var H = lireNombre(valeurs.hauteur);
  var e = lireNombre(valeurs.epaisseur);
  if (!portee) return { formulaire: formulaire, vide: x.chargerDabord, colonnes: x.colSolutions, encart: x.sansRegles };
  if (!tremie || !(H > 0) || !(e >= 0)) return { formulaire: formulaire, vide: !tremie ? x.tremieInvalide : x.nombresInvalides, colonnes: x.colSolutions };
  var l = solutions(H, tremie, e, portee);
  if (!l) return { formulaire: formulaire, vide: x.criteres.hauteurMarche + " / " + x.criteres.blondel + " : " + x.nonEvaluable, colonnes: x.colSolutions, encart: ligneRegles(regles) };
  var lignes = l.map(function (s) {
    return { genre: s.etat === "hors" ? "hors" : "ligne", id: "n" + s.n, choisi: choisie === "n" + s.n, ton: tonEtat(s.etat), cellules: [String(s.n), cm(s.h, sep), cm(s.g, sep), cm(s.blondel, sep), fixe(s.echappee, 2, sep) + " m", libelleEtat(s.etat, s.relu)] };
  });
  return { formulaire: formulaire, colonnes: x.colSolutions, lignes: lignes, encart: blondelTexte(portee, sep) };
}
function blondelTexte(portee, sep) {
  var x = tx();
  var b = portee.regles.blondel;
  var t = b ? "Blondel " + (b.min !== null ? fixe(b.min, 2, sep) : "–") + (langue === "en" ? " to " : " à ") + (b.max !== null ? fixe(b.max, 2, sep) : "–") + " m" + (b.milieu !== null ? (langue === "en" ? ", middle " : ", milieu ") + fixe(b.milieu, 2, sep) + " m" : "") + ". " : "";
  return t + (langue === "en" ? "Each rule cites its source, « to check » until the text has been reread." : "Chaque règle cite sa source, « à vérifier » tant que le texte n'a pas été relu.");
}

/** Lignes de critères (Vérifier) : valeur, état, source. */
function lignesCriteres(ev, sep) {
  var x = tx();
  return ev.criteres.map(function (c) {
    var v = typeof c.valeur === "number" && isFinite(c.valeur) ? (c.cle === "blondel" || c.cle === "hauteurMarche" || c.cle === "giron" ? cm(c.valeur, sep) + " cm" : fixe(c.valeur, 2, sep) + " m") : "–";
    var etat = c.etat ? (c.etat === "hors" ? x.nonConforme : c.etat === "limite" ? x.limite : x.conforme) + (c.regle.relu ? "" : " · " + x.aVerifier) : x.nonEvaluable;
    return { genre: c.etat === "hors" ? "hors" : "ligne", ton: tonEtat(c.etat), cellules: [x.criteres[c.cle], v, etat, c.regle ? c.regle.source : "–"] };
  });
}

async function etatVerifier(sep, regles) {
  var x = tx();
  var c = x.champs;
  var e = await escalierChoisi();
  var resultats = [];
  // Un escalier généré sélectionné prête ses valeurs aux champs vides.
  if (!e.erreur) {
    var h0 = e.p.H / e.p.n;
    if (!texte(valeurs.vh).trim()) valeurs.vh = fixe(h0, 3, sep);
    if (!texte(valeurs.vg).trim()) valeurs.vg = fixe(e.p.g, 3, sep);
    if (!texte(valeurs.vl).trim()) valeurs.vl = fixe(e.p.w, 3, sep);
    resultats.push({ libelle: x.resume, valeur: e.nom });
  }
  var formulaire = [
    { id: "vh", libelle: c.vh, valeur: valeurs.vh },
    { id: "vg", libelle: c.vg, valeur: valeurs.vg },
    { id: "vl", libelle: c.vl, valeur: valeurs.vl },
    { id: "ve", libelle: c.ve, valeur: valeurs.ve },
    champPortee(regles),
  ];
  var nb = function (s) { var v = lireNombre(s); return v > 0 ? v : null; };
  var esc = { h: nb(valeurs.vh), g: nb(valeurs.vg), largeur: nb(valeurs.vl), echappee: nb(valeurs.ve) };
  if (esc.h === null && esc.g === null && esc.largeur === null && esc.echappee === null) return { formulaire: formulaire, resultats: resultats, vide: x.pasDeValeur, colonnes: x.colVerifier, encart: ligneRegles(regles) };
  var portee = porteeChoisie(regles);
  var ev = evaluer(esc, portee);
  resultats.push({ libelle: x.resultat, valeur: ev.etat ? (ev.etat === "hors" ? x.nonConforme : ev.etat === "limite" ? x.limite : x.conforme) + (ev.relu ? "" : " · " + x.aVerifier) : x.nonEvaluable, ton: tonEtat(ev.etat) });
  return { formulaire: formulaire, resultats: resultats, colonnes: x.colVerifier, lignes: portee ? lignesCriteres(ev, sep) : [], encart: ligneRegles(regles) };
}

async function etatAccessibilite(sep, regles) {
  var x = tx();
  var e = await escalierChoisi();
  var formulaire = [champPortee(regles)];
  if (e.erreur) return { formulaire: formulaire, vide: e.erreur, colonnes: x.colAccessibilite, encart: ligneRegles(regles) };
  var a = await planche.donnees.lire(e.id, "accessibilite");
  var portee = porteeChoisie(regles);
  var r = portee ? portee.regles : {};
  var lignes = [];
  var etats = [];
  var relu = true;
  EXIGENCES.concat(["prolongementMainCourante"]).forEach(function (k) {
    var regle = r[k] || null;
    var declare = a ? a[k] : undefined;
    var etat = null;
    var affiche = "–";
    if (k === "prolongementMainCourante") {
      if (typeof declare === "number") affiche = fixe(declare, 2, sep) + " m";
      etat = a ? juger(typeof declare === "number" ? declare : 0, regle, portee ? portee.marge : 0) : null;
    } else {
      if (typeof declare === "boolean") affiche = declare ? x.oui : x.non;
      if (regle && a) etat = !regle.exige || declare === true ? "dans" : "hors";
    }
    if (etat) { etats.push(etat); if (!regle.relu) relu = false; }
    lignes.push({ genre: etat === "hors" ? "hors" : "ligne", ton: tonEtat(etat), cellules: [x.criteres[k], affiche, etat ? (etat === "hors" ? x.nonConforme : etat === "limite" ? x.limite : x.conforme) + (regle.relu ? "" : " · " + x.aVerifier) : x.nonEvaluable, regle ? regle.source : "–"] });
  });
  var ens = pire(etats);
  return {
    formulaire: formulaire,
    resultats: [{ libelle: x.resume, valeur: e.nom }, { libelle: x.resultat, valeur: ens ? (ens === "hors" ? x.nonConforme : x.conforme) + (relu ? "" : " · " + x.aVerifier) : x.nonEvaluable, ton: tonEtat(ens) }],
    colonnes: x.colAccessibilite,
    lignes: lignes,
    encart: ligneRegles(regles),
  };
}

async function etatRouvrir(sep, regles) {
  var x = tx();
  var e = await escalierChoisi();
  if (e.erreur) return { formulaire: [], vide: e.erreur, colonnes: [] };
  if (choisie !== e.id) {
    // Nouvel escalier sélectionné : ses paramètres reviennent dans le formulaire.
    reprendre(e.p);
    choisie = e.id;
  }
  var r = await etatGenerer(sep, regles);
  r.resultats.unshift({ libelle: x.resume, valeur: e.nom });
  var l = textesV2();
  if (e.v2 && e.v2.format === "fadi-escalier/2") {
    var courant = await lireEmpreinte(e.id).catch(function () { return null; });
    var intact = !!(courant && e.v2.etatGeometrie && courant === e.v2.etatGeometrie.empreinte);
    r.carteBim = { titre: l.carte, description: e.v2.id + " · " + (intact ? l.intact : l.geometrie), commandes: [] };
  }
  return r;
}

// ——————————————————————————— Simulation de carte et relecture V2 défensive
var textesV2 = function () {
  return langue === "en" ? {
    geometrie: "Stair geometry changed or could not be checked. Nothing was replaced.",
    miseAJour: "Replacement must preserve the native object identity. This action is unavailable.",
    carte: "BIM Stair object", intact: "Geometry matches the saved stair.",
  } : {
    geometrie: "Géométrie de l’escalier modifiée ou non vérifiable. Rien n’a été remplacé.",
    miseAJour: "Le remplacement doit garder l’identité native de l’objet. Cette action est indisponible.",
    carte: "Objet Escalier BIM", intact: "Géométrie conforme à l’escalier enregistré.",
  };
};

/** Simulation SI dérivée des mêmes polygones que le dessin ; pas de coupe développée inventée. */
function simulationV2(p) {
  var l = marches(p);
  var s = {
    unite: "m", type:p.type, marches: l, encombrement: encombrement(l),
    hauteur: p.H, giron: p.g, largeur: p.w, nombre: p.n,
  };
  if (p.type === "droit") {
    var profil = [[0, 0]];
    for (var i = 0; i < l.length; i++) profil.push([i * p.g, l[i].dessus], [(i + 1) * p.g, l[i].dessus]);
    s.coupe = [profil];
  }
  var aire=function(m){return Math.abs(m.contour.reduce(function(a,q,i){var b=m.contour[(i+1)%m.contour.length];return a+q[0]*b[1]-q[1]*b[0];},0))/2;};
  s.surfaceM2=l.reduce(function(a,m){return a+aire(m);},0);
  s.volumeM3=l.reduce(function(a,m){return a+aire(m)*(p.epaisseur>0?p.epaisseur:m.dessus);},0);
  s.detail=l.length?[l[0].contour.concat([l[0].contour[0]])]:[];
  s.tableau=l.map(function(m,i){return {rang:i+1,altitude:m.dessus,surface:aire(m)};});
  s.tableau.push({rang:p.n,altitude:p.H,surface:null});
  s.indicateurs=[
    {libelle:tr("Hauteur de marche","Riser height"),valeur:cm(p.H/p.n,",")+" cm"},
    {libelle:tr("Giron","Going"),valeur:cm(p.g,",")+" cm"},
    {libelle:tr("Pente","Pitch"),valeur:fixe(Math.atan2(p.H/p.n,p.g)*180/Math.PI,1,",")+"°"},
    {libelle:tr("Surface horizontale nominale","Nominal horizontal area"),valeur:fixe(s.surfaceM2,3,",")+" m²"},
    {libelle:tr("Volume géométrique nominal","Nominal geometric volume"),valeur:fixe(s.volumeM3,3,",")+" m³"}
  ];
  var lx=lireNombre(p.design.longueurDisponible),ly=lireNombre(p.design.largeurDisponible);
  if(lx>0||ly>0)s.indicateurs.push({libelle:tr("Emprise disponible","Available envelope"),valeur:(lx>0&&s.encombrement.x>lx||ly>0&&s.encombrement.y>ly)?tr("Dépassement","Exceeds envelope"):tr("Dans l’enveloppe déclarée","Within declared envelope")});
  var o=lireNombre(p.design.ouverture),e=lireNombre(p.design.epaisseur),c=lireNombre(p.design.echappeeCible);
  if(p.type==="droit"&&o>0&&e>=0&&o<=(p.n-1)*p.g){
    var libre=o*(p.H/p.n)/p.g-e;
    s.indicateurs.push({libelle:tr("Échappée au bord de dalle (ligne de pente)","Headroom at slab edge (pitch line)"),valeur:fixe(libre,3,",")+" m"+(c>0?(libre>=c?tr(" · objectif atteint"," · target met"):tr(" · objectif non atteint"," · target not met")):"")});
  }
  return s;
}
async function exporterConception(csv){
  var p=lireParametres();if(p.erreur)return alerte(p.erreur);
  if(p.etude&&csv)return alerte(tr("Export CSV des études non disponible.","Study CSV export not available."));
  var s=p.etude?null:simulationV2(p);
  if(csv){
    var lignes=["rang,altitude_m,surface_m2"].concat(s.tableau.map(function(q){return [q.rang,q.altitude,q.surface===null?"":q.surface].join(",");}));
    return planche.fichiers.enregistrer("escalier-marches.csv",lignes.join("\n")+"\n");
  }
  var parametres={};["type","hauteur","nombre","giron","largeur","portee"].concat(CLES_DESIGN).forEach(function(k){parametres[k]=valeurs[k];});
  return planche.fichiers.enregistrer("escalier-conception.json",JSON.stringify({format:"fadi-escalier-conception/1",unite:"m",parametres:parametres,resultats:s},null,2)+"\n");
}
async function importerConception(){
  var f=await planche.fichiers.ouvrir([".json"]);
  if(!f)return;
  var d;try{d=JSON.parse(f.texte);}catch(e){return alerte(tr("JSON invalide.","Invalid JSON."));}
  if(!d||d.format!=="fadi-escalier-conception/1"||d.unite!=="m"||!d.parametres||typeof d.parametres!=="object")return alerte(tr("Format de conception incompatible.","Unsupported design format."));
  var precedent=Object.assign({},valeurs),cles=["type","hauteur","nombre","giron","largeur","portee"].concat(CLES_DESIGN);
  if(!Object.keys(d.parametres).every(function(k){return cles.indexOf(k)>=0&&typeof d.parametres[k]==="string"&&d.parametres[k].length<=120;}))return alerte(tr("Paramètres invalides.","Invalid parameters."));
  cles.forEach(function(k){if(Object.hasOwn(d.parametres,k))valeurs[k]=d.parametres[k];});
  if(lireParametres().erreur){valeurs=precedent;return alerte(tr("Dimensions du fichier invalides.","Invalid imported dimensions."));}
}
async function lireEmpreinte(id) {
  var o = (await planche.objets.lire()).objets.find(function (x) { return x.chemin.length === 1 && x.id === id; });
  if (!o || o.masque || !o.axes) return null;
  var axes = [o.axes.x, o.axes.y, o.axes.z];
  var scalaire = function (a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; };
  if (axes.some(function (a, i) { return axes.some(function (b, j) { return Math.abs(scalaire(a,b) - (i === j ? 1 : 0)) > 1e-6; }); }) ||
      scalaire(vect(axes[0], axes[1]), axes[2]) < 1 - 1e-6) return null;
  var lu = await planche.modele.lire({ portee: "monde", details: true });
  var pt = function (p) { return axes.map(function (a) { return Math.round(scalaire(moins(p, o.origine), a) * 1e6); }); };
  var lignes = [];
  [[lu.faces, "f"], [lu.aretes, "a"]].forEach(function (lot) {
    lot[0].filter(function (e) { return e.chemin[0] === id; }).forEach(function (e) {
      lignes.push(JSON.stringify([lot[1], e.chemin.slice(1), e.id, e.points.map(pt), (e.contoursTrous || []).map(function (c) { return c.map(pt); })]));
    });
  });
  if (!lignes.length) return null;
  var body = lignes.sort().join("\n");
  var h1 = 2166136261, h2 = 2246822507;
  for (var i = 0; i < body.length; i++) { h1 = Math.imul(h1 ^ body.charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ body.charCodeAt(i), 3266489909); }
  return "geom-1:" + (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

// ——————————————————————————————————————————————— Panneau

async function etat() {
  var x = tx();
  var sep = (await planche.unites.lire()).separateur;
  var regles = await reglesGardees();
  var e;
  if (onglet === "solutions") e = await etatSolutions(sep, regles);
  else if (onglet === "verifier") e = await etatVerifier(sep, regles);
  else if (onglet === "accessibilite") e = await etatAccessibilite(sep, regles);
  else if (onglet === "rouvrir") e = await etatRouvrir(sep, regles);
  else e = await etatGenerer(sep, regles);
  var lignes = e.lignes || [];
  var pages = Math.max(1, Math.ceil(lignes.length / LIGNES_PAR_PAGE));
  if (page >= pages) page = pages - 1;
  return {
    onglet: onglet,
    exemples: exemplesNonTouches.slice(),
    note: x.note[onglet],
    formulaire: e.formulaire || [],
    resultats: e.resultats || [],
    encart: e.encart || null,
    simulation: e.simulation || null,
    carteBim: e.carteBim || null,
    colonnes: e.colonnes || [],
    lignes: lignes.slice(page * LIGNES_PAR_PAGE, (page + 1) * LIGNES_PAR_PAGE),
    vide: e.vide || null,
    choisie: onglet === "solutions" ? choisie : null,
    // Rouvrir : l'escalier affiché ; le formulaire est redessiné quand il change.
    cleFormulaire: onglet === "rouvrir" ? choisie : null,
    page: page,
    pages: pages,
  };
}
async function rafraichir(actualisation) {
  var depart = onglet;
  var contenu = await etat();
  if (depart !== onglet) return;
  if (actualisation !== true) contenu.navigation = true;
  await planche.panneau.envoyer(PANNEAU, contenu);
}

// Déclarations encore à leur valeur d'exemple (matière, exposition…) : la provenance suit les valeurs gardées ici, pour
// qu'une carte fermée puis rouverte ne transmette jamais une valeur d'exemple comme une saisie à la pose.
var exemplesNonTouches = [];
var retenirValeurs = function (d) {
  var v = d && d.valeurs;
  if (!v || typeof v !== "object") return;
  // Une saisie de plus de 120 caractères est écartée, comme côté hôte : jamais tronquée en un autre nombre.
  Object.keys(valeurs).forEach(function (k) { if (typeof v[k] === "string") valeurs[k] = v[k].length <= 120 ? v[k] : ""; });
  // Un document neuf (réouverture par l'icône) envoie d'abord un état vide : il ne remplace jamais la provenance gardée.
  if (Array.isArray(d.exemples) && Object.keys(v).length > 0) {
    exemplesNonTouches = d.exemples.filter(function (k) { return typeof k === "string" && Object.prototype.hasOwnProperty.call(valeurs, k); }).slice(0, 40);
  }
};

var action = function (nom, fn) {
  planche.panneau.sur(PANNEAU, nom, async function (d) {
    retenirLangue(d);
    retenirValeurs(d);
    if (d && ONGLETS.indexOf(d.onglet) >= 0 && d.onglet !== onglet) {
      onglet = d.onglet;
      page = 0;
      choisie = null;
      if (onglet === "verifier") { valeurs.vh = ""; valeurs.vg = ""; valeurs.vl = ""; }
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
action("exporter-conception",function(){return exporterConception(false);});
action("exporter-marches",function(){return exporterConception(true);});
action("importer-conception",importerConception);
action("page", function (d) { page = Math.max(0, Math.floor(Number(d.page) || 0)); });
action("choisir", function (d) { choisie = typeof d.id === "string" ? d.id : null; });
action("generer-escalier", generer);
action("generer-solution", function (d) { return genererSolution(typeof d.id === "string" ? d.id : choisie); });
action("charger-regles", chargerRegles);
action("modele-regles", enregistrerModele);
action("verifier-selection", function () { valeurs.vh = ""; valeurs.vg = ""; valeurs.vl = ""; valeurs.ve = ""; });
action("declarer-accessibilite", declarerAccessibilite);
action("regenerer-escalier", regenerer);

var commande = function (nom, ong, fn) {
  planche.sur("commande." + nom, async function (d) {
    retenirLangue(d);
    if (onglet !== ong) { page = 0; choisie = null; }
    onglet = ong;
    await planche.panneau.ouvrir(PANNEAU);
    try {
      if (fn) await fn();
    } catch (e) {
      await alerte(e && e.message ? e.message : String(e));
    }
    await rafraichir();
  });
};
commande("ouvrir-panneau", "generer", null);
commande("generer-escalier", "generer", generer);
commande("solutions", "solutions", null);
commande("verifier-escalier", "verifier", function () { valeurs.vh = ""; valeurs.vg = ""; valeurs.vl = ""; valeurs.ve = ""; });
commande("accessibilite", "accessibilite", declarerAccessibilite);
commande("rouvrir-escalier", "rouvrir", function () { choisie = null; });
function actualiserPanneau() { return rafraichir(true); }
planche.sur("modele.change", actualiserPanneau);
planche.sur("selection.change", actualiserPanneau);
