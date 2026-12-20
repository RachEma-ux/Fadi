// Hôte de recette uniquement. Playwright intercepte les lectures et les verdicts HTTP.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import { Traducteur } from "../src/lib/i18n/traduire";
import en from "../src/lib/i18n/en.json";
import { api } from "../src/modules/geodata/client";
import { Export } from "../src/modules/geodata/panneaux/travail";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));
// Observer la résolution effective du client, même après démontage du volet.
const envoyer = api.exporterContour;
api.exporterContour = async (...args) => {
  const resultat = await envoyer(...args);
  document.body.dataset.verdict = resultat.id;
  return resultat;
};
const root = createRoot(document.body.appendChild(document.createElement("main")));
async function afficher() {
  const { zones } = await api.zones();
  const carte = await api.carte("temoin");
  const couche = await api.couche(carte.composition.couches[0]!.coucheId);
  const { fonds } = await api.espace();
  root.render(<StrictMode><div className="geodata-page">
    <button id="relire" onClick={afficher}>Relire</button>
    <aside className="gd-volet gd-ouvert">
      <Export carte={carte} composition={carte.composition} zone={zones[0] ?? null} enregistree
        couches={new Map([[couche.id, couche]])} fond={fonds[0]} analyses={[]}
        onExporter={ids => api.exporter(carte.id, carte.revision, ids)} />
    </aside>
  </div></StrictMode>);
}
await afficher();
