'use strict';

/* ============ 저장소 ============ */
const STORAGE_KEY = 'finance-app-v1';
const PALETTE = ['#3b5bdb', '#e03131', '#2f9e44', '#f08c00', '#7048e8', '#1098ad', '#d6336c', '#5c940d', '#e8590c', '#495057', '#0ca678', '#ae3ec9'];

const DEFAULT_STATE = () => ({
  transactions: [],
  accounts: [
    { id: 'cash', name: '현금', initial: 0 },
    { id: 'bank', name: '은행 계좌', initial: 0 },
    { id: 'card', name: '신용카드', initial: 0 },
  ],
  categories: {
    expense: ['식비', '카페·간식', '교통', '주거·통신', '쇼핑', '의료·건강', '문화·여가', '교육', '경조사', '기타'],
    income: ['급여', '부수입', '용돈', '금융수입', '기타'],
  },
  budgets: {},
});

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE();
    return { ...DEFAULT_STATE(), ...JSON.parse(raw) };
  } catch {
    return DEFAULT_STATE();
  }
}
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { toast('저장에 실패했습니다'); }
}

let state = load();

/* ============ 유틸 ============ */
const $ = sel => document.querySelector(sel);
const $$ = sel => document.querySelectorAll(sel);
const won = n => Math.round(n).toLocaleString('ko-KR') + '원';
const signedWon = (n, type) => (type === 'income' ? '+' : type === 'expense' ? '-' : '') + won(n);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ymKey = (y, m) => `${y}-${pad(m + 1)}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parseAmount = s => parseInt(String(s).replace(/[^\d]/g, ''), 10) || 0;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function catColor(cat, type) {
  const list = state.categories[type] || [];
  const i = list.indexOf(cat);
  return PALETTE[(i < 0 ? list.length : i) % PALETTE.length];
}
function accountName(id) {
  return state.accounts.find(a => a.id === id)?.name ?? '(삭제된 계좌)';
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

/* ============ 현재 월 ============ */
const now = new Date();
let curY = now.getFullYear();
let curM = now.getMonth();

function monthTx(y = curY, m = curM) {
  const key = ymKey(y, m);
  return state.transactions.filter(t => t.date.startsWith(key));
}
function sumBy(list, type) {
  return list.filter(t => t.type === type).reduce((s, t) => s + t.amount, 0);
}
function sortTx(list) {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

/* ============ 계좌 잔액 ============ */
function accountBalances() {
  const bal = Object.fromEntries(state.accounts.map(a => [a.id, Number(a.initial) || 0]));
  for (const t of state.transactions) {
    if (t.type === 'income' && t.account in bal) bal[t.account] += t.amount;
    if (t.type === 'expense' && t.account in bal) bal[t.account] -= t.amount;
    if (t.type === 'transfer') {
      if (t.account in bal) bal[t.account] -= t.amount;
      if (t.toAccount in bal) bal[t.toAccount] += t.amount;
    }
  }
  return bal;
}

/* ============ 렌더링 ============ */
function txItemHTML(t) {
  const isT = t.type === 'transfer';
  const title = isT ? `${accountName(t.account)} → ${accountName(t.toAccount)}` : (t.memo || t.category);
  const sub = isT ? (t.memo || '이체') : `${t.category} · ${accountName(t.account)}`;
  const color = isT ? '#868e96' : catColor(t.category, t.type);
  const icon = isT ? '⇄' : esc(t.category.charAt(0));
  const cls = isT ? 'transfer' : t.type + '-text';
  return `<li class="tx" data-id="${t.id}">
    <div class="tx-icon" style="background:${color}">${icon}</div>
    <div class="tx-body"><div class="tx-title">${esc(title)}</div><div class="tx-sub">${esc(sub)}</div></div>
    <div class="tx-amt ${cls}">${signedWon(t.amount, t.type)}</div>
  </li>`;
}

function renderHeader() {
  $('#monthLabel').textContent = `${curY}년 ${curM + 1}월`;
}

function renderHome() {
  const list = monthTx();
  const inc = sumBy(list, 'income');
  const exp = sumBy(list, 'expense');
  $('#homeIncome').textContent = won(inc);
  $('#homeExpense').textContent = won(exp);
  $('#homeBalance').textContent = (inc - exp < 0 ? '-' : '') + won(Math.abs(inc - exp));

  const bal = accountBalances();
  const total = Object.values(bal).reduce((s, v) => s + v, 0);
  $('#homeAssets').textContent = won(total);
  $('#accountList').innerHTML = state.accounts.map(a =>
    `<li><span>${esc(a.name)}</span><span class="${bal[a.id] < 0 ? 'expense-text' : ''}">${won(bal[a.id])}</span></li>`
  ).join('');

  $('#homeBudget').innerHTML = budgetBarsHTML(list) || '<div class="empty">예산 탭에서 예산을 설정해 보세요</div>';

  const recent = sortTx(list).slice(0, 5);
  $('#recentList').innerHTML = recent.length ? recent.map(txItemHTML).join('') : '<li class="empty">이번 달 내역이 없습니다</li>';
}

function budgetBarsHTML(list) {
  const entries = Object.entries(state.budgets).filter(([c, v]) => v > 0 && state.categories.expense.includes(c));
  if (!entries.length) return '';
  const totalBudget = entries.reduce((s, [, v]) => s + v, 0);
  const spentByCat = {};
  list.filter(t => t.type === 'expense').forEach(t => { spentByCat[t.category] = (spentByCat[t.category] || 0) + t.amount; });
  const totalSpent = entries.reduce((s, [c]) => s + (spentByCat[c] || 0), 0);

  const bar = (label, spent, budget) => {
    const pct = budget ? spent / budget * 100 : 0;
    const cls = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : '';
    const remain = budget - spent;
    return `<div class="budget-item">
      <div class="budget-top"><span>${esc(label)} <small>${Math.round(pct)}%</small></span>
        <small>${remain >= 0 ? won(remain) + ' 남음' : won(-remain) + ' 초과'}</small></div>
      <div class="progress ${cls}"><div style="width:${Math.min(pct, 100)}%"></div></div>
    </div>`;
  };
  return bar('전체 예산', totalSpent, totalBudget) +
    entries.map(([c, v]) => bar(c, spentByCat[c] || 0, v)).join('');
}

let listType = 'all';
let searchQ = '';
function renderList() {
  let list = monthTx();
  if (listType !== 'all') list = list.filter(t => t.type === listType);
  if (searchQ) {
    const q = searchQ.toLowerCase();
    list = list.filter(t => [t.memo, t.category, accountName(t.account)].some(v => (v || '').toLowerCase().includes(q)));
  }
  list = sortTx(list);
  if (!list.length) { $('#txGroups').innerHTML = '<div class="card empty">내역이 없습니다</div>'; return; }

  const groups = {};
  list.forEach(t => (groups[t.date] ||= []).push(t));
  $('#txGroups').innerHTML = Object.entries(groups).map(([date, items]) => {
    const d = new Date(date + 'T00:00:00');
    const net = sumBy(items, 'income') - sumBy(items, 'expense');
    return `<div class="day-group">
      <div class="day-head"><span>${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일</span>
        <span class="${net >= 0 ? 'income-text' : 'expense-text'}">${net === 0 ? '' : (net > 0 ? '+' : '-') + won(Math.abs(net))}</span></div>
      <ul class="tx-list">${items.map(txItemHTML).join('')}</ul>
    </div>`;
  }).join('');
}

let statsType = 'expense';
function renderStats() {
  const list = monthTx().filter(t => t.type === statsType);
  const total = list.reduce((s, t) => s + t.amount, 0);
  const byCat = {};
  list.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + t.amount; });
  const rows = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  $('#donutTotal').textContent = won(total);
  $('#donutLabel').textContent = statsType === 'expense' ? '총 지출' : '총 수입';

  const R = 15.9155; // 둘레 100
  let offset = 0;
  let svg = `<circle cx="21" cy="21" r="${R}" fill="none" stroke="var(--line)" stroke-width="5"/>`;
  rows.forEach(([c, v]) => {
    const pct = v / total * 100;
    svg += `<circle cx="21" cy="21" r="${R}" fill="none" stroke="${catColor(c, statsType)}" stroke-width="5"
      stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${-offset}"/>`;
    offset += pct;
  });
  $('#donut').innerHTML = svg;

  $('#legend').innerHTML = rows.length ? rows.map(([c, v]) => `<li>
      <span class="sw" style="background:${catColor(c, statsType)}"></span>
      <span class="nm">${esc(c)}</span><span class="pc">${(v / total * 100).toFixed(1)}%</span>
      <span class="am">${won(v)}</span></li>`).join('')
    : '<li class="empty" style="justify-content:center">데이터가 없습니다</li>';

  // 6개월 추이
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(curY, curM - i, 1);
    const l = monthTx(d.getFullYear(), d.getMonth());
    months.push({ m: d.getMonth() + 1, inc: sumBy(l, 'income'), exp: sumBy(l, 'expense'), cur: i === 0 });
  }
  const max = Math.max(1, ...months.flatMap(x => [x.inc, x.exp]));
  $('#trendBars').innerHTML = months.map(x => `<div class="bar-col ${x.cur ? 'cur' : ''}">
      <div class="bar-pair">
        <div class="i" style="height:${x.inc / max * 100}%" title="수입 ${won(x.inc)}"></div>
        <div class="e" style="height:${x.exp / max * 100}%" title="지출 ${won(x.exp)}"></div>
      </div><small>${x.m}월</small></div>`).join('');
}

function renderBudget() {
  $('#budgetForm').innerHTML = state.categories.expense.map(c => `<div class="budget-row">
      <label>${esc(c)}</label>
      <input inputmode="numeric" data-cat="${esc(c)}" placeholder="0" value="${state.budgets[c] ? state.budgets[c].toLocaleString('ko-KR') : ''}">
    </div>`).join('');
}

let catType = 'expense';
function renderSettings() {
  $('#accountForm').innerHTML = state.accounts.map(a => `<div class="account-row" data-id="${a.id}">
      <input data-field="name" value="${esc(a.name)}" maxlength="16">
      <input data-field="initial" inputmode="numeric" value="${(Number(a.initial) || 0).toLocaleString('ko-KR')}">
      <button data-del="${a.id}" aria-label="계좌 삭제">✕</button>
    </div>`).join('');
  $('#catChips').innerHTML = state.categories[catType].map(c =>
    `<span class="chip">${esc(c)}<button data-delcat="${esc(c)}" aria-label="삭제">✕</button></span>`).join('');
}

const renderers = { home: renderHome, list: renderList, stats: renderStats, budget: renderBudget, settings: renderSettings };
let currentView = 'home';
function render() {
  renderHeader();
  renderers[currentView]();
}

/* ============ 네비게이션 ============ */
function go(view) {
  currentView = view;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  $$('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
  $('#fab').classList.toggle('hidden', view === 'settings' || view === 'budget');
  window.scrollTo(0, 0);
  render();
}
$$('.tabbar button').forEach(b => b.addEventListener('click', () => go(b.dataset.view)));
$$('[data-goto]').forEach(b => b.addEventListener('click', () => go(b.dataset.goto)));

function shiftMonth(delta) {
  const d = new Date(curY, curM + delta, 1);
  curY = d.getFullYear(); curM = d.getMonth();
  render();
}
$('#prevMonth').addEventListener('click', () => shiftMonth(-1));
$('#nextMonth').addEventListener('click', () => shiftMonth(1));

// 좌우 스와이프로 월 이동
let touchX = null, touchY = null;
$('main').addEventListener('touchstart', e => { touchX = e.touches[0].clientX; touchY = e.touches[0].clientY; }, { passive: true });
$('main').addEventListener('touchend', e => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  const dy = e.changedTouches[0].clientY - touchY;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && currentView !== 'settings' && currentView !== 'budget') shiftMonth(dx < 0 ? 1 : -1);
  touchX = null;
});

/* ============ 입력 시트 ============ */
let editingId = null;
let formType = 'expense';

function fillSelect(sel, items, value) {
  sel.innerHTML = items.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  if (value !== undefined && items.some(([v]) => v === value)) sel.value = value;
}

function setFormType(type, keep = {}) {
  formType = type;
  $$('#txType button').forEach(b => b.classList.toggle('on', b.dataset.type === type));
  const isT = type === 'transfer';
  $('#catField').classList.toggle('hidden', isT);
  $('#toAccountField').classList.toggle('hidden', !isT);
  $('#accountLabel').textContent = isT ? '보내는 계좌' : '계좌';
  if (!isT) fillSelect($('#txCategory'), state.categories[type].map(c => [c, c]), keep.category);
  const accs = state.accounts.map(a => [a.id, a.name]);
  fillSelect($('#txAccount'), accs, keep.account);
  fillSelect($('#txToAccount'), accs, keep.toAccount ?? state.accounts[1]?.id);
}

function openSheet(tx = null) {
  if (!state.accounts.length) { toast('먼저 설정에서 계좌를 추가하세요'); go('settings'); return; }
  editingId = tx?.id ?? null;
  $('#sheetTitle').textContent = tx ? '내역 수정' : '내역 추가';
  $('#txDelete').classList.toggle('hidden', !tx);
  setFormType(tx?.type ?? 'expense', tx ?? {});
  $('#txAmount').value = tx ? tx.amount.toLocaleString('ko-KR') : '';
  // 다른 달을 보고 있으면 그 달 1일을 기본값으로
  const thisMonth = ymKey(curY, curM);
  $('#txDate').value = tx?.date ?? (todayStr().startsWith(thisMonth) ? todayStr() : `${thisMonth}-01`);
  $('#txMemo').value = tx?.memo ?? '';
  $('#sheetBackdrop').classList.add('open');
  $('#txForm').classList.add('open');
  if (!tx) setTimeout(() => $('#txAmount').focus(), 250);
}
function closeSheet() {
  $('#sheetBackdrop').classList.remove('open');
  $('#txForm').classList.remove('open');
  document.activeElement?.blur();
}

$('#fab').addEventListener('click', () => openSheet());
$('#sheetClose').addEventListener('click', closeSheet);
$('#sheetBackdrop').addEventListener('click', closeSheet);
$$('#txType button').forEach(b => b.addEventListener('click', () => setFormType(b.dataset.type, {
  account: $('#txAccount').value, toAccount: $('#txToAccount').value,
})));

// 금액 입력 시 천 단위 콤마
function formatAmountInput(e) {
  const n = parseAmount(e.target.value);
  e.target.value = n ? n.toLocaleString('ko-KR') : '';
}
$('#txAmount').addEventListener('input', formatAmountInput);

$('#txForm').addEventListener('submit', e => {
  e.preventDefault();
  const amount = parseAmount($('#txAmount').value);
  if (!amount) { toast('금액을 입력하세요'); return; }
  const date = $('#txDate').value;
  if (!date) { toast('날짜를 선택하세요'); return; }
  const tx = {
    id: editingId ?? uid(),
    type: formType,
    amount,
    date,
    account: $('#txAccount').value,
    memo: $('#txMemo').value.trim(),
  };
  if (formType === 'transfer') {
    tx.toAccount = $('#txToAccount').value;
    if (tx.toAccount === tx.account) { toast('보내는 계좌와 받는 계좌가 같습니다'); return; }
    tx.category = '이체';
  } else {
    tx.category = $('#txCategory').value;
  }
  if (editingId) {
    const i = state.transactions.findIndex(t => t.id === editingId);
    tx.createdAt = state.transactions[i]?.createdAt ?? Date.now();
    state.transactions[i] = tx;
    toast('수정되었습니다');
  } else {
    tx.createdAt = Date.now();
    state.transactions.push(tx);
    toast('저장되었습니다');
  }
  save();
  closeSheet();
  // 입력한 내역의 달로 이동
  const [y, m] = date.split('-').map(Number);
  curY = y; curM = m - 1;
  render();
});

$('#txDelete').addEventListener('click', () => {
  if (!editingId || !confirm('이 내역을 삭제할까요?')) return;
  state.transactions = state.transactions.filter(t => t.id !== editingId);
  save(); closeSheet(); render();
  toast('삭제되었습니다');
});

// 목록 항목 클릭 → 수정
document.addEventListener('click', e => {
  const li = e.target.closest('.tx[data-id]');
  if (!li) return;
  const tx = state.transactions.find(t => t.id === li.dataset.id);
  if (tx) openSheet(tx);
});

/* ============ 내역 필터 ============ */
$('#searchInput').addEventListener('input', e => { searchQ = e.target.value.trim(); renderList(); });
$$('#typeFilter button').forEach(b => b.addEventListener('click', () => {
  listType = b.dataset.type;
  $$('#typeFilter button').forEach(x => x.classList.toggle('on', x === b));
  renderList();
}));
$$('#statsType button').forEach(b => b.addEventListener('click', () => {
  statsType = b.dataset.type;
  $$('#statsType button').forEach(x => x.classList.toggle('on', x === b));
  renderStats();
}));

/* ============ 예산 ============ */
$('#budgetForm').addEventListener('input', e => {
  if (!e.target.dataset.cat) return;
  formatAmountInput(e);
  const v = parseAmount(e.target.value);
  if (v) state.budgets[e.target.dataset.cat] = v;
  else delete state.budgets[e.target.dataset.cat];
  save();
});

/* ============ 설정: 계좌 ============ */
$('#accountForm').addEventListener('input', e => {
  const row = e.target.closest('.account-row');
  const acc = state.accounts.find(a => a.id === row?.dataset.id);
  if (!acc) return;
  if (e.target.dataset.field === 'name') acc.name = e.target.value.trim() || '이름 없음';
  if (e.target.dataset.field === 'initial') {
    const neg = e.target.value.trim().startsWith('-');
    const n = parseAmount(e.target.value);
    acc.initial = neg ? -n : n;
    e.target.value = (neg ? '-' : '') + (n ? n.toLocaleString('ko-KR') : '');
  }
  save();
});
$('#accountForm').addEventListener('click', e => {
  const id = e.target.dataset.del;
  if (!id) return;
  const used = state.transactions.some(t => t.account === id || t.toAccount === id);
  if (used && !confirm('이 계좌에 연결된 내역이 있습니다. 그래도 삭제할까요? (내역은 유지됩니다)')) return;
  state.accounts = state.accounts.filter(a => a.id !== id);
  save(); renderSettings();
});
$('#addAccount').addEventListener('click', () => {
  state.accounts.push({ id: uid(), name: '새 계좌', initial: 0 });
  save(); renderSettings();
  const inputs = $$('#accountForm .account-row input[data-field="name"]');
  inputs[inputs.length - 1]?.select();
});

/* ============ 설정: 카테고리 ============ */
$$('#catType button').forEach(b => b.addEventListener('click', () => {
  catType = b.dataset.type;
  $$('#catType button').forEach(x => x.classList.toggle('on', x === b));
  renderSettings();
}));
$('#catForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#newCat').value.trim();
  if (!name) return;
  if (state.categories[catType].includes(name)) { toast('이미 있는 카테고리입니다'); return; }
  state.categories[catType].push(name);
  $('#newCat').value = '';
  save(); renderSettings();
});
$('#catChips').addEventListener('click', e => {
  const c = e.target.dataset.delcat;
  if (!c) return;
  if (state.categories[catType].length <= 1) { toast('최소 1개의 카테고리가 필요합니다'); return; }
  if (!confirm(`'${c}' 카테고리를 삭제할까요? (기존 내역은 유지됩니다)`)) return;
  state.categories[catType] = state.categories[catType].filter(x => x !== c);
  if (catType === 'expense') delete state.budgets[c];
  save(); renderSettings();
});

/* ============ 설정: 데이터 ============ */
function download(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#exportCsv').addEventListener('click', () => {
  const typeLabel = { income: '수입', expense: '지출', transfer: '이체' };
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['날짜', '구분', '카테고리', '금액', '계좌', '받는 계좌', '메모']];
  sortTx(state.transactions).reverse().forEach(t => rows.push([
    t.date, typeLabel[t.type], t.category, t.amount, accountName(t.account),
    t.type === 'transfer' ? accountName(t.toAccount) : '', t.memo,
  ]));
  download(`가계부_${todayStr()}.csv`, '﻿' + rows.map(r => r.map(q).join(',')).join('\n'), 'text/csv;charset=utf-8');
});
$('#exportJson').addEventListener('click', () => {
  download(`가계부_백업_${todayStr()}.json`, JSON.stringify(state, null, 2), 'application/json');
});
$('#importJson').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.transactions) || !Array.isArray(data.accounts)) throw new Error('형식 오류');
    if (!confirm(`내역 ${data.transactions.length}건을 복원합니다. 현재 데이터는 덮어씌워집니다. 계속할까요?`)) return;
    state = { ...DEFAULT_STATE(), ...data };
    save(); render();
    toast('복원되었습니다');
  } catch {
    toast('올바른 백업 파일이 아닙니다');
  }
});
$('#resetAll').addEventListener('click', () => {
  if (!confirm('모든 데이터를 삭제합니다. 되돌릴 수 없습니다. 계속할까요?')) return;
  state = DEFAULT_STATE();
  save(); render();
  toast('초기화되었습니다');
});

/* ============ 시작 ============ */
go('home');

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
