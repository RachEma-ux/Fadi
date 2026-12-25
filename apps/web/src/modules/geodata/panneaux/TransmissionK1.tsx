import { useEffect, useRef, useState } from "react";
import { constituerEnveloppeSite, constituerReferenceSite, type LectureSite, type ProduitTerrain } from "@parcours/geodata-model";
import { api, type JeuTerrainRecu } from "../client";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

export function TransmissionK1({ lecture, capacites }: { lecture: LectureSite; capacites: readonly string[] }) {
  const [nord, setNord] = useState("");
  const [zero, setZero] = useState("");
  const [produit, setProduit] = useState<ProduitTerrain | "">("");
  const [jeux, setJeux] = useState<JeuTerrainRecu[]>([]);
  const [version, setVersion] = useState("");
  const [erreur, setErreur] = useState(false);
  const [charge, setCharge] = useState(false);
  const actif = useRef(false);
  useEffect(() => {
    actif.current = true;
    return () => { actif.current = false; };
  }, []);
  useEffect(() => {
    const p = lecture.entree.point;
    if (!produit || !p) return;
    let courant = true;
    void api.terrainJeux(produit, [p.lon, p.lat, p.lon, p.lat]).then(({ jeux }) => {
      if (!courant) return;
      const disponibles = jeux.filter(j => j.produit === produit && j.empreinte && j.referenceVerticale.statut === "declaree" &&
        j.droits.consultation === "autorise" && j.droits.calcul === "autorise" && j.droits.stockage === "autorise" &&
        j.droits.partage === "autorise" && j.droits.export === "autorise" && j.droits.telechargement === "autorise");
      setJeux(disponibles);
      setErreur(!disponibles.length);
    }).catch(() => { if (courant) setErreur(true); });
    return () => { courant = false; };
  }, [lecture, produit]);
  const jeu = jeux.find(j => j.versionId === version);
  const v = jeu?.referenceVerticale;
  const systeme = v?.statut === "declaree" ? v.code ?? v.libelle : null;
  const valide = nord.trim() !== "" && Number(nord) >= 0 && Number(nord) < 360 &&
    (!produit || (!!jeu?.empreinte && !!systeme && zero.trim() !== "" && Number.isFinite(Number(zero))));

  async function transmettre() {
    if (!valide || charge) return;
    setCharge(true);
    setErreur(false);
    try {
      const site = constituerEnveloppeSite(constituerReferenceSite(lecture, capacites, new Date()));
      if (!site.ok) throw new Error(site.erreur);
      const terrain = jeu ? { versionId: version, empreinte: jeu.empreinte, produit, systemeVertical: systeme } : null;
      const { contrat } = await api.documentK1({ site: site.enveloppe, nord: Number(nord), zero: terrain ? Number(zero) : null, terrain });
      if (!actif.current) return;
      const lien = document.createElement("a");
      lien.href = URL.createObjectURL(new Blob([JSON.stringify(contrat)], { type: "application/json" }));
      lien.download = "site-k1.json";
      // Le téléchargement lit l'adresse après le clic : la libérer au tour suivant, jamais pendant.
      try { lien.click(); } finally { const adresse = lien.href; setTimeout(() => URL.revokeObjectURL(adresse), 1000); }
    } catch { setErreur(true); }
    finally { setCharge(false); }
  }

  return <details className="gd-k1">
    <SommairePliable titre="Transmettre le site" resume="Un fichier avec le site, le nord et le relief choisi" />
    <form className="gd-formulaire" data-k1-transmission onSubmit={e => { e.preventDefault(); void transmettre(); }}>
      <p className="gd-discret">Le point du site fixe l’origine du dessin.</p>
      <label className="gd-champ"><span>Nord vrai depuis +Y (degrés)</span>
        <input required disabled={charge} name="nord" type="number" min="0" step="any" value={nord} onChange={e => setNord(e.target.value)} />
      </label>
      <label className="gd-champ"><span>Terrain</span>
        <select name="produit" disabled={charge} value={produit} onChange={e => {
          setProduit(e.target.value as ProduitTerrain | "");
          setJeux([]); setVersion(""); setZero(""); setErreur(false);
        }}>
          <option value="">Site sans relief</option><option value="MNT">MNT</option><option value="MNS">MNS</option>
        </select>
      </label>
      <label className="gd-champ"><span>Version locale</span>
        <select name="version" disabled={charge || !jeux.length} value={version} onChange={e => {
          setVersion(e.target.value); setZero(""); setErreur(false);
        }}>
          <option value="">Aucune version choisie</option>
          {jeux.map(j => <option translate="no" key={j.versionId} value={j.versionId}>{jeux.some(x => x !== j && x.titre === j.titre) ? `${j.titre} (${j.etiquette ?? j.date ?? j.versionId})` : j.titre}</option>)}
        </select>
      </label>
      <label className="gd-champ"><span>Altitude du zéro du dessin (m)</span>
        <input name="zero" disabled={charge || !systeme} type="number" step="any" value={zero} onChange={e => setZero(e.target.value)} />
      </label>
      <p className="gd-discret">{v?.statut === "declaree" ? <><span>Système vertical :</span>{" "}
        {v.libelle.trim() ? <span translate="no">{v.libelle}</span> : <span>nom non fourni par la source</span>}</> : "Système vertical non renseigné."}</p>
      {jeu && <details className="gd-terrain-details" data-gd-references-techniques>
        <SommairePliable titre="Références techniques" resume="Code du système vertical et version" />
        {v?.statut === "declaree" && <p><span>Code du système vertical</span> {v.code ? <span translate="no">{v.code}</span> : <span>non déclaré</span>}</p>}
        <p><span>Version du terrain</span> <span translate="no">{jeu.versionId}</span></p>
      </details>}
      {erreur && <p role="alert" className="gd-alerte">Transmission non évaluée. Site ou version non attesté.</p>}
      <button type="submit" title="Télécharger le document K1 du site" disabled={!valide || charge}><IconeTabler nom="download" /><span>Télécharger le relief</span></button>
    </form>
  </details>;
}
