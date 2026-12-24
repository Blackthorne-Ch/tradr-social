import { build } from 'esbuild';
await build({entryPoints:['scripts/team.ts','scripts/check-deployment.ts'],outdir:'ops',outExtension:{'.js':'.mjs'},bundle:true,platform:'node',target:'node24',format:'esm',external:['pg-native'],banner:{js:"import {createRequire as __opsCreateRequire} from 'node:module'; const require=__opsCreateRequire(import.meta.url);"},logLevel:'info'});
