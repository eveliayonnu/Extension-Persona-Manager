export const VERSION='0.1.2', FORMAT='SHEJIAN-ARCHIVE-1', PARTIAL_FORMAT='SHEJIAN-ARCHIVE-PARTIAL-1', MAX_TOTAL=300*1024*1024;
const en=new TextEncoder(),de=new TextDecoder('utf-8',{fatal:true});
export const bytes=x=>typeof x==='string'?en.encode(x):x instanceof Uint8Array?x:new Uint8Array(x);
export const jsonBytes=x=>bytes(JSON.stringify(x,null,2));
export const parseJSON=x=>JSON.parse(de.decode(bytes(x)));
export function safeName(s){return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/^\.+|[. ]+$/g,'').slice(0,100)||'未命名'}
export function fileId(s,ext){if(typeof s!=='string'||!s||s.length>255||/[\\/\x00-\x1f]/.test(s)||s==='.'||s==='..'||(ext&&!s.toLowerCase().endsWith(ext)))throw Error('无效文件名');return s}
export async function sha256(x){if(!globalThis.crypto?.subtle)throw Error('浏览器缺少 WebCrypto：请使用 localhost 或 HTTPS');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(x))),x=>x.toString(16).padStart(2,'0')).join('')}
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
export function crc32(data){let c=0xffffffff;for(const x of data)c=table[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function validPath(p){if(typeof p!=='string'||p.length>500||p.startsWith('/')||p.includes('\\')||p.split('/').some(x=>!x||x==='.'||x==='..'||/[\x00-\x1f]/.test(x)))throw Error('归档路径异常');return p}
export function zipStore(entries){if(!entries.length||entries.length>10000)throw Error('文件数量异常');let local=[],central=[],offset=0,cs=0;const seen=new Set();for(const e of entries){const name=en.encode(validPath(e.path)),data=bytes(e.data);if(seen.has(e.path))throw Error('文件路径重复');seen.add(e.path);const crc=crc32(data),h=new Uint8Array(30+name.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);h.set(name,30);const ch=new Uint8Array(46+name.length),cv=new DataView(ch.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);ch.set(name,46);local.push(h,data);central.push(ch);offset+=h.length+data.length;cs+=ch.length;if(offset>MAX_TOTAL)throw Error('超过300MB，请分批导出')}
const tail=new Uint8Array(22),t=new DataView(tail.buffer);t.setUint32(0,0x06054b50,true);t.setUint16(8,entries.length,true);t.setUint16(10,entries.length,true);t.setUint32(12,cs,true);t.setUint32(16,offset,true);return new Blob([...local,...central,tail],{type:'application/zip'})}
export async function unzipStore(input){const a=bytes(input instanceof Blob?await input.arrayBuffer():input);if(a.length<22||a.length>MAX_TOTAL+2e6)throw Error('文件大小不支持');const v=new DataView(a.buffer,a.byteOffset,a.byteLength),end=a.length-22;if(v.getUint32(end,true)!==0x06054b50||v.getUint16(end+20,true)!==0||v.getUint16(end+4,true)||v.getUint16(end+6,true))throw Error('不是设笺生成的标准归档');const n=v.getUint16(end+10,true),size=v.getUint32(end+12,true),start=v.getUint32(end+16,true);if(!n||n>10000||start+size!==end||v.getUint16(end+8,true)!==n)throw Error('ZIP 目录损坏');const out=new Map();let p=start;for(let i=0;i<n;i++){if(p+46>end||v.getUint32(p,true)!==0x02014b50||v.getUint16(p+8,true)!==0x800||v.getUint16(p+10,true)!==0)throw Error('不支持压缩或加密 ZIP；请使用设笺原始归档');const crc=v.getUint32(p+16,true),len=v.getUint32(p+24,true),nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true);if(p+46+nl+xl+cl>end||v.getUint32(p+20,true)!==len||off+30>start||v.getUint32(off,true)!==0x04034b50)throw Error('ZIP 条目损坏');const name=validPath(de.decode(a.subarray(p+46,p+46+nl))),ln=v.getUint16(off+26,true),lx=v.getUint16(off+28,true),ds=off+30+ln+lx;if(ds+len>start||v.getUint16(off+6,true)!==0x800||v.getUint16(off+8,true)!==0||v.getUint32(off+14,true)!==crc||v.getUint32(off+18,true)!==len||v.getUint32(off+22,true)!==len||de.decode(a.subarray(off+30,off+30+ln))!==name||out.has(name))throw Error('ZIP 条目不匹配');const data=a.subarray(ds,ds+len);if(crc32(data)!==crc)throw Error('CRC 校验失败：'+name);out.set(name,data);p+=46+nl+xl+cl}if(p!==end)throw Error('ZIP 目录长度异常');return out}
// Accept a confirmed empty array or a legacy nonempty mapping of chat entries.
export function parseChatList(value){
  let list;
  if(Array.isArray(value))list=value;
  else if(value&&typeof value==='object'&&!Object.hasOwn(value,'error')&&Object.keys(value).length)list=Object.values(value);
  else throw Error('聊天清单未确认（空对象或服务端错误）');
  const names=list.map(x=>fileId(x?.file_name,'.jsonl'));
  if(new Set(names).size!==names.length)throw Error('聊天清单包含重复文件');
  return names;
}
const archiveKey=r=>r.kind+'\0'+r.id;
export function archiveReport(requested,records,failures){
  if(!Array.isArray(requested)||!requested.length||!Array.isArray(records)||!Array.isArray(failures))throw Error('归档报告格式错误');
  const wanted=new Set();
  for(const r of requested){
    if(!r||!['uu','char'].includes(r.kind)||typeof r.name!=='string')throw Error('归档请求格式异常');
    fileId(r.id);const k=archiveKey(r);if(wanted.has(k))throw Error('归档请求重复');wanted.add(k);
  }
  const saved=new Set(),failed=new Set();
  for(const r of records){const k=archiveKey(r);if(!wanted.has(k)||saved.has(k))throw Error('归档记录不匹配');saved.add(k)}
  for(const f of failures){if(!f||!wanted.has(archiveKey(f))||typeof f.name!=='string'||typeof f.stage!=='string'||!f.stage||typeof f.error!=='string'||!f.error)throw Error('归档问题清单异常');failed.add(archiveKey(f))}
  for(const k of wanted)if(!saved.has(k)&&!failed.has(k))throw Error('缺失归档项未报告');
  for(const r of records){
    if(r.kind==='char'&&['unconfirmed','empty-unconfirmed','partial'].includes(r.chatStatus)&&!failed.has(archiveKey(r)))throw Error('聊天缺失未报告');
    if(r.kind==='char'&&['listed','empty'].includes(r.chatStatus)){
      if(!Array.isArray(r.expectedChats)||!Array.isArray(r.chats)||r.expectedChats.length!==r.chats.length||r.expectedChats.some((f,i)=>r.chats[i].name!==f)||(r.chatStatus==='empty'&&r.expectedChats.length))throw Error('聊天清单与归档不匹配');
    }
  }
  return {status:failed.size?'partial':'complete',requested,failures,savedCount:saved.size,completeCount:wanted.size-failed.size,retryCount:failed.size};
}
export async function makeArchive(entries,records,notes=[],report=null){const files=[];for(const e of entries)files.push({path:e.path,size:bytes(e.data).length,sha256:await sha256(e.data)});const manifest={format:report?.status==='partial'?PARTIAL_FORMAT:FORMAT,version:VERSION,created:new Date().toISOString(),records,files,notes,...(report?{report}:{})};const blob=zipStore([{path:'manifest.json',data:jsonBytes(manifest)},...entries]);await verifyArchive(blob);return blob}
export async function verifyArchive(input){const map=await unzipStore(input),manifest=parseJSON(map.get('manifest.json'));if(![FORMAT,PARTIAL_FORMAT].includes(manifest.format)||!Array.isArray(manifest.files)||!Array.isArray(manifest.records)||map.size!==manifest.files.length+1)throw Error('归档清单不匹配');const seen=new Set();for(const f of manifest.files){if(!f||typeof f.path!=='string'||seen.has(f.path)||f.path==='manifest.json'||!map.has(f.path))throw Error('清单路径异常');seen.add(f.path);const data=map.get(f.path);if(data.length!==f.size||await sha256(data)!==f.sha256)throw Error('SHA-256 校验失败：'+f.path)}for(const r of manifest.records){if(!r||typeof r.name!=='string'||!['uu','char'].includes(r.kind))throw Error('归档记录格式异常');const check=p=>{if(typeof p!=='string'||!seen.has(p))throw Error('归档缺少关联文件：'+String(p));return map.get(p)};if(r.kind==='char'){const card=requireCard(check(r.card));if(cardName(card)!==r.name)throw Error('角色名与原始卡不一致');if(r.meta)check(r.meta);if(r.runtime)check(r.runtime);if(r.relations)check(r.relations);for(const c of r.chats??[])check(c.path);for(const g of r.groups??[]){check(g.meta);for(const c of g.chats??[])check(c.path)}}else{const m=parseJSON(check(r.meta));if(m?.format!=='SHEJIAN-PERSONA-1'||m.name!==r.name||m.kind!=='uu')throw Error('UU 归档描述异常');if(!check(r.avatar).length)throw Error('UU 头像为空')}for(const w of r.worlds??[])check(w.path)}if(manifest.report){
  const r=manifest.report,checked=archiveReport(r.requested,manifest.records,r.failures);
  for(const k of ['status','savedCount','completeCount','retryCount'])if(r[k]!==checked[k])throw Error('归档报告计数或状态不一致');
  if((checked.status==='partial')!==(manifest.format===PARTIAL_FORMAT))throw Error('部分归档标记异常');
  if(!seen.has('归档报告.txt'))throw Error('缺少归档报告');
}else if(manifest.format===PARTIAL_FORMAT)throw Error('部分归档缺少报告');
return {manifest,map}}
const PNG_SIG=[137,80,78,71,13,10,26,10];
export function inspectPNG(input){const a=bytes(input);if(a.length<33||!PNG_SIG.every((b,i)=>a[i]===b))throw Error('不是有效 PNG');const view=new DataView(a.buffer,a.byteOffset,a.length);let p=8,card=null,card3=null,end=false,w=0,h=0;while(p+12<=a.length){const len=view.getUint32(p),type=String.fromCharCode(...a.subarray(p+4,p+8));if(len>a.length-p-12)throw Error('PNG 截断');const part=a.subarray(p+4,p+8+len);if(crc32(part)!==view.getUint32(p+8+len))throw Error('PNG CRC 不正确');const d=a.subarray(p+8,p+8+len);if(type==='IHDR'){if(p!==8||len!==13)throw Error('PNG IHDR 异常');w=view.getUint32(p+8);h=view.getUint32(p+12)}if(type==='tEXt'){const z=d.indexOf(0);if(z>0){const key=String.fromCharCode(...d.subarray(0,z));if(key==='chara'||key==='ccv3'){const b64=new TextDecoder('ascii').decode(d.subarray(z+1));const obj=JSON.parse(de.decode(Uint8Array.from(atob(b64),x=>x.charCodeAt(0))));if(key==='ccv3')card3=obj;else card=obj}}}p+=12+len;if(type==='IEND'){end=true;break}}
if(!end||!w||!h)throw Error('PNG 文件不完整');return{width:w,height:h,card:card3||card}}
export function cardName(card){return String(card?.data?.name??card?.name??'')}
export function requireCard(input){const p=inspectPNG(input);if(!p.card||!cardName(p.card).trim()||/[\\/\x00-\x1f]/.test(cardName(p.card))||['.','..'].includes(cardName(p.card)))throw Error('PNG 没有可验证角色卡数据或角色名无效');return p.card}
const LIMIT=200000;
export function fleurRead(rgba,n){const cap=Math.floor(rgba.length/4*3/8);if(n>cap||n<0)throw Error('花笺容量不足');const out=new Uint8Array(n);for(let i=0;i<n*8;i++)out[i>>3]=(out[i>>3]<<1)|(rgba[Math.floor(i/3)*4+i%3]&1);return out}
async function fleurKey(password,salt,usage){if(!crypto?.subtle)throw Error('需要安全浏览器环境');const k=await crypto.subtle.importKey('raw',en.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:210000},k,{name:'AES-GCM',length:256},false,[usage])}
export async function encodeFleur(rgba,message,password){if(!message.trim()||message.length>LIMIT||!password||password.length>1024)throw Error('花笺文字或密码无效');const text=en.encode(message);if(text.length>Math.floor(rgba.length/4*3/8)-56)throw Error('头像容量不足');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await fleurKey(password,salt,'encrypt');const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,text)),packet=new Uint8Array(40+cipher.length);packet.set(en.encode('FLEUR001'));packet.set(salt,8);packet.set(iv,24);new DataView(packet.buffer).setUint32(36,cipher.length);packet.set(cipher,40);const out=new Uint8ClampedArray(rgba);for(let i=3;i<out.length;i+=4)if(out[i]!==255)throw Error('请先将图片转为不透明 PNG');for(let i=0;i<packet.length*8;i++){const p=Math.floor(i/3)*4+i%3;out[p]=(out[p]&254)|((packet[i>>3]>>(7-i%8))&1)}return out}
export async function decodeFleur(rgba,password){const h=fleurRead(rgba,40),magic=de.decode(h.subarray(0,8));if(magic==='FLEUR002')throw Error('授权花笺请使用花笺原工具解锁；设笺仅支持普通离线花笺');if(magic!=='FLEUR001')throw Error('不是普通花笺 PNG');const n=new DataView(h.buffer).getUint32(36);if(n<16||n>LIMIT*4+16||!password||password.length>1024)throw Error('花笺内容或密码无效');const cipher=fleurRead(rgba,40+n).subarray(40);let raw;try{raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:h.subarray(24,36)},await fleurKey(password,h.subarray(8,24),'decrypt'),cipher)}catch{throw Error('密码错误或图片已被修改')}const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);if(text.length>LIMIT)throw Error('花笺文本超过上限');return text}
