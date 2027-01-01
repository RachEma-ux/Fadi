import type { BufferGeometry } from "three";
import type { DecodeurDraco, DecodeurMeshopt, PrimitiveDraco } from "@parcours/sandbox-planche-model";

/** Dépendance verrouillée par le lockfile. Ne pas charger l'encodeur ni le décodeur à l'ouverture du panneau. */
export async function chargerMeshopt(): Promise<DecodeurMeshopt> {
  const { MeshoptDecoder } = await import("meshoptimizer/decoder");
  if (!MeshoptDecoder.supported) throw new Error("Décodage meshopt indisponible sur ce navigateur.");
  await MeshoptDecoder.ready;
  return { decoder: MeshoptDecoder.decodeGltfBuffer };
}

/** Les deux URL sont des ressources de la version verrouillée de Three, assemblées et servies avec l'application. */
export async function chargerDraco(): Promise<DecodeurDraco> {
  const [{ DRACOLoader }, { LinearSRGBColorSpace }, { default: js }, { default: wasm }] = await Promise.all([
    import("three/addons/loaders/DRACOLoader.js"),
    import("three"),
    import("three/addons/libs/draco/gltf/draco_wasm_wrapper.js?url"),
    import("three/addons/libs/draco/gltf/draco_decoder.wasm?url"),
  ]);
  const chargeur = new DRACOLoader().setDecoderPath({ js, wasm }).setWorkerLimit(1);
  // Méthode employée par GLTFLoader dans Three 0.186.1, non déclarée dans @types/three.
  type DecodeGltf = (
    buffer: ArrayBuffer, succes: (g: BufferGeometry) => void,
    attributs: Record<string, number>, types: Record<string, string>, couleurs: string,
    echec: (e: unknown) => void,
  ) => Promise<unknown>;
  const decoderGltf = (chargeur as typeof chargeur & { decodeDracoFile?: DecodeGltf }).decodeDracoFile;
  if (typeof decoderGltf !== "function") throw new Error("Adaptateur Draco indisponible.");
  return {
    decoder(octets, idPosition, idUv, idNormale) {
      return new Promise<PrimitiveDraco>((tenir, refuser) => {
        const horloge = setTimeout(() => refuser(new Error("Temps de décodage Draco dépassé.")), 10_000);
        const echec = (e: unknown) => { clearTimeout(horloge); refuser(e); };
        const copie = new Uint8Array(octets.byteLength);
        copie.set(octets);
        try {
          void decoderGltf.call(chargeur, copie.buffer, (g) => {
            try {
              clearTimeout(horloge);
              const p = g.getAttribute("position"), i = g.getIndex();
              if (!p || p.itemSize !== 3 || !i || p.count * 12 + i.count * 4 > 64 * 1024 * 1024) return echec(new Error("Sortie du décodeur Draco invalide."));
              const positions: number[] = [];
              const indices: number[] = [];
              const uv: number[] = [], t = idUv === undefined ? undefined : g.getAttribute("uv");
              for (let k = 0; t && k < t.count; k++) uv.push(t.getX(k), t.getY(k));
              const normales: number[] = [], n = idNormale === undefined ? undefined : g.getAttribute("normal");
              for (let k = 0; n && k < n.count; k++) normales.push(n.getX(k), n.getY(k), n.getZ(k));
              for (let k = 0; k < p.count; k++) positions.push(p.getX(k), p.getY(k), p.getZ(k));
              for (let k = 0; k < i.count; k++) indices.push(i.getX(k));
              tenir({ positions, indices, ...(t ? { uv } : {}), ...(n ? { normales } : {}) });
            } catch (e) { echec(e); }
            finally { g.dispose(); }
          }, { position: idPosition, ...(idUv === undefined ? {} : { uv: idUv }), ...(idNormale === undefined ? {} : { normal: idNormale }) }, { position: "Float32Array", uv: "Float32Array", normal: "Float32Array" }, LinearSRGBColorSpace, echec);
        } catch (e) { echec(e); }
      });
    },
    fermer: () => { chargeur.dispose(); },
  };
}
