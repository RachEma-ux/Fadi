// T07 sur la session réelle de la base jetable.
import { createRoot } from "react-dom/client";
import { demarrerLangue } from "../src/lib/i18n/demarrer";
import { DiagrammeEtude } from "../src/modules/geodata/panneaux/DiagrammeEtude";
import { api } from "../src/modules/geodata/client";
import "../src/style.css";
import "../src/modules/geodata/geodata.css";

await demarrerLangue();
const params = new URLSearchParams(location.search);
const zone = (await api.zones()).zones.find(z => z.id === params.get("zoneId"));
if (!zone) throw new Error("Zone du témoin absente.");
const carte = await api.carte(params.get("carteId")!);
createRoot(document.body.appendChild(document.createElement("main"))).render(
  <div className="geodata-page"><DiagrammeEtude zone={zone} composition={carte.composition} /></div>
);
