"""GPU-assisted publish-time speech detection; no model is shipped to players."""
import concurrent.futures,io,json,re,time,urllib.request,warnings,os,base64
from pathlib import Path
import av,numpy as np
from faster_whisper import WhisperModel,BatchedInferencePipeline
warnings.filterwarnings('ignore',category=RuntimeWarning)
ROOT=Path(__file__).resolve().parents[1];CACHE=ROOT/'work/hero-recordings';OUT=ROOT/('work/client-verdicts.json' if os.environ.get('CLIENT_ONLY')=='1' else 'work/hero-gpu-verdicts.json')
source=json.loads((ROOT/'work/static-build-input.json').read_text());known=json.loads((ROOT/'assets/hero-verdicts.json').read_text());results=json.loads(OUT.read_text()) if OUT.exists() else {}
jobs=[]
for hero,lib in source['HERO_GAME_VOICES'].items():
 if hero=='103':continue
 for path in lib['paths']:
  key='game-'+hero+'-'+path
  if key not in known and key not in results:jobs.append((key,hero,path,f"https://raw.githubusercontent.com/Gitvoice/{lib['repo']}/{lib['sha']}/{path}"))
if os.environ.get('CLIENT_ONLY')=='1':
 jobs=[]
 embedded=json.loads(re.search(r'^const HERO_AUDIO=(.+);$',(ROOT/'assets/legacy-data.js').read_text(),re.M)[1])
 for key,value in embedded.items():
  if key in known or key in results:continue
  target=CACHE/('client-'+key+'.ogg');target.write_bytes(base64.b64decode(value));jobs.append((key,'client',key+'.ogg','embedded'))
# Work from the opposite end to avoid duplicating the concurrent CPU pass.
jobs=list(reversed(jobs));FILLERS=re.compile(r'^[啊阿哈哼呵呃唔哦嗷嗯嘿哎呀噢喔咦咳吼哇哟呜嗨额诶嘶呼喂]+$')
model=WhisperModel(os.environ.get('WHISPER_MODEL','base'),device='mps',compute_type='float32',cpu_threads=2);pipeline=BatchedInferencePipeline(model=model)
def read(job):
 key,hero,path,url=job;target=CACHE/(hero+'-'+Path(path).name)
 try:
  if not target.exists():
   for attempt in range(3):
    try:target.write_bytes(urllib.request.urlopen(url,timeout=20).read());break
    except Exception:
     if attempt==2:raise
  res=av.AudioResampler(format='fltp',layout='mono',rate=16000);chunks=[]
  with av.open(str(target)) as c:
   for f in c.decode(audio=0):
    for g in res.resample(f):chunks.append(g.to_ndarray().flatten())
  return job,np.concatenate(chunks).astype(np.float32)
 except Exception:return job,None
start=time.time();done=0
original_encode=model.encode
max_frames=3000
def short_encode(features):return original_encode(features[..., :min(max_frames,features.shape[-1])])
model.encode=short_encode
with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
 for base in range(0,len(jobs),64):
  # Stop once CPU and GPU processed every key between them.
  current=json.loads((ROOT/'assets/hero-verdicts.json').read_text())
  todo=[j for j in jobs[base:base+64] if j[0] not in current]
  entries=list(pool.map(read,todo));valid=[(j,a) for j,a in entries if a is not None]
  if not valid:continue
  audio=[];clips=[];offset=0
  for j,a in valid:
   audio.append(a);clips.append({'start':offset/16000,'end':(offset+len(a))/16000});offset+=len(a)
  max_frames=min(3000,max(100,int((max(len(a) for _,a in valid)/16000+.6)*100+1)//2*2))
  segments,_=pipeline.transcribe(np.concatenate(audio),language='zh',beam_size=1,batch_size=32,clip_timestamps=clips,vad_filter=False,max_new_tokens=20)
  texts=['']*len(valid)
  for segment in segments:
   index=next((i for i,c in enumerate(clips) if c['start']-.01<=segment.start<c['end']+.001),None)
   if index is not None:texts[index]+=segment.text
  for (j,a),text in zip(valid,texts):
   words=re.sub(r'[^\u3400-\u9fffA-Za-z]','',text)
   if len(words)>=18 and FILLERS.fullmatch(words):
    # Full decoding for ambiguous/no-word clips protects dialogue after long initial grunts.
    seg,_=model.transcribe(a,language='zh',beam_size=1,condition_on_previous_text=False,max_new_tokens=64,temperature=0.0)
    text=''.join(s.text for s in seg);words=re.sub(r'[^\u3400-\u9fffA-Za-z]','',text)
   results[j[0]]={'has_words':bool(words) and not bool(FILLERS.fullmatch(words)),'text':text.strip()};done+=1
  OUT.write_text(json.dumps(results,ensure_ascii=False,separators=(',',':')))
  if done%128<64:print('GPU FILTER',done,'elapsed',round(time.time()-start),'s; total coverage',len(set(current)|set(results)),flush=True)
print('GPU DONE',len(results),flush=True)
