import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { destinationC2 } from "@parcours/sandbox-planche-model/navigation-c2";
import type { Configuration } from "./configuration";
import { adresseAnalyse } from "./navigation";

type Carte = Configuration["recit"][number];
type Props = { cartes: Carte[]; modifier: (cartes: Carte[]) => void; vueCourante: Carte };

export function RecitEtude({ cartes, modifier, vueCourante }: Props) {
  const [index, choisir] = useState(0);
  const [lecture, lire] = useState(false);
  const [mouvementReduit, reduire] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const changer = () => { reduire(media.matches); if (media.matches) lire(false); };
    media.addEventListener("change", changer);
    changer();
    return () => media.removeEventListener("change", changer);
  }, []);
  const [editeur, editer] = useState<number | null>(null);
  const [message, informer] = useState("");
  const lecteur = useRef<HTMLDialogElement>(null);
  const edition = useRef<HTMLDialogElement>(null);
  const origine = useRef<number | null>(null);
  const carte = cartes[index];
  const choisirPlan = (n: number) => choisir(Math.max(0, Math.min(n, cartes.length - 1)));
  useEffect(() => {
    if (!lecture) return;
    const minuteur = window.setTimeout(() => {
      if (index < cartes.length - 1) choisir(index + 1);
      else lire(false);
    }, 5000);
    return () => clearTimeout(minuteur);
  }, [index, lecture, cartes.length]);
  function ajouter() {
    const memeVue = cartes.some(c => (c.famille ?? c.titre) === vueCourante.famille && c.mode === vueCourante.mode &&
      c.vue === vueCourante.vue && JSON.stringify(c.scene) === JSON.stringify(vueCourante.scene));
    if (memeVue) { informer("Cette vue figure déjà dans le récit."); return; }
    informer("");
    modifier([...cartes, { ...vueCourante, id:crypto.randomUUID() }]);
  }
  function deplacer(i: number, pas: number) {
    const copie = [...cartes];
    copie.splice(i + pas, 0, ...copie.splice(i, 1));
    modifier(copie);
  }
  const [titre, titrer] = useState("");
  const [legende, legender] = useState("");
  return <section><h2>Récit</h2>
    {!cartes.length && <p>Commencez par une vue. <Link to={adresseAnalyse("analyser")}>Choisir une analyse</Link></p>}
    <ol>{cartes.map((c,i) => <li key={c.id ?? i}>
      <strong>{c.titre}</strong> · {c.mode} · {c.vue} {c.legende && <p>{c.legende}</p>}
      <button onClick={() => { editer(i); titrer(c.titre); legender(c.legende ?? ""); edition.current?.showModal(); }}>Modifier</button>
      <button disabled={!i} onClick={() => deplacer(i,-1)}>Monter</button>
      <button disabled={i === cartes.length-1} onClick={() => deplacer(i,1)}>Descendre</button>
      <button onClick={() => modifier(cartes.filter((_,j) => j !== i))}>Retirer</button>
    </li>)}</ol>
    <button disabled={cartes.length >= 24} onClick={ajouter}>Ajouter la vue au récit</button>
    <p role="status">{message}</p>
    <button disabled={!cartes.length} onClick={() => { choisir(0); lire(false); lecteur.current?.showModal(); }}>Présenter le récit</button>
    <dialog className="as-dialog-recit" ref={edition} aria-label="Modifier la carte"><form onSubmit={e => {
      e.preventDefault();
      if (editeur === null || !titre.trim()) return;
      modifier(cartes.map((c,i) => i === editeur ? { ...c, id:c.id ?? crypto.randomUUID(),
        famille:c.famille ?? (c.titre as Carte["famille"]), titre:titre.trim(), legende } : c));
      edition.current?.close();
    }}>
      <label>Titre de la carte<input required maxLength={180} value={titre} onChange={e => titrer(e.target.value)} /></label>
      <label>Légende<textarea maxLength={1200} value={legende} onChange={e => legender(e.target.value)} /></label>
      <button disabled={!titre.trim()}>Enregistrer la carte</button><button type="button" onClick={() => edition.current?.close()}>Annuler</button>
    </form></dialog>
    <dialog className="as-dialog-recit" ref={lecteur} aria-label="Présentation du récit" onClose={() => lire(false)}
      onKeyDown={e => {
        if (e.key === " " && e.target instanceof HTMLButtonElement) return;
        const destination = destinationC2(e.key, 0, cartes.length - 1, sens => index + sens);
        if (destination === null) return;
        e.preventDefault(); e.stopPropagation();
        choisirPlan(destination);
      }}
      onTouchStart={e => { origine.current = e.touches.length === 1 ? e.touches[0]!.clientX : null; }}
      onTouchCancel={() => { origine.current = null; }}
      onTouchEnd={e => {
        const x=e.changedTouches[0]?.clientX;
        if (origine.current !== null && x !== undefined && Math.abs(x-origine.current)>50) choisirPlan(index+(x<origine.current ? 1 : -1));
        origine.current=null;
      }}>
      {carte && <><p>{index+1} / {cartes.length}</p><h3>{carte.titre}</h3><p>{carte.legende}</p><p>{carte.mode} · {carte.vue}</p>
        {carte.scene && <><p>Caméra · {carte.scene.camera.lon}°, {carte.scene.camera.lat}° · ×{carte.scene.camera.zoom}</p>
          <ul>{Object.entries(carte.scene.couleurs).map(([role,hex]) => <li key={role}><span style={{color:hex}} aria-hidden>■</span> {role} {hex}</li>)}</ul>
          <p>{carte.scene.analyse ? carte.scene.analyse.resultat.id + " · " + carte.scene.analyse.resultat.revision : "Vue de travail"}</p></>}
        <p>{cartes.map((c,i) => <button key={c.id ?? i} aria-label={`Aller à la carte ${i+1}`} aria-current={i === index ? "step" : undefined} onClick={() => choisirPlan(i)}>{i+1}</button>)}</p>
        <button disabled={!index} onClick={() => choisirPlan(index-1)}>Précédent</button><button disabled={index === cartes.length-1} onClick={() => choisirPlan(index+1)}>Suivant</button>
        <button onClick={() => lire(!lecture)} disabled={mouvementReduit || cartes.length<2}>{lecture ? "Pause" : "Lecture automatique"}</button>
        <button onClick={() => lecteur.current?.close()}>Fermer</button></>}
    </dialog>
  </section>;
}
