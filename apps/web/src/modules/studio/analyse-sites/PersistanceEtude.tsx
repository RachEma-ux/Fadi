import { ScenariosSite } from "./ScenariosSite";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, ApiError } from "../../../lib/api";
import { lireConfiguration, type Configuration } from "./configuration";

const api = "/studio05/api/studies";
interface Version { id: string; revision: number }
interface Selection extends Version { nom: string }

export function PersistanceEtude({ configuration, restaurer }: {
  configuration: Configuration; restaurer: (configuration: Configuration) => void;
}) {
  const [version, setVersion] = useState<Version | null>(null);
  const [instantane, setInstantane] = useState("");
  const [message, setMessage] = useState("");
  const [conflit, setConflit] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [selection, setSelection] = useState("");
  const verrou = useRef(false);
  const creation = useRef<string | null>(null);
  // Une réouverture peut prendre du temps. Préserver les modifications saisies depuis le clic.
  const document = JSON.stringify(configuration);
  const courant = useRef(document);
  courant.current = document;
  const liste = useQuery({ queryKey: ["studio05", "studies"], queryFn: ({signal}) => apiRequest<{studies: Selection[]}>(api, {signal}) });

  async function executer(action: () => Promise<void>) {
    if (verrou.current) return;
    verrou.current = true;
    setOccupe(true);
    setMessage("");
    try { await action(); }
    catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        creation.current = null;
        setConflit(true);
        setMessage("Une autre révision existe. Votre saisie est conservée.");
      } else setMessage("Opération impossible. Votre saisie est conservée.");
    } finally { verrou.current = false; setOccupe(false); }
  }

  function enregistrer(copie: boolean) {
    void executer(async () => {
      const cible = copie ? null : version;
      if (!cible) creation.current ??= crypto.randomUUID();
      const v = await apiRequest<Version>(cible ? api + "/" + cible.id : api, {
        method: cible ? "PUT" : "POST", body: JSON.stringify({ configuration, ...(cible ? { expectedRevision: cible.revision } : { creationId: creation.current }) }),
      });
      creation.current = null;
      setVersion(v);
      setSelection(v.id);
      setInstantane(document);
      setConflit(false);
      void liste.refetch();
    });
  }
  function ouvrir(id: string) {
    void executer(async () => {
      const v = await apiRequest<Version & { configuration: unknown }>(api + "/" + encodeURIComponent(id));
      const value = lireConfiguration(v.configuration);
      if (courant.current !== document) { setMessage("Modification pendant la lecture. Votre saisie est conservée."); return; }
      restaurer(value);
      setInstantane(JSON.stringify(value));
      setVersion({ id: v.id, revision: v.revision });
      setSelection(id);
      setConflit(false);
    });
  }
  return <fieldset disabled={occupe}>
    <legend>Études du compte</legend>
    <label>Étude enregistrée
      <select value={selection} onChange={e => setSelection(e.target.value)}>
        <option value="">Choisir une étude</option>
        {liste.data?.studies.map(v => <option key={v.id} value={v.id}>{v.nom || "Étude sans titre"} · r{v.revision}</option>)}
      </select>
    </label>
    {liste.isError && <button type="button" onClick={() => void liste.refetch()}>Réessayer la liste</button>}
    <button type="button" disabled={!selection} onClick={() => ouvrir(selection)}>Remplacer le brouillon par la version enregistrée</button>
    <button type="button" disabled={conflit} onClick={() => enregistrer(false)}>Enregistrer sur le compte</button>
    {conflit && <button type="button" onClick={() => enregistrer(true)}>Enregistrer une copie</button>}
    {version && <ScenariosSite key={version.id + "/" + version.revision} etude={version} modifie={document !== instantane || conflit} />}
    <p role="status">{message || (occupe ? "Opération en cours…" : version && instantane === document ? "Enregistré sur le compte" : "Brouillon de session")}</p>
  </fieldset>;
}
