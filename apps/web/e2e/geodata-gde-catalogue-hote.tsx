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
const racine=createRoot(document.body.appendChild(document.createElement("main")));
function monter(z: NonNullable<typeof zone>, c: typeof carte) {
  racine.render(
    <div className="geodata-page"><DiagrammeEtude zone={z} composition={c.composition} /></div>
  );
}
monter(zone,carte);
// Changer les propriétés de l’hôte sans recharger la page ni recréer la session.
window.addEventListener("t07-selection",async e=>{
  const {zoneId,carteId}=(e as CustomEvent<{zoneId:string;carteId:string}>).detail;
  const z=(await api.zones()).zones.find(v=>v.id===zoneId);
  if(!z)throw new Error("Zone du témoin absente.");
  monter(z,await api.carte(carteId));
});
