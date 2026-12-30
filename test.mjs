import {webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {bytes,crc32,sha256,makeArchive,verifyArchive,zipStore,unzipStore,inspectPNG,requireCard,encodeFleur,decodeFleur} from './core.mjs';
globalThis.crypto??=webcrypto;
const card={spec:'chara_card_v2',data:{name:'测试角色',description:'中文🌙',first_mes:'你好',extensions:{private:'keep'}}};
function chunk(type,data){data=bytes(data);const t=bytes(type);let a=new Uint8Array(data.length+12),v=new DataView(a.buffer);v.setUint32(0,data.length);a.set(t,4);a.set(data,8);v.setUint32(a.length-4,crc32(a.subarray(4,a.length-4)));return a}
const ih=new Uint8Array(13);new DataView(ih.buffer).setUint32(0,1);new DataView(ih.buffer).setUint32(4,1);ih[8]=8;ih[9]=6;
const png=new Uint8Array(await new Blob([Uint8Array.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('tEXt',bytes('chara\0'+Buffer.from(JSON.stringify(card)).toString('base64'))),chunk('IEND',new Uint8Array())]).arrayBuffer());
assert.deepEqual(requireCard(png),card);
const broken=png.slice();broken[40]^=1;assert.throws(()=>inspectPNG(broken));
const archive=await makeArchive([{path:'001_测试/original/a.png',data:png},{path:'001_测试/chats/a.jsonl',data:bytes('{"chat_metadata":{}}\n{"mes":"对话","swipes":["a","b"]}')}],[{kind:'char',name:'测试角色',card:'001_测试/original/a.png'}]);
const reread=await verifyArchive(archive);assert.equal(await sha256(reread.map.get('001_测试/original/a.png')),await sha256(png));assert.deepEqual(requireCard(reread.map.get('001_测试/original/a.png')),card);
const damaged=new Uint8Array(await archive.arrayBuffer());damaged[60]^=3;await assert.rejects(()=>verifyArchive(damaged));const changed=[...reread.map].map(([path,data])=>({path,data:path.endsWith('.png')?broken:data}));await assert.rejects(()=>verifyArchive(zipStore(changed)),/SHA-256/);
assert.throws(()=>zipStore([{path:'../bad',data:bytes('')}]));fs.writeFileSync('/tmp/persona-archive-test.zip',new Uint8Array(await archive.arrayBuffer()));
const rgba=new Uint8ClampedArray(256*256*4).fill(255),payload=JSON.stringify({kind:'uu',name:'弥弥',description:'温暖的测试中文人设🐱'}),pw='中文 Test_123';
const encoded=await encodeFleur(rgba,payload,pw);assert.equal(await decodeFleur(encoded,pw),payload);await assert.rejects(()=>decodeFleur(encoded,'bad'),/密码/);
if(process.argv[2]){const source=fs.readFileSync(process.argv[2],'utf8'),part=source.slice(source.indexOf('async function decodeFleurPixels('),source.indexOf('async function readProfileFile(')),enc=source.slice(source.indexOf('function checkFleurOpacity('),source.indexOf('async function loadPng('));const box=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Uint8ClampedArray,DataView,PROFILE_LIMIT:200000});vm.runInContext(part+'\n'+enc,box);assert.equal(await box.decodeFleurPixels(encoded,pw,{raw:true}),payload);const orig=await box.encodeFleurPixels(rgba,payload,pw);assert.equal(await decodeFleur(orig,pw),payload);console.log('Fleur 1.1.2 original encrypt/decrypt interoperability OK')}
console.log('PNG metadata, SHA256, ZIP round trip, corruption rejection, encryption, wrong password OK');
