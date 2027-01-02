/**
 * Altitude en bandes (GEO-055) : la personne donne les limites et peut changer chaque couleur ; légende et image exportée
 * disent les mêmes bandes. Ces couleurs sont un choix d'affichage, jamais une classe de la source.
 */
import { useEffect, useId, useRef, useState } from "react";
import { couleursBandes, limitesEgales, lireLimites, LIMITES_BANDES_MAX, PALETTE_ALTITUDE, type BandesAltitude, type EntreeLegende } from "@parcours/geodata-model";
import { langueNombres } from "../nombres-affiches";
import { graduations, nombreFr } from "../terrain-ops";
import { IconeTabler } from "./IconeTabler";

const metres = (x: number) => `${nombreFr(x, [0, 1].find((d) => Number(x.toFixed(d)) === x) ?? 2, langueNombres())} m`;
const ecrire = (l: readonly number[]) => l.map((x) => String(x).replace(".", ",")).join(" ; ");

export function libellesBandes(limites: readonly number[]): string[] {
  return [`< ${metres(limites[0]!)}`, ...limites.slice(1).map((x, i) => `${metres(limites[i]!)} – < ${metres(x)}`), `≥ ${metres(limites.at(-1)!)}`];
}

/** Entrées de légende de l'altitude affichée, pour l'image : bandes choisies, ou repères du dégradé. */
export function legendeAltitude(bandes: BandesAltitude | null, plage: readonly [number, number] | null): EntreeLegende[] {
  if (bandes) return libellesBandes(bandes.limites).map((libelle, classe) => ({ classe, couleur: bandes.couleurs[classe]!, libelle, effectif: 0 }));
  if (!plage) return [];
  return graduations(plage[0], plage[1], PALETTE_ALTITUDE.length).map((x, classe) => ({ classe, couleur: PALETTE_ALTITUDE[classe]!, libelle: metres(Math.round(x * 10) / 10), effectif: 0 }));
}

/** Couleur d'une bande : la pastille suit le geste, la bande n'est posée qu'à sa fin (chaque couleur relit les tuiles). */
function CouleurBande({ couleur, indice, onCouleur }: { couleur: string; indice: number; onCouleur(c: string): void }) {
  const champ = useRef<HTMLInputElement>(null);
  const [vue, setVue] = useState(couleur);
  useEffect(() => { setVue(couleur); }, [couleur]);
  const poser = useRef(onCouleur);
  useEffect(() => { poser.current = onCouleur; });
  // `onChange` de React suit chaque mouvement ; l'événement `change` du navigateur ne vient qu'à la fermeture du sélecteur.
  useEffect(() => {
    const e = champ.current!, fini = () => poser.current(e.value);
    e.addEventListener("change", fini);
    return () => e.removeEventListener("change", fini);
  }, []);
  return <input ref={champ} type="color" value={vue} aria-label={`Couleur de la bande ${indice + 1}`} data-gd-bande-couleur={indice} onChange={(e) => setVue(e.target.value)} />;
}

export function RenduAltitude({ bandes, plage, onBandes }: { bandes: BandesAltitude | null; plage: readonly [number, number] | null; onBandes(b: BandesAltitude | null): void }) {
  const [saisie, setSaisie] = useState(bandes ? ecrire(bandes.limites) : "");
  const [nombre, setNombre] = useState(bandes ? bandes.limites.length + 1 : 5);
  const [ouvertes, setOuvertes] = useState(bandes !== null);
  const [refus, setRefus] = useState<string | null>(null);
  const idRefus = useId();
  const poser = (limites: number[]) => {
    setRefus(null);
    setSaisie(ecrire(limites));
    // Les couleurs déjà choisies restent tant que le nombre de bandes ne change pas.
    onBandes({ limites, couleurs: bandes?.couleurs.length === limites.length + 1 ? bandes.couleurs : couleursBandes(limites.length + 1) });
  };
  const appliquer = () => {
    if (bandes && saisie === ecrire(bandes.limites)) return;
    if (!saisie.trim()) return;
    const l = lireLimites(saisie);
    if (l) poser(l); else setRefus(`Limites : de 1 à ${LIMITES_BANDES_MAX} altitudes en mètres, de la plus basse à la plus haute, séparées par un point-virgule.`);
  };
  const egales = () => {
    const l = plage && limitesEgales(plage[0], plage[1], nombre);
    if (l) poser(l); else setRefus("Bandes égales impossibles : altitudes de la vue non évaluées, ou trop proches.");
  };
  return (
    <div data-gd-bandes={bandes ? bandes.limites.join(";") : ""}>
      <div role="group" aria-label="Rendu de l'altitude" className="gd-actions">
        <button type="button" aria-pressed={!ouvertes} onClick={() => { setOuvertes(false); setRefus(null); onBandes(null); }} data-gd-rendu-degrade>Dégradé</button>
        <button type="button" aria-pressed={ouvertes} onClick={() => setOuvertes(true)} data-gd-rendu-bandes>Bandes</button>
      </div>
      {ouvertes && <>
        <label className="gd-champ">Limites des bandes, en mètres
          <input value={saisie} placeholder="200 ; 400 ; 600" aria-invalid={refus !== null} aria-describedby={refus ? idRefus : undefined} maxLength={120}
            onChange={(e) => setSaisie(e.target.value)} onBlur={appliquer} onKeyDown={(e) => { if (e.key === "Enter") appliquer(); }} data-gd-bandes-limites /></label>
        {plage && <p className="gd-discret"><span>Altitudes lues, de la plus basse à la plus haute :</span> <span translate="no">{`${metres(Math.round(plage[0]))} – ${metres(Math.round(plage[1]))}`}</span></p>}
        <div className="gd-jeu-rangee">
          <label className="gd-champ">Nombre de bandes<input type="number" min={2} max={LIMITES_BANDES_MAX + 1} value={nombre} onChange={(e) => setNombre(Number(e.target.value))} data-gd-bandes-nombre /></label>
          <button type="button" className="gd-action-style" disabled={!plage} onClick={egales} data-gd-bandes-egales><IconeTabler nom="row-insert-bottom" />Répartir en bandes égales</button>
        </div>
        {refus && <p id={idRefus} role="alert" className="gd-alerte">{refus}</p>}
        {!bandes && !refus && <p className="gd-discret">Écrivez les limites, ou répartissez en bandes égales : le dégradé reste affiché d'ici là.</p>}
        {bandes && <>
          <ul className="gd-bandes" aria-label="Légende de l'altitude" data-gd-terrain-legende="bandes">
            {libellesBandes(bandes.limites).map((libelle, i) => (
              <li key={i}><CouleurBande couleur={bandes.couleurs[i]!} indice={i}
                onCouleur={(v) => { if (v !== bandes.couleurs[i]) onBandes({ ...bandes, couleurs: bandes.couleurs.map((c, j) => (j === i ? v : c)) }); }} /><span translate="no">{libelle}</span></li>
            ))}
          </ul>
          <button type="button" className="gd-action-style" onClick={() => onBandes({ ...bandes, couleurs: couleursBandes(bandes.couleurs.length) })} data-gd-bandes-couleurs><IconeTabler nom="arrow-back-up" />Couleurs de départ</button>
          <p className="gd-discret">Couleurs et limites : choix d'affichage, pas des classes de la source. Une altitude égale à une limite entre dans la bande du dessus. Hors relevé : transparent, jamais zéro.</p>
        </>}
      </>}
    </div>
  );
}

export function ImageAltitude({ autorisee, pret, onImage }: { autorisee: boolean; pret: boolean; onImage(): Promise<void> }) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <div>
      <button type="button" className="gd-action-style" disabled={!autorisee || !pret || enCours} data-gd-terrain-image
        onClick={() => { setEnCours(true); setErreur(null); onImage().catch((e: unknown) => setErreur(e instanceof Error ? e.message : String(e))).finally(() => setEnCours(false)); }}>
        <IconeTabler nom="download" />Télécharger l'image de l'altitude
      </button>
      {!autorisee && <p className="gd-discret">L'export de ce relief n'est pas autorisé par les droits de cette version.</p>}
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
    </div>
  );
}
