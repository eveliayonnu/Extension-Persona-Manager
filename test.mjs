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

// v0.1.2: run the actual archive routine against read-only mocked ST endpoints.
const {parseChatList,archiveReport,PARTIAL_FORMAT,FORMAT,VERSION,cardName,safeName,fileId,MAX_TOTAL,jsonBytes}=await import('./core.mjs');
assert.deepEqual(parseChatList([]),[]);
assert.deepEqual(parseChatList({'0':{file_name:'a.jsonl'}}),['a.jsonl']);
for(const x of [null,{}, {error:true},'[]',[{}],[{file_name:'../a.jsonl'}],[{file_name:'a.jsonl'},{file_name:'a.jsonl'}]])assert.throws(()=>parseChatList(x));
const source=fs.readFileSync(new URL('./index.js',import.meta.url),'utf8');
const section=source.slice(source.indexOf('async function chatList('),source.indexOf('async function imagePixels('));
const calls=new Map(),progress=[];
const ids=['good.png','empty.png','unknown.png','retry.png','badchat.png','missing.png'];
const selected=ids.map(id=>({id,name:id.slice(0,-4),type:'char',favorite:false}));
const mockPost=async(path,body)=>{
  const id=body.avatar_url;
  if(path==='/api/characters/get')return {avatar:id,name:'测试角色',chat_size:id==='unknown.png'?0:52,date_last_chat:id==='unknown.png'?0:123,data:{extensions:{}}};
  if(path==='/api/characters/chats'){
    const n=(calls.get(id)??0)+1;calls.set(id,n);
    if(id==='unknown.png'||(id==='retry.png'&&n===1))throw Error('API error');
    if(id==='empty.png')return [];
    return [{file_name:'a.jsonl'}];
  }
  if(path==='/api/chats/export'){
    if(id==='badchat.png')throw Error('mock chat corruption');
    return {result:JSON.stringify({chat_metadata:{}})+'\n'+JSON.stringify({mes:'对话',swipes:['a','b']})};
  }
  throw Error('Unexpected call '+path);
};
const dependencies={
  parseChatList,archiveReport,VERSION,cardName,safeName,fileId,MAX_TOTAL,jsonBytes,bytes,requireCard,makeArchive,
  post:mockPost,rawFile:async(_path,id)=>{if(id==='missing.png')throw Error('original missing');return png},
  stem:(r,i)=>String(i+1).padStart(3,'0')+'_'+r.name,setText:x=>progress.push(x),
  namesFromChat:()=>[],worldMod:{},worldNamesFor:()=>[],getWorld:async()=>({entries:{}}),
  personaSettings:()=>({persona_descriptions:{}}),context:()=>({groups:[],tags:[],tagMap:{}}),
  readPersona:async()=>({avatar:png,record:{kind:'uu',format:'SHEJIAN-PERSONA-1',id:'uu.png',name:'UU',descriptor:{description:'旧 UU 内容'},default:false}})
};
const mockArchive=new Function(...Object.keys(dependencies),section+'\nreturn archiveSelection;')(...Object.values(dependencies));
const mixed=await mockArchive(selected);
const mix=await verifyArchive(mixed.blob);
assert.equal(mix.manifest.format,PARTIAL_FORMAT);
assert.equal(mix.manifest.records.length,5);
assert.equal(mix.manifest.report.retryCount,3);
assert.equal(mix.manifest.report.completeCount,3);
assert.equal(mix.manifest.records.find(r=>r.id==='empty.png').chatStatus,'empty');
assert.equal(mix.manifest.records.find(r=>r.id==='unknown.png').chatStatus,'empty-unconfirmed');
assert.equal(mix.manifest.records.find(r=>r.id==='badchat.png').chatStatus,'partial');
assert.equal(calls.get('retry.png'),2);
assert.equal(calls.get('unknown.png'),2);
assert.ok(progress.some(x=>x.includes('6 / 6')));
for(const r of mix.manifest.records)assert.equal(await sha256(mix.map.get(r.card)),await sha256(png));
assert.ok(mix.map.has('归档报告.txt'));
const good=await verifyArchive((await mockArchive(selected.slice(0,2))).blob);
assert.equal(good.manifest.format,FORMAT);
assert.equal(good.manifest.report.status,'complete');
assert.equal(good.manifest.report.retryCount,0);
const uu=await verifyArchive((await mockArchive([{id:'uu.png',name:'UU',type:'uu'}])).blob);
assert.equal(uu.manifest.report.status,'complete');
assert.equal(JSON.parse(Buffer.from(uu.map.get(uu.manifest.records[0].meta)).toString()).descriptor.description,'旧 UU 内容');
const reportOnly=await verifyArchive((await mockArchive([selected[5]])).blob);
assert.equal(reportOnly.manifest.report.savedCount,0);assert.equal(reportOnly.manifest.format,PARTIAL_FORMAT);
const forged=structuredClone(mix.manifest);forged.format=FORMAT;forged.report.status='complete';
await assert.rejects(verifyArchive(zipStore([...mix.map].map(([path,data])=>({path,data:path==='manifest.json'?jsonBytes(forged):data})))),/计数或状态|标记/);
const legacy=structuredClone(reread.manifest);legacy.version='0.1.1';delete legacy.report;
assert.equal((await verifyArchive(zipStore([...reread.map].map(([path,data])=>({path,data:path==='manifest.json'?jsonBytes(legacy):data}))))).manifest.version,'0.1.1');
assert.throws(()=>archiveReport([{kind:'char',id:'x.png',name:'x'}],[],[]),/未报告/);
assert.ok(source.includes('disabled class="sj-disabled"'));
assert.ok(!/\/api\/(characters|chats|avatars)\/delete/.test(source));
console.log('Mixed batch, genuine empty list, ambiguous empty, retry, missing card, failed chat, partial manifest, UU regression, legacy ZIP and delete lock OK');

// v0.1.3: independently verified volumes, including report-only failure volume.
const mockVolumes=new Function(...Object.keys({...dependencies,stamp:()=> 'test-batch',resolveWorldName:x=>x}),section+'\nreturn archiveVolumes;')(...Object.values({...dependencies,stamp:()=> 'test-batch',resolveWorldName:x=>x}));
const parts=[];
const batchReport=await mockVolumes(selected,{target:1024*1024+1,onVolume:async(blob,info,last)=>{
  const a=await verifyArchive(blob);
  assert.equal(a.manifest.report.volume.index,info.index);
  parts.push({info,last,manifest:a.manifest});
}});
assert.equal(parts.length,6);
assert.equal(parts.at(-1).last,true);
assert.ok(parts.slice(0,-1).every(p=>!p.last));
assert.equal(batchReport.savedCount,5);
assert.equal(batchReport.retryCount,3);
assert.equal(batchReport.volumes.length,6);
assert.equal(new Set(parts.map(p=>p.info.name)).size,6);
assert.equal(parts.reduce((n,p)=>n+p.manifest.records.length,0),5);
const worldSource=source.slice(source.indexOf('function resolveWorldName('),source.indexOf('async function getWorld('));
const resolveName=new Function('fileId','worldMod',worldSource+'\nreturn resolveWorldName;')(fileId,{world_names:['a b','A  B','x_y','x／y']});
assert.equal(resolveName('plain'),'plain');
assert.equal(resolveName('a/ b'),'a b');
assert.throws(()=>resolveName('x/y'),/唯一/);
assert.throws(()=>resolveName('../secret'),/不安全/);
// Extract updater without executing any actual network or server writes.
const updater=source.slice(source.indexOf('const UPDATE_REPO='),source.indexOf('// Isolate the dialog')).replace(/const LOCAL_FOLDER=.*?;\n/,"const LOCAL_FOLDER='Extension-Persona-Manager';\n");
const mockFetch=async(url,opts)=>{
  if(url==='/api/extensions/discover')return {ok:true,json:async()=>[{name:'third-party/Extension-Persona-Manager',type:'local'}]};
  if(url==='/api/extensions/version'){assert.deepEqual(JSON.parse(opts.body),{extensionName:'/Extension-Persona-Manager',global:false});return {ok:true,json:async()=>({remoteUrl:'https://github.com/eveliayonnu/Extension-Persona-Manager.git',isUpToDate:false,currentBranchName:'main'})}}
  if(url.startsWith('https://raw.githubusercontent.com/'))return {ok:true,json:async()=>({version:'0.1.4',update_notes:['test']})};
  throw Error('Unexpected network call '+url);
};
const updateTest=new Function('fileId','fetch','context','AbortSignal',updater+'\nreturn {trustedRemote,getUpdateInfo};')(fileId,mockFetch,()=>({getRequestHeaders:()=>({})}),AbortSignal);
assert.equal(updateTest.trustedRemote('https://github.com/eveliayonnu/Extension-Persona-Manager.git'),true);
assert.equal(updateTest.trustedRemote('https://github.com.evil.test/eveliayonnu/Extension-Persona-Manager'),false);
assert.equal(updateTest.trustedRemote('https://github.com/eveliayonnu/other'),false);
assert.equal((await updateTest.getUpdateInfo()).remote.version,'0.1.4');
console.log('Volume splitting, per-volume and combined report, safe alias matching, Git update discovery and exact remote verification OK');
