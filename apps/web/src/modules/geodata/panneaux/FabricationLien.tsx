import { IconeTabler } from "./IconeTabler";

/**
 * G21-a (visa du 22.12.2026) : la fabrication numérique ne se calcule pas dans GeoData. Le bilan d'impression 3D du relief
 * vit dans la Planche, avec son échelle, son plateau et son profil ; GeoData n'en garde qu'un lien. La découpe laser
 * (lot G21-b) n'est pas encore branchée : « non évaluée ».
 */
export function FabricationLien() {
  return (
    <details className="gd-formulaire gd-fabrication" data-gd-fabrication="">
      <summary>
        <IconeTabler nom="chevron-right" />
        <span className="gd-fabrication-titre">Fabrication numérique</span>
        <span className="gd-fabrication-ligne">Impression 3D du relief : dans la Planche</span>
      </summary>
      <p>Le bilan d’impression se calcule dans la Planche, avec son échelle, son plateau et son épaisseur de socle.</p>
      <a className="gd-bouton-lien" href="/sandbox" data-gd-fabrication-planche="">Ouvrir la Planche</a>
      <p>Découpe laser : non évaluée.</p>
    </details>
  );
}
