import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useAuth } from "../../../lib/auth-context";
import { apiRequest } from "../../../lib/api";
import { useRef, useState, type Dispatch } from "react";
import { couleursInitiales, reduirePalette, roles } from "./palette-etude";

type Props = { palette: Parameters<typeof reduirePalette>[0]; agir: Dispatch<Parameters<typeof reduirePalette>[1]> };
type PalettePrivee = { id: string; nom: string; couleurs: Props["palette"]["couleurs"] };
const chemin = "/preferences/studio05-palettes";

export function ColorgramEtude(props: Props) {
  const { user } = useAuth();
  return user ? <EditeurPalette key={user.id} {...props} compte={user.id} /> : null;
}
function EditeurPalette({ palette, agir, compte }: Props & { compte: string }) {
  const [nom, nommer] = useState("");
  const c = palette.couleurs;
  const cle = ["account", compte, "studio05-palettes"];
  const cache = useQueryClient();
  const collection = useQuery({
    queryKey: cle, queryFn: ({ signal }) => apiRequest<{ palettes: PalettePrivee[] }>(chemin, { signal }),
  });
  const tentative = useRef<PalettePrivee | null>(null);
  const creation = useMutation({
    mutationFn: (entree: PalettePrivee) => apiRequest<PalettePrivee>(chemin, { method: "POST", body: JSON.stringify(entree) }),
    onSuccess: async () => {
      tentative.current = null;
      nommer("");
      await cache.invalidateQueries({ queryKey: cle });
    },
  });
  function sauver() {
    const derniere = tentative.current;
    if (!derniere || derniere.nom !== nom.trim() || derniere.couleurs !== c) {
      tentative.current = { id: crypto.randomUUID(), nom: nom.trim(), couleurs: c };
    }
    creation.mutate(tentative.current!);
  }
  return <section aria-label="Colorgram">
    <h2>Colorgram</h2>
    {roles.map(role => <div key={role}>
      <label>{role}<input type="color" value={c[role]} disabled={palette.verrous.includes(role)}
        onChange={e => agir({ type: "appliquer", couleurs: { [role]: e.target.value } })}/></label>
      <button aria-pressed={palette.verrous.includes(role)} onClick={() => agir({ type: "verrou", role })}>Verrouiller {role}</button>
    </div>)}
    <button onClick={() => agir({ type: "appliquer", couleurs: couleursInitiales })}>Réinitialiser</button>
    <button disabled={!palette.avant.length} onClick={() => agir({ type: "annuler" })}>Annuler</button>
    <button disabled={!palette.apres.length} onClick={() => agir({ type: "retablir" })}>Rétablir</button>
    <label>Nom de la palette<input maxLength={60} value={nom} onChange={e => nommer(e.target.value)} /></label>
    <button disabled={!nom.trim() || !collection.data || collection.data.palettes.length >= 20 || creation.isPending}
      onClick={sauver}>Enregistrer la palette</button>
    {collection.isError && <p role="alert">Les palettes du compte sont indisponibles.</p>}
    {creation.isError && <p role="alert">{creation.error.message}</p>}
    {collection.data?.palettes.map(p => <button key={p.id} onClick={() => agir({ type: "appliquer", couleurs: p.couleurs })}>Appliquer {p.nom}</button>)}
    <figure>
      <svg role="img" aria-label="Aperçu schématique fictif des quatre rôles" viewBox="0 0 640 490" width="100%">
        <rect width="640" height="490" fill={c.Végétation}/>
        <path d="M0 250 Q145 210 250 340 T640 290" fill="none" stroke={c.Eau} strokeWidth="70"/>
        <path d="M0 70 L640 225 M100 0 L370 490" fill="none" stroke={c.Voirie} strokeWidth="28"/>
        <g fill={c.Bâti} stroke="#363d42"><rect x="210" y="33" width="95" height="50"/><rect x="330" y="60" width="85" height="65"/><rect x="80" y="148" width="66" height="63"/></g>
      </svg>
      <figcaption>Schéma fictif · {roles.map(r => r + " " + c[r]).join(" · ")}</figcaption>
    </figure>
  </section>;
}
