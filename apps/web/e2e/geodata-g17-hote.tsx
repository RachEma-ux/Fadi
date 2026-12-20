// Hôte de recette hors du produit. Les lectures HTTP sont interceptées par Playwright.
import { createRoot } from "react-dom/client";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import { Traducteur } from "../src/lib/i18n/traduire";
import en from "../src/lib/i18n/en.json";
import { api } from "../src/modules/geodata/client";
import { DiagrammeEtude } from "../src/modules/geodata/panneaux/DiagrammeEtude";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));
const { zones } = await api.zones();
const carte = await api.carte("temoin");
createRoot(document.body.appendChild(document.createElement("main"))).render(
  <div className="geodata-page"><DiagrammeEtude zone={zones[0]!}
    composition={{ ...COMPOSITION_INITIALE, couches: carte.composition.couches }} /></div>
);
