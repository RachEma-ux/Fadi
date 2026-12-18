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

/** Lit l’emprise WGS 84 demandée dans une URL de synthèse. */
export function empriseDemandeeVue(url) {
  const valeurs = new URL(url).searchParams.get("bbox")?.split(",");
  if (valeurs?.length !== 4 || valeurs.some((v) => !v.trim() || !Number.isFinite(Number(v)))) return null;
  const emprise = valeurs.map(Number);
  return emprise[0] < emprise[2] && emprise[1] < emprise[3] && emprise[1] > -90 && emprise[3] < 90 ? emprise : null;
}

/**
 * Emprise que l’API renvoie pour une emprise demandée : `/couches/:id/vue` la borne au monde Web Mercator
 * (même règle que `bornerEmprise` de @parcours/geodata-model). Une vue très élargie dépasse ±180° / ±85,05°.
 */
export function empriseServieVue(emprise) {
  if (!emprise) return null;
  const [o, s, e, n] = emprise;
  const bornee = [Math.max(-180, o), Math.max(-85.05, s), Math.min(180, e), Math.min(85.05, n)];
  return bornee[0] < bornee[2] && bornee[1] < bornee[3] ? bornee : null;
}

const RADIAN = Math.PI / 180;
const latitudeMercator = (latitude) => Math.asinh(Math.tan(latitude * RADIAN));

function axeDuZoom(min, max, minAvant, maxAvant, facteur, precision) {
  return min < minAvant && max > maxAvant
    && Math.abs((min + max) - (minAvant + maxAvant)) <= 2 * precision
    && Math.abs((max - min) - (maxAvant - minAvant) * facteur) <= (1 + facteur) * precision;
}

/** Pour les zooms arrière de cette recette, le centre et les dimensions de la carte restent fixes. */
function empriseDuZoom(emprise, vueAvant, zoom) {
  const [ouest, sud, est, nord] = emprise;
  const [ancienOuest, ancienSud, ancienEst, ancienNord] = vueAvant.emprise;
  const ecartZoom = (Math.round(Number(vueAvant.zoom) * 100) - Math.round(Number(zoom) * 100)) / 100;
  if (!Number.isInteger(ecartZoom) || ecartZoom <= 0) return false;
  // Chaque clic enlève un niveau entier. À centre fixe, les deux axes Mercator doublent par niveau.
  // /vue arrondit chaque coordonnée à 6 décimales. La projection dilate la tolérance en latitude.
  const facteur = 2 ** ecartZoom;
  const precisionEmprise = 0.000001;
  const latitudeMax = Math.max(Math.abs(sud), Math.abs(nord));
  const precisionLatitude = precisionEmprise * RADIAN / Math.cos((latitudeMax + precisionEmprise) * RADIAN);
  return axeDuZoom(ouest, est, ancienOuest, ancienEst, facteur, precisionEmprise)
    && axeDuZoom(latitudeMercator(sud), latitudeMercator(nord), latitudeMercator(ancienSud), latitudeMercator(ancienNord), facteur, precisionLatitude);
}

/** Armer l’observation avant l’action et attribuer la réponse par l’emprise du zoom atteint. */
export async function observerRelectureVue(page, coucheId, vueAvant, action) {
  const requetes = new WeakSet();
  const relever = (requete) => {
    const url = new URL(requete.url());
    if (requete.method() === "GET" && url.pathname === `/geodata/api/couches/${coucheId}/vue`) {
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
        const emprise = empriseDemandeeVue(requete.url());
        const zoom = await cameraAtteinte;
        return !!emprise && (!vueAvant || empriseDuZoom(emprise, vueAvant, zoom));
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
