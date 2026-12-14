// Speel de echte spelroute af en bak de poses en voorraad voor de Blender-studie.
import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import * as T from 'three';
import ts from 'typescript';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && ctx.parentURL?.endsWith('.ts')) spec += '.ts';
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith('.ts')) return next(url, ctx);
    const code = readFileSync(new URL(url),'utf8').replace(/require\('[^']+\.glb'\)/g,'null');
    return {format:'module', shortCircuit:true, source:ts.transpile(code,{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ESNext})};
  }
});
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) { this.result=await blob.arrayBuffer(); this.onloadend(); }
};
const { grassField } = await import('../src/core/starter.ts');
const { placeItem } = await import('../src/core/map.ts');
const { storeFood } = await import('../src/core/fishing.ts');
const { resident } = await import('../src/render/resident.ts');
const { sittingPose } = await import('../src/render/sitting.ts');
const { stepTrip } = await import('../src/render/orders.ts');
const { stockedGrain } = await import('../src/render/grain.ts');
const { startBatch, stepBatch, bakerTools, stockedBread, grainOnDisplay } = await import('../src/render/baking.ts');
const { entrance, houseWithDoor, doorOpen } = await import('../src/render/doors.ts');
const { MODEL_META } = await import('../src/render/models.generated.ts');
const load = name => new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('assets/models/'+name+'.glb')).buffer,'');
const mill = placeItem(grassField(3),'molen',{q:0,r:0},4);
const stall = placeItem(mill.map,'voedsel',{q:1,r:-1},4);
const map = storeFood(stall.map,stall.id,{graan:2,brood:0,vis:0});
const times=[], tracks=[];
function track(node,...keys) {
  for (const prop of keys) tracks.push({node,prop,values:[]});
}
const scene = new T.Scene();
const house = houseWithDoor((await load('molen')).scene,entrance('molen'));
house.rotation.set(0,0,0);
const door = house.getObjectByName('Deurscharnier');
track(door,'quaternion');
const sails=(await load('molen_wieken')).scene;
sails.rotation.y=-Math.PI*2/3;
const axis = new T.Vector3(...MODEL_META.molen_wieken.axis);
const blade=sails.children[0], base=blade.quaternion.clone();
track(blade,'quaternion');
const shop=(await load('voedsel')).scene;
shop.position.set(Math.sqrt(3)/2,0,.5);
shop.rotation.y=-Math.PI*2/3;
const grain=stockedGrain(2), bread=stockedBread(2);
shop.add(grain,bread);
for(const o of [...grain.children,...bread.children]) track(o,'scale');
scene.add(house,sails,shop);
const source = await load('teun');
const pair = [0,1].map(i=>{
  const group = new T.Group();
  const person=resident(source.scene,!!i), rest=sittingPose(person), gear=bakerTools(person,!!i);
  const mixer=new T.AnimationMixer(person), walk=mixer.clipAction(source.animations[0]);
  group.add(person,gear.rig);
  group.position.set(i?.12:-.12,.006,1.05);
  group.name=i?'Bakkerin':'Bakker';
  scene.add(group);
  track(group,'position','quaternion','scale');
  person.traverse(o=>{if(o.isBone)track(o,'position','quaternion');});
  for(const prop of gear.rig.children)track(prop,'position','quaternion','scale');
  return {group,person,gear,walk,mixer,rest,seated:0};
});
const batch=startBatch(map,pair,mill.id);
let done=false,last='';
const marks={};
for(let f=0;f<2000;f++){
  if(pair.every(p=>p.trip.settled)){
    if(done)break;
    stepBatch(map,pair,batch,{deliver(){done=true;}},1/24);
  }
  if(last!==batch.phase){last=batch.phase;marks[last]=f;}
  door.rotation.y=T.MathUtils.damp(door.rotation.y,doorOpen(batch.plan.mill)?1.665:0,11,1/24);
  blade.quaternion.setFromAxisAngle(axis,-f*Math.PI/96).multiply(base);
  grain.children.forEach((o,i)=>o.visible=!done&&i<grainOnDisplay(batch.plan.stall));
  bread.children.forEach(o=>o.visible=done);
  for (const p of pair) {
    if (stepTrip(p,1/24,.42)){p.walk.play();p.mixer.update(1/24);}
    else {p.walk.stop();p.rest(0,.058);}
    p.group.visible=!p.away;
    if(p.batch)p.gear.pose(batch);
    else p.gear.rig.children.forEach(o=>o.visible=false);
  }
  times.push(f/24);
  for(const {node,prop,values} of tracks){
    if(prop==='scale'&&!node.visible) values.push(.00001,.00001,.00001);
    else values.push(...node[prop].toArray());
  }
}
if(!done)throw Error('Geen brood afgeleverd');
scene.traverse(o=>{o.visible=true;});
const clip=new T.AnimationClip('Graan naar brood',-1,tracks.map(({node,prop,values})=>{
  const Track=prop==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack;
  return new Track(node.uuid+'.'+prop,times,values).optimize();
}));
const glb=await new GLTFExporter().parseAsync(scene,{binary:true,animations:[clip],onlyVisible:false});
writeFileSync('/tmp/Molenpad.glb',new Uint8Array(glb));
console.log(marks,times.length);
