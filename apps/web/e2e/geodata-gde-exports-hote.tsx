// Hôte de recette GDE-L05 hors du produit. Les appels HTTP sont interceptés par Playwright.
// Alt+N passe par la table unique `raccourcis.ts`, comme dans PageGeoData ; l'aide « ? » lit la même table.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { demarrerTraductionDom } from "../src/lib/i18n/dom";
import { Traducteur } from "../src/lib/i18n/traduire";
import en from "../src/lib/i18n/en.json";
import { api } from "../src/modules/geodata/client";
import { commandeDeTouche } from "../src/modules/geodata/raccourcis";
import { AideRaccourcis } from "../src/modules/geodata/panneaux/AideRaccourcis";
import { DiagrammeEtude } from "../src/modules/geodata/panneaux/DiagrammeEtude";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));
const { zones } = await api.zones();
const carte = await api.carte("temoin");

function Hote() {
  const [aide, ouvrirAide] = useState(false);
  useEffect(() => {
    const ecouter = (e: KeyboardEvent) => {
      const cible = e.target as HTMLElement | null;
      const commande = commandeDeTouche(e, {
        saisie: !!cible?.closest("input, select, textarea, [contenteditable='true']"), dansRecherche: false, carteDisponible: true,
        ficheOuverte: false, niveauChoisi: false, descentePossible: false,
        diagrammeOuvert: !!document.querySelector("dialog.gd-diagramme[open]"),
      });
      if (commande === "aide-raccourcis") { e.preventDefault(); ouvrirAide(true); }
      if (commande !== "exporter-diagramme") return;
      e.preventDefault();
      document.querySelector<HTMLButtonElement>("dialog.gd-diagramme[open] [data-gd-exporter-diagramme]:not(:disabled)")?.click();
    };
    window.addEventListener("keydown", ecouter);
    return () => window.removeEventListener("keydown", ecouter);
  }, []);
  return <div className="geodata-page">
    <DiagrammeEtude zone={zones[0]!} composition={{ ...COMPOSITION_INITIALE, couches: carte.composition.couches }} />
    {aide && <AideRaccourcis onFermer={() => ouvrirAide(false)} />}
  </div>;
}
createRoot(document.body.appendChild(document.createElement("main"))).render(<Hote />);
