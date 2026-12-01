const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({console});vm.runInContext(fs.readFileSync('assets/static-audio.js','utf8'),context);
const manifest=JSON.parse(fs.readFileSync('assets/voice-bank.json','utf8'));
vm.runInContext('recordedManifest='+JSON.stringify(manifest),context);
function tokens(n){return JSON.parse(vm.runInContext('JSON.stringify(amountTokens('+n+'))',context))}
function say(n){return tokens(n).map(k=>{assert.ok(manifest.clips[k],k);return manifest.clips[k].text}).join('')}
for(const [n,text] of [[0,'零'],[10,'十'],[19,'十九'],[110,'一百一十'],[1010,'一千零一十'],[1640,'一千六百四十'],[10001,'一万零一'],[10010,'一万零一十'],[100000001,'一亿零一'],[100100001,'一亿零一十万零一'],[0.05,'零点零五'],[12.34,'十二点三四'],[1000000000000,'一万亿']])assert.equal(say(n),text,String(n));
for(let n=0;n<10000;n++)for(let k of tokens(n))assert.ok(manifest.clips[k],`${n} missing ${k}`);
assert.equal(vm.runInContext("announcementTokens('薪水到账，1640美金。')[0]",context),'salary-full-1640');
assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(announcementTokens('转账成功，123.45美金。'))",context)),['transfer','n100','n23','dot','n4','n5','currency']);
const html=fs.readFileSync('index.html','utf8');assert.ok(!html.includes('/api/'));assert.ok(!html.includes('127.0.0.1:8787'));assert.ok(!html.includes('cloud.js'));assert.ok(html.includes('导出存档')&&html.includes('导入存档'));
for(let s of [...html.matchAll(/<script src="([^"]+)"/g)])assert.ok(fs.existsSync(s[1].split('?')[0]));
console.log('Static audio: integer, decimal, trillion, 10,000 values, common salary and no-server checks passed');
// The generated JSON is precisely the current game, and the existing importer accepts it.
let exportedBlob=null,exportedName=null;
const testState={version:1,players:[],active:null,history:[],logs:[]};
const fakeAnchor={style:{},click(){exportedName=this.download}};
const notice={append(){},remove(){}};
context.state=testState;context.Blob=Blob;context.URL={createObjectURL(blob){exportedBlob=blob;return 'blob:test'},revokeObjectURL(){}};context.document={createElement(tag){return tag==='a'?fakeAnchor:notice}};context.$=selector=>selector==='#quickbar'?{after(){}}:null;context.setTimeout=()=>{};context.toast=()=>{};
vm.runInContext(html.match(/function backup\(\)\{[^\n]+/)[0],context);
vm.runInContext('backup()',context);
assert.ok(exportedName.endsWith('.json'));assert.ok(exportedBlob.size>0);
vm.runInContext(html.match(/function validate\(s\)\{[^\n]+/)[0],context);
exportedBlob.text().then(text=>{assert.deepEqual(JSON.parse(text),testState);context.archive=JSON.parse(text);assert.equal(vm.runInContext('validate(archive).version',context),1);console.log('Export/import JSON roundtrip passed')});
const data=fs.readFileSync('assets/legacy-data.js','utf8');
const jsonConst=name=>JSON.parse(data.match(new RegExp('^const '+name+'=(.+);$','m'))[1]);
assert.equal(jsonConst('LOL_HEROES').length,173);assert.equal(jsonConst('POPSTAR_2023').length,29);
assert.ok(!jsonConst('HERO_AUDIO')['103-choose']);assert.ok(!jsonConst('HERO_AUDIO')['103-ban']);
const verdicts=JSON.parse(fs.readFileSync('assets/hero-verdicts.json','utf8'));
const expectedClips=Object.entries(jsonConst('HERO_GAME_VOICES')).filter(([id])=>id!=='103').reduce((n,[_,v])=>n+v.paths.length,0)+Object.keys(jsonConst('HERO_AUDIO')).length+29;
assert.equal(verdicts._meta.reviewed,expectedClips);
assert.equal(verdicts._meta.filtered,Object.values(verdicts).filter(x=>x.has_words===false).length);
assert.equal(Object.keys(manifest.clips).length,285);
assert.ok(fs.statSync('assets/voice-bank.mp3').size>1000000);assert.ok(fs.statSync('assets/coin-bright.mp3').size>1000);
console.log('173 heroes, 29 new Popstar lines, 285 recordings and full filtering coverage passed');

vm.runInContext(fs.readFileSync('assets/naruto-data.js','utf8'),context);
const narutoClips=vm.runInContext('Object.values(NARUTO_VOICES).flat()',context);
const narutoCoverage=vm.runInContext('Object.values(NARUTO_VOICES).filter(clips=>clips.length>=4).length',context);
assert.ok(narutoCoverage>=17);
for(const key of ['naruto-choji-nikudan','naruto-kakashi-sennen'])assert.ok(narutoClips.some(clip=>clip.key===key));
assert.equal(new Set(narutoClips.map(clip=>clip.key)).size,narutoClips.length);
assert.ok(vm.runInContext('Object.keys(NARUTO_VOICES).every(id=>NARUTO_CHARACTERS.some(hero=>hero.id===id))',context));
for(const {url} of narutoClips){
  const path=url.split('?')[0];
  assert.match(path,/^\.\/assets\/[^/]+\.mp3$/);
  assert.ok(fs.statSync(path).size>1000,url);
}
console.log('Curated Naruto clips are included in the GitHub Pages assets');
