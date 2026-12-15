// Reproduce the public offline subset from the two attributed sources in
// third-party/hipparcos/README.md. Never reads the private Desktop catalogue.
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';

function pinned(file, expected) {
  const bytes=readFileSync(file);
  if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error('Source digest mismatch');
  return bytes.toString('utf8');
}
const [hipFile,namesFile,destination]=process.argv.slice(2);
if(!destination)throw Error('Usage: node scripts/mac/export-hipparcos.mjs hip2.dat iau_hip2.json new-file.json');
const hip=pinned(hipFile,'c45d6325bd59dd691764af173a9702e543804a2b6c1d9fea59210e8332e50a4a');
const names=JSON.parse(pinned(namesFile,'223cebd1c9b19c0338ece91ec2d338a49503d54f30b30f79f0b8c606aad20599'));
const byHip=new Map(names.map(row=>[row.identifier,row.name]));
const stars=[];
for(const row of hip.trimEnd().split(/\r?\n/)){
  // CDS I/311 hip2.dat, 1-based inclusive byte offsets (ASCII).
  const field=(start,end)=>{
    const text=row.slice(start-1,end).trim();
    if(!text||!Number.isFinite(Number(text)))throw Error('Missing numeric field');
    return Number(text);
  };
  const id=field(1,6), label='HIP '+id, name=byHip.get(label);
  const magnitude=field(130,136);
  if(!name && magnitude>4.5)continue;
  // Exploratory visual catalogue. Require a positive measured parallax and
  // uncertainty, including multiple systems. No invented stellar distances.
  const parallaxMas=field(44,50);
  if(parallaxMas<=0||field(84,89)<=0)continue;
  stars.push({id,name:name??label,hipparcos:true,magnitude,epochTdbJd:2448349.0625,
    raDeg:field(16,28)*180/Math.PI,decDeg:field(30,42)*180/Math.PI,
    pmRaMasYear:field(52,59),pmDecMasYear:field(61,68),parallaxMas,radialVelocityKmS:0});
}
if(stars.length!==971||new Set(stars.map(s=>s.id)).size!==stars.length)throw Error('Unexpected HIP census');
const metadata={schema:'virgostars-desktop-stars/1',
  provenance:'ESA Hipparcos I/311 (van Leeuwen 2007), Hp <= 4.5 or named by IAU-CSN 2022. HIP identifiers. Approximate linear motion, zero radial velocity assumed.'};
const json=JSON.stringify(metadata).slice(0,-1)+',"stars":[\n'+stars.map(s=>JSON.stringify(s)).join(',\n')+'\n]}\n';
writeFileSync(destination,json,{flag:'wx'});
console.log('HIP entries',stars.length,'SHA-256',createHash('sha256').update(json).digest('hex'));
