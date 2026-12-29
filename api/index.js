// Vercel-funksjonen: alle adresser som ikke er statiske filer ender her
// (se `rewrites` i vercel.json). Selve appen er bygget til dist/ av `npm run build`.
import { nodeHandler } from '../dist/server/node.js';

export default nodeHandler;
