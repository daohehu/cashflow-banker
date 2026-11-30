import asyncio,json
from pathlib import Path
import aiohttp
root=Path(__file__).resolve().parents[1];catalogue=json.loads((root/'work/static-build-input.json').read_text())['HERO_GAME_VOICES'];cache=root/'work/hero-recordings';jobs=[]
for hero,lib in catalogue.items():
 if hero=='103':continue
 for p in lib['paths']:
  target=cache/(hero+'-'+Path(p).name)
  if not target.exists():jobs.append((target,f"https://raw.githubusercontent.com/Gitvoice/{lib['repo']}/{lib['sha']}/{p}"))
async def main():
 sem=asyncio.Semaphore(40);done=0;errors=0
 async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(limit=40),timeout=aiohttp.ClientTimeout(total=30)) as session:
  async def one(target,url):
   nonlocal done,errors
   if target.exists():return
   async with sem:
    for attempt in range(3):
     try:
      async with session.get(url) as r:
       r.raise_for_status();data=await r.read()
       temp=target.with_suffix('.download');temp.write_bytes(data);temp.replace(target);break
     except Exception:
      if attempt==2:errors+=1
   done+=1
   if done%500==0:print('PREFETCH',done,'/',len(jobs),'errors',errors,flush=True)
  await asyncio.gather(*(one(*j) for j in jobs))
 print('PREFETCH DONE',done,'errors',errors,flush=True)
asyncio.run(main())
