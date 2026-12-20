// Hôte de recette hors du produit (Compute Engine, lot B8.1) : le vrai volet « Champs et récits », lectures HTTP
// interceptées par Playwright ; chaque affichage transmis à la carte est relevé dans `window.__affichages`.
import { createRoot } from "react-dom/client";
import { PanneauChamps } from "../src/modules/geodata/panneaux/Champs";
import type { AffichageChamp } from "../src/modules/geodata/champs-ops";
import { bornesValeurs, grilleDuPas, imageGrille } from "../src/modules/geodata/champs-ops";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

const w = window as unknown as { __affichages: (AffichageChamp | null)[]; __outils: object };
w.__affichages = [];
w.__outils = { bornesValeurs, grilleDuPas, imageGrille };
createRoot(document.body.appendChild(document.createElement("main"))).render(
  <div className="geodata-page"><PanneauChamps onAfficher={(a) => { w.__affichages.push(a); }} onVue={() => undefined} /></div>,
);
