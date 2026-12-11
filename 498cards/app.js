const LS = 'edkp498_cards_v1';
const TOPIC_ORDER = ['L10-11','L12','L13','L14','L15','L16','L17','L18','L19'];
let CARDS = [], known = {}, filter = '全部', deck = [], idx = 0, flipped = false;

function load() { try { known = JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { known = {}; } }
function save() { localStorage.setItem(LS, JSON.stringify(known)); }
const el = id => document.getElementById(id);

function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function pool() { return CARDS.filter(c => (filter === '全部' || c.topic === filter)); }
function remaining() { return pool().filter(c => !known[c.id]); }

function rebuildDeck() { deck = shuffle(remaining()); idx = 0; render(); }

function renderChips() {
  const chips = el('chips'); chips.innerHTML = '';
  const mk = (name) => {
    const all = name === '全部' ? CARDS : CARDS.filter(c => c.topic === name);
    const left = all.filter(c => !known[c.id]).length;
    const b = document.createElement('button');
    b.className = 'chip' + (filter === name ? ' active' : '');
    b.innerHTML = `${name} <span class="n">${left}/${all.length}</span>`;
    b.onclick = () => { filter = name; renderChips(); rebuildDeck(); };
    chips.appendChild(b);
  };
  mk('全部'); TOPIC_ORDER.forEach(t => { if (CARDS.some(c => c.topic === t)) mk(t); });
}

function render() {
  flipped = false;
  const card = el('card'); card.classList.remove('flipped');
  el('card-memo').classList.add('hidden');
  const left = deck.length - idx;
  el('counter').textContent = `本轮剩 ${Math.max(left, 0)} 张 · 「${filter}」未记住 ${remaining().length} / ${pool().length}`;
  if (idx >= deck.length) {
    el('card-topic').textContent = '';
    el('card-text').textContent = remaining().length === 0 ? '🎉 这一章全记住了！换一章或重置。' : '本轮完了，还有没记住的 —— 点「洗牌」再来一轮。';
    el('flip-hint').textContent = '';
    return;
  }
  const c = deck[idx];
  el('card-topic').textContent = c.topic;
  el('card-text').textContent = c.front;
  el('flip-hint').textContent = '点我翻面';
}

function flip() {
  if (idx >= deck.length) return;
  const c = deck[idx];
  const card = el('card');
  flipped = !flipped;
  card.classList.toggle('flipped', flipped);
  if (flipped) {
    el('card-text').textContent = c.back;
    const memo = el('card-memo');
    if (c.memo) { memo.textContent = c.memo; memo.classList.remove('hidden'); }
    el('flip-hint').textContent = '点我回正面';
  } else {
    el('card-text').textContent = c.front;
    el('card-memo').classList.add('hidden');
    el('flip-hint').textContent = '点我翻面';
  }
}

el('card').onclick = flip;
el('btn-known').onclick = () => { if (idx < deck.length) { known[deck[idx].id] = 1; save(); idx++; renderChips(); render(); } };
el('btn-again').onclick = () => { if (idx < deck.length) { deck.push(deck[idx]); idx++; render(); } };
el('btn-shuffle').onclick = rebuildDeck;
el('btn-reset').onclick = () => {
  if (!confirm(`重置「${filter}」的已记住标记？`)) return;
  pool().forEach(c => delete known[c.id]); save(); renderChips(); rebuildDeck();
};

load();
fetch('cards.json').then(r => r.json()).then(d => { CARDS = d; renderChips(); rebuildDeck(); })
  .catch(e => { el('card-text').textContent = '卡片加载失败：' + e; });
