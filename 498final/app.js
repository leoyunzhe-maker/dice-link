const LS_KEY = 'edkp498_final_quiz_v1';
const LEGACY_KEY = 'edkp498_final_quiz_v0';
const ROUND_SIZE = 30;
const REVIEW_SLOTS = 15;      // max review (previously-wrong) items placed first; rest filled with unseen
const MASTER_STREAK = 2;      // a wrong question retires after this many consecutive correct answers

function freshState() {
  return {
    totalAnswered: 0,
    roundsCompleted: 0,
    tagStats: {},            // tag -> {correct, wrong}
    wrongQuestionIds: [],    // cumulative: ever answered wrong
    qStats: {},              // id -> {seen, correct, wrong, streak}
    lastRound: { ids: [], correct: [], wrong: [] }
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return Object.assign(freshState(), JSON.parse(raw));
    // migrate cumulative stats from the old version so history isn't lost
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const l = JSON.parse(legacy);
      const s = freshState();
      s.totalAnswered = l.totalAnswered || 0;
      s.tagStats = l.tagStats || {};
      s.wrongQuestionIds = l.wrongQuestionIds || [];
      // seed review queue: anything previously wrong needs 2 correct answers to retire
      for (const id of s.wrongQuestionIds) s.qStats[id] = { seen: 1, correct: 0, wrong: 1, streak: 0 };
      return s;
    }
  } catch (e) {}
  return freshState();
}
function saveState(s) { localStorage.setItem(LS_KEY, JSON.stringify(s)); }

let STATE = loadState();
let ALL_QUESTIONS = [];
let BANK = [];
function includeLow() { return localStorage.getItem('edkp498_final_low') === '1'; }
function applyFilter() { ALL_QUESTIONS = includeLow() ? BANK : BANK.filter(q => !q.low); }
let MODE = { type: 'mix' };   // 'mix' | 'chapter'(topic) | 'exam'
const TOPIC_LABELS = {
  'L10-11': '逆境与转型', 'L12': '运动心理咨询', 'L13': '正念与意象', 'L14': '目标与自我对话',
  'L15': '焦虑', 'L16': '自信', 'L17': '韧性', 'L18': '动机', 'L19': '心理健康'
};
const TOPIC_ORDER = ['L10-11', 'L12', 'L13', 'L14', 'L15', 'L16', 'L17', 'L18', 'L19'];
function modePool() {
  if (MODE.type === 'chapter') return ALL_QUESTIONS.filter(q => q.topic === MODE.topic);
  return ALL_QUESTIONS;
}
function modeRoundSize() {
  if (MODE.type === 'chapter') return 15;
  if (MODE.type === 'exam') return 60;
  return ROUND_SIZE;
}
let queue = [];
let qIndex = 0;
let sessionCorrect = 0;
let sessionTotal = 0;
let answeredCurrent = false;

const el = (id) => document.getElementById(id);

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function needsReview(id) {
  const s = STATE.qStats[id];
  return !!s && s.wrong > 0 && s.streak < MASTER_STREAK;
}
function isUnseen(id) {
  const s = STATE.qStats[id];
  return !s || s.seen === 0;
}

function poolSummary() {
  const review = ALL_QUESTIONS.filter(q => needsReview(q.id)).length;
  const unseen = ALL_QUESTIONS.filter(q => isUnseen(q.id)).length;
  const mastered = ALL_QUESTIONS.length - review - unseen;
  return { review, unseen, mastered };
}

// Round composition: review items (randomly placed) + unseen; fall back to more review, then mastered.
function buildRound() {
  const SIZE = modeRoundSize();
  if (MODE.type === 'exam') {
    // 期末大模拟：按章分层抽样，不优先回炉，模拟真实卷
    const perTopic = Math.floor(SIZE / TOPIC_ORDER.length); // 6
    let extra = SIZE - perTopic * TOPIC_ORDER.length;       // 6
    const out = [];
    for (const t of TOPIC_ORDER) {
      let n = perTopic + (extra > 0 ? 1 : 0); if (extra > 0) extra--;
      out.push(...shuffle(ALL_QUESTIONS.filter(q => q.topic === t)).slice(0, n));
    }
    return shuffle(out);
  }
  const pool = modePool();
  const slots = MODE.type === 'chapter' ? Math.ceil(SIZE / 2) : REVIEW_SLOTS;
  const review = shuffle(pool.filter(q => needsReview(q.id)));
  const unseen = shuffle(pool.filter(q => isUnseen(q.id)));
  const picked = new Set();
  const out = [];
  const take = (list, n) => {
    for (const q of list) {
      if (out.length >= SIZE || n <= 0) break;
      if (picked.has(q.id)) continue;
      picked.add(q.id); out.push(q); n--;
    }
  };
  take(review, slots);
  take(unseen, SIZE - out.length);
  take(review, SIZE - out.length);
  const mastered = shuffle(pool.filter(q => !picked.has(q.id)));
  take(mastered, SIZE - out.length);
  return shuffle(out);
}

function renderChapterGrid() {
  const grid = el('chapter-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (const t of TOPIC_ORDER) {
    const pool = ALL_QUESTIONS.filter(q => q.topic === t);
    if (!pool.length) continue;
    const review = pool.filter(q => needsReview(q.id)).length;
    const unseen = pool.filter(q => isUnseen(q.id)).length;
    const mastered = pool.length - review - unseen;
    const btn = document.createElement('button');
    btn.className = 'choice-btn chapter-btn';
    let stat = unseen === pool.length ? '未开始'
      : `剩 ${unseen}${review ? ` · <span style="color:#e04040">回炉 ${review}</span>` : ''}${mastered === pool.length ? ' · ✅ 全掌握' : ''}`;
    btn.innerHTML = `<b>${t}</b> ${TOPIC_LABELS[t] || ''}<br><span class="count">${pool.length} 题 · ${stat}</span>`;
    btn.onclick = () => { MODE = { type: 'chapter', topic: t }; startRound(); };
    grid.appendChild(btn);
  }
}

function renderStartStats() {
  renderChapterGrid();
  const box = el('stats-box');
  const { review, unseen, mastered } = poolSummary();
  let html = `题库 <b>${ALL_QUESTIONS.length}</b> 题${includeLow() ? '' : `（另有 ${BANK.length - ALL_QUESTIONS.length} 道阅读细节题未启用）`} · 已完成 <b>${STATE.roundsCompleted}</b> 组 · 累计答题 <b>${STATE.totalAnswered}</b><br>`;
  html += `待回炉错题 <b style="color:#e04040">${review}</b> · 未做过 <b>${unseen}</b> · 已掌握（连对${MASTER_STREAK}次） <b style="color:#3fae5f">${mastered}</b>`;
  if (review > 0) {
    html += `<br><span style="color:#aaa">下一组会随机混入最多 ${Math.min(review, REVIEW_SLOTS)} 道回炉题</span>`;
  }
  const weak = Object.entries(STATE.tagStats)
    .map(([tag, s]) => ({ tag, ...s, rate: s.wrong / (s.correct + s.wrong) }))
    .filter(t => t.wrong > 0)
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 3);
  if (weak.length) {
    html += '<br><br>累计错得最多：<br>';
    weak.forEach(t => { html += `· ${t.tag} — 错 ${t.wrong} / 答 ${t.correct + t.wrong}<br>`; });
  }
  box.innerHTML = html;
}

function startRound() {
  queue = buildRound();
  qIndex = 0;
  sessionCorrect = 0;
  sessionTotal = 0;
  STATE.lastRound = { ids: queue.map(q => q.id), correct: [], wrong: [] };
  saveState(STATE);
  el('screen-start').classList.add('hidden');
  el('screen-end').classList.add('hidden');
  el('screen-quiz').classList.remove('hidden');
  showQuestion();
}

function showQuestion() {
  if (qIndex >= queue.length) { endRound(); return; }
  answeredCurrent = false;
  const q = queue[qIndex];
  const review = needsReview(q.id);
  const modeLabel = MODE.type === 'exam' ? '大模拟 · ' : (MODE.type === 'chapter' ? MODE.topic + ' · ' : '');
  el('progress-text').textContent = `${modeLabel}第 ${qIndex + 1} / ${queue.length} 题`;
  el('score-text').textContent = `本组正确 ${sessionCorrect} / ${sessionTotal}`;
  el('progress-bar-inner').style.width = `${(qIndex / queue.length) * 100}%`;
  el('tag-label').textContent = q.tag + (q.hard ? '  ·  🔥狠题' : '') + (review ? '  ·  回炉' : '');
  el('question-text').textContent = q.q;

  const optOrder = shuffle(q.options.map((text, i) => ({ text, isCorrect: i === q.answer })));
  const list = el('options-list');
  list.innerHTML = '';
  optOrder.forEach(opt => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.textContent = opt.text;
    btn.onclick = () => handleAnswer(btn, opt.isCorrect, q);
    list.appendChild(btn);
  });
  el('explain-box').classList.add('hidden');
  el('next-btn').classList.add('hidden');
}

function handleAnswer(btn, isCorrect, q) {
  if (answeredCurrent) return;
  answeredCurrent = true;
  sessionTotal++;
  if (isCorrect) sessionCorrect++;

  [...el('options-list').children].forEach(b => {
    b.classList.add('disabled');
    if (b === btn) b.classList.add(isCorrect ? 'correct' : 'wrong');
  });
  if (!isCorrect) {
    [...el('options-list').children].forEach(b => {
      if (b.textContent === q.options[q.answer]) b.classList.add('correct');
    });
  }

  if (!STATE.tagStats[q.tag]) STATE.tagStats[q.tag] = { correct: 0, wrong: 0 };
  const qs = STATE.qStats[q.id] || { seen: 0, correct: 0, wrong: 0, streak: 0 };
  qs.seen++;
  if (isCorrect) {
    STATE.tagStats[q.tag].correct++;
    qs.correct++; qs.streak++;
    STATE.lastRound.correct.push(q.id);
  } else {
    STATE.tagStats[q.tag].wrong++;
    qs.wrong++; qs.streak = 0;
    STATE.lastRound.wrong.push(q.id);
    if (!STATE.wrongQuestionIds.includes(q.id)) STATE.wrongQuestionIds.push(q.id);
  }
  STATE.qStats[q.id] = qs;
  STATE.totalAnswered++;
  saveState(STATE);

  let note = '';
  if (!isCorrect) note = `（这题会回炉，连续答对 ${MASTER_STREAK} 次才算过）`;
  else if (qs.wrong > 0 && qs.streak >= MASTER_STREAK) note = '（回炉题已连对 2 次，正式过关）';
  else if (qs.wrong > 0) note = `（回炉题，再连对 ${MASTER_STREAK - qs.streak} 次就过关）`;
  el('explain-box').textContent = (isCorrect ? '✅ 答对了。 ' : '❌ 答错了。 ') + q.explain + ' ' + note;
  el('explain-box').classList.remove('hidden');
  el('score-text').textContent = `本组正确 ${sessionCorrect} / ${sessionTotal}`;
  el('next-btn').classList.remove('hidden');
}

el('next-btn').onclick = () => { qIndex++; showQuestion(); };

function endRound() {
  STATE.roundsCompleted++;
  saveState(STATE);
  el('screen-quiz').classList.add('hidden');
  el('screen-end').classList.remove('hidden');

  const wrongThisRound = STATE.lastRound.wrong;
  const byTag = {};
  for (const id of wrongThisRound) {
    const q = ALL_QUESTIONS.find(x => x.id === id);
    if (!q) continue;
    byTag[q.tag] = (byTag[q.tag] || 0) + 1;
  }
  const { review, unseen, mastered } = poolSummary();
  const pct = sessionTotal ? Math.round(sessionCorrect / sessionTotal * 100) : 0;
  let html = `第 ${STATE.roundsCompleted} 组：<b>${sessionCorrect} / ${sessionTotal}</b> 正确（${pct}%）<br><br>`;
  if (wrongThisRound.length) {
    html += `本组错了 <b style="color:#e04040">${wrongThisRound.length}</b> 题，分布：<br>`;
    Object.entries(byTag).sort((a, b) => b[1] - a[1]).forEach(([t, n]) => { html += `· ${t} — ${n} 题<br>`; });
  } else {
    html += '本组全对。<br>';
  }
  html += `<br>当前待回炉 <b>${review}</b> · 未做过 <b>${unseen}</b> · 已掌握 <b>${mastered}</b><br>`;
  html += `<br><b>下一步：点下面「发给 AI 分析」，等反馈、复习完再开下一组。</b>`;
  el('end-summary').innerHTML = html;
}

function buildSummary() {
  const { review, unseen, mastered } = poolSummary();
  const tagStats = STATE.tagStats || {};
  const lines = [];
  lines.push(`EDKP498 期末自测统计 · 已做 ${STATE.totalAnswered || 0} 题 · 完成 ${STATE.roundsCompleted || 0} 组`);
  lines.push(`待回炉 ${review} · 未做 ${unseen} · 已掌握 ${mastered}`);
  const rows = Object.entries(tagStats).map(([t, v]) => [t, v.correct || 0, v.wrong || 0]).filter(r => r[1] + r[2] > 0);
  rows.sort((x, y) => (y[2] / (y[1] + y[2])) - (x[2] / (x[1] + x[2])));
  lines.push('按知识点（错/总）:');
  rows.forEach(([t, c, w]) => lines.push(`· ${t} ${w}/${c + w}`));
  const wrongIds = (STATE.lastRound && STATE.lastRound.wrong) ? STATE.lastRound.wrong : [];
  if (wrongIds.length) lines.push('本组错题: ' + wrongIds.join(', '));
  return lines.join('\n');
}

function exportReport(btn) {
  const text = buildSummary();
  const box = el('screen-end').classList.contains('hidden') ? el('report-box') : el('report-box-end');
  box.value = text; box.classList.remove('hidden');
  const done = () => { btn.textContent = '✅ 已复制，粘贴到 Telegram 发给 AI'; };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => { btn.textContent = '复制失败，长按下面文本框手动复制'; });
  } else { box.select(); try { document.execCommand('copy'); done(); } catch (e) { btn.textContent = '长按下面文本框手动复制'; } }
}

el('restart-btn').onclick = () => {
  el('screen-end').classList.add('hidden');
  el('screen-start').classList.remove('hidden');
  renderStartStats();
};

el('start-btn').onclick = () => { MODE = { type: 'mix' }; startRound(); };
el('exam-btn').onclick = () => {
  MODE = { type: 'exam' };
  if (confirm('期末大模拟：60 题，按章分层随机抽，模拟真实考卷。开始？')) startRound();
};
el('export-btn').onclick = () => exportReport(el('export-btn'));
el('export-btn-end').onclick = () => exportReport(el('export-btn-end'));

el('reset-btn').onclick = () => {
  if (confirm('确定要清空所有答题历史和统计吗？这个操作不能撤销。')) {
    localStorage.removeItem(LS_KEY);
    localStorage.removeItem(LEGACY_KEY);
    STATE = freshState();
    renderStartStats();
  }
};

fetch('questions.json')
  .then(r => r.json())
  .then(data => {
    BANK = data; applyFilter();
    const cb = el('low-toggle'); if (cb) { cb.checked = includeLow(); cb.onchange = () => { localStorage.setItem('edkp498_final_low', cb.checked ? '1' : '0'); applyFilter(); renderStartStats(); }; }
    renderStartStats();
  })
  .catch(err => {
    el('stats-box').innerHTML = '题库加载失败：' + err;
  });
