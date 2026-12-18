import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
const require=createRequire(import.meta.url)
const next=require.resolve('next/dist/bin/next')
const sources=['components','content','pages','public','scripts','server','styles','package-lock.json','next.config.mjs','package.json','tsconfig.json','postcss.config.mjs','tailwind.config.cjs']
async function newest(name){
  const record=await stat(name)
  if(!record.isDirectory())return record.mtimeMs
  const entries=await readdir(name)
  return Math.max(record.mtimeMs,...await Promise.all(entries.map(e=>newest(path.join(name,e)))))
}
const built=await stat('.next/BUILD_ID').catch(()=>null)
if(!built || Math.max(...await Promise.all(sources.map(newest)))>built.mtimeMs){
  const build=spawnSync(process.execPath,[next,'build','--webpack'],{stdio:'inherit'})
  if(build.status!==0)process.exit(build.status??1)
}
const run=spawnSync(process.execPath,[next,'start','--hostname','127.0.0.1',...process.argv.slice(2)],{stdio:'inherit'})
process.exitCode=run.status??1

