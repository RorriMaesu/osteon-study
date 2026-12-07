import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {
  BufferAttribute,BufferGeometry,CatmullRomCurve3,DoubleSide,ExtrudeGeometry,
  LatheGeometry,Mesh,MeshStandardMaterial,Path,Scene,Shape,SphereGeometry,
  TubeGeometry,Vector2,Vector3
} from 'three';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

const directory=process.argv[2];
if(!directory)throw Error('Supply an output directory for the two new GLBs.');
await mkdir(directory,{recursive:true});
globalThis.FileReader=class {async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}};

const vec=p=>new Vector3(...p);
const oval=(x,y,z,rx,ry,rz,segU=18,segV=14)=>new SphereGeometry(1,segU,segV).scale(rx,ry,rz).translate(x,y,z);
const lathe=(profile,start=0,span=2*Math.PI,radialSegs=36)=>new LatheGeometry(profile.map(p=>new Vector2(...p)),radialSegs,start,span);

function smoothProfile(ctrlPts,samples=18){
  const curve=new CatmullRomCurve3(ctrlPts.map(([r,y])=>new Vector3(r,y,0)));
  return curve.getPoints(samples).map(v=>[Math.max(0.0005,v.x),v.y]);
}

function fiber(points,r0,r1=r0,{sides=10,power=1.0,capEnds=false}={}){
  const path=new CatmullRomCurve3(points.map(vec));
  const steps=Math.max(8,points.length*4);
  const geometry=new TubeGeometry(path,steps,1,sides,false);
  const position=geometry.attributes.position;
  for(let i=0;i<=steps;i++){
    const t=i/steps,center=path.getPointAt(t);
    const radius=r1+(r0-r1)*Math.pow(1-t,power);
    for(let j=0;j<=sides;j++){
      const index=i*(sides+1)+j;
      const p=new Vector3().fromBufferAttribute(position,index).sub(center).multiplyScalar(radius).add(center);
      position.setXYZ(index,p.x,p.y,p.z);
    }
  }
  geometry.computeVertexNormals();
  if(!capEnds)return geometry;
  const endPt=path.getPointAt(1);
  return mergeGeometries([
    geometry.index?geometry.toNonIndexed():geometry,
    oval(endPt.x,endPt.y,endPt.z,r1,r1,r1,8,6).toNonIndexed()
  ]);
}

function cheekStrip(outer,inner,theta,flip=false){
  const positions=[];
  const s=Math.sin(theta),c=Math.cos(theta);
  const pt=(r,y)=>[r*s,y,r*c];
  for(let i=0;i<outer.length-1;i++){
    const a=pt(outer[i][0],outer[i][1]);
    const b=pt(outer[i+1][0],outer[i+1][1]);
    const d=pt(inner[i][0],inner[i][1]);
    const e=pt(inner[i+1][0],inner[i+1][1]);
    if(!flip){
      positions.push(...a,...b,...e, ...a,...e,...d);
    }else{
      positions.push(...a,...e,...b, ...a,...d,...e);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(new Float32Array(positions),3));
  g.computeVertexNormals();
  return g;
}

async function save(id,parts){
  const scene=new Scene();
  for(const [label,pieces] of Object.entries(parts)){
    const flat=pieces.map(g=>{
      const piece=g.index?g.toNonIndexed():g.clone();
      piece.deleteAttribute('uv');
      if(!piece.attributes.normal)piece.computeVertexNormals();
      return piece;
    });
    const merged=mergeVertices(mergeGeometries(flat),1e-4);
    merged.computeVertexNormals();
    const mesh=new Mesh(merged,new MeshStandardMaterial({roughness:.62,metalness:.02,side:DoubleSide}));
    mesh.name=label.replaceAll(' ','_');
    mesh.userData.teachingLabel=label;
    scene.add(mesh);
  }
  const binary=await new GLTFExporter().parseAsync(scene,{binary:true});
  await writeFile(join(directory,id+'.glb'),new Uint8Array(binary),{flag:'wx'});
}

// ---------- 1. MULTIPOLAR NEURON (Chapter 12.2) ----------
// Thick-walled beveled cutaway soma framing the nucleus cleanly from +Z.
function soma(){
  const R_out=0.47,R_in=0.408,cut=0.57;
  const phiStart=Math.acos(cut);
  const yCut=R_out*cut;
  const rCutOut=R_out*Math.sqrt(1-cut*cut);
  const rCutIn=Math.sqrt(Math.max(0.04,R_in*R_in-yCut*yCut));
  const profile=[];
  const outerSteps=18;
  for(let i=0;i<=outerSteps;i++){
    const phi=Math.PI-(Math.PI-phiStart)*(i/outerSteps);
    profile.push([Math.max(0.0005,R_out*Math.sin(phi)),R_out*Math.cos(phi)]);
  }
  // Rounded beveled cutaway membrane rim connecting outer shell to inner cavity
  const lipMidR=0.5*(rCutOut+rCutIn);
  const lipRadR=0.5*(rCutOut-rCutIn);
  const lipRadY=0.022;
  for(let i=1;i<7;i++){
    const a=(i/7)*Math.PI;
    profile.push([lipMidR+lipRadR*Math.cos(a),yCut+lipRadY*Math.sin(a)]);
  }
  // Inner cytoplasmic bowl sweeping back to posterior pole
  const innerPhiStart=Math.acos(Math.min(0.99,yCut/R_in));
  const innerSteps=14;
  for(let i=0;i<=innerSteps;i++){
    const phi=innerPhiStart+(Math.PI-innerPhiStart)*(i/innerSteps);
    profile.push([Math.max(0.0005,R_in*Math.sin(phi)),R_in*Math.cos(phi)]);
  }
  const body=lathe(profile,0,Math.PI*2,38).rotateX(Math.PI/2).scale(1,.89,.82).translate(-1.2,0,0);
  return [body];
}

function dendriteTree(){
  const pieces=[],origin=vec([-1.2,0,0]);
  // All primary trunks radiate clear of the front (+Z) cutaway aperture so the nucleus is never occluded.
  const seedDirections=[
    [-1,.14,.06],[-.84,.69,-.22],[-.18,1,.20],[.48,.84,-.29],
    [-.68,-.70,.24],[.06,-.96,-.25],[.36,-.78,-.26],[-.72,-.04,-.69]
  ];
  for(const [i,raw] of seedDirections.entries()){
    const dir=vec(raw).normalize();
    const normal=new Vector3(-dir.y,dir.x,.29*(i%3-1)).normalize();
    const at=(length,side=0,depth=0)=>origin.clone().addScaledVector(dir,length).addScaledVector(normal,side).add(new Vector3(0,0,depth)).toArray();
    const fork=at(.72,.04),outer=at(1.05,-.03);
    // Rall-law flared dendritic trunk seated cleanly into the outer soma wall (zero interior intrusion)
    pieces.push(fiber([at(.41),at(.56),fork,outer],.132,.044,{sides:10,power:1.35}));
    for(const sign of [-1,1]){
      const twig=at(1.25,.16*sign,.04*sign),end=at(1.44,.32*sign,.10*sign);
      pieces.push(
        fiber([outer,twig,end],.043,.011,{sides:8,power:1.15,capEnds:true}),
        fiber([twig,at(1.34,.10*sign,.10),at(1.45,.05*sign,.16)],.024,.008,{sides:7,capEnds:true})
      );
      // Subtle mushroom-spine buds along outer dendritic arbors
      const sp=at(1.18,.09*sign,.04*sign);
      pieces.push(oval(sp[0]+.012*normal.x*sign,sp[1]+.014*normal.y*sign,sp[2]+.012,.015,.015,.015,8,6));
    }
    pieces.push(fiber([fork,at(.87,.26,.02),at(.99,.43,-.03)],.048,.011,{sides:8,capEnds:true}));
  }
  return pieces;
}

function axonSleeve(start,end){
  const half=(end-start)/2;
  const ctrl=[
    [.061,-half],[.095,-half+.006],[.124,-half+.026],[.136,-half+.065],
    [.141,-half*.25],[.142,0],[.141,half*.25],
    [.136,half-.065],[.124,half-.026],[.095,half-.006],[.061,half]
  ];
  const prof=[[.061,-half],...smoothProfile(ctrl,16),[.061,half],[.061,-half]];
  const sleeve=lathe(prof,0,Math.PI*2,28).rotateZ(-Math.PI/2).translate((start+end)/2,0,0);
  // Subtle dorsal Schwann-cell perinuclear bulge nestled inside the internode span
  const bulge=oval((start+end)/2,.126,-.018,Math.min(.068,half*.36),.030,.042,12,8);
  return mergeGeometries([sleeve.toNonIndexed(),bulge.toNonIndexed()]);
}

function nodeSegment(a,b){
  const mid=(a+b)/2;
  const core=fiber([[a,0,0],[mid,0,0],[b,0,0]],.062,.062,{sides:14});
  const beads=[];
  for(let i=0;i<6;i++){
    const ang=(i/6)*Math.PI*2;
    beads.push(oval(mid,.062*Math.cos(ang),.062*Math.sin(ang),.011,.010,.010,8,6));
  }
  return mergeGeometries([core.toNonIndexed(),...beads.map(g=>g.toNonIndexed())]);
}

function synapticBouton(fromPt,tipPt,rx,ry,rz){
  const dir=vec(tipPt).sub(vec(fromPt)).normalize();
  const cup=lathe(smoothProfile([[.001,-1],[.55,-.92],[.96,-.45],[1.0,.12],[.82,.72],[.42,.97],[.001,1]],12),0,Math.PI*2,16)
    .scale(ry,rx,rz);
  // Align +Y lathe axis to branch direction
  const up=new Vector3(0,1,0);
  const axis=new Vector3().crossVectors(up,dir);
  const angle=Math.acos(Math.max(-1,Math.min(1,up.dot(dir))));
  if(axis.lengthSq()>1e-6)cup.rotateX(0); // transform via matrix below
  const qAxis=axis.lengthSq()>1e-6?axis.normalize():new Vector3(0,0,1);
  const m=new (class extends Vector3{})();
  void m;
  // Simple quaternion rotation directly on BufferGeometry
  const s=Math.sin(angle/2),c=Math.cos(angle/2);
  const qx=qAxis.x*s,qy=qAxis.y*s,qz=qAxis.z*s,qw=c;
  const pos=cup.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const ix=qw*x+qy*z-qz*y,iy=qw*y+qz*x-qx*z,iz=qw*z+qx*y-qy*x,iw=-qx*x-qy*y-qz*z;
    pos.setXYZ(
      i,
      ix*qw+iw*-qx+iy*-qz-iz*-qy+tipPt[0],
      iy*qw+iw*-qy+iz*-qx-ix*-qz+tipPt[1],
      iz*qw+iw*-qz+ix*-qy-iy*-qx+tipPt[2]
    );
  }
  cup.computeVertexNormals();
  return cup;
}

const root=[1.67,0,0],terminalPieces=[];
for(const [index,[y,z]] of [[.57,.19],[.27,-.39],[-.30,.32],[-.55,-.25]].entries()){
  const fork=[1.87,y*.50,z*.60],tip=[2.19+.08*(index%2),y,z];
  terminalPieces.push(fiber([root,fork,tip],.050,.019,{sides:12}),synapticBouton(fork,tip,.076,.058,.056));
  const midSide=[1.95,y*.80,z*.7-.09],side=[2.02,y*1.1+.08,z*1.1-.19];
  terminalPieces.push(fiber([fork,midSide,side],.032,.015,{sides:10}),synapticBouton(midSide,side,.062,.049,.047));
}

await save('multipolar-neuron',{
  'Dendrites':dendriteTree(),
  'Cell body':soma(),
  'Nucleus':[oval(-1.20,.012,.070,.207,.19,.201,32,24)],
  'Axon hillock':[fiber([[-.84,0,-.012],[-.755,.010,-.006],[-.67,0,0]],.215,.073,{sides:20,power:1.55})],
  'Initial segment':[fiber([[-.67,0,0],[-.52,0,0],[-.36,0,0]],.073,.060,{sides:18})],
  'Axon':[fiber([[-.36,0,0],[.70,0,0],root],.060,.050,{sides:18})],
  'Myelin sheath':[[-.30,.12],[.22,.60],[.70,1.08],[1.18,1.59]].map(([a,b])=>axonSleeve(a,b)),
  'Nodes of Ranvier':[[.12,.22],[.60,.70],[1.08,1.18]].map(([a,b])=>nodeSegment(a,b)),
  'Axon terminals':terminalPieces
});

// ---------- 2. CHEMICAL SYNAPSE (Chapter 12.5) ----------
function membraneDisk(r,y,depth,openings){
  const disk=new Shape();disk.absarc(0,0,r,0,Math.PI*2,false);
  for(const [x,z,radius] of openings){const pore=new Path();pore.absarc(x,-z,radius,0,Math.PI*2,true);disk.holes.push(pore);}
  const bevel=0.006;
  return new ExtrudeGeometry(disk,{
    depth:Math.max(0.008,depth-bevel*2),
    curveSegments:24,
    bevelEnabled:true,
    bevelThickness:bevel,
    bevelSize:bevel,
    bevelSegments:2
  }).rotateX(-Math.PI/2).translate(0,y+bevel,0);
}

// Cryo-EM inspired 5-subunit pentameric channel assemblies with flared extracellular vestibule crowns
function sculptedChannels(centers,y,halfH,isReceptor){
  const crownTop=isReceptor?1.08:0.96;
  const subProf=smoothProfile([
    [.0002,-halfH],[.026,-halfH*.92],[.035,-halfH*.48],
    [.029,0],[.036,halfH*.52],[.041*crownTop,halfH*.88],[.0002,halfH]
  ],11);
  const pieces=[];
  for(const [x,z] of centers){
    const ring=.069;
    for(let i=0;i<5;i++){
      const angle=2*Math.PI*i/5;
      const sx=x+ring*Math.cos(angle),sz=z+ring*Math.sin(angle);
      const sub=lathe(subProf,0,Math.PI*2,12).translate(sx,y,sz);
      pieces.push(sub);
    }
  }
  return pieces;
}

const calciumSites=[[-.34,.23],[.34,-.19]];
const receptorSites=[[.14,.14],[-.30,-.06],[.35,-.23]];
const release=[.10,.21],presynapticFace=.135,postFace=-.175;

// Thick double-walled presynaptic cutaway bulb with smooth spline wall & closed cutaway cheeks
const preOuter=smoothProfile([[.53,.15],[.67,.30],[.75,.52],[.71,.74],[.53,.96],[.26,1.14],[.19,1.31],[.19,1.41]],20);
const preInner=preOuter.map(([r,y])=>[Math.max(0.11,r-0.044),y]);
const preClosed=[...preOuter,...[...preInner].reverse(),preOuter[0]];
const preStart=.32*Math.PI,preSpan=1.36*Math.PI;
const preWall=lathe(preClosed,preStart,preSpan,38);
const preCheekA=cheekStrip(preOuter,preInner,preStart,true);
const preCheekB=cheekStrip(preOuter,preInner,preStart+preSpan,false);

// Smooth double-walled omega fusion cup seated flush in the active-zone opening
const cupOuter=smoothProfile([[.066,0],[.059,.031],[.106,.095],[.114,.15],[.086,.205],[.045,.226],[.0002,.228]],16);
const cupInner=smoothProfile([[.0002,.206],[.038,.204],[.072,.184],[.094,.142],[.088,.094],[.046,.032],[.052,0]],14);
const releaseCup=lathe([...cupOuter,...cupInner,cupOuter[0]],0,Math.PI*2,28).translate(release[0],presynapticFace,release[1]);

// Smooth high-res postsynaptic dendritic spine cup
const postOuter=smoothProfile([[.24,-.67],[.26,-.54],[.49,-.42],[.69,-.31],[.72,postFace]],18);
const postBody=lathe([[.001,-.67],...postOuter,[.001,postFace-.028]],0,Math.PI*2,38);

const vesicles=[[-.35,.46,.05],[.34,.48,-.18],[-.09,.65,-.30],[.16,.72,-.08],[-.29,.87,-.11],[.27,.91,-.17]]
  .map(([x,y,z],i)=>oval(x,y,z,.11+.012*(i%3),.111,.109,20,14));
const dots=[
  [.10,.128,.20],[.09,.091,.23],[.14,.053,.22],[.07,.004,.24],
  [.17,-.03,.18],[-.02,-.071,.18],[.13,-.10,.15],[-.12,-.098,.079]
];

await save('chemical-synapse',{
  'Presynaptic terminal':[
    preWall,preCheekA,preCheekB,
    membraneDisk(.53,presynapticFace,.026,[[...release,.059],...calciumSites.map(p=>[...p,.067])])
  ],
  'Synaptic vesicles':[...vesicles,releaseCup],
  'Voltage-gated calcium channels':sculptedChannels(calciumSites,.146,.080,false),
  'Neurotransmitter':dots.map(p=>oval(...p,.028,.028,.028,14,10)),
  'Postsynaptic membrane':[
    postBody,
    membraneDisk(.72,postFace-.030,.030,receptorSites.map(p=>[...p,.067]))
  ],
  'Ligand-gated receptors':sculptedChannels(receptorSites,postFace,.074,true),
  'Synaptic cleft':[
    fiber([[-.71,postFace,.15],[-.78,postFace,.15],[-.85,postFace,.15]],.011,.011,{sides:12,capEnds:true}),
    fiber([[-.85,postFace,.15],[-.85,(presynapticFace+postFace)/2,.15],[-.85,presynapticFace,.15]],.011,.011,{sides:12,capEnds:true}),
    fiber([[-.85,presynapticFace,.15],[-.78,presynapticFace,.15],[-.71,presynapticFace,.15]],.011,.011,{sides:12,capEnds:true})
  ]
});
