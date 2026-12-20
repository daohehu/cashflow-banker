const FAST_TRACK_GOAL = 50000;
const FAST_TRACK_LIMIT = 1e12;
const fastKey = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const roundCash = amount => Math.round(amount * 100) / 100;
const fastBase = passive => Math.round(passive / 1000) * 100000;
const fastDream = p => (state.dreams || []).find(d => d.key === p.dream);
const dreamPrice = dream => dream.price * (1 + dream.marks);
const fastGrowth = track => roundCash(sum(track.businesses.map(b => b.flow)));
const fastIncome = track => roundCash(fastBase(track.passive) + fastGrowth(track));

function fastAmount(value, label, minimum=0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum ||
      value > FAST_TRACK_LIMIT || Math.abs(value * 100 - Math.round(value * 100)) > 0.02) {
    throw Error(label + '金额无效');
  }
  return roundCash(value);
}

function fastText(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) {
    throw Error('请填写' + label + '（最多 100 字）');
  }
  return value.trim();
}

function assignDream(p, name, price) {
  const key = fastKey(name);
  const existing = (state.dreams || []).find(d => d.key === key);
  if (p.dream && p.dream !== key) throw Error('这位玩家已登记开局梦想');
  if (existing && existing.price !== price) throw Error('这个梦想已登记，原价为 ' + money(existing.price));
  const dream = existing || {key, name, price, marks:0};
  if (!existing) (state.dreams ||= []).push(dream);
  p.dream = key;
  return dream;
}

function fastBusiness(d, suffix='') {
  return {
    space:fastText(d.get('space'+suffix), '棋盘格编号'),
    name:fastText(d.get('business'+suffix), '企业名称'),
    down:fastAmount(num(d, 'down'+suffix), '首付款'),
    flow:fastAmount(num(d, 'flow'+suffix), '月现金流')
  };
}

function addFastBusiness(track, business) {
  const key = fastKey(business.space);
  if (track.businesses.some(b => fastKey(b.space) === key) ||
      state.players.some(p => p.fastTrack?.businesses.some(b => fastKey(b.space) === key))) {
    throw Error('这格企业已登记归属，请核对棋盘格编号');
  }
  fastAmount(roundCash(fastIncome(track) + business.flow), '现金流量日收入');
  track.businesses.push(business);
}

function checkFastWin(p, reason) {
  if (reason === 'dream' || fastGrowth(p.fastTrack) >= FAST_TRACK_GOAL) {
    state.winner = {playerId:p.id, reason};
  }
}

function dreamFields(p, optional=false) {
  const dream = fastDream(p);
  if (dream) return `<p>开局梦想 <strong>${esc(dream.name)}</strong> · 当前价格 ${money(dreamPrice(dream))}</p>`;
  return `<label>梦想名称<input name="dream" ${optional?'':'required'} maxlength="100" list="fastDreamNames" placeholder="按实物棋盘填写"></label>
    <datalist id="fastDreamNames">${(state.dreams || []).map(d => `<option value="${esc(d.name)}"></option>`).join('')}</datalist>
    <label>梦想原价<input name="dreamPrice" ${optional?'':'required'} type="number" min="0.01" step="0.01"></label>`;
}

function dreamShortcut(p) {
  const dream = fastDream(p);
  const ready = !p.fastTrack && calc(p).passive>calc(p).expenses;
  return `<div class="board-shortcuts">
    <button class="board-shortcut ${ready?'board-ready':''}" type="button" data-id="${esc(p.id)}" onclick="boardEntry('fast',this.dataset.id)">
      <strong>财富快车道</strong><small>${ready?'可确认出圈':p.fastTrack?'外圈账本与回合':'查看资格或接续'}</small></button>
    <button class="board-shortcut" type="button" data-id="${esc(p.id)}" onclick="boardEntry('dream',this.dataset.id)">
      <strong>开局梦想</strong><small>${esc(dream?.name || '登记梦想')}</small></button>
  </div>`;
}

function saveDreamChoice(p, d) {
  return fastDream(p) || assignDream(p, fastText(d.get('dream'), '开局梦想'), fastAmount(num(d, 'dreamPrice'), '梦想原价', 0.01));
}

function chooseDreamForm() {
  const p = player();
  const dream = fastDream(p);
  if (dream) {
    open('开局梦想', `<div class="notice"><strong>${esc(dream.name)}</strong>${row('原价',dream.price)}${row('当前价格',dreamPrice(dream),true)}</div>
      <p>进入快车道后，停在这个梦想格并买下它，就能赢得本局。</p>`,null);
    return;
  }
  if (state.winner) return toast('本局已结束');
  open('登记开局梦想', dreamFields(p), d => {
    commit('登记开局梦想 · '+fastText(d.get('dream'), '梦想名称'), () => saveDreamChoice(p,d));
  });
  $('#form .dialog-save').textContent = '保存梦想';
  fillKnownDreamPrice();
}

function boardEntry(action, id) {
  const p = state.players.find(account => account.id === id);
  if (!p) return;
  selectPlayer(id);
  if (action==='dream') chooseDreamForm();
  else fastOverview(p);
}

function boardDirectory(action) {
  if (!state.players.length) return toast('请先添加玩家');
  open(action==='dream'?'开局梦想':'财富快车道',`<div class="player-menu-grid">${state.players.map(p => {
    const dream = fastDream(p);
    const c = calc(p);
    const status = action==='dream' ? dream?.name || '登记梦想'
      : p.fastTrack ? '已在快车道' : c.passive>c.expenses ? '可确认出圈' : '查看出圈进度';
    return `<button type="button" data-id="${esc(p.id)}" onclick="boardEntry('${action}',this.dataset.id)">
      <strong>${esc(p.name)}</strong><small>${esc(status)}</small></button>`;
  }).join('')}</div>`,null,{account:null});
}

function fastOverview(p) {
  const c = calc(p);
  const eligible = c.passive > c.expenses;
  open('财富快车道', p.fastTrack
    ? `<div class="player-menu-grid">${fastActions()}</div>${fastLedger(p)}`
    : `<div class="notice">
      ${row('非工资收入',c.passive)}${row('总支出',c.expenses)}
      <p>${eligible?'已达到出圈条件。由银行家在该玩家回合开始时确认。':'非工资收入超过总支出后，可在回合开始时出圈。'}</p></div>
      <div class="player-menu-grid">
        ${state.winner?'':`<button type="button" class="primary" onclick="enterFastTrackForm()" ${eligible?'':'disabled'}><strong>进入财富快车道</strong><small>核对后换账并发放起始现金</small></button>
        <button type="button" onclick="enterFastTrackForm(true)"><strong>接续快车道</strong><small>录入实体棋盘上已有的外圈进度</small></button>`}
        <button type="button" onclick="chooseDreamForm()"><strong>开局梦想</strong><small>${esc(fastDream(p)?.name || '登记棋盘上选定的梦想')}</small></button>
      </div>`,null);
}

function fillKnownDreamPrice() {
  const field = $('#form').elements.dream;
  if (!field) return;
  field.oninput = event => {
    const dream = (state.dreams || []).find(d => d.key === fastKey(event.target.value));
    if (dream) $('#form').elements.dreamPrice.value = dream.price;
  };
}

function businessFields(suffix='') {
  return `<div class="fields">
    <label>企业名称<input name="business${suffix}" required maxlength="100"></label>
    <label>棋盘格编号<input name="space${suffix}" required maxlength="100" placeholder="按全桌统一编号填写"></label>
    ${input('down'+suffix,'首付款')}${input('flow'+suffix,'每月净现金流')}
  </div>`;
}

function enterFastTrackForm(resume=false) {
  const p = player();
  const c = calc(p);
  if (p.fastTrack) return toast('这位玩家已在快车道');
  if (!resume && c.passive <= c.expenses) return toast('非工资收入须严格大于总支出');
  const base = fastBase(roundCash(c.passive));
  const oldDream = fastDream(p);
  open(resume?'接续快车道':'进入财富快车道', `
    ${dreamFields(p)}
    ${resume ? `${input('passive','出圈时的非工资收入', Math.max(0,c.passive))}
      ${input('balance','现在的手头现金',p.cash)}
      ${input('settledThrough','已结清到外圈第几回合（未编号可填 0）',0,'min="0" step="1"')}
      <details><summary>已有回合与桌面标记</summary>
      <label>该梦想已有的加价标记（留空沿用已记录数量）<input name="marks" type="number" min="0" step="1" placeholder="${oldDream?.marks || 0}"></label>
      <label><input name="charity" type="checkbox"> 已取得外圈慈善掷骰资格</label>
      </details>
      <div id="resumeBusinesses"></div>
      <button type="button" class="alt" id="addResumeBusiness">＋ 已购企业</button>
      <p class="muted">填入现在的现金和已经成交的企业。确认后直接接续，历史款项无需重新入账。</p>`
    : `<div class="notice">${row('出圈时的非工资收入',c.passive)}${row('交回银行的内圈现金',p.cash)}${row('立即领取的起始现金',base,true)}${row('胜利所需的现金流量日收入',base+FAST_TRACK_GOAL)}</div>
      <label><input name="verified" type="checkbox" required> 已经审计师核对，现在是该玩家回合开始</label>`}
    <p class="muted">非工资收入四舍五入到千元后乘以 100。</p>`,d => {
    if (!resume && (calc(p).passive <= calc(p).expenses || !d.has('verified'))) throw Error('请先核对出圈条件与回合');
    const passive = fastAmount(resume?num(d,'passive'):roundCash(calc(p).passive),'出圈非工资收入');
    const initial = fastAmount(fastBase(passive),'初始收入');
    const balance = resume?fastAmount(num(d,'balance'),'当前现金'):initial;
    const previousCash = p.cash;
    const settledThrough = resume?num(d,'settledThrough'):0;
    if (!Number.isSafeInteger(settledThrough) || settledThrough<0) throw Error('已结清回合须为非负整数');
    const track = {passive, previousCash, settledThrough, resumed:resume, charity:resume && d.has('charity'), businesses:[], settlements:[]};
    for (const index of d.getAll('resumeBusiness')) addFastBusiness(track,fastBusiness(d,index));
    const marks = d.get('marks');
    if (marks != null && marks !== '' && (!Number.isSafeInteger(Number(marks)) || Number(marks)<0)) throw Error('加价标记须为非负整数');
    commit(resume?`接续快车道 · 现金 ${money(balance)} · 基准收入 ${money(initial)} · 已购企业 ${track.businesses.length} 家 · 新增月现金流 ${money(fastGrowth(track))}`
      :`进入快车道 · 交回 ${money(previousCash)} · 入场领取 ${money(initial)}`, () => {
      const dream = saveDreamChoice(p,d);
      if (marks != null && marks !== '') {
        fastAmount(dream.price * (1 + Number(marks)),'梦想价格');
        dream.marks = Number(marks);
      }
      p.fastTrack = track;
      p.cash = balance;
      checkFastWin(p,'business');
    });
  });
  fillKnownDreamPrice();
  if (resume) {
    let index = 0;
    $('#addResumeBusiness').onclick = () => {
      const suffix = '-' + ++index;
      const section = document.createElement('fieldset');
      section.innerHTML = `<legend>已购企业</legend><input type="hidden" name="resumeBusiness" value="${suffix}">${businessFields(suffix)}<button type="button" class="alt">移除这笔</button>`;
      section.querySelector('button').onclick = () => section.remove();
      $('#resumeBusinesses').append(section);
      enableVoiceInputs($('#modal'),section);
    };
  }
}

function fastActions() {
  const finished = state.winner ? 'disabled' : '';
  const options = [
    ['fastTurnForm()', '回合与骰子', '记录当前外圈回合或代掷骰子'],
    ['fastPayday()', '现金流量日', '领取或补记经过的收入'],
    ['buyFastBusinessForm()', '购买企业', '结算首付款和新增月现金流'],
    ['fastDreamForm()', '梦想', '购买自己的梦想或登记加价'],
    ['fastEventForm()', '外圈事件', '慈善、税务审计、离婚、官司']
  ];
  return options.map(([action,title,detail]) => `<button type="button" ${finished} onclick="${action}"><strong>${title}</strong><small>${detail}</small></button>`).join('');
}

function fastLedger(p) {
  const track = p.fastTrack;
  const base = fastBase(track.passive);
  let income = base;
  return `<div class="card">${row('手头现金',p.cash)}${row('出圈时的非工资收入',track.passive)}${row('初始现金流量日收入',base)}${row('当前现金流量日收入',fastIncome(track),true)}${row('现金流量日胜利目标',base+FAST_TRACK_GOAL)}
    ${dreamFields(p)}<p>掷骰 ${track.charity?'每回合可选 1、2 或 3 颗':'默认 2 颗'}</p>
    <h3>企业投资</h3>
    ${track.businesses.length?track.businesses.map(b => {
      income = roundCash(income + b.flow);
      return `<div class="asset"><strong>${esc(b.name)}</strong> · 格 ${esc(b.space)}
        ${row('首付款',b.down)}${row('新增月现金流',b.flow)}${row('购入后现金流量日收入',income,true)}</div>`;
    }).join(''):'<p class="muted">暂无已购企业</p>'}
    <h3>现金流量日记录</h3>
    ${track.settlements.length?track.settlements.map(s => row(`外圈第 ${s.turn} 回合 · 第 ${s.occurrence} 次`,s.amount)).join(''):'<p class="muted">暂无领取记录</p>'}</div>`;
}

function fastTile(p) {
  const growth = fastGrowth(p.fastTrack);
  const dream = fastDream(p);
  return `<div class="rat-progress fast-progress">
    <div class="rat-caption"><span>现金流量日收入</span><strong>${money(fastIncome(p.fastTrack))}</strong></div>
    <div class="rat-caption"><span>新增月现金流</span><strong>${money(growth)} / ${money(FAST_TRACK_GOAL)}</strong></div>
    <progress aria-label="快车道获胜进度" max="${FAST_TRACK_GOAL}" value="${Math.min(growth, FAST_TRACK_GOAL)}"></progress>
    ${dream?`<small>梦想 · ${esc(dream.name)} · ${money(dreamPrice(dream))}</small>`:''}
    </div>`;
}

function fastPayday(id=state.active) {
  const p = state.players.find(account => account.id === id);
  if (!p?.fastTrack || state.winner) return;
  state.active = p.id;
  persist();
  const track = p.fastTrack;
  const settledThrough = track.settledThrough || 0;
  const current = fastRound(track);
  const paid = track.settlements.some(s => s.turn===current && s.occurrence===1);
  const amountLabel = money(fastIncome(track));
  open('现金流量日', `<div class="notice">${row('当前每次可领',fastIncome(track),true)}</div>
    <p>外圈第 <strong>${current}</strong> 回合 · ${paid?'本回合首笔已入账':'经过或停在现金流量日时领取'}</p>
    <details ${paid?'open':''}>
    <summary>修改回合、同回合多次经过或补领</summary>
    <div class="fields"><label>对应的外圈回合<input name="turn" required type="number" value="${current}" min="${settledThrough+1}" step="1"></label>
    ${input('occurrence','本回合第几次经过或停在现金流量日',1,'min="1" step="1"')}</div>
    <label>补领金额（若与当前收入不同，按当时账本填写）<input name="historical" type="number" min="0" step="0.01"></label>
    <p class="muted">同一外圈回合内的同一次经过或停留，只能入账一次。${settledThrough?' 接续前已结清至第 '+settledThrough+' 回合。':''}</p></details>`,d => {
    const turn = num(d,'turn');
    const occurrence = num(d,'occurrence');
    if (![turn,occurrence].every(n => Number.isSafeInteger(n) && n>0)) throw Error('回合和次数须为正整数');
    if (turn<=settledThrough) throw Error('该回合已在接续时结清');
    const historical = d.get('historical');
    const amount = historical === '' ? fastIncome(track) : fastAmount(Number(historical),'补领');
    commit(`现金流量日${historical === ''?'结算':'补领'} · 外圈第 ${turn} 回合第 ${occurrence} 次 · ${money(amount)}`, () => {
      if (track.settlements.some(s => s.turn===turn && s.occurrence===occurrence)) throw Error('这次现金流量日已经入账');
      p.cash = fastAmount(roundCash(p.cash + amount),'结算后现金');
      track.settlements.push({turn, occurrence, amount});
      track.round = Math.max(current,turn);
    });
  },{track:'fast'});
  $('#form .dialog-save').textContent = paid?'确认结算':'领取 '+amountLabel;
}

function fastRound(track) {
  return track.settlements.reduce((latest,s) => Math.max(latest,s.turn),
    Math.max(track.round || 1, (track.settledThrough || 0)+1));
}

function fastTurnForm() {
  const p = player();
  if (!p?.fastTrack || state.winner) return;
  const track = p.fastTrack;
  const round = fastRound(track);
  const diceOptions = track.charity ? [1,2,3] : [2];
  open('回合与骰子', `<div class="notice">外圈第 <strong>${round}</strong> 回合</div>
    <p>可以用实体骰子，也可以在这里掷一次，再在棋盘上移动。</p>
    <div class="dice-controls">${diceOptions.map(n => `<button type="button" data-dice="${n}">掷 ${n} 颗</button>`).join('')}</div>
    <p class="dice-result" id="boardRollResult" role="status"></p>
    <button type="button" class="alt" id="nextFastTurn">进入该玩家的下一回合</button>`,null,{track:'fast'});
  const form = $('#form');
  function renderRoll(roll) {
    $('#boardRollResult').textContent = '骰子 ' + roll.join('、') + ' · 共 ' + sum(roll) + ' 格';
    form.querySelectorAll('[data-dice]').forEach(button => { button.disabled = true; });
  }
  if (track.roll?.round===round) renderRoll(track.roll.values);
  form.querySelectorAll('[data-dice]').forEach(button => {
    button.onclick = () => {
      if (player()!==p || state.winner || track.roll?.round===round) return;
      const count = Number(button.dataset.dice);
      const values = Array.from({length:count}, () => 1 + Math.floor(Math.random()*6));
      commit(`外圈掷骰 · 第 ${round} 回合 · ${values.join('、')} · 共 ${sum(values)} 格`, () => {
        track.round = round;
        track.roll = {round,values};
      });
      fastTurnForm();
      playBoardCue('dice',count);
    };
  });
  $('#nextFastTurn').onclick = () => {
    if (player()!==p || state.winner || round>=Number.MAX_SAFE_INTEGER) return;
    commit('开始外圈第 '+(round+1)+' 回合', () => { track.round = round+1; });
    fastTurnForm();
  };
}

function fastDebit(p, amount) {
  if (amount > p.cash) throw Error('手头现金不足');
  debit(p,amount);
}

function buyFastBusinessForm() {
  const p = player();
  open('购买快车道企业', `${businessFields()}
    <div class="notice" id="fastBusinessQuote" aria-live="polite"></div>
    <label><input type="checkbox" required name="verified"> 已落在此格，且已满足格子上的成交条件（如掷骰成功）</label>`, d => {
    if (!d.has('verified')) throw Error('请核对该企业的成交条件');
    const business = fastBusiness(d);
    commit(`购入快车道企业 ${business.name} · 格 ${business.space} · 首付 ${money(business.down)} · 新增月现金流 ${money(business.flow)}`, () => {
      if (business.down>p.cash) throw Error('手头现金不足');
      addFastBusiness(p.fastTrack,business);
      fastDebit(p,business.down);
      checkFastWin(p,'business');
    });
  },{track:'fast'});
  const form = $('#form');
  function quote() {
    const down = Number(form.elements.down.value);
    const flow = Number(form.elements.flow.value);
    $('#fastBusinessQuote').innerHTML = down>p.cash ? '<strong>手头现金不足</strong>'
      : row('成交后手头现金',roundCash(p.cash-down))+row('成交后现金流量日收入',roundCash(fastIncome(p.fastTrack)+flow),true);
  }
  form.oninput = quote;
  quote();
}

function fastDreamForm() {
  const p = player();
  const own = fastDream(p);
  const others = (state.dreams || []).filter(d => d.key !== p.dream);
  open('梦想', `${own?`<div class="notice"><strong>${esc(own.name)}</strong>${row('原价',own.price)}${row('当前价格',dreamPrice(own),true)}<small>已有 ${own.marks} 个加价标记。落在自己的梦想格并买下即可获胜。</small></div>
    <button type="button" id="buyOwnDream">我已落在自己的梦想格 · 购买</button>`:''}
    ${others.length?`<h3>登记他人梦想的加价</h3><label>落到的梦想<select name="target">${others.map(d => `<option value="${esc(d.key)}">${esc(d.name)} · ${money(dreamPrice(d))}</option>`).join('')}</select></label>
      ${input('paid','本次实际支付现金（按桌面裁定）')}
      <p class="muted">确认本次应加价后登记一个标记。系统将加一个原价，并按填写金额扣款。</p>`
    :'<p class="muted">暂无可加价的他人梦想。可先从内圈玩家菜单登记开局梦想。</p>'}
    <h3>其他梦想</h3><button type="button" class="alt" onclick="buyOtherDreamForm()">购买未被选定的梦想</button>`, others.length ? d => {
      const dream = others.find(target => target.key === d.get('target'));
      if (!dream) throw Error('请选择他人的梦想');
      const paid = fastAmount(num(d,'paid'),'梦想支付');
      commit(`他人梦想加价 · ${dream.name} · 增加 ${money(dream.price)} · 支付 ${money(paid)}`, () => {
        fastAmount(dreamPrice(dream)+dream.price,'加价后梦想');
        fastDebit(p,paid);
        dream.marks++;
      });
    } : null,{track:'fast'});
  if (others.length) $('#form .dialog-save').textContent = '确认加价';
  if (own) $('#buyOwnDream').onclick = () => {
    open('购买自己的梦想', `<p>${esc(own.name)} · 需支付 <strong>${money(dreamPrice(own))}</strong>。成交后本局结束。</p>`,
      () => commit(`买下自己的梦想 ${own.name} · ${money(dreamPrice(own))}`, () => {
        fastDebit(p,dreamPrice(own));
        checkFastWin(p,'dream');
      }),{track:'fast'});
  };
}

function buyOtherDreamForm() {
  const p = player();
  open('购买未被选定的梦想', `<label>梦想名称<input name="name" required maxlength="100"></label>${input('price','实付价格',0,'min="0.01" step="0.01"')}<p class="muted">仅在落在这个未被任何玩家选定的梦想格时办理。</p>`,d => {
    const name = fastText(d.get('name'),'梦想名称');
    const price = fastAmount(num(d,'price'),'梦想价格',0.01);
    if ((state.dreams || []).some(dream => dream.key === fastKey(name))) throw Error('这是已选定的梦想，请使用对应的梦想操作');
    commit(`购买其他梦想 · ${name} · ${money(price)}`, () => fastDebit(p,price));
  },{track:'fast'});
}

function fastEventForm() {
  const p = player();
  const events = {audit:'税务审计', court:'官司', divorce:'离婚', charity:'慈善'};
  const half = roundCash(p.cash/2);
  open('快车道事件', `<label>落到的事件<select name="event">
    <option value="audit">税务审计 · 扣 ${money(half)}</option>
    <option value="court">官司 · 扣 ${money(half)}</option>
    <option value="divorce">离婚 · 清空现金 ${money(p.cash)}</option>
    ${p.fastTrack.charity?'':'<option value="charity">慈善 · 按实物格支付</option>'}
    </select></label><div id="fastCharityAmount" hidden>${input('amount','按棋盘填写慈善金额')}</div>
    <p class="muted">取得慈善资格后，余下回合可选掷 1、2 或 3 颗骰子。</p>`,d => {
    const kind = d.get('event');
    if (!Object.hasOwn(events,kind)) throw Error('请选择外圈事件');
    if (kind==='charity' && p.fastTrack.charity) throw Error('这位玩家已取得慈善资格');
    const amount = kind==='divorce'?p.cash:kind==='charity'?fastAmount(num(d,'amount'),'慈善'):roundCash(p.cash/2);
    commit(`快车道${events[kind]} · 支付 ${money(amount)}`, () => {
      fastDebit(p,amount);
      if (kind==='charity') p.fastTrack.charity = true;
    });
  },{track:'fast'});
  $('#form').elements.event.onchange = event => { $('#fastCharityAmount').hidden = event.target.value !== 'charity'; };
}

function validateFastTrack(s) {
  const dreams = s.dreams === undefined ? [] : s.dreams;
  if (!Array.isArray(dreams)) throw Error('开局梦想数据无效');
  const keys = new Set();
  for (const dream of dreams) {
    if (!dream || dream.key !== fastKey(fastText(dream.name,'梦想')) || keys.has(dream.key) ||
        !Number.isSafeInteger(dream.marks) || dream.marks<0) throw Error('开局梦想数据无效');
    fastAmount(dream.price,'梦想原价',0.01);
    fastAmount(dreamPrice(dream),'当前梦想价格');
    keys.add(dream.key);
  }

  const occupied = new Set();
  for (const p of s.players) {
    if (p.dream !== undefined && !keys.has(p.dream)) throw Error('玩家梦想数据无效');
    if (p.fastTrack === undefined) continue;
    const track = p.fastTrack;
    if (!track || !keys.has(p.dream) || !Array.isArray(track.businesses) ||
        !Array.isArray(track.settlements) || typeof track.charity !== 'boolean') throw Error('快车道账本无效');
    const settledThrough = track.settledThrough ?? 0;
    if (!Number.isSafeInteger(settledThrough) || settledThrough<0) throw Error('已结清回合无效');
    if (track.round !== undefined && (!Number.isSafeInteger(track.round) || track.round<=settledThrough)) throw Error('外圈回合无效');
    if (track.roll !== undefined) {
      const {round,values} = track.roll || {};
      if (!Number.isSafeInteger(round) || round<=settledThrough || round>fastRound(track) ||
          !Array.isArray(values) || (track.charity?values.length<1||values.length>3:values.length!==2) ||
          !values.every(value => Number.isInteger(value) && value>=1 && value<=6)) throw Error('掷骰记录无效');
    }
    if (track.resumed !== undefined && typeof track.resumed !== 'boolean') throw Error('接续状态无效');
    fastAmount(track.passive,'出圈非工资收入');
    fastAmount(track.previousCash,'出圈前现金');
    for (const b of track.businesses) {
      const key = fastKey(fastText(b?.space,'棋盘格编号'));
      if (occupied.has(key)) throw Error('同一企业格存在重复归属');
      occupied.add(key);
      fastText(b.name,'企业名称');
      fastAmount(b.down,'首付款');
      fastAmount(b.flow,'企业月现金流');
    }
    fastAmount(fastIncome(track),'现金流量日收入');
    const paid = new Set();
    for (const item of track.settlements) {
      if (!item || ![item.turn,item.occurrence].every(n => Number.isSafeInteger(n) && n>0) || item.turn<=settledThrough) throw Error('现金流量日记录无效');
      const key = item.turn + ':' + item.occurrence;
      if (paid.has(key)) throw Error('现金流量日记录重复');
      paid.add(key);
      fastAmount(item.amount,'现金流量日');
    }
  }

  if (s.winner != null) {
    const winner = s.players.find(p => p.id === s.winner.playerId);
    if (!winner?.fastTrack || !['business','dream'].includes(s.winner.reason) ||
        (s.winner.reason==='business' && fastGrowth(winner.fastTrack)<FAST_TRACK_GOAL)) throw Error('获胜记录无效');
  }
  return s;
}
