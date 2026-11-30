"""Publish-time only: recognize all archived hero clips, keep all spoken content."""
import concurrent.futures,io,json,os,re,time,urllib.request,threading
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/hero-verdicts.json';CACHE=ROOT/'work/hero-recordings';CACHE.mkdir(parents=True,exist_ok=True)
source=json.loads((ROOT/'work/static-build-input.json').read_text());catalogue=source['HERO_GAME_VOICES'];known=source['VOICE_FILTER_INDEX'];known.update(json.loads(OUT.read_text()) if OUT.exists() else {})
jobs=[]
for hero,lib in catalogue.items():
 if hero=='103':continue
 for path in lib['paths']:
  key='game-'+hero+'-'+path
  if key not in known:jobs.append((key,hero,path,f"https://raw.githubusercontent.com/Gitvoice/{lib['repo']}/{lib['sha']}/{path}"))
print('Hero filtering:',len(jobs),'pending;',len(known),'existing',flush=True)
import multiprocessing
MODEL=None
FILLERS=re.compile(r'^[啊阿哈哼呵呃唔哦嗷嗯嘿哎呀噢喔咦咳吼哇哟呜嗨额诶嘶呼喂]+$')
def init():
 global MODEL
 from faster_whisper import WhisperModel
 MODEL=WhisperModel(os.environ.get('WHISPER_MODEL','base'),device='cpu',compute_type='int8',cpu_threads=2)
def classify(job):
 import av,numpy as np
 key,hero,path,url=job;target=CACHE/(hero+'-'+Path(path).name)
 try:
  if target.exists():data=target.read_bytes()
  else:
   for attempt in range(3):
    try:
     data=urllib.request.urlopen(url,timeout=22).read();target.write_bytes(data);break
    except Exception:
     if attempt==2:raise
  resampler=av.AudioResampler(format='fltp',layout='mono',rate=16000);chunks=[]
  with av.open(io.BytesIO(data)) as c:
   for frame in c.decode(audio=0):
    for f in resampler.resample(frame):chunks.append(f.to_ndarray().reshape(-1))
  audio=np.concatenate(chunks).astype(np.float32)
  segments,info=MODEL.transcribe(audio,language='zh',beam_size=1,condition_on_previous_text=False,no_speech_threshold=.55)
  text=''.join(s.text for s in segments).strip();words=re.sub(r'[^\u3400-\u9fffA-Za-z]','',text)
  return key,{'has_words':bool(words) and not bool(FILLERS.fullmatch(words)),'text':text},None
 except Exception as e:return key,None,type(e).__name__
if __name__=='__main__':
 start=time.time();done=0;errors=[]
 with concurrent.futures.ProcessPoolExecutor(max_workers=6,initializer=init) as pool:
  futures={pool.submit(classify,j):j for j in jobs}
  for future in concurrent.futures.as_completed(futures):
   key,result,error=future.result()
   if result:known[key]=result
   else:errors.append((key,error))
   done+=1
   if done%100==0:
    OUT.write_text(json.dumps(known,ensure_ascii=False,separators=(',',':')))
    print('FILTER',done,'/',len(jobs),'elapsed',round(time.time()-start),'s','errors',len(errors),flush=True)
 OUT.write_text(json.dumps(known,ensure_ascii=False,separators=(',',':')))
 (ROOT/'work/hero-filter-errors.json').write_text(json.dumps(errors))
 print('FILTER COMPLETE',len(known),'errors',len(errors),flush=True)
