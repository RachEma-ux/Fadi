// Les sources TypeScript sont résolues dans le travailleur de développement seulement (comme sandbox-step).
import { tsImport } from "tsx/esm/api";

await tsImport("./triangulation.worker.ts", import.meta.url);
