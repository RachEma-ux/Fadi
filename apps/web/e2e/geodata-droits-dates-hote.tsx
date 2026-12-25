// Hôte de recette E40 (entrée esbuild, hors application) : écrans réels, données synthétiques données par la recette.
import { createRoot } from "react-dom/client";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import { Traducteur } from "../src/lib/i18n/traduire";
import en from "../src/lib/i18n/en.json";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";
import { CarteCoucheOsm } from "../src/modules/geodata/panneaux/ContexteOsm";
import { GabaritsContexte } from "../src/modules/geodata/panneaux/GabaritsContexte";
import { PanneauPrix } from "../src/modules/geodata/panneaux/PrixImmobiliers";
import { MapTilerKeyDialog } from "../src/modules/parcours/MapTilerCard";
import { MaptilerSettings } from "../src/routes/ParametresPage";

const rien = () => undefined;
const page = (contenu) => <main className="geodata-page"><div className="gd-corps">{contenu}</div></main>;
const volet = (contenu) => page(<aside className="gd-panneau" style={{ width: "min(420px, 100%)", overflow: "auto" }}>{contenu}</aside>);
window.monter = (ecran, donnees) => {
  if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));
  createRoot(document.getElementById("app")).render(
    ecran === "gabarits" ? page(<GabaritsContexte onFermer={rien} />)
      : ecran === "prix" ? volet(<PanneauPrix catalogue={[]} />)
      : ecran === "osm" ? volet(<ul className="gd-liste"><CarteCoucheOsm couche="voirie" etat={donnees} zoom={14} sitePriveActif={false} deplie detailOuvert onBasculer={rien} onLireBloc={rien} /></ul>)
      : ecran === "parametres" ? <main className="page"><MaptilerSettings fourni={false} /></main>
      : <main className="page design-compass"><MapTilerKeyDialog onClose={rien} onReady={rien} /></main>,
  );
};
