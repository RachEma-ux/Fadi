import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";

export function ProjectAssistantPolicy({ projectId }: { projectId: string }) {
  const [interdit, setInterdit] = useState<boolean | null>(null);
  const [erreur, setErreur] = useState(false);
  const [attente, setAttente] = useState(false);
  const route = "/projects/" + encodeURIComponent(projectId) + "/sandbox/assistant";
  useEffect(() => {
    let actif = true;
    void apiRequest<{ interdit: boolean }>(route).then(x => { if (actif) setInterdit(x.interdit); }).catch(() => { if (actif) setErreur(true); });
    return () => { actif = false; };
  }, [route]);
  const changer = async () => {
    if (attente || interdit === null) return;
    setAttente(true); setErreur(false);
    try {
      const x = await apiRequest<{ interdit: boolean }>(route, { method: "PUT", body: JSON.stringify({ interdit: !interdit }) });
      setInterdit(x.interdit);
    } catch { setErreur(true); }
    finally { setAttente(false); }
  };
  return <div data-projet-assistant>
    <label><input type="checkbox" checked={interdit === true} disabled={attente || interdit === null} onChange={() => void changer()} /> Interdire l’assistant intégré pour ce projet</label>
    <p className="programme-note">Cette restriction bloque les transferts même si le service est configuré.</p>
    {erreur && <p role="alert">Le réglage du projet n’a pas pu être chargé ou enregistré.</p>}
  </div>;
}
