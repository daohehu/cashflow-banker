const NARUTO_SOURCE_ROOT='https://sounds.spriters-resource.com/playstation_3/narutoshippudenultimateninjastorm2/';
const NARUTO_SOURCES={
  '13':[
    ['肉弾戦車 · 官方回顾','https://naruto-official.com/news/01_1327'],
    ['肉弾戦車 · 动画片段','https://jut.su/technique/myasnoy-tank.html'],
    ['丁次 · 游戏日语语音包',NARUTO_SOURCE_ROOT+'asset/491093/']
  ],
  '56':[['だってばよ · 切片出处','https://www.myinstants.com/en/instant/dattebayo-naruto-6237/'],['鸣人 · 游戏日语语音包',NARUTO_SOURCE_ROOT+'asset/489753/']],
  '61':[
    ['天照 · 动画出处','https://naruto-official.com/anime/naruto2/list/01_581'],
    ['天照 · 切片出处','https://www.myinstants.com/en/instant/amaterasu/'],
    ['鼬 · 游戏日语语音包',NARUTO_SOURCE_ROOT+'asset/492489/']
  ],
  '309':[['神羅天征 · 切片出处','https://www.myinstants.com/en/instant/shinra-tenseii-8808/'],['佩恩 · 游戏日语语音包',NARUTO_SOURCE_ROOT+'asset/492494/']],
  '361':[
    ['千年殺し · 动画第 4 话','https://naruto-official.com/anime/naruto1/list/01_228'],
    ['千年殺し · 片段','https://www.youtube.com/watch?v=iyRsKTzLEwU'],
    ['卡卡西 · 游戏日语语音包',NARUTO_SOURCE_ROOT+'asset/481579/']
  ]
};
const NARUTO_VOICE_KEY='cashflow-naruto-clips-v1';
let narutoLocalClips={};
try{narutoLocalClips=JSON.parse(localStorage.getItem(NARUTO_VOICE_KEY))||{}}catch{}

function narutoVoiceCount(id){
  return (NARUTO_VOICES[id]?.length||0)+(narutoLocalClips[id]?.length||0);
}

function narutoClipPool(hero){
  return [...(narutoLocalClips[hero.id]||[]),...(NARUTO_VOICES[hero.id]||[])].map(clip=>({...clip,kind:'naruto'}));
}

function renderNarutoPreview(element,hero){
  const clips=narutoClipPool(hero);
  const count=clips.length;
  const links=(NARUTO_SOURCES[hero.id]||[]).map(([label,url])=>`<a href="${url}" target="_blank" rel="noopener">${esc(label)}</a>`).join(' · ');
  element.innerHTML=`<img src="${hero.splash}" alt="${esc(hero.name)}肖像">
    <strong>${esc(hero.name)} · ${esc(hero.title)}</strong>
    <small>${count?'已配置 '+count+' 段日语切片':'待导入日语切片'}${links?'<br>'+links:''}</small>
    ${count?`<details class="naruto-clip-list" open>
      <summary>日语台词</summary>
      <ul>${clips.map(clip=>`<li><button type="button" class="alt" data-clip="${esc(clip.key)}" onclick="previewNarutoClip(this.dataset.clip)">试听</button><span>${esc(clip.label)}</span>${clip.source?`<a href="${esc(clip.source)}" target="_blank" rel="noopener" aria-label="${esc(clip.label)}的来源">出处</a>`:''}</li>`).join('')}</ul>
    </details>`:''}
    <div class="character-voice-tools">
      <label>导入此角色的日语切片<input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a" multiple onchange="importNarutoClips(this)"></label>
      <small>导入后保存在当前浏览器，适用于此角色的试听和轮播。</small>
    </div>`;
}

function previewNarutoClip(key){
  if(bankerBusy)return toast('请等待交易播报结束');
  const player=heroDraftPlayer();
  if(player)return playHeroLine(player,true,key);
}

async function importNarutoClips(input){
  const player=heroDraftPlayer();
  if(!player)return;
  const hero=avatarChoice(player);
  unlockAudio(true);
  if(!gameAudio)return toast('浏览器不支持音频解码');
  const files=[...input.files];
  input.disabled=true;
  let added=0;
  for(const file of files){
    try{
      if(file.size>12*1024*1024)continue;
      const bytes=await file.arrayBuffer();
      const audio=await gameAudio.decodeAudioData(bytes.slice(0));
      if(audio.duration>30)continue;
      const key=hero.key+'-'+crypto.randomUUID();
      const url='local:'+key;
      const label=file.name.replace(/\.[^.]+$/,'').slice(0,90)||'导入的日语切片';
      if(!await saveHeroAudio(url,bytes))continue;
      const next={...narutoLocalClips,[hero.id]:[...(narutoLocalClips[hero.id]||[]),{key,url,label,local:true}]};
      localStorage.setItem(NARUTO_VOICE_KEY,JSON.stringify(next));
      narutoLocalClips=next;
      added++;
    }catch{}
  }
  if(input.isConnected)heroDraftPreview();
  toast('已保存 '+added+' / '+files.length+' 段 · 每段最多 30 秒和 12 MB');
}
