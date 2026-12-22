/** Hôte synthétique de la recette GLB. Le panneau Études utilise son vrai client HTTP. */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import en from "../src/lib/i18n/en.json";
import { Traducteur } from "../src/lib/i18n/traduire";
import { api } from "../src/modules/geodata/client";
import { Etudes } from "../src/modules/geodata/panneaux/travail";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));

const { zones } = await api.zones();
const couches = await Promise.all(["triangle-synthetique", "milieu-synthetique", "haut-synthetique"].map(id => api.couche(id)));
const composition = {
  ...COMPOSITION_INITIALE, camera: { lon: 0, lat: 0, zoom: 13, cap: 0 },
  couches: couches.map(c => ({ coucheId: c.id, versionId: c.version.id, filtre: null, visible: true, opacite: 1, style: c.styleDefaut })),
};
const ignorer = () => undefined;
createRoot(document.body.appendChild(document.createElement("main"))).render(<StrictMode>
  <div className="geodata-page">
    <Etudes composition={composition} outil="navigation" trace={null} tracePret={null} couchesPolygones={couches} zones={zones}
      onOutil={ignorer} onTerminer={ignorer} onAnnulerTrace={ignorer} onZonesChangees={ignorer} onCentrer={ignorer} />
  </div>
</StrictMode>);
