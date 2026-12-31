import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),esbuild=require('esbuild');
const root=fileURLToPath(new URL('../',import.meta.url));
const nerveAssets=Object.keys(JSON.parse(fs.readFileSync(path.join(root,'src/nerve-models.json'),'utf8')).files).map(key=>'nerves-'+key);
const nodeAssets=Object.keys(JSON.parse(fs.readFileSync(path.join(root,'src/lymph-node-models.json'),'utf8')).files).map(key=>'lymph-nodes-'+key);
const modelAssets=Object.fromEntries(['skeleton','course-tissues','landmark-details','fetal-skull','ligaments',...nerveAssets,...nodeAssets].map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(root,'assets',n+'.glb'))).digest('hex').slice(0,12)]));
for(const name of ['motion-arm','motion-arm-left','motion-legs','motion-gait','motion-walk-context','motion-leg-actions','motion-blink','motion-breath','motion-jaw','motion-smile','motion-forearm','motion-pectoral','motion-pose-body']){
 const files=name==='motion-gait'?['src/motion-gait-data.json']:[`assets/${name}.glb`,`assets/${name}.json`];
 if(files.every(file=>fs.existsSync(path.join(root,file)))){
  const digest=createHash('sha256');
  for(const file of files)digest.update(fs.readFileSync(path.join(root,file)));
  modelAssets[name]=digest.digest('hex').slice(0,12);
 }
}
const walkMuscleManifest=path.join(root,'assets/motion-walk-muscles.json');
if(fs.existsSync(walkMuscleManifest)){
  modelAssets['motion-walk-muscles']=createHash('sha256').update(fs.readFileSync(walkMuscleManifest)).digest('hex').slice(0,12);
}
fs.writeFileSync(path.join(root,'src/model-assets.json'),JSON.stringify(modelAssets,null,2)+'\n');
const organAssetPaths=['assets/ap2-neuro','assets/ap3-models','assets/organ-atlas'].flatMap(folder=>
 fs.readdirSync(path.join(root,folder),{recursive:true}).filter(name=>name.endsWith('.glb')).map(name=>folder+'/'+name.split(path.sep).join('/')));
const organRevisions=Object.fromEntries(organAssetPaths.sort().map(asset=>{
 return [asset,createHash('sha256').update(fs.readFileSync(path.join(root,asset))).digest('hex').slice(0,12)];
}));
fs.writeFileSync(path.join(root,'src/organ-model-versions.json'),JSON.stringify(organRevisions,null,2)+'\n');
const nodeModules=path.dirname(path.dirname(path.dirname(require.resolve('three'))));
const threeRoot=path.dirname(path.dirname(require.resolve('three')));
// Load the declared source files directly, avoiding compiler discovery in parent
// folders outside this project. No broader filesystem permissions are needed.
const workspaceSource={name:'workspace-source',setup(build){
 build.onResolve({filter:/.*/},args=>{
  let target;
  if(args.path==='three')target=path.join(threeRoot,'build/three.module.js');
  else if(args.path.startsWith('three/'))target=require.resolve(args.path);
  else if(args.path.startsWith('.')||path.isAbsolute(args.path))target=path.resolve(args.importer?path.dirname(args.importer):root,args.path);
  else return {errors:[{text:'Undeclared build dependency: '+args.path}]};
  return {path:target,namespace:'workspace-source'};
 });
 build.onLoad({filter:/.*/,namespace:'workspace-source'},args=>({contents:fs.readFileSync(args.path,'utf8'),loader:args.path.endsWith('.json')?'json':'js',resolveDir:path.dirname(args.path)}));
}};
await esbuild.build({absWorkingDir:root,tsconfigRaw:{},entryPoints:['./src/main.js'],bundle:true,format:'esm',minify:true,outfile:path.join(root,'app.js'),nodePaths:[nodeModules],plugins:[workspaceSource]});
const hash=file=>createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex').slice(0,12);
const file=path.join(root,'index.html');
let html=fs.readFileSync(file,'utf8');
html=html.replace(/href="mock-exam3\.css(?:\?v=[a-z0-9]+)?"/,`href="mock-exam3.css?v=${hash('mock-exam3.css')}"`);
html=html.replace(/href="cell-labs\.css(?:\?v=[a-z0-9]+)?"/,`href="cell-labs.css?v=${hash('cell-labs.css')}"`);
html=html.replace(/href="quality\.css(?:\?v=[a-z0-9]+)?"/,`href="quality.css?v=${hash('quality.css')}"`);
html=html.replace(/href="workspace\.css(?:\?v=[a-z0-9]+)?"/,`href="workspace.css?v=${hash('workspace.css')}"`);
html=html.replace(/href="style\.css(?:\?v=[a-z0-9]+)?"/,`href="style.css?v=${hash('style.css')}"`).replace(/src="app\.js(?:\?v=[a-z0-9]+)?"/,`src="app.js?v=${hash('app.js')}"`);
for(const sheet of ['worksheet.css','muscle-list.css','muscle-spatial.css','motion-lab.css','motion-pose.css','motion-activities.css','courses.css','organ-atlas.css','neuron-studio.css','audiobook.css']){
 const expression=new RegExp('href="'+sheet.replace('.','\\.')+'(?:\\?v=[a-z0-9]+)?"');
 html=html.replace(expression,`href="${sheet}?v=${hash(sheet)}"`);
}
fs.writeFileSync(file,html);
const coverageFile=path.join(root,'muscle-coverage.html');
let coverage=fs.readFileSync(coverageFile,'utf8');
const coverageAssets=['src/motion-coverage-ui.js','src/motion-coverage-data.json'].filter(file=>fs.existsSync(path.join(root,file)));
const coverageVersion=createHash('sha256').update(coverageAssets.map(hash).join('')).digest('hex').slice(0,12);
coverage=coverage.replace(/href="muscle-coverage-index\.css(?:\?v=[a-f0-9]+)?"/,`href="muscle-coverage-index.css?v=${hash('muscle-coverage-index.css')}"`)
 .replace(/src="src\/motion-coverage-ui\.js(?:\?v=[a-f0-9]+)?"/,`src="src/motion-coverage-ui.js?v=${coverageVersion}"`);
fs.writeFileSync(coverageFile,coverage);
console.log('Built application and versioned assets.');
