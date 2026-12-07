(function () {
  var en = fadi.langue === "en";
  var el = function (id) { return document.getElementById(id); };
  var t = function (fr, an) { return en ? an : fr; };
  var premier = function (b) { b.principal = true; return b; };
  // Onglets : un par entrée du catalogue ; boutons : action du code.
  var ONGLETS = [
    { id: "terrain", nom: t("Terrain depuis des points", "Terrain from points"), boutons: [premier({ action: "tracer-terrain", nom: t("Tracer le terrain", "Draw the terrain") }),
      { action: "charger-releve", nom: t("Charger le relevé", "Load the survey") },
      { action: "terrain-fini", nom: t("Créer le terrain fini", "Create the finished terrain") }] },
    { id: "courbes", nom: t("Courbes de niveau", "Contour lines"), boutons: [premier({ action: "poser-courbes", nom: t("Poser les courbes", "Lay the contour lines") }),
      { action: "charger-dxf", nom: t("Charger le DXF", "Load the DXF") }] },
    { id: "unite", nom: t("Unité foncière", "Land unit"), boutons: [premier({ action: "declarer-parcelle", nom: t("Déclarer la parcelle", "Declare the parcel") }),
      { action: "reunir-parcelles", nom: t("Réunir en unité foncière", "Join into a land unit") },
      { action: "retirer-parcelle", nom: t("Retirer la parcelle", "Remove the parcel"), ligne: true }] },
    { id: "biotope", nom: t("Pleine terre et biotope", "Open ground and biotope"), boutons: [premier({ action: "saisir-coefficients", nom: t("Saisir les coefficients", "Type the factors") })] },
    { id: "volumes", nom: t("Volumes du contexte", "Context volumes"), boutons: [premier({ action: "extruder", nom: t("Extruder la sélection", "Extrude the selection") }),
      { action: "declarer-hauteurs", nom: t("Déclarer la hauteur", "Declare the height") }] },
    { id: "analyse", nom: t("Analyse du terrain", "Terrain analysis"), boutons: [premier({ action: "colorer-terrain", nom: t("Colorer le terrain", "Colour the terrain") }),
      { action: "retirer-analyse", nom: t("Retirer les couleurs", "Remove the colours") },
      { action: "courbes-terrain", nom: t("Tracer les courbes", "Draw the contour lines") },
      { action: "grille-coordonnees", nom: t("Tracer la grille", "Draw the grid") },
      { action: "draper-trace", nom: t("Draper une copie du tracé", "Drape a copy of the path") }] },
    { id: "draper", nom: t("Poser et voirie", "Place and road"), boutons: [premier({ action: "poser-selection", nom: t("Poser la sélection", "Place the selection") }),
      { action: "profil-voirie", nom: t("Tracer le profil de voirie", "Draw the road profile") }] },
    { id: "perimetre", nom: t("Périmètre et arbres", "Perimeter and trees"), boutons: [premier({ action: "rogner-perimetre", nom: t("Rogner au périmètre", "Trim to the perimeter") }),
      { action: "poser-arbres", nom: t("Poser les arbres", "Place the trees") }] },
    { id: "ratios", nom: t("Ratios d'urbanisme", "Planning ratios"), boutons: [premier({ action: "exporter-ratios", nom: t("Exporter le tableau (CSV)", "Export the table (CSV)") }),
      { action: "charger-regles-urbanisme", nom: t("Charger la table de règles", "Load the rules table") },
      { action: "modele-regles-urbanisme", nom: t("Modèle de table", "Table template") }] },
    { id: "retouches", nom: t("Retouches du terrain", "Terrain edits"), boutons: [premier({ action: "imposer-rupture", nom: t("Imposer la rupture", "Force the breakline") }),
      { action: "pinceau-annuler", nom: t("Annuler le pinceau", "Cancel brush stroke") },
      { action: "pinceau-appliquer", nom: t("Appliquer le pinceau", "Apply brush stroke") }] },
    { id: "terrassement", nom: t("Terrassement", "Earthworks"), boutons: [premier({ action: "poser-plateforme", nom: t("Poser la plateforme", "Lay the platform") }),
      { action: "cote-equilibre", nom: t("Proposer la cote d'équilibre", "Propose the balance level") },
      { action: "calculer-volumes", nom: t("Calculer les volumes", "Compute the volumes") }] },
    { id: "disperser", nom: t("Disperser", "Scatter"), boutons: [premier({ action: "disperser", nom: t("Disperser", "Scatter") }),
      { action: "prendre-composants", nom: t("Prendre les composants", "Take the components") },
      { action: "prendre-zone", nom: t("Prendre la zone", "Take the zone") },
      { action: "ajouter-exclusion", nom: t("Ajouter une exclusion", "Add an exclusion") },
      { action: "vider-exclusions", nom: t("Retirer les exclusions", "Remove the exclusions") },
      { action: "nouveau-tirage", nom: t("Nouveau tirage", "New draw") },
      { action: "basculer-dispersion", nom: t("Masquer ou montrer", "Hide or show") }] },
    { id: "giration", nom: t("Giration", "Swept path"), boutons: [premier({ action: "tracer-giration", nom: t("Tracer la giration", "Draw the swept path") }),
      { action: "charger-vehicules", nom: t("Charger la table de véhicules", "Load the vehicle table") },
      { action: "modele-vehicules", nom: t("Modèle de table", "Table template") },
      { action: "prendre-trace", nom: t("Prendre le tracé", "Take the path") },
      { action: "prendre-obstacles", nom: t("Prendre les obstacles", "Take the obstacles") },
      { action: "vider-obstacles", nom: t("Retirer les obstacles", "Remove the obstacles") }] },
  ];
  var onglet = "terrain";
  var choisie = null;
  var dernier = null;
  var formulaireDe = null;
  var minuterie = null;
  var erreur = function (e) {
    el("erreur").textContent = e && e.message ? e.message : String(e);
    el("erreur").hidden = false;
  };
  var lireValeurs = function () {
    var v = {};
    Array.prototype.forEach.call(el("formulaire").elements, function (c) { if (c.name) v[c.name] = c.value; });
    return v;
  };
  var appeler = function (nom, donnees) {
    el("erreur").hidden = true;
    var d = donnees || {};
    d.langue = fadi.langue;
    d.onglet = onglet;
    d.valeurs = lireValeurs();
    return fadi.action(nom, d).then(montrer, erreur);
  };
  var dessinerOnglets = function () {
    var barre = el("onglets");
    barre.textContent = "";
    ONGLETS.forEach(function (o) {
      var x = document.createElement("button");
      x.type = "button";
      x.setAttribute("role", "tab");
      x.setAttribute("aria-selected", o.id === onglet ? "true" : "false");
      x.textContent = o.nom;
      x.addEventListener("click", function () {
        if (o.id === onglet) return;
        onglet = o.id;
        choisie = null;
        formulaireDe = null;
        dessinerOnglets();
        dessinerBoutons();
        appeler("etat");
      });
      barre.appendChild(x);
    });
  };
  var dessinerBoutons = function () {
    var barre = el("barre");
    barre.textContent = "";
    ONGLETS.filter(function (o) { return o.id === onglet; })[0].boutons.forEach(function (b) {
      var x = document.createElement("button");
      x.type = "button";
      x.textContent = b.nom;
      if (b.principal) x.className = "principal";
      if (b.ligne) x.disabled = !choisie;
      // Action impossible pour l'instant : grisée, avec son motif en titre.
      var motif = dernier && dernier.inactifs && dernier.inactifs[b.action];
      if (motif) { x.disabled = true; x.title = motif; }
      x.addEventListener("click", function () {
        if (b.ligne) { if (choisie) appeler(b.action, { id: choisie }); }
        else appeler(b.action).then(function () { formulaireDe = null; appeler("etat"); });
      });
      barre.appendChild(x);
    });
  };
  // Le formulaire n'est redessiné qu'au changement d'onglet ou de champs : la saisie en cours n'est jamais écrasée.
  var dessinerFormulaire = function (champs) {
    var f = el("formulaire");
    var cle = onglet + ":" + champs.map(function (c) { return c.id + (c.choix ? JSON.stringify(c.choix) : ""); }).join(",");
    // Champs inchangés : seules les valeurs suivent (une ligne choisie peut changer le calque), sauf le champ en cours de saisie.
    if (formulaireDe === cle) {
      champs.forEach(function (c) {
        var i = el("champ-" + c.id);
        if (i && i !== document.activeElement && i.value !== c.valeur) i.value = c.valeur;
      });
      return;
    }
    formulaireDe = cle;
    f.textContent = "";
    champs.forEach(function (c) {
      var l = document.createElement("label");
      l.textContent = c.libelle;
      l.htmlFor = "champ-" + c.id;
      var i;
      if (c.choix) {
        i = document.createElement("select");
        c.choix.forEach(function (o) {
          var op = document.createElement("option");
          op.value = o.valeur;
          op.textContent = o.libelle;
          i.appendChild(op);
        });
        i.addEventListener("change", function () { appeler("etat"); });
      } else {
        i = document.createElement("input");
        i.type = "text";
        i.inputMode = "decimal";
        i.addEventListener("input", function () {
          clearTimeout(minuterie);
          minuterie = setTimeout(function () { appeler("etat"); }, 300);
        });
      }
      i.id = "champ-" + c.id;
      i.name = c.id;
      i.value = c.valeur;
      f.appendChild(l);
      f.appendChild(i);
    });
    f.hidden = champs.length === 0;
  };
  var cellule = function (tr, texte, classe, entete) {
    var td = document.createElement(entete ? "th" : "td");
    td.textContent = texte;
    if (classe) td.className = classe;
    tr.appendChild(td);
  };
  var montrer = function (e) {
    if (!e) return;
    dernier = e;
    if (e.onglet && e.onglet !== onglet) {
      onglet = e.onglet;
      formulaireDe = null;
    }
    choisie = e.choisie || null;
    dessinerOnglets();
    dessinerFormulaire(e.formulaire);
    var r = el("resultats");
    r.textContent = "";
    e.resultats.forEach(function (x) {
      var dt = document.createElement("dt");
      dt.textContent = x.libelle;
      var dd = document.createElement("dd");
      dd.textContent = x.valeur;
      if (x.ton) dd.className = x.ton;
      r.appendChild(dt);
      r.appendChild(dd);
    });
    r.hidden = e.resultats.length === 0;
    el("encart").textContent = e.encart || "";
    el("encart").hidden = !e.encart;
    el("note").textContent = e.note;
    el("vide").textContent = e.vide || "";
    el("vide").hidden = !e.vide;
    var n = e.colonnes.length;
    el("table").hidden = !!e.vide || n === 0 || e.lignes.length === 0;
    var entete = el("entete");
    entete.textContent = "";
    var numerique = function (c) { return /^[+−-]?[\d\s,.]+ ?(%|°|m²|m³|m)?$/.test(c); };
    // En-tête aligné comme sa colonne : à droite au-dessus des nombres.
    e.colonnes.forEach(function (c, i) { cellule(entete, c, i > 0 && e.lignes[0] && numerique(e.lignes[0].cellules[i] || "") ? "n" : "", true); });
    var corps = el("lignes");
    corps.textContent = "";
    e.lignes.forEach(function (l) {
      var tr = document.createElement("tr");
      tr.className = l.genre + (l.choisi ? " choisi" : "") + (l.ton ? " t-" + l.ton : "");
      // La dernière colonne porte le résultat : colorée selon son état.
      l.cellules.forEach(function (c, i) {
        var classe = i === n - 1 ? l.ton || "" : "";
        // Les nombres s'alignent à droite.
        if (i > 0 && /^[+−-]?[\d\s,.]+ ?(%|°|m²|m³|m)?$/.test(c)) classe += " n";
        cellule(tr, c, classe.trim());
      });
      // Légende : pastille de la couleur de la classe devant son numéro (la légende ne repose pas sur la couleur seule).
      if (l.couleur && /^#[0-9a-f]{6}$/i.test(l.couleur) && tr.firstChild) {
        var pastille = document.createElement("span");
        pastille.className = "pastille";
        pastille.style.background = l.couleur;
        tr.firstChild.insertBefore(pastille, tr.firstChild.firstChild);
      }
      if (l.id) {
        tr.tabIndex = 0;
        tr.setAttribute("data-id", l.id);
        var choisir = function () { choisie = l.id; dessinerBoutons(); appeler("choisir", { id: l.id }); };
        tr.addEventListener("click", choisir);
        tr.addEventListener("keydown", function (k) { if (k.key === "Enter" || k.key === " ") { k.preventDefault(); choisir(); } });
      }
      corps.appendChild(tr);
    });
    var pied = el("pied");
    pied.textContent = "";
    if (e.pied) {
      var tp = document.createElement("tr");
      e.pied.forEach(function (c, i) { cellule(tp, c, i > 0 ? "n" : ""); });
      pied.appendChild(tp);
    }
    el("pagination").hidden = e.pages <= 1;
    el("page").textContent = "Page " + (e.page + 1) + " / " + e.pages;
    el("precedente").disabled = e.page <= 0;
    el("suivante").disabled = e.page >= e.pages - 1;
    dessinerBoutons();
  };
  el("formulaire").addEventListener("submit", function (ev) { ev.preventDefault(); appeler("etat"); });
  el("precedente").addEventListener("click", function () { if (dernier) appeler("page", { page: dernier.page - 1 }); });
  el("suivante").addEventListener("click", function () { if (dernier) appeler("page", { page: dernier.page + 1 }); });
  dessinerOnglets();
  dessinerBoutons();
  fadi.surDonnees(montrer);
  // À l’ouverture, l’onglet vient du worker (p. ex. une commande clavier), pas du défaut local.
  fadi.action("etat", { langue: fadi.langue }).then(montrer, erreur);
})();
