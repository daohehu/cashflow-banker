"""Maintainer-only audio build. The published game uses MP3 recordings, never TTS APIs."""
import asyncio,io,json,re,time
from pathlib import Path
import edge_tts, av, numpy as np
ROOT=Path(__file__).resolve().parents[1];CACHE=ROOT/'work/recordings';CACHE.mkdir(parents=True,exist_ok=True)
s=(ROOT/'index.html').read_text()
slogans=dict(re.findall(r"(\w+):'([^']+)'",re.search(r'const ROLE_SLOGANS=(\{[\s\S]*?\});',s)[1]))
voices=re.findall(r"id:'([^']+Neural)'",re.search(r'const NEURAL_VOICES=(\[[\s\S]*?\]);',s)[1])
BANK='zh-CN-XiaoxiaoNeural';jobs={}
def add(key,text,voice=BANK):jobs[key]={'text':text,'voice':voice}
digits='零一二三四五六七八九'
def chinese(n):
 if n<10:return digits[n]
 if n<100:return (digits[n//10] if n>=20 else '')+'十'+(digits[n%10] if n%10 else '')
 return str(n)
for n in range(100):add('n'+str(n),chinese(n))
for n in range(10,20):add('internal'+str(n),'一'+chinese(n))
for base,unit in [(100,'百'),(1000,'千')]:
 for n in range(1,10):add('n'+str(base*n),digits[n]+unit)
for key,word in [('wan','万'),('yi','亿'),('dot','点'),('currency','美金')]:add(key,word)
phrases={'salary':'薪水到账','salary-pay':'薪水日支付','transfer':'转账成功','buy':'投资买入成功，支付','sell':'出售成交，到账','sell-pay':'出售成交，补付','pay':'支付成功','receive':'收款到账','done':'记账完成','split':'股票拆分完成，总成本不变','congrats':'恭喜，达成现金流里程碑','escape':'恭喜，跳出老鼠圈','first':'恭喜，完成第一笔投资'}
for key,text in phrases.items():add(key,text)
# The most frequent paydays are whole sentences; no splice at all.
prof=json.loads(re.search(r'const professions=(\[.*?\]);',s)[1])
for p in prof:
 amount=p['salary']-sum(p['exp'])
 # Chinese numeral generation used here only for common amounts <=9999.
 def spoken(n):
  result='';zero=False
  for power,unit in [(1000,'千'),(100,'百'),(10,'十'),(1,'')]:
   q,n=divmod(n,power)
   if q:
    if zero:result+='零';zero=False
    result+=('' if q==1 and unit=='十' and not result else digits[q])+unit
   elif result and n:zero=True
  return result or '零'
 add('salary-full-'+str(amount),'薪水到账，'+spoken(amount)+'美金。')
for role,line in slogans.items():
 for voice in voices:add('role-'+role+'-'+voice,line,voice)
async def build():
 sem=asyncio.Semaphore(5);done=0
 async def one(key,item):
  nonlocal done
  path=CACHE/(key+'.mp3')
  if not path.exists():
   async with sem:
    for attempt in range(4):
     try:
      await asyncio.wait_for(edge_tts.Communicate(item['text'],item['voice'],rate='+5%').save(str(path)),45)
      if path.stat().st_size<1000:raise ValueError('empty audio')
      break
     except Exception:
      path.unlink(missing_ok=True)
      if attempt==3:raise
      await asyncio.sleep(2*(attempt+1))
  done+=1
  if done%20==0:print('Recorded',done,'/',len(jobs),flush=True)
 await asyncio.gather(*(one(k,v) for k,v in jobs.items()))
asyncio.run(build())
# One MP3 sprite avoids hundreds of HTTP requests and upload files.
rate=24000;clips=[];manifest={};offset=0
for key,item in jobs.items():
 samples=[];resampler=av.AudioResampler(format='fltp',layout='mono',rate=rate)
 with av.open(str(CACHE/(key+'.mp3'))) as c:
  for frame in c.decode(audio=0):
   for f in resampler.resample(frame):samples.append(f.to_ndarray().flatten())
  for f in resampler.resample(None):samples.append(f.to_ndarray().flatten())
 data=np.concatenate(samples).astype(np.float32)
 # Trim only edge silence, leave 14 ms to protect consonants. Level match each clip.
 active=np.where(np.abs(data)>.009)[0]
 if not len(active):raise ValueError('silent '+key)
 data=data[max(0,active[0]-336):min(len(data),active[-1]+337)]
 rms=float(np.sqrt(np.mean(data*data)));data*=min(.84/max(float(np.max(np.abs(data))),.001),.16/max(rms,.001))
 manifest[key]={'offset':round(offset/rate,6),'duration':round(len(data)/rate,6),'text':item['text']}
 clips.extend([data,np.zeros(2400,dtype=np.float32)]);offset+=len(data)+2400
all_data=np.concatenate(clips);target=ROOT/'assets/voice-bank.mp3'
with av.open(str(target),'w',format='mp3') as output:
 stream=output.add_stream('libmp3lame',rate=rate);stream.bit_rate=96000
 for i in range(0,len(all_data),4096):
  frame=av.AudioFrame.from_ndarray(all_data[i:i+4096][None,:],format='fltp',layout='mono');frame.sample_rate=rate
  for packet in stream.encode(frame):output.mux(packet)
 for packet in stream.encode():output.mux(packet)
(ROOT/'assets/voice-bank.json').write_text(json.dumps({'sampleRate':rate,'clips':manifest},ensure_ascii=False,separators=(',',':')))
print('BANK READY',len(manifest),'clips',round(len(all_data)/rate,1),'seconds',target.stat().st_size,'bytes',flush=True)
