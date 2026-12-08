import { useState, type Dispatch } from "react";
import { couleursInitiales, reduirePalette, roles } from "./palette-etude";

type Props = { palette: Parameters<typeof reduirePalette>[0]; agir: Dispatch<Parameters<typeof reduirePalette>[1]> };
export function ColorgramEtude({ palette, agir }: Props) {
  const [nom, nommer] = useState("");
  const c = palette.couleurs;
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
    <button disabled={!nom.trim() || palette.personnelles.length >= 20} onClick={() => {
      agir({ type: "sauver", nom }); nommer("");
    }}>Enregistrer la palette</button>
    {palette.personnelles.map((p, i) => <button key={i} onClick={() => agir({ type: "appliquer", couleurs: p.couleurs })}>Appliquer {p.nom}</button>)}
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
