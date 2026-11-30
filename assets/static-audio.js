/* Static MP3 playback. No TTS server, API keys, browser speech synthesis or model. */
let recordedBankPromise=null,recordedDecoded=null,brightCoinPromise=null;
function recordingBank(){
 if(!recordedBankPromise)recordedBankPromise=Promise.all([
  fetch('./assets/voice-bank.json').then(r=>{if(!r.ok)throw Error('录音目录加载失败');return r.json()}),
  fetch('./assets/voice-bank.mp3').then(r=>{if(!r.ok)throw Error('MP3加载失败');return r.arrayBuffer()})
 ]).catch(e=>{recordedBankPromise=null;throw e});
 return recordedBankPromise;
}
function amountTokens(value){
 let cents=Math.round(Math.abs(Number(value))*100);
 if(!Number.isSafeInteger(cents)||cents>100000000000000)throw Error('金额超出播报范围');
 let whole=Math.floor(cents/100),decimal=cents%100;
 function group(n,internal=false){
  if(n<100)return [internal&&n>=10&&n<20?'internal'+n:'n'+n];
  let tokens=[],rest=n;
  for(let base of [1000,100]){let digit=Math.floor(rest/base);if(digit){tokens.push('n'+digit*base);rest%=base;if(rest&&rest<base/10)tokens.push('n0')}}
  if(rest)tokens.push(...group(rest,true));return tokens;
 }
 function integer(n,internal=false){
  for(let [base,unit] of [[1e8,'yi'],[1e4,'wan']])if(n>=base){let high=Math.floor(n/base),low=n%base;return [...integer(high,internal),unit,...(low?[...(low<base/10?['n0']:[]),...integer(low,true)]:[])]}
  return group(n,internal);
 }
 let tokens=integer(whole);
 if(decimal){tokens.push('dot','n'+Math.floor(decimal/10));if(decimal%10)tokens.push('n'+decimal%10)}
 return tokens;
}
function announcementTokens(text){
 const rules=[['薪水到账','salary'],['薪水日支付','salary-pay'],['转账成功','transfer'],['投资买入成功','buy'],['出售成交，到账','sell'],['出售成交，补付','sell-pay'],['支付成功','pay'],['收款到账','receive']];
 let amount=text.match(/(\d+(?:\.\d{1,2})?)美金/),rule=rules.find(([prefix])=>text.startsWith(prefix)),tokens=[];
 if(rule&&amount){let value=Number(amount[1]);if(rule[1]==='salary'&&Number.isInteger(value)&&recordedManifest?.clips['salary-full-'+value])tokens=['salary-full-'+value];else tokens=[rule[1],...amountTokens(value),'currency']}
 else if(text.startsWith('股票拆分完成'))tokens=['split'];else tokens=['done'];
 if(text.includes('恭喜'))tokens.push(text.includes('跳出老鼠圈')?'escape':text.includes('第一笔投资')?'first':'congrats');
 return tokens;
}
let recordedManifest=null;
async function checkRecordedVoice(show=false){try{let [manifest]=await recordingBank();recordedManifest=manifest;neuralReady=true}catch{neuralReady=false}let el=document.querySelector('#neuralState');if(el){el.textContent=neuralReady?'预录语音已就绪':'预录MP3暂未加载';el.dataset.ready=neuralReady?'yes':'no'}if(show)toast(neuralReady?'网站预录语音已就绪，无需语音服务':'录音文件加载失败，请检查网络并重试');return neuralReady}
async function playRecordedVoice(p,text,force=false,channel='role'){
 const enabled=channel==='banker'?experience.voice:experience.roleVoice;if(!enabled&&!force)return;
 stopNaturalVoice();let seq=neuralSequence;
 try{
  unlockAudio(force);if(!gameAudio)throw Error('浏览器不支持音频播放');await gameAudio.resume();
  let [manifest,bytes]=await recordingBank();recordedManifest=manifest;
  if(!recordedDecoded)recordedDecoded=await gameAudio.decodeAudioData(bytes.slice(0));
  if(seq!==neuralSequence)return;
  let tokens=channel==='banker'?announcementTokens(text):['role-'+roleOf(p)+'-'+naturalVoice(p)];
  let regions=tokens.map(key=>manifest.clips[key]);if(regions.some(x=>!x))throw Error('录音片段缺失');
  // Assemble one PCM buffer, instead of playing MP3 elements sequentially.
  // Every cut is level-matched and edge-trimmed at publish time. A 4 ms crossfade hides seams.
  let rate=recordedDecoded.sampleRate,fade=Math.round(rate*.004),length=regions.reduce((n,r)=>n+Math.round(r.duration*rate),0)-fade*Math.max(0,regions.length-1);
  let output=gameAudio.createBuffer(1,length,rate),dest=output.getChannelData(0),input=recordedDecoded.getChannelData(0),cursor=0;
  regions.forEach((region,index)=>{let start=Math.round(region.offset*rate),count=Math.round(region.duration*rate);for(let i=0;i<count;i++){let factor=1;if(index>0&&i<fade)factor=i/fade;if(index<regions.length-1&&i>=count-fade)factor=(count-i)/fade;dest[cursor+i]+=(input[start+i]||0)*factor}cursor+=count-(index<regions.length-1?fade:0)});
  if(seq!==neuralSequence)return;
  let source=gameAudio.createBufferSource(),gain=gameAudio.createGain();source.buffer=output;gain.gain.value=experience.volume;source.connect(gain);gain.connect(gameAudio.destination);neuralPlaying=source;
  let finished=new Promise(resolve=>source.onended=resolve);source.start();await finished;
 }catch(e){if(seq===neuralSequence)toast('预录语音暂未播放：'+e.message+'；游戏记账不受影响')}
}
async function playBrightCoin(){
 if(!experience.effects)return;
 try{unlockAudio();if(!gameAudio)return;await gameAudio.resume();
  if(!brightCoinPromise)brightCoinPromise=fetch('./assets/coin-bright.mp3').then(r=>{if(!r.ok)throw Error('金币音效加载失败');return r.arrayBuffer()}).then(b=>gameAudio.decodeAudioData(b)).catch(e=>{brightCoinPromise=null;throw e});
  let buffer=await brightCoinPromise,source=gameAudio.createBufferSource(),gain=gameAudio.createGain();source.buffer=buffer;gain.gain.value=experience.volume*.62;source.connect(gain);gain.connect(gameAudio.destination);await new Promise(resolve=>{source.onended=resolve;source.start()});
 }catch{synthGameSound('coin')}
}
if(typeof window!=='undefined')window.addEventListener('load',()=>{recordingBank().then(([m])=>recordedManifest=m).catch(()=>{})},{once:true});
