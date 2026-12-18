/* Quizzy main app: library, quiz runner, reports. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- state
  const S = {
    quizzes: [],   // { id, fileName, title, description, questions, source: {type:'file'} | {type:'folder', folderId}, addedAt }
    folders: [],   // { id, kind, name, ref, count, errors: [{name, message}], scannedAt }
    reports: [],   // newest first
    session: null, // quiz in progress
    settings: { random: true, instant: true, theme: 'system' },
    reportFilter: {}, // reportId -> 'wrong' | 'all' (UI only)
  };

  const save = key => Store.set(key, S[key]).catch(e => toast('Could not save: ' + e.message, true));

  // ---------------------------------------------------------------- utils
  const $ = (sel, root = document) => root.querySelector(sel);
  const view = $('#view');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const safeUrl = u => /^(https?:\/\/|data:image\/)/i.test(String(u).trim());

  function imgTag(url, alt) {
    if (!safeUrl(url)) return `<span class="img-broken">Unsupported image link: ${esc(url)}</span>`;
    return `<img class="qimg" src="${esc(url.trim())}" alt="${esc(alt || '')}" loading="lazy" referrerpolicy="no-referrer">`;
  }

  /** Escaped text with a little markdown: ![alt](url), **bold**, `code`, newlines. */
  function rich(s) {
    let h = esc(s || '');
    h = h.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, url) => {
      const raw = url.replace(/&amp;/g, '&');
      return safeUrl(raw) ? `<img class="qimg" src="${url}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer">` : m;
    });
    h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
    return h.replace(/\n/g, '<br>');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const range = n => Array.from({ length: n }, (_, i) => i);

  function fmtDate(ts) {
    return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  function fmtDuration(ms) {
    const s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? `${h}h ${m}m` : m ? `${m}m ${sec}s` : `${sec}s`;
  }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const scoreColor = p => (p >= 80 ? 'var(--good)' : p >= 50 ? 'var(--warn)' : 'var(--bad)');
  const scoreBadge = p => (p >= 80 ? 'good' : p >= 50 ? 'warn' : 'bad');

  let toastTimer;
  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), bad ? 6000 : 2800);
  }

  // ---------------------------------------------------------------- modal
  const modal = $('#modal');
  function openModal(html, onMount) {
    modal.innerHTML = `<div class="dialog card">${html}</div>`;
    modal.hidden = false;
    onMount && onMount(modal.firstElementChild);
  }
  function closeModal() { modal.hidden = true; modal.innerHTML = ''; }
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden && !Lightbox.isOpen()) closeModal(); });

  function confirmDialog(message, okLabel = 'OK', danger = false) {
    return new Promise(resolve => {
      openModal(`
        <p style="margin-top:0">${esc(message)}</p>
        <div class="row" style="justify-content:flex-end">
          <button class="btn" data-r="0">Cancel</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" data-r="1">${esc(okLabel)}</button>
        </div>`, d => {
        d.addEventListener('click', e => {
          const r = e.target.dataset.r;
          if (r !== undefined) { closeModal(); resolve(r === '1'); }
        });
      });
    });
  }

  // ---------------------------------------------------------------- images (delegated)
  document.addEventListener('click', e => {
    const img = e.target.closest && e.target.closest('img.qimg');
    if (img) {
      e.preventDefault();
      e.stopPropagation();
      Lightbox.open(img.currentSrc || img.src, img.alt);
    }
  }, true);
  document.addEventListener('error', e => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.classList.contains('qimg')) {
      const span = document.createElement('span');
      span.className = 'img-broken';
      span.textContent = '⚠ Image failed to load: ' + img.getAttribute('src');
      img.replaceWith(span);
    }
  }, true);

  // ---------------------------------------------------------------- library: loading
  function addParsedFile(name, text, source) {
    const data = QuizParser.parseQuiz(JSON.parse(text), name.replace(/\.json$/i, ''));
    const id = source.type === 'folder' ? `folder:${source.folderId}:${name}` : `file:${name}`;
    const quiz = { id, fileName: name, ...data, source, addedAt: Date.now() };
    const i = S.quizzes.findIndex(q => q.id === id);
    if (i >= 0) S.quizzes[i] = quiz; else S.quizzes.push(quiz);
    return quiz;
  }

  async function importFiles() {
    let files;
    try { files = await Sources.pickFiles(); } catch (e) { return toast(e.message, true); }
    if (!files || !files.length) return;
    const errors = [];
    let ok = 0;
    for (const f of files) {
      try { addParsedFile(f.name, f.text, { type: 'file' }); ok++; }
      catch (e) { errors.push(`${f.name}: ${e.message}`); }
    }
    await save('quizzes');
    if (errors.length) showErrors(`Loaded ${ok} of ${files.length} file(s).`, errors);
    else toast(`Loaded ${ok} quiz${ok === 1 ? '' : 'zes'}.`);
    render();
  }

  function showErrors(title, errors) {
    openModal(`
      <h2>${esc(title)}</h2>
      <ul class="error-list">${errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>
      <div class="row" style="justify-content:flex-end;margin-top:1rem"><button class="btn primary" data-close>OK</button></div>`,
      d => d.querySelector('[data-close]').onclick = closeModal);
  }

  function applyFolderFiles(folder, files) {
    S.quizzes = S.quizzes.filter(q => !(q.source.type === 'folder' && q.source.folderId === folder.id));
    folder.errors = [];
    folder.count = 0;
    for (const f of files) {
      try { addParsedFile(f.name, f.text, { type: 'folder', folderId: folder.id }); folder.count++; }
      catch (e) { folder.errors.push({ name: f.name, message: e.message }); }
    }
    folder.scannedAt = Date.now();
    folder.needsPermission = false;
  }

  async function addFolder() {
    let r;
    try { r = await Sources.pickFolder(); } catch (e) { return toast(e.message, true); }
    if (!r) return;
    let folder = S.folders.find(f => f.kind === r.folder.kind && f.kind !== 'fsa' && f.kind !== 'snapshot' && f.ref === r.folder.ref);
    if (!folder) {
      folder = { id: uid(), ...r.folder };
      S.folders.push(folder);
    }
    applyFolderFiles(folder, r.files);
    await Promise.all([save('folders'), save('quizzes')]);
    toast(`Folder "${folder.name}": ${folder.count} quiz file(s) loaded.`);
    render();
  }

  async function rescanFolder(folder, interactive) {
    try {
      const files = await Sources.readFolder(folder, interactive);
      if (!files) return false;
      applyFolderFiles(folder, files);
      return true;
    } catch (e) {
      if (e.needsPermission) folder.needsPermission = true;
      else folder.errors = [{ name: '(folder)', message: e.message }];
      return false;
    }
  }

  async function rescanAll() {
    const auto = S.folders.filter(f => Sources.canRescan(f));
    if (!auto.length) return;
    await Promise.all(auto.map(f => rescanFolder(f, false)));
    await Promise.all([save('folders'), save('quizzes')]);
  }

  async function loadSample() {
    const text = JSON.stringify(window.SAMPLE_QUIZ);
    addParsedFile('sample-quiz.json', text, { type: 'file' });
    await save('quizzes');
    render();
  }

  // ---------------------------------------------------------------- library: view
  function lastReportFor(quizId) { return S.reports.find(r => r.quizId === quizId); }

  function quizCard(q) {
    const last = lastReportFor(q.id);
    const multi = q.questions.filter(x => x.multiple).length;
    const p = last && pct(last.correct, last.total);
    return `
      <div class="card item clickable" data-start="${esc(q.id)}">
        <div class="grow">
          <div class="title">${esc(q.title)}</div>
          <div class="meta">${q.questions.length} questions${multi ? ` · ${multi} multi-answer` : ''} · ${esc(q.fileName)}</div>
        </div>
        ${last ? `<span class="badge ${scoreBadge(p)}" title="Last score">${p}%</span>` : ''}
        ${q.source.type === 'file' ? `<button class="btn ghost sm" data-remove-quiz="${esc(q.id)}" title="Remove">✕</button>` : ''}
      </div>`;
  }

  const folderKindLabel = { fsa: 'Folder (auto-reload)', electron: 'Folder (auto-reload)', android: 'Folder (auto-reload)', snapshot: 'Folder snapshot (reload = pick again)' };

  function renderLibrary() {
    const files = S.quizzes.filter(q => q.source.type === 'file');
    const sess = S.session;
    view.innerHTML = `
      ${sess ? `
        <div class="card item resume" style="margin-bottom:1rem">
          <div class="grow">
            <div class="title">Quiz in progress: ${esc(sess.title)}</div>
            <div class="meta">${sess.items.filter(answered).length} / ${sess.items.length} answered</div>
          </div>
          <a class="btn primary" href="#/quiz">Resume</a>
        </div>` : ''}

      <div class="actions">
        <button class="btn primary" id="btn-files">📄 Open JSON file(s)</button>
        <button class="btn" id="btn-folder">📁 Open folder</button>
      </div>
      <p class="muted small">Quizzes stay saved in the app. Folders are re-read every time the app starts, so edits to files there show up automatically.</p>

      ${S.folders.map(f => {
        const qs = S.quizzes.filter(q => q.source.type === 'folder' && q.source.folderId === f.id);
        return `
          <div class="section-title">
            <h2>📁 ${esc(f.name)}</h2>
            <span class="muted small folder-kind">${folderKindLabel[f.kind] || ''}</span>
            <span class="spacer"></span>
            <button class="btn sm" data-rescan="${f.id}">↻ Reload</button>
            <button class="btn sm danger" data-remove-folder="${f.id}">Remove</button>
          </div>
          ${f.needsPermission ? `<p class="small" style="color:var(--warn)">The browser needs permission again — click Reload.</p>` : ''}
          ${f.errors && f.errors.length ? `<ul class="error-list">${f.errors.map(e => `<li>${esc(e.name)}: ${esc(e.message)}</li>`).join('')}</ul>` : ''}
          <div class="list">${qs.map(quizCard).join('') || '<p class="muted small">No quiz files (.json) in this folder.</p>'}</div>`;
      }).join('')}

      ${files.length ? `
        <div class="section-title"><h2>📄 Loaded files</h2></div>
        <div class="list">${files.map(quizCard).join('')}</div>` : ''}

      ${!S.quizzes.length && !S.folders.length ? `
        <div class="empty">
          <div class="big">🗂️</div>
          <p>No quizzes yet. Open a quiz JSON file or a folder of them.</p>
          <button class="btn" id="btn-sample">Try the sample quiz</button>
        </div>` : ''}
    `;

    $('#btn-files').onclick = importFiles;
    $('#btn-folder').onclick = addFolder;
    const sample = $('#btn-sample');
    if (sample) sample.onclick = loadSample;

    view.onclick = async e => {
      const t = e.target.closest('[data-start],[data-remove-quiz],[data-rescan],[data-remove-folder]');
      if (!t) return;
      if (t.dataset.removeQuiz) {
        e.stopPropagation();
        const q = S.quizzes.find(x => x.id === t.dataset.removeQuiz);
        if (await confirmDialog(`Remove "${q.title}" from the library? Reports are kept.`, 'Remove', true)) {
          S.quizzes = S.quizzes.filter(x => x !== q);
          await save('quizzes');
          render();
        }
      } else if (t.dataset.rescan) {
        const f = S.folders.find(x => x.id === t.dataset.rescan);
        const ok = await rescanFolder(f, true);
        await Promise.all([save('folders'), save('quizzes')]);
        if (ok) toast(`Reloaded "${f.name}": ${f.count} quiz file(s).`);
        render();
      } else if (t.dataset.removeFolder) {
        const f = S.folders.find(x => x.id === t.dataset.removeFolder);
        if (await confirmDialog(`Stop using folder "${f.name}"? Its quizzes leave the library (the files are not touched, reports are kept).`, 'Remove', true)) {
          S.folders = S.folders.filter(x => x !== f);
          S.quizzes = S.quizzes.filter(q => !(q.source.type === 'folder' && q.source.folderId === f.id));
          await Promise.all([save('folders'), save('quizzes')]);
          render();
        }
      } else if (t.dataset.start) {
        openStartDialog(S.quizzes.find(x => x.id === t.dataset.start));
      }
    };
  }

  // ---------------------------------------------------------------- start dialog
  async function openStartDialog(quiz) {
    if (!quiz) return;
    if (S.session && !(await confirmDialog('A quiz is already in progress. Starting a new one discards it.', 'Discard and continue', true))) return;
    const n = quiz.questions.length;
    openModal(`
      <h2>${esc(quiz.title)}</h2>
      ${quiz.description ? `<p class="muted">${rich(quiz.description)}</p>` : ''}
      <p class="muted small">${n} questions</p>
      <label class="field"><input type="checkbox" id="opt-random" ${S.settings.random ? 'checked' : ''}> Random question order</label>
      <label class="field"><input type="checkbox" id="opt-instant" ${S.settings.instant ? 'checked' : ''}> Show the answer right after each question</label>
      <label class="field">Number of questions <input type="number" id="opt-count" min="1" max="${n}" value="${n}"></label>
      <p class="muted small">Answer options are always shuffled.</p>
      <div class="row" style="justify-content:flex-end;margin-top:.5rem">
        <button class="btn" data-cancel>Cancel</button>
        <button class="btn primary" data-go>Start</button>
      </div>`, d => {
      d.querySelector('[data-cancel]').onclick = closeModal;
      d.querySelector('[data-go]').onclick = () => {
        S.settings.random = d.querySelector('#opt-random').checked;
        S.settings.instant = d.querySelector('#opt-instant').checked;
        const count = Math.min(n, Math.max(1, parseInt(d.querySelector('#opt-count').value, 10) || n));
        save('settings');
        closeModal();
        startSession(quiz.id, quiz.title, quiz.questions, { ...S.settings, count });
      };
    });
  }

  // ---------------------------------------------------------------- quiz session
  function startSession(quizId, title, questions, settings) {
    let order = range(questions.length);
    if (settings.random) order = shuffle(order);
    order = order.slice(0, settings.count || questions.length);
    S.session = {
      quizId, title, settings,
      startedAt: Date.now(),
      index: 0,
      items: order.map(i => ({
        q: questions[i],
        order: shuffle(range(questions[i].options.length)), // always shuffled
        selected: [],
        checked: false,
      })),
    };
    save('session');
    location.hash = '#/quiz';
    render();
  }

  const answered = it => it.selected.length > 0;
  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const isRight = it => sameSet(it.selected, it.q.correct);

  function renderQuiz() {
    const s = S.session;
    if (!s) {
      view.innerHTML = `
        <div class="empty">
          <div class="big">✏️</div>
          <p>No quiz in progress.</p>
          <a class="btn primary" href="#/library">Choose a quiz</a>
        </div>`;
      return;
    }
    const it = s.items[s.index];
    const q = it.q;
    const total = s.items.length;
    const done = s.items.filter(answered).length;
    const locked = s.settings.instant && it.checked;
    const last = s.index === total - 1;

    const optsHtml = it.order.map((orig, pos) => {
      const o = q.options[orig];
      const sel = it.selected.includes(orig);
      let cls = sel ? 'selected' : '';
      let mark = '';
      if (locked) {
        const ok = q.correct.includes(orig);
        if (ok && sel) { cls = 'correct'; mark = '✓'; }
        else if (!ok && sel) { cls = 'wrong'; mark = '✗'; }
        else if (ok) { cls = 'missed'; mark = '✓'; }
        else cls = '';
      }
      return `
        <button class="opt ${q.multiple ? 'multi' : ''} ${cls}" data-opt="${orig}" ${locked ? 'disabled' : ''}>
          <span class="key">${LETTERS[pos]}</span>
          <span class="otext">${rich(o.text)}${o.image ? imgTag(o.image) : ''}</span>
          ${mark ? `<span class="mark">${mark}</span>` : ''}
        </button>`;
    }).join('');

    view.innerHTML = `
      <div class="quiz-head">
        <h1>${esc(s.title)}</h1>
        <span class="spacer"></span>
        <span class="muted small">${done}/${total} answered</span>
        <button class="btn sm" id="btn-quit" title="Discard this attempt">Quit</button>
        <button class="btn sm primary" id="btn-finish">Finish</button>
      </div>
      <div class="progress"><div style="width:${pct(s.index + 1, total)}%"></div></div>

      <div class="card">
        <div class="muted small" style="margin-bottom:.4rem">Question ${s.index + 1} of ${total}</div>
        <div class="qtext">${rich(q.text)}</div>
        ${q.images.length ? `<div class="qimages">${q.images.map(u => imgTag(u)).join('')}</div>` : ''}
        ${q.multiple ? `<div class="hint">Select ${q.correct.length} answer${q.correct.length > 1 ? 's' : ''}</div>` : ''}
        <div class="options">${optsHtml}</div>
        ${locked ? `
          <div class="feedback ${isRight(it) ? 'good' : 'bad'}">${isRight(it) ? '✓ Correct' : '✗ Wrong'}</div>
          ${q.explanation ? `<div class="explain">${rich(q.explanation)}</div>` : ''}` : ''}
      </div>

      <div class="quiz-nav">
        <button class="btn" id="btn-prev" ${s.index === 0 ? 'disabled' : ''}>← Prev</button>
        <span class="spacer"></span>
        ${s.settings.instant && q.multiple && !it.checked
          ? `<button class="btn primary" id="btn-check" ${it.selected.length ? '' : 'disabled'}>Check</button>` : ''}
        ${last
          ? `<button class="btn ${locked || !s.settings.instant ? 'primary' : ''}" id="btn-finish2">Finish</button>`
          : `<button class="btn ${locked || !s.settings.instant ? 'primary' : ''}" id="btn-next">Next →</button>`}
      </div>

      <div class="palette">
        ${s.items.map((x, i) => {
          let c = '';
          if (s.settings.instant && x.checked) c = isRight(x) ? 'good' : 'bad';
          else if (answered(x)) c = 'answered';
          return `<button class="${c} ${i === s.index ? 'current' : ''}" data-go="${i}">${i + 1}</button>`;
        }).join('')}
      </div>
      <p class="muted small kbd-hint" style="margin-top:1rem">Keys: 1–6 or A–F choose · Enter check/next · ← → move</p>
    `;

    view.onclick = e => {
      const opt = e.target.closest('[data-opt]');
      if (opt) return choose(Number(opt.dataset.opt));
      const go = e.target.closest('[data-go]');
      if (go) return goTo(Number(go.dataset.go));
      const id = e.target.closest('button') && e.target.closest('button').id;
      if (id === 'btn-prev') goTo(s.index - 1);
      else if (id === 'btn-next') goTo(s.index + 1);
      else if (id === 'btn-check') check();
      else if (id === 'btn-finish' || id === 'btn-finish2') finish();
      else if (id === 'btn-quit') quit();
    };
  }

  function choose(orig) {
    const s = S.session, it = s.items[s.index];
    if (s.settings.instant && it.checked) return;
    if (it.q.multiple) {
      it.selected = it.selected.includes(orig) ? it.selected.filter(x => x !== orig) : [...it.selected, orig];
    } else {
      it.selected = [orig];
      if (s.settings.instant) it.checked = true;
    }
    save('session');
    renderQuiz();
  }

  function check() {
    const s = S.session, it = s.items[s.index];
    if (!it.selected.length) return;
    it.checked = true;
    save('session');
    renderQuiz();
  }

  function goTo(i) {
    const s = S.session;
    if (i < 0 || i >= s.items.length) return;
    s.index = i;
    save('session');
    renderQuiz();
    window.scrollTo({ top: 0 });
  }

  async function quit() {
    if (!(await confirmDialog('Quit this quiz? Your answers so far are discarded and no report is saved.', 'Quit', true))) return;
    S.session = null;
    await Store.del('session');
    location.hash = '#/library';
  }

  async function finish() {
    const s = S.session;
    const left = s.items.filter(x => !answered(x)).length;
    if (left && !(await confirmDialog(`${left} question${left > 1 ? 's are' : ' is'} unanswered and will count as wrong. Finish anyway?`, 'Finish'))) return;
    const items = s.items.map(it => ({ q: it.q, order: it.order, selected: it.selected, correct: isRight(it) }));
    const report = {
      id: uid(),
      quizId: s.quizId,
      title: s.title,
      date: Date.now(),
      durationMs: Date.now() - s.startedAt,
      settings: s.settings,
      total: items.length,
      correct: items.filter(x => x.correct).length,
      items,
    };
    S.reports.unshift(report);
    S.session = null;
    await Promise.all([save('reports'), Store.del('session')]);
    location.hash = '#/report/' + report.id;
  }

  // keyboard shortcuts on the quiz screen
  document.addEventListener('keydown', e => {
    if (currentRoute().name !== 'quiz' || !S.session || !modal.hidden || Lightbox.isOpen()) return;
    if (e.target.matches && e.target.matches('input, textarea, select')) return;
    const s = S.session, it = s.items[s.index];
    let pos = -1;
    if (/^[1-9]$/.test(e.key)) pos = Number(e.key) - 1;
    else if (/^[a-zA-Z]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) pos = e.key.toUpperCase().charCodeAt(0) - 65;
    if (pos >= 0 && pos < it.order.length) { e.preventDefault(); return choose(it.order[pos]); }
    if (e.key === 'ArrowRight') goTo(s.index + 1);
    else if (e.key === 'ArrowLeft') goTo(s.index - 1);
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (s.settings.instant && it.q.multiple && !it.checked && it.selected.length) check();
      else if (s.index < s.items.length - 1) goTo(s.index + 1);
      else finish();
    }
  });

  // ---------------------------------------------------------------- reports
  function ring(p, small) {
    return `<div class="score-ring ${small ? 'sm' : ''}" style="--p:${p};--c:${scoreColor(p)}"><span>${p}%</span></div>`;
  }

  function renderReports() {
    if (!S.reports.length) {
      view.innerHTML = `
        <div class="empty">
          <div class="big">📊</div>
          <p>No reports yet. Finish a quiz and its result shows up here.</p>
        </div>`;
      return;
    }
    view.innerHTML = `
      <div class="row" style="margin-bottom:.8rem">
        <h1 style="margin:0">Reports</h1>
        <span class="spacer"></span>
        <button class="btn sm danger" id="btn-clear">Delete all</button>
      </div>
      <div class="list">
        ${S.reports.map(r => {
          const p = pct(r.correct, r.total);
          return `
            <a class="card item clickable" href="#/report/${r.id}" style="color:inherit;text-decoration:none">
              ${ring(p, true)}
              <div class="grow">
                <div class="title">${esc(r.title)}</div>
                <div class="meta">${r.correct} / ${r.total} correct · ${fmtDate(r.date)} · ${fmtDuration(r.durationMs)}</div>
              </div>
              <span class="muted">›</span>
            </a>`;
        }).join('')}
      </div>`;
    $('#btn-clear').onclick = async () => {
      if (!(await confirmDialog('Delete all reports? This cannot be undone.', 'Delete all', true))) return;
      S.reports = [];
      await save('reports');
      render();
    };
  }

  function reviewQuestion(item, num) {
    const q = item.q;
    const opts = item.order.map((orig, pos) => {
      const o = q.options[orig];
      const sel = item.selected.includes(orig);
      const ok = q.correct.includes(orig);
      let cls = '', mark = '';
      if (ok && sel) { cls = 'correct'; mark = '✓ your answer'; }
      else if (!ok && sel) { cls = 'wrong'; mark = '✗ your answer'; }
      else if (ok) { cls = 'missed'; mark = '✓ correct'; }
      return `
        <div class="opt ${q.multiple ? 'multi' : ''} ${cls}">
          <span class="key">${LETTERS[pos]}</span>
          <span class="otext">${rich(o.text)}${o.image ? imgTag(o.image) : ''}</span>
          ${mark ? `<span class="mark small">${mark}</span>` : ''}
        </div>`;
    }).join('');
    return `
      <div class="card review-q">
        <div class="row">
          <span class="qnum">Question ${num}</span>
          <span class="spacer"></span>
          ${!item.selected.length ? '<span class="badge warn">Not answered</span>'
            : item.correct ? '<span class="badge good">Correct</span>' : '<span class="badge bad">Wrong</span>'}
        </div>
        <div class="qtext" style="margin-top:.4rem">${rich(q.text)}</div>
        ${q.images.length ? `<div class="qimages">${q.images.map(u => imgTag(u)).join('')}</div>` : ''}
        ${q.multiple ? `<div class="hint">${q.correct.length} correct answers</div>` : ''}
        <div class="options">${opts}</div>
        ${q.explanation ? `<div class="explain">${rich(q.explanation)}</div>` : ''}
      </div>`;
  }

  function renderReport(id) {
    const r = S.reports.find(x => x.id === id);
    if (!r) { location.hash = '#/reports'; return; }
    const wrong = r.items.filter(x => !x.correct);
    const filter = S.reportFilter[id] || (wrong.length ? 'wrong' : 'all');
    const p = pct(r.correct, r.total);
    const quizExists = S.quizzes.some(q => q.id === r.quizId);
    const shown = r.items.map((x, i) => [x, i + 1]).filter(([x]) => filter === 'all' || !x.correct);

    view.innerHTML = `
      <a href="#/reports" class="small">← All reports</a>
      <div class="card item" style="margin-top:.6rem">
        ${ring(p)}
        <div class="grow">
          <div class="title" style="font-size:1.15rem">${esc(r.title)}</div>
          <div class="meta">${r.correct} / ${r.total} correct · ${wrong.length} wrong</div>
          <div class="meta">${fmtDate(r.date)} · took ${fmtDuration(r.durationMs)}
            · ${r.settings.random ? 'random order' : 'in order'}</div>
        </div>
      </div>

      <div class="row" style="margin-top:1rem">
        <div class="seg">
          <button data-filter="wrong" class="${filter === 'wrong' ? 'on' : ''}">Wrong (${wrong.length})</button>
          <button data-filter="all" class="${filter === 'all' ? 'on' : ''}">All (${r.total})</button>
        </div>
        <span class="spacer"></span>
        ${wrong.length ? '<button class="btn sm" id="btn-retry-wrong">↻ Retry wrong</button>' : ''}
        ${quizExists ? '<button class="btn sm" id="btn-retake">↻ Retake quiz</button>' : ''}
        <button class="btn sm danger" id="btn-del">Delete</button>
      </div>

      ${shown.length ? shown.map(([x, n]) => reviewQuestion(x, n)).join('')
        : '<div class="empty"><div class="big">🎉</div><p>No wrong answers!</p></div>'}
    `;

    view.onclick = async e => {
      const f = e.target.closest('[data-filter]');
      if (f) { S.reportFilter[id] = f.dataset.filter; return renderReport(id); }
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.id === 'btn-del') {
        if (!(await confirmDialog('Delete this report?', 'Delete', true))) return;
        S.reports = S.reports.filter(x => x !== r);
        await save('reports');
        location.hash = '#/reports';
      } else if (btn.id === 'btn-retry-wrong') {
        if (S.session && !(await confirmDialog('A quiz is already in progress. Starting a new one discards it.', 'Discard and continue', true))) return;
        startSession(r.quizId, r.title.replace(/ \(retry\)$/, '') + ' (retry)', wrong.map(x => x.q),
          { random: true, instant: S.settings.instant, count: wrong.length });
      } else if (btn.id === 'btn-retake') {
        openStartDialog(S.quizzes.find(q => q.id === r.quizId));
      }
    };
  }

  // ---------------------------------------------------------------- router
  function currentRoute() {
    const h = location.hash.replace(/^#\/?/, '');
    const [name, arg] = h.split('/');
    return { name: name || 'library', arg };
  }

  function render() {
    const { name, arg } = currentRoute();
    const tab = name === 'report' ? 'reports' : name;
    document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
    view.onclick = null;
    if (name === 'quiz') renderQuiz();
    else if (name === 'reports') renderReports();
    else if (name === 'report') renderReport(arg);
    else renderLibrary();
  }

  window.addEventListener('hashchange', () => { closeModal(); render(); window.scrollTo({ top: 0 }); });

  // ---------------------------------------------------------------- theme
  const THEMES = { system: ['🖥️', 'System'], light: ['☀️', 'Light'], dark: ['🌙', 'Dark'] };
  const themeBtn = $('#theme-btn');

  function applyTheme() {
    const t = THEMES[S.settings.theme] ? S.settings.theme : 'system';
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try { localStorage.setItem('quizzy-theme', t); } catch (e) { /* storage blocked: theme still applies this session */ }
    themeBtn.textContent = THEMES[t][0];
    themeBtn.title = `Theme: ${THEMES[t][1]} (click to change)`;
    themeBtn.setAttribute('aria-label', themeBtn.title);
  }

  themeBtn.addEventListener('click', () => {
    const order = Object.keys(THEMES);
    S.settings.theme = order[(order.indexOf(S.settings.theme) + 1) % order.length];
    applyTheme();
    save('settings');
    toast(`Theme: ${THEMES[S.settings.theme][1]}${S.settings.theme === 'system' ? ' (follows your device)' : ''}`);
  });

  // ---------------------------------------------------------------- boot
  async function boot() {
    try {
      const [quizzes, folders, reports, session, settings] = await Promise.all(
        ['quizzes', 'folders', 'reports', 'session', 'settings'].map(k => Store.get(k)));
      S.quizzes = quizzes || [];
      S.folders = folders || [];
      S.reports = reports || [];
      S.session = session || null;
      if (settings) S.settings = { ...S.settings, ...settings };
    } catch (e) {
      toast('Storage unavailable: ' + e.message, true);
    }
    applyTheme();
    render();
    await rescanAll();
    if (currentRoute().name === 'library') render();
  }

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && Sources.platform === 'web') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  boot();
})();
