import {VERSION,MAX_TOTAL,bytes,jsonBytes,parseJSON,safeName,fileId,sha256,zipStore,makeArchive,verifyArchive,inspectPNG,requireCard,cardName,encodeFleur,decodeFleur,parseChatList,archiveReport} from './core.mjs';
const ctx=()=>globalThis.SillyTavern?.getContext?.()??null;
let personaMod=null,worldMod=null,scriptMod=null;
async function modules(){for(const [path,set] of [['/scripts/personas.js',x=>personaMod=x],['/scripts/world-info.js',x=>worldMod=x],['/script.js',x=>scriptMod=x]]){try{set(await import(path))}catch{}}}
const $=(s,r=document)=>r.querySelector(s), el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const copy=x=>JSON.parse(JSON.stringify(x??null)), isFav=c=>c.fav===true||c.fav==='true'||c.data?.extensions?.fav===true;
function context(){const c=ctx();if(!c?.getRequestHeaders)throw Error('酒馆尚未初始化，请稍后重试');return c}
async function req(path,body,form=false){const headers=context().getRequestHeaders({omitContentType:form});const r=await fetch(path,{method:'POST',headers,body:form?body:JSON.stringify(body??{}),cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error(path+' 返回 '+r.status);return r}
async function post(path,body){const r=await req(path,body);const v=await r.json();if(v?.error)throw Error(path+' 返回错误');return v}
async function rawFile(path,id){fileId(id);const r=await fetch(path+encodeURIComponent(id),{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('读取原始文件失败：'+id+'（'+r.status+'）');const a=new Uint8Array(await r.arrayBuffer());if(!a.length||a.length>MAX_TOTAL)throw Error('文件为空或过大：'+id);return a}
function pngMime(a){if(a[0]===137&&a[1]===80)return 'image/png';if(a[0]===255&&a[1]===216)return 'image/jpeg';if(String.fromCharCode(...a.subarray(0,4))==='RIFF')return 'image/webp';if(String.fromCharCode(...a.subarray(0,3))==='GIF')return 'image/gif';throw Error('头像并非可识别图片')}
function personaSettings(){const p=context().powerUserSettings??scriptMod?.power_user;if(!p?.personas||!p.persona_descriptions)throw Error('此酒馆版本未暴露 UU 人设数据');return p}
function rows(){const c=context();if(state.tab==='uu'){const p=personaSettings();return Object.entries(p.personas).filter(([id,name])=>typeof name==='string'&&id).map(([id,name])=>({id,name,type:'uu',desc:String(p.persona_descriptions[id]?.description??''),active:personaMod?.user_avatar===id,default:p.default_persona===id,avatar:'/User%20Avatars/'+encodeURIComponent(id)}))}return (c.characters??[]).filter(ch=>ch?.avatar&&ch.name&&!ch.avatar.includes('/')).map(ch=>({id:ch.avatar,name:ch.name,type:'char',desc:ch.description??ch.data?.description??'',favorite:isFav(ch),active:c.characters[c.characterId]?.avatar===ch.avatar,chatSize:Number(ch.chat_size)||0,tags:(c.tagMap?.[ch.avatar]??[]).map(t=>(c.tags??[]).find(x=>x.id===t)?.name).filter(Boolean),avatar:'/thumbnail?type=avatar&file='+encodeURIComponent(ch.avatar)}))}
let state={tab:'uu',search:'',filter:'all',sort:'name',sel:{uu:new Set(),char:new Set()},busy:false,archive:null,out:null,records:[],lastReport:null};let panel;
const Q=id=>$('#sj-'+id,panel);
function status(t,error=false){Q('status').textContent=t;Q('status').classList.toggle('sj-error',error)}
function setBusy(v){state.busy=v;panel.classList.toggle('sj-busy',v);for(const e of panel.querySelectorAll('button,input,select')){if(v){e.dataset.oldDisabled=String(e.disabled);e.disabled=true}else if('oldDisabled' in e.dataset){e.disabled=e.dataset.oldDisabled==='true';delete e.dataset.oldDisabled}}}
function filtered(){let list=rows();const q=state.search.trim().toLocaleLowerCase();if(q)list=list.filter(r=>(r.name+' '+r.desc+' '+(r.tags??[]).join(' ')).toLocaleLowerCase().includes(q));if(state.filter==='favorite')list=list.filter(r=>r.favorite);if(state.filter==='selected')list=list.filter(r=>state.sel[state.tab].has(r.id));if(state.filter==='inactive')list=list.filter(r=>!r.active&&!r.default);list.sort((a,b)=>state.sort==='chats'?(b.chatSize??0)-(a.chatSize??0)||a.name.localeCompare(b.name,'zh-CN'):a.name.localeCompare(b.name,'zh-CN'));return list}
function render(){if(!panel)return;try{const all=rows(),list=filtered(),sel=state.sel[state.tab];for(const id of sel)if(!all.some(r=>r.id===id))sel.delete(id);Q('tab-uu').classList.toggle('on',state.tab==='uu');Q('tab-char').classList.toggle('on',state.tab==='char');Q('favorite').hidden=state.tab==='uu';Q('chats-sort').hidden=state.tab==='uu';Q('count').textContent='已选 '+sel.size+' / '+all.length+' 项';Q('list').replaceChildren();if(!list.length)Q('list').append(el('div','sj-empty','没有符合条件的项目'));const counts=new Map();all.forEach(r=>counts.set(r.name,(counts.get(r.name)??0)+1));for(const r of list){const label=el('label','sj-row'),box=el('input');box.type='checkbox';box.checked=sel.has(r.id);box.disabled=state.busy;box.onchange=()=>{box.checked?sel.add(r.id):sel.delete(r.id);Q('count').textContent='已选 '+sel.size+' / '+all.length+' 项';Q('export').disabled=!sel.size||state.busy;if(state.filter==='selected')render()};const img=el('img','sj-avatar');img.src=r.avatar;img.loading='lazy';img.alt='';img.onerror=()=>{img.removeAttribute('src');img.classList.add('fallback')};const col=el('div','sj-info'),name=el('strong','',r.name);col.append(name);const sub=[r.active?'当前使用':null,r.default?'默认 UU':null,r.favorite?'收藏':null,counts.get(r.name)>1?'同名 '+counts.get(r.name):null,...(r.tags??[])].filter(Boolean);if(sub.length)col.append(el('small','',sub.join(' · ')));col.append(el('small','',r.desc?String(r.desc).replace(/\s+/g,' ').slice(0,110):r.id));label.append(box,img,col);Q('list').append(label)}
Q('export').disabled=state.busy||!sel.size;Q('out-format').querySelector('[value=raw]').hidden=state.tab==='uu';Q('out-format').querySelector('[value=txt]').hidden=state.tab==='char';if(state.tab==='uu'&&Q('out-format').value==='raw'||state.tab==='char'&&Q('out-format').value==='txt')Q('out-format').value='archive';formatUi()}catch(e){status(e.message,true)}}
function switchTab(tab){if(state.busy)return;state.tab=tab;Q('pw').value='';state.search='';state.filter='all';state.sort='name';Q('search').value='';Q('filter').value='all';Q('sort').value='name';render()}
function formatUi(){Q('pw-wrap').hidden=Q('out-format').value!=='fleur';Q('volume-wrap').hidden=Q('out-format').value!=='archive'}
function output(blob,name,auto=true){if(state.out)URL.revokeObjectURL(state.out);state.out=URL.createObjectURL(blob);const a=Q('download');a.href=state.out;a.download=name;a.textContent='下载 '+name;a.hidden=false;if(auto)a.click()}
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
const stem=(r,i)=>String(i+1).padStart(3,'0')+'_'+safeName(r.name);
function assertIdle(){const c=context();if(c.isGenerating===true||(typeof c.isGenerating==='function'&&c.isGenerating()===true))throw Error('请先停止生成并保存当前编辑');}
function setText(t){status(t)}
function selectedRows(){const s=state.sel[state.tab];return rows().filter(x=>s.has(x.id))}
async function readPersona(r){const p=personaSettings();if(!Object.hasOwn(p.personas,r.id))throw Error('UU 已不存在：'+r.name);const avatar=await rawFile('/User%20Avatars/',r.id);pngMime(avatar);return {avatar,record:{kind:'uu',format:'SHEJIAN-PERSONA-1',id:r.id,name:p.personas[r.id],descriptor:copy(p.persona_descriptions[r.id]??{}),default:p.default_persona===r.id}}}
async function readChar(r){fileId(r.id,'.png');const raw=await rawFile('/characters/',r.id);const card=requireCard(raw),full=await post('/api/characters/get',{avatar_url:r.id});if(!full?.name||cardName(card)!==full.name)throw Error('原始 PNG 与酒馆角色数据不一致：'+r.name);return {raw,card,full}}
function namesFromChat(text){try{const head=JSON.parse(text.split(/\r?\n/,1)[0]);const w=head.chat_metadata?.world_info;return typeof w==='string'&&w?[w]:[]}catch{return []}}
function worldNamesFor(r,full){const name=r.id.replace(/\.png$/i,'');const names=[full?.data?.extensions?.world,...(worldMod?.world_info?.charLore?.find(x=>x.name===name||x.name===r.id)?.extraBooks??[]),...(worldMod?.selected_world_info??[])];return names.filter(x=>typeof x==='string'&&x)}
function resolveWorldName(name){
  try{return fileId(name)}catch{
    if(typeof name!=='string'||/[\x00-\x1f]/.test(name)||name.split(/[\\/]/).some(x=>x.trim()==='..'||x.trim()==='.'))throw Error('世界书名称不安全');
    const names=worldMod?.world_names;
    if(!Array.isArray(names))throw Error('特殊字符世界书：酒馆未提供实际名称列表');
    const variants=new Set([name.replace(/[\\/]/g,''),name.replace(/[\\/]/g,'_'),name.replace(/\//g,'／').replace(/\\/g,'＼')]);
    const matches=[...new Set(names.filter(x=>variants.has(x)))].filter(x=>{try{fileId(x);return true}catch{return false}});
    if(matches.length!==1)throw Error('特殊字符世界书：无法唯一匹配酒馆中的实际文件名');
    return matches[0];
  }
}
async function getWorld(name){fileId(name);const raw=await post('/api/worldinfo/get',{name});if(!raw||typeof raw!=='object'||!raw.entries)throw Error('无法读取关联世界书：'+name);return raw}
async function chatList(id){
  fileId(id,'.png');
  // Never turn an error response into an empty list.
  return parseChatList(await post('/api/characters/chats',{avatar_url:id,simple:true}));
}
async function readChat(id,file,group=false){
  const data=await post('/api/chats/export',{avatar_url:id,file,exportfilename:file,format:'jsonl',is_group:group});
  if(typeof data?.result!=='string'||!data.result.trim())throw Error('聊天导出失败或内容为空：'+file);
  for(const line of data.result.split(/\r?\n/).filter(x=>x.trim())){const obj=JSON.parse(line);if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('聊天 JSONL 格式异常：'+file)}
  return data.result;
}
async function archiveSelection(list,{collectOnly=false,startIndex=0,total=list.length}={}){
  const entries=[],records=[],failures=[],requested=list.map(r=>({kind:r.type,id:r.id,name:r.name}));
  const notes=['原始 PNG 由酒馆原文件路径读取，未使用会清理私有字段的普通导出接口。','聊天 JSONL 通过原生导出接口读取；外部世界书为 JSON 快照。群组、标签及 UU 关联为恢复参考，未验证自动完整还原。','本包仅覆盖受支持的归档范围。必须保留原生全量备份；当前绝不删除任何原数据。'];
  let sum=0;
  // Reserve room for manifest, report and ZIP headers; do not let one huge chat break already collected items.
  const budget=MAX_TOTAL-8*1024*1024;
  function addMany(items){
    const prepared=items.map(x=>({path:x.path,data:bytes(x.data)}));
    const n=prepared.reduce((s,x)=>s+x.data.length,0);
    if(sum+n>budget||entries.length+prepared.length>9500)throw Error('本包达到容量上限，请对未完成角色分批重试');
    entries.push(...prepared);sum+=n;
    return prepared.map(x=>x.path);
  }
  function add(path,data){return addMany([{path,data}])[0]}
  for(let i=0;i<list.length;i++){
    const r=list[i],base=stem(r,i+startIndex),worlds=new Set();
    const mark=(stage,e)=>{failures.push({kind:r.type,id:r.id,name:r.name,stage,error:String(e?.message??e).slice(0,400)});};
    const attempt=async(stage,fn)=>{try{return await fn()}catch(e){mark(stage,e);return undefined}};
    const progress=msg=>setText('归档 '+(i+1+startIndex)+' / '+total+' · '+r.name+' · '+msg+'（问题 '+failures.length+'）');
    progress('读取原始资料');
    if(r.type==='uu'){
      const info=await attempt('UU 头像与人设',async()=>{
        const {avatar,record}=await readPersona(r);
        const [a,m]=addMany([{path:base+'/avatar/'+safeName(r.id),data:avatar},{path:base+'/persona.json',data:jsonBytes(record)}]);
        return {record,rec:{kind:'uu',name:record.name,id:r.id,avatar:a,meta:m,worlds:[]}};
      });
      if(!info)continue;
      const {rec,record}=info;records.push(rec);
      if(record.descriptor?.lorebook)worlds.add(record.descriptor.lorebook);
      for(const [j,w] of [...worlds].entries())await attempt('世界书 '+w,async()=>{const resolved=resolveWorldName(w),raw=await getWorld(resolved);if(resolved!==w)mark('世界书名称核对 '+w,Error('已保存候选实际世界书 '+resolved+'，请确认关联'));rec.worlds.push({name:w,...(resolved!==w?{resolvedName:resolved}:{}),path:add(base+'/worlds/'+(j+1)+'_'+safeName(w)+'.json',jsonBytes(raw))})});
      continue;
    }
    // Save the original card independently of the runtime metadata and chat endpoint.
    const original=await attempt('原始 PNG',async()=>{
      fileId(r.id,'.png');
      const raw=await rawFile('/characters/',r.id),card=requireCard(raw);
      const path=add(base+'/original/'+safeName(r.id),raw);
      return {card,rec:{kind:'char',name:cardName(card),id:r.id,card:path,chats:[],worlds:[],groups:[],chatStatus:'unconfirmed'}};
    });
    if(!original)continue;
    const {card,rec}=original;records.push(rec);
    await attempt('角色 JSON',async()=>{rec.meta=add(base+'/character.json',jsonBytes(card))});
    const full=await attempt('角色运行数据',async()=>{
      const data=await post('/api/characters/get',{avatar_url:r.id});
      if(!data?.name||data.name!==cardName(card)||(data.avatar&&data.avatar!==r.id))throw Error('原始 PNG 与酒馆角色数据不一致');
      rec.runtime=add(base+'/runtime.json',jsonBytes(data));return data;
    });
    progress('读取聊天清单');
    let chats;
    try{chats=await chatList(r.id)}catch(first){
      // Retry the same read-only endpoint once; a missing directory and other server errors can look identical.
      try{chats=await chatList(r.id)}catch(second){
        const noChatHint=full?.avatar===r.id&&full.chat_size===0&&full.date_last_chat===0;
        rec.chatStatus=noChatHint?'empty-unconfirmed':'unconfirmed';
        mark('聊天清单',Error((noChatHint?'服务端统计显示没有聊天，但清单接口未确认：':'无法确认聊天是否完整：')+(second?.message??first?.message??'未知错误')));
      }
    }
    if(chats!==undefined){
      rec.chatStatus=chats.length?'listed':'empty';
      rec.expectedChats=chats;
      for(const [j,f] of chats.entries()){
        progress('聊天 '+(j+1)+' / '+chats.length);
        await attempt('聊天 '+f,async()=>{const text=await readChat(r.id,f);for(const w of namesFromChat(text))worlds.add(w);rec.chats.push({name:f,path:add(base+'/chats/'+(j+1)+'_'+safeName(f),bytes(text))})});
      }
      if(rec.chats.length!==chats.length)rec.chatStatus='partial';
    }
    const embeddedWorld=card.data?.extensions?.world;if(typeof embeddedWorld==='string'&&embeddedWorld)worlds.add(embeddedWorld);
    await attempt('角色关联世界书清单',async()=>{if(!worldMod)throw Error('世界书模块未加载');for(const w of worldNamesFor(r,full))worlds.add(w)});
    await attempt('角色关系',async()=>{
      const c=context(),links=Object.entries(personaSettings().persona_descriptions).filter(([,d])=>Array.isArray(d?.connections)&&d.connections.some(k=>k?.id===r.id||k?.id===r.id.replace(/\.png$/i,'')||k?.id===full?.name));
      rec.relations=add(base+'/relations.json',jsonBytes({favorite:r.favorite,tags:(c.tags??[]).filter(t=>(c.tagMap?.[r.id]??[]).includes(t.id)),tagIds:c.tagMap?.[r.id]??[],personaConnections:links,extraCharLore:worldMod?.world_info?.charLore?.filter(x=>x.name===r.id||x.name===r.id.replace(/\.png$/i,''))??[]}));
    });
    await attempt('群组清单',async()=>{
      const groups=context().groups;if(!Array.isArray(groups))throw Error('群组清单不可用');
      for(const [j,g] of groups.filter(g=>g?.members?.includes(r.id)).entries()){
        const gm=await attempt('群组资料 '+(g.name??j+1),async()=>({meta:add(base+'/groups/'+(j+1)+'_group.json',jsonBytes(g)),chats:[]}));
        if(!gm)continue;rec.groups.push(gm);
        const ids=[...new Set([...(Array.isArray(g.chats)?g.chats:[]),g.chat_id].filter(x=>typeof x==='string'&&x))];
        for(const [k,id] of ids.entries())await attempt('群聊 '+id,async()=>{
          const f=fileId(id.endsWith('.jsonl')?id:id+'.jsonl','.jsonl'),text=await readChat(r.id,f,true);
          gm.chats.push({name:f,path:add(base+'/groups/'+(j+1)+'_chat_'+(k+1)+'.jsonl',bytes(text))});
          for(const w of namesFromChat(text))worlds.add(w);
        });
      }
    });
    for(const [j,w] of [...worlds].entries()){
      progress('世界书 '+(j+1)+' / '+worlds.size);
      await attempt('世界书 '+w,async()=>{const resolved=resolveWorldName(w),raw=await getWorld(resolved);if(resolved!==w)mark('世界书名称核对 '+w,Error('已保存候选实际世界书 '+resolved+'，请确认关联'));rec.worlds.push({name:w,...(resolved!==w?{resolvedName:resolved}:{}),path:add(base+'/worlds/'+(j+1)+'_'+safeName(w)+'.json',jsonBytes(raw))})});
    }
  }
  if(collectOnly)return {entries,records,failures,requested,notes};
  const report=archiveReport(requested,records,failures);
  const reportText=['设笺归档报告 v'+VERSION,report.status==='partial'?'部分归档 — 不可视为完整备份':'已完成支持范围内的归档 — 不代表完整恢复已验证','所选 '+requested.length+' 项；包含有效原始资料 '+records.length+' 项；完整 '+report.completeCount+' 项；待重试 '+report.retryCount+' 项','',...failures.map(f=>f.name+' ['+f.id+'] · '+f.stage+'：'+f.error),'','请保留原始数据及账号全量备份。重试生成独立 ZIP，不会合并或替换先前下载的文件。'].join('\n');
  entries.push({path:'归档报告.txt',data:bytes(reportText)});
  setText('已收集 '+records.length+' / '+list.length+' 项，正在进行 ZIP + SHA-256 二次校验…');
  return {blob:await makeArchive(entries,records,notes,report),report};
}
async function archiveVolumes(list,{target=100*1024*1024,onVolume}={}){
  const hard=MAX_TOTAL-8*1024*1024,soft=Math.min(hard,Math.max(1,target-1024*1024));
  const requested=list.map(r=>({kind:r.type,id:r.id,name:r.name})),allRecords=[],allFailures=[],volumes=[];
  const batch=stamp();let parts=[],size=0,fileCount=0;
  async function flush(last){
    if(!parts.length)return;
    const entries=parts.flatMap(p=>p.entries),records=parts.flatMap(p=>p.records),failures=parts.flatMap(p=>p.failures),reqs=parts.flatMap(p=>p.requested);
    const report=archiveReport(reqs,records,failures);
    report.volume={batch,index:volumes.length+1};
    const name='设笺-'+(report.status==='partial'?'部分归档-':'归档-')+batch+'-第'+String(report.volume.index).padStart(2,'0')+'卷.zip';
    entries.push({path:'归档报告.txt',data:bytes(reportText(report))});
    setText('正在校验第 '+report.volume.index+' 卷…');
    const blob=await makeArchive(entries,records,parts[0].notes,report);
    const info={name,index:report.volume.index,size:blob.size,requestedCount:reqs.length,savedCount:records.length,retryCount:report.retryCount};
    allRecords.push(...records);allFailures.push(...failures);volumes.push(info);
    parts=[];size=0;fileCount=0;
    await onVolume(blob,info,last,report);
  }
  for(let i=0;i<list.length;i++){
    const p=await archiveSelection([list[i]],{collectOnly:true,startIndex:i,total:list.length});
    const n=p.entries.reduce((s,e)=>s+bytes(e.data).length,0);
    if(parts.length&&(size+n>soft||fileCount+p.entries.length>9000))await flush(false);
    parts.push(p);size+=n;fileCount+=p.entries.length;
    if(size>=soft)await flush(i===list.length-1);
  }
  await flush(true);
  const report=archiveReport(requested,allRecords,allFailures);
  report.volumes=volumes;report.batch=batch;
  return report;
}
function reportText(report){
  return ['设笺归档报告 v'+VERSION,report.status==='partial'?'部分归档 — 不可视为完整备份':'已完成支持范围内的归档 — 不代表完整恢复已验证','所选 '+report.requested.length+' 项；包含有效原始资料 '+report.savedCount+' 项；完整 '+report.completeCount+' 项；待重试 '+report.retryCount+' 项',...(report.volume?['分卷批次 '+report.volume.batch+' · 第 '+report.volume.index+' 卷']:[]),...(report.volumes??[]).map(v=>v.name+' · '+(v.size/1048576).toFixed(1)+' MiB · '+v.savedCount+'/'+v.requestedCount+' 项已收录'),'',...report.failures.map(f=>f.name+' ['+f.id+'] · '+f.stage+'：'+f.error),'','请保留原始数据及账号全量备份，逐卷确认实际下载并验证。重试生成独立 ZIP，不会合并或替换先前下载的文件。'].join('\n');
}
async function imagePixels(a){const b=new Blob([a],{type:pngMime(a)}),im=await createImageBitmap(b,{colorSpaceConversion:'none',premultiplyAlpha:'none'});try{if(im.width*im.height>16000000)throw Error('图片超过 1600 万像素');const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);return {c,x,data:x.getImageData(0,0,c.width,c.height)}}finally{im.close()}}
async function fleurImage(a,text,pw){const im=await createImageBitmap(new Blob([a],{type:pngMime(a)}));const c=document.createElement('canvas');try{const needed=Math.ceil((new TextEncoder().encode(text).length+56)*8/3),factor=Math.max(1,Math.sqrt(needed/(im.width*im.height))*1.03);c.width=Math.ceil(im.width*factor);c.height=Math.ceil(im.height*factor);if(c.width*c.height>16000000)throw Error('花笺容量不足');const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#ffffff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);const image=x.getImageData(0,0,c.width,c.height);image.data.set(await encodeFleur(image.data,text,pw));x.putImageData(image,0,0);const b=await new Promise((res,rej)=>c.toBlob(v=>v?res(v):rej(Error('PNG 输出失败')),'image/png'));if(b.size>20*1024*1024)throw Error('花笺 PNG 超过20MB');const verified=await imagePixels(new Uint8Array(await b.arrayBuffer()));if(await decodeFleur(verified.data.data,pw)!==text)throw Error('花笺回读校验失败');return new Uint8Array(await b.arrayBuffer())}finally{im.close();c.width=c.height=1}}
async function exportSelected(){if(state.busy)return;const list=selectedRows();if(!list.length){status('先选择人设或角色');return}const format=Q('out-format').value,pw=Q('pw').value;if(format==='fleur'&&!pw){status('请输入花笺密码',true);return}try{assertIdle();setBusy(true);if(format==='archive'){await runArchive(list);return}const entries=[];let size=0;for(let i=0;i<list.length;i++){const r=list[i],name=stem(r,i);status('导出 '+(i+1)+' / '+list.length+'：'+r.name);let data,ext;if(r.type==='uu'){const {record,avatar}=await readPersona(r);if(format==='txt'){data=bytes(record.name+'\n\n'+(record.descriptor?.description??''));ext='txt'}else if(format==='fleur'){data=await fleurImage(avatar,JSON.stringify(record,null,2),pw);ext='png'}else{data=jsonBytes(record);ext='json'}}else{const {raw,card}=await readChar(r);if(format==='raw'){data=raw;ext='png'}else if(format==='fleur'){data=await fleurImage(raw,JSON.stringify({format:'SHEJIAN-CHAR-1',kind:'char',card},null,2),pw);ext='png'}else{data=jsonBytes(card);ext='json'}}size+=data.length;if(size>MAX_TOTAL)throw Error('超出300MB，请分批导出');entries.push({path:name+'.'+ext,data})}const b=entries.length===1?new Blob([entries[0].data],{type:entries[0].path.endsWith('.png')?'image/png':'application/octet-stream'}):zipStore(entries);output(b,entries.length===1?entries[0].path:'设笺导出-'+stamp()+'.zip');status('已生成 '+entries.length+' 项；原始数据未动。')}catch(e){status(e.message||String(e),true)}finally{Q('pw').value='';setBusy(false);render()}}
function showReport(report){
  state.lastReport=report;
  const box=Q('export-report'),list=Q('report-list');
  box.hidden=!report;if(!report)return;
  box.open=report.status==='partial';
  const emptyHints=new Set(report.failures.filter(f=>f.stage==='聊天清单'&&f.error.startsWith('服务端统计显示没有聊天')).map(f=>f.kind+'\0'+f.id)).size;Q('report-summary').textContent=(report.status==='partial'?'部分归档 · ':'归档报告 · ')+report.savedCount+'/'+report.requested.length+' 项已收录，'+report.retryCount+' 项待核对/重试'+(emptyHints?'（'+emptyHints+' 项无聊天迹象）':'');
  list.replaceChildren();
  if(report.failures.length)for(const f of report.failures){const row=el('div','sj-report-row');row.append(el('strong','',f.name+' · '+f.stage),el('small','',f.id+'：'+f.error));list.append(row)}
  else list.append(el('small','','所选项目的支持范围内资料均已读取；仍未验证完整恢复。'));
  if(report.volumes)for(const v of report.volumes){list.prepend(el('small','',v.name+' · '+(v.size/1048576).toFixed(1)+' MiB · '+v.savedCount+'/'+v.requestedCount+' 项'));}
  Q('retry').hidden=report.retryCount===0;
}
function downloadReport(){
  const r=state.lastReport;if(!r)return;
  const u=URL.createObjectURL(new Blob([reportText(r)],{type:'text/plain;charset=utf-8'}));
  const a=el('a');a.href=u;a.download='设笺-归档报告-'+stamp()+'.txt';panel.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
}
async function runArchive(list){
  const target=Number(Q('volume-size').value)*1024*1024;
  const report=await archiveVolumes(list,{target,onVolume:async(blob,info,last,partReport)=>{
    output(blob,info.name);
    showReport(partReport);
    status('第 '+info.index+' 卷已校验，'+(info.size/1048576).toFixed(1)+' MiB。'+(last?'请确认实际下载。':'请确认该卷已经下载，再继续下一卷。'),partReport.status==='partial');
    if(!last)await new Promise(resolve=>{
      const b=Q('volume-next');b.hidden=false;b.disabled=false;
      b.onclick=()=>{b.hidden=true;b.disabled=true;b.onclick=null;resolve()};
    });
  }});
  showReport(report);
  status((report.status==='partial'?'部分归档':'归档已生成')+'：共 '+report.volumes.length+' 卷，已收录 '+report.savedCount+'/'+report.requested.length+' 项，待重试 '+report.retryCount+' 项。请逐卷确认下载并验证，原始资料未动。',report.status==='partial');
}
async function retryArchive(){
  if(state.busy||!state.lastReport)return;
  const report=state.lastReport,ids=new Set(report.failures.map(f=>f.kind+'\0'+f.id)),kind=report.requested[0]?.kind;
  if(!kind)return;
  try{
    assertIdle();switchTab(kind);
    const list=rows().filter(r=>ids.has(r.type+'\0'+r.id));
    const missing=report.retryCount-list.length;
    if(!list.length){status('当前列表没有待重试的角色，请检查原始数据。',true);return}
    if(!confirm('重试当前可找到的 '+list.length+' 项'+(missing?'（另有 '+missing+' 项不在当前列表）':'')+'？将生成独立 ZIP；请保留之前的归档。'))return;
    setBusy(true);await runArchive(list);
    if(missing)status(Q('status').textContent+' 另有 '+missing+' 项未找到，请保留旧报告。',true);
  }catch(e){status(e.message||String(e),true)}finally{setBusy(false);render()}
}
function archiveDetails(a){Q('archive-list').replaceChildren();Q('archive-list').hidden=false;for(const r of a.manifest.records){const row=el('div','sj-archive-row'),t=el('div','sj-info');t.append(el('strong','',r.name??'未命名'),el('small','',(r.kind==='char'?'CHAR · '+(r.chats?.length??0)+' 份单聊'+(r.chatStatus==='empty-unconfirmed'?'（无聊天迹象，未确认）':r.chatStatus==='unconfirmed'||r.chatStatus==='partial'?'（聊天未完整）':''):'UU')+' · 测试恢复为新副本'));const b=el('button','sj-button','测试恢复');b.onclick=()=>testRestore(r,a);row.append(t,b);Q('archive-list').append(row)}}
async function verifyFile(f){if(!f)return;try{setBusy(true);state.archive=null;Q('archive-list').hidden=true;status('正在校验本地 ZIP…');const a=await verifyArchive(f);state.archive=a;archiveDetails(a);if(a.manifest.report)showReport(a.manifest.report);status((a.manifest.report?.status==='partial'?'部分归档：现有文件校验通过，但有缺失，不是完整备份。':'校验通过：')+a.manifest.records.length+' 项、'+a.manifest.files.length+' 个文件。此操作未写入酒馆。',a.manifest.report?.status==='partial')}catch(e){status(e.message,true)}finally{setBusy(false)}}
function validatePersona(obj){if(obj?.format!=='SHEJIAN-PERSONA-1'||obj.kind!=='uu'||typeof obj.name!=='string'||!obj.name.trim()||obj.name.length>200||!obj.descriptor||typeof obj.descriptor!=='object'||Array.isArray(obj.descriptor))throw Error('不是设笺 UU 人设格式');return obj}
async function importPersona(record,a){validatePersona(record);if(!personaMod?.getUserAvatars||!scriptMod?.saveSettings)throw Error('此酒馆版本的 UU 写入接口尚未验证');const p=personaSettings(),form=new FormData();form.append('avatar',new File([a],'avatar.png',{type:pngMime(a)}));const response=await req('/api/avatars/upload',form,true),result=await response.json(),id=fileId(result.path);if(Object.hasOwn(p.personas,id)||Object.hasOwn(p.persona_descriptions,id))throw Error('酒馆返回重复头像 ID，停止写入人设');if(['__proto__','constructor','prototype'].includes(id))throw Error('头像 ID 无效');const d=record.descriptor;const safe=Object.fromEntries(Object.entries(d).filter(([k])=>!['__proto__','constructor','prototype','connections'].includes(k)));p.personas[id]=record.name;p.persona_descriptions[id]=copy(safe);await scriptMod.saveSettings();const saved=await post('/api/settings/get',{}),serverSettings=typeof saved.settings==='string'?JSON.parse(saved.settings):saved.settings;const stored=serverSettings?.power_user;if(stored?.personas?.[id]!==record.name||JSON.stringify(stored.persona_descriptions?.[id])!==JSON.stringify(safe))throw Error('UU 可能已部分创建，但服务端保存未获确认；请检查列表后再操作（不要重复导入）');await personaMod.getUserAvatars(true);return '已新建 UU 副本，服务端人设回读一致；连接及默认状态未自动重绑，头像由酒馆原生上传接口处理。'}
async function importChar(a){const expected=requireCard(a),form=new FormData();form.append('avatar',new File([a],safeName(cardName(expected))+'.png',{type:'image/png'}));form.append('file_type','png');form.append('user_name',context().name1??'User');const existing=new Set((context().characters??[]).map(x=>x.avatar));const data=await (await req('/api/characters/import',form,true)).json();if(!data?.file_name||data.error)throw Error('酒馆未返回成功的导入结果');const id=fileId(data.file_name.endsWith('.png')?data.file_name:data.file_name+'.png','.png');if(existing.has(id))throw Error('返回了已有角色 ID，请停止操作并检查酒馆版本');const loaded=await rawFile('/characters/',id),got=requireCard(loaded);if(cardName(got)!==cardName(expected))throw Error('角色名称回读不一致；请检查新建副本');await context().getCharacters?.();const equal=await sha256(a)===await sha256(loaded);const fields=['name','description','personality','scenario','first_mes','mes_example','alternate_greetings','character_book','creator_notes'];const mismatch=fields.filter(k=>JSON.stringify(expected.data?.[k]??expected[k]??null)!==JSON.stringify(got.data?.[k]??got[k]??null));return '已创建角色副本 '+id+'；'+(equal?'PNG 字节一致':'酒馆原生导入改写了 PNG，原始文件仍在归档中')+'。'+(mismatch.length?'字段差异：'+mismatch.join('、')+'。':'主要角色字段回读一致。')+'聊天、标签、世界书尚未自动恢复。'}
async function testRestore(r,a){if(state.busy||!confirm('仅恢复「'+r.name+'」为一个新副本，测试酒馆导入接口。不覆盖、删除或恢复原聊天。继续？'))return;try{assertIdle();setBusy(true);status('正在测试恢复…');let result;if(r.kind==='char')result=await importChar(a.map.get(r.card));else if(r.kind==='uu')result=await importPersona(parseJSON(a.map.get(r.meta)),a.map.get(r.avatar));else throw Error('不支持的归档条目');status(result)}catch(e){status('恢复未确认成功：'+e.message,true)}finally{setBusy(false);render()}}
async function importFleurFile(f){if(!f)return;Q('decoded-box').hidden=true;Q('restore-fleur').hidden=true;Q('restore-fleur').onclick=null;Q('decoded').value='';const pw=Q('import-pw').value;if(!pw){status('先输入花笺密码',true);return}try{setBusy(true);const a=new Uint8Array(await f.arrayBuffer());if(a.length>20*1024*1024)throw Error('花笺文件超过20MB');inspectPNG(a);const im=await imagePixels(a),text=await decodeFleur(im.data.data,pw);Q('decoded').value=text;Q('decoded-box').hidden=false;let obj;try{obj=JSON.parse(text)}catch{};Q('restore-fleur').hidden=!(obj?.format==='SHEJIAN-PERSONA-1');Q('restore-fleur').onclick=async()=>{if(!confirm('将花笺中的 UU 新建为独立人设？原来的 UU 不会被修改。'))return;try{setBusy(true);status(await importPersona(obj,a))}catch(e){status(e.message,true)}finally{setBusy(false);render()}};status('花笺内容验证成功，可复制文字。设笺 UU 格式可新建副本。')}catch(e){status(e.message,true)}finally{Q('import-pw').value='';setBusy(false)}}
async function fullBackup(){if(state.busy||!confirm('下载酒馆原生账号全量备份？可能包含私密聊天、配置或 API 密钥等敏感数据，请仅保存在自己的设备。'))return;try{assertIdle();setBusy(true);status('正在向酒馆请求原生全量备份…');const me=await fetch('/api/users/me',{credentials:'same-origin',cache:'no-store'});if(!me.ok)throw Error('无法读取当前账号');const {handle}=await me.json();if(typeof handle!=='string'||!handle)throw Error('当前账号不明');const r=await req('/api/users/backup',{handle});const b=await r.blob();const h=new Uint8Array(await b.slice(0,4).arrayBuffer());if(h[0]!==80||h[1]!==75||!b.size)throw Error('返回内容并非 ZIP');output(b,'酒馆原生全量备份-'+stamp()+'.zip');status('原生备份已生成：'+Math.round(b.size/1024/1024*100)/100+' MB。请自行检查已下载的 ZIP；不会自动删除任何内容。')}catch(e){status('全量备份失败：'+e.message,true)}finally{setBusy(false);render()}}
const UPDATE_REPO='https://github.com/eveliayonnu/Extension-Persona-Manager';
const LOCAL_FOLDER=decodeURIComponent(new URL('.',import.meta.url).pathname.split('/').filter(Boolean).at(-1)??'');
function trustedRemote(url){
  if(typeof url!=='string')return false;
  const normalized=url.trim().replace(/\.git\/?$/i,'').replace(/\/$/,'').toLowerCase();
  return normalized===UPDATE_REPO.toLowerCase()||normalized==='git@github.com:eveliayonnu/extension-persona-manager';
}
async function nativeUpdateRequest(path,target,timeout=20000){
  const headers=context().getRequestHeaders();
  const r=await fetch(path,{method:'POST',headers,credentials:'same-origin',cache:'no-store',body:JSON.stringify(target),signal:AbortSignal.timeout(timeout)});
  if(!r.ok)throw Error('酒馆更新接口返回 '+r.status);
  const result=await r.json();if(!result||result.error)throw Error('酒馆未确认更新结果');
  return result;
}
async function updateTarget(){
  fileId(LOCAL_FOLDER);
  const res=await fetch('/api/extensions/discover',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('酒馆扩展识别接口不可用');
  const rows=await res.json();
  if(!Array.isArray(rows))throw Error('酒馆扩展列表格式异常');
  const matches=rows.filter(x=>x?.name==='third-party/'+LOCAL_FOLDER&&['local','global'].includes(x.type));
  if(matches.length!==1)throw Error('无法唯一识别此插件的安装目录；请使用酒馆自己的扩展管理更新');
  return {extensionName:matches[0].name.replace('third-party',''),global:matches[0].type==='global'};
}
async function getUpdateInfo(){
  const target=await updateTarget(),info=await nativeUpdateRequest('/api/extensions/version',target);
  if(!trustedRemote(info?.remoteUrl)||typeof info.isUpToDate!=='boolean')throw Error('当前安装不是已确认的设笺 Git 仓库，或 Git 远端不可用。请检查酒馆扩展管理。');
  let remote=null;
  const branch=String(info.currentBranchName??'');
  if(branch&&branch.length<150&&!branch.includes('..')&&/^[\w./-]+$/.test(branch)){
    try{
      const u='https://raw.githubusercontent.com/eveliayonnu/Extension-Persona-Manager/'+encodeURIComponent(branch)+'/manifest.json';
      const r=await fetch(u,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000)});
      if(r.ok){const m=await r.json();if(/^\d+\.\d+\.\d+$/.test(m?.version))remote=m}
    }catch{}
  }
  return {target,info,remote};
}
async function updates(quiet=false){
  if(state.busy)return;
  if(!quiet){setBusy(true);status('正在向酒馆检查设笺的 Git 更新…')}
  try{
    const {target,info,remote}=await getUpdateInfo();
    if(quiet){if(!info.isUpToDate&&panel&&!state.busy)Q('update').textContent='发现更新'+(remote?' v'+remote.version:'');return}
    if(info.isUpToDate){status('当前 v'+VERSION+'，Git 仓库已是最新。');return}
    const notes=Array.isArray(remote?.update_notes)?remote.update_notes.filter(x=>typeof x==='string').slice(0,12).join('\n'):'';
    const question='当前 v'+VERSION+'\n发现 Git 更新'+(remote?' v'+remote.version:'（远端版本号暂不可读）')+'\n'+(notes||'更新说明请查看仓库。')+'\n\n通过酒馆原生接口更新设笺？不会删除角色、归档或配置，完成后需刷新页面。';
    if(!confirm(question)){status('已取消更新。');return}
    assertIdle();
    // Recheck the actual remote before permitting any write.
    const checked=await nativeUpdateRequest('/api/extensions/version',target);
    if(!trustedRemote(checked?.remoteUrl)||typeof checked.isUpToDate!=='boolean')throw Error('更新源已变化，请重新检查');
    if(checked.isUpToDate){status('Git 仓库已是最新，请刷新页面。');return}
    const result=await nativeUpdateRequest('/api/extensions/update',target,90000);
    if(typeof result?.isUpToDate!=='boolean'&&!result?.shortCommitHash)throw Error('酒馆未确认更新结果，请在扩展管理检查');
    status('酒馆已返回更新成功。请刷新页面应用更新。');
    if(confirm('设笺更新成功，现在刷新页面吗？'))location.reload();
  }catch(e){if(!quiet)status('检测/更新失败：'+e.message+'。如果是 ZIP 安装，请使用仓库链接通过酒馆扩展管理安装一次；不需要删除角色。',true)}
  finally{if(!quiet){setBusy(false);render()}}
}
let autoChecked=false;
function autoCheckUpdate(){
  if(autoChecked)return;autoChecked=true;
  try{const key='sj-persona-update-check',last=Number(localStorage.getItem(key)||0);if(Date.now()-last<6*3600000)return;localStorage.setItem(key,String(Date.now()))}catch{}
  void updates(true);
}
// Isolate the dialog from SillyTavern and third-party theme selectors.
const PANEL_CSS = `#sj-panel[hidden],#sj-panel [hidden]{display:none!important}#sj-panel:not([open]){display:none!important}
:host{all:initial;color-scheme:light}
#sj-panel{
 position:fixed;z-index:2147483000;inset:0;margin:auto;
 width:calc(100% - 16px);max-width:660px;
 height:calc(100vh - 16px);height:calc(100dvh - 16px);max-height:none;
 min-height:0;min-width:0;box-sizing:border-box;
 background:#fff;color:#262827;border:1px solid #e5e5df;border-radius:17px;
 box-shadow:0 12px 60px #0004;padding:14px;
 display:flex;flex-direction:column;gap:9px;overflow:hidden;
 overscroll-behavior:contain;font:14px/1.45 system-ui,-apple-system,"PingFang SC","Microsoft Yahei",sans-serif;
 text-align:left;visibility:visible;opacity:1;direction:ltr;
}
#sj-panel::backdrop{background:rgba(20,27,20,.36)}
#sj-panel .sj-head,#sj-panel .sj-nav,#sj-panel .sj-foot{flex:0 0 auto;min-width:0}
#sj-panel .sj-body{display:flex;flex-direction:column;gap:9px;flex:1 1 0;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:1px 1px 8px}
#sj-panel .sj-body>*{flex-shrink:0;min-width:0}
#sj-panel button,#sj-panel select{touch-action:manipulation}
#sj-panel *{box-sizing:border-box}#sj-panel h2{margin:0;font-size:21px;letter-spacing:.5px;color:#262827}#sj-panel h2 span{font-size:13px;color:#8b8d87;font-weight:500}#sj-panel small{display:block;color:#777c76;font-size:11px;font-weight:400}#sj-panel button,#sj-panel input,#sj-panel select,#sj-panel textarea{font:inherit;color:#262827;background:#fafaf8;border:1px solid #e6e8e1;border-radius:8px;padding:8px;min-width:0;text-shadow:none;box-shadow:none}#sj-panel button{cursor:pointer;min-height:34px}#sj-panel button:disabled{opacity:.45;cursor:not-allowed}#sj-panel .sj-head{display:flex;justify-content:space-between;align-items:center}#sj-panel .sj-close{font-size:22px;padding:1px 12px;background:#f7f7f4;border:0}#sj-panel .sj-nav{display:grid;grid-template-columns:1fr 1fr;gap:7px}#sj-panel .sj-nav button.on,#sj-panel .sj-primary{background:#52634f;border-color:#52634f;color:#fff;font-weight:600}#sj-panel .sj-search{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:5px}#sj-panel .sj-select{display:flex;gap:5px;align-items:center;flex-wrap:wrap}#sj-panel .sj-select button{font-size:11px;padding:6px}#sj-panel .sj-select span{margin-left:auto;font-size:12px;color:#71796d}#sj-panel .sj-list{flex:0 0 auto;min-height:125px;max-height:40vh;max-height:40dvh;overflow:auto;overscroll-behavior:contain;border:1px solid #eee;border-radius:10px;padding:0 8px;background:#fff}#sj-panel .sj-row{display:flex;gap:10px;align-items:center;min-height:65px;border-bottom:1px solid #f0f0eb;padding:8px 2px;cursor:pointer}#sj-panel .sj-row:last-child{border:0}#sj-panel .sj-row input[type=checkbox]{width:19px;height:19px;flex:none;accent-color:#52634f;margin:0}#sj-panel .sj-avatar{width:44px;height:44px;border-radius:50%;object-fit:cover;flex:none;background:#e9ede7}#sj-panel .sj-info{flex:1;min-width:0}#sj-panel .sj-info strong,#sj-panel .sj-info small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#sj-panel .sj-info strong{font-size:14px;color:#2b2d2b}#sj-panel .sj-empty{text-align:center;padding:30px;color:#888}#sj-panel .sj-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px}#sj-panel .sj-field{display:grid;gap:4px;font-size:12px;min-width:0}#sj-panel .sj-actions .sj-field{grid-column:1/-1}#sj-panel .sj-disabled{color:#8d8d85;background:#f4f4f1}#sj-panel .sj-more{border-top:1px solid #eee;padding-top:8px}#sj-panel .sj-more summary{cursor:pointer;color:#52634f;font-weight:600;font-size:12px}#sj-panel .sj-more[open]>*:not(summary){margin-top:8px}#sj-panel .sj-more>button,#sj-panel .sj-more textarea{width:100%}#sj-panel .sj-archive-row{padding:8px;display:flex;gap:8px;align-items:center;border:1px solid #eee;border-radius:8px;margin:4px 0}#sj-panel .sj-foot{display:grid;grid-template-columns:1fr 1fr;gap:5px}#sj-panel .sj-foot button{font-size:12px;padding:5px}#sj-panel #sj-status,#sj-panel #sj-download,#sj-panel #sj-volume-next{grid-column:1/-1;overflow-wrap:anywhere;font-size:12px}#sj-panel #sj-status{max-height:100px;overflow:auto;color:#52634f}#sj-panel #sj-status.sj-error{color:#965044}#sj-panel #sj-download{color:#52634f;font-weight:650;text-decoration:underline}#sj-panel.sj-busy{cursor:progress}#sj-report-list{max-height:180px;overflow:auto;overscroll-behavior:contain}#sj-panel .sj-report-row{padding:7px 0;border-bottom:1px solid #eee;overflow-wrap:anywhere}#sj-report-summary{overflow-wrap:anywhere}@media(max-width:550px){#sj-panel{width:calc(100% - 14px);height:calc(100vh - 16px);height:calc(100dvh - 16px);padding:10px;border-radius:13px;gap:7px}#sj-panel .sj-body{gap:7px}#sj-panel .sj-list{min-height:110px;max-height:36vh;max-height:36dvh}#sj-panel .sj-search{grid-template-columns:minmax(0,1fr) 71px 70px}#sj-panel .sj-search select{padding:5px}#sj-panel .sj-avatar{width:39px;height:39px}#sj-panel .sj-row{min-height:57px}#sj-panel .sj-select{gap:3px}}

@media(max-height:400px){#sj-panel{padding:6px;gap:4px}#sj-panel .sj-head small{display:none}#sj-panel #sj-status{max-height:45px}#sj-panel .sj-body{gap:5px}#sj-panel .sj-list{min-height:85px}}
`;
function closePanel(){if(state.busy||!panel)return;if(typeof panel.close==='function'&&panel.open)panel.close();else panel.removeAttribute('open')}
function showPanel(){if(panel.open||panel.hasAttribute('open'))return;try{if(typeof panel.showModal==='function'){panel.showModal();return}}catch(e){console.warn('[设笺] dialog fallback',e)}panel.setAttribute('open','')}
function build(){const host=document.createElement('div');host.id='sj-persona-host';host.style.setProperty('position','fixed','important');host.style.setProperty('inset','0','important');host.style.setProperty('width','0','important');host.style.setProperty('height','0','important');host.style.setProperty('overflow','visible','important');host.style.setProperty('z-index','2147483000','important');host.style.setProperty('display','block','important');const root=host.attachShadow({mode:'open'});const style=document.createElement('style');style.textContent=PANEL_CSS;root.append(style);panel=el('dialog','sj-panel');panel.id='sj-panel';panel.setAttribute('aria-label','设笺 Persona');panel.addEventListener('cancel',e=>{e.preventDefault();closePanel()});panel.innerHTML='<header class="sj-head"><div><h2>设笺 <span>Persona</span></h2><small>v'+VERSION+' · 安全测试版</small></div><button id="sj-close" class="sj-close" aria-label="关闭" autofocus>×</button></header><div class="sj-nav"><button id="sj-tab-uu">UU 人设</button><button id="sj-tab-char">CHAR 角色</button></div><div class="sj-body"><div class="sj-search"><input id="sj-search" type="search" placeholder="搜索名称、描述或标签"><select id="sj-filter" aria-label="筛选"><option value="all">全部</option><option id="sj-favorite" value="favorite">收藏</option><option value="inactive">非当前</option><option value="selected">已选择</option></select><select id="sj-sort" aria-label="排序"><option value="name">名称</option><option id="sj-chats-sort" value="chats">聊天量</option></select></div><div class="sj-select"><button id="sj-all">全选结果</button><button id="sj-invert">反选结果</button><button id="sj-none">清空</button><span id="sj-count">已选 0 项</span></div><div id="sj-list" class="sj-list"></div><div class="sj-actions"><label class="sj-field">导出方式<select id="sj-out-format"><option value="archive">完整归档测试 ZIP</option><option value="raw">原始 PNG 角色卡</option><option value="json">JSON</option><option value="txt">UU TXT</option><option value="fleur">花笺加密 PNG</option></select></label><label class="sj-field" id="sj-volume-wrap">分卷大小（自动）<select id="sj-volume-size"><option value="50">50 MiB</option><option value="100" selected>100 MiB（推荐）</option><option value="200">200 MiB</option></select></label><label id="sj-pw-wrap" class="sj-field" hidden>花笺密码<input id="sj-pw" type="password" autocomplete="new-password" placeholder="仅本次使用"></label><button id="sj-export" class="sj-primary">导出选中</button><button disabled class="sj-disabled" title="完整恢复尚未验证">批量删除 · 未开放</button></div><details class="sj-more" id="sj-export-report" hidden><summary id="sj-report-summary">归档报告</summary><div id="sj-report-list"></div><button id="sj-report-save">单独下载归档报告 TXT</button><button id="sj-retry" hidden>重试未完成项（新 ZIP）</button><small>请保留之前的归档，重试不会合并或删除原数据。</small></details><details class="sj-more"><summary>验证备份与恢复测试</summary><button id="sj-verify">验证设笺归档 ZIP</button><input type="file" id="sj-zip" accept=".zip" hidden><div id="sj-archive-list" hidden></div><label class="sj-field">读取普通花笺 PNG 密码<input type="password" id="sj-import-pw" autocomplete="off"></label><button id="sj-import-fleur">选择花笺 PNG 解码</button><input type="file" id="sj-fleur-file" accept=".png" hidden><div id="sj-decoded-box" hidden><textarea readonly id="sj-decoded" rows="4"></textarea><button id="sj-restore-fleur" hidden>新建 UU 副本</button></div><button id="sj-full">酒馆原生全量备份</button><small>原版卡及聊天是珍贵资料。当前仅测试备份、校验与创建副本，不开放删除。</small></details></div><footer class="sj-foot"><button id="sj-refresh">刷新列表</button><button id="sj-update">检测更新</button><a id="sj-download" hidden></a><button id="sj-volume-next" hidden>已下载本卷，继续</button><div id="sj-status" role="status" aria-live="polite"></div></footer>';root.append(panel);document.body.append(host);
Q('close').onclick=closePanel;Q('tab-uu').onclick=()=>switchTab('uu');Q('tab-char').onclick=()=>switchTab('char');Q('search').oninput=e=>{state.search=e.target.value;render()};Q('filter').onchange=e=>{state.filter=e.target.value;render()};Q('sort').onchange=e=>{state.sort=e.target.value;render()};Q('all').onclick=()=>{filtered().forEach(r=>state.sel[state.tab].add(r.id));render()};Q('invert').onclick=()=>{for(const r of filtered()){const s=state.sel[state.tab];s.has(r.id)?s.delete(r.id):s.add(r.id)}render()};Q('none').onclick=()=>{state.sel[state.tab].clear();render()};Q('out-format').onchange=formatUi;Q('export').onclick=exportSelected;Q('retry').onclick=retryArchive;Q('report-save').onclick=downloadReport;Q('refresh').onclick=()=>{render();status('已刷新')};Q('verify').onclick=()=>Q('zip').click();Q('zip').onchange=e=>{const f=e.target.files[0];e.target.value='';verifyFile(f)};Q('import-fleur').onclick=()=>Q('fleur-file').click();Q('fleur-file').onchange=e=>{const f=e.target.files[0];e.target.value='';importFleurFile(f)};Q('full').onclick=fullBackup;Q('update').onclick=()=>updates(false);}
async function open(tab){if(state.busy)return;if(!panel)build();showPanel();status('安全测试版：只导出与测试恢复，不删除任何角色。');switchTab(tab);await modules();if(panel.hasAttribute('open')&&!state.busy){render();autoCheckUpdate()}}
function addEntry(container,id,tab,before=false){if(!container||document.getElementById(id))return;const b=el('button','sj-entry menu_button','设笺');b.id=id;b.type='button';b.title='设笺 · 批量管理 '+(tab==='uu'?'UU':'CHAR');b.onclick=()=>open(tab);before?container.before(b):container.append(b)}
function mount(){addEntry($('#personas_backup')?.parentElement??$('#PersonaManagement'),'sj-entry-uu','uu');addEntry($('#rm_buttons_container')??$('#rm_button_bar'),'sj-entry-char','char');addEntry($('#extensionsMenu'),'sj-entry-menu','uu');if(!document.getElementById('sj-entry-uu')&&!document.getElementById('sj-entry-char')&&!document.getElementById('sj-entry-menu')&&!document.getElementById('sj-fallback')){const b=el('button','sj-fallback','设笺');b.id='sj-fallback';b.onclick=()=>open('uu');document.body.append(b)}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();const observer=new MutationObserver(()=>{if(!$('#sj-entry-uu')||!$('#sj-entry-char')||!$('#sj-entry-menu'))mount()});observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),60000);
