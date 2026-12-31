import {build} from 'esbuild'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const root=resolve(import.meta.dirname,'..')
const dist=resolve(root,'tools/operator-console/dist')
const result=await build({absWorkingDir:root,entryPoints:['tools/operator-console/main.jsx'],bundle:true,platform:'browser',format:'iife',target:'es2020',nodePaths:[resolve(root,'apps/patient/node_modules')],write:false,define:{'process.env.NODE_ENV':'"production"'},legalComments:'none',minify:true,charset:'utf8'})
const js=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
await mkdir(dist,{recursive:true})
await writeFile(resolve(dist,'index.html'),'<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>آراما · پنل داخلی اپراتور</title></head><body><div id="root"></div><script>'+js+'</script></body></html>')
