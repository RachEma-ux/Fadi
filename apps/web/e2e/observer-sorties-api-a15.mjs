import { subscribe } from "node:diagnostics_channel";
import { appendFileSync } from "node:fs";
import { Server } from "node:http";

// Préchargé dans l'API du banc de recette. Le relevé ne contient que des identifiants de recette, des phases et des compteurs.
const releve = process.env.FADI_E2E_A15_SORTIES_API;
if (releve) {
  appendFileSync(releve, "", { mode: 0o600 });

  const noter = (ligne) => appendFileSync(releve, JSON.stringify(ligne) + "\n", { mode: 0o600 });
  const emission = Server.prototype.emit;

  Server.prototype.emit = function (evenement, ...args) {
    if (evenement !== "request") return emission.call(this, evenement, ...args);
    const [requete, reponse] = args;
    const id = requete.headers["x-fadi-recette-a15"];
    if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) return emission.call(this, evenement, ...args);

    const chemin = requete.url.split("?", 1)[0];
    let phase;
    if (requete.method === "POST" && chemin === "/mcp/planche") {
      phase = requete.headers["x-fadi-recette-a15-proposition"] === "1" ? "proposition" : "mcp";
    } else if (chemin === "/sandbox/agents/propositions/accepter" && requete.method === "POST") {
      phase = "accord";
    } else if (chemin.startsWith("/sandbox/agents/propositions/")) {
      phase = requete.method === "POST" && chemin.endsWith("/refuser") ? "refus" : "lecture";
    }
    if (!phase) return emission.call(this, evenement, ...args);

    const borne = requete.headers["x-fadi-recette-a15-borne"];
    if (phase === "proposition" && borne === "debut") noter({ id, borne });
    reponse.once("finish", () => {
      noter({ id, phase, statut: reponse.statusCode });
      if (requete.method === "GET" && chemin.endsWith("/journal") && borne === "fin" && reponse.statusCode === 200) {
        noter({ id, borne });
      }
    });
    return emission.call(this, evenement, ...args);
  };

  // Les sorties sont enregistrées sans identifiant de requête, y compris depuis une file de travail partagée.
  // Le consommateur retient uniquement les lignes écrites entre les deux bornes du témoin.
  subscribe("undici:request:create", () => noter({ sortie: "fetch" }));
  subscribe("http.client.request.created", () => noter({ sortie: "HTTP/1" }));
  subscribe("http2.client.stream.created", () => noter({ sortie: "HTTP/2" }));
}
