const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const html = readFileSync('index.html', 'utf8');
const fastTrack = readFileSync('assets/fast-track.js', 'utf8');

// Load the banking code without booting the page, and submit the same callbacks as its forms.
function sourceBetween(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, 'Missing banking code: ' + start);
  return html.slice(from, to);
}

function banker() {
  const elements = new Map();
  const storage = new Map();
  const player = (id, passive) => ({
    id, name:id, job:'自定义', cash:35000, salary:4000, baseInterest:passive,
    exp:[1500,0,0,0,0,0,0], debts:[0,0,0,0,0],
    loan:0, children:0, child:0, paydays:0, assets:[]
  });
  const state = {version:1, players:[player('甲',1500), player('乙',2500)], active:'甲', history:[], logs:[]};
  let submitCurrent;
  const context = vm.createContext({
    state, KEY:'banker-test', FormData, confirm:() => true,
    voiceToken:0, bankerEvent:0, bankerBusy:false, pendingRole:null, roleSelectTimer:null,
    clearTimeout() {}, setTimeout() {}, stopNaturalVoice() {}, render() {}, experienceAfter() {}, gameSound() {},
    localStorage:{setItem:(key, value) => storage.set(key,value)},
    document:{querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector,{elements:{}, close() {this.open = false;}});
      }
      return elements.get(selector);
    }},
    open(title, contents, callback) {
      const modal = context.document.querySelector('#modal');
      modal.open = true;
      const form = context.document.querySelector('#form');
      form.elements = Object.fromEntries(Array.from(contents.matchAll(/name="([\w-]+)"/g), match => [match[1],{}]));
      submitCurrent = callback;
    }
  });
  const run = code => vm.runInContext(code, context);
  run(sourceBetween('const PENSION=', '// Small, browser-native'));
  run(sourceBetween('function toast(', 'const CARD_SOURCE='));
  run(sourceBetween('function input(', 'function setup('));
  run(sourceBetween('function validate(s)', '$(\'#file\').onchange='));
  run(fastTrack);

  const error = () => context.document.querySelector('#error');
  function submit(values) {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) {
      for (const entry of [value].flat()) data.append(key, entry);
    }
    assert.equal(typeof submitCurrent, 'function', 'No form callback to submit');
    error().textContent = '';
    submitCurrent(data);
    if (error().textContent) throw Error(error().textContent);
  }

  return {
    run, state, submit,
    account:id => state.players.find(player => player.id === id),
    click:selector => context.document.querySelector(selector).onclick(),
    persisted:() => JSON.parse(storage.get(context.KEY)),
    validate(save) {
      context.file = save;
      return run('validateSave(file)');
    }
  };
}

const dream = {dream:'海边别墅', dreamPrice:100000};

test('classic entry requires strictly higher passive income and replaces old cash exactly once', () => {
  const game = banker();
  assert.equal(game.validate(game.state), game.state);
  game.run('enterFastTrackForm()');
  assert.equal(game.account('甲').fastTrack, undefined);
  assert.equal(game.state.history.length,0);
  game.account('甲').baseInterest = 1501;
  game.run('enterFastTrackForm()');
  assert.throws(() => game.submit(dream), /核对出圈条件/);
  game.submit({...dream, verified:'on'});
  const account = game.account('甲');
  assert.equal(account.fastTrack.previousCash,35000);
  assert.equal(account.cash,200000);
  assert.equal(game.run('fastIncome(player().fastTrack)'),200000);
  assert.equal(game.state.history.length,1);
  game.run('enterFastTrackForm()');
  assert.equal(game.account('甲').cash,200000);
  assert.equal(game.state.history.length,1);
  game.run('undo()');
  assert.equal(game.account('甲').cash,35000);
  assert.equal(game.account('甲').fastTrack,undefined);
  assert.equal(game.state.dreams.length,0);
});

test('resumed balances and historical payouts are applied once per numbered occurrence', () => {
  const game = banker();
  game.run('enterFastTrackForm(true)');
  game.submit({...dream, passive:3499, balance:19900, settledThrough:3, charity:'on', marks:1});
  assert.equal(game.account('甲').cash,19900);
  assert.equal(game.run('dreamPrice(fastDream(player()))'),200000);
  assert.equal(game.account('甲').fastTrack.charity,true);
  game.run('fastPayday()');
  assert.throws(() => game.submit({turn:3, occurrence:1, historical:''}), /已.*结清/);
  game.submit({turn:4, occurrence:1, historical:'299000'});
  game.run('fastPayday()');
  assert.throws(() => game.submit({turn:4, occurrence:1, historical:''}), /已经入账/);
  assert.equal(game.account('甲').cash,318900);
  game.submit({turn:4, occurrence:2, historical:''});
  assert.equal(game.account('甲').cash,618900);
  const saved = game.persisted();
  assert.deepEqual(saved.players[0].fastTrack.settlements,[
    {turn:4, occurrence:1, amount:299000}, {turn:4, occurrence:2, amount:300000}
  ]);
  assert.equal(game.validate(saved),saved);
  saved.players[0].fastTrack.settlements.push(saved.players[0].fastTrack.settlements[0]);
  assert.throws(() => game.validate(saved), /记录重复/);
});

test('business space exclusivity, the cash flow threshold, and undo share the same transaction', () => {
  const game = banker();
  game.run("state.active='乙'; enterFastTrackForm()");
  game.submit({...dream, verified:'on'});
  game.run('buyFastBusinessForm()');
  game.submit({space:'１２', business:'停车场', down:10000, flow:49000, verified:'on'});
  assert.equal(game.state.winner,undefined);
  assert.equal(game.account('乙').cash,290000);
  game.run("state.active='甲'; enterFastTrackForm(true)");
  game.submit({dream:'周游世界', dreamPrice:120000, passive:3100, balance:34000, settledThrough:0});
  game.run('buyFastBusinessForm()');
  assert.throws(() => game.submit({space:'12', business:'停车场', down:10000, flow:49000, verified:'on'}), /已登记归属/);
  assert.equal(game.account('甲').cash,34000);
  assert.equal(game.account('甲').fastTrack.businesses.length,0);
  game.run("state.active='乙'; buyFastBusinessForm()");
  game.submit({space:'13', business:'洗衣房', down:20000, flow:1000, verified:'on'});
  const saved = game.persisted();
  assert.deepEqual(saved.winner,{playerId:'乙', reason:'business'});
  assert.equal(game.validate(saved),saved);
  assert.equal(game.account('乙').cash,270000);
  game.run('undo()');
  assert.equal(game.account('乙').cash,290000);
  assert.equal(game.account('乙').fastTrack.businesses.length,1);
  assert.equal(game.state.winner,null);
  saved.players[1].fastTrack.businesses[1].flow = 999.99;
  assert.throws(() => game.validate(saved), /获胜记录无效/);
});

test('only the chosen dream wins, at its current marked price', () => {
  const game = banker();
  game.run("state.active='乙'; enterFastTrackForm(true)");
  game.submit({...dream, passive:3000, balance:280000, settledThrough:0, marks:1});
  game.run('buyOtherDreamForm()');
  game.submit({name:'热气球', price:20000});
  assert.equal(game.account('乙').cash,260000);
  assert.equal(game.state.winner,undefined);
  game.run('fastDreamForm()');
  game.click('#buyOwnDream');
  game.submit({});
  assert.equal(game.account('乙').cash,60000);
  assert.deepEqual(game.persisted().winner,{playerId:'乙', reason:'dream'});
  game.run('buyOtherDreamForm()');
  assert.throws(() => game.submit({name:'海岛', price:20000}), /本局已结束/);
  assert.equal(game.account('乙').cash,60000);
});
