(function () {
  var en = fadi.langue === "en";
  var el = function (id) { return document.getElementById(id); };
  var t = function (fr, an) { return en ? an : fr; };
  var minuterie = null;
  var touches = { hypotheses: false, tolerance: false };
  var erreur = function (e) {
    el("erreur").textContent = e && e.message ? e.message : String(e);
    el("erreur").hidden = false;
  };
  var appeler = function (nom, donnees) {
    el("erreur").hidden = true;
    var d = donnees || {};
    d.langue = fadi.langue;
    // Un champ n'est envoyé qu'une fois touché : le premier état relit les valeurs gardées (revue de #562).
    if (touches.hypotheses) d.hypotheses = el("hypotheses").value;
    if (touches.tolerance) d.tolerance = el("tolerance").value;
    return fadi.action(nom, d).then(montrer, erreur);
  };
  var ligne = function (corps, cellules, entete, ton) {
    var tr = document.createElement("tr");
    if (ton) tr.className = "t-" + ton;
    cellules.forEach(function (c, i) {
      var td = document.createElement(entete ? "th" : "td");
      td.textContent = c;
      if (i > 0) td.className = "n";
      tr.appendChild(td);
    });
    corps.appendChild(tr);
  };
  // Un champ en cours de saisie n'est jamais réécrit par un envoi du code.
  var remplir = function (champ, valeur) { if (document.activeElement !== champ) champ.value = valeur; };
  var montrer = function (e) {
    if (!e) return;
    el("export").hidden = e.vue !== "envoi";
    el("import").hidden = e.vue !== "reception";
    el("note").textContent = e.note || "";
    if (e.vue === "envoi") {
      var L = e.libelles;
      var tete = el("tete");
      tete.textContent = "";
      ligne(tete, [L.origine, e.origine]);
      ligne(tete, [L.rotation, e.rotation]);
      var niv = el("niveaux");
      niv.textContent = "";
      ligne(niv, [L.niveau, L.altitude], true);
      if (e.niveaux.length) e.niveaux.forEach(function (n) { ligne(niv, n); });
      else ligne(niv, [L.aucunNiveau, ""], false, "gris");
      var axes = el("axes");
      axes.textContent = "";
      ligne(axes, [L.axe, L.position], true);
      if (e.axes.length) e.axes.forEach(function (a) { ligne(axes, a); });
      else ligne(axes, [L.aucunAxe, ""], false, "gris");
      el("libelle-hypotheses").textContent = L.hypotheses;
      remplir(el("hypotheses"), e.hypotheses);
      el("note-rotation").textContent = e.noteRotation || "";
      el("note-rotation").hidden = !e.noteRotation;
    } else {
      el("libelle-fichier").textContent = e.libelles.fichier;
      el("fichier").textContent = e.fichier || "–";
      el("libelle-tolerance").textContent = e.libelles.tolerance;
      remplir(el("tolerance"), e.tolerance);
      el("vide").textContent = e.vide || "";
      el("vide").hidden = !e.vide;
      el("ecarts").hidden = !!e.vide;
      var entete = el("entete");
      entete.textContent = "";
      e.colonnes.forEach(function (c, i) {
        var th = document.createElement("th");
        th.textContent = c;
        if (i > 0) th.className = "n";
        entete.appendChild(th);
      });
      var corps = el("lignes");
      corps.textContent = "";
      e.lignes.forEach(function (l) { ligne(corps, l.cellules, false, l.ton); });
      // Le résumé en gras, puis la phrase « rien n'est recalé » (maquette 16b).
      var r = el("resume");
      r.textContent = "";
      if (e.resume) {
        var b = document.createElement("b");
        b.textContent = e.resume;
        r.appendChild(b);
        r.appendChild(document.createTextNode(" " + e.note));
        el("note").textContent = "";
      }
    }
  };
  el("exporter").textContent = t("Exporter le fichier de calage", "Export the setting-out file");
  el("exporter").addEventListener("click", function () { appeler("exporter"); });
  el("hypotheses").addEventListener("input", function () { touches.hypotheses = true; });
  el("tolerance").addEventListener("input", function () {
    touches.tolerance = true;
    clearTimeout(minuterie);
    minuterie = setTimeout(function () { appeler("etat"); }, 300);
  });
  fadi.surDonnees(montrer);
  appeler("etat");
})();
