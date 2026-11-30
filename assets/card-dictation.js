const CARD_NUMBER = '[-−负+正]?(?:[0-9零〇一二两三四五六七八九十百千万亿]+)(?:[点.][0-9零〇一二两三四五六七八九]+)?';

function parseCardSpeech(transcript, deck) {
  const text = transcript.normalize('NFKC').trim()
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
    .replace(/\s+/g, '')
    .replace(/(?<=每)(?:古|骨)(?=价|买|卖|售|报|分红|月|[零〇一二两三四五六七八九十百千万亿0-9])/g,'股')
    .replace(/([零〇一二两三四五六七八九十百千万亿0-9])(?:古|骨)(?=[，,。；;]|$|变|拆|并)/g,'$1股')
    .replace(/(?:月现留|月现流儿|月现金留)/g,'月现金流').replace(/没股(?=价|买价|卖价|[0-9零〇一二两三四五六七八九十])/g,'每股');
  const group = text.match(/小生意|小买卖|大买卖|大生意|额外支出|市场风云/)?.[0]
    ?.replace('小买卖','小生意').replace('大生意','大买卖');
  const compact = value => value.toUpperCase().replace(/[\s，,。.:：、·()（）]/g, '');
  const spoken = compact(text)
    .replace(/MYT(?:4|FOUR|FOR|四)(?:YOU|优|U)/g,'MYT4U')
    .replace(/OK(?:4|FOUR|FOR|四)(?:YOU|优|U)/g,'OK4U')
    .replace(/ON(?:2|TWO|TO|二)(?:YOU|优|U)/g,'ON2U')
    .replace(/GRO(?:4|FOUR|FOR|四)US/g,'GRO4US')
    .replace(/(?:TWO|2|二)BIG/g,'2BIG');
  const amount = raw => {
    if (!raw) return undefined;
    const expanded=raw.replace(/([亿万千百])([一二两三四五六七八九1-9])$/,(_,unit,digit)=>{
      const next={亿:'千万',万:'千',千:'百',百:'十'};
      return unit+digit+next[unit];
    });
    const value = speechNumber(expanded.replace(/^−/,'-').replace(/^正/,''));
    if (value === null || !Number.isFinite(Number(value)) || Math.abs(Number(value))>1e12) throw Error('金额没有听清，请核对识别文字。');
    return Number(value);
  };
  const read = label => {
    const pattern = new RegExp('(?:'+label+')[：:，,]*(?:为|是|等于)?[：:，,]*[$￥]?('+CARD_NUMBER+')','g');
    const values = [...new Set([...text.matchAll(pattern)].map(match=>amount(match[1])))];
    if(values.length>1)throw Error('同一栏听到了不同金额，请核对识别文字。');
    return values[0];
  };
  const titleOf = card => card.assetName || card.name.split(' · ')[0];
  const isMarket = group==='市场风云'||/拆股|并股|股票拆分|股票合并/.test(text)||/出售|卖出|收购|买家出价/.test(text)&&(!group||group==='市场风云');
  const available = deck.filter(card=>!group||card.group===group);
  const knownSymbols = [...new Set(deck.map(card=>card.symbol).filter(Boolean))];
  const symbol = knownSymbols.find(code=>spoken.includes(code))
    || text.match(/(?:股票代码|股票)[：:]?([A-Z][A-Z0-9.\-]{1,11})(?=每|股|[，,。；;：:]|$)/i)?.[1]?.toUpperCase();
  const title = text.replace(/^(?:这(?:是|张|张是))?(?:卡片类别[：:]?)?(?:小生意|小买卖|大买卖|大生意|额外支出|市场风云)(?:卡|牌)?[：:，,。]?/,'')
    .replace(/^(?:卡片名称|项目名称|资产名称|卡名|名称)[：:]/,'')
    .split(/[，,。；;：:]|总成本|总价|首付|贷款本金|每股|月净现金流|月现金流|每月|金额|花费|共计|支付|价值/)[0]
    .replace(/[$￥]?[-+]?\d+(?:\.\d+)?(?:美元|美金|元|块钱)?$/,'');
  const price = read('每股买入价|每股出售价|每股报价|每股价格|每股价|每股买价|每股卖价|每股售价|买入价|卖出价|每股(?!每月|月|分红)|股价');
  const qty = read('买入股数|出售股数|股票数量|股数|数量')
    ?? amount(text.match(new RegExp('(?:买入|购买|卖出|出售)('+CARD_NUMBER+')股'))?.[1]);
  if(qty!==undefined&&(!Number.isSafeInteger(qty)||qty<=0))throw Error('股数需要是正整数。');

  if(isMarket){
    if(!symbol)throw Error('市场风云请念出股票代码。');
    const ratio=text.match(new RegExp('('+CARD_NUMBER+')股[，,]*(?:变成?|拆成|拆为|合并成|合成|并成?|换成|转为)[，,]*('+CARD_NUMBER+')股'));
    if(ratio){
      const from=amount(ratio[1]),to=amount(ratio[2]);
      if(![from,to].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('请核对拆并股比例。');
      return {action:'split',group:'市场风云',name:symbol+' · 股票拆并',symbol,from,to};
    }
    if(price>0&&/出售|卖出|收购|买家出价|报价/.test(text))return {action:'sell',group:'市场风云',name:symbol+' · 股票出售报价',symbol,price,qty};
    throw Error('请念「股票代码、一股变两股」或「股票代码、每股卖价」。');
  }

  if(available.some(card=>card.action==='pension'&&spoken.includes('养老保险')))return {action:'pension',id:'pension-insurance'};
  const expense = available.find(card=>card.action==='expense'&&spoken.includes(compact(titleOf(card))));
  if(group==='额外支出'||expense||!group&&!symbol&&/花费|罚款|一次性支出/.test(text)){
    const value = read('金额|共计|花费|支付|支出|罚款|费用')
      ?? amount(text.match(new RegExp('('+CARD_NUMBER+')(?:美元|美金|元|块钱|块)[。！!，,]?$'))?.[1])
      ?? expense?.amount;
    const name = expense ? titleOf(expense) : title.replace(new RegExp(CARD_NUMBER+'(?:美元|美金|元|块钱|块)$'),'');
    if(!name||!(value>0))throw Error('请念额外支出的名称和金额。');
    return {action:'expense',group:'额外支出',name,amount:value};
  }

  if(symbol||/股票|优先股/.test(text)){
    if(!symbol)throw Error('股票卡请念出股票代码，例如 M Y T 4 U。');
    const template=available.find(card=>card.action==='buy'&&card.symbol===symbol&&(price===undefined||card.price===price));
    const uniquePrice=available.filter(card=>card.action==='buy'&&card.symbol===symbol).length===1?template?.price:undefined;
    if(!((price??uniquePrice)>0))throw Error('请念出股票每股买价。');
    const dividend=read('每股每月分红|每股月分红|每月每股分红|月分红|每股分红|每月股利')
      ?? (/无分红|无股利/.test(text)?0:template?.dividend);
    return {action:'buy',group:group||'小生意',type:'股票',name:symbol,symbol,price:price??uniquePrice,qty,dividend};
  }

  const cost=read('总成本|购买成本|总价|购入价|成本');
  const loan=read('附带贷款本金|抵押贷款本金|贷款本金|附带贷款|贷款|抵押|负债');
  const upfront=read('首付款|首付|首期|投入');
  const flow=read('每月净现金流|每个月净现金流|月净现金流|每月现金流|月现金流|每月净收入|每月净收益');
  const candidates=available.filter(card=>card.action==='buy'&&card.type!=='股票'&&spoken.includes(compact(titleOf(card))));
  const templates=candidates.filter(card=>(cost===undefined||cost===card.cost)&&(loan===undefined||loan===card.debt)
    &&(upfront===undefined||upfront===card.cost-card.debt)&&(flow===undefined||flow===card.flow));
  const template=templates.length===1?templates[0]:null;
  if(templates.length>1)throw Error('有多张同名卡，请补念首付或总成本。');
  const name=template?titleOf(template):title;
  const type=template?.type||(/房产|住宅|公寓|楼|房屋|别墅/.test(name)?'房地产':/企业|生意|商铺|店|项目|合伙|份额|业务|中心|工厂/.test(name)?'企业':'');
  const debt=loan??(cost!==undefined&&upfront!==undefined?cost-upfront:undefined)??template?.debt??(/全款|无贷款/.test(text)?0:undefined);
  const total=cost??(upfront!==undefined&&debt!==undefined?upfront+debt:undefined)??template?.cost;
  if(!name||total===undefined&&upfront===undefined&&flow===undefined)throw Error('请念卡片名称和金额，例如「大买卖，社区充电站，首付三万元，贷款八万五千元，月现金流一千五百五十元」。');
  if(total!==undefined&&total<=0||debt!==undefined&&debt<0||debt!==undefined&&total!==undefined&&debt>total
    ||upfront!==undefined&&total!==undefined&&debt!==undefined&&upfront!==total-debt)throw Error('总成本、首付和贷款对不上，请核对卡片。');
  return {action:'buy',group:group||template?.group||'小生意',name,type,cost:total,debt,flow:flow??template?.flow};
}
