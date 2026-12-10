export function answerFromTranscripts(pool, question) {
  const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase();
  const compact = value => normalize(value).replace(/[^\p{L}\p{N}]/gu, '');
  const q = normalize(question);
  const groups = [
    ['主鍵','主索引鍵','primary key','pk'], ['外鍵','外部索引鍵','foreign key','fk'],
    ['資料庫','database'], ['資料表','table'], ['欄位','column'], ['資料列','row'],
    ['交換器','交換機','switch'], ['mac位址','mac地址','mac address','實體位址','物理位址'],
    ['mac table','mac位址表','mac表','mac address table'],
    ['網卡','網路介面卡','nic'], ['轉送','轉發','forwarding'],
    ['跳轉','跳转','跳到','跳至','seek'],
    ['order by','排序'], ['where','篩選條件','過濾條件'], ['select','選取資料','選擇資料'],
    ['建構子','構造函數','constructor'], ['物件導向','object oriented','oop'],
    ['封裝','encapsulation'], ['繼承','inheritance'], ['多型','polymorphism']
  ];
  const has = (text, term) => {
    if (/^[a-z0-9 ]+$/i.test(term)) {
      const pattern = term.trim().replace(/ +/g, '\\s+');
      return new RegExp('(?:^|[^a-z0-9])' + pattern + '(?:$|[^a-z0-9])', 'i').test(text);
    }
    return compact(text).includes(compact(term));
  };
  const stop = new Set('這 那 的 是 什麼 為什麼 如何 怎麼 怎樣 哪些 有哪些 有 以及 與 和 跟 差別 不同 請 幫 我 可以 說明 解釋 介紹 舉例 整理 重點 概念 核心觀念 課程 這堂課 這門課 本課程 內容 使用 用途 意思 作用 定義 比較 怎麼辦 一下 能 會 嗎 呢 之間 分別 在 中 對 進行 有關 的話 是什麼 and or the a an what how is are of to for in explain please difference between'.split(' '));
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-TW', { granularity: 'word' }) : null;
  const terms = new Set((segmenter ? [...segmenter.segment(q)].filter(x=>x.isWordLike).map(x=>x.segment) : q.match(/[a-z0-9]+|\p{Script=Han}+/gu) ?? [])
    .map(normalize).filter(t => t.length >= 2 && !stop.has(t)));
  const activeGroups = groups.filter(g => g.some(t => has(q,t)));
  // Remove component tokens of recognized technical phrases to avoid loose matches.
  for (const g of activeGroups) for (const t of terms) {
    if (g.some(a => has(normalize(a),t))) terms.delete(t);
  }
  const overview = /^(?:(?:請|幫我|請幫我)?整理)?(?:這堂課|這門課|本課程)?(?:的)?(?:核心觀念|重點|摘要|概念|內容)(?:是什麼|有哪些|整理)?$/.test(compact(q));
  const candidates = (Array.isArray(pool)?pool:[]).filter(s => s?.id && s.videoId && typeof s.text === 'string' && s.text.trim() && Number.isFinite(s.startSec) && s.startSec >= 0);
  const ranked = candidates.map(s => {
    const title = normalize(s.title);
    const keywords = (Array.isArray(s.keywords)?s.keywords:[]).filter(k=>typeof k==='string').map(normalize).join(' ');
    const body = normalize(s.text);
    const scoreTerm = alternatives => (alternatives.some(t=>has(keywords,t)) ? 8 : 0) +
      (alternatives.some(t=>has(title,t)) ? 5 : 0) + (alternatives.some(t=>has(body,t)) ? 3 : 0);
    return {s,score:activeGroups.reduce((n,g)=>n+scoreTerm(g)*2,0)+[...terms].reduce((n,t)=>n+scoreTerm([t]),0)};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.s.startSec-b.s.startSec||String(a.s.id).localeCompare(String(b.s.id)));
  const seen = new Set();
  const best = (overview ? candidates.slice().sort((a,b)=>a.startSec-b.startSec) : ranked.map(x=>x.s))
    .filter(s=>{if(seen.has(s.id))return false;seen.add(s.id);return true;}).slice(0,overview?6:4);
  const citations = best.map(s=>({segmentId:s.id,videoId:s.videoId,title:s.title||'課程片段',startSec:Math.floor(s.startSec),text:s.text.trim().slice(0,1200)}));
  const time = sec=>Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  return {answer:citations.length?'依照課程逐字稿：\n'+citations.map(c=>'【'+time(c.startSec)+' '+c.title+'】'+c.text).join('\n'):'目前提供的課程逐字稿找不到足夠依據回答這個問題。請換個問法，或先查看課程影片。',status:citations.length?'answered':'no_match',citations,mode:'retrieval'};
}
