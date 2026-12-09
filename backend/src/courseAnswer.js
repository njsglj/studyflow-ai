export function answerFromTranscripts(pool, question) {
  const normalize = value =>
    String(value)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');

  const query = normalize(question);

  const aliases = Object.assign(Object.create(null), {
    '主鍵': [
      'primary key',
      'pk',
      '主索引鍵'
    ],
    '外鍵': [
      'foreign key',
      'fk',
      '外部索引鍵'
    ],
    '資料庫': ['database'],
    '資料表': ['table'],
    '欄位': ['column'],
    '資料列': ['row'],
    '交換器': ['switch', '交換機'],
    'MAC': [
      'mac address',
      '實體位址',
      '物理位址'
    ],
    'MAC Table': [
      'mac address table',
      'mac位址表',
      'mac表'
    ],
    '網卡': [
      '網路介面卡',
      'nic'
    ],
    '轉送': [
      '轉發',
      'forwarding'
    ],
    'ORDER BY': ['排序'],
    'WHERE': [
      '篩選條件',
      '過濾條件'
    ],
    'SELECT': [
      '選取資料',
      '選擇資料'
    ]
  });

  const overview =
    /^(這堂課|這門課|本課程)?(的)?(核心觀念|重點|摘要|概念|內容)(是什麼|有哪些|整理)?$/
      .test(query);

  const ranked = pool
    .map(s => {
      const concepts = [...new Set(s.keywords)];

      const hits = concepts.filter(k =>
        [k, ...(aliases[k] || [])]
          .some(v => {
            const n = normalize(v);

            return n.length >= 2 && (
              /^[a-z0-9]+$/i.test(v)
                ? new RegExp(
                    '(?:^|[^a-z0-9])' +
                    v.toLowerCase() +
                    '(?:$|[^a-z0-9])',
                    'i'
                  ).test(
                    question.normalize('NFKC')
                  )
                : query.includes(n)
            );
          })
      );

      const score = hits.reduce(
        (sum, k) =>
          sum + normalize(k).length + 4,
        0
      );

      return {
        ...s,
        score,
        hits
      };
    })
    .filter(s => s.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.startSec - b.startSec
    );

  const best = overview
    ? pool.slice().sort(
        (a, b) => a.startSec - b.startSec
      )
    : ranked.slice(0, 2);

  const timestamp = sec =>
    Math.floor(sec / 60) +
    ':' +
    String(sec % 60).padStart(2, '0');

  const answer = best.length
    ? '依照課程逐字稿：' +
      best.map(s =>
        '【' +
        timestamp(s.startSec) +
        ' ' +
        s.title +
        '】' +
        s.text
      ).join(' ') +
      '（以上為課程片段引用。）'
    : '目前提供的課程逐字稿找不到足夠依據回答這個問題。請換個問法，或先查看課程影片。';

  return {
    answer,
    status: best.length
      ? 'answered'
      : 'no_match',
    citations: best.map(
      ({ id, videoId, title, startSec, text }) => ({
        segmentId: id,
        videoId,
        title,
        startSec,
        text
      })
    )
  };
}
