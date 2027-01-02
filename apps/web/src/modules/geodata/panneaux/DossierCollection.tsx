/**
 * Dossier d'une collection (GWS-481), dans son panneau : une ligne par carte, ses sources dépliables, le motif d'une carte
 * refusée, puis toutes les attributions. Ce qui s'imprime et se télécharge est ce qui est à l'écran, sections dépliées.
 * Le dossier appartient à la collection enregistrée : il disparaît dès qu'elle est modifiée ou relue.
 */
import { useEffect, useRef, useState } from "react";
import { formatNombre } from "@parcours/geodata-model";
import { api } from "../client";
import { heureSuisse } from "../contexte-osm-ops";
import { attributionsDossier, fichierDossier, preparerDossier, type DossierCollection as Dossier, type LigneDossier } from "../etat/dossier-collection";
import { telecharger } from "../export-png";
import { IconeTabler } from "./IconeTabler";
import { copieImprimable, fichierDeCopie, imprimerCopie } from "./impression";
import { SommairePliable } from "./SommairePliable";
import type { CollectionOuverte } from "./collection";

export const AVIS_DOSSIER_BLOQUE = "Impression bloquée par le navigateur : autorisez les fenêtres de ce site, puis réessayez.";
const STYLE_DOSSIER = "ol{padding-left:20px} ol>li{margin:8px 0} img{display:block;max-width:100%;max-height:230mm;margin:6px 0;page-break-inside:avoid} figure{margin:0} ul{margin:4px 0;padding-left:16px} .gd-jeu-texte{display:block} .gd-jeu-titre,.gd-jeu-texte>.gd-discret{display:block}";
const elementDossier = () => document.querySelector<HTMLElement>("[data-gd-dossier-pret]");

const copieDossier = (dossier: HTMLElement) => {
  const copie = copieImprimable(dossier);
  copie.querySelectorAll(".gd-jeu-chevron").forEach((e) => e.remove());
  return copie;
};

/** Image d'une carte du dossier (adresse `data:`, pour rester dans la page imprimée et le fichier), ou le motif de son absence. */
type ImageDossier = { src: string } | { motif: string };
export interface ImagesDossier {
  /** Une prise finit, ou s'arrête et rend la carte d'avant : aucune autre ne commence. */
  enCours: boolean;
  /** Raison qui empêche toute image pour l'instant. */
  motif: string | null;
  prendre(cartes: readonly { id: string; revision: number | null }[], suivi: { renonce(): boolean; image(id: string, r: { png: Blob } | { motif: string }): void }): Promise<void>;
}
const adresseImage = (png: Blob) => new Promise<string>((suite, echec) => {
  const lecteur = new FileReader();
  lecteur.onload = () => suite(String(lecteur.result));
  lecteur.onerror = () => echec(new Error("Image de la carte illisible."));
  lecteur.readAsDataURL(png);
});

/** Un dossier est à l'écran : Alt+P l'imprime. */
export const dossierPret = (): boolean => elementDossier() !== null;
export function imprimerDossier(): boolean {
  const dossier = elementDossier();
  return !!dossier && imprimerCopie(copieDossier(dossier), dossier.querySelector("h3")?.textContent ?? "Collection", STYLE_DOSSIER);
}

function Resume({ c }: { c: LigneDossier }) {
  if (c.etat === "archivee") return <span>Carte archivée : ses sources ne sont pas lues</span>;
  if (c.etat === "non-lue") return <span>Carte non lue</span>;
  if (c.etat === "refusee") return <span>Export refusé par une source</span>;
  return c.sources.length ? <span>{c.sources.length > 1 ? `${formatNombre(c.sources.length, 0)} sources` : "1 source"}</span> : <span>Aucune couche visible</span>;
}

function LigneCarte({ c, image }: { c: LigneDossier; image: ImageDossier | undefined }) {
  return (
    <li data-gd-dossier-carte={c.id} data-gd-dossier-etat={c.etat}>
      <details>
        <SommairePliable titre={<span translate="no">{c.nom}</span>} resume={<Resume c={c} />} />
        {c.revision !== null && <p className="gd-discret"><span>Révision</span>{" "}<span>{formatNombre(c.revision, 0)}</span></p>}
        {c.motifs.map((m, i) => <p key={i} className="gd-alerte">{m.titre && <><span translate="no">{m.titre}</span>{" · "}</>}<span>{m.motif}</span></p>)}
        {image && ("src" in image ? <figure className="gd-dossier-image"><img src={image.src} alt={c.nom} translate="no" data-gd-dossier-image /></figure>
          : <p className="gd-alerte" data-gd-dossier-image-absente><span>Image non prise</span>{" : "}<span>{image.motif}</span></p>)}
        {c.sources.map((s, i) => (
          <dl key={i} className="gd-dossier-source">
            <div><dt>Couche</dt><dd translate="no">{s.titre}</dd></div>
            <div><dt>Version</dt><dd translate="no">{s.version}</dd></div>
            <div><dt>Période</dt><dd>{s.periode ? <span translate="no">{s.periode}</span> : <span>Non renseignée</span>}</dd></div>
            <div><dt>Licence</dt><dd translate="no">{s.licence}</dd></div>
            <div><dt>Attribution</dt><dd translate="no">{s.attribution}</dd></div>
          </dl>
        ))}
      </details>
    </li>
  );
}

export function DossierCollection({ collection: c, ouvert, images: prise, onAnnonce }: { collection: CollectionOuverte; /** Section ouverte dès l'arrivée (entrée du menu). */ ouvert: boolean; images?: ImagesDossier; onAnnonce(m: string): void }) {
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [lues, setLues] = useState<number | null>(null);
  const [images, setImages] = useState<ReadonlyMap<string, ImageDossier>>(new Map());
  const [prises, setPrises] = useState<number | null>(null);
  const demande = useRef(0);
  // Une collection modifiée, relue ou remplacée n'a plus de dossier ; une préparation en cours s'arrête.
  useEffect(() => { setDossier(null); setLues(null); setImages(new Map()); setPrises(null); return () => { demande.current++; }; }, [c.id, c.revision, c.modifiee]);
  const preparer = async () => {
    const jeton = ++demande.current;
    setDossier(null); setLues(0); setImages(new Map()); setPrises(null);
    const d = await preparerDossier(c, {
      carte: api.carte, exporter: (id, revision) => api.exporter(id, revision, []),
      renonce: () => demande.current !== jeton, onAvance: (n) => { if (demande.current === jeton) setLues(n); }, maintenant: () => new Date(),
    });
    if (!d || demande.current !== jeton) return;
    setLues(null); setDossier(d); onAnnonce("Dossier de la collection prêt.");
  };
  const autorisees = dossier ? dossier.cartes.filter((x) => x.etat === "autorisee") : [];
  const prendre = async () => {
    if (!prise) return;
    const jeton = ++demande.current, lectures: Promise<void>[] = [];
    let recues = 0;
    const poser = (id: string, i: ImageDossier) => { if (demande.current === jeton) setImages((m) => new Map(m).set(id, i)); };
    setImages(new Map()); setPrises(0);
    try {
      await prise.prendre(autorisees, {
        renonce: () => demande.current !== jeton,
        image: (id, r) => {
          lectures.push("motif" in r ? Promise.resolve(poser(id, r)) : adresseImage(r.png).then((src) => poser(id, { src }), (e: unknown) => poser(id, { motif: e instanceof Error ? e.message : String(e) })));
          if (demande.current === jeton) setPrises(++recues);
        },
      });
      await Promise.all(lectures);
      if (demande.current === jeton) onAnnonce("Images des cartes ajoutées au dossier.");
    } catch (e) { onAnnonce(e instanceof Error ? e.message : String(e)); }
    if (demande.current === jeton) setPrises(null);
  };
  const avecImage = [...images.values()].filter((i) => "src" in i).length;
  const attributions = dossier ? attributionsDossier(dossier) : [];
  const refusees = dossier ? dossier.cartes.filter((x) => x.etat !== "autorisee").length : 0;
  return (
    <details className="gd-dossier-collection" open={ouvert || undefined} data-gd-dossier>
      <SommairePliable icone="file-export" titre="Exporter ou imprimer" resume="Les cartes de la collection et leurs sources" />
      {c.modifiee ? <p className="gd-discret">Enregistrez d'abord la collection.</p>
        : c.cartes.length === 0 ? <p className="gd-discret">Ajoutez d'abord une carte à la collection.</p>
          : (
            <button type="button" className="gd-dossier-bouton" disabled={lues !== null} onClick={() => void preparer()} data-gd-dossier-preparer>
              <IconeTabler nom="file-description" /><span>{dossier ? "Préparer de nouveau" : "Préparer le dossier"}</span>
            </button>
          )}
      {lues !== null && <p role="status" className="gd-discret">{`Cartes lues : ${lues} sur ${c.cartes.length}`}</p>}
      {dossier && (
        <>
          <div className="gd-actions">
            <button type="button" className="gd-dossier-bouton" title="Imprimer le dossier (Alt+P)" aria-keyshortcuts="Alt+P" onClick={() => { if (!imprimerDossier()) onAnnonce(AVIS_DOSSIER_BLOQUE); }} data-gd-dossier-imprimer><IconeTabler nom="printer" /><span>Imprimer</span></button>
            <button type="button" className="gd-dossier-bouton" onClick={() => { const e = elementDossier(); if (e) telecharger(fichierDeCopie(copieDossier(e), dossier.nom, STYLE_DOSSIER), fichierDossier(dossier)); }} data-gd-dossier-telecharger><IconeTabler nom="download" /><span>Télécharger</span></button>
            {prise && autorisees.length > 0 && (prises === null
              ? <button type="button" className="gd-dossier-bouton" disabled={prise.enCours || prise.motif !== null} onClick={() => void prendre()} data-gd-dossier-images><IconeTabler nom="map" /><span>{images.size ? "Reprendre l'image des cartes" : "Ajouter l'image des cartes"}</span></button>
              : <button type="button" className="gd-dossier-bouton" onClick={() => { demande.current++; setPrises(null); }} data-gd-dossier-images-arreter><IconeTabler nom="x" /><span>Arrêter</span></button>)}
          </div>
          {prises !== null && <p role="status" className="gd-discret">{`Images prises : ${prises} sur ${autorisees.length}`}</p>}
          {prise && prises === null && prise.motif && autorisees.length > 0 && <p className="gd-discret" data-gd-dossier-images-motif>{prise.motif}</p>}
          <article data-gd-dossier-pret>
            <h3 translate="no">{dossier.nom}</h3>
            {dossier.description && <p translate="no">{dossier.description}</p>}
            <p className="gd-discret"><span>{dossier.cartes.length > 1 ? `${formatNombre(dossier.cartes.length, 0)} cartes` : "1 carte"}</span>{refusees > 0 && <>{" · "}<span>{refusees > 1 ? `${formatNombre(refusees, 0)} sans leurs sources` : "1 sans ses sources"}</span></>}{" · "}<span>Préparé le</span>{" "}<span translate="no">{heureSuisse(dossier.prepareLe)}</span>{" "}<span>(heure suisse)</span></p>
            <ol className="gd-dossier-cartes">{dossier.cartes.map((x) => <LigneCarte key={x.id} c={x} image={images.get(x.id)} />)}</ol>
            {attributions.length > 0 && <><h4>Attributions à citer</h4><ul>{attributions.map((a) => <li key={a} translate="no">{a}</li>)}</ul></>}
            {avecImage === 0 && <p className="gd-discret">Ce dossier ne contient pas l'image des cartes.</p>}
          </article>
        </>
      )}
    </details>
  );
}
