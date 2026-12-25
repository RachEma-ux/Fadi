(function () {
  var en = fadi.langue === "en";
  var el = function (id) { return document.getElementById(id); };
  var t = function (fr, an) { return en ? an : fr; };
  var charger = { action: "charger-regles", nom: t("Charger les règles", "Load the rules") };
  // Onglets : un par entrée du catalogue ; boutons : action du code ; « ligne » = demande une ligne choisie.
  var ONGLETS = [
    { id: "generer", nom: t("Générer", "Generate"), boutons: [
      { action: "generer-escalier", nom: t("Générer l'escalier", "Generate the stair"), principal: true }, charger,
      { action: "modele-regles", nom: t("Enregistrer un modèle de règles", "Save a rules template") } ] },
    { id: "solutions", nom: t("Solutions dans la règle", "Solutions within the rules"), boutons: [
      { action: "generer-solution", nom: t("Générer la solution choisie", "Generate the chosen solution"), principal: true, ligne: true }, charger ] },
    { id: "verifier", nom: t("Vérifier", "Check"), boutons: [
      { action: "verifier-selection", nom: t("Reprendre la sélection", "Take the selection"), principal: true }, charger ] },
    { id: "accessibilite", nom: t("Accessibilité", "Accessibility"), boutons: [
      { action: "declarer-accessibilite", nom: t("Déclarer l'accessibilité", "Declare accessibility"), principal: true }, charger ] },
    { id: "rouvrir", nom: t("Rouvrir", "Reopen"), boutons: [
      { action: "regenerer-escalier", nom: t("Régénérer", "Regenerate"), principal: true } ] },
  ];
  var onglet = "generer";
  var choisie = null;
  var dernier = null;
  var formulaireDe = null;
  var minuterie = null;
  var vueSimulation = "plan";
  var requete = 0;
  var poseEnCours = false;
  var textePose = "";
  var PARTIES=[
    {id:"type",nom:t("01 — Typologie","01 — Layout")},
    {id:"matiere",nom:t("02 — Matière et construction","02 — Material and construction")},
    {id:"contexte",nom:t("03 — Contexte Bâtiment","03 — Building context")},
    {id:"geometrie",nom:t("04 — Dimensionnement","04 — Dimensions")},
    {id:"limites",nom:t("06 — Emprise et contraintes","06 — Space and constraints")},
    {id:"garde",nom:t("07 — Garde-corps et mains courantes","07 — Guards and handrails")}
  ];
  var MATIERE=["matiere","materiau","revetement","construction","epaisseurMarche"];
  var LIMITE = ["tremie", "tlong", "tlarg", "epaisseur", "epaisseurMarche", "epaisseurPlancher", "longueurDisponible", "largeurDisponible", "foulee", "blondelCible", "ouverture", "dalle", "echappeeCible"];
  var CONTEXTE = ["usage","fonction","exposition","depart","arrivee","afficherDalles","niveauDepart","niveauArrivee","showFloors","building","exposure","fromLevel","toLevel"];
  var ICONES = {
    droit: "M4 26H14V19H24V12H34V5H46",
    palier: "M4 26H14V20H22V14H34V8H46",
    l: "M5 28V4H45V14H16V28ZM5 21H16M5 13H16M24 4V14M34 4V14",
    u: "M4 28V4H46V28H33V15H17V28ZM4 21H17M4 12H17M33 21H46M33 12H46",
    balance: "M5 28V4H45V14H16V28ZM5 22H16M7 5L16 14M16 4L20 14M31 4V14",
    helicoidal: "M24 17L11 29A19 19 0 1 1 43 18L29 17A5 5 0 1 0 24 17ZM8 9L20 14M18 1L23 11M31 2L27 12M41 8L29 14",
    courbe: "M5 27A26 26 0 0 1 45 5L39 14A15 15 0 0 0 16 28ZM9 15L19 21M17 7L25 16M28 3L31 14",
    divergent: "M4 5H16V14H34V5H46V19H31V28H19V19H4ZM4 12H16M34 12H46M19 24H31",
  };
  var svg = function (nom, attrs) {
    var x = document.createElementNS("http://www.w3.org/2000/svg", nom);
    Object.keys(attrs).forEach(function (k) { x.setAttribute(k, attrs[k]); });
    return x;
  };
  var iconeType = function (type) {
    var x = svg("svg", { viewBox: "0 0 50 32", "aria-hidden": "true", focusable: "false" });
    x.appendChild(svg("path", { d: Object.hasOwn(ICONES, type) ? ICONES[type] : ICONES.droit, fill: "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    return x;
  };
  // Illustrations axonométriques autonomes : aucun moteur 3D ni chargement réseau.
  var vignetteType = function (type) {
    var x = svg("svg", { viewBox: "0 0 120 96", "aria-hidden": "true", focusable: "false", class: "vignette-escalier" });
    var marches = [];
    var rect = function (a,b,w,d,z) { marches.push({ p:[[a,b],[a+w,b],[a+w,b+d],[a,b+d]], z:z }); };
    var vol = function (a,b,n,dx,dy,z) {
      for (var i=0;i<n;i++) rect(a+i*dx,b+i*dy,dx===0?2.4:Math.abs(dx),dy===0?2.4:Math.abs(dy),z+i*.46);
    };
    if (type==="droit") vol(0,0,9,.64,0,.46);
    else if (type==="palier") {vol(0,0,4,.64,0,.46);rect(2.56,0,1.6,2.4,1.84);vol(4.16,0,4,.64,0,2.3);}
    else if (type==="l" || type==="balance") {
      vol(0,0,4,.64,0,.46);
      if(type==="balance") {
        for(var i=0;i<3;i++){var a=i*Math.PI/6,b=(i+1)*Math.PI/6; marches.push({p:[[2.56,2.4],[2.56+2.4*Math.sin(a),2.4-2.4*Math.cos(a)],[2.56+2.4*Math.sin(b),2.4-2.4*Math.cos(b)]],z:2.3+i*.46});}
        vol(2.56,2.4,4,0,.64,3.68);
      } else {rect(2.56,0,2.4,2.4,1.84);vol(2.56,2.4,4,0,.64,2.3);}
    } else if (type==="u") {vol(0,0,4,.64,0,.46);rect(2.56,0,1.5,4.8,1.84);vol(1.92,2.4,4,-.64,0,2.3);}
    else if(type==="helicoidal"||type==="courbe"){
      var r=type==="helicoidal"?.35:1.65, R=type==="helicoidal"?2.5:3.6;
      for(var j=0;j<10;j++){var a=j*.34,b=a+.34; marches.push({p:[[r*Math.cos(a),r*Math.sin(a)],[R*Math.cos(a),R*Math.sin(a)],[R*Math.cos(b),R*Math.sin(b)],[r*Math.cos(b),r*Math.sin(b)]],z:.46*(j+1)});}
    } else {vol(0,2.4,4,.64,0,.46);rect(2.56,0,1.5,7.2,1.84);vol(4.06,0,4,.64,0,2.3);vol(4.06,4.8,4,.64,0,2.3);}
    var projection=function(p,z){return [p[0]*.88-p[1]*.75,(p[0]+p[1])*.32-z];};
    var all=[]; marches.forEach(function(m){m.p.forEach(function(p){all.push(projection(p,m.z),projection(p,m.z-.24));});});
    var minX=Math.min.apply(null,all.map(function(p){return p[0];})),maxX=Math.max.apply(null,all.map(function(p){return p[0];}));
    var minY=Math.min.apply(null,all.map(function(p){return p[1];})),maxY=Math.max.apply(null,all.map(function(p){return p[1];}));
    var k=Math.min(104/(maxX-minX),80/(maxY-minY));
    var point=function(p,z){var q=projection(p,z);return [60+(q[0]-(minX+maxX)/2)*k,48+(q[1]-(minY+maxY)/2)*k].join(",");};
    var polygon=function(points,fill){x.appendChild(svg("polygon",{points:points.join(" "),fill:fill,stroke:"#4b5157","stroke-width":".65","stroke-linejoin":"round"}));};
    marches.sort(function(a,b){return a.p.reduce(function(s,p){return s+p[0]+p[1];},0)/a.p.length-b.p.reduce(function(s,p){return s+p[0]+p[1];},0)/b.p.length;});
    marches.forEach(function(m){
      for(var i=0;i<m.p.length;i++){var a=m.p[i],b=m.p[(i+1)%m.p.length];polygon([point(a,m.z),point(b,m.z),point(b,m.z-.24),point(a,m.z-.24)],i%2?"#69737d":"#9aa1a8");}
      polygon(m.p.map(function(p){return point(p,m.z);}),"#d3c0a6");
    });
    return x;
  };
  // Icônes Tabler outline 3.49.0 (MIT, Paweł Kuna), mêmes chemins que src/modules/sandbox/planche/icones-escaliers.ts.
  var ICONES_TABLER = {
    "box": "M12 3l8 4.5l0 9l-8 4.5l-8 -4.5l0 -9l8 -4.5 M12 12l8 -4.5 M12 12l0 9 M12 12l-8 -4.5",
    "section": "M20 20h.01 M4 20h.01 M8 20h.01 M12 20h.01 M16 20h.01 M20 4h.01 M4 4h.01 M8 4h.01 M12 4h.01 M16 4l0 .01 M4 9a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1l0 -6",
    "calculator": "M4 5a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -14 M8 8a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1v1a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1l0 -1 M8 14l0 .01 M12 14l0 .01 M16 14l0 .01 M8 17l0 .01 M12 17l0 .01 M16 17l0 .01",
    "square-dashed": "M5 3a2 2 0 0 0 -2 2 M19 3a2 2 0 0 1 2 2 M21 19a2 2 0 0 1 -2 2 M5 21a2 2 0 0 1 -2 -2 M9 3h1 M9 21h1 M14 3h1 M14 21h1 M3 9v1 M21 9v1 M3 14v1 M21 14v1",
    "file-export": "M14 3v4a1 1 0 0 0 1 1h4 M11.5 21h-4.5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v5m-5 6h7m-3 -3l3 3l-3 3",
    "list-check": "M3.5 5.5l1.5 1.5l2.5 -2.5 M3.5 11.5l1.5 1.5l2.5 -2.5 M3.5 17.5l1.5 1.5l2.5 -2.5 M11 6l9 0 M11 12l9 0 M11 18l9 0",
    "vector-bezier": "M3 15a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -2 M17 15a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -2 M10 7a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -2 M10 8.5a6 6 0 0 0 -5 5.5 M14 8.5a6 6 0 0 1 5 5.5 M10 8l-6 0 M20 8l-6 0 M2 8a1 1 0 1 0 2 0a1 1 0 1 0 -2 0 M20 8a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    "cut": "M4 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M14 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M9.15 14.85l8.85 -10.85 M6 4l8.85 10.85",
    "json": "M20 16v-8l3 8v-8 M15 8a2 2 0 0 1 2 2v4a2 2 0 1 1 -4 0v-4a2 2 0 0 1 2 -2 M1 8h3v6.5a1.5 1.5 0 0 1 -3 0v-.5 M7 15a1 1 0 0 0 1 1h1a1 1 0 0 0 1 -1v-2a1 1 0 0 0 -1 -1h-1a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1h1a1 1 0 0 1 1 1",
    "file-3d": "M14 3v4a1 1 0 0 0 1 1h4 M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2 M12 13.5l4 -1.5 M8 11.846l4 1.654v4.5l4 -1.846v-4.308l-4 -1.846l-4 1.846 M8 12v4.2l4 1.8",
    "eye": "M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0 M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6",
    "stairs-up": "M22 6h-5v5h-5v5h-5v5h-5 M6 10v-7 M3 6l3 -3l3 3",
    "spiral": "M10 12.057a1.9 1.9 0 0 0 .614 .743c1.06 .713 2.472 .112 3.043 -.919c.839 -1.513 -.022 -3.368 -1.525 -4.08c-2 -.95 -4.371 .154 -5.24 2.086c-1.095 2.432 .29 5.248 2.71 6.246c2.931 1.208 6.283 -.418 7.438 -3.255c1.36 -3.343 -.557 -7.134 -3.896 -8.41c-3.855 -1.474 -8.2 .68 -9.636 4.422c-1.63 4.253 .823 9.024 5.082 10.576c4.778 1.74 10.118 -.941 11.833 -5.59a9.354 9.354 0 0 0 .577 -2.813",
    "list-search": "M11 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M18.5 18.5l2.5 2.5 M4 6h16 M4 12h4 M4 18h4",
    "pencil": "M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4 M13.5 6.5l4 4",
    "stairs": "M22 5h-5v5h-5v5h-5v5h-5",
    "slice": "M3 19l15 -15l3 3l-6 6l2 2a14 14 0 0 1 -14 4",
    "object-scan": "M8 10a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-4 M3 7v-2a2 2 0 0 1 2 -2h2 M3 17v2a2 2 0 0 0 2 2h2 M17 3h2a2 2 0 0 1 2 2v2 M17 21h2a2 2 0 0 0 2 -2v-2"
  };
  // Règle d'or : une icône par commande, jamais partagée ; trait en couleur du texte du bouton.
  var IconeCarteBim = { "modele-3d": "box", "plans-coupes": "section", quantitatifs: "calculator", tremies: "square-dashed",
    "ifc-json": "file-export", controles: "list-check", "modifier-forme": "vector-bezier" };
  var icone = function (nom) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("class", "icone");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    s.dataset.tabler = nom;
    var p = document.createElementNS(ns, "path");
    p.setAttribute("d", ICONES_TABLER[nom]);
    s.appendChild(p);
    return s;
  };
  var btn = function (label, nomIcone) {
    var x = document.createElement("button");
    x.type = "button";
    x.textContent = label;
    if (nomIcone && ICONES_TABLER[nomIcone]) x.prepend(icone(nomIcone));
    return x;
  };
  var dessinerTypes = function (champ, select) {
    var groupe = document.createElement("div");
    groupe.className = "typologies";
    groupe.setAttribute("role", "group");
    groupe.setAttribute("aria-label", champ.libelle);
    champ.choix.forEach(function (o) {
      var b = btn(o.libelle);
      b.prepend(vignetteType(o.valeur));
      b.dataset.typologie = o.valeur;
      b.setAttribute("aria-pressed", String(o.valeur === select.value));
      b.disabled = o.inactif === true || typeof o.motif === "string";
      if (o.motif) {
        b.title = o.motif;
        b.setAttribute("aria-label", o.libelle + " — " + o.motif);
      }
      b.addEventListener("click", function () {
        if (select.value === o.valeur) return;
        select.value = o.valeur;
        groupe.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x.dataset.typologie === o.valeur)); });
        select.dispatchEvent(new Event("change"));
      });
      groupe.appendChild(b);
    });
    return groupe;
  };
  var modeleSchema = function (traits) {
    // Le worker ne fournit que des coordonnées numériques, jamais du HTML ou des chemins SVG arbitraires.
    if (!Array.isArray(traits)) return null;
    var propres = traits.slice(0, 200).filter(function (tr) {
      return Array.isArray(tr) && tr.length >= 2 && tr.length <= 160 && tr.every(function (p) {
        return Array.isArray(p) && p.length === 2 && p.every(function (x) { return Number.isFinite(x) && Math.abs(x) < 1000000; });
      });
    });
    if (!propres.length) return null;
    var minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    propres.forEach(function (tr) { tr.forEach(function (p) {
      minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]);
    }); });
    var taille = Math.max(maxx - minx, maxy - miny);
    if (!(taille > 0)) return null;
    var largeur = (maxx - minx) / taille * 84, hauteur = (maxy - miny) / taille * 84;
    var x = svg("svg", { viewBox: "0 0 100 112", "aria-hidden": "true", focusable: "false" });
    propres.forEach(function (tr) {
      var points = tr.map(function (p) { return ((100 - largeur) / 2 + (p[0] - minx) / taille * 84) + "," + ((100 - hauteur) / 2 + (maxy - p[1]) / taille * 84); });
      x.appendChild(svg("polyline", { points: points.join(" "), fill: "none", stroke: "currentColor", "stroke-width": "1.25", "stroke-linejoin": "round" }));
    });
    var texteCote=function(a,b,c){var txt=svg("text",{x:a,y:b,"font-size":"5","text-anchor":"middle",fill:"#30363b"});txt.textContent=c;return txt;};
    var cote=function(v){return v.toLocaleString(en?"en":"fr",{maximumFractionDigits:3})+" m";};
    var gauche=(100-largeur)/2,droite=gauche+largeur,bas=(100+hauteur)/2;
    x.appendChild(svg("path",{d:"M"+gauche+" "+(bas+3)+"H"+droite+" M"+gauche+" "+(bas+1)+"v4 M"+droite+" "+(bas+1)+"v4",stroke:"#59636b","stroke-width":".5",fill:"none"}));
    x.appendChild(texteCote(50,bas+9,cote(maxx-minx)));
    x.appendChild(texteCote(50,108,t("Hauteur / profondeur : ","Height / depth: ")+cote(maxy-miny)));
    return x;
  };
  var numeroSimulation = function(v) { return Number(String(v).replace(",", ".")); };
  var exempleSimulation = { hauteur:"5.50", nombre:"32", giron:"0.28625", largeur:"1.50", hauteurCible:"0.175", epaisseurMarche:"0.04", modeHauteur:"fixe", materiau:"beton", usage:"enseignement", fonction:"principal", exposition:"interieur" };
  // Rien d'inventé à la pose : l'exemple ne sert qu'à l'aperçu. Ses déclarations (matière, usage, fonction, exposition),
  // l'orientation et ses dimensions (nombre de marches, giron, largeur, épaisseur, hauteur cible ; revue de A sur #890,
  // P6) restent « non renseignées » à la pose tant que l'utilisateur ne les a pas saisies ou retouchées.
  var DECLARATIONS_EXEMPLE = ["materiau", "usage", "fonction", "exposition", "implantationAngle", "nombre", "giron", "largeur", "epaisseurMarche", "hauteurCible"];
  // La hauteur à franchir d'exemple n'est pas une déclaration effacée à la pose (les niveaux la confirment), mais sa
  // provenance est gardée : un nombre de contremarches déduit d'elle reste une valeur d'exemple (revue de A, 3e lecture).
  var PROVENANCE_EXEMPLE = DECLARATIONS_EXEMPLE.concat(["hauteur"]);
  var exemplesNonTouches = {};
  // Champs saisis ou réglés dans ce document : la provenance relue ensuite ne peut plus les remarquer comme exemple,
  // même si l'état qui la porte arrive après la saisie (Worker lent, clics rapprochés).
  var saisis = {};
  var provenanceRelue = false;
  var appliquerExemple = function () {
    Object.entries(exempleSimulation).forEach(function ([id, valeur]) {
      var champ = el("champ-" + id);
      if (!champ) return;
      if (champ.tagName === "SELECT" && !Array.from(champ.options).some(function (o) { return o.value === valeur && !o.disabled; })) return;
      champ.value = valeur;
      exemplesNonTouches[id] = true;
    });
    provenanceRelue = true;
  };
  /** Saisie transmise à une pose : celle du formulaire, sans les déclarations venues de l'exemple et non retouchées. */
  var valeursPose = function () {
    var v = lireValeurs();
    DECLARATIONS_EXEMPLE.forEach(function (id) { if (exemplesNonTouches[id] && Object.hasOwn(v, id)) v[id] = ""; });
    return v;
  };
  // Réouverture de la carte : le Worker a gardé les valeurs ; la marque « exemple non retouché » est relue avec elles,
  // une fois par document, pour qu'aucune valeur d'exemple ne parte à la pose comme une saisie.
  var relireProvenance = function (e) {
    if (provenanceRelue || !e || !Array.isArray(e.exemples)) return;
    provenanceRelue = true;
    e.exemples.forEach(function (id) { if (PROVENANCE_EXEMPLE.indexOf(id) >= 0 && !saisis[id]) exemplesNonTouches[id] = true; });
  };
  /** Dimensions de pose encore tirées de l'exemple (aucune saisie ni réglage). */
  var dimensionsExemplePose = function (valeurs) {
    var r = ["largeur", "nombre", "giron"].filter(function (id) { return exemplesNonTouches[id]; });
    if (valeurs.modeHauteur === "cible" && exemplesNonTouches.hauteurCible && r.indexOf("nombre") < 0) r.push("hauteurCible");
    if (valeurs.modeHauteur === "cible" && exemplesNonTouches.hauteur && r.indexOf("nombre") < 0) r.push("hauteur");
    return r;
  };
  var exempleInitialise = false;
  var regulateurs = null;
  var recalculerNombre=function(){var mode=el("champ-modeHauteur"),c=el("champ-hauteurCible"),h=el("champ-hauteur"),n=el("champ-nombre");if(mode&&mode.value==="cible"&&c&&h&&n&&numeroSimulation(c.value)>0&&numeroSimulation(h.value)>0){n.value=String(Math.max(2,Math.round(numeroSimulation(h.value)/numeroSimulation(c.value))));if(exemplesNonTouches.hauteurCible||exemplesNonTouches.hauteur)exemplesNonTouches.nombre=true;else delete exemplesNonTouches.nombre;}};
  var synchroniserRegulateurs = function () {
    recalculerNombre();
    if (!regulateurs) return;
    var h=el("champ-hauteur"),n=el("champ-nombre"),g=el("champ-giron"),w=el("champ-largeur");
    if(!h||!n||!g||!w)return;
    var valeurs=[numeroSimulation(h.value),numeroSimulation(n.value),100*(2*numeroSimulation(h.value)/numeroSimulation(n.value)+numeroSimulation(g.value)),numeroSimulation(w.value)];
    regulateurs.forEach(function(r,i){
      var v=valeurs[i];
      r.sortie.textContent=Number.isFinite(v)&&v>0?v.toLocaleString(en?"en":"fr",{maximumFractionDigits:i===1?0:2})+(i===1?"":i===2?" cm":" m"):"—";
      if(Number.isFinite(v)&&v>0){
        // Le curseur de contremarches reste dans la plage prise en charge par le Worker,
        // même si une saisie manuelle ou le calcul par hauteur cible dépasse cette plage.
        r.input.min=String(i===1?r.min:Math.min(r.min,v));
        r.input.max=String(i===1?r.max:Math.max(r.max,v));
        r.input.value=String(v);
      }
    });
  };
  var ajouterRegulateurs = function(f) {
    var spec=[
      ["hauteur",t("Hauteur à franchir","Total rise"),.5,6,.01],
      ["nombre",t("Nombre de contremarches","Risers"),2,40,1],
      ["blondel",t("Valeur de Blondel","Blondel value"),50,75,.25],
      ["largeur",t("Largeur de l’escalier","Stair width"),.5,3,.05]
    ];
    var sec=document.createElement("section");sec.className="section-parametres regulateurs";
    var titre=document.createElement("h2");titre.textContent=t("Réglages interactifs","Interactive controls");sec.appendChild(titre);
    var note=document.createElement("p");note.className="aide";note.textContent=t("Exemple modifiable : les valeurs de simulation ne sont ni des données du projet ni des règles. Les niveaux réels sont confirmés lors de la pose.","Editable example: simulation values are neither project data nor rules. Actual levels are confirmed at placement.");sec.appendChild(note);
    regulateurs=spec.map(function(s){
      var row=document.createElement("div");row.className="regulateur";
      var label=document.createElement("label");label.textContent=s[1];label.htmlFor="regulateur-"+s[0];
      var sortie=document.createElement("output");sortie.htmlFor=label.htmlFor;
      var input=document.createElement("input");input.type="range";input.id=label.htmlFor;input.min=s[2];input.max=s[3];input.step=s[4];
      input.addEventListener("input",function(){
        var H=el("champ-hauteur"),N=el("champ-nombre"),G=el("champ-giron"),W=el("champ-largeur");
        var oldB=100*(2*numeroSimulation(H.value)/numeroSimulation(N.value)+numeroSimulation(G.value));
        var v=Number(input.value),B=s[0]==="blondel"?v:oldB;
        if(s[0]==="hauteur"){H.value=String(v);delete exemplesNonTouches.hauteur;}
        if(s[0]==="nombre"){N.value=String(v);if(el("champ-modeHauteur"))el("champ-modeHauteur").value="fixe";}
        recalculerNombre();
        if(s[0]==="largeur")W.value=String(v);
        if(s[0]!=="largeur"&&Number.isFinite(B)) G.value=String(Math.round((B/100-2*numeroSimulation(H.value)/numeroSimulation(N.value))*1e8)/1e8);
        // Revue de A (P6) : un réglage du curseur est une adoption explicite des valeurs qu'il écrit.
        if(s[0]==="largeur")delete exemplesNonTouches.largeur;else{delete exemplesNonTouches.giron;if(s[0]==="nombre")delete exemplesNonTouches.nombre;}
        if(s[0]==="largeur")saisis.largeur=true;else{saisis.giron=true;if(s[0]==="nombre"||s[0]==="hauteur")saisis[s[0]]=true;}
        synchroniserRegulateurs();
        clearTimeout(minuterie);requete++;
        minuterie=setTimeout(function(){appeler("etat");},60);
      });
      row.appendChild(label);row.appendChild(sortie);row.appendChild(input);sec.appendChild(row);
      return {input:input,sortie:sortie,min:s[2],max:s[3]};
    });
    var reset=btn(t("Réinitialiser l’exemple","Reset example"));
    reset.addEventListener("click",function(){appliquerExemple();synchroniserRegulateurs();clearTimeout(minuterie);appeler("etat");});
    sec.appendChild(reset);f.appendChild(sec);synchroniserRegulateurs();
  };
  // Une notification ou le résultat de la simulation ne doit pas déplacer
  // la cible entre l’appui et le clic, ni reconstruire le formulaire de pose.
  var pointeur = null, clavier = false, poseFormeEnCours = false;
  var etatDiffere = null, simulationDifferee = false;
  // Boutons d’action protégés pendant un geste, à la souris comme au clavier (Tab puis Entrée ou Espace).
  var ZONES_ACTIONS = "#onglets button, #actions-etudes-natives button, #barre button, #apercu-natif button, #vues-simulation button";
  var renduSuspendu = function () {
    return pointeur !== null || clavier || poseEtudeEnCours || poseFormeEnCours;
  };
  var reprendreRendu = function () {
    if (renduSuspendu()) return;
    var etat = etatDiffere, simulation = simulationDifferee;
    etatDiffere = null;
    simulationDifferee = false;
    if (etat && etat.onglet === onglet) montrer(etat);
    else if (simulation && dernier && dernier.onglet === onglet) dessinerSimulation(dernier);
  };
  document.addEventListener("pointerdown", function (ev) {
    var cible = ev.target.closest && ev.target.closest(ZONES_ACTIONS);
    if (!cible) derniereCible = null;
    if (ev.isPrimary && ev.button === 0 && cible) {
      pointeur = ev.pointerId;
    }
  }, true);
  // Clavier : Entrée active au keydown, Espace au keyup. Entre les deux, aucune notification ne reconstruit le bouton.
  document.addEventListener("keydown", function (ev) {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.closest && ev.target.closest(ZONES_ACTIONS)) clavier = true;
  }, true);
  var finirTouche = function () {
    if (!clavier) return;
    clavier = false;
    requestAnimationFrame(reprendreRendu);
  };
  document.addEventListener("keyup", function (ev) { if (ev.key === "Enter" || ev.key === " ") requestAnimationFrame(finirTouche); }, true);
  window.addEventListener("blur", finirTouche);
  // Un rendu reconstruit les boutons : le focus clavier est rendu au bouton équivalent, jamais perdu sur le corps de page.
  var derniereCible = null;
  var decrireBouton = function (b) {
    var zone = b.closest("#onglets, #actions-etudes-natives, #barre, #apercu-natif, #vues-simulation");
    var cles = Object.keys(b.dataset).sort();
    return { zone: zone && zone.id, cles: cles.join(" "), valeurs: cles.map(function (k) { return b.dataset[k]; }).join(" "), texte: b.textContent };
  };
  document.addEventListener("focusin", function (ev) {
    var b = ev.target.closest && ev.target.closest(ZONES_ACTIONS);
    derniereCible = b ? decrireBouton(b) : null;
  });
  // Un rafraîchissement ne rend le focus que si la carte l’a encore : quand la Planche (vue, autre panneau) a le focus,
  // le corps du cadre est actif sans que la carte soit focalisée, et le reprendre détournerait le clavier (Ctrl+Z…).
  // Seule la fin d’une pose lancée depuis la carte le rend sans condition (le dialogue de l’hôte l’avait pris).
  var rendreFocus = function (apresPose) {
    var actif = document.activeElement;
    if (!derniereCible || (actif && actif !== document.body && actif.isConnected)) return;
    if (apresPose !== true && !document.hasFocus()) return;
    var zone = derniereCible.zone && el(derniereCible.zone);
    if (!zone || zone.hidden) return;
    var candidats = Array.prototype.slice.call(zone.querySelectorAll("button"));
    var memes = candidats.filter(function (b) { var d = decrireBouton(b); return d.cles === derniereCible.cles && d.valeurs === derniereCible.valeurs; });
    var cible = derniereCible.cles ? memes[0] : memes.filter(function (b) { return b.textContent === derniereCible.texte; })[0];
    if (cible && !cible.disabled) cible.focus({ preventScroll: true });
  };
  var finirAppui = function (ev) {
    if (pointeur === null || (ev.type !== "blur" && ev.pointerId !== pointeur)) return;
    pointeur = null;
    // Laisser le clic de ce geste s’exécuter avant la prochaine peinture.
    requestAnimationFrame(reprendreRendu);
  };
  document.addEventListener("pointerup", finirAppui, true);
  document.addEventListener("pointercancel", finirAppui, true);
  // Un relâchement hors du cadre ne lui envoie pas toujours pointerup.
  document.addEventListener("pointermove", function (ev) {
    if (!ev.buttons) finirAppui(ev);
  }, true);
  window.addEventListener("blur", finirAppui);
  var cleSimulationEtude="",resultatSimulationEtude=null;
  var dessinerSimulation = function (e) {
    if (renduSuspendu()) { simulationDifferee = true; return; }
    var sec = el("simulation");
    var champ = e.formulaire.find(function (c) { return c.id === "type"; });
    sec.hidden = !champ || (onglet !== "generer" && onglet !== "rouvrir");
    sec.setAttribute("aria-busy", "false");
    if (sec.hidden) return;
    synchroniserRegulateurs();
    var type = el("champ-type").value;
    var simulation = e.simulation || {};
    // Hélicoïdal et courbe sur rayon : le paquet calcule lui-même la simulation, sans demande à l'hôte.
    var simulationPaquet=onglet==="generer"&&simulation.source==="paquet";
    if(simulationPaquet){cleSimulationEtude="";resultatSimulationEtude=simulation;}
    else if(onglet==="generer"&&Object.hasOwn(typesEtude,type)){
      var cle=JSON.stringify(lireValeurs());
      if(cle!==cleSimulationEtude){cleSimulationEtude=cle;resultatSimulationEtude=null;
        fadi.action("poser-etude-native",{mode:"simulation",type:type,conception:lireValeurs()}).then(function(s){if(cle===cleSimulationEtude&&cle===JSON.stringify(lireValeurs())&&onglet==="generer"){resultatSimulationEtude=s;if(dernier)dessinerSimulation(dernier);}},function(){if(cle===cleSimulationEtude){resultatSimulationEtude={erreur:"indisponible"};if(dernier)dessinerSimulation(dernier);}});
      }
      sec.setAttribute("aria-busy", String(!resultatSimulationEtude));
      if(resultatSimulationEtude)simulation=resultatSimulationEtude;
    }
    var apercu = el("apercu-natif");
    var native = simulation.previsualisation;
    apercu.textContent = "";
    var poserDroitDisponible = type === "droit" && onglet === "generer" && Number.isFinite(simulation.largeur) && Number.isFinite(simulation.nombre);
    apercu.hidden = !native && !poserDroitDisponible;
    if (native) {
      var lancer = btn(native.libelle || t("Prévisualiser dans la Planche", "Preview in Planche"), "eye");
      lancer.disabled = typeof native.action !== "string" || !native.action || !!native.motif;
      if (!lancer.disabled) lancer.addEventListener("click", function () { appeler(native.action); });
      apercu.appendChild(lancer);
      if (lancer.disabled) {
        var motif = document.createElement("small");
        motif.textContent = native.motif || t("Non disponible", "Unavailable");
        apercu.appendChild(motif);
      }
    }
    if (poserDroitDisponible) {
      var poserDroit = btn(t("Poser un droit lié aux niveaux", "Place a straight stair between levels"), "stairs-up");
      var etatPose = document.createElement("small");
      poserDroit.dataset.poserDroit = "";
      etatPose.id = "etat-pose-droit";
      etatPose.setAttribute("role", "status");
      poserDroit.disabled = poseEnCours;
      etatPose.textContent = textePose;
      poserDroit.addEventListener("click", poserDroitCourant);
      apercu.appendChild(poserDroit);
      apercu.appendChild(etatPose);
    }
    el("titre-simulation").textContent = t("Simulation", "Simulation");
    var barre = el("vues-simulation");
    barre.setAttribute("aria-label", t("Vues de la simulation", "Simulation views"));
    if (!barre.childElementCount) [
      ["plan", t("Plan", "Plan")], ["coupe", t("Coupe", "Section")], ["detail", t("Marche", "Tread")], ["tableau", t("Tableau", "Schedule")], ["indicateurs", t("Indicateurs", "Indicators")],
    ].forEach(function (v) {
      var b = btn(v[1]);
      b.dataset.vueSimulation = v[0];
      b.addEventListener("click", function () { vueSimulation = v[0]; if (dernier) dessinerSimulation(dernier); });
      barre.appendChild(b);
    });
    barre.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.vueSimulation === vueSimulation)); });
    var zone = el("schema-simulation");
    zone.textContent = "";
    var note = el("legende-simulation");
    var source = el("source-simulation");
    source.hidden = !simulationPaquet || !!simulation.erreur;
    source.querySelector("strong").textContent = t("Calcul du paquet Escaliers, hors ligne", "Stairs package calculation, offline");
    source.querySelector("span").textContent = t("Mêmes marches que la Planche ; aucune demande à l’hôte.", "Same treads as Planche; no request to the host.");
    if(onglet==="generer"&&Object.hasOwn(typesEtude,type)&&(!resultatSimulationEtude||resultatSimulationEtude.erreur)){
      note.textContent=resultatSimulationEtude?t("Étude non calculable : vérifiez les paramètres.","Study cannot be calculated: check parameters.")+" ("+resultatSimulationEtude.erreur+")":t("Calcul natif en cours…","Native calculation…");return;
    }
    if(vueSimulation==="tableau"){
      var table=document.createElement("table"),head=document.createElement("tr");
      [t("Rang","Rise"),t("Altitude (m)","Level (m)"),t("Surface (m²)","Area (m²)")].forEach(function(v){cellule(head,v,"",true);});table.appendChild(head);
      (simulation.tableau||[]).forEach(function(q){var row=document.createElement("tr");[q.rang,q.altitude,q.surface].forEach(function(v){cellule(row,v===null?"—":typeof v==="number"?v.toLocaleString(en?"en":"fr",{maximumFractionDigits:3}):String(v),"n");});table.appendChild(row);});
      zone.appendChild(table);note.textContent=t("Nomenclature des surfaces nominales.","Nominal surface schedule.");
    } else if (vueSimulation === "indicateurs") {
      var mesures = Array.isArray(simulation.indicateurs) ? simulation.indicateurs : Object.hasOwn(typesEtude,type)&&Number.isFinite(simulation.surfaceM2)?[{libelle:t("Surface nominale","Nominal area"),valeur:simulation.surfaceM2.toFixed(3)+" m²"},{libelle:t("Volume nominal","Nominal volume"),valeur:simulation.volumeM3.toFixed(3)+" m³"},{libelle:t("Giron","Going"),valeur:simulation.giron.toFixed(3)+" m"}]:e.resultats;
      var r = document.createElement("dl"); r.className = "resultats";
      mesures.forEach(function (m) {
        var dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = m.libelle;
        dd.textContent = m.valeur || t("Non évalué", "Not assessed");
        if (m.ton) dd.className = m.ton;
        r.appendChild(dt); r.appendChild(dd);
      });
      zone.appendChild(r);
      note.textContent = mesures.length ? t("Indicateurs du calcul ; les contrôles non renseignés ne sont pas évalués.", "Calculation indicators; missing checks are not assessed.") : t("Non évalué : renseignez les paramètres.", "Not assessed: enter the parameters.");
    } else {
      // Un état asynchrone d'un autre type n'est jamais montré sous la sélection courante.
      var traits = simulation[vueSimulation];
      if (vueSimulation === "plan" && !traits && Array.isArray(simulation.marches)) {
        traits = simulation.marches.slice(0, 200).filter(function (m) { return m && Array.isArray(m.contour) && m.contour.length >= 3 && m.contour.length < 160; })
          .map(function (m) { return m.contour.concat([m.contour[0]]); });
      }
      var figure = (!simulation.type || simulation.type === type) && modeleSchema(traits);
      if (figure) zone.appendChild(figure);
      else if (vueSimulation === "plan") zone.appendChild(vignetteType(type));
      note.textContent = figure && vueSimulation === "coupe" && simulation.coupeDeveloppee
        ? (simulation.voleesProfil === 2
          ? t("Coupe développée sur la ligne de foulée. Après le palier, même profil pour les deux volées.", "Developed section along the walking line. Both flights share the same profile after the landing.")
          : t("Coupe développée sur la ligne de foulée, sans coupe du bâtiment.", "Developed section along the walking line, not a building section."))
        : figure ? t("Schéma 2D coté du calcul ; la géométrie 3D reste dans la Planche.", "Dimensioned 2D calculation diagram; 3D geometry remains in Planche.")
        : vueSimulation === "plan" ? t("Pictogramme de typologie, non coté. La géométrie 3D reste dans la Planche.", "Undimensioned type icon. 3D geometry remains in Planche.")
          : t("Coupe non évaluée avec ces paramètres.", "Section not assessed with these parameters.");
    }
  };
  var dessinerCarteBim = function (carte) {
    var sec = el("carte-bim");
    var actions = el("actions-carte-bim");
    actions.textContent = "";
    sec.hidden=false;
    if(!carte||!Array.isArray(carte.commandes)||!carte.commandes.length)carte={titre:t("Objet Escalier BIM","BIM stair object"),description:t("Sélectionnez un escalier natif pour les actions sur l’objet.","Select a native stair for object actions."),commandes:[["modele-3d","Modèle 3D","3D model"],["plans-coupes","Plans et coupes","Plans and sections"],["quantitatifs","Quantitatifs","Quantities"],["tremies","Trémies","Openings"],["ifc-json","IFC / JSON","IFC / JSON"],["controles","Contrôles","Checks"]].map(function(v){return {id:v[0],libelle:t(v[1],v[2]),motif:t("Objet natif requis","Native object required")};})};
    el("titre-carte-bim").textContent = carte.titre || t("Carte objet escalier BIM", "BIM stair object card");
    var p = el("description-carte-bim");
    p.textContent = carte.description || "";
    p.hidden = !carte.description;
    carte.commandes.forEach(function (commande) {
      var bloc = document.createElement("div");
      var b = btn(commande.libelle, IconeCarteBim[commande.id]);
      b.dataset.commandeBim = commande.id;
      var dispo = typeof commande.action === "string" && !!commande.action && !commande.motif;
      b.disabled = !dispo;
      if (dispo) b.addEventListener("click", function () { appeler(commande.action); });
      bloc.appendChild(b);
      if (!dispo) {
        var indispo = document.createElement("small");
        indispo.textContent = commande.motif || t("Non disponible", "Unavailable");
        bloc.appendChild(indispo);
      }
      actions.appendChild(bloc);
    });
  };
  var erreur = function (e) {
    el("erreur").textContent = e && e.message ? e.message : String(e);
    el("erreur").hidden = false;
  };
  var lireValeurs = function () {
    var v = {};
    Array.prototype.forEach.call(el("formulaire").elements, function (c) { if (c.name) v[c.name] = c.value; });
    return v;
  };
  // Valeurs dont le Worker a accusé réception (sa réponse à l'action qui les portait), ou qu'il a lui-même envoyées. Un
  // champ dont la valeur à l'écran en diffère porte une saisie qu'il ne connaît pas encore : un état plus ancien, arrivé
  // entre-temps, ne la remplace jamais.
  var valeursConnues = {};
  var accuser = function (valeurs) { Object.assign(valeursConnues, valeurs); };
  /** Avant un nouveau dessin du même formulaire : saisies pas encore reçues par le Worker, champ actif et son curseur. */
  var releverSaisie = function () {
    var enAttente = {};
    var valeurs = lireValeurs();
    Object.keys(valeurs).forEach(function (id) { if (valeurs[id] !== valeursConnues[id]) enAttente[id] = valeurs[id]; });
    var actif = document.activeElement;
    var tenu = actif && actif.name && el("formulaire").contains(actif) && document.hasFocus();
    return { enAttente: enAttente, actif: tenu ? actif.id : null, debut: tenu && actif.type === "text" ? actif.selectionStart : null, fin: tenu && actif.type === "text" ? actif.selectionEnd : null };
  };
  /** Après le dessin : la frappe en cours continue dans le même champ, au même endroit. */
  var reprendreSaisie = function (saisie) {
    var champ = saisie.actif && el(saisie.actif);
    if (!champ) return;
    champ.focus({ preventScroll: true });
    if (saisie.debut !== null && champ.type === "text") champ.setSelectionRange(saisie.debut, saisie.fin);
  };
  var etatPoseDroit = function (texte) {
    textePose = texte;
    var etiquette = el("etat-pose-droit");
    if (etiquette) etiquette.textContent = texte;
    var bouton = el("apercu-natif").querySelector("[data-poser-droit]");
    if (bouton) bouton.disabled = poseEnCours;
  };
  var poserDroitCourant = async function () {
    if (poseEnCours || onglet !== "generer") return;
    clearTimeout(minuterie);
    var valeurs = lireValeurs();
    if (valeurs.type !== "droit") return;
    // Revue de A sur #890 (P6) : la pose prend largeur, nombre et giron du calcul ; ils ne peuvent pas venir de l'exemple.
    // En mode « hauteur cible », un nombre déduit d'une hauteur cible d'exemple reste une valeur d'exemple.
    if (dimensionsExemplePose(valeurs).length) {
      etatPoseDroit(t("Dimensions de l’exemple non retouchées : saisissez ou réglez la largeur, le nombre de marches et le giron avant de poser.", "Example dimensions not changed: enter or adjust the width, the number of steps and the going before placing."));
      return;
    }
    var id = ++requete;
    poseEnCours = true;
    etatPoseDroit(t("Vérification des paramètres…", "Checking the parameters…"));
    var refuse = t("Paramètres de pose invalides ou modifiés. Vérifiez la saisie puis réessayez.", "Placement parameters are invalid or changed. Check the fields and try again.");
    try {
      // Recalculer avec la saisie lue au clic, pas avec le schéma précédemment rendu ni le dernier debounce.
      // La provenance part avec les valeurs : sans elle, le Worker garderait des saisies marquées comme valeurs d'exemple.
      var courant = await fadi.action("etat", Object.assign({ langue: fadi.langue, onglet: "generer", valeurs: valeurs }, provenanceRelue ? { exemples: Object.keys(exemplesNonTouches) } : {}));
      accuser(valeurs);
      var propos = courant && courant.simulation;
      var champs = courant && courant.formulaire;
      var correspond = Array.isArray(champs) && ["type", "hauteur", "nombre", "giron", "largeur"].every(function (cle) {
        return champs.some(function (champ) { return champ.id === cle && champ.valeur === valeurs[cle]; });
      });
      if (id !== requete || onglet !== "generer" || JSON.stringify(lireValeurs()) !== JSON.stringify(valeurs) || !correspond || !propos ||
          !Number.isFinite(propos.largeur) || propos.largeur <= 0 || !Number.isInteger(propos.nombre) || propos.nombre < 2 ||
          !Number.isFinite(propos.giron) || propos.giron <= 0) {
        etatPoseDroit(refuse);
        return;
      }
      montrer(courant);
      var r = await fadi.action("poser-droit-natif",Object.assign({largeur:propos.largeur,contremarches:propos.nombre,giron:propos.giron},valeurs.modeHauteur!==undefined?{hauteur:propos.hauteur,conception:valeursPose()}:{}));
      etatPoseDroit(r && r.annule ? "" : t("Escalier droit implanté", "Straight stair placed"));
    } catch (e) {
      etatPoseDroit(e && e.message ? e.message : t("Pose non disponible", "Placement unavailable"));
    } finally {
      poseEnCours = false;
      etatPoseDroit(textePose);
      rendreFocus(true);
    }
  };
  var appeler = function (nom, donnees) {
    el("erreur").hidden = true;
    var d = donnees || {};
    d.langue = fadi.langue;
    d.onglet = onglet;
    d.valeurs = lireValeurs();
    // Provenance gardée par le Worker : une réouverture de la carte relit quelles déclarations viennent encore de l'exemple.
    // Seulement une fois la provenance relue (ou l'exemple posé) dans ce document : jamais une liste vide par défaut.
    if (provenanceRelue) d.exemples = Object.keys(exemplesNonTouches);
    var id = ++requete;
    return fadi.action(nom, d).then(function (e) { accuser(d.valeurs); if (id === requete && e && e.onglet === onglet) montrer(e); }, function (e) { if (id === requete) erreur(e); });
  };
  var dessinerOnglets = function () {
    var barre = el("onglets");
    // Une notification entre pointerdown et click ne doit pas détacher la cible.
    ONGLETS.forEach(function (o, index) {
      var actif = o.id === onglet ? "true" : "false";
      var existant = barre.children[index];
      if (existant) {
        existant.setAttribute("aria-selected", actif);
        return;
      }
      var x = document.createElement("button");
      x.type = "button";
      x.setAttribute("role", "tab");
      x.setAttribute("aria-selected", actif);
      x.textContent = o.nom;
      x.addEventListener("click", function () {
        if (o.id === onglet) return;
        clearTimeout(minuterie);
        changerOngletEtude(o.id);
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
      if(onglet==="generer"&&b.action==="generer-escalier"&&el("champ-type")&&Object.hasOwn(typesEtude,el("champ-type").value))return;
      if (onglet === "rouvrir" && droitNatifRelu && b.action === "regenerer-escalier") return;
      var x = document.createElement("button");
      x.type = "button";
      x.textContent = b.nom;
      if (b.principal) x.className = "principal";
      if (b.ligne) x.disabled = !choisie;
      x.addEventListener("click", function () {
        if (b.ligne) { if (choisie) appeler(b.action, { id: choisie }); }
        else appeler(b.action).then(function () { formulaireDe = null; appeler("etat"); });
      });
      barre.appendChild(x);
    });
    var forme = el("champ-type") && el("champ-type").value;
    if (onglet === "generer" && ["palier", "l", "u", "balance", "helicoidal", "courbe"].indexOf(forme) >= 0) {
      var natif = btn(forme === "courbe" ? t("Prévisualiser depuis la courbe sélectionnée", "Preview from selected curve") : t("Prévisualiser l’escalier natif", "Preview native stair"), "stairs");
      natif.dataset.poserFormeNative = "";
      natif.addEventListener("click", function () {
        if (poseFormeEnCours) return;
        var donnees = valeursPose();
        poseFormeEnCours = true;
        barre.setAttribute("aria-busy", "true");
        natif.disabled = true;
        fadi.action("poser-forme-escalier-native", {conception: donnees}).then(function(r) {
          if (natif.isConnected) el("etat-etudes-natives").textContent = r && r.change ? t("Escalier natif implanté", "Native stair placed") : t("Pose annulée", "Placement cancelled");
          if (natif.isConnected) el("etudes-natives").hidden = false;
        }, function(e) {
          if(natif.isConnected) erreur(e);
        }).finally(function () {
          poseFormeEnCours = false;
          natif.disabled = false;
          reprendreRendu();
          rendreFocus(true);
          barre.setAttribute("aria-busy", "false");
        });
      });
      barre.appendChild(natif);
    }
    if(onglet==="generer"||onglet==="rouvrir"){
      [["importer-conception",t("Importer JSON","Import JSON")],["exporter-conception",t("Exporter JSON","Export JSON")],["exporter-marches",t("Exporter CSV des marches","Export tread CSV")]].forEach(function(a){var b=btn(a[1]);b.addEventListener("click",function(){if(a[0]==="importer-conception")formulaireDe=null;appeler(a[0]);});barre.appendChild(b);});
    }
  };
  // Le formulaire n'est redessiné qu'au changement d'onglet ou de champs : la saisie en cours n'est jamais écrasée.
  // Rouvrir : un autre escalier choisi change la clé, et ses paramètres remplacent ceux du précédent.
  // Le même formulaire redessiné (libellés ou choix d'une autre typologie) garde la saisie pas encore reçue et le curseur.
  var dessinerFormulaire = function (champs, objet) {
    var f = el("formulaire");
    var base = onglet + ":" + (objet || "") + ":";
    var cle = base + champs.map(function (c) {
      return c.id + ":" + c.libelle + ":" + (c.choix ? c.choix.map(function (o) { return [o.valeur, o.libelle, o.motif, o.inactif].join("/"); }).join(";") : "");
    }).join(",");
    if (formulaireDe === cle) return;
    var saisie = formulaireDe !== null && formulaireDe.indexOf(base) === 0 ? releverSaisie() : { enAttente: {}, actif: null };
    formulaireDe = cle;
    f.textContent = "";
    regulateurs = null;
    var carte = onglet === "generer" || onglet === "rouvrir";
    var parties = {};
    var partie = function (id) {
      if (!parties[id]) {
        var group = document.createElement("details");
        group.open = ["type","matiere","contexte","geometrie"].indexOf(id)>=0;
        var titre = document.createElement("summary");
        titre.textContent = PARTIES.find(function (p) { return p.id === id; }).nom;
        group.className = "section-parametres";
        var grille = document.createElement("div");
        grille.className = "grille-parametres";
        group.appendChild(titre); group.appendChild(grille);
        parties[id] = { group: group, grille: grille };
      }
      return parties[id].grille;
    };
    f.classList.toggle("formulaire-carte", carte);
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
          op.disabled = o.inactif === true || typeof o.motif === "string";
          i.appendChild(op);
        });
        i.addEventListener("change", function () {
          saisis[c.id] = true;
          delete exemplesNonTouches[c.id];
          clearTimeout(minuterie);
          recalculerNombre();
          appeler("etat");
        });
      } else {
        i = document.createElement("input");
        i.type = "text";
        i.inputMode = CONTEXTE.indexOf(c.id) >= 0 ? "text" : "decimal";
        i.addEventListener("input", function () {
          saisis[c.id] = true;
          delete exemplesNonTouches[c.id];
          clearTimeout(minuterie);
          if (onglet === "generer") el("simulation").setAttribute("aria-busy", "true");
          // Invalide les réponses en vol dès la saisie, indépendamment de la temporisation d'affichage.
          requete++;
          synchroniserRegulateurs();
          minuterie = setTimeout(function () { appeler("etat"); }, 300);
        });
      }
      i.id = "champ-" + c.id;
      i.name = c.id;
      i.value = c.valeur;
      accuser({ [c.id]: i.value });
      if (Object.hasOwn(saisie.enAttente, c.id)) {
        i.value = saisie.enAttente[c.id];
        // Un choix que la nouvelle liste n'offre plus revient à la valeur du Worker, jamais à un champ sans choix.
        if (c.choix && i.selectedIndex < 0) i.value = c.valeur;
      }
      var cible=carte?partie(c.id==="type"?"type":["gardeCote","gardeHauteur"].indexOf(c.id)>=0?"garde":MATIERE.indexOf(c.id)>=0?"matiere":CONTEXTE.indexOf(c.id)>=0?"contexte":LIMITE.indexOf(c.id)>=0?"limites":"geometrie"):f;
      cible.appendChild(l);
      cible.appendChild(i);
      if (carte && c.id === "type" && c.choix) {
        l.hidden = true;
        i.hidden = true;
        cible.appendChild(dessinerTypes(c, i));
      }
    });
    if (carte) PARTIES.forEach(function (p) { if (parties[p.id]) f.appendChild(parties[p.id].group); });
    f.hidden = champs.length === 0;
    if (onglet === "generer" && ["hauteur","nombre","giron","largeur"].every(function(k){return !!el("champ-"+k);})) {
      if (!exempleInitialise) {
        exempleInitialise=true;
        if (["hauteur","nombre","giron","largeur"].every(function(k){return !el("champ-"+k).value.trim();})) {
          appliquerExemple();
          // Calcul uniquement, jamais une commande de création.
          clearTimeout(minuterie);minuterie=setTimeout(function(){if(onglet==="generer")appeler("etat");},0);
        }
      }
      ajouterRegulateurs(f);
    }
    reprendreSaisie(saisie);
  };
  var typesEtude = {
    courbe: t("Courbe", "Curved"),
    helicoidal: t("Hélicoïdal", "Helical"),
    divergent: t("Double volée divergente", "Bifurcating"),
  };
  var materiauxDeclares = {
    beton: t("Béton", "Concrete"), bois: t("Bois", "Timber"), acier: t("Acier", "Steel"),
    pierre:t("Pierre","Stone"),verre:t("Verre","Glass"),mixte: t("Mixte", "Mixed"), autre: t("Autre", "Other"),
  };
  var contextesDeclares = { interieur: t("Intérieur", "Interior"), exterieur: t("Extérieur", "Exterior") };
  var lireDeclarationsEtude = function (r) {
    var lignes = [];
    if (Object.hasOwn(materiauxDeclares, r.materiau)) lignes.push(t("Matériau déclaré", "Declared material") + " : " + materiauxDeclares[r.materiau]);
    if (Object.hasOwn(contextesDeclares, r.contexte)) lignes.push(t("Contexte déclaré", "Declared context") + " : " + contextesDeclares[r.contexte]);
    if (!lignes.length) return "";
    return " · " + lignes.join(" · ") + " · " + t("Les déclarations ne modifient pas l’apparence du modèle.", "Declarations do not change the model appearance.");
  };
  var usagesDroit = {
    habitation: t("Habitation", "Residential"), bureaux: t("Bureaux", "Offices"), enseignement: t("Enseignement", "Education"),
    "commerce-hotellerie": t("Commerce / hôtellerie", "Retail / hospitality"), sante: t("Santé", "Healthcare"),
    industrie: t("Industrie", "Industrial"), mixte: t("Mixte", "Mixed-use"), autre: t("Autre", "Other"),
  };
  var expositionsDroit = {
    interieur: t("Intérieur", "Interior"), "exterieur-abrite": t("Extérieur abrité", "Sheltered exterior"),
    "exterieur-expose": t("Extérieur exposé", "Exposed exterior"),
  };
  var lireContexteDroit = function (c) {
    var inconnu = t("Non évalué", "Not assessed");
    var nonRenseigne = t("Non renseigné", "Not provided");
    var cote = new Intl.NumberFormat(en ? "en" : "fr", { maximumFractionDigits: 3 });
    var niveau = function (n) {
      var nom = n && typeof n.nom === "string" && n.nom ? n.nom : inconnu;
      return nom + " (" + (n && Number.isFinite(n.solFiniM) ? cote.format(n.solFiniM) + " m" : inconnu) + ")";
    };
    var materiau = !c.materiau ? nonRenseigne : c.materiau.nom || inconnu;
    return [
      t("Niveau fini de départ", "Start finished level") + " : " + niveau(c.depart),
      t("Niveau fini d’arrivée", "Arrival finished level") + " : " + niveau(c.arrivee),
      t("Matériau déclaré", "Declared material") + " : " + materiau,
      t("Usage du bâtiment", "Building use") + " : " + (Object.hasOwn(usagesDroit, c.usage) ? usagesDroit[c.usage] : nonRenseigne),
      t("Exposition déclarée", "Declared exposure") + " : " + (Object.hasOwn(expositionsDroit, c.exposition) ? expositionsDroit[c.exposition] : nonRenseigne),
      t("Les déclarations ne modifient pas l’apparence du modèle.", "Declarations do not change the model appearance."),
    ].join(" · ");
  };
  // La réponse native survit au renouvellement du formulaire par le Worker.
  var poseEtudeEnCours = false, recuEtude = "", sessionEtude = 0;
  var changerOngletEtude = function (suivant) {
    if (suivant !== onglet && (suivant === "generer" || onglet === "generer")) {
      sessionEtude++;
      recuEtude = "";
    }
  };
  var montrerPoseEtude = function () {
    if (onglet !== "generer") return;
    var actions = el("actions-etudes-natives"), type = el("champ-type");
    var formeEtude = !!type && Object.hasOwn(typesEtude, type.value);
    // Même si le dernier état du Worker revient à un type historique, garder le reçu
    // de l’opération déjà traitée, sans réafficher une commande indisponible.
    el("etudes-natives").hidden = !formeEtude && !recuEtude;
    actions.hidden = !formeEtude;
    el("aide-etudes-natives").hidden = !formeEtude;
    el("etat-etudes-natives").textContent = recuEtude;
    var bouton = actions.querySelector("[data-poser-etude]");
    if (bouton) bouton.disabled = poseEtudeEnCours;
    if (type) type.disabled = poseEtudeEnCours;
  };
  var etudeOnglet = null;
  var droitNatifRelu = false;
  var afficherEtudesNatives = function () {
    var section = el("etudes-natives");
    var selectionType = el("champ-type");
    // Le bouton Poser relit le type au clic. Conserver la cible, même si la
    // notification du type précédent arrive après le choix de la courbe.
    section.hidden=onglet!=="rouvrir"&&(onglet!=="generer"||!selectionType||!Object.hasOwn(typesEtude,selectionType.value));
    // Une forme sans étude masque aussi les actions. À la prochaine ouverture,
    // le même onglet doit reconstruire ses actions au lieu de les laisser masquées.
    if (section.hidden) etudeOnglet = null;
    if (section.hidden || etudeOnglet === onglet) { montrerPoseEtude(); return; }
    etudeOnglet = onglet;
    droitNatifRelu = false;
    el("titre-etudes-natives").textContent = t("Implantation et réouverture natives", "Native placement and reopening");
    el("aide-etudes-natives").textContent = t(
      "Marches et paliers dans la Planche. Supports et garde-corps non validés. Pas de trémie ni d’IFC pour ces formes.",
      "Treads and landings in Planche. Supports and guards are not certified. No opening or IFC for these shapes.");
    var actions = el("actions-etudes-natives");
    var statut = el("etat-etudes-natives");
    actions.textContent = "";
    statut.textContent = "";
    actions.hidden = false;
    el("aide-etudes-natives").hidden = false;
    var estPose = onglet === "generer";
    var bouton = btn(estPose ? t("Poser l’étude dans la Planche", "Place study in Planche") : t("Lire l’escalier natif sélectionné", "Read selected native stair"), estPose ? "spiral" : "list-search");
    if (estPose) bouton.dataset.poserEtude = "";
    var modifierDroit;
    bouton.addEventListener("click", function () {
      if (modifierDroit) { modifierDroit.remove(); modifierDroit = null; }
      droitNatifRelu = false;
      dessinerBoutons();
      if (estPose) {
        if (poseEtudeEnCours || onglet !== "generer") return;
        // Relire le choix visible : le formulaire d’origine peut déjà avoir été reconstruit.
        var liste = el("champ-type"), typeCourant = liste && liste.value;
        if (!Object.hasOwn(typesEtude, typeCourant)) {
          recuEtude = t("Choisissez une forme d’étude et réessayez.", "Choose a study shape and try again.");
          montrerPoseEtude();
          return;
        }
        var session = sessionEtude;
        poseEtudeEnCours = true;
        section.setAttribute("aria-busy", "true");
        recuEtude = "";
        montrerPoseEtude();
        var recevoir = function (texte) { if (session === sessionEtude) recuEtude = texte; };
        fadi.action("poser-etude-native", { type: typeCourant, conception: valeursPose() }).then(function (r) {
          recevoir(r && r.annule === true ? t("Pose annulée", "Placement cancelled")
            : r && r.annule === false ? t("Étude implantée", "Study placed")
            : t("Étude non disponible", "Study unavailable"));
        }, function (e) {
          recevoir(e && e.message ? e.message : t("Étude non disponible", "Study unavailable"));
        }).finally(function () {
          poseEtudeEnCours = false;
          reprendreRendu();
          montrerPoseEtude();
          rendreFocus(true);
          section.setAttribute("aria-busy", "false");
        });
        return;
      }
      bouton.disabled = true;
      statut.textContent = "";
      fadi.action("lire-etude-native", {}).then(function (r) {
        if (!bouton.isConnected) return;
        if (r && r.type === "droit" && r.contexteDroit && typeof r.contexteDroit === "object") {
          droitNatifRelu = true;
          dessinerBoutons();
          var coteDroit = new Intl.NumberFormat(en ? "en" : "fr", { maximumFractionDigits: 4 });
          var cote = function (fr, an, v) {
            return t(fr, an) + " : " + (Number.isFinite(v) ? coteDroit.format(v) + " m" : t("Non évaluée", "Not assessed"));
          };
          statut.textContent = [
            t("Escalier droit", "Straight stair"),
            lireContexteDroit(r.contexteDroit),
            cote("Hauteur posée", "Built rise", r.hauteurM),
            cote("Hauteur des niveaux actuels", "Current level rise", r.hauteurNiveauxM),
            cote("Hauteur de contremarche posée", "Built riser height", r.contremarcheM),
            r.contremarches + " " + t("contremarches", "risers"),
            cote("Longueur de volée", "Flight run", r.longueurM),
            cote("Giron", "Going", r.gironM),
            cote("Largeur", "Width", r.largeurM),
            cote("Paillasse", "Waist slab", r.paillasseM),
            r.geometrie === "intacte" ? t("Géométrie intacte", "Geometry intact") : t("Géométrie modifiée", "Geometry changed"),
          ].join(" · ");
          if (r.cibleEdition) {
            modifierDroit = btn(t("Modifier l’escalier natif", "Edit native stair"), "pencil");
            modifierDroit.dataset.modifierDroitNatif = "";
            modifierDroit.addEventListener("click", function () {
              var action = modifierDroit;
              bouton.disabled = true;
              action.disabled = true;
              fadi.action("modifier-droit-natif", r.cibleEdition).then(function (reponse) {
                if (!action.isConnected || !reponse || reponse.annule || !reponse.change) return;
                bouton.disabled = false;
                bouton.click();
              }, function (e) {
                if (action.isConnected) statut.textContent = e && e.message ? e.message : t("Modification refusée", "Edit declined");
              }).finally(function () {
                if (action.isConnected) {
                  action.disabled = false;
                  bouton.disabled = false;
                }
              });
            });
            actions.appendChild(modifierDroit);
          }
        } else if (r && r.formeParametrable) {
          statut.textContent = t("Escalier natif", "Native stair") + " · " + r.type + " · " + r.contremarches + " " + t("contremarches", "risers");
          if (r.cibleEditionForme) {
            modifierDroit = btn(t("Modifier l’escalier natif", "Edit native stair"), "vector-bezier");
            modifierDroit.dataset.modifierFormeNative = "";
            modifierDroit.addEventListener("click", function () {
              var action=modifierDroit;
              action.disabled=true;
              fadi.action("modifier-forme-escalier-native",r.cibleEditionForme).then(function(reponse){
                if(action.isConnected&&reponse&&reponse.change)bouton.click();
              },function(e){
                if(action.isConnected)statut.textContent=e&&e.message?e.message:t("Modification refusée","Edit declined");
              }).finally(function(){if(action.isConnected)action.disabled=false;});
            });
            actions.appendChild(modifierDroit);
          } else statut.textContent += " · " + t("Géométrie modifiée ou édition indisponible", "Geometry changed or edit unavailable");
        } else if (r && Object.hasOwn(typesEtude, r.type)) {
          statut.textContent = typesEtude[r.type] + " · " + r.contremarches + " " + t("contremarches", "risers") + " · "
            + r.hauteurM + " m · " + (r.geometrie === "intacte" ? t("géométrie intacte", "geometry intact") : t("géométrie ou niveaux modifiés", "geometry or levels changed"))
            + lireDeclarationsEtude(r)
            + (typeof r.libelleGarde === "string" && r.libelleGarde ? " · " + r.libelleGarde : "");
        }
      }, function (e) {
        if (bouton.isConnected) statut.textContent = e && e.message ? e.message : t("Étude non disponible", "Study unavailable");
      }).finally(function () {
        bouton.disabled = false;
      });
    });
    actions.appendChild(bouton);
    montrerPoseEtude();
  };
  var cellule = function (tr, texte, classe, entete) {
    var td = document.createElement(entete ? "th" : "td");
    td.textContent = texte;
    if (classe) td.className = classe;
    tr.appendChild(td);
  };
  var montrer = function (e) {
    if (!e) return;
    if (renduSuspendu() && !e.navigation) {
      if (e.onglet === onglet) etatDiffere = e;
      return;
    }
    etatDiffere = null;
    dernier = e;
    relireProvenance(e);
    if (e.onglet && e.onglet !== onglet) {
      changerOngletEtude(e.onglet);
      onglet = e.onglet;
      formulaireDe = null;
    }
    choisie = e.choisie || null;
    dessinerOnglets();
    dessinerFormulaire(e.formulaire, e.cleFormulaire);
    dessinerSimulation(e);
    dessinerCarteBim(e.carteBim);
    afficherEtudesNatives();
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
      tr.className = l.genre + (l.choisi ? " choisi" : "");
      // La dernière colonne porte le résultat : colorée selon son état.
      l.cellules.forEach(function (c, i) {
        var classe = i === n - 1 || (n === 4 && i === 2) ? l.ton || "" : "";
        // Les nombres s'alignent à droite.
        if (i > 0 && /^[\d\s,.–-]+( c?m)?$/.test(c)) classe += " n";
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
    el("pagination").hidden = e.pages <= 1;
    el("page").textContent = "Page " + (e.page + 1) + " / " + e.pages;
    el("precedente").disabled = e.page <= 0;
    el("suivante").disabled = e.page >= e.pages - 1;
    dessinerBoutons();
  };
  var montrerSansFocus = montrer, simulationSansFocus = dessinerSimulation;
  montrer = function (e) { montrerSansFocus(e); rendreFocus(); };
  dessinerSimulation = function (e) { simulationSansFocus(e); rendreFocus(); };
  el("formulaire").addEventListener("submit", function (ev) { ev.preventDefault(); appeler("etat"); });
  el("precedente").addEventListener("click", function () { if (dernier) appeler("page", { page: dernier.page - 1 }); });
  el("suivante").addEventListener("click", function () { if (dernier) appeler("page", { page: dernier.page + 1 }); });
  dessinerOnglets();
  dessinerBoutons();
  fadi.surDonnees(function (e) {
    // Un rafraîchissement de la sélection peut arriver après un changement
    // d’onglet. Seule une commande explicite peut alors imposer un autre onglet.
    if (e && !e.navigation && e.onglet !== onglet) return;
    montrer(e);
  });
  appeler("etat");
})();
