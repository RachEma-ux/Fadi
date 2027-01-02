/**
 * Implantation MapLibre GL JS 6.12.0 du moteur de GeoData (D-GD-03), chargée à la demande par `import()` : la famille
 * « maplibre » est interdite dans le bundle initial (contrôle du découpage, `carte-morceaux.ts`). Tuiles vectorielles des
 * couches servies par `/geodata/api/tuiles` (autorisées au serveur), fond neutre par défaut ; une valeur absente est grise
 * ET hachurée, jamais confondue avec zéro ; l'objet sélectionné a un contour épais (la couleur n'est pas le seul signe).
 */
import { MESSAGES_EXPORT_CARTE as messagesExport } from "../panneaux/export-carte/messages";
import { AttributionControl, Map as CarteMapLibre, Marker, Popup, ScaleControl, setWorkerUrl, type ExpressionSpecification, type FilterSpecification, type GeoJSONSource, type ImageSource, type MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, FeatureCollection } from "geojson";
import urlWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { cameraArrondie, compterClic, COULEUR_ABSENTE, epaisseurContour, ordreAffichage, originalColorgramPalette, POLICE_ETIQUETTES, resolvePalette, zoomSurGrappe, type Composition, type SerieClics, INCLINAISON_MAX } from "@parcours/geodata-model";
import { adresseCourbes, adresseEtiquettes, adresseGlyphes, adresseRaster, adresseTuiles, adresseTuilesHauteur, adresseTuilesTerrain, type Fond } from "../client";
import type { AffichageTerrain, DonneesAffichage, EtatCouche, EvenementsMoteur, MoteurCarte, ObjetDesigne, OutilCarte } from "./moteur";

import { imageHachures } from "./hachures";
import { COTE_IMAGE_MAX } from "../taille-image";
import { sourceARecreer } from "./source-couche";
import { calqueZoneColorgram, peintureZoneColorgram } from "./colorgram-peinture";

setWorkerUrl(urlWorker);

const PREFIXE = "gd-couche-";
const FOND_NEUTRE = "#eef2f0";
/** Carte d'arrivée (P1) : source et calques hors composition (jamais enregistrés, jamais exportés). */
const SOURCE_ACCUEIL = "gd-accueil";
const CALQUES_ACCUEIL = ["gd-accueil-remplissage", "gd-accueil-contour"] as const;
/** Signes de l'analyse de site (P13) : calques hors composition. */
const CALQUE_TAMPON = "gd-tampon-mesure-contour";
/** T12-3 : bornage du jeu de contexte (tireté de l'accent, comme l'emprise d'un champ). */
const CALQUE_BORNAGE = "gd-bornage-jeu";
const CALQUE_BORNAGE_ZONES = "gd-bornage-jeu-zones";
const CALQUES_SITE = ["gd-site-cercle", "gd-site-point"] as const;
/** Emprises des versions publiées d'une sous-famille (matrice de disponibilité, SU-4) : calque hors composition. */
const CALQUES_EMPRISES = ["gd-emprises-remplissage", "gd-emprises-trait"] as const;
/** Bâti lu en volume : le même calque est peint par la palette (`renduColorgram3D`). */
const CALQUE_BATI_3D = "gd-osm-bati-3d";
/** Inclinaison de la vue 3D, en degrés. */
const INCLINAISON_3D = 55;
/** GEO-OSM : calques du contexte OpenStreetMap lu à l'emprise. */
const CALQUES_OSM = ["gd-osm-mailles", "gd-osm-vegetation", "gd-osm-eau", "gd-osm-eau-cours", "gd-osm-eau-intermittente", "gd-osm-bati", "gd-osm-bati-trait", CALQUE_BATI_3D, "gd-osm-voirie-halo", "gd-osm-voirie", "gd-osm-voirie-non-evaluee", "gd-osm-blocs"] as const;
/** Image des valeurs dessinée dans le navigateur (aucune tuile, aucun fournisseur) ; null sans contexte de dessin. */
function imageEnPng(image: { largeur: number; hauteur: number; rgba: Uint8ClampedArray }): string | null {
  const toile = document.createElement("canvas");
  toile.width = image.largeur; toile.height = image.hauteur;
  const ctx = toile.getContext("2d");
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.largeur, image.hauteur), 0, 0);
  return toile.toDataURL("image/png");
}
/** Site privé (SU-3) : surface, contour, point et périmètres ; masqués à l'export (jamais dans une image). */
const CALQUES_CHAMP = ["gd-champ-image", "gd-champ-emprise"] as const;
const CALQUES_SITE_PRIVE = ["gd-site-prive-surface", "gd-site-prive-contour", "gd-site-prive-point", "gd-site-prive-perimetres", "gd-site-prive-visee"] as const;

/** Cercle géodésique approché (64 sommets) d'un rayon en mètres autour d'un point WGS 84 (signe seulement, aucune mesure). */
function cercleSite(lon: number, lat: number, rayonM: number): number[][] {
  const dLat = rayonM / 111_320;
  const dLon = rayonM / (111_320 * Math.max(Math.cos((lat * Math.PI) / 180), 1e-6));
  return Array.from({ length: 65 }, (_, i) => { const a = (2 * Math.PI * (i % 64)) / 64; return [lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]; });
}
/** Image du motif de la valeur absente (P10). */
const IMAGE_HACHURES = "gd-hachures-absente";

export function creerMoteur(conteneur: HTMLElement, composition: Composition, ev: EvenementsMoteur,
  cadreFixe?: readonly [number, number, number, number],
): MoteurCarte {
  const carte = new CarteMapLibre({
    container: conteneur,
    // Glyphes des libellés servis par Fadi (D-GD-24) : demandés seulement quand un libellé est affiché.
    style: { version: 8, glyphs: adresseGlyphes(), sources: {}, layers: [{ id: "gd-fond-neutre", type: "background", paint: { "background-color": FOND_NEUTRE } }] },
    center: [composition.camera.lon, composition.camera.lat],
    zoom: composition.camera.zoom,
    bearing: cadreFixe ? 0 : composition.camera.cap,
    pitch: cadreFixe ? 0 : composition.camera.inclinaison ?? 0,
    maxPitch: INCLINAISON_MAX,
    interactive: !cadreFixe,
    attributionControl: false,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    // Image exportée jusqu'à 8 000 pixels de côté (GEO-105) ; le dessin se réduit seul à ce que l'appareil accepte.
    maxCanvasSize: [COTE_IMAGE_MAX + 100, COTE_IMAGE_MAX + 100],
    maxZoom: cadreFixe ? 24 : 18,
    // Le double-clic (et la double-tape) ne zoome jamais : les clics rapides sélectionnent les niveaux (D-GD-34) ;
    // le zoom reste possible par les boutons, la molette et le pincement.
    doubleClickZoom: false,
  });
  if (cadreFixe) {
    // Même cadrage Mercator que diagrammeZone, avec sa marge de 10 sur 220.
    const ajuster = () => {
      const [ouest, sud, est, nord] = cadreFixe;
      carte.fitBounds([[ouest, sud], [est, nord]], {
        padding: conteneur.clientWidth / 22, duration: 0, bearing: 0,
      });
    };
    ajuster();
    carte.on("resize", ajuster);
  }
  const attribution = new AttributionControl({ compact: false, customAttribution: [] });
  // Zoom, nord et plein écran : barre d'outils verticale de la page (BarreOutilsCarte), pas de contrôle MapLibre.
  carte.addControl(new ScaleControl({ unit: "metric", maxWidth: 120 }), "bottom-right");
  carte.addControl(attribution, "bottom-right");
  if (!cadreFixe) carte.keyboard.enable();

  let pret = false;
  let en3D = false;
  let globeVoulu = false;
  /** Globe choisi pour la carte (GEO-128), distinct du globe de Source qui l'emporte tant qu'il est montré. */
  let globeCarte = !cadreFixe && composition.camera.projection === "globe";
  let tamponActif: readonly (readonly [number, number])[] | null = null;
  let bornageActif: readonly (readonly [number, number])[] | null = null;
  // Étiquette du bornage (élément de page, jamais dans l'image) et masquage d'export en cours : un calque ajouté pendant
  // un export masqué naît masqué (aucune fenêtre où il entrerait dans l'image).
  let etiquetteBornage: Marker | null = null;
  let masqueExport = false;
  let enAttente: (() => void) | null = null;
  let outil: OutilCarte = "navigation";
  let serieClics: SerieClics | null = null;
  let sommets: [number, number][] = [];
  // GWS-473 : mesure terminée (distance, surface) gardée dessinée jusqu'au tracé suivant, au changement d'outil ou à l'annulation.
  let mesureTerminee: { outil: OutilCarte; sommets: [number, number][] } | null = null;
  let couchesAffichees: string[] = [];
  /** Sources vectorielles servies en grappes (D-GD-40) : changer de mode recrée la source (adresse de tuiles différente). */
  const sourcesRegroupees = new Map<string, boolean>();
  let fondCourant = "neutre";

  const poserSourcesLocales = () => {
    for (const id of ["gd-zones", "gd-trace", "gd-territoire", "gd-entite", "gd-terrain-couvertures", "gd-terrain-repere"]) {
      if (!carte.getSource(id)) carte.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    }
  };
  const signalerPose = () => {
    const c = carte.getCenter(), inclinaison = Number(carte.getPitch().toFixed(1));
    return {
      lon: Number(c.lng.toFixed(6)), lat: Number(c.lat.toFixed(6)), zoom: Number(carte.getZoom().toFixed(2)), cap: Number(carte.getBearing().toFixed(1)),
      ...(inclinaison ? { inclinaison } : {}), ...(globeCarte ? { projection: "globe" as const } : {}),
    };
  };
  const projeter = (globe: boolean) => {
    carte.setProjection({ type: globe ? "globe" : "mercator" });
    carte.setSky(globe ? { "sky-color": "#c6dcdf", "horizon-color": "#e8f3f3", "fog-color": "#e8f3f3", "atmosphere-blend": 0.35 } : { "atmosphere-blend": 0 });
  };
  const reprendreRendu = () => {
    poserSourcesLocales();
    if (globeVoulu || globeCarte) projeter(true);
    pret = true;
    enAttente?.();
    enAttente = null;
    ev.surEmprise?.();
  };
  carte.on("load", reprendreRendu);
  /** Vrai pendant une image de taille choisie : la vue de l'écran n'a pas changé, rien n'est signalé. */
  let tailleProvisoire = false;
  /** Vue de la personne, rendue après un export fait avec un site privé actif (cadrage arrondi le temps de l'image). */
  let vuePersonne: { retablir(): void } | null = null;
  const CALQUES_ZONES = [["gd-zones-remplissage", "Polygon"], ["gd-zones-contour", "Polygon"], ["gd-zones-points", "Point"]] as const;
  const masquerZones = (ids: readonly string[]) => {
    for (const [calque, type] of CALQUES_ZONES) if (carte.getLayer(calque))
      carte.setFilter(calque, ids.length ? ["all", ["==", ["geometry-type"], type], ["!", ["in", ["get", "id"], ["literal", [...ids]]]]] : ["==", ["geometry-type"], type]);
  };
  carte.on("resize", () => { if (!tailleProvisoire) ev.surEmprise?.(); });
  let fondSignale: string | null = null;
  carte.on("error", (e) => {
    const m = (e as { error?: { status?: number; message?: string } }).error;
    // Fond d'un fournisseur (D-GD-15) : un refus de tuiles (clé, quota, adresse) est signalé une fois, sans bloquer la carte.
    if ((e as { sourceId?: string }).sourceId === "gd-fond-raster") {
      if (fondSignale !== fondCourant) { fondSignale = fondCourant; ev.surErreurFond?.(`Le fond choisi ne se charge pas${m?.status ? ` (réponse ${m.status})` : ""} : vérifiez le fournisseur et sa clé dans Paramètres, ou revenez au fond neutre.`); }
      return;
    }
    // Terrain (TER-09) : une tuile « chargement » (lecture distante plus longue que le délai, le cache se remplit) ou
    // « indisponible » est redemandée automatiquement (trois fois au plus par adresse), jamais remplacée par une valeur.
    const sid = (e as { sourceId?: string }).sourceId ?? "";
    if (sid.startsWith("gd-terrain-")) { terrainEnErreur(sid); return; }
    // Contour d'arrivée (P1) : hors composition ; une tuile refusée laisse la carte vide, sans la déclarer en panne.
    if (sid === SOURCE_ACCUEIL) return;
    // Glyphe d'une plage non livrée : le libellé perd ce caractère, la couche reste accessible (pas une erreur de couche).
    if (/\/geodata\/glyphes\//.test(m?.message ?? "")) return;
    // Tuiles d'une couche refusées (P2) : avis sur cette couche seulement, jamais une panne de toute la carte.
    if (cadreFixe && m?.status !== 404 && m?.status !== 403) {
      ev.surErreur("Chargement des tuiles impossible.");
      return;
    }
    if (m?.status === 404 || m?.status === 403) ev.surRefusTuiles?.(sid, m.status);
  });
  conteneur.addEventListener("webglcontextlost", () => {
    pret = false;
    ev.surErreur("Le rendu graphique (WebGL) a été perdu : la recherche, la table et les fiches restent disponibles.");
  }, true);
  // MapLibre recrée son style de manière asynchrone après la restauration du contexte.
  carte.on("webglcontextrestored", () => {
    const restaurer = () => {
      reprendreRendu();
      ev.surRestauration?.();
    };
    if (carte.isStyleLoaded()) restaurer();
    else carte.once("style.load", restaurer);
  });
  // État d'affichage par couche (P3-4) : relevé quand la carte est au repos (toutes les tuiles visibles chargées) et quand
  // une source charge ; signalé seulement s'il change. Une couche masquée n'a pas d'état.
  let etatsSignales = "";
  const releverEtats = (enCours: boolean) => {
    if (!pret) return;
    const etats = new Map<string, EtatCouche>();
    const nombres = new Map<string, number>();
    for (const id of couchesAffichees) {
      const coucheId = id.slice(PREFIXE.length);
      const calques = ["-remplissage", "-lignes", "-points", "-raster"].map((s) => id + s).filter((l) => carte.getLayer(l));
      if (!calques.length || calques.every((l) => carte.getLayoutProperty(l, "visibility") === "none")) continue;
      if (enCours && !carte.isSourceLoaded(id)) { etats.set(coucheId, "chargement"); continue; }
      if (calques.some((l) => l.endsWith("-raster"))) { etats.set(coucheId, "ok"); continue; }
      // Objets distincts : un objet coupé entre deux tuiles n'est compté qu'une fois (code) ; une grappe compte ses points.
      const codes = new Set<string>();
      let grappes = 0;
      for (const f of carte.queryRenderedFeatures({ layers: calques })) {
        const n = Number(f.properties["nombre"] ?? 1);
        if (n > 1) grappes += n; else codes.add(String(f.properties["code"]));
      }
      const total = codes.size + grappes;
      etats.set(coucheId, total ? "ok" : "vide");
      nombres.set(coucheId, total);
    }
    const cle = [...etats].map(([k, v]) => `${k}:${v}:${nombres.get(k) ?? ""}`).join(",");
    if (cle !== etatsSignales) { etatsSignales = cle; ev.surEtatsCouches?.(etats, nombres); }
  };
  carte.on("idle", () => {
    releverEtats(false);
    signalerTerrain(false);
    const inclinaison = en3D ? INCLINAISON_3D : 0;
    // Signaler la vue peinte, après la fin du mouvement et le rendu des tuiles.
    const vue = en3D ? "oui" : "non";
    if (Math.abs(carte.getPitch() - inclinaison) < 1e-6 && conteneur.getAttribute("data-gd-vue-3d") !== vue) {
      conteneur.setAttribute("data-gd-vue-3d", vue);
    }
  });
  carte.on("dataloading", (e) => { releverEtats(true); if (String((e as { sourceId?: string }).sourceId ?? "").startsWith("gd-terrain-")) signalerTerrain(true); });
  carte.on("movestart", () => { indisponiblesTerrain = 0; essaisTerrain.clear(); });
  carte.on("moveend", (e) => {
    if (tailleProvisoire || vuePersonne || ("rotationSource" in e && e.rotationSource)) return;
    ev.surDeplacement(signalerPose(), "originalEvent" in e && !!(e as { originalEvent?: unknown }).originalEvent);
  });

  /** Motif de hachures de la valeur absente (P10) : traits #464646 sur fond transparent, ajouté une fois au style. */
  const ajouterHachures = () => {
    if (carte.hasImage(IMAGE_HACHURES)) return;
    const n = 8;
    const c = document.createElement("canvas");
    c.width = n; c.height = n;
    const g = c.getContext("2d");
    if (!g) return;
    g.strokeStyle = "#464646";
    g.lineWidth = 1.5;
    // Diagonales raccordées d'une tuile à l'autre (deux segments débordants).
    for (const d of [-n, 0, n]) { g.beginPath(); g.moveTo(d, n); g.lineTo(d + n, 0); g.stroke(); }
    carte.addImage(IMAGE_HACHURES, g.getImageData(0, 0, n, n), { pixelRatio: 1 });
  };

  const dessinerTrace = () => {
    const src = carte.getSource("gd-trace") as GeoJSONSource | undefined;
    if (!src) return;
    const montre = sommets.length === 0 && mesureTerminee ? mesureTerminee : { outil, sommets };
    const fermer = montre.outil === "surface" || montre.outil === "zone";
    const features: Feature[] = montre.sommets.map((p) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } }));
    if (montre.sommets.length >= 2) features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: fermer && montre.sommets.length >= 3 ? [...montre.sommets, montre.sommets[0]!] : montre.sommets } });
    src.setData({ type: "FeatureCollection", features });
  };

  /** Sommet ajouté par un clic ou par la voie clavier (P7) ; rend le nombre de sommets du tracé en cours. */
  const ajouter = (lon: number, lat: number): number => {
    if (outil === "navigation") return 0;
    mesureTerminee = null;
    sommets.push([Number(lon.toFixed(7)), Number(lat.toFixed(7))]);
    // Un clic suffit à l'annotation et à l'altitude au point (TER-05).
    if (outil === "annotation" || outil === "altitude") { ev.surTraceTermine(outil, sommets); sommets = []; dessinerTrace(); return 1; }
    ev.surTrace(outil, sommets);
    dessinerTrace();
    return sommets.length;
  };

  carte.on("click", (e: MapMouseEvent) => {
    if (outil !== "navigation") { ajouter(e.lngLat.lng, e.lngLat.lat); return; }
    // Instant de l'événement d'entrée (horloge du navigateur), pas celui du traitement : sur téléphone, le rendu de la
    // sélection précédente retarde la remise du clic suivant de plusieurs centaines de millisecondes.
    const couches = couchesAffichees.filter((id) => carte.getLayer(`${id}-remplissage`) || carte.getLayer(`${id}-points`) || carte.getLayer(`${id}-lignes`));
    const ids = couches.flatMap((id) => [`${id}-remplissage`, `${id}-lignes`, `${id}-points`]).filter((l) => carte.getLayer(l));
    const touches = ids.length ? carte.queryRenderedFeatures(e.point, { layers: ids }) : [];
    // Grappe de points (D-GD-40) touchée en premier : la carte se rapproche d'elle, aucune sélection.
    if (Number(touches[0]?.properties["nombre"] ?? 1) > 1) {
      serieClics = null;
      carte.easeTo({ center: e.lngLat, zoom: zoomSurGrappe(carte.getZoom()), duration: 400 }, { originalEvent: e.originalEvent });
      return;
    }
    serieClics = compterClic(serieClics, { t: e.originalEvent.timeStamp, x: e.point.x, y: e.point.y });
    const objets: ObjetDesigne[] = [];
    for (const f of touches) {
      if (Number(f.properties["nombre"] ?? 1) > 1) continue;
      const coucheId = f.layer.id.replace(/-(remplissage|lignes|points)$/, "").slice(PREFIXE.length);
      if (!objets.some((o) => o.coucheId === coucheId)) objets.push({ coucheId, code: String(f.properties["code"]) });
    }
    ev.surClic(objets, { lon: e.lngLat.lng, lat: e.lngLat.lat }, serieClics.n);
  });
  carte.on("dblclick", (e) => {
    if (outil === "navigation") return;
    e.preventDefault();
    terminer();
  });

  function terminer() {
    if (outil === "navigation") return;
    const min = outil === "distance" || outil === "profil" ? 2 : 3;
    if (sommets.length >= min) {
      if (outil === "distance" || outil === "surface") mesureTerminee = { outil, sommets: [...sommets] };
      ev.surTraceTermine(outil, sommets);
    }
    sommets = [];
    dessinerTrace();
  }

  /** Rendus et sources d'une couche vectorielle retirés (la source des étiquettes est gardée : elle ne dépend pas du regroupement). */
  function retirerRendus(id: string) {
    for (const suffixe of ["-remplissage", "-hachures", "-absentes", "-contour", "-selection", "-lignes", "-points", "-nombres", "-raster", "-etiquettes", "-valeurs"]) if (carte.getLayer(id + suffixe)) carte.removeLayer(id + suffixe);
    if (carte.getSource(id)) carte.removeSource(id);
    sourcesRegroupees.delete(id);
  }
  function retirerCouche(id: string) {
    retirerRendus(id);
    if (carte.getSource(`${id}-etq`)) carte.removeSource(`${id}-etq`);
  }

  function appliquerMaintenant(composition: Composition, fond: Fond, d: DonneesAffichage) {
    // Fond : neutre (aucun fournisseur) ou raster configuré, sous toutes les couches.
    if (fondCourant !== fond.id) {
      if (carte.getLayer("gd-fond-raster")) carte.removeLayer("gd-fond-raster");
      if (carte.getSource("gd-fond-raster")) carte.removeSource("gd-fond-raster");
      if (fond.type === "raster" && fond.tuiles) {
        carte.addSource("gd-fond-raster", { type: "raster", tiles: fond.tuiles, tileSize: 256, attribution: fond.attribution, ...(fond.zoomMax ? { maxzoom: fond.zoomMax } : {}) });
        carte.addLayer({ id: "gd-fond-raster", type: "raster", source: "gd-fond-raster" }, carte.getStyle().layers[1]?.id);
      }
      fondCourant = fond.id;
    }
    const voulues = composition.couches.map((k) => `${PREFIXE}${k.coucheId}`);
    for (const id of couchesAffichees) {
      if (voulues.includes(id)) continue;
      retirerCouche(id);
    }
    // Ordre d'affichage (D-GD-16) : celui de la composition, sauf entre limites administratives (région au-dessus).
    const ordre = ordreAffichage(composition.couches, d.rangs);
    for (const k of ordre) {
      const id = `${PREFIXE}${k.coucheId}`;
      if (d.rasters.has(k.coucheId)) {
        // Couche raster : tuiles d'image rendues par le serveur, seule l'opacité est réglable (symbologie de la couche).
        // Type connu après coup (couche d'une ancienne édition relue hors du catalogue courant) : une source vectorielle
        // déjà installée sous ce nom est recréée en raster (revue Codex C #832).
        if (sourceARecreer(carte.getSource(id)?.type, true, sourcesRegroupees.get(id), false)) retirerRendus(id);
        if (!carte.getSource(id)) {
          carte.addSource(id, { type: "raster", tiles: [adresseRaster(k.coucheId)], tileSize: 256, minzoom: 0, maxzoom: 14 });
          carte.addLayer({ id: `${id}-raster`, type: "raster", source: id, paint: { "raster-opacity": k.opacite, "raster-resampling": "nearest", "raster-fade-duration": 0 } });
        }
        carte.moveLayer(`${id}-raster`, "gd-zones-remplissage");
        carte.setLayoutProperty(`${id}-raster`, "visibility", k.visible ? "visible" : "none");
        carte.setPaintProperty(`${id}-raster`, "raster-opacity", k.opacite);
        continue;
      }
      // Points regroupés ou non (D-GD-40) : un changement de mode recrée la source et ses rendus. Une couche filtrée n'est
      // jamais regroupée : une grappe n'a pas de code et compterait des points écartés par le filtre.
      const regrouper = !!k.regrouper && !d.filtres.has(k.coucheId);
      if (sourceARecreer(carte.getSource(id)?.type, false, sourcesRegroupees.get(id), regrouper)) retirerRendus(id);
      if (!carte.getSource(id)) {
        sourcesRegroupees.set(id, regrouper);
        carte.addSource(id, { type: "vector", tiles: [adresseTuiles(k.coucheId, regrouper)], minzoom: 0, maxzoom: 14, promoteId: "code" });
        carte.addLayer({ id: `${id}-remplissage`, type: "fill", source: id, "source-layer": "objets", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#2b8cbe", "fill-opacity": 0.8 } });
        // Valeur absente (P10, carto C2) : hachures par-dessus le gris, jamais la couleur seule (WCAG 1.4.1), comme l'export.
        ajouterHachures();
        carte.addLayer({ id: `${id}-absentes`, type: "fill", source: id, "source-layer": "objets", filter: ["==", ["geometry-type"], "Polygon"], layout: { visibility: "none" }, paint: { "fill-pattern": IMAGE_HACHURES } });
        carte.addLayer({ id: `${id}-hachures`, type: "fill", source: id, "source-layer": "objets", filter: ["==", ["geometry-type"], "Polygon"], layout: { visibility: "none" }, paint: { "fill-pattern": IMAGE_HACHURES } });
        carte.addLayer({ id: `${id}-contour`, type: "line", source: id, "source-layer": "objets", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": "#29434a", "line-width": 0.8 } });
        carte.addLayer({ id: `${id}-lignes`, type: "line", source: id, "source-layer": "objets", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#2b8cbe", "line-width": 2 } });
        // Rayon selon le nombre de points de la grappe (1 = point seul, propriété absente hors regroupement).
        carte.addLayer({ id: `${id}-points`, type: "circle", source: id, "source-layer": "objets", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#2b8cbe", "circle-radius": ["step", ["coalesce", ["get", "nombre"], 1], 5, 2, 10, 10, 13, 100, 16, 1000, 20], "circle-stroke-color": "#ffffff", "circle-stroke-width": ["step", ["coalesce", ["get", "nombre"], 1], 1, 2, 2] } });
        // Nombre de points de chaque grappe, en chiffres (glyphes hébergés) ; jamais pour un point seul.
        carte.addLayer({
          id: `${id}-nombres`, type: "symbol", source: id, "source-layer": "objets", filter: [">", ["coalesce", ["get", "nombre"], 1], 1],
          layout: { "text-field": ["to-string", ["get", "nombre"]], "text-font": [POLICE_ETIQUETTES], "text-size": 12, "text-allow-overlap": true, "text-ignore-placement": true },
          // Texte foncé sur liseré blanc, comme les libellés : lisible quelle que soit la couleur de la couche.
          paint: { "text-color": "#1d2b30", "text-halo-color": "#ffffff", "text-halo-width": 1.6 },
        });
        carte.addLayer({ id: `${id}-selection`, type: "line", source: id, "source-layer": "objets", filter: ["==", ["get", "code"], "__aucun__"], paint: { "line-color": "#c77b35", "line-width": 4 } });
      }
      // Ordre : la première couche est dessous ; les remplissages ici, les contours et objets linéaires ensuite, au-dessus
      // de tous les remplissages (une bordure n'est jamais masquée par le remplissage d'une autre couche).
      carte.moveLayer(`${id}-remplissage`, "gd-zones-remplissage");
      carte.moveLayer(`${id}-hachures`, "gd-zones-remplissage");
      carte.moveLayer(`${id}-absentes`, "gd-zones-remplissage");
      const visible = k.visible ? "visible" : "none";
      for (const suffixe of ["-remplissage", "-contour", "-lignes", "-points", "-nombres", "-selection"]) carte.setLayoutProperty(id + suffixe, "visibility", visible);
      const codes = d.filtres.get(k.coucheId);
      const filtreCode: ExpressionSpecification | null = codes ? ["in", ["get", "code"], ["literal", [...codes]]] : null;
      const avec = (geom: string): ExpressionSpecification => (filtreCode ? ["all", ["==", ["geometry-type"], geom], filtreCode] : ["==", ["geometry-type"], geom]);
      carte.setFilter(`${id}-remplissage`, avec("Polygon"));
      carte.setFilter(`${id}-contour`, avec("Polygon"));
      carte.setFilter(`${id}-lignes`, avec("LineString"));
      carte.setFilter(`${id}-points`, avec("Point"));
      // Coloration : couleur unie ou une couleur par entité, ou selon l'indicateur actif (D-GD-55).
      let couleur: string | ExpressionSpecification = "#2b8cbe";
      if (k.style.mode === "simple") couleur = k.style.couleur;
      else if (k.style.mode === "categories") {
        // Une couleur par entité ; tant que les couleurs ne sont pas reçues, la couleur par défaut.
        const branches = [...(d.categories.get(k.coucheId) ?? new Map<string, string>())].flat();
        couleur = branches.length ? (["match", ["get", "code"], ...branches, "#2b8cbe"] as unknown as ExpressionSpecification) : "#2b8cbe";
      }
      // Coloration selon l'indicateur actif (D-GD-55) : classes de valeurs lues en base ; contours blancs pour lire les classes.
      const parIndicateur = d.couleursIndicateur?.get(k.coucheId);
      const contour: string | ExpressionSpecification = parIndicateur ? "#ffffff" : couleur;
      if (parIndicateur?.size) couleur = ["match", ["get", "code"], ...[...parIndicateur].flat(), COULEUR_ABSENTE] as unknown as ExpressionSpecification;
      // Hachures (P10) : codes colorés en gris de l'absence, et codes sans valeur reçue (même repli que la couleur).
      const presents = parIndicateur ? [...parIndicateur].filter(([, c]) => c !== COULEUR_ABSENTE).map(([code]) => code) : [];
      const hachures = !!parIndicateur?.size && k.visible;
      carte.setLayoutProperty(`${id}-absentes`, "visibility", hachures ? "visible" : "none");
      if (hachures) {
        const absente: ExpressionSpecification = presents.length ? ["!", ["in", ["get", "code"], ["literal", presents]]] : ["boolean", true];
        carte.setFilter(`${id}-absentes`, filtreCode ? ["all", ["==", ["geometry-type"], "Polygon"], filtreCode, absente] : ["all", ["==", ["geometry-type"], "Polygon"], absente]);
        carte.setPaintProperty(`${id}-absentes`, "fill-opacity", k.opacite);
      }
      // Hachures choisies (GEO-048) ; tant qu'un indicateur colore la couche, elles restent réservées à la valeur absente.
      const dessin = k.dessin ?? {};
      const motif = !parIndicateur && k.visible ? dessin.hachures : undefined;
      carte.setLayoutProperty(`${id}-hachures`, "visibility", motif ? "visible" : "none");
      if (motif) {
        const { cle, image } = imageHachures(motif, dessin.trait);
        if (!carte.hasImage(cle)) carte.addImage(cle, image(), { pixelRatio: 1 });
        carte.setFilter(`${id}-hachures`, avec("Polygon"));
        carte.setPaintProperty(`${id}-hachures`, "fill-pattern", cle);
      }
      carte.setPaintProperty(`${id}-remplissage`, "fill-color", couleur);
      carte.setPaintProperty(`${id}-remplissage`, "fill-opacity", k.opacite);
      // Contour de la couleur de l'entité, opaque même à 0 % de remplissage ; épaisseur selon le rang administratif.
      carte.setPaintProperty(`${id}-contour`, "line-color", dessin.trait ?? contour);
      carte.setPaintProperty(`${id}-contour`, "line-width", dessin.epaisseur ?? epaisseurContour(d.rangs.get(k.coucheId) ?? null));
      carte.setPaintProperty(`${id}-contour`, "line-opacity", 1);
      carte.setPaintProperty(`${id}-lignes`, "line-color", couleur);
      carte.setPaintProperty(`${id}-lignes`, "line-width", dessin.epaisseur ?? 2);
      carte.setPaintProperty(`${id}-points`, "circle-stroke-color", dessin.trait ?? "#ffffff");
      carte.setPaintProperty(`${id}-points`, "circle-stroke-width", dessin.epaisseur ?? ["step", ["coalesce", ["get", "nombre"], 1], 1, 2, 2]);
      carte.setPaintProperty(`${id}-points`, "circle-color", couleur);
      carte.setPaintProperty(`${id}-lignes`, "line-opacity", k.opacite);
      carte.setPaintProperty(`${id}-points`, "circle-opacity", k.opacite);
      carte.setFilter(`${id}-selection`, ["==", ["get", "code"], d.selection?.coucheId === k.coucheId ? d.selection.code : "__aucun__"]);
      etiqueter(id, k, filtreCode);
      afficherValeurs(id, k, filtreCode, d);
    }
    for (const k of ordre) {
      const id = `${PREFIXE}${k.coucheId}`;
      if (d.rasters.has(k.coucheId)) continue;
      for (const suffixe of ["-contour", "-lignes", "-points", "-nombres", "-selection"]) carte.moveLayer(id + suffixe, "gd-zones-remplissage");
    }
    for (const t of ["gd-entite-remplissage", "gd-entite-trait", "gd-territoire-lisere", "gd-territoire-trait"]) if (carte.getLayer(t)) carte.moveLayer(t, "gd-trace-ligne");
    // Libellés et valeurs au-dessus de tous les objets (et sous le tracé en cours), dans l'ordre des couches.
    for (const k of ordre) for (const suffixe of ["-etiquettes", "-valeurs"]) if (carte.getLayer(`${PREFIXE}${k.coucheId}${suffixe}`)) carte.moveLayer(`${PREFIXE}${k.coucheId}${suffixe}`, "gd-trace-ligne");
    couchesAffichees = voulues;
    // Couches dont la valeur absente est hachurée sur la carte (P10) : attribut lisible par la recette, aucun rendu.
    conteneur.setAttribute("data-gd-hachures", voulues.filter((id) => carte.getLayer(`${id}-absentes`) && carte.getLayoutProperty(`${id}-absentes`, "visibility") === "visible").map((id) => id.slice(PREFIXE.length)).join(" "));
    (carte.getSource("gd-zones") as GeoJSONSource).setData(d.zones as FeatureCollection);
    peindreColorgram(d.colorgram ?? [], d.zoneColorgram ?? null);
    attribution.options.customAttribution = [...d.attributions, ...(fond.attribution ? [fond.attribution] : [])];
    (attribution as unknown as { _updateAttributions(): void })._updateAttributions();
  }

  // Colorgram CG-E : couleur native de chaque propriété repeinte, relue avant la première peinture et rendue ensuite.
  type ProprietePeinture = Parameters<CarteMapLibre["setPaintProperty"]>[1];
  const natifsColorgram = new Map<string, Parameters<CarteMapLibre["setPaintProperty"]>[2]>();
  // Les calques du contexte OpenStreetMap sont créés à la première lecture : la dernière peinture y est alors rejouée.
  let derniereColorgram: Parameters<typeof peindreColorgram> = [[], null];
  function peindreColorgram(peintures: readonly { calque: string; propriete: string; valeur: string }[], zoneId: string | null) {
    derniereColorgram = [peintures, zoneId];
    const voulues = new Map(peintures.filter((p) => zoneId !== null || !calqueZoneColorgram(p.calque)).map((p) => [`${p.calque}\u0000${p.propriete}`, p]));
    for (const [cle, natif] of natifsColorgram) {
      if (voulues.has(cle)) continue;
      const [calque, propriete] = cle.split("\u0000") as [string, ProprietePeinture];
      if (carte.getLayer(calque)) carte.setPaintProperty(calque, propriete, natif);
      natifsColorgram.delete(cle);
    }
    for (const [cle, p] of voulues) {
      if (!carte.getLayer(p.calque)) continue;
      if (!natifsColorgram.has(cle)) natifsColorgram.set(cle, carte.getPaintProperty(p.calque, p.propriete as ProprietePeinture));
      const natif = natifsColorgram.get(cle);
      if (calqueZoneColorgram(p.calque)) {
        // Les trois propriétés de couleur native sont des chaînes ou expressions de couleur ; conserver le style
        // initial comme branche par défaut, jamais la peinture Colorgram du cycle précédent.
        if (zoneId !== null && (typeof natif === "string" || Array.isArray(natif))) {
          carte.setPaintProperty(p.calque, p.propriete as ProprietePeinture,
            peintureZoneColorgram(zoneId, p.valeur, natif as string | ExpressionSpecification) as unknown as ExpressionSpecification);
        }
      } else carte.setPaintProperty(p.calque, p.propriete as ProprietePeinture, p.valeur);
    }
    conteneur.setAttribute("data-gd-colorgram", [...voulues.values()].map((p) => `${p.calque}:${p.propriete}=${p.valeur}`).join(" "));
  }

  /** Source des points d'étiquette d'une couche (un point par entité), lue seulement une fois un texte demandé. */
  function sourceEtiquettes(id: string, coucheId: string) {
    if (!carte.getSource(`${id}-etq`)) carte.addSource(`${id}-etq`, { type: "vector", tiles: [adresseEtiquettes(coucheId)], minzoom: 0, maxzoom: 14 });
  }
  const PEINTURE_TEXTE = { "text-color": "#1d2b30", "text-halo-color": "#ffffff", "text-halo-width": 1.4, "text-halo-blur": 0.3 } as const;

  /**
   * Libellés d'une couche vectorielle (D-GD-24) : le nom de l'entité, au-dessus de son point d'étiquette. Les collisions
   * sont résolues par MapLibre (un libellé qui en chevauche un autre n'est pas tracé). Indépendant des valeurs (D-GD-32).
   */
  function etiqueter(id: string, k: Composition["couches"][number], filtreCode: ExpressionSpecification | null) {
    const couche = `${id}-etiquettes`;
    if (!k.etiquettes) { if (carte.getLayer(couche)) carte.setLayoutProperty(couche, "visibility", "none"); return; }
    sourceEtiquettes(id, k.coucheId);
    if (!carte.getLayer(couche)) {
      carte.addLayer({
        id: couche, type: "symbol", source: `${id}-etq`, "source-layer": "etiquettes",
        layout: { "text-field": ["get", "nom"], "text-font": [POLICE_ETIQUETTES], "text-size": 12, "text-max-width": 9, "text-line-height": 1.15, "text-padding": 2, "text-allow-overlap": false, "text-anchor": "bottom", "text-offset": [0, -0.3] },
        paint: PEINTURE_TEXTE,
      });
    }
    carte.setFilter(couche, filtreCode);
    carte.setLayoutProperty(couche, "visibility", k.visible ? "visible" : "none");
  }

  /**
   * Valeur de l'indicateur actif (D-GD-32) : un texte propre à chaque entité, sous son point d'étiquette, abrégé
   * (« 1,2 M », « 12,5 % ») ; une entité sans valeur n'a aucun texte (jamais « 0 »). Couche de rendu distincte des
   * libellés : aucun des deux textes ne dépend de l'autre.
   */
  function afficherValeurs(id: string, k: Composition["couches"][number], filtreCode: ExpressionSpecification | null, d: DonneesAffichage) {
    const couche = `${id}-valeurs`;
    const valeurs = d.valeursAffichees.get(k.coucheId);
    if (!valeurs || !k.visible) { if (carte.getLayer(couche)) carte.setLayoutProperty(couche, "visibility", "none"); return; }
    sourceEtiquettes(id, k.coucheId);
    if (!carte.getLayer(couche)) {
      carte.addLayer({
        id: couche, type: "symbol", source: `${id}-etq`, "source-layer": "etiquettes",
        // Toujours tracée et jamais prise en compte dans les collisions : la valeur ne masque aucun nom (textes indépendants).
        layout: { "text-font": [POLICE_ETIQUETTES], "text-size": 11, "text-padding": 2, "text-allow-overlap": true, "text-ignore-placement": true, "text-anchor": "top", "text-offset": [0, 0.3] },
        paint: PEINTURE_TEXTE,
      });
    }
    const branches = [...valeurs].flat();
    carte.setLayoutProperty(couche, "text-field", branches.length ? (["match", ["get", "code"], ...branches, ""] as unknown as ExpressionSpecification) : "");
    carte.setFilter(couche, filtreCode);
    carte.setLayoutProperty(couche, "visibility", "visible");
  }

  // Mini-carte de situation (lot G) : une seconde carte, sans interaction propre, recalée sur la vue principale.
  let mini: { carte: CarteMapLibre; conteneur: HTMLElement; coucheId: string | null } | null = null;
  function synchroniserMini() {
    if (!mini) return;
    const b = carte.getBounds();
    const anneau: [number, number][] = [[b.getWest(), b.getSouth()], [b.getEast(), b.getSouth()], [b.getEast(), b.getNorth()], [b.getWest(), b.getNorth()], [b.getWest(), b.getSouth()]];
    (mini.carte.getSource("gd-emprise") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [anneau] } }] });
    mini.carte.jumpTo({ center: carte.getCenter(), zoom: Math.max(1, Math.min(carte.getZoom() - 4, 8)) });
  }
  carte.on("move", synchroniserMini);

  // ——— Terrain haute résolution (TER-05) ———
  /** Calques du terrain, masqués pendant une capture (hors carte enregistrée, droits d'export non jugés par l'export). */
  const CALQUES_TERRAIN = ["gd-terrain-altitude", "gd-terrain-pente", "gd-terrain-orientation", "gd-terrain-ombrage", "gd-terrain-hauteur", "gd-terrain-courbes", "gd-terrain-courbes-cotes", "gd-terrain-couvertures", "gd-terrain-profil", "gd-terrain-point"];
  /** Adresse de chaque source du terrain (une adresse changée recrée la source : version, portée de la légende, équidistance). */
  const adressesTerrain = new Map<string, string>();
  let terrainVoulu: AffichageTerrain | null = null;
  /** Premier calque au-dessus du fond : le terrain se place sous toutes les couches de la composition. */
  const sousLesCouches = () => carte.getStyle().layers.find((l) => l.id.startsWith(PREFIXE) || l.id === "gd-zones-remplissage")?.id;
  // État des tuiles du terrain (TER-09) et nouveaux essais : une tuile refusée (« chargement » trop long, « indisponible »)
  // fait redemander la source une fois quelques secondes plus tard, trois fois au plus pour la même vue ; au-delà, les
  // tuiles encore refusées sont dites « indisponibles ». Un déplacement de la carte remet les essais à zéro.
  let indisponiblesTerrain = 0;
  let etatTerrainSignale = "";
  const essaisTerrain = new Map<string, number>();
  const essaiPrevu = new Set<string>();
  function signalerTerrain(chargement: boolean) {
    const cle = `${chargement}|${indisponiblesTerrain}`;
    if (cle === etatTerrainSignale) return;
    etatTerrainSignale = cle;
    ev.surEtatTerrain?.({ chargement, indisponibles: indisponiblesTerrain });
  }
  function terrainEnErreur(id: string) {
    if (!adressesTerrain.get(id)) return;
    const n = essaisTerrain.get(id) ?? 0;
    if (n >= 3) { indisponiblesTerrain++; signalerTerrain(false); return; }
    if (essaiPrevu.has(id)) return;
    essaiPrevu.add(id);
    setTimeout(() => {
      essaiPrevu.delete(id);
      essaisTerrain.set(id, n + 1);
      // Adresse courante de la source (la légende a pu changer entre-temps) : c'est elle qui est redemandée.
      const courante = adressesTerrain.get(id);
      const src = carte.getSource(id) as { setTiles?: (t: string[]) => void } | undefined;
      if (src?.setTiles && courante) src.setTiles([`${courante}${courante.includes("?") ? "&" : "?"}essai=${n + 1}`]);
    }, 2500 * (n + 1));
  }
  function sourceTerrain(id: string, adresse: string | null, creer: (adresse: string) => void) {
    if (adressesTerrain.get(id) === adresse) return;
    for (const suffixe of ["", "-cotes"]) if (carte.getLayer(id + suffixe)) carte.removeLayer(id + suffixe);
    if (carte.getSource(id)) carte.removeSource(id);
    adressesTerrain.delete(id);
    if (adresse) { creer(adresse); adressesTerrain.set(id, adresse); }
  }
  function appliquerTerrain() {
    const t = terrainVoulu;
    const v = t?.versionId ?? null;
    for (const style of ["altitude", "pente", "orientation", "ombrage"] as const) {
      const id = `gd-terrain-${style}`;
      const reglage = t?.[style];
      const plage = style === "altitude" && t ? t.altitude.plage : null;
      sourceTerrain(id, v && reglage?.visible ? adresseTuilesTerrain(v, style, plage, style === "orientation" && t ? t.orientation.penteMin : null, style === "altitude" ? t?.altitude.bandes ?? null : null) : null, (adresse) => {
        carte.addSource(id, { type: "raster", tiles: [adresse], tileSize: 256, minzoom: t?.zoomMinimal ?? 0, maxzoom: 22, ...(t?.attribution ? { attribution: t.attribution } : {}) });
        carte.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": reglage!.opacite, /* Un secteur ne se mélange pas à son voisin. */ "raster-resampling": style === "orientation" || (style === "altitude" && t?.altitude.bandes) ? "nearest" : "linear" } }, sousLesCouches());
      });
      if (carte.getLayer(id) && reglage) carte.setPaintProperty(id, "raster-opacity", reglage.opacite);
    }
    const h = t?.hauteur ?? null;
    sourceTerrain("gd-terrain-hauteur", h ? adresseTuilesHauteur(h.mnt, h.mns) : null, (adresse) => {
      carte.addSource("gd-terrain-hauteur", { type: "raster", tiles: [adresse], tileSize: 256, minzoom: h!.zoomMinimal, maxzoom: 22, attribution: h!.attribution });
      // Une classe de hauteur ne se mélange pas à sa voisine.
      carte.addLayer({ id: "gd-terrain-hauteur", type: "raster", source: "gd-terrain-hauteur", paint: { "raster-opacity": h!.opacite, "raster-resampling": "nearest", "raster-fade-duration": 0 } }, sousLesCouches());
    });
    if (h) carte.setPaintProperty("gd-terrain-hauteur", "raster-opacity", h.opacite);
    const eq = t?.courbes.visible ? t.courbes.equidistance : null;
    sourceTerrain("gd-terrain-courbes", v && eq ? adresseCourbes(v, eq) : null, (adresse) => {
      carte.addSource("gd-terrain-courbes", { type: "vector", tiles: [adresse], minzoom: t?.zoomMinimalCourbes ?? 0, maxzoom: 16 });
      // Courbes maîtresses (toutes les cinq) plus épaisses et cotées ; les autres fines, sans cote.
      carte.addLayer({ id: "gd-terrain-courbes", type: "line", source: "gd-terrain-courbes", "source-layer": "courbes",
        paint: { "line-color": "#6b4423", "line-width": ["case", ["boolean", ["get", "maitresse"], false], 1.6, 0.6], "line-opacity": t?.courbes.opacite ?? 0.9 } }, sousLesCouches());
      carte.addLayer({ id: "gd-terrain-courbes-cotes", type: "symbol", source: "gd-terrain-courbes", "source-layer": "courbes", filter: ["boolean", ["get", "maitresse"], false],
        layout: { "symbol-placement": "line", "text-field": ["concat", ["to-string", ["get", "altitude"]], " m"], "text-font": [POLICE_ETIQUETTES], "text-size": 11, "symbol-spacing": 280 },
        paint: { "text-color": "#4a2f16", "text-halo-color": "#ffffff", "text-halo-width": 1.4 } }, sousLesCouches());
    });
    // Opacité de la couche Contours (courbes et cotes), réglée sans recharger les tuiles.
    if (carte.getLayer("gd-terrain-courbes") && t) {
      carte.setPaintProperty("gd-terrain-courbes", "line-opacity", t.courbes.opacite ?? 0.9);
      carte.setPaintProperty("gd-terrain-courbes-cotes", "text-opacity", t.courbes.opacite ?? 0.9);
    }
    if (!carte.getLayer("gd-terrain-couvertures")) {
      carte.addLayer({ id: "gd-terrain-couvertures", type: "line", source: "gd-terrain-couvertures", paint: { "line-color": "#5b3a8c", "line-width": 2, "line-dasharray": [3, 2] } }, "gd-trace-ligne");
      carte.addLayer({ id: "gd-terrain-profil", type: "line", source: "gd-terrain-repere", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#5b3a8c", "line-width": 3 } }, "gd-trace-ligne");
      carte.addLayer({ id: "gd-terrain-point", type: "circle", source: "gd-terrain-repere", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#5b3a8c", "circle-radius": 6, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } }, "gd-trace-ligne");
    }
    (carte.getSource("gd-terrain-couvertures") as GeoJSONSource).setData((t?.couvertures ?? { type: "FeatureCollection", features: [] }) as FeatureCollection);
    const reperes: Feature[] = [];
    if (t?.profil && t.profil.length >= 2) reperes.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: t.profil.map((p) => [...p]) } });
    if (t?.repere) reperes.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [...t.repere] } });
    (carte.getSource("gd-terrain-repere") as GeoJSONSource).setData({ type: "FeatureCollection", features: reperes });
    // Altitude au point (TER-09) : une bulle à l'endroit touché, comme sur une carte ordinaire.
    const b = t?.bulle ?? null;
    if (!b) { bulleTerrain?.remove(); bulleTerrain = null; }
    else {
      bulleTerrain ??= new Popup({ closeButton: false, closeOnClick: false, className: "gd-terrain-bulle", offset: 10 });
      const el = document.createElement("span");
      el.dataset["gdTerrainBulle"] = "";
      el.setAttribute("translate", /^[−\d\s.,]+ m$/.test(b.texte) ? "no" : "yes");
      el.textContent = b.texte;
      bulleTerrain.setLngLat([b.lon, b.lat]).setDOMContent(el);
      if (!bulleTerrain.isOpen()) bulleTerrain.addTo(carte);
    }
  }
  let bulleTerrain: Popup | null = null;

  // Carte d'arrivée (P1) : contours d'une couche de limites, sous les zones et le tracé ; recréé seulement si la couche change.
  let accueilVoulu: string | null = null;
  let accueilPose: string | null = null;
  const appliquerAccueil = () => {
    if (accueilPose === accueilVoulu && (accueilVoulu === null || carte.getSource(SOURCE_ACCUEIL))) return;
    for (const l of CALQUES_ACCUEIL) if (carte.getLayer(l)) carte.removeLayer(l);
    if (carte.getSource(SOURCE_ACCUEIL)) carte.removeSource(SOURCE_ACCUEIL);
    accueilPose = accueilVoulu;
    if (!accueilVoulu) return;
    carte.addSource(SOURCE_ACCUEIL, { type: "vector", tiles: [adresseTuiles(accueilVoulu)], minzoom: 0, maxzoom: 14 });
    carte.addLayer({ id: CALQUES_ACCUEIL[0], type: "fill", source: SOURCE_ACCUEIL, "source-layer": "objets", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#1a6b70", "fill-opacity": 0.07 } }, "gd-zones-remplissage");
    carte.addLayer({ id: CALQUES_ACCUEIL[1], type: "line", source: SOURCE_ACCUEIL, "source-layer": "objets", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": "#29434a", "line-width": 1.2 } }, "gd-zones-remplissage");
  };

  const posees = () => {
    if (carte.getLayer("gd-zones-remplissage")) return;
    carte.addLayer({ id: "gd-zones-remplissage", type: "fill", source: "gd-zones", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#c77b35", "fill-opacity": 0.15 } });
    carte.addLayer({ id: "gd-zones-contour", type: "line", source: "gd-zones", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": "#c77b35", "line-width": 2, "line-dasharray": [2, 1] } });
    carte.addLayer({ id: "gd-zones-points", type: "circle", source: "gd-zones", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#c77b35", "circle-radius": 6, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
    // Entité sélectionnée par clic sans couche chargée (D-GD-34) : mise en évidence et contour, comme une sélection de couche.
    carte.addLayer({ id: "gd-entite-remplissage", type: "fill", source: "gd-entite", paint: { "fill-color": "#c77b35", "fill-opacity": 0.18 } });
    carte.addLayer({ id: "gd-entite-trait", type: "line", source: "gd-entite", paint: { "line-color": "#c77b35", "line-width": 4 } });
    // Unité choisie dans la barre territoriale : liseré blanc puis trait foncé, au-dessus des couches, sous le tracé.
    carte.addLayer({ id: "gd-territoire-lisere", type: "line", source: "gd-territoire", paint: { "line-color": "#fff", "line-width": 6, "line-opacity": 0.9 } });
    carte.addLayer({ id: "gd-territoire-trait", type: "line", source: "gd-territoire", paint: { "line-color": "#0b3b45", "line-width": 3 } });
    carte.addLayer({ id: "gd-trace-ligne", type: "line", source: "gd-trace", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#b0361b", "line-width": 2 } });
    carte.addLayer({ id: "gd-trace-points", type: "circle", source: "gd-trace", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#b0361b", "circle-radius": 4 } });
  };

  /**
   * Rend une image avec les seuls calques voulus, puis remet la carte, dans la même tâche : rien ne clignote à l'écran. Les
   * calques voulus passent au-dessus du fond neutre, qui couvre les autres : un calque masqué, lui, ferait relire ses tuiles.
   */
  function rendreSeul<T>(garder: (calque: string) => boolean, prendre: (toile: HTMLCanvasElement) => T | null): T | null {
    if (!pret) return null;
    const ordre = carte.getStyle().layers.map((l) => l.id);
    try {
      for (const id of ["gd-fond-neutre", ...ordre.filter((l) => l !== "gd-fond-neutre" && garder(l))]) carte.moveLayer(id);
      carte.redraw();
      return prendre(carte.getCanvas());
    } catch {
      return null;
    } finally {
      for (const id of ordre) carte.moveLayer(id);
      carte.redraw();
    }
  }

  return {
    appliquer(composition, fond, donnees) {
      const f = () => { posees(); appliquerMaintenant(composition, fond, donnees); };
      if (pret) f();
      else enAttente = f;
    },
    allerA(cible) {
      if ("emprise" in cible) carte.fitBounds([[cible.emprise[0], cible.emprise[1]], [cible.emprise[2], cible.emprise[3]]], { padding: cible.horsBarres ? { top: 60, bottom: 60, left: 40, right: Math.min(120, Math.round(carte.getContainer().clientWidth / 3)) } : { top: 40, left: 40, right: 40, bottom: 40 + (cible.masqueBas ?? 0) }, maxZoom: cible.zoomMax ?? 13, duration: 600 });
      // Carte rouverte : caméra enregistrée restituée à l'identique (orientation comprise), sans animation.
      else if (cible.cap !== undefined) {
        globeCarte = cible.projection === "globe";
        if (pret && !globeVoulu) projeter(globeCarte);
        carte.jumpTo({ center: [cible.lon, cible.lat], zoom: cible.zoom ?? carte.getZoom(), bearing: cible.cap, pitch: cible.inclinaison ?? 0 });
      }
      else carte.flyTo({ center: [cible.lon, cible.lat], zoom: cible.zoom ?? Math.max(carte.getZoom(), 11), duration: 600 });
    },
    zoomer(delta) { if (delta > 0) carte.zoomIn({ duration: 250 }); else carte.zoomOut({ duration: 250 }); },
    poser({ inclinaison, globe }) {
      if (globe !== undefined && globe !== globeCarte) {
        globeCarte = globe;
        if (pret && !globeVoulu) projeter(globe);
        ev.surDeplacement(signalerPose(), true);
      }
      if (inclinaison !== undefined) carte.jumpTo({ pitch: inclinaison });
    },
    miniature() {
      return rendreSeul((l) => l.startsWith(PREFIXE), (source) => {
        const c = document.createElement("canvas");
        c.width = 208; c.height = 144;
        const g = c.getContext("2d");
        if (!g) return null;
        // Centre de la vue, sans déformation.
        const k = Math.max(c.width / source.width, c.height / source.height);
        g.drawImage(source, (c.width - source.width * k) / 2, (c.height - source.height * k) / 2, source.width * k, source.height * k);
        const url = c.toDataURL("image/jpeg", 0.7);
        return url.startsWith("data:image/jpeg") ? url : null;
      });
    },
    imageTerrain() {
      return rendreSeul((l) => l === "gd-terrain-altitude", (source) => {
        const c = document.createElement("canvas");
        c.width = source.width; c.height = source.height;
        c.getContext("2d")?.drawImage(source, 0, 0);
        return c;
      });
    },
    orienterNord() { carte.easeTo({ bearing: 0, pitch: en3D ? INCLINAISON_3D : 0, duration: 400 }); },
    vue3D(active) {
      // Rien à changer : ne pas interrompre un cadrage en cours (le premier, sur le site actif).
      if (active === en3D) return;
      en3D = active;
      const f = () => {
        if (carte.getLayer(CALQUE_BATI_3D)) carte.setLayoutProperty(CALQUE_BATI_3D, "visibility", active ? "visible" : "none");
        carte.easeTo({ pitch: active ? INCLINAISON_3D : 0, duration: 400 });
        conteneur.setAttribute("data-gd-vue-3d", active ? "oui" : "non");
      };
      if (pret) f(); else carte.once("load", f);
    },
    redimensionner() { carte.resize(); },
    definirOutil(o) {
      outil = o;
      sommets = [];
      mesureTerminee = null;
      dessinerTrace();
      carte.getCanvas().style.cursor = o === "navigation" ? "" : "crosshair";
      serieClics = null;
    },
    terminerTrace: terminer,
    annulerTrace() { sommets = []; mesureTerminee = null; dessinerTrace(); },
    montrerMesure(o, s) {
      if (o !== "distance" && o !== "surface") return;
      sommets = [];
      mesureTerminee = { outil: o, sommets: s.map((p) => [p[0], p[1]] as [number, number]) };
      dessinerTrace();
    },
    ajouterSommet(point) {
      const c = point ?? (() => { const m = carte.getCenter(); return [m.lng, m.lat] as const; })();
      return ajouter(c[0], c[1]);
    },
    retirerSommet() {
      if (outil === "navigation" || !sommets.length) return sommets.length;
      sommets.pop();
      ev.surTrace(outil, sommets);
      dessinerTrace();
      return sommets.length;
    },
    async attendreChargement(delaiMs) {
      // Carte principale, puis mini-carte de situation si elle est affichée (elle charge ses tuiles à part) : une image
      // n'est produite que si les deux sont complètes, jamais avec un encart vide.
      const attendre = (m: CarteMapLibre) => new Promise<boolean>((resoudre) => {
        if (m.loaded() && m.areTilesLoaded()) return resoudre(true);
        const fin = setTimeout(() => resoudre(m.loaded() && m.areTilesLoaded()), delaiMs);
        m.once("idle", () => { clearTimeout(fin); resoudre(m.areTilesLoaded()); });
        m.triggerRepaint();
      });
      if (!(await attendre(carte))) return false;
      if (!mini) return true;
      synchroniserMini();
      return attendre(mini.carte);
    },
    taille: () => ({ largeur: conteneur.clientWidth, hauteur: conteneur.clientHeight }),
    async avecTaille(taille, densite, f) {
      const ecran = carte.getCanvas();
      const image = document.createElement("canvas");
      image.width = ecran.width;
      image.height = ecran.height;
      image.getContext("2d")?.drawImage(ecran, 0, 0);
      image.setAttribute("aria-hidden", "true");
      image.className = "gd-moteur gd-moteur-fige";
      const styles = conteneur.getAttribute("style");
      const camera = { center: carte.getCenter(), zoom: carte.getZoom(), bearing: carte.getBearing(), pitch: carte.getPitch() };
      const densiteEcran = carte.getPixelRatio();
      const interactions = [carte.dragPan, carte.scrollZoom, carte.touchZoomRotate, carte.keyboard, carte.dragRotate, carte.boxZoom].filter((i) => i.isEnabled());
      tailleProvisoire = true;
      carte.stop();
      interactions.forEach((i) => i.disable());
      conteneur.after(image);
      try {
        Object.assign(conteneur.style, { right: "auto", bottom: "auto", width: `${taille.largeur}px`, height: `${taille.hauteur}px`, maxWidth: "none", maxHeight: "none" });
        carte.setPixelRatio(densite);
        carte.jumpTo(camera);
        // Monde entier plus petit que l'image demandée : la carte remonterait son zoom et la vue n'y serait plus entière.
        if (Math.abs(carte.getZoom() - camera.zoom) > 1e-6 || Math.abs(carte.getCenter().lat - camera.center.lat) > 1e-6)
          throw new Error(messagesExport.vueTropLargeImage);
        return await f();
      } finally {
        if (styles === null) conteneur.removeAttribute("style"); else conteneur.setAttribute("style", styles);
        carte.setPixelRatio(densiteEcran);
        carte.jumpTo(camera);
        interactions.forEach((i) => i.enable());
        // L'image figée s'efface quand la carte est redessinée à sa taille ; l'agrandissement de l'écran reste suivi.
        carte.once("idle", () => image.remove());
        setTimeout(() => image.remove(), 2000);
        tailleProvisoire = false;
      }
    },
    canevas: () => carte.getCanvas(),
    emprise() {
      if (!pret) return null;
      const b = carte.getBounds();
      return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    },
    metresParPixel() {
      const lat = carte.getCenter().lat;
      return (40_075_016.7 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** carte.getZoom());
    },
    afficherMiniCarte(conteneurMini, coucheId) {
      if (mini && (mini.conteneur !== conteneurMini || mini.coucheId !== coucheId)) { mini.carte.remove(); mini = null; }
      if (!conteneurMini || mini) return;
      const m = new CarteMapLibre({
        container: conteneurMini,
        style: {
          version: 8,
          sources: {
            "gd-emprise": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
            ...(coucheId ? { "gd-mini-couche": { type: "vector", tiles: [adresseTuiles(coucheId)], minzoom: 0, maxzoom: 14 } } : {}),
          },
          layers: [
            { id: "gd-mini-fond", type: "background", paint: { "background-color": FOND_NEUTRE } },
            ...(coucheId ? [{ id: "gd-mini-contours", type: "line" as const, source: "gd-mini-couche", "source-layer": "objets", paint: { "line-color": "#29434a", "line-width": 0.7 } }] : []),
            { id: "gd-mini-emprise", type: "fill", source: "gd-emprise", paint: { "fill-color": "#c77b35", "fill-opacity": 0.25 } },
            { id: "gd-mini-emprise-bord", type: "line", source: "gd-emprise", paint: { "line-color": "#b0361b", "line-width": 2 } },
          ],
        },
        interactive: false,
        attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      });
      // Clic sur la mini-carte : la carte principale se recentre sur le point touché (même zoom).
      m.getCanvas().style.cursor = "pointer";
      m.on("click", (e) => carte.easeTo({ center: e.lngLat, duration: 400 }, { originalEvent: e.originalEvent }));
      mini = { carte: m, conteneur: conteneurMini, coucheId };
      m.on("load", synchroniserMini);
    },
    afficherTampon(anneau) {
      tamponActif = anneau;
      const f = () => {
        if (tamponActif !== anneau) return;
        if (!carte.getSource("gd-tampon-mesure")) {
          if (!anneau) return;
          carte.addSource("gd-tampon-mesure", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          carte.addLayer({ id: CALQUE_TAMPON, type: "line", source: "gd-tampon-mesure",
            paint: { "line-color": "#185ca0", "line-width": 2, "line-dasharray": [2, 2] } });
        }
        (carte.getSource("gd-tampon-mesure") as GeoJSONSource).setData({ type: "FeatureCollection", features: anneau ? [
          { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: anneau.map(([lon, lat]) => [lon, lat]) } },
        ] : [] });
        conteneur.setAttribute("data-gd-tampon-mesure", anneau ? "1" : "");
      };
      if (pret) f(); else if (anneau) carte.once("load", f);
    },
    afficherBornage(anneau, habillage) {
      bornageActif = anneau;
      const f = () => {
        if (bornageActif !== anneau) return;
        if (!carte.getSource(CALQUE_BORNAGE)) {
          if (!anneau) return;
          // Hachure des zones non lues : même motif que les mailles OSM non évaluées (teintes déjà employées).
          if (!carte.hasImage("gd-osm-hachure")) {
            const t = 8, px = new Uint8Array(t * t * 4);
            for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) px.set((x + y) % t < 2 ? [0x8a, 0xa3, 0xa8, 255] : [0xe3, 0xec, 0xee, 200], (y * t + x) * 4);
            carte.addImage("gd-osm-hachure", { width: t, height: t, data: px });
          }
          carte.addSource(CALQUE_BORNAGE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          carte.addLayer({ id: CALQUE_BORNAGE_ZONES, type: "fill", source: CALQUE_BORNAGE, filter: ["==", ["geometry-type"], "Polygon"],
            layout: { visibility: masqueExport ? "none" : "visible" }, paint: { "fill-pattern": "gd-osm-hachure", "fill-opacity": 0.9 } });
          carte.addLayer({ id: CALQUE_BORNAGE, type: "line", source: CALQUE_BORNAGE, filter: ["==", ["geometry-type"], "LineString"],
            layout: { visibility: masqueExport ? "none" : "visible" }, paint: { "line-color": "#1a6b70", "line-width": 2, "line-dasharray": [3, 2] } });
        }
        const zones = anneau ? habillage?.zonesNonLues ?? [] : [];
        (carte.getSource(CALQUE_BORNAGE) as GeoJSONSource).setData({ type: "FeatureCollection", features: anneau ? [
          ...zones.map(([o, s, e, n]) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] } })),
          ...[anneau, ...(habillage?.anneaux ?? [])].map((a) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: a.map(([lon, lat]) => [lon, lat]) } })),
        ] : [] });
        etiquetteBornage?.remove();
        etiquetteBornage = null;
        const coin = anneau ? habillage?.coin ?? anneau[3] : undefined;
        if (coin && habillage?.etiquette) {
          const el = document.createElement("div");
          el.className = "gd-bornage-etiquette";
          el.textContent = habillage.etiquette;
          if (masqueExport) el.style.visibility = "hidden";
          etiquetteBornage = new Marker({ element: el, anchor: "bottom-left" }).setLngLat([coin[0], coin[1]]).addTo(carte);
        }
        conteneur.setAttribute("data-gd-bornage-jeu", anneau ? "1" : "");
        conteneur.setAttribute("data-gd-bornage-zones", String(zones.length));
      };
      if (pret) f(); else if (anneau) carte.once("load", f);
    },
    afficherSite(site) {
      const f = () => {
        if (!carte.getSource("gd-site")) {
          carte.addSource("gd-site", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          carte.addLayer({ id: CALQUES_SITE[0], type: "line", source: "gd-site", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": "#c77b35", "line-width": 2, "line-dasharray": [2, 2] } });
          carte.addLayer({ id: CALQUES_SITE[1], type: "circle", source: "gd-site", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": "#c77b35", "circle-radius": 7, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
        }
        (carte.getSource("gd-site") as GeoJSONSource).setData(site ? { type: "FeatureCollection", features: [
          { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [cercleSite(site.lon, site.lat, site.rayonM)] } },
          { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [site.lon, site.lat] } },
        ] } : { type: "FeatureCollection", features: [] });
        conteneur.setAttribute("data-gd-site-signes", site ? "1" : "");
      };
      if (pret) f(); else carte.once("load", f);
    },
    afficherSitePrive(site) {
      const f = () => {
        if (!carte.getSource("gd-site-prive")) {
          carte.addSource("gd-site-prive", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          const poly: ExpressionSpecification = ["==", ["get", "role"], "site"];
          carte.addLayer({ id: CALQUES_SITE_PRIVE[0], type: "fill", source: "gd-site-prive", filter: poly, paint: { "fill-color": "#7b3fa0", "fill-opacity": 0.12 } });
          carte.addLayer({ id: CALQUES_SITE_PRIVE[1], type: "line", source: "gd-site-prive", filter: poly, paint: { "line-color": "#7b3fa0", "line-width": 2.5 } });
          carte.addLayer({ id: CALQUES_SITE_PRIVE[2], type: "circle", source: "gd-site-prive", filter: ["all", ["==", ["get", "role"], "site"], ["==", ["geometry-type"], "Point"]], paint: { "circle-color": "#7b3fa0", "circle-radius": 7, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
          carte.addLayer({ id: CALQUES_SITE_PRIVE[3], type: "line", source: "gd-site-prive", filter: ["==", ["get", "role"], "perimetre"], paint: { "line-color": "#7b3fa0", "line-width": 1.5, "line-dasharray": [4, 3] } });
          carte.addLayer({ id: CALQUES_SITE_PRIVE[4], type: "line", source: "gd-site-prive", filter: ["==", ["get", "role"], "visee"], paint: { "line-color": "#7b3fa0", "line-width": 6 } });
        }
        (carte.getSource("gd-site-prive") as GeoJSONSource).setData(site ? { type: "FeatureCollection", features: [
          ...(site.contour ? [{ type: "Feature" as const, properties: { role: "site" }, geometry: site.contour as Feature["geometry"] }] : []),
          ...(site.visee ? [{ type: "Feature" as const, properties: { role: "visee" }, geometry: site.visee as Feature["geometry"] }] : []),
          ...site.perimetres.map((p) => ({ type: "Feature" as const, properties: { role: "perimetre", echelle: p.echelle }, geometry: { type: "LineString" as const, coordinates: p.anneau.map((q) => [q[0], q[1]]) } })),
        ] } : { type: "FeatureCollection", features: [] });
        conteneur.setAttribute("data-gd-site-prive-carte", site ? String((site.contour ? 1 : 0) + site.perimetres.length) : "");
        conteneur.toggleAttribute("data-gd-site-prive-visee", !!site?.visee);
      };
      if (pret) f(); else carte.once("load", f);
    },
    afficherAccueil(coucheId) {
      accueilVoulu = coucheId;
      if (pret) { posees(); appliquerAccueil(); } else carte.once("load", () => { posees(); appliquerAccueil(); });
    },
    afficherTerritoire(contour) {
      const f = () => {
        const src = carte.getSource("gd-territoire") as GeoJSONSource | undefined;
        src?.setData(contour ? { type: "Feature", properties: {}, geometry: contour as Feature["geometry"] } : { type: "FeatureCollection", features: [] });
      };
      if (pret) f(); else carte.once("load", f);
    },
    afficherChamp(champ) {
      const f = () => {
        // Même champ, autre pas (animation) : l'image est remplacée sur place, l'ancienne reste jusqu'à l'arrivée de la nouvelle.
        const source = carte.getSource("gd-champ-image") as ImageSource | undefined;
        const cle = champ ? JSON.stringify(champ.coins) : "";
        if (champ?.image && source && conteneur.getAttribute("data-gd-champ-coins") === cle) {
          const url = imageEnPng(champ.image);
          if (url) { source.updateImage({ url }); return; }
        }
        conteneur.setAttribute("data-gd-champ-coins", cle);
        for (const id of CALQUES_CHAMP) if (carte.getLayer(id)) carte.removeLayer(id);
        for (const id of ["gd-champ-image", "gd-champ-emprise"]) if (carte.getSource(id)) carte.removeSource(id);
        conteneur.setAttribute("data-gd-champ-carte", champ ? (champ.image ? "valeurs" : "schema") : "");
        if (!champ || champ.coins.length !== 4) return;
        const coins = champ.coins.map((c) => [c[0], c[1]] as [number, number]) as [[number, number], [number, number], [number, number], [number, number]];
        if (champ.image) {
          // Pixels nets, sans lissage ; aucun fondu : deux périodes ne se mélangent jamais à l'écran.
          const url = imageEnPng(champ.image);
          if (url) {
            carte.addSource("gd-champ-image", { type: "image", url, coordinates: coins });
            carte.addLayer({ id: CALQUES_CHAMP[0], type: "raster", source: "gd-champ-image", paint: { "raster-opacity": 0.85, "raster-resampling": "nearest", "raster-fade-duration": 0 } });
          }
        }
        carte.addSource("gd-champ-emprise", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...coins, coins[0]]] } } });
        carte.addLayer({ id: CALQUES_CHAMP[1], type: "line", source: "gd-champ-emprise", paint: { "line-color": "#1a6b70", "line-width": 1.5, "line-dasharray": [2, 2] } });
      };
      if (pret) f(); else carte.once("load", f);
    },
    definirGlobe(actif) {
      globeVoulu = actif;
      const f = () => {
        if (actif !== globeVoulu) return;
        projeter(actif || globeCarte);
        if (actif) carte.jumpTo({ zoom: Math.min(carte.getZoom(), 1.5), bearing: 0, pitch: 0 });
        else if (en3D) carte.jumpTo({ pitch: INCLINAISON_3D });
      };
      if (pret) f(); else carte.once("load", f);
    },
    tournerGlobe(finDuPas) {
      if (!pret || carte.isMoving()) return;
      const centre = carte.getCenter();
      const debut = performance.now();
      let images = 0;
      // MapLibre appelle easing à chaque image du mouvement. Un mouvement interrompu
      // avant t = 1 ne livre aucune mesure et ne nécessite aucun écouteur à détacher.
      carte.easeTo({ center: [centre.lng + 0.45, centre.lat], duration: 950, easing: (t) => {
        images++;
        if (t === 1) finDuPas?.(images, performance.now() - debut);
        return t;
      } }, { rotationSource: true });
    },
    afficherPays(contours, selection) {
      const f = () => {
        const id = "gd-contours-pays";
        if (!carte.getSource(id) && !contours.length) return;
        if (!carte.getSource(id)) {
          carte.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          carte.addLayer({ id, type: "fill", source: id, paint: {
            "fill-color": ["case", ["==", ["get", "selection"], true], "#4c9288", "#a6c4bb"],
            "fill-opacity": 0.65,
          } }, "gd-trace-ligne");
          carte.addLayer({ id: "gd-contours-pays-trait", type: "line", source: id, paint: { "line-color": "#367b73", "line-width": 1.25 } }, "gd-trace-ligne");
        }
        (carte.getSource(id) as GeoJSONSource).setData({
          type: "FeatureCollection",
          features: contours.flatMap(({ code, geometrie }) => geometrie && typeof geometrie === "object" ? [{
            type: "Feature", properties: { code, selection: code === selection }, geometry: geometrie as Feature["geometry"],
          }] : []),
        });
      };
      if (pret) f(); else carte.once("load", f);
    },
    afficherEmprises(emprises) {
      const f = () => {
        if (!carte.getSource("gd-emprises")) {
          carte.addSource("gd-emprises", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          // Teintes déjà employées par la carte (aucune nouvelle couleur) : emprise = rectangle tireté, remplissage léger.
          carte.addLayer({ id: CALQUES_EMPRISES[0], type: "fill", source: "gd-emprises", paint: { "fill-color": "#1a6b70", "fill-opacity": 0.06 } });
          carte.addLayer({ id: CALQUES_EMPRISES[1], type: "line", source: "gd-emprises", paint: { "line-color": "#1a6b70", "line-width": 2, "line-dasharray": [3, 2] } });
        }
        const liste = (emprises ?? []).filter((g): g is Feature["geometry"] => !!g && typeof g === "object");
        (carte.getSource("gd-emprises") as GeoJSONSource).setData({ type: "FeatureCollection", features: liste.map((geometry) => ({ type: "Feature", properties: {}, geometry })) });
        conteneur.setAttribute("data-gd-emprises", String(liste.length));
      };
      if (pret) f(); else carte.once("load", f);
    },
    afficherContexteOsm(c) {
      const f = () => {
        const vide: FeatureCollection = { type: "FeatureCollection", features: [] };
        const enCollection = (g: readonly unknown[]) => ({ type: "FeatureCollection", features: g.filter((x) => !!x && typeof x === "object").map((geometry) => ({ type: "Feature", properties: {}, geometry })) });
        if (!carte.getSource("gd-osm-voirie")) {
          // Hachure des mailles non évaluées : motif 8 × 8 dessiné ici, aux teintes déjà employées (#e3ecee, #8aa3a8).
          if (!carte.hasImage("gd-osm-hachure")) {
            const t = 8, px = new Uint8Array(t * t * 4);
            for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) {
              const trait = (x + y) % t < 2;
              px.set(trait ? [0x8a, 0xa3, 0xa8, 255] : [0xe3, 0xec, 0xee, 200], (y * t + x) * 4);
            }
            carte.addImage("gd-osm-hachure", { width: t, height: t, data: px });
          }
          for (const id of ["gd-osm-voirie", "gd-osm-bati", "gd-osm-vegetation", "gd-osm-eau", "gd-osm-mailles", "gd-osm-blocs"]) carte.addSource(id, { type: "geojson", data: vide });
          carte.addLayer({ id: "gd-osm-mailles", type: "fill", source: "gd-osm-mailles", paint: { "fill-pattern": "gd-osm-hachure", "fill-opacity": 0.9 } });
          // Aplats opaques : la couleur vue sur la carte est exactement celle de la légende.
          // Teintes de départ de la végétation et de l'eau : celles du style natif de Colorgram.
          const natif = resolvePalette(originalColorgramPalette()).roles;
          const forme = (f: string): FilterSpecification => ["==", ["get", "forme"], f];
          carte.addLayer({ id: "gd-osm-vegetation", type: "fill", source: "gd-osm-vegetation", paint: { "fill-color": natif.vegetation } });
          carte.addLayer({ id: "gd-osm-eau", type: "fill", source: "gd-osm-eau", filter: forme("surface"), paint: { "fill-color": natif.water } });
          carte.addLayer({ id: "gd-osm-eau-cours", type: "line", source: "gd-osm-eau", filter: forme("cours"), layout: { "line-cap": "round" }, paint: { "line-color": natif.water, "line-width": 3 } });
          carte.addLayer({ id: "gd-osm-eau-intermittente", type: "line", source: "gd-osm-eau", filter: forme("cours-intermittent"), paint: { "line-color": natif.water, "line-width": 3, "line-dasharray": [2, 1.5] } });
          carte.addLayer({ id: "gd-osm-bati", type: "fill", source: "gd-osm-bati", paint: { "fill-color": "#e3ecee" } });
          carte.addLayer({ id: "gd-osm-bati-trait", type: "line", source: "gd-osm-bati", paint: { "line-color": "#8aa3a8", "line-width": 0.8 } });
          const largeur: ExpressionSpecification = ["match", ["get", "classe"], "principale", 7, "secondaire", 3, "desserte", 1.6, 2];
          const connue: FilterSpecification = ["!=", ["get", "classe"], "non-evaluee"];
          carte.addLayer({ id: "gd-osm-voirie-halo", type: "line", source: "gd-osm-voirie", filter: connue, layout: { "line-cap": "round" }, paint: { "line-color": "#fff", "line-width": ["+", largeur, 3] } });
          carte.addLayer({ id: "gd-osm-voirie", type: "line", source: "gd-osm-voirie", filter: connue, layout: { "line-cap": "round" }, paint: { "line-color": "#577079", "line-width": largeur } });
          carte.addLayer({ id: "gd-osm-voirie-non-evaluee", type: "line", source: "gd-osm-voirie", filter: ["==", ["get", "classe"], "non-evaluee"], paint: { "line-color": "#577079", "line-width": 2, "line-dasharray": [3, 2] } });
          carte.addLayer({ id: CALQUE_BATI_3D, type: "fill-extrusion", source: "gd-osm-bati", filter: ["has", "hauteurM"], layout: { visibility: en3D ? "visible" : "none" },
            paint: { "fill-extrusion-color": "#e3ecee", "fill-extrusion-height": ["get", "hauteurM"] } });
          carte.addLayer({ id: "gd-osm-blocs", type: "line", source: "gd-osm-blocs", paint: { "line-color": "#1a6b70", "line-width": 2 } });
          peindreColorgram(...derniereColorgram);
        }
        (carte.getSource("gd-osm-vegetation") as GeoJSONSource).setData((c?.vegetation ?? vide) as FeatureCollection);
        (carte.getSource("gd-osm-eau") as GeoJSONSource).setData((c?.eau ?? vide) as FeatureCollection);
        (carte.getSource("gd-osm-voirie") as GeoJSONSource).setData((c?.voirie ?? vide) as FeatureCollection);
        (carte.getSource("gd-osm-bati") as GeoJSONSource).setData((c?.bati ?? vide) as FeatureCollection);
        (carte.getSource("gd-osm-mailles") as GeoJSONSource).setData(enCollection(c?.nonEvaluees ?? []) as FeatureCollection);
        (carte.getSource("gd-osm-blocs") as GeoJSONSource).setData(enCollection(c?.blocs ?? []) as FeatureCollection);
        conteneur.setAttribute("data-gd-osm-carte", c ? String(c.nonEvaluees.length) : "");
      };
      if (pret) f(); else carte.once("load", f);
    },
    afficherEntite(contour) {
      const f = () => {
        const src = carte.getSource("gd-entite") as GeoJSONSource | undefined;
        src?.setData(contour ? { type: "Feature", properties: {}, geometry: contour as Feature["geometry"] } : { type: "FeatureCollection", features: [] });
      };
      if (pret) f(); else carte.once("load", f);
    },
    afficherTerrain(t) {
      terrainVoulu = t;
      if (pret) { posees(); appliquerTerrain(); } else carte.once("load", () => { posees(); appliquerTerrain(); });
    },
    async masquerTerritoire(masque, sitePrive = null, altitude = false) {
      masqueExport = masque;
      etiquetteBornage?.getElement().style.setProperty("visibility", masque ? "hidden" : "visible");
      if (!pret) return;
      // Le terrain (TER-05) n'appartient pas à la carte enregistrée : ses droits d'export ne sont pas jugés par l'export
      // de la carte, il n'entre donc jamais dans l'image (export PNG, impression).
      for (const id of ["gd-territoire-lisere", "gd-territoire-trait", "gd-contours-pays", "gd-contours-pays-trait", ...CALQUES_ACCUEIL, ...CALQUES_TERRAIN, CALQUE_TAMPON, CALQUE_BORNAGE, CALQUE_BORNAGE_ZONES, ...CALQUES_SITE, ...CALQUES_SITE_PRIVE, ...CALQUES_EMPRISES, ...CALQUES_OSM, ...CALQUES_CHAMP]) if (carte.getLayer(id)) carte.setLayoutProperty(id, "visibility", (masque && !(altitude && id === "gd-terrain-altitude")) || (id === CALQUE_BATI_3D && !en3D) ? "none" : "visible");
      // L'image est un plan à l'échelle : prise à plat, la vue 3D revient ensuite.
      if (en3D) carte.jumpTo({ pitch: masque ? 0 : INCLINAISON_3D });
      if (masque && sitePrive && !vuePersonne) {
        // Site privé actif : cadrage arrondi, zones de même étendue et tracé en cours masqués.
        const c = carte.getCenter(), zoom = carte.getZoom();
        const interactions = [carte.dragPan, carte.scrollZoom, carte.touchZoomRotate, carte.keyboard, carte.dragRotate, carte.boxZoom, carte.doubleClickZoom].filter((i) => i.isEnabled());
        carte.stop();
        interactions.forEach((i) => i.disable());
        const calquesTrace = ["gd-trace-ligne", "gd-trace-points"].filter((id) => carte.getLayer(id));
        calquesTrace.forEach((id) => carte.setLayoutProperty(id, "visibility", "none"));
        masquerZones(sitePrive.zonesMasquees);
        vuePersonne = { retablir: () => {
          carte.jumpTo({ center: c, zoom });
          calquesTrace.forEach((id) => carte.setLayoutProperty(id, "visibility", "visible"));
          masquerZones([]);
          interactions.forEach((i) => i.enable());
        } };
        const a = cameraArrondie({ lon: c.lng, lat: c.lat, zoom }, { largeur: conteneur.clientWidth, hauteur: conteneur.clientHeight });
        carte.jumpTo({ center: [a.lon, a.lat], zoom: a.zoom });
      } else if (!masque && vuePersonne) { vuePersonne.retablir(); vuePersonne = null; }
      await new Promise<void>((resoudre) => {
        const fin = setTimeout(resoudre, 2000);
        carte.once("idle", () => { clearTimeout(fin); resoudre(); });
        carte.triggerRepaint();
      });
    },
    canevasMiniCarte: () => mini?.carte.getCanvas() ?? null,
    detruire: () => { etiquetteBornage?.remove(); mini?.carte.remove(); carte.remove(); },
  };
}
