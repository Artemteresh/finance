'use strict';

/* ---------- справочники ---------- */
const CUR = {
  RUB: { sym: '₽', name: 'Рубли' },
  USD: { sym: '$', name: 'Доллары' },
  AMD: { sym: '֏', name: 'Драмы' },
};
const EXP = [
  { id: 'life',      name: 'Жизнь',          icon: '🏠', color: '#5e9cff' },
  { id: 'groceries', name: 'Продукты и быт', icon: '🛒', color: '#30d158' },
  { id: 'eatout',    name: 'Еда вне дома',   icon: '🍔', color: '#ff9f0a' },
  { id: 'transport', name: 'Транспорт',      icon: '🚕', color: '#ffd60a' },
  { id: 'fun',       name: 'Развлечения',    icon: '🎬', color: '#bf5af2' },
  { id: 'shopping',  name: 'Покупки',        icon: '🛍️', color: '#ff375f' },
  { id: 'gifts',     name: 'Подарки',        icon: '🎁', color: '#64d2ff' },
  { id: 'subs',      name: 'Подписки',       icon: '🔁', color: '#c49a6c' },
  { id: 'other',     name: 'Другое',         icon: '📦', color: '#98989d' },
];
const INC = [
  { id: 'salary',   name: 'Зарплата',        icon: '💼', color: '#30d158' },
  { id: 'side',     name: 'Подработка',      icon: '💻', color: '#5e9cff' },
  { id: 'gift_in',  name: 'Подарки',         icon: '🎁', color: '#64d2ff' },
  { id: 'interest', name: 'Проценты, кэшбэк', icon: '💰', color: '#ffd60a' },
  { id: 'other_in', name: 'Другое',          icon: '📦', color: '#98989d' },
];
const ACC_COLORS = ['#d4a94e', '#2f7bff', '#30d158', '#ff9f0a', '#bf5af2', '#ff375f', '#64d2ff', '#98989d'];
const MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const KEY = 'fin.v1';

/* ---------- утилиты ---------- */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parseNum = s => { const n = parseFloat(String(s).replace(/[\s  ]/g, '').replace(',', '.')); return isFinite(n) ? n : NaN; };
const round2 = n => Math.round(n * 100) / 100;

function fmt(n, cur = 'RUB', sign = false) {
  n = round2(n);
  const dec = Math.abs(n % 1) > 0.001 ? 2 : 0;
  const s = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(Math.abs(n));
  return (n < 0 ? '−' : (sign && n > 0 ? '+' : '')) + s + ' ' + CUR[cur].sym;
}
const pct = (v, t) => t ? (v / t * 100).toFixed(1).replace('.', ',').replace(/,0$/, '') + '%' : '0%';

function ago(ts) {
  const d = Math.floor((Date.now() - ts) / 864e5);
  return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : `${d} дн. назад`;
}
function dayLabel(iso) {
  const t = today(), y = new Date(); y.setDate(y.getDate() - 1);
  if (iso === t) return 'Сегодня';
  if (iso === isoDate(y)) return 'Вчера';
  const [Y, M, D] = iso.split('-').map(Number);
  const s = new Date(Y, M - 1, D).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ---------- данные ---------- */
function defaults() {
  return {
    v: 1,
    accounts: [
      { id: uid(), name: 'Наличные', currency: 'RUB', color: '#d4a94e', initial: 0 },
      { id: uid(), name: 'Карта',    currency: 'RUB', color: '#2f7bff', initial: 0 },
      { id: uid(), name: 'Доллары',  currency: 'USD', color: '#30d158', initial: 0 },
      { id: uid(), name: 'Драмы',    currency: 'AMD', color: '#ff9f0a', initial: 0 },
    ],
    txs: [],
    rates: { RUB: 1, USD: 80, AMD: 0.21 },
    ratesUpdated: null,
    lastBackup: null,
  };
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.accounts)) return s; } catch (e) {}
  return defaults();
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

let S = load();
const now0 = new Date();
const ui = { tab: 'home', y: now0.getFullYear(), m: now0.getMonth(), stat: 'exp' };
let draft = null, accDraft = null;

const accById = id => S.accounts.find(a => a.id === id);
const catById = id => EXP.find(c => c.id === id) || INC.find(c => c.id === id) || { name: 'Без категории', icon: '❔', color: '#636366' };
const toRub = (amt, cur) => amt * (S.rates[cur] || 0);
const rubOf = t => t.rub ?? toRub(t.amount, accById(t.acc)?.currency || 'RUB');
const cmpTx = (a, b) => b.date.localeCompare(a.date) || b.ts - a.ts;

function balance(acc) {
  let b = +acc.initial || 0;
  for (const t of S.txs) {
    if (t.type === 'inc' && t.acc === acc.id) b += t.amount;
    else if (t.type === 'exp' && t.acc === acc.id) b -= t.amount;
    else if (t.type === 'tr') {
      if (t.acc === acc.id) b -= t.amount;
      if (t.to === acc.id) b += t.toAmount;
    }
  }
  return b;
}
function monthTx(y, m) {
  const p = `${y}-${pad(m + 1)}`;
  return S.txs.filter(t => t.date.startsWith(p));
}
function sums(txs) {
  let inc = 0, exp = 0;
  for (const t of txs) { if (t.type === 'inc') inc += rubOf(t); else if (t.type === 'exp') exp += rubOf(t); }
  return { inc, exp };
}

/* ---------- экраны ---------- */
function render() {
  $('#view').innerHTML = { home: viewHome, stats: viewStats, history: viewHistory, settings: viewSettings }[ui.tab]();
  document.querySelectorAll('.tabbar [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
}

function viewHome() {
  const total = S.accounts.reduce((s, a) => s + toRub(balance(a), a.currency), 0);
  const n = new Date();
  const { inc, exp } = sums(monthTx(n.getFullYear(), n.getMonth()));
  const needBackup = S.txs.length > 0 && (!S.lastBackup || Date.now() - S.lastBackup > 7 * 864e5);
  const recent = [...S.txs].sort(cmpTx).slice(0, 5);
  return `
  <header class="top"><h1>Финансы</h1><button class="icon-btn" data-act="backup" aria-label="Бэкап">☁️</button></header>
  <section class="card total">
    <div class="muted">Всего на счетах</div>
    <div class="big">${fmt(total)}</div>
    <div class="month-row">
      <div><span class="muted">Доходы · ${MONTHS[n.getMonth()].toLowerCase()}</span><b class="pos">${fmt(inc, 'RUB', true)}</b></div>
      <div><span class="muted">Расходы · ${MONTHS[n.getMonth()].toLowerCase()}</span><b class="neg">${fmt(-exp)}</b></div>
    </div>
  </section>
  <div class="actions">
    <button class="act inc" data-act="new" data-type="inc"><span>↗</span>Доход</button>
    <button class="act exp" data-act="new" data-type="exp"><span>↙</span>Расход</button>
    <button class="act tr" data-act="new" data-type="tr"><span>⇄</span>Перевод</button>
  </div>
  ${needBackup ? `<button class="banner" data-act="backup">☁️<div><b>Сохраните копию в iCloud</b><span>${S.lastBackup ? 'Последний бэкап ' + ago(S.lastBackup) : 'Бэкапа ещё не было'}</span></div></button>` : ''}
  <div class="sec-head"><h2>Счета</h2><button class="link" data-act="acc-new">+ Добавить</button></div>
  <div class="accounts">${S.accounts.map(accCard).join('')}</div>
  <div class="sec-head"><h2>Последние</h2>${recent.length ? '<button class="link" data-tab="history">Все</button>' : ''}</div>
  ${recent.length ? `<div class="list card">${recent.map(txRow).join('')}</div>`
    : `<div class="empty">Пока нет операций.<br>Нажмите «+», чтобы добавить первую.</div>`}`;
}

function accCard(a) {
  const b = balance(a);
  return `<button class="acc" data-act="acc-edit" data-id="${a.id}" style="--c:${a.color}">
    <div class="acc-dot">${CUR[a.currency].sym}</div>
    <div class="acc-name">${esc(a.name)}</div>
    <div class="acc-bal">${fmt(b, a.currency)}</div>
    ${a.currency !== 'RUB' ? `<div class="acc-rub">≈ ${fmt(toRub(b, a.currency))}</div>` : '<div class="acc-rub">&nbsp;</div>'}
  </button>`;
}

function txRow(t) {
  const a = accById(t.acc);
  const cur = a?.currency || 'RUB';
  let icon, color, title, sub, amt, cls = '';
  if (t.type === 'tr') {
    const to = accById(t.to);
    icon = '⇄'; color = '#8e8e93'; title = 'Перевод';
    sub = `${esc(a?.name || '?')} → ${esc(to?.name || '?')}` + (t.note ? ' · ' + esc(t.note) : '');
    amt = fmt(t.amount, cur);
  } else {
    const c = catById(t.cat);
    icon = c.icon; color = c.color; title = c.name;
    sub = esc(a?.name || '?') + (t.note ? ' · ' + esc(t.note) : '');
    amt = fmt(t.type === 'inc' ? t.amount : -t.amount, cur, true);
    if (t.type === 'inc') cls = 'pos';
  }
  return `<button class="row" data-act="tx-edit" data-id="${t.id}">
    <span class="ic" style="--c:${color}">${icon}</span>
    <span class="rt"><b>${title}</b><small>${sub}</small></span>
    <span class="amt ${cls}">${amt}</span></button>`;
}

const monthSwitch = () => `<div class="month"><button data-act="mprev" aria-label="Предыдущий месяц">‹</button><b>${MONTHS[ui.m]} ${ui.y}</b><button data-act="mnext" aria-label="Следующий месяц">›</button></div>`;

function donut(rows, total) {
  const r = 80, C = 2 * Math.PI * r, gap = rows.length > 1 ? 2.5 : 0;
  let off = 0;
  const segs = total > 0 ? rows.map(x => {
    const len = x.v / total * C;
    const s = `<circle r="${r}" cx="100" cy="100" fill="none" stroke="${x.c.color}" stroke-width="26" stroke-dasharray="${Math.max(len - gap, 0.8)} ${C}" stroke-dashoffset="${-off}"/>`;
    off += len; return s;
  }).join('') : '';
  return `<svg viewBox="0 0 200 200" class="donut"><circle r="${r}" cx="100" cy="100" fill="none" stroke="#1c1c1e" stroke-width="26"/><g transform="rotate(-90 100 100)">${segs}</g></svg>`;
}

function viewStats() {
  const txs = monthTx(ui.y, ui.m);
  const { inc, exp } = sums(txs);
  const type = ui.stat, total = type === 'exp' ? exp : inc;
  const by = {};
  txs.filter(t => t.type === type).forEach(t => { by[t.cat] = (by[t.cat] || 0) + rubOf(t); });
  const rows = Object.entries(by).map(([id, v]) => ({ c: catById(id), v })).sort((a, b) => b.v - a.v);
  const seg = (k, l) => `<button class="${ui.stat === k ? 'on' : ''}" data-act="stat" data-v="${k}">${l}</button>`;
  return `${monthSwitch()}
  <div class="seg">${seg('exp', 'Расходы')}${seg('inc', 'Доходы')}</div>
  <div class="donut-wrap">${donut(rows, total)}<div class="donut-center"><small>${type === 'exp' ? 'Расходы' : 'Доходы'}</small><b>${fmt(total)}</b></div></div>
  <div class="summary card">
    <div><small>Доходы</small><b class="pos">${fmt(inc)}</b></div>
    <div><small>Расходы</small><b class="neg">${fmt(exp)}</b></div>
    <div><small>Итог</small><b class="${inc - exp >= 0 ? 'pos' : 'neg'}">${fmt(inc - exp, 'RUB', true)}</b></div>
  </div>
  ${rows.length ? `<div class="list card">${rows.map(r => `<div class="row"><span class="ic" style="--c:${r.c.color}">${r.c.icon}</span><span class="rt"><b>${r.c.name}</b><small style="color:${r.c.color}">${pct(r.v, total)}</small></span><span class="amt">${fmt(r.v)}</span></div>`).join('')}</div>`
    : `<div class="empty">В этом месяце ${type === 'exp' ? 'расходов' : 'доходов'} нет</div>`}`;
}

function viewHistory() {
  const txs = monthTx(ui.y, ui.m).sort(cmpTx);
  const groups = {};
  txs.forEach(t => (groups[t.date] ??= []).push(t));
  return `${monthSwitch()}${txs.length ? Object.entries(groups).map(([d, list]) => {
    const net = list.reduce((s, t) => s + (t.type === 'inc' ? rubOf(t) : t.type === 'exp' ? -rubOf(t) : 0), 0);
    return `<div class="day-head"><span>${dayLabel(d)}</span><span class="${net > 0 ? 'pos' : ''}">${net ? fmt(net, 'RUB', true) : ''}</span></div><div class="list card">${list.map(txRow).join('')}</div>`;
  }).join('') : '<div class="empty">Нет операций за этот месяц</div>'}`;
}

function viewSettings() {
  return `<header class="top"><h1>Ещё</h1></header>
  <div class="sec-head"><h2>Резервная копия</h2></div>
  <div class="card pad">
    <p class="muted small">Данные хранятся на этом телефоне. Чтобы ничего не потерять, сохраняйте копию в iCloud: «Сохранить копию» → «Сохранить в Файлы» → iCloud Drive. На новом устройстве нажмите «Восстановить» и выберите этот файл.</p>
    <p class="small">Последний бэкап: <b>${S.lastBackup ? new Date(S.lastBackup).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : 'ещё не было'}</b></p>
    <button class="btn primary" data-act="backup">☁️ Сохранить копию</button>
    <label class="btn">Восстановить из файла<input type="file" accept=".json,application/json" id="restore" hidden></label>
  </div>
  <div class="sec-head"><h2>Курсы валют</h2></div>
  <div class="card pad">
    ${['USD', 'AMD'].map(c => `<label class="field"><span>1 ${CUR[c].sym} =</span><input inputmode="decimal" data-rate="${c}" value="${String(+S.rates[c].toFixed(c === 'AMD' ? 4 : 2)).replace('.', ',')}"><span>₽</span></label>`).join('')}
    <p class="muted small">${S.ratesUpdated ? 'Обновлено ' + new Date(S.ratesUpdated).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : 'Курсы ещё не обновлялись'}. Используются, чтобы показывать всё в рублях.</p>
    <button class="btn" data-act="rates">Обновить курсы</button>
  </div>
  <div class="sec-head"><h2>Счета</h2><button class="link" data-act="acc-new">+ Добавить</button></div>
  <div class="list card">${S.accounts.map(a => `<button class="row" data-act="acc-edit" data-id="${a.id}"><span class="ic" style="--c:${a.color}">${CUR[a.currency].sym}</span><span class="rt"><b>${esc(a.name)}</b><small>${CUR[a.currency].name}</small></span><span class="amt">${fmt(balance(a), a.currency)}</span></button>`).join('')}</div>
  <div class="sec-head"><h2>Данные</h2></div>
  <div class="card pad"><button class="btn danger" data-act="wipe">Удалить все данные</button></div>
  <p class="muted small center">Операций: ${S.txs.length}</p>`;
}

/* ---------- шторка ---------- */
function openSheet(html) {
  const w = $('#sheet'), b = $('#sheet-body');
  b.innerHTML = html;
  if (w.hidden) {
    w.hidden = false;
    document.body.style.overflow = 'hidden';
    b.offsetHeight; // reflow для анимации
    w.classList.add('open');
  }
}
function closeSheet() {
  const w = $('#sheet');
  w.classList.remove('open');
  document.body.style.overflow = '';
  document.activeElement?.blur();
  setTimeout(() => { if (!w.classList.contains('open')) w.hidden = true; }, 280);
}

/* операция */
function openTx(type, tx) {
  if (!S.accounts.length) return toast('Сначала добавьте счёт');
  if (tx) {
    draft = { ...tx, amount: String(tx.amount).replace('.', ','), toAmount: tx.toAmount != null ? String(round2(tx.toAmount)).replace('.', ',') : '', note: tx.note || '' };
  } else {
    if (type === 'tr' && S.accounts.length < 2) return toast('Для перевода нужно минимум 2 счёта');
    const last = localStorage.getItem('fin.lastAcc');
    const acc = accById(last)?.id || S.accounts[0].id;
    draft = { type, amount: '', acc, to: S.accounts.find(a => a.id !== acc)?.id || acc, toAmount: '', cat: null, date: today(), note: '' };
  }
  drawTx(!tx);
}
function toHint() {
  const a = accById(draft.acc), to = accById(draft.to), amt = parseNum(draft.amount);
  if (!(amt > 0) || !a || !to || !S.rates[to.currency]) return '0';
  return String(round2(toRub(amt, a.currency) / S.rates[to.currency])).replace('.', ',');
}
function drawTx(focus) {
  const d = draft, isTr = d.type === 'tr';
  const a = accById(d.acc), to = accById(d.to);
  const diff = isTr && a && to && a.currency !== to.currency;
  const cats = d.type === 'exp' ? EXP : INC;
  const chip = (x, sel, act) => `<button class="chip ${sel === x.id ? 'sel' : ''}" data-act="${act}" data-v="${x.id}" style="--c:${x.color}">${esc(x.name)}<small>${fmt(balance(x), x.currency)}</small></button>`;
  const scroll = $('#sheet-body').scrollTop;
  openSheet(`
    <div class="grab"></div>
    <div class="seg">${['exp', 'inc', 'tr'].map(k => `<button class="${d.type === k ? 'on' : ''}" data-act="d-type" data-v="${k}">${{ exp: 'Расход', inc: 'Доход', tr: 'Перевод' }[k]}</button>`).join('')}</div>
    <div class="amount-box ${d.type}"><input id="d-amount" inputmode="decimal" placeholder="0" value="${esc(d.amount)}" autocomplete="off"><span>${CUR[a.currency].sym}</span></div>
    <div class="lbl">${isTr ? 'Откуда' : 'Счёт'}</div>
    <div class="chips">${S.accounts.map(x => chip(x, d.acc, 'd-acc')).join('')}</div>
    ${isTr ? `
      <div class="lbl">Куда</div>
      <div class="chips">${S.accounts.map(x => chip(x, d.to, 'd-to')).join('')}</div>
      ${diff ? `<div class="lbl">Зачислено на «${esc(to.name)}»</div><div class="amount-box small"><input id="d-toamount" inputmode="decimal" placeholder="${toHint()}" value="${esc(d.toAmount)}" autocomplete="off"><span>${CUR[to.currency].sym}</span></div>` : ''}`
    : `<div class="lbl">Категория</div>
      <div class="cats">${cats.map(c => `<button class="cat ${d.cat === c.id ? 'sel' : ''}" data-act="d-cat" data-v="${c.id}" style="--c:${c.color}"><span>${c.icon}</span>${c.name}</button>`).join('')}</div>`}
    <label class="field"><span>Дата</span><input type="date" id="d-date" value="${d.date}"></label>
    <label class="field"><span>Комментарий</span><input id="d-note" value="${esc(d.note)}" placeholder="необязательно" autocomplete="off"></label>
    <button class="btn primary big" data-act="d-save">${d.id ? 'Сохранить' : 'Добавить'}</button>
    ${d.id ? '<button class="btn danger" data-act="d-del">Удалить операцию</button>' : ''}
  `);
  $('#sheet-body').scrollTop = scroll;
  if (focus) $('#d-amount').focus();
}
function saveTx() {
  const d = draft, amt = round2(parseNum(d.amount));
  if (!(amt > 0)) return toast('Введите сумму');
  if (d.type !== 'tr' && !d.cat) return toast('Выберите категорию');
  if (d.type === 'tr' && d.acc === d.to) return toast('Выберите разные счета');
  const a = accById(d.acc);
  const t = {
    id: d.id || uid(), type: d.type, amount: amt, acc: d.acc,
    cat: d.type === 'tr' ? null : d.cat,
    date: d.date || today(), note: (d.note || '').trim(),
    ts: d.ts || Date.now(), rub: round2(toRub(amt, a.currency)),
  };
  if (d.type === 'tr') {
    const to = accById(d.to);
    t.to = d.to;
    t.toAmount = a.currency === to.currency ? amt : round2(parseNum(d.toAmount) > 0 ? parseNum(d.toAmount) : parseNum(toHint()));
  }
  const i = S.txs.findIndex(x => x.id === t.id);
  if (i >= 0) S.txs[i] = t; else S.txs.push(t);
  localStorage.setItem('fin.lastAcc', d.acc);
  save(); closeSheet(); render();
  toast(i >= 0 ? 'Сохранено' : 'Добавлено');
}

/* счёт */
function openAcc(id) {
  const a = id ? accById(id) : null;
  const has = !!a && S.txs.some(t => t.acc === id || t.to === id);
  accDraft = a ? { ...a } : { name: '', currency: 'RUB', color: ACC_COLORS[S.accounts.length % ACC_COLORS.length], initial: 0 };
  const bal = a ? round2(balance(a)) : '';
  openSheet(`<div class="grab"></div><h3>${a ? 'Счёт' : 'Новый счёт'}</h3>
    <label class="field"><span>Название</span><input id="a-name" value="${esc(accDraft.name)}" placeholder="Например, Т-Банк" autocomplete="off"></label>
    <div class="lbl">Валюта</div>
    <div class="seg">${Object.keys(CUR).map(c => `<button class="${accDraft.currency === c ? 'on' : ''}" data-act="a-cur" data-v="${c}" ${has ? 'disabled' : ''}>${CUR[c].sym} ${c}</button>`).join('')}</div>
    ${has ? '<p class="muted small">Валюту не поменять: по счёту уже есть операции.</p>' : ''}
    <label class="field"><span>Баланс сейчас</span><input id="a-bal" inputmode="decimal" value="${String(bal).replace('.', ',')}" placeholder="0" autocomplete="off"></label>
    <div class="lbl">Цвет</div>
    <div class="colors">${ACC_COLORS.map(c => `<button class="color ${accDraft.color === c ? 'sel' : ''}" data-act="a-color" data-v="${c}" style="--c:${c}" aria-label="Цвет"></button>`).join('')}</div>
    <button class="btn primary big" data-act="a-save">Сохранить</button>
    ${a ? '<button class="btn danger" data-act="a-del">Удалить счёт</button>' : ''}`);
}
function saveAcc() {
  const name = $('#a-name').value.trim();
  if (!name) return toast('Введите название');
  const want = parseNum($('#a-bal').value) || 0;
  const d = accDraft;
  d.name = name;
  if (d.id) {
    const cur = accById(d.id);
    const moved = balance(cur) - (+cur.initial || 0);
    d.initial = round2(want - moved);
    Object.assign(cur, d);
  } else {
    d.id = uid(); d.initial = round2(want);
    S.accounts.push(d);
  }
  save(); closeSheet(); render();
}
function delAcc() {
  const id = accDraft.id;
  const n = S.txs.filter(t => t.acc === id || t.to === id).length;
  if (!confirm(n ? `Удалить счёт и все его операции (${n})?` : 'Удалить счёт?')) return;
  S.txs = S.txs.filter(t => t.acc !== id && t.to !== id);
  S.accounts = S.accounts.filter(a => a.id !== id);
  save(); closeSheet(); render();
}

/* ---------- бэкап и курсы ---------- */
async function backup() {
  const name = `finance-backup-${today()}.json`;
  const data = JSON.stringify({ app: 'finance-pwa', v: 1, exported: new Date().toISOString(), data: S });
  const file = new File([data], name, { type: 'application/json' });
  const done = () => { S.lastBackup = Date.now(); save(); render(); toast('Копия сохранена'); };
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); done(); }
    catch (e) { if (e.name !== 'AbortError') { download(file); done(); } }
  } else { download(file); done(); }
}
function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function restore(file) {
  if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    const d = j.data || j;
    if (!Array.isArray(d.accounts) || !Array.isArray(d.txs)) throw new Error('bad');
    if (!confirm(`Восстановить копию? В ней ${d.txs.length} операций и ${d.accounts.length} счетов. Текущие данные на этом устройстве будут заменены.`)) return;
    S = { ...defaults(), ...d };
    save(); render(); toast('Данные восстановлены');
  } catch (e) { toast('Это не файл бэкапа'); }
}
async function fetchRates(manual) {
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/RUB', { cache: 'no-store' });
    const j = await r.json();
    if (j.result !== 'success' || !j.rates?.USD || !j.rates?.AMD) throw new Error('bad');
    S.rates.USD = 1 / j.rates.USD;
    S.rates.AMD = 1 / j.rates.AMD;
    S.ratesUpdated = Date.now();
    save(); if (!$('#sheet').classList.contains('open')) render();
    if (manual) toast('Курсы обновлены');
  } catch (e) { if (manual) toast('Не получилось обновить курсы'); }
}

/* ---------- тост ---------- */
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- события ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-tab]');
  if (!el) return;
  if (el.dataset.tab) {
    ui.tab = el.dataset.tab;
    if (ui.tab === 'stats' || ui.tab === 'history') { const n = new Date(); ui.y = n.getFullYear(); ui.m = n.getMonth(); }
    render(); window.scrollTo(0, 0); return;
  }
  const v = el.dataset.v;
  switch (el.dataset.act) {
    case 'new': openTx(el.dataset.type); break;
    case 'close': closeSheet(); break;
    case 'tx-edit': { const t = S.txs.find(x => x.id === el.dataset.id); if (t) openTx(t.type, t); break; }
    case 'mprev': if (--ui.m < 0) { ui.m = 11; ui.y--; } render(); break;
    case 'mnext': if (++ui.m > 11) { ui.m = 0; ui.y++; } render(); break;
    case 'stat': ui.stat = v; render(); break;
    case 'backup': backup(); break;
    case 'rates': fetchRates(true); break;
    case 'wipe':
      if (confirm('Удалить ВСЕ счета и операции на этом устройстве? Отменить будет нельзя (если нет бэкапа).')) {
        S = defaults(); save(); render(); toast('Данные удалены');
      } break;
    /* операция */
    case 'd-type':
      if (v === 'tr' && S.accounts.length < 2) { toast('Для перевода нужно минимум 2 счёта'); break; }
      if (v !== draft.type) { draft.type = v; draft.cat = null; if (v === 'tr' && draft.to === draft.acc) draft.to = S.accounts.find(a => a.id !== draft.acc).id; drawTx(false); }
      break;
    case 'd-acc':
      draft.acc = v;
      if (draft.type === 'tr' && draft.to === v) draft.to = S.accounts.find(a => a.id !== v).id;
      drawTx(false); break;
    case 'd-to': draft.to = v; draft.toAmount = ''; drawTx(false); break;
    case 'd-cat':
      draft.cat = v;
      document.querySelectorAll('.cat').forEach(c => c.classList.toggle('sel', c.dataset.v === v));
      document.activeElement?.blur();
      break;
    case 'd-save': saveTx(); break;
    case 'd-del':
      if (confirm('Удалить операцию?')) { S.txs = S.txs.filter(t => t.id !== draft.id); save(); closeSheet(); render(); toast('Удалено'); }
      break;
    /* счёт */
    case 'acc-new': openAcc(); break;
    case 'acc-edit': openAcc(el.dataset.id); break;
    case 'a-cur':
      accDraft.currency = v;
      document.querySelectorAll('[data-act=a-cur]').forEach(b => b.classList.toggle('on', b.dataset.v === v));
      break;
    case 'a-color':
      accDraft.color = v;
      document.querySelectorAll('.color').forEach(b => b.classList.toggle('sel', b.dataset.v === v));
      break;
    case 'a-save': saveAcc(); break;
    case 'a-del': delAcc(); break;
  }
});
document.addEventListener('input', e => {
  const id = e.target.id;
  if (!draft) return;
  if (id === 'd-amount') { draft.amount = e.target.value; const h = $('#d-toamount'); if (h) h.placeholder = toHint(); }
  else if (id === 'd-toamount') draft.toAmount = e.target.value;
  else if (id === 'd-note') draft.note = e.target.value;
  else if (id === 'd-date') draft.date = e.target.value;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'restore') { restore(t.files[0]); t.value = ''; }
  else if (t.id === 'd-date' && draft) draft.date = t.value;
  else if (t.dataset.rate) {
    const n = parseNum(t.value);
    if (n > 0) { S.rates[t.dataset.rate] = n; save(); toast('Курс сохранён'); } else render();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
  if (e.key === 'Enter' && e.target.closest('#sheet-body') && e.target.tagName === 'INPUT') e.target.blur();
});

/* ---------- старт ---------- */
render();
if (!S.ratesUpdated || Date.now() - S.ratesUpdated > 12 * 36e5) fetchRates(false);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
navigator.storage?.persist?.();
