import '@fontsource-variable/familjen-grotesk/wght.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './styles.css';
import { findByRules } from './detect/rules';
import { seal, unseal, type Book, type Detail, type Sealed } from './detect/seal';
import { GROUP_OF, type Group, type Kind, type Span } from './detect/types';
import { EXAMPLE_ANSWER, EXAMPLE_TEXT } from './example';
import { Backdrop } from './gl/backdrop';
import { Covers } from './gl/covers';
import { still } from './gl/gl';
import { picture } from './gl/picture';
import { Post, Showcase } from './gl/post';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import type { FromWorker, ToWorker } from './worker';
import FinderWorker from './worker?worker&inline';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const desk = $('desk'), textBox = $('text'), input = $<HTMLTextAreaElement>('input'), groupsBox = $('groups');
const answerBox = $('answer'), ainput = $<HTMLTextAreaElement>('ainput'), pop = $('pop');
const copyBtn = $<HTMLButtonElement>('copy'), pasteBtn = $<HTMLButtonElement>('paste'), editBtn = $<HTMLButtonElement>('edit');
const openBtn = $<HTMLButtonElement>('open'), apasteBtn = $<HTMLButtonElement>('apaste');

const GROUPS: [Group, string][] = [['person', 'People'], ['contact', 'Contact'], ['number', 'Numbers'], ['place', 'Places'], ['other', 'Other']];

/* The page works without WebGL too, with plain stripes instead of printed covers. */
let covers: Covers | null = null, backdrop: Backdrop | null = null, post: Post | null = null, showcase: Showcase | null = null;
try {
  covers = new Covers($<HTMLCanvasElement>('covers'), desk);
  backdrop = new Backdrop($<HTMLCanvasElement>('backdrop'), [document.querySelector<HTMLElement>('.intro h1 span')!, document.querySelector<HTMLElement>('.intro p')!], [textBox.closest<HTMLElement>('.sheet')!, answerBox.closest<HTMLElement>('.sheet')!]);
  post = new Post();
  showcase = new Showcase($<HTMLCanvasElement>('showcase'), () => (covers && !textBox.hidden ? picture(textBox, covers, false, 0.85) : null));
} catch (e) {
  console.warn('WebGL is not available, using plain covers', e);
  if (!covers) document.documentElement.classList.add('no-gl');
}

/* ------------------------------------------------------------------ state */
let text = EXAMPLE_TEXT;
let isExample = true;
let rules: Span[] = [], guesses: Span[] = [];
let checked = false; // has the model read the current text?
let finder: 'loading' | 'ready' | 'failed' = 'loading';
let loaded = 0;
let request = 0;
const shown = new Set<string>(), added = new Map<string, Kind>(), off = new Set<Group>();
let book: Book = new Map(); // which label stands for which value, fixed once the text is checked
let sealed: Sealed = { pieces: [], details: [], safe: '' };
let answer = EXAMPLE_ANSWER, answerOpen = false;
let waiting = false; // a safe copy is out, and its answer has not come back yet

/* ------------------------------------------------------------------ name finder */
const worker = new FinderWorker();
worker.postMessage({
  wasm: new URL(wasmUrl, document.baseURI).href,
  model: new URL(import.meta.env.BASE_URL + 'models/rampart/', document.baseURI).href,
} satisfies ToWorker);
worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
  if (data.type === 'progress') loaded = data.done;
  if (data.type === 'ready') finder = 'ready';
  if (data.type === 'failed') { finder = 'failed'; if (!checked) { checked = true; render(); return; } }
  if (data.type === 'found' && data.id === request) { guesses = data.spans; checked = true; render(); return; }
  status();
};
worker.onerror = () => { finder = 'failed'; checked = true; render(); };

function read(next: string, example = false, keep = false) {
  text = next;
  note = '';
  // an answer to the text as it was before an edit must still find its labels
  if (!keep) { book = new Map(); waiting = false; }
  isExample = example;
  shown.clear(); added.clear(); off.clear();
  rules = findByRules(text);
  guesses = [];
  checked = !text.trim();
  if (!checked) worker.postMessage({ id: ++request, text, rules } satisfies ToWorker);
  if (finder === 'failed') checked = true;
  // an old answer must never pick up names from a new text
  if (example) setAnswer(EXAMPLE_ANSWER);
  else if (!keep || answer === EXAMPLE_ANSWER) setAnswer('');
  render(true);
}

/* ------------------------------------------------------------------ hidden words */
function word(d: Detail, on: boolean): HTMLElement {
  const el = document.createElement('span');
  el.className = 'hid';
  el.dataset.g = d.group;
  const real = document.createElement('span'), win = document.createElement('span');
  real.className = 'hid__real'; real.textContent = d.value; real.ariaHidden = 'true';
  win.className = 'hid__win'; win.textContent = d.label;
  el.append(real, win);
  details.set(el, d);
  if (on) el.classList.add('is-on');
  return el;
}
const details = new WeakMap<Element, Detail>();

let alive = new Map<string, HTMLElement>(); // hidden words on the page, by place in the text
function render(fresh = false) {
  const before = fresh ? new Map<string, HTMLElement>() : alive;
  sealed = seal(text, [...rules, ...guesses], { shown, added, off }, checked ? book : new Map(book));
  alive = new Map();
  const nodes: Node[] = [], fresh_: HTMLElement[] = [];
  for (const p of sealed.pieces) {
    if ('text' in p) { nodes.push(document.createTextNode(p.text)); continue; }
    const key = p.at + ':' + p.detail.value;
    let el = before.get(key);
    if (el) { el.dataset.g = p.detail.group; el.querySelector('.hid__win')!.textContent = p.detail.label; details.set(el, p.detail); }
    else {
      el = word(p.detail, false);
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      fresh_.push(el);
    }
    el.setAttribute('aria-label', p.detail.label + ', hidden. Open to see it.');
    alive.set(key, el);
    nodes.push(el);
  }
  textBox.replaceChildren(...nodes);
  fresh_.forEach((el, i) => {
    const wait = Math.min(i * 0.07, 1.1);
    covers?.add(el, details.get(el)!.group);
    covers?.set(el, 1, 0.15 + wait);
    setTimeout(() => el.classList.add('is-on'), covers ? (0.62 + wait) * 1000 : 0);
  });
  if (fresh) backdrop?.land(0);
  covers?.sweep();
  toggles();
  status();
  renderAnswer();
  showcase?.refresh();
}

function toggles() {
  const all = seal(text, [...rules, ...guesses], { shown, added });
  for (const [g, name] of GROUPS) {
    const n = all.details.filter((d) => d.group === g).length;
    let btn = groupsBox.querySelector<HTMLButtonElement>('[data-g="' + g + '"]');
    if (!n) { btn?.remove(); continue; }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'group'; btn.dataset.g = g;
      btn.innerHTML = '<span class="swatch is-on"></span><span></span><b></b>';
      btn.onclick = () => { off.has(g) ? off.delete(g) : off.add(g); render(); };
      const later = GROUPS.slice(GROUPS.findIndex(([x]) => x === g) + 1).map(([x]) => groupsBox.querySelector('[data-g="' + x + '"]')).find(Boolean);
      groupsBox.insertBefore(btn, later ?? null);
      covers?.add(btn.firstElementChild!, g);
    }
    const on = !off.has(g);
    btn.ariaPressed = String(on);
    btn.children[1].textContent = name;
    btn.children[2].textContent = String(n);
    btn.firstElementChild!.classList.toggle('is-on', on);
    covers?.set(btn.firstElementChild!, on ? 1 : 0);
  }
  groupsBox.hidden = !groupsBox.children.length;
}

let note = ''; // said once, until the text changes
const count = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);
function status() {
  const el = $('status');
  const editing = input.hidden === false;
  el.classList.toggle('is-warn', finder === 'failed' || !!note);
  const n = sealed.details.length;
  if (note) el.textContent = note;
  else if (editing) el.textContent = '';
  else if (finder === 'failed') el.textContent = "The name finder didn't load. Hide names by selecting them.";
  else if (!checked) el.textContent = finder === 'loading' ? 'Loading the name finder, ' + Math.round(loaded * 100) + '%' : 'Looking for names';
  else el.textContent = (isExample ? 'Example, ' : '') + (n ? count(n, 'detail hidden', 'details hidden') : 'nothing to hide found');
  copyBtn.disabled = editing ? false : !text.trim() || !checked;
  copyBtn.textContent = editing ? 'Hide details' : checked ? 'Copy safe text' : 'Checking for names';
  editBtn.hidden = editing;
  pasteBtn.textContent = isExample ? 'Paste your own text' : 'Paste new text';
}

/* ------------------------------------------------------------------ writing and pasting */
function write(on: boolean) {
  note = '';
  input.hidden = !on;
  textBox.hidden = on;
  groupsBox.hidden = on || !groupsBox.children.length;
  hidePop();
  covers?.measure();
  status();
  if (on) input.focus();
}
function take(next: string, keep = false) { input.value = next; write(false); read(next, false, keep); }

editBtn.onclick = () => { input.value = isExample ? '' : text; write(true); };
input.addEventListener('paste', () => { const empty = !input.value.trim(); setTimeout(() => { if (empty && input.value.trim()) take(input.value); }); });
input.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) finish(); });
const finish = () => { if (input.value.trim()) take(input.value, !isExample); else { write(false); if (!isExample) read(EXAMPLE_TEXT, true); } };

async function clipboard(): Promise<string> { try { return await navigator.clipboard.readText(); } catch { return ''; } }
pasteBtn.onclick = async () => {
  const t = await clipboard();
  if (t.trim()) take(t); else { input.value = ''; write(true); }
};
/** Text full of our own labels is an answer, not a new letter. */
function accept(t: string) {
  if (!isExample && unseal(t, labels()).pieces.some((p) => 'detail' in p)) { setAnswer(t); openSoon(); } else take(t);
}
// pasting anywhere on the page works
addEventListener('paste', (e) => {
  if ((e.target as Element).closest?.('textarea')) return;
  const t = e.clipboardData?.getData('text/plain');
  if (!t?.trim()) return;
  e.preventDefault();
  accept(t);
});
// so does dropping. A file that misses the sheets must not replace the page, because the details would be lost
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files') || !(e.target as Element).closest?.('textarea')) e.preventDefault(); });
addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files[0];
  if (!f && (e.target as Element).closest?.('textarea')) return;
  e.preventDefault();
  const readable = !f || /^text\/|json|csv|xml/.test(f.type) || /\.(txt|md|csv|log)$/i.test(f.name);
  const t = !readable ? '' : f ? await f.text() : e.dataTransfer?.getData('text/plain') ?? '';
  if (t.trim()) return accept(t);
  if (!f) return;
  note = readable ? 'This file is empty' : 'Only text files can be opened';
  status();
});

async function copy(btn: HTMLButtonElement, value: string, done: string) {
  try { await navigator.clipboard.writeText(value); } catch {
    const t = document.createElement('textarea');
    t.value = value; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  const was = btn.textContent;
  btn.textContent = done;
  setTimeout(() => { if (btn.textContent === done) btn.textContent = was; }, 1600);
}
copyBtn.onclick = () => {
  if (!input.hidden) return finish();
  copy(copyBtn, sealed.safe, 'Copied safe text');
  waiting = !isExample && sealed.details.length > 0;
  send();
};
// the details live only in this tab, so closing it now would leave the answer full of labels
addEventListener('beforeunload', (e) => { if (waiting) e.preventDefault(); });

/** A copy of the safe letter goes off in an envelope. The page stays usable meanwhile. */
function send() {
  if (!covers || !post || still.matches) return;
  const pic = picture(textBox, covers, true);
  if (!pic) return;
  backdrop?.land(0);
  post.play(pic, false, (x, y) => backdrop?.pulse(x, y));
}

// copying by hand must not leak what is under the covers
desk.addEventListener('copy', (e) => {
  const s = getSelection();
  if (!s || s.isCollapsed || (e.target as Element).closest?.('textarea')) return;
  const part = s.getRangeAt(0).cloneContents();
  part.querySelectorAll('.hid').forEach((h) => h.replaceWith(h.classList.contains('is-plain') ? h.querySelector('.hid__real')!.textContent! : '[' + h.querySelector('.hid__win')!.textContent + ']'));
  e.clipboardData?.setData('text/plain', part.textContent ?? '');
  e.preventDefault();
});

/* ------------------------------------------------------------------ the answer */
function setAnswer(next: string) { flight++; landed(); answer = next; answerOpen = false; answerKey = ''; ainput.hidden = true; answerBox.hidden = false; renderAnswer(); }
let answerKey = '';
/** Every label given out for this text, also for details that are visible again. */
const labels = () => (checked && book.size ? [...book.values()] : sealed.details);
function renderAnswer() {
  const u = unseal(answer, labels());
  const key = answer + '\n' + labels().map((d) => d.label + d.value).join('\n');
  const st = $('astatus');
  const n = u.pieces.filter((p) => 'detail' in p).length;
  if (key !== answerKey) {
    answerKey = key;
    if (answer) {
      answerBox.replaceChildren(...u.pieces.map((p) => {
        if ('text' in p) return document.createTextNode(p.text);
        const el = word(p.detail, !answerOpen);
        if (answerOpen) el.classList.add('is-plain'); else covers?.add(el, p.detail.group, 1);
        return el;
      }));
    } else {
      answerBox.textContent = 'Copy your safe text, ask the AI, then paste its answer here. The real details will return to their places.';
    }
    answerBox.classList.toggle('is-empty', !answer);
    covers?.sweep();
  }
  st.classList.toggle('is-warn', u.unknown.length > 0);
  st.textContent = !answer || !ainput.hidden ? '' : u.unknown.length ? 'No match for ' + u.unknown.join(', ') : answerOpen ? 'Details are back' : n ? (answer === EXAMPLE_ANSWER ? 'Example' : '') : 'No labels found';
  openBtn.textContent = !ainput.hidden ? 'Put details back' : answerOpen || !n ? 'Copy answer' : 'Put details back';
  openBtn.hidden = !answer && ainput.hidden;
  apasteBtn.classList.toggle('btn--main', !answer && !!ainput.hidden);
}

function openAnswer() {
  landed();
  if (answerOpen) return;
  answerOpen = true;
  if (answer !== EXAMPLE_ANSWER) waiting = false;
  const all = [...answerBox.querySelectorAll<HTMLElement>('.hid')];
  backdrop?.land(1);
  all.forEach((el, i) => {
    const wait = i * 0.08;
    setTimeout(() => el.classList.remove('is-on'), wait * 1000);
    const done = () => { el.classList.add('is-plain'); el.querySelector('.hid__real')!.ariaHidden = null; covers?.measure(); };
    if (covers) covers.set(el, 0, wait + 0.1, i === all.length - 1 ? () => all.forEach((x) => { x.classList.add('is-plain'); x.querySelector('.hid__real')!.ariaHidden = null; }) : undefined);
    else done();
  });
  renderAnswer();
}
let flight = 0;
function landed() { answerBox.classList.remove('is-away'); if (covers?.veil) { covers.veil = null; covers.measure(); post?.stop(); } }
/** The answer comes in an envelope, lands on its sheet and opens. */
function openSoon() {
  const mine = ++flight, open = () => setTimeout(() => { if (mine === flight) openAnswer(); }, 260);
  const pic = covers && post && !still.matches ? picture(answerBox, covers, true) : null;
  if (!pic) return void open();
  answerBox.classList.add('is-away');
  covers!.veil = answerBox;
  covers!.measure();
  post!.play(pic, true, undefined, () => { landed(); if (mine === flight) { backdrop?.land(1); open(); } });
}

const takeAnswer = () => { if (ainput.value.trim()) { setAnswer(ainput.value); openSoon(); } };
openBtn.onclick = () => {
  if (!ainput.hidden) return takeAnswer();
  const u = unseal(answer, labels());
  if (answerOpen || !u.pieces.some((p) => 'detail' in p)) copy(openBtn, u.text, 'Copied answer'); else openAnswer();
};
apasteBtn.onclick = async () => {
  const t = await clipboard();
  if (t.trim() && unseal(t, labels()).pieces.some((p) => 'detail' in p) && t !== sealed.safe) { setAnswer(t); openSoon(); return; }
  ainput.value = '';
  ainput.hidden = false; answerBox.hidden = true;
  renderAnswer();
  covers?.measure();
  ainput.focus();
};
ainput.addEventListener('paste', () => setTimeout(takeAnswer));
ainput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { ainput.hidden = true; answerBox.hidden = false; renderAnswer(); covers?.measure(); } });

/* ------------------------------------------------------------------ the little dialog */
let popFrom: HTMLElement | null = null;
function hidePop() { if (!pop.hidden) { pop.hidden = true; popFrom?.focus?.({ preventScroll: true }); popFrom = null; } }
function showPop(at: DOMRect, title: string, note: string, actions: [string, () => void][]) {
  const p = document.createElement('p'), s = document.createElement('small'), row = document.createElement('div');
  p.textContent = title; s.textContent = note;
  for (const [label, run] of actions) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.onclick = () => { popFrom = null; hidePop(); getSelection()?.removeAllRanges(); run(); };
    row.append(b);
  }
  pop.replaceChildren(p, s, row);
  pop.hidden = false;
  const d = desk.getBoundingClientRect();
  const x = Math.max(4 - d.left + 8, Math.min(at.left - d.left, innerWidth - d.left - pop.offsetWidth - 12));
  const below = at.bottom + pop.offsetHeight + 16 < innerHeight;
  pop.style.left = x + 'px';
  pop.style.top = (below ? at.bottom - d.top + 8 : at.top - d.top - pop.offsetHeight - 8) + 'px';
}
function inspect(el: HTMLElement) {
  const d = details.get(el)!;
  showPop(el.getBoundingClientRect(), d.value, 'The AI sees [' + d.label + ']' + (d.count > 1 ? ', ' + d.count + ' times' : ''), [
    [d.count > 1 ? 'Leave them visible' : 'Leave it visible', () => { shown.add(d.value); added.delete(d.value); render(); }],
  ]);
  popFrom = el;
}
textBox.addEventListener('click', (e) => { const el = (e.target as Element).closest<HTMLElement>('.hid'); if (el) inspect(el); });
textBox.addEventListener('keydown', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('.hid');
  if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); inspect(el); pop.querySelector('button')?.focus(); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePop(); });
document.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('.pop, #text .hid')) { popFrom = null; hidePop(); } });

// select any other words to hide them
document.addEventListener('pointerup', (e) => {
  if ((e.target as Element).closest?.('.pop')) return;
  setTimeout(() => {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return;
    const r = s.getRangeAt(0);
    if (!textBox.contains(r.commonAncestorContainer) || r.cloneContents().querySelector('.hid')) return;
    const value = r.toString().trim();
    if (value.length < 2 || value.length > 200 || value.includes('\n')) return;
    const as = (label: string, kind: Kind): [string, () => void] => [label, () => { shown.delete(value); off.delete(GROUP_OF[kind]); added.set(value, kind); render(); }];
    showPop(r.getBoundingClientRect(), 'Hide “' + (value.length > 60 ? value.slice(0, 60) + '…' : value) + '”', 'Everywhere in this text, as:', [
      as('Person', 'Person'), as('Number', 'ID'), as('Place', 'Place'), as('Something else', 'Detail'),
    ]);
  });
});

/* ------------------------------------------------------------------ start */
document.fonts.ready.then(() => read(EXAMPLE_TEXT, true));
