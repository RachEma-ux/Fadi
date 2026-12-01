(function () {
  var en = fadi.langue === "en";
  var el = function (id) { return document.getElementById(id); };
  var t = function (fr, an) { return en ? an : fr; };
  var premier = function (b) { b.principal = true; return b; };
  var regles = { action: "charger-regles", nom: t("Charger la table des règles", "Load the rules table") };
  // Onglets : un par entrée du catalogue (le premier en couvre deux) ; boutons : action du code.
  var ONGLETS = [
    { id: "niveaux", nom: t("Par niveau", "By storey"), boutons: [premier({ action: "etat", nom: t("Calculer", "Calculate") }), regles] },
    { id: "emprise", nom: t("Emprise au sol", "Footprint"), boutons: [premier({ action: "etat", nom: t("Calculer", "Calculate") }), regles] },
    { id: "programme", nom: t("Programme", "Brief"), boutons: [premier({ action: "charger-programme", nom: t("Charger le programme (.csv)", "Load the brief (.csv)") })] },
    { id: "ppri", nom: t("PPRI", "Flood plan"), boutons: [premier({ action: "retenir-cote", nom: t("Enregistrer la cote", "Save the level") }), { action: "mesurer-refuge", nom: t("Mesurer la zone refuge (sélection)", "Measure the refuge area (selection)") }] },
    {
      id: "habitable", nom: t("Surface habitable", "Living area"),
      boutons: [premier({ action: "etat", nom: t("Calculer", "Calculate") }), { action: "exporter-shab", nom: t("Exporter le tableau", "Export the table") }],
      // Rattachement des locaux aux logements (sous-vue de l'onglet).
      logements: [{ action: "nouveau-logement", nom: t("Nouveau logement", "New dwelling") }],
    },
    { id: "regles", nom: t("Règles", "Rules"), boutons: [premier(regles), { action: "modele-regles", nom: t("Enregistrer un modèle", "Save a template") }] },
  ];
  var onglet = "niveaux";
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
        // Toucher l'onglet ouvert depuis une sous-vue y revient (Surface habitable : du rattachement au calcul).
        if (o.id === onglet) { if (dernier && dernier.sousVue) appeler("retour"); return; }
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
    var o = ONGLETS.filter(function (x) { return x.id === onglet; })[0];
    (dernier && dernier.onglet === onglet && dernier.sousVue && o[dernier.sousVue] ? o[dernier.sousVue] : o.boutons).forEach(function (b) {
      var x = document.createElement("button");
      x.type = "button";
      // « Garder la variante B » : la lettre de la ligne choisie complète le libellé.
      x.textContent = b.ligne && dernier && dernier.choisieLibelle ? b.nom + " " + dernier.choisieLibelle : b.nom;
      if (b.principal) x.className = "principal";
      if (b.ligne) x.disabled = !choisie;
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
    var cle = onglet + ":" + champs.map(function (c) { return c.id + (c.choix ? c.choix.length : ""); }).join(",");
    if (formulaireDe === cle) return;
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
  // Cellule à choisir (liste ou case) : chaque changement est une action du code, un pas d'annulation.
  var controle = function (tr, l, c) {
    var td = document.createElement("td");
    var i;
    if (c.genre === "case") {
      i = document.createElement("input");
      i.type = "checkbox";
      i.checked = !!c.valeur;
      i.addEventListener("change", function () { var d = { id: l.cle }; d[c.champ] = i.checked; appeler("rattacher", d); });
    } else {
      i = document.createElement("select");
      c.choix.forEach(function (o) {
        var op = document.createElement("option");
        op.value = o.valeur;
        op.textContent = o.libelle;
        i.appendChild(op);
      });
      i.value = c.valeur;
      i.addEventListener("change", function () { var d = { id: l.cle }; d[c.champ] = i.value; appeler("rattacher", d); });
    }
    i.setAttribute("aria-label", (dernier && dernier.colonnes[tr.children.length]) || c.champ);
    td.appendChild(i);
    tr.appendChild(td);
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
    e.colonnes.forEach(function (c) { cellule(entete, c, "", true); });
    var corps = el("lignes");
    corps.textContent = "";
    e.lignes.forEach(function (l) {
      var tr = document.createElement("tr");
      tr.className = l.genre + (l.choisi ? " choisi" : "") + (l.ton ? " t-" + l.ton : "");
      // La dernière colonne porte le résultat : colorée selon son état.
      l.cellules.forEach(function (c, i) {
        if (c && typeof c === "object") return controle(tr, l, c);
        var classe = i === n - 1 ? l.ton || "" : "";
        // Les nombres s'alignent à droite.
        if (i > 0 && /^[+−-]?[\d\s,.]+ ?(%|°|m²|m³|m)?$/.test(c)) classe += " n";
        cellule(tr, c, classe.trim());
      });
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
  appeler("etat");
})();
