// Extension « Coordination et structure » (catalogue des extensions de la Planche, cas 3 de la feuille de route, lot 5 ;
// protocole 1.10). Trois onglets :
//   Collisions (n° 8, D4-F22-005) · Descente des porteurs (n° 23, D4-F5-069) · Saillies (n° 30, D9-R-004).
// Et un panneau « Calage partagé avec le BET » (suite du cas 3, n° 16, D4-F22-017) : export d'un fichier texte daté
// (origine locale, rotation du point de base, niveaux, axes de trame, hypothèses saisies) et lecture d'un fichier du BET
// comparé au modèle en millimètres, avec une tolérance saisie. Rien n'est recalé.
//
// Les familles d'objets se désignent par leurs balises (aucune n'est imposée). Tout seuil (décalage admis, saillie
// admise, hauteur libre) est saisi avec sa source : sans elle, le contrôle est « non évalué ». Rien n'est corrigé :
// l'extension montre, l'utilisateur décide.

var VERSION = "1.1.0";
var PANNEAU_CALAGE = "calage";
var EN_TETE_CALAGE = "# Calage pour le BET — Fadi 1";
var MAX_LIGNES_CALAGE = 2000;
var MAX_HYPOTHESES = 2000;
// Taille gardée d'un fichier reçu (caractères), sous la borne des données d'extension (4 000).
var MAX_GARDE = 3800;
// Bulle d'un axe : son centre est sur le prolongement de la file, à moins de cette distance du bout (m).
var PORTEE_BULLE = 1.5;
var PANNEAU = "coordination";
var ONGLETS = ["collisions", "descente", "saillies"];
var LIGNES_PAR_PAGE = 80;
var TOL = 1e-6;

var onglet = "collisions";
var page = 0;
var langue = "fr";
var valeurs = { familleA: "", familleB: "", porteurs: "", decalage: "", sourceDecalage: "", controlees: "", saillie: "", hauteur: "", sol: "", sourceSaillie: "" };
// Résultat du dernier contrôle des collisions : refait à la demande, marqué « à refaire » quand le dessin change.
var collisions = null;
var choisie = null;

// ——————————————————————————————————————————————— Textes (français, langue source ; anglais)

var T = {
  fr: {
    champs: {
      familleA: "Balises de la première famille (séparées par des virgules)",
      familleB: "Balises de la seconde famille (vide = la première contre elle-même)",
      porteurs: "Balises des porteurs (poteaux, voiles)",
      decalage: "Décalage admis d'un étage à l'autre (m)",
      sourceDecalage: "Source ou hypothèse du décalage admis",
      controlees: "Balises contrôlées (vide = tous les objets)",
      saillie: "Saillie admise sur le domaine public (m)",
      hauteur: "Hauteur libre minimale sous saillie (m)",
      sol: "Altitude du sol public dans le dessin (m)",
      sourceSaillie: "Source des valeurs de saillie",
    },
    col: {
      collisions: ["Objet", "Contre", "Traversée", "État"],
      descente: ["Porteur", "Niveau", "Appui dessous", "Décalage"],
      saillies: ["Objet", "Saillie", "Hauteur libre", "État"],
    },
    note: {
      collisions: "Traversées face contre face entre les objets des deux familles : un contact (objets accolés, posés) n'est pas une collision. Chaque ligne se sélectionne dans le dessin.",
      descente: "Chaque porteur d'un étage cherche, à l'étage du dessous, le porteur dont l'emprise le recouvre ; le décalage est l'écart entre les centres des emprises. Étage : niveau de l'objet, sinon le niveau d'étage sous sa base.",
      saillies: "Alignement : arête retenue dans le dessin ; le domaine public est du côté opposé au projet. Saillie : avancée de chaque objet au-delà de l'alignement ; hauteur libre : point le plus bas de la partie en saillie, au-dessus du sol public saisi.",
    },
    vides: {
      collisions: "Nommez au moins une balise, puis « Contrôler ».",
      collisionsAucune: "Aucune collision entre ces familles.",
      collisionsSansObjet: "Aucun objet ne porte ces balises.",
      descente: "Nommez les balises des porteurs.",
      descenteSansNiveau: "Aucun niveau d'étage : la descente ne peut pas être contrôlée (Niveaux).",
      descenteSansObjet: "Aucun porteur ne porte ces balises.",
      saillies: "Aucun alignement retenu : choisissez une arête du dessin, puis « Retenir l'alignement ».",
      sailliesAucune: "Aucun objet n'avance au-delà de l'alignement.",
    },
    res: {
      paires: "Paires en collision", total: "Longueur de traversée totale", aRefaire: "Dessin modifié depuis le contrôle",
      porteurs: "Porteurs contrôlés", sansAppui: "Porteurs sans appui dessous", horsDecalage: "Décalages au-delà de l'admis",
      alignement: "Alignement retenu", objets: "Objets en saillie", source: "Source",
    },
    etats: { ok: "conforme", alerte: "au-delà", nonEvalue: "non évalué", fondation: "plus bas niveau", aucun: "aucun", aRefaire: "à refaire" },
    nonEvalue: "non évalué",
    oui: "oui", non: "non",
    alignementRetenu: "Alignement retenu.",
    alignementRefuse: "Choisissez une seule arête du dessin (au niveau où vous dessinez).",
    controle: function (n) { return n ? "Collisions : " + n + " paires." : "Aucune collision."; },
    etage: function (n) { return n; },
  },
  en: {
    champs: {
      familleA: "Tags of the first family (comma-separated)",
      familleB: "Tags of the second family (empty = the first against itself)",
      porteurs: "Tags of the supports (columns, walls)",
      decalage: "Allowed offset from one storey to the next (m)",
      sourceDecalage: "Source or assumption of the allowed offset",
      controlees: "Tags checked (empty = all objects)",
      saillie: "Allowed projection over the public domain (m)",
      hauteur: "Minimum clear height under a projection (m)",
      sol: "Public ground altitude in the drawing (m)",
      sourceSaillie: "Source of the projection values",
    },
    col: {
      collisions: ["Object", "Against", "Clash length", "Status"],
      descente: ["Support", "Level", "Bearing below", "Offset"],
      saillies: ["Object", "Projection", "Clear height", "Status"],
    },
    note: {
      collisions: "Face-to-face clashes between the objects of both families: a contact (objects side by side, resting) is not a clash. Each row can be selected in the drawing.",
      descente: "Each support of a storey looks, on the storey below, for the support whose footprint covers it; the offset is the distance between the footprint centres. Storey: the object's level, otherwise the storey level under its base.",
      saillies: "Building line: edge kept in the drawing; the public domain is on the side opposite the project. Projection: how far each object goes beyond the line; clear height: lowest point of the projecting part, above the entered public ground.",
    },
    vides: {
      collisions: "Name at least one tag, then “Check”.",
      collisionsAucune: "No clash between these families.",
      collisionsSansObjet: "No object carries these tags.",
      descente: "Name the tags of the supports.",
      descenteSansNiveau: "No storey level: the load path cannot be checked (Levels).",
      descenteSansObjet: "No support carries these tags.",
      saillies: "No building line kept: choose an edge of the drawing, then “Keep the building line”.",
      sailliesAucune: "No object goes beyond the building line.",
    },
    res: {
      paires: "Clashing pairs", total: "Total clash length", aRefaire: "Drawing changed since the check",
      porteurs: "Supports checked", sansAppui: "Supports without bearing below", horsDecalage: "Offsets beyond the allowed value",
      alignement: "Building line kept", objets: "Projecting objects", source: "Source",
    },
    etats: { ok: "compliant", alerte: "beyond", nonEvalue: "not assessed", fondation: "lowest level", aucun: "none", aRefaire: "to redo" },
    nonEvalue: "not assessed",
    oui: "yes", non: "no",
    alignementRetenu: "Building line kept.",
    alignementRefuse: "Choose a single edge of the drawing (at the level you are drawing in).",
    controle: function (n) { return n ? "Clashes: " + n + " pairs." : "No clash."; },
    etage: function (n) { return n; },
  },
};
var tx = function () { return T[langue === "en" ? "en" : "fr"]; };
var retenirLangue = function (d) { if (d && (d.langue === "fr" || d.langue === "en")) langue = d.langue; };
var info = function (m) { return planche.message.afficher(m); };
var alerte = function (m) { return planche.message.afficher(m, "alerte"); };
var texte = function (v) { return v === undefined || v === null ? "" : String(v); };
var lireNombre = function (s) {
  var t = texte(s).replace(/[\s  ]/g, "").replace(",", ".");
  return t === "" || !/^-?\d*\.?\d+$/.test(t) ? NaN : Number(t);
};
var fixe = function (v, n, sep) { var f = Math.pow(10, n); return (Math.round(v * f + (v >= 0 ? 1e-7 : -1e-7)) / f).toFixed(n).replace(".", sep); };
var metres = function (v, sep) { return fixe(v, 2, sep) + " m"; };
var noms = function (s) { return texte(s).split(/[,;]/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean); };
async function donnees() { return (await planche.donnees.lire("projet")) || {}; }

// ——————————————————————————————————————————————— Lecture des objets placés (protocole 1.7)

/**
 * Objets du modèle avec leur balise effective (la leur, sinon celle du plus proche contenant) et leur boîte englobante
 * dans le modèle, tirée des faces visibles.
 */
async function objetsPlaces() {
  var balises = {};
  (await planche.balises.lire()).forEach(function (b) { balises[b.id] = b.nom.toLowerCase(); });
  var lus = (await planche.objets.lire()).objets;
  var parId = {};
  lus.forEach(function (o) { parId[o.id] = o; });
  var monde = await planche.modele.lire({ portee: "monde" });
  var boites = {};
  monde.faces.forEach(function (f) {
    f.chemin.forEach(function (id) {
      var b = boites[id] || (boites[id] = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], points: [] });
      f.points.forEach(function (p) {
        for (var k = 0; k < 3; k++) { if (p[k] < b.min[k]) b.min[k] = p[k]; if (p[k] > b.max[k]) b.max[k] = p[k]; }
        if (b.points.length < 4000) b.points.push(p);
      });
    });
  });
  return lus.map(function (o) {
    var nom = o.balise ? balises[o.balise] : null;
    for (var i = o.chemin.length - 2; !nom && i >= 0; i--) { var p = parId[o.chemin[i]]; if (p && p.balise) nom = balises[p.balise]; }
    return { id: o.id, nom: o.nom, parent: o.parent, chemin: o.chemin, niveau: o.niveau, baliseNom: o.balise ? balises[o.balise] : null, baliseEffective: nom || null, boite: boites[o.id] || null };
  });
}
var porteBalise = function (o, liste) { return !!o.baliseNom && liste.indexOf(o.baliseNom) >= 0; };
var nomObjet = function (o) { return o.nom || o.id; };

// ——————————————————————————————————————————————— Collisions (n° 8)

async function controlerCollisions() {
  var x = tx();
  var A = noms(valeurs.familleA), B = noms(valeurs.familleB);
  if (!A.length) { collisions = null; return; }
  var objets = await objetsPlaces();
  var oa = objets.filter(function (o) { return porteBalise(o, A) && o.boite; });
  var ob = B.length ? objets.filter(function (o) { return porteBalise(o, B) && o.boite; }) : null;
  var parId = {};
  objets.forEach(function (o) { parId[o.id] = o; });
  if (!oa.length || (ob && !ob.length)) { collisions = { sansObjet: true, lignes: [], valide: true }; return; }
  var r = await planche.geometrie.intersection(oa.map(function (o) { return o.id; }), ob ? ob.map(function (o) { return o.id; }) : undefined);
  collisions = {
    sansObjet: false,
    valide: true,
    tronque: r.tronque,
    lignes: r.collisions.map(function (c) { return { a: c.a, b: c.b, nomA: nomObjet(parId[c.a] || { id: c.a }), nomB: nomObjet(parId[c.b] || { id: c.b }), longueur: c.longueur }; }),
  };
  await info(x.controle(collisions.lignes.length));
}

// ——————————————————————————————————————————————— Descente des porteurs (n° 23)

async function descente() {
  var P = noms(valeurs.porteurs);
  if (!P.length) return { vide: "descente" };
  var niv = (await planche.niveaux.lire()).niveaux.slice().sort(function (a, b) { return a.altitude - b.altitude; });
  if (!niv.length) return { vide: "descenteSansNiveau" };
  var rang = {};
  niv.forEach(function (n, k) { rang[n.id] = k; });
  var porteurs = (await objetsPlaces()).filter(function (o) { return porteBalise(o, P) && o.boite; });
  if (!porteurs.length) return { vide: "descenteSansObjet" };
  porteurs.forEach(function (o) {
    if (o.niveau && rang[o.niveau] !== undefined) o.etage = rang[o.niveau];
    else {
      o.etage = 0;
      niv.forEach(function (n, k) { if (n.altitude <= o.boite.min[2] + 0.05) o.etage = k; });
    }
    o.centre = [(o.boite.min[0] + o.boite.max[0]) / 2, (o.boite.min[1] + o.boite.max[1]) / 2];
  });
  var admis = lireNombre(valeurs.decalage);
  var evalue = admis >= 0 && !!valeurs.sourceDecalage.trim();
  var lignes = porteurs.sort(function (a, b) { return b.etage - a.etage || (nomObjet(a) < nomObjet(b) ? -1 : 1); }).map(function (o) {
    if (o.etage === 0) return { o: o, etat: "fondation" };
    var dessous = porteurs.filter(function (q) {
      return q.etage === o.etage - 1 && q.boite.min[0] < o.boite.max[0] - TOL && o.boite.min[0] < q.boite.max[0] - TOL && q.boite.min[1] < o.boite.max[1] - TOL && o.boite.min[1] < q.boite.max[1] - TOL;
    });
    if (!dessous.length) return { o: o, etat: "aucun" };
    var mieux = null;
    dessous.forEach(function (q) {
      var d = Math.hypot(q.centre[0] - o.centre[0], q.centre[1] - o.centre[1]);
      if (!mieux || d < mieux.d) mieux = { q: q, d: d };
    });
    return { o: o, appui: mieux.q, decalage: mieux.d, etat: !evalue ? "nonEvalue" : mieux.d <= admis + 1e-9 ? "ok" : "alerte" };
  });
  return { niveaux: niv, lignes: lignes, evalue: evalue };
}

// ——————————————————————————————————————————————— Saillies (n° 30)

async function retenirAlignement() {
  var x = tx();
  var sel = await planche.selection.lire();
  var lus = await planche.modele.lire();
  var aretes = lus.aretes.filter(function (a) { return sel.indexOf(a.id) >= 0; });
  if (sel.length !== 1 || aretes.length !== 1) { await alerte(x.alignementRefuse); return; }
  // L'arête est relue en coordonnées du modèle (celles des saillies) : dans un groupe ouvert, celle dont le chemin finit
  // par ce groupe ; un composant posé plusieurs fois donnant plusieurs places, l'alignement est alors refusé.
  var dansCtx = lus.dans || null;
  var places = (await planche.modele.lire({ portee: "monde" })).aretes.filter(function (m) { return m.id === sel[0] && (dansCtx ? m.chemin[m.chemin.length - 1] === dansCtx : m.chemin.length === 0); });
  if (places.length !== 1) { await alerte(x.alignementRefuse); return; }
  var a = places[0].points[0], b = places[0].points[places[0].points.length - 1];
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3) { await alerte(x.alignementRefuse); return; }
  await planche.donnees.ecrire("projet", "saillies.alignement", { a: [a[0], a[1]], b: [b[0], b[1]] });
  await info(x.alignementRetenu);
}

async function saillies() {
  var al = (await donnees())["saillies.alignement"];
  if (!al) return { vide: "saillies" };
  var C = noms(valeurs.controlees);
  var tous = await objetsPlaces();
  var objets = tous.filter(function (o) { return o.boite && (C.length ? porteBalise(o, C) : o.parent === null); });
  var ux = al.b[0] - al.a[0], uy = al.b[1] - al.a[1], l = Math.hypot(ux, uy);
  // Distance signée à l'alignement (côté gauche positif).
  var cote = function (p) { return ((p[0] - al.a[0]) * -uy + (p[1] - al.a[1]) * ux) / l; };
  // Le projet est du côté où se trouve la plus grande part de l'emprise de tous les objets de premier rang (indépendamment
  // des balises contrôlées, pour qu'un filtre ne retourne pas le côté) ; le domaine public, de l'autre.
  var somme = 0;
  tous.forEach(function (o) {
    if (!o.boite || o.parent !== null) return;
    var aire = Math.max((o.boite.max[0] - o.boite.min[0]) * (o.boite.max[1] - o.boite.min[1]), 1e-6);
    somme += aire * cote([(o.boite.min[0] + o.boite.max[0]) / 2, (o.boite.min[1] + o.boite.max[1]) / 2]);
  });
  var sens = somme >= 0 ? -1 : 1;
  var admise = lireNombre(valeurs.saillie), hmin = lireNombre(valeurs.hauteur), sol = lireNombre(valeurs.sol);
  var source = valeurs.sourceSaillie.trim();
  var lignes = [];
  objets.forEach(function (o) {
    var avance = 0, bas = Infinity;
    o.boite.points.forEach(function (p) {
      var d = sens * cote(p);
      if (d > avance) avance = d;
      if (d > TOL && p[2] < bas) bas = p[2];
    });
    if (avance <= TOL) return;
    var libre = sol === sol && bas < Infinity ? bas - sol : null;
    var etat = "nonEvalue";
    if (source && admise >= 0) etat = avance <= admise + 1e-9 && (hmin !== hmin || libre === null || libre >= hmin - 1e-9) ? "ok" : "alerte";
    if (source && hmin >= 0 && libre !== null && libre < hmin - 1e-9) etat = "alerte";
    lignes.push({ o: o, avance: avance, libre: libre, etat: etat });
  });
  lignes.sort(function (a, b) { return b.avance - a.avance; });
  return { alignement: al, lignes: lignes };
}

// ——————————————————————————————————————————————— Panneau

async function etat() {
  var x = tx();
  var sep = (await planche.unites.lire()).separateur;
  var formulaire = [];
  var e = { lignes: [], vide: null, resultats: [], pied: null };
  var ton = function (k) { return k === "ok" ? "ok" : k === "alerte" || k === "aucun" ? "alerte" : "gris"; };
  if (onglet === "collisions") {
    formulaire = [{ id: "familleA", libelle: x.champs.familleA, valeur: valeurs.familleA }, { id: "familleB", libelle: x.champs.familleB, valeur: valeurs.familleB }];
    if (!collisions) e.vide = x.vides.collisions;
    else if (collisions.sansObjet) e.vide = x.vides.collisionsSansObjet;
    else {
      var total = 0;
      e.lignes = collisions.lignes.map(function (c) {
        total += c.longueur;
        return { genre: "ligne", id: c.a + "|" + c.b, choisi: choisie === c.a + "|" + c.b, ton: collisions.valide ? "alerte" : "gris", cellules: [c.nomA, c.nomB, metres(c.longueur, sep), collisions.valide ? x.etats.alerte : x.etats.aRefaire] };
      });
      if (!e.lignes.length) e.vide = x.vides.collisionsAucune;
      e.resultats.push({ libelle: x.res.paires, valeur: String(collisions.lignes.length), ton: collisions.lignes.length ? "alerte" : "ok" });
      e.resultats.push({ libelle: x.res.total, valeur: metres(total, sep) });
      if (!collisions.valide) e.resultats.push({ libelle: x.res.aRefaire, valeur: x.oui, ton: "limite" });
    }
  } else if (onglet === "descente") {
    formulaire = [{ id: "porteurs", libelle: x.champs.porteurs, valeur: valeurs.porteurs }, { id: "decalage", libelle: x.champs.decalage, valeur: valeurs.decalage }, { id: "sourceDecalage", libelle: x.champs.sourceDecalage, valeur: valeurs.sourceDecalage }];
    var d = await descente();
    if (d.vide) e.vide = x.vides[d.vide];
    else {
      var sansAppui = 0, hors = 0;
      e.lignes = d.lignes.map(function (l) {
        if (l.etat === "aucun") sansAppui++;
        if (l.etat === "alerte") hors++;
        var appui = l.etat === "fondation" ? x.etats.fondation : l.etat === "aucun" ? x.etats.aucun : nomObjet(l.appui);
        var dec = l.decalage === undefined ? "–" : metres(l.decalage, sep);
        return { genre: "ligne", id: l.o.id, choisi: choisie === l.o.id, ton: ton(l.etat), cellules: [nomObjet(l.o), d.niveaux[l.o.etage].nom, appui, dec] };
      });
      e.resultats.push({ libelle: x.res.porteurs, valeur: String(d.lignes.length) });
      e.resultats.push({ libelle: x.res.sansAppui, valeur: String(sansAppui), ton: sansAppui ? "alerte" : "ok" });
      e.resultats.push({ libelle: x.res.horsDecalage, valeur: d.evalue ? String(hors) : x.nonEvalue, ton: d.evalue ? (hors ? "alerte" : "ok") : "limite" });
    }
  } else {
    formulaire = [
      { id: "controlees", libelle: x.champs.controlees, valeur: valeurs.controlees },
      { id: "saillie", libelle: x.champs.saillie, valeur: valeurs.saillie },
      { id: "hauteur", libelle: x.champs.hauteur, valeur: valeurs.hauteur },
      { id: "sol", libelle: x.champs.sol, valeur: valeurs.sol },
      { id: "sourceSaillie", libelle: x.champs.sourceSaillie, valeur: valeurs.sourceSaillie },
    ];
    var s = await saillies();
    if (s.vide) e.vide = x.vides[s.vide];
    else {
      e.lignes = s.lignes.map(function (l) {
        return { genre: "ligne", id: l.o.id, choisi: choisie === l.o.id, ton: ton(l.etat), cellules: [nomObjet(l.o), metres(l.avance, sep), l.libre === null ? x.nonEvalue : metres(l.libre, sep), x.etats[l.etat]] };
      });
      if (!e.lignes.length) e.vide = x.vides.sailliesAucune;
      e.resultats.push({ libelle: x.res.alignement, valeur: "(" + fixe(s.alignement.a[0], 2, sep) + " ; " + fixe(s.alignement.a[1], 2, sep) + ") → (" + fixe(s.alignement.b[0], 2, sep) + " ; " + fixe(s.alignement.b[1], 2, sep) + ")" });
      e.resultats.push({ libelle: x.res.objets, valeur: String(s.lignes.length), ton: s.lignes.some(function (l) { return l.etat === "alerte"; }) ? "alerte" : "" });
      e.resultats.push({ libelle: x.res.source, valeur: valeurs.sourceSaillie.trim() ? valeurs.sourceSaillie.trim().slice(0, 60) : x.nonEvalue, ton: valeurs.sourceSaillie.trim() ? "" : "limite" });
    }
  }
  var lignes = e.lignes;
  var pages = Math.max(1, Math.ceil(lignes.length / LIGNES_PAR_PAGE));
  if (page >= pages) page = pages - 1;
  return {
    onglet: onglet,
    note: x.note[onglet],
    formulaire: formulaire,
    resultats: e.resultats,
    encart: "",
    colonnes: x.col[onglet],
    lignes: lignes.slice(page * LIGNES_PAR_PAGE, (page + 1) * LIGNES_PAR_PAGE),
    pied: e.pied,
    vide: e.vide,
    page: page,
    pages: pages,
    choisie: choisie,
    version: VERSION,
  };
}
async function rafraichir() {
  await planche.panneau.envoyer(PANNEAU, await etat());
}

var retenirValeurs = function (d) {
  var v = d && d.valeurs;
  if (!v || typeof v !== "object") return;
  Object.keys(valeurs).forEach(function (k) { if (typeof v[k] === "string") valeurs[k] = v[k].slice(0, 160); });
};

var action = function (nom, fn) {
  planche.panneau.sur(PANNEAU, nom, async function (d) {
    retenirLangue(d);
    retenirValeurs(d);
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
action("controler-collisions", controlerCollisions);
action("retenir-alignement", retenirAlignement);
action("choisir", async function (d) {
  var id = texte(d.id).slice(0, 200);
  if (!id) return;
  choisie = id;
  await planche.selection.definir(id.split("|"));
});

var commande = function (nom, ong) {
  planche.sur("commande." + nom, async function (d) {
    retenirLangue(d);
    if (onglet !== ong) { page = 0; choisie = null; }
    onglet = ong;
    await planche.panneau.ouvrir(PANNEAU);
    await rafraichir();
  });
};
commande("ouvrir-panneau", "collisions");
commande("collisions", "collisions");
commande("descente", "descente");
commande("saillies", "saillies");

// ——————————————————————————————————————————————— Calage partagé avec le BET (suite du cas 3, n° 16, D4-F22-017)

var TC = {
  fr: {
    origine: "Origine locale", rotation: "Rotation", niveau: "Niveau", altitude: "Altitude", axe: "Axe de trame", position: "Position",
    hypotheses: "Hypothèses de structure", fichierRecu: "Fichier reçu", archive: "archivé", tolerance: "Tolérance",
    colonnes: ["Élément", "Modèle", "Fichier BET", "Écart"],
    niveauDe: function (n) { return "Niveau " + n; }, axeDe: function (n) { return "Axe " + n; },
    absent: "absent", nonEvalue: "non évalué", nonEvaluee: "non évaluée",
    directionDifferente: function (a, b) { return "direction différente (" + a + " / " + b + ")"; },
    aucunNiveau: "aucun niveau d'étage", aucunAxe: "aucun axe de trame",
    noteExport: "Fichier texte daté : origine, rotation, niveaux (nom, altitude), axes (nom, position) et hypothèses telles que saisies. Aucune hypothèse n'est proposée par Fadi.",
    noteRotation: "Rotation : celle du point de base (Info planche) ; sans point de base, elle est « non évaluée ».",
    hors: function (n) { return n === 0 ? "Aucun élément hors tolérance." : n + (n > 1 ? " éléments hors tolérance." : " élément hors tolérance."); },
    sansTolerance: "Tolérance non saisie : les écarts sont donnés sans marque.",
    rienRecale: "Rien n'est recalé : le modèle reste tel quel ; les écarts sont listés pour être réglés avec le BET.",
    sansImport: "Aucun fichier du BET : « Importer le calage du BET » (Ctrl+Maj+Espace, Maj+I, Maj+K).",
    exporte: "Fichier de calage enregistré.", fichier: "calage-bet.txt",
    importe: function (n) { return "Calage du BET lu : " + n + (n > 1 ? " éléments comparés." : " élément comparé."); },
    refuse: "Fichier refusé : ",
    archiveRefusee: "Chargement refusé : le fichier n'a pas pu être archivé en base.",
    erreurs: {
      entete: "la première ligne doit être « " + EN_TETE_CALAGE + " »",
      ligne: function (i) { return "ligne " + i + " illisible (« clé = valeur » attendu)"; },
      valeur: function (i) { return "ligne " + i + " : valeur illisible"; },
      trop: "fichier trop long",
    },
  },
  en: {
    origine: "Local origin", rotation: "Rotation", niveau: "Storey", altitude: "Level", axe: "Grid line", position: "Position",
    hypotheses: "Structural assumptions", fichierRecu: "File received", archive: "archived", tolerance: "Tolerance",
    colonnes: ["Item", "Model", "Engineer's file", "Difference"],
    niveauDe: function (n) { return "Storey " + n; }, axeDe: function (n) { return "Grid line " + n; },
    absent: "missing", nonEvalue: "not assessed", nonEvaluee: "not assessed",
    directionDifferente: function (a, b) { return "different direction (" + a + " / " + b + ")"; },
    aucunNiveau: "no storey level", aucunAxe: "no grid line",
    noteExport: "Dated text file: origin, rotation, storeys (name, level), grid lines (name, position) and assumptions as entered. Fadi proposes no assumption.",
    noteRotation: "Rotation: that of the base point (Plan info); without a base point, it is “not assessed”.",
    hors: function (n) { return n === 0 ? "No item beyond tolerance." : n + (n > 1 ? " items beyond tolerance." : " item beyond tolerance."); },
    sansTolerance: "No tolerance entered: differences are given without marking.",
    rienRecale: "Nothing is realigned: the model stays as it is; differences are listed to be settled with the engineer.",
    sansImport: "No engineer's file: “Import the engineer's setting-out” (Ctrl+Shift+Space, Shift+I, Shift+K).",
    exporte: "Setting-out file saved.", fichier: "setting-out-engineer.txt",
    importe: function (n) { return "Engineer's setting-out read: " + n + (n > 1 ? " items compared." : " item compared."); },
    refuse: "File refused: ",
    archiveRefusee: "Loading refused: the file could not be archived in the database.",
    erreurs: {
      entete: "the first line must be “" + EN_TETE_CALAGE + "”",
      ligne: function (i) { return "line " + i + " unreadable (“key = value” expected)"; },
      valeur: function (i) { return "line " + i + ": unreadable value"; },
      trop: "file too long",
    },
  },
};
var tc = function () { return TC[langue === "en" ? "en" : "fr"]; };
// Vue du panneau de calage : « envoi » (maquette 16a) ou « reception » (16b).
var vueCalage = "envoi";
var toleranceMm = "";
var hypothesesSaisies = null;

var signe = function (v, n, sep) { return (Math.abs(v) < 0.5 * Math.pow(10, -n) ? "±" : v > 0 ? "+" : "−") + fixe(Math.abs(v), n, sep); };
var degres = function (v, sep) { return fixe(v, 2, sep) + "°"; };

/**
 * Axes de trame du dessin : files droites des groupes balisés « Trame » (ou « Grid »), réunies par droite ; le nom est
 * le texte de la bulle posée sur le prolongement de la file. Direction en degrés dans [0, 180) depuis +x ; position :
 * distance signée de l'origine du dessin le long de la normale (composante x positive, sinon y positive).
 */
async function axesDuDessin() {
  var balises = {};
  (await planche.balises.lire()).forEach(function (b) { if (/^(trame|grid)$/i.test(texte(b.nom).trim())) balises[b.id] = true; });
  var groupes = {};
  (await planche.objets.lire()).objets.forEach(function (o) { if (o.balise && balises[o.balise]) groupes[o.id] = true; });
  if (!Object.keys(groupes).length) return [];
  var lu = await planche.modele.lire({ portee: "monde" });
  var droites = [];
  lu.aretes.forEach(function (a) {
    if (a.courbe || a.points.length !== 2 || !a.chemin.some(function (c) { return groupes[c] === true; })) return;
    var p = a.points[0], q = a.points[1];
    var dx = q[0] - p[0], dy = q[1] - p[1];
    var L = Math.hypot(dx, dy);
    if (L < TOL) return;
    var th = Math.atan2(dy, dx) * 180 / Math.PI;
    th = ((th % 180) + 180) % 180;
    if (th > 180 - 1e-6) th = 0;
    var r = th * Math.PI / 180;
    var d = [Math.cos(r), Math.sin(r)];
    var n = [-d[1], d[0]];
    if (n[0] < -TOL || (Math.abs(n[0]) <= TOL && n[1] < 0)) n = [-n[0], -n[1]];
    var pos = p[0] * n[0] + p[1] * n[1];
    var t0 = p[0] * d[0] + p[1] * d[1], t1 = q[0] * d[0] + q[1] * d[1];
    var x = droites.filter(function (k) { return Math.abs(k.theta - th) < 1e-4 && Math.abs(k.position - pos) < 1e-4; })[0];
    if (!x) droites.push(x = { theta: th, d: d, n: n, position: pos, t0: Infinity, t1: -Infinity, nom: null });
    x.t0 = Math.min(x.t0, t0, t1);
    x.t1 = Math.max(x.t1, t0, t1);
  });
  (await planche.annotations.lire()).textes.forEach(function (tx) {
    var a = tx.ancre;
    droites.forEach(function (k) {
      if (k.nom !== null || Math.abs(a[0] * k.n[0] + a[1] * k.n[1] - k.position) > 1e-3) return;
      var t = a[0] * k.d[0] + a[1] * k.d[1];
      if ((t <= k.t0 + TOL && t >= k.t0 - PORTEE_BULLE) || (t >= k.t1 - TOL && t <= k.t1 + PORTEE_BULLE)) k.nom = texte(tx.texte).trim().slice(0, 40);
    });
  });
  return droites.filter(function (k) { return k.nom; }).sort(function (a, b) { return a.theta - b.theta || a.position - b.position; });
}

async function calageDuModele() {
  var cal = await planche.calage.lire();
  var niv = (await planche.niveaux.lire()).niveaux.slice().sort(function (a, b) { return a.altitude - b.altitude; });
  return { rotation: cal.pointDeBase ? cal.pointDeBase.rotation : null, niveaux: niv.map(function (n) { return { nom: n.nom, altitude: n.altitude }; }), axes: (await axesDuDessin()).map(function (k) { return { nom: k.nom, direction: k.theta, position: k.position }; }) };
}

/** Fichier texte : une ligne « clé = valeur », nombres en point décimal, champs séparés par « ; ». */
function texteCalage(c, hypotheses) {
  var n = function (v, k) { return fixe(v, k, "."); };
  var l = [EN_TETE_CALAGE, "date = " + new Date().toISOString().slice(0, 10), "origine = 0 ; 0 ; 0", "rotation = " + (c.rotation === null ? "non évaluée" : n(c.rotation, 4))];
  c.niveaux.forEach(function (x) { l.push("niveau = " + x.nom.replace(/[;\n]/g, " ") + " ; " + n(x.altitude, 4)); });
  c.axes.forEach(function (x) { l.push("axe = " + x.nom.replace(/[;\n]/g, " ") + " ; " + n(x.direction, 4) + " ; " + n(x.position, 4)); });
  texte(hypotheses).split(/\r?\n/).forEach(function (h) { if (h.trim()) l.push("hypothese = " + h.trim()); });
  return l.join("\n") + "\n";
}

function lireCalage(brut) {
  var e = tc().erreurs;
  var lignes = texte(brut).replace(/^﻿/, "").split(/\r?\n/);
  if (lignes.length > MAX_LIGNES_CALAGE) return { erreur: e.trop };
  if (lignes[0].trim() !== EN_TETE_CALAGE) return { erreur: e.entete };
  var r = { date: null, rotation: null, niveaux: [], axes: [], hypotheses: [] };
  var nombre = function (s) { var t = texte(s).trim(); return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
  for (var i = 1; i < lignes.length; i++) {
    var ligne = lignes[i].trim();
    if (!ligne || ligne.charAt(0) === "#") continue;
    var m = /^([a-z]+)\s*=\s*(.*)$/.exec(ligne);
    if (!m) return { erreur: e.ligne(i + 1) };
    var v = m[2].split(";").map(function (x) { return x.trim(); });
    if (m[1] === "date") r.date = m[2].trim().slice(0, 20);
    else if (m[1] === "rotation") {
      if (m[2].trim() === "non évaluée") continue;
      r.rotation = nombre(v[0]);
      if (isNaN(r.rotation)) return { erreur: e.valeur(i + 1) };
    } else if (m[1] === "niveau") {
      if (v.length !== 2 || !v[0] || isNaN(nombre(v[1]))) return { erreur: e.valeur(i + 1) };
      r.niveaux.push({ nom: v[0].slice(0, 60), altitude: nombre(v[1]) });
    } else if (m[1] === "axe") {
      if (v.length !== 3 || !v[0] || isNaN(nombre(v[1])) || isNaN(nombre(v[2]))) return { erreur: e.valeur(i + 1) };
      r.axes.push({ nom: v[0].slice(0, 40), direction: nombre(v[1]), position: nombre(v[2]) });
    } else if (m[1] === "hypothese") r.hypotheses.push(m[2].trim().slice(0, 200));
    // Les autres clés (origine…) sont lues sans comparaison.
  }
  return { calage: r };
}

async function exporterCalage(d) {
  var x = tc();
  var h = typeof d.hypotheses === "string" ? d.hypotheses.slice(0, MAX_HYPOTHESES) : hypothesesSaisies;
  var g = (await donnees()).hypothesesBet;
  // Une écriture de données hors opération ouverte forme un seul pas d'annulation (protocole).
  if (typeof h === "string" && h !== (g || "")) await planche.donnees.ecrire("projet", "hypothesesBet", h);
  hypothesesSaisies = h;
  var c = await calageDuModele();
  if (await planche.fichiers.enregistrer(x.fichier, texteCalage(c, typeof h === "string" ? h : g))) await info(x.exporte);
}

async function importerCalage() {
  var x = tc();
  var f = await planche.fichiers.ouvrir([".txt"], { archiver: true });
  if (!f) return false;
  if (!f.archive) {
    await alerte(x.archiveRefusee);
    return false;
  }
  var r = lireCalage(f.texte);
  if (r.erreur) {
    await alerte(x.refuse + r.erreur);
    return false;
  }
  // Gardé dans la Planche sous forme compacte (nom, valeur) : un fichier qui n'y tient pas est refusé, jamais tronqué.
  var garde = { nom: String(f.nom || "").slice(0, 80), archive: { id: f.archive.id, empreinte: f.archive.empreinte }, rotation: r.calage.rotation, niveaux: r.calage.niveaux.map(function (n) { return [n.nom, n.altitude]; }), axes: r.calage.axes.map(function (a) { return [a.nom, a.position, a.direction]; }) };
  if (JSON.stringify(garde).length > MAX_GARDE) {
    await alerte(x.refuse + x.erreurs.trop);
    return false;
  }
  await planche.donnees.ecrire("projet", "calageBet", garde);
  await info(x.importe(r.calage.niveaux.length + r.calage.axes.length + (r.calage.rotation === null ? 0 : 1)));
  return true;
}

/** Écart entre deux directions de droites (degrés, modulo 180). */
var TOL_DIRECTION = 0.01;
function ecartDirection(a, b) {
  var e = Math.abs(a - b) % 180;
  return Math.min(e, 180 - e);
}

/** Comparaison du fichier du BET au modèle : par nom ; écarts en mm ; rien n'est recalé. */
function comparer(c, b, tol, sep) {
  var x = tc();
  var lignes = [];
  var hors = 0;
  var marque = function (ecartMm) { return tol !== null && ecartMm > tol + 1e-9; };
  var rot = { cellules: [x.rotation, c.rotation === null ? x.nonEvaluee : degres(c.rotation, sep), b.rotation === null ? x.absent : degres(b.rotation, sep), x.nonEvalue], ton: "" };
  if (c.rotation !== null && b.rotation !== null) {
    var dr = Math.abs(((c.rotation - b.rotation + 540) % 360) - 180);
    rot.cellules[3] = dr < 0.005 ? "0" : degres(dr, sep);
  }
  lignes.push(rot);
  var paire = function (liste, autre, nomDe, valeur) {
    var noms = [];
    liste.concat(autre).forEach(function (k) { if (noms.indexOf(k.nom) < 0) noms.push(k.nom); });
    noms.forEach(function (nom) {
      var a = liste.filter(function (k) { return k.nom === nom; })[0];
      var o = autre.filter(function (k) { return k.nom === nom; })[0];
      var cel = [nomDe(nom), a ? valeur(a) : x.absent, o ? valeur(o) : x.absent, x.nonEvalue];
      var ton = "";
      if (a && o && typeof a.dir === "number" && typeof o.dir === "number" && ecartDirection(a.dir, o.dir) > TOL_DIRECTION) {
        // Deux axes de même nom mais de directions différentes : leurs positions ne se comparent pas (revue de #562).
        cel[3] = x.directionDifferente(degres(a.dir, sep), degres(o.dir, sep));
        ton = "alerte";
        hors++;
      } else if (a && o) {
        var mm = Math.abs(a.v - o.v) * 1000;
        cel[3] = fixe(mm, 0, sep) + " mm";
        if (marque(mm)) { ton = "alerte"; hors++; }
      } else { ton = "alerte"; hors++; }
      lignes.push({ cellules: cel, ton: ton });
    });
  };
  paire(c.niveaux.map(function (n) { return { nom: n.nom, v: n.altitude }; }), b.niveaux.map(function (n) { return { nom: n.nom, v: n.altitude }; }), x.niveauDe, function (k) { return signe(k.v, 3, sep); });
  paire(c.axes.map(function (n) { return { nom: n.nom, v: n.position, dir: n.direction }; }), b.axes.map(function (n) { return { nom: n.nom, v: n.position, dir: n.direction }; }), x.axeDe, function (k) { return fixe(k.v, 3, sep); });
  return { lignes: lignes, hors: hors };
}

async function etatCalage() {
  var x = tc();
  var sep = (await planche.unites.lire()).separateur;
  var c = await calageDuModele();
  var g = await donnees();
  if (vueCalage === "reception") {
    var b = g.calageBet;
    var e = { vue: "reception", fichier: b ? b.nom + " (" + x.archive + ")" : null, tolerance: toleranceMm, colonnes: x.colonnes, lignes: [], resume: null, note: x.rienRecale, vide: b ? null : x.sansImport, libelles: { fichier: x.fichierRecu, tolerance: x.tolerance } };
    if (b) {
      var tol = lireNombre(toleranceMm);
      var paires = function (l) { return (Array.isArray(l) ? l : []).map(function (k) { return { nom: k[0], altitude: k[1], position: k[1], direction: typeof k[2] === "number" ? k[2] : null }; }); };
      var r = comparer(c, { rotation: typeof b.rotation === "number" ? b.rotation : null, niveaux: paires(b.niveaux), axes: paires(b.axes) }, tol >= 0 ? tol : null, sep);
      e.lignes = r.lignes;
      e.resume = tol >= 0 ? x.hors(r.hors) : x.sansTolerance;
    }
    return e;
  }
  // Axes d'une même direction sur une ligne : noms et positions joints par « · ».
  var familles = [];
  c.axes.forEach(function (a) {
    var f = familles.filter(function (k) { return Math.abs(k.direction - a.direction) < 1e-4; })[0];
    if (!f) familles.push(f = { direction: a.direction, noms: [], positions: [] });
    f.noms.push(a.nom);
    f.positions.push(fixe(a.position, 2, sep));
  });
  return {
    vue: "envoi",
    origine: "x " + fixe(0, 3, sep) + " · y " + fixe(0, 3, sep) + " · z ±" + fixe(0, 2, sep),
    rotation: c.rotation === null ? x.nonEvaluee : degres(c.rotation, sep),
    niveaux: c.niveaux.map(function (n) { return [n.nom, signe(n.altitude, 2, sep)]; }),
    axes: familles.map(function (f) { return [f.noms.join(" · "), f.positions.join(" · ")]; }),
    hypotheses: hypothesesSaisies !== null ? hypothesesSaisies : typeof g.hypothesesBet === "string" ? g.hypothesesBet : "",
    libelles: { origine: x.origine, rotation: x.rotation, niveau: x.niveau, altitude: x.altitude, axe: x.axe, position: x.position, hypotheses: x.hypotheses, aucunNiveau: x.aucunNiveau, aucunAxe: x.aucunAxe },
    note: x.noteExport,
    noteRotation: c.rotation === null ? x.noteRotation : null,
  };
}
async function rafraichirCalage() {
  await planche.panneau.envoyer(PANNEAU_CALAGE, await etatCalage());
}

var actionCalage = function (nom, fn) {
  planche.panneau.sur(PANNEAU_CALAGE, nom, async function (d) {
    retenirLangue(d);
    if (d && typeof d.tolerance === "string") toleranceMm = d.tolerance.slice(0, 20);
    if (d && typeof d.hypotheses === "string") hypothesesSaisies = d.hypotheses.slice(0, MAX_HYPOTHESES);
    try {
      if (fn) await fn(d || {});
    } catch (e) {
      await alerte(e && e.message ? e.message : String(e));
    }
    return etatCalage();
  });
};
actionCalage("etat", null);
actionCalage("exporter", exporterCalage);
planche.sur("commande.exporter-calage", async function (d) {
  retenirLangue(d);
  vueCalage = "envoi";
  await planche.panneau.ouvrir(PANNEAU_CALAGE);
  await rafraichirCalage();
});
planche.sur("commande.importer-calage", async function (d) {
  retenirLangue(d);
  vueCalage = "reception";
  await planche.panneau.ouvrir(PANNEAU_CALAGE);
  await importerCalage();
  await rafraichirCalage();
});

planche.sur("modele.change", async function () {
  if (collisions) collisions.valide = false;
  await rafraichir();
  await rafraichirCalage();
});
planche.sur("selection.change", rafraichir);
