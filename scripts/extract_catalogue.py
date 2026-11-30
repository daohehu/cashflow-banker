"""Prepare ignored maintainer inputs from the published static source."""
import json,re
from pathlib import Path
root=Path(__file__).resolve().parents[1];s=(root/'assets/legacy-data.js').read_text();data={}
for name in ('HERO_GAME_VOICES','VOICE_FILTER_INDEX'):
 data[name]=json.loads(re.search(r'^const '+name+r'=(.+);$',s,re.M)[1])
(root/'work').mkdir(exist_ok=True);(root/'work/static-build-input.json').write_text(json.dumps(data,ensure_ascii=False))
print('Prepared',len(data['HERO_GAME_VOICES']),'hero libraries')
