// Hôte de recette hors du produit (Compute Engine, lot B8.1) : le vrai volet « Champs et récits » et l'état qu'il partage
// avec la carte (`useChampCarte`, E57), lectures HTTP interceptées par Playwright ; chaque affichage transmis à la carte
// est relevé dans `window.__affichages`.
import { createRoot } from "react-dom/client";
import { useChampCarte } from "../src/modules/geodata/panneaux/ChampCarte";
import { PanneauChamps } from "../src/modules/geodata/panneaux/Champs";
import type { AffichageChamp } from "../src/modules/geodata/champs-ops";
import { grilleDuPas, imageGrille, rampeSource } from "../src/modules/geodata/champs-ops";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

const w = window as unknown as { __affichages: (AffichageChamp | null)[]; __outils: object };
w.__affichages = [];
w.__outils = { grilleDuPas, imageGrille, rampeSource };
const afficher = (a: AffichageChamp | null) => { w.__affichages.push(a); };
function Hote() {
  const carte = useChampCarte(afficher);
  return <div className="geodata-page"><PanneauChamps carte={carte} onVue={() => undefined} vue={() => null} /></div>;
}
createRoot(document.body.appendChild(document.createElement("main"))).render(<Hote />);
