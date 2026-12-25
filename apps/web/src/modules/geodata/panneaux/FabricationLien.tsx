import { IconeTabler } from "./IconeTabler";

/**
 * G21-a (visa du 22.12.2026) : la fabrication numérique ne se calcule pas dans GeoData. Le bilan d'impression 3D du relief
 * vit dans la Planche, avec son échelle, son plateau et son profil ; GeoData n'en garde qu'un lien. G21-b : la découpe laser
 * des contours d'une couche du site vit aussi dans la Planche (vue Découpe laser du panneau Contrôle).
 */
export function FabricationLien() {
  return (
    <details className="gd-formulaire gd-fabrication" data-gd-fabrication="">
      <summary>
        <IconeTabler nom="chevron-right" />
        <span className="gd-fabrication-titre">Fabrication numérique</span>
        <span className="gd-fabrication-ligne">Impression 3D du relief et découpe laser : dans la Planche</span>
      </summary>
      <p>Les bilans se calculent dans la Planche, panneau Contrôle : impression 3D du relief avec son échelle, son plateau et son socle ; découpe laser des contours d’une couche du site avec son plateau et sa largeur minimale.</p>
      <a className="gd-bouton-lien" href="/sandbox" data-gd-fabrication-planche="">Ouvrir la Planche</a>
      <p>Les contours restent soumis aux droits de la couche, relus par GeoData au contrôle.</p>
    </details>
  );
}
