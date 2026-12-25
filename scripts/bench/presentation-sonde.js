// Sonde du banc de présentation (X-358), posée dans une copie du fichier hors ligne publié par Fadi : le lecteur mesuré est
// celui du produit, inchangé. Elle relève l'arrivée de la première image, puis les images de chaque plan demandé.
// Résultat : `window.__mesurePresentation`, et un panneau à recopier ou à photographier quand `data-affiche` vaut « oui ».
(() => {
  const script = document.currentScript;
  const plansMax = Number(script.dataset.plans), duree = Number(script.dataset.duree);
  const vues = (script.dataset.vues ?? "").split(",").filter(Boolean).map(Number);
  const attendre = (condition) => new Promise((ok) => {
    const essayer = () => {
      const v = condition();
      if (v) ok(v);
      else requestAnimationFrame(essayer);
    };
    essayer();
  });
  const rang = (valeurs, part) => valeurs[Math.min(valeurs.length - 1, Math.floor(valeurs.length * part))];
  const mesurerImages = (ms) => new Promise((ok) => {
    const ecarts = [];
    let debut = null, avant = null;
    const image = (t) => {
      if (avant !== null) ecarts.push(t - avant);
      debut ??= t;
      avant = t;
      if (t - debut < ms) return void requestAnimationFrame(image);
      const tries = ecarts.toSorted((a, b) => a - b);
      ok({ imagesParSeconde: +((ecarts.length * 1000) / (t - debut)).toFixed(1), imageMedianeMs: +rang(tries, 0.5).toFixed(1), image95Ms: +rang(tries, 0.95).toFixed(1) });
    };
    requestAnimationFrame(image);
  });
  const carteGraphique = () => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "non évaluée";
  };
  const montrer = (r) => {
    const zone = document.createElement("div");
    zone.style.cssText = "position:fixed;inset:12px;z-index:9999;overflow:auto;padding:16px;background:#fff;color:#111;font:15px/1.5 system-ui";
    const mesure = (nom, m) => `${nom} : ${String(m.imagesParSeconde).replace(".", ",")} images par seconde, 95 sur 100 en ${String(m.image95Ms).replace(".", ",")} ms ou moins`;
    zone.textContent = [
      "Mesure terminée", `Première image : ${(r.premiereImageMs / 1000).toFixed(1).replace(".", ",")} s`, mesure("Arrivée", r.arrivee),
      ...r.plans.map((x) => mesure(`Plan ${x.plan}`, x)),
      `Version : ${r.versionInitiale === "complete" ? "complète" : "allégée"} au début, ${r.versionFinale === "complete" ? "complète" : "allégée"} à la fin`,
      `Écran : ${r.ecran.largeur} × ${r.ecran.hauteur}, densité ${r.ecran.densite}`, `Carte graphique : ${r.carteGraphique}`,
    ].join("\n");
    zone.style.whiteSpace = "pre-wrap";
    document.body.append(zone);
  };
  void (async () => {
    const lecteur = await attendre(() => document.querySelector("[data-planche-lecteur='pret'][data-planche-lecteur-camera]"));
    const premiereImageMs = Math.round(performance.now());
    const carte = carteGraphique();
    const version = () => document.querySelector("[data-planche-lecteur]").getAttribute("data-planche-lecteur-version");
    const versionInitiale = version();
    // Le lecteur juge sa fluidité pendant ses deux premières secondes : les plans se mesurent après sa décision.
    const arrivee = await mesurerImages(3000);
    await attendre(() => document.querySelector("[data-planche-lecteur='pret'][data-planche-lecteur-camera]"));
    const total = lecteur.querySelectorAll("[data-planche-lecteur-point]").length;
    const choisis = vues.length ? vues : [...new Set(Array.from({ length: Math.min(plansMax, total) }, (_, i, l) => Math.round((i * (total - 1)) / Math.max(1, Math.min(plansMax, total) - 1)) + 1))];
    const plans = [];
    for (const plan of choisis) {
      document.querySelector(`[data-planche-lecteur-point='${plan}']`).click();
      plans.push({ plan, ...(await mesurerImages(duree)) });
    }
    const r = {
      ecran: { largeur: innerWidth, hauteur: innerHeight, densite: devicePixelRatio }, carteGraphique: carte,
      premiereImageMs, versionInitiale, versionFinale: version(), arrivee, plansTotal: total, plans,
    };
    window.__mesurePresentation = r;
    if (script.dataset.affiche === "oui") montrer(r);
  })();
})();
