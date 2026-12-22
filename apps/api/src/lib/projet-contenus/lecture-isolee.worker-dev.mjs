// Les sources TypeScript du modèle sont résolues dans le lecteur de développement seulement.
import { tsImport } from "tsx/esm/api";

await tsImport("./lecture-isolee.worker.ts", import.meta.url);
