/** Relève le zoom et son heure dès la mutation du DOM, même si Chromium retarde le prochain rendu. */
export async function observerZoomArriere(page, zoomAvant, action) {
  const suivi = await page.evaluateHandle((avant) => {
    const carte = document.querySelector("main.gd-carte");
    const etat = { camera: null, arreter: () => observateur.disconnect() };
    const observateur = new MutationObserver(() => {
      const zoom = carte.getAttribute("data-gd-zoom");
      if (zoom && Number(zoom) < Number(avant)) {
        etat.camera = { zoom, depuis: Date.now() };
        observateur.disconnect();
      }
    });
    observateur.observe(carte, { attributes: true, attributeFilter: ["data-gd-zoom"] });
    return etat;
  }, zoomAvant);
  try {
    await action();
    const camera = await page.waitForFunction((etat) => etat.camera, suivi, { timeout: 5_000 });
    try {
      return await camera.jsonValue();
    } finally {
      await camera.dispose();
    }
  } finally {
    await suivi.evaluate((etat) => etat.arreter());
    await suivi.dispose();
  }
}

/** Attend et retourne l’observation qui satisfait P3-4, sans relire ensuite le DOM. */
export async function attendreEtatCoucheAuZoom(page, coucheId, zoom, timeout = 10_000) {
  const observation = await page.waitForFunction(({ coucheId, zoom }) => {
    const zoomObserve = document.querySelector("main.gd-carte")?.getAttribute("data-gd-zoom");
    const etats = document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-etats-couches") ?? "";
    const couches = etats.split(/\s+/);
    if (zoomObserve !== zoom || !couches.includes(`${coucheId}:ok`) || couches.some((etat) => etat.endsWith(":vide"))) {
      return false;
    }
    return { zoom: zoomObserve, etats };
  }, { coucheId, zoom }, { timeout });
  try {
    return await observation.jsonValue();
  } finally {
    await observation.dispose();
  }
}

/** Attend que le moteur ait oublié l’état de la couche masquée avant le dernier zoom. */
export async function attendreRetraitEtatCouche(page, coucheId, timeout = 10_000) {
  const retrait = await page.waitForFunction((id) => {
    const etats = document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-etats-couches");
    return etats !== null && etats !== undefined && !etats.split(/\s+/).some((etat) => etat.startsWith(`${id}:`));
  }, coucheId, { timeout });
  await retrait.dispose();
}

/** Associe une réponse de synthèse à une nouvelle requête de la caméra attendue. */
export async function observerRelectureVue(page, coucheId, empriseAvant, action) {
  const requetes = new WeakSet();
  const relever = (requete) => {
    const url = new URL(requete.url());
    const emprise = url.searchParams.get("bbox");
    if (url.pathname === `/geodata/api/couches/${coucheId}/vue` && emprise && emprise !== empriseAvant) {
      requetes.add(requete);
    }
  };
  page.on("request", relever);
  try {
    const cameraAtteinte = Promise.resolve().then(action);
    const [reponse] = await Promise.all([
      page.waitForResponse(async (r) => {
        const requete = r.request();
        if (!requetes.has(requete)) return false;
        const { depuis } = await cameraAtteinte;
        return requete.timing().startTime >= depuis;
      }, { timeout: 15_000 }).catch((erreur) => {
        if (erreur.name !== "TimeoutError") throw erreur;
        return null;
      }),
      cameraAtteinte,
    ]);
    return reponse;
  } finally {
    page.off("request", relever);
  }
}
