// Passwords stay in memory for this tab; they are never stored in browser storage.
let cloudSession=null, cloudTimer=null, cloudRunning=false, cloudDirty=false, cloudBlocked=false;
const cloudBar=document.createElement('section');
cloudBar.className='cloud-bar';
cloudBar.innerHTML='<div><b>☁ 云存档</b> <span id="cloudStatus" role="status">当前进度仅保存在此浏览器</span></div><div><button class="alt" onclick="cloudMenu()">选择存档 / 新游戏</button> <button onclick="cloudSaveNow()">保存进度</button> <button class="alt" onclick="cloudLock()">锁定</button></div>';
document.querySelector('main').prepend(cloudBar);
const cloudStyle=document.createElement('style');cloudStyle.textContent='[hidden]{display:none!important}.cloud-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#e4e8ff;border:1px solid #c4c9ee;padding:9px 14px;border-radius:12px;margin-bottom:12px}.cloud-bar button{padding:7px 12px}.cloud-bar span{font-size:14px;color:#364866}.cloud-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:1px solid #dce1ed}.cloud-row small{display:block;margin-top:4px}.cloud-row button{white-space:nowrap}.cloud-help{line-height:1.7}';document.head.append(cloudStyle);
function cloudStatus(message){document.querySelector('#cloudStatus').textContent=message}
async function cloudAPI(path,body){let response=await fetch('/api'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(45000)});let result=await response.json();if(!response.ok){let e=Error(result.error||'云存档暂不可用');e.status=response.status;throw e}return result}
const localPersist=persist;
persist=function(){localPersist();if(cloudSession)localStorage.removeItem(KEY);cloudDirty=true;if(cloudSession&&!cloudBlocked){cloudStatus(cloudSession.name+' · 等待保存…');clearTimeout(cloudTimer);cloudTimer=setTimeout(()=>cloudFlush(),1200)}};
async function cloudFlush(){
 if(!cloudSession||cloudBlocked||cloudRunning||!cloudDirty)return;
 cloudRunning=true;cloudDirty=false;let session=cloudSession,snapshot=JSON.stringify(state);
 cloudStatus(session.name+' · 保存中…');
 try{let result=await cloudAPI('/saves/'+session.id+'/write',{password:session.password,revision:session.revision,state:JSON.parse(snapshot)});
  if(cloudSession!==session)return;session.revision=result.revision;
  cloudStatus(session.name+' · 已保存 '+new Date(result.updated*1000).toLocaleTimeString('zh-CN'));
 }catch(e){if(cloudSession!==session)return;cloudDirty=true;cloudBlocked=e.status===409||e.status===403;cloudStatus(e.message);toast(e.message)}
 finally{cloudRunning=false;if(cloudDirty&&!cloudBlocked&&cloudSession===session)cloudTimer=setTimeout(()=>cloudFlush(),5000)}
}
async function cloudSaveNow(){if(!cloudSession)return cloudCreateForm();if(cloudBlocked)return toast('存档已锁定或出现版本冲突，请先导出本地备份，再重新选择云存档');cloudDirty=true;await cloudFlush()}
async function cloudMenu(){
 open('云存档 · 从这里继续游戏',`<p class="cloud-help">新电脑可以开始新游戏，也可以选择已有存档并输入密码继续。知道密码的人才能读取和覆盖存档。存档名称会显示在列表中，请勿填写隐私信息。</p><div class="actions"><button type="button" onclick="cloudNewGame()">开始新游戏</button><button type="button" onclick="cloudCreateForm()">将当前进度另存为云存档</button><button type="button" class="alt" onclick="backup()">导出当前进度</button></div><div id="cloudList">正在读取云存档…</div>`,()=>{});
 document.querySelector('#form button:not([type])').hidden=true;
 try{let {saves}=await cloudAPI('/saves');let el=document.querySelector('#cloudList');if(!el)return;
  el.innerHTML=saves.length?saves.map(s=>`<div class="cloud-row"><div><b>${esc(s.name)}</b><small>${new Date(s.updated*1000).toLocaleString('zh-CN')} · 密码保护</small></div><button type="button" onclick="cloudOpenForm('${s.id}')">输入密码继续</button></div>`).join(''):'<p>还没有云存档。开始游戏后点“保存进度”即可创建。</p>';
 }catch(e){let el=document.querySelector('#cloudList');if(el)el.textContent=e.message}
}
function cloudCreateForm(){
 open('保存当前对局到云端',`<label>存档名称<input name="name" required maxlength="60" placeholder="例如：周末家庭局"></label><label>存档密码（至少 8 个字符）<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="new-password"></label><label>再次输入密码<input name="repeat" type="password" required minlength="8" maxlength="128" autocomplete="new-password"></label><p class="muted">以后换电脑，选中这个存档并输入密码即可继续。密码遗失无法找回；请自行妥善保存。</p>`,async d=>{
  if(d.get('password')!==d.get('repeat'))return document.querySelector('#error').textContent='两次输入的密码不一致';
  if(cloudRunning)return toast('正在保存，请稍后');
  let button=document.querySelector('#form button:not([type])');button.disabled=true;
  try{let password=d.get('password'),data=await cloudAPI('/saves',{name:d.get('name'),password,state});clearTimeout(cloudTimer);cloudSession={...data,password};localStorage.removeItem(KEY);cloudDirty=false;cloudBlocked=false;document.querySelector('#modal').close();cloudStatus(data.name+' · 已保存，后续操作自动同步');toast('云存档已创建')}
  catch(e){if(document.querySelector('#error'))document.querySelector('#error').textContent=e.message}
  finally{button.disabled=false}
 });document.querySelector('#form button:not([type])').textContent='创建密码存档';
}
function cloudOpenForm(id){
 open('输入存档密码',`<label>密码<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="current-password" autofocus></label><p class="muted">加载会替换当前浏览器的游戏。需要保留当前对局，请先关闭此窗口并导出备份或另存为云存档。</p>`,async d=>{
  if(cloudRunning)return toast('当前存档正在保存，请稍后重试');
  let button=document.querySelector('#form button:not([type])');button.disabled=true;
  try{let password=d.get('password'),data=await cloudAPI('/saves/'+id+'/open',{password});let checked=validate(data.state);
   clearTimeout(cloudTimer);cloudSession={id:data.id,name:data.name,password,revision:data.revision};cloudBlocked=false;cloudDirty=false;
   stopNaturalVoice();state=checked;localPersist();localStorage.removeItem(KEY);document.querySelector('#modal').close();cloudStatus(data.name+' · 已加载，后续操作自动保存');toast('已恢复云存档');
  }catch(e){if(document.querySelector('#error'))document.querySelector('#error').textContent=e.message}
  finally{button.disabled=false}
 });document.querySelector('#form button:not([type])').textContent='解锁并继续游戏';
}
function cloudNewGame(){
 if(cloudRunning)return toast('正在保存，请稍后');
 if((cloudDirty||!cloudSession)&&state.players.length&&!confirm('开始新游戏会清除当前浏览器里的进度，请确认已保存或导出备份。继续？'))return;
 clearTimeout(cloudTimer);cloudSession=null;cloudBlocked=false;cloudDirty=false;stopNaturalVoice();state={version:1,players:[],active:null,history:[],logs:[]};localPersist();cloudStatus('新游戏 · 点击保存进度设置云存档密码');document.querySelector('#modal').close();setup();
}
async function cloudLock(){
 if(!cloudSession)return toast('当前尚未解锁云存档');
 if(cloudRunning)return toast('正在保存，请稍后');
 if(cloudDirty){await cloudFlush();if(cloudDirty)return toast('保存未完成，请先保存或导出备份，避免丢失进度')}
 clearTimeout(cloudTimer);cloudSession=null;cloudBlocked=false;cloudDirty=false;stopNaturalVoice();state={version:1,players:[],active:null,history:[],logs:[]};localPersist();cloudStatus('已锁定，输入密码才能重新加载');cloudMenu();
}
window.addEventListener('beforeunload',e=>{if(cloudSession&&(cloudDirty||cloudRunning)){e.preventDefault();e.returnValue='云存档尚未保存'}});
// A closed tab does not leave a password-protected game readable from localStorage.
// Use a private tab for shared computers; transient browser state is cleared on lock.
if(!sessionStorage.getItem('cashflow-welcome')){sessionStorage.setItem('cashflow-welcome','1');cloudMenu()}
