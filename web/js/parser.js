/* Turns a user's quiz JSON into the internal format, accepting common variations.
 *
 * Internal question shape:
 *   { text, images: [url], options: [{ text, image }], correct: [index], multiple: bool, explanation }
 */
(function () {
  const pick = (obj, keys) => {
    for (const k of keys) if (obj[k] !== undefined && obj[k] !== null) return obj[k];
    return undefined;
  };

  const toList = v => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);

  function parseQuiz(raw, fallbackName) {
    if (typeof raw === 'string') raw = JSON.parse(raw);
    let title, description, list, indexBase = 0;
    if (Array.isArray(raw)) {
      list = raw;
    } else if (raw && typeof raw === 'object') {
      title = pick(raw, ['title', 'name', 'quiz_title']);
      description = pick(raw, ['description', 'desc', 'subtitle']);
      list = pick(raw, ['questions', 'items', 'quiz', 'data']);
      if (raw.answerIndexBase === 1) indexBase = 1;
    }
    if (!Array.isArray(list)) throw new Error('No "questions" array found.');
    if (!list.length) throw new Error('The quiz has no questions.');
    const questions = list.map((q, i) => parseQuestion(q, i, indexBase));
    return {
      title: String(title || fallbackName || 'Untitled quiz'),
      description: description ? String(description) : '',
      questions,
    };
  }

  function parseQuestion(q, i, indexBase) {
    const where = `Question ${i + 1}`;
    if (!q || typeof q !== 'object') throw new Error(`${where}: not an object.`);

    const text = String(pick(q, ['question', 'text', 'q', 'prompt', 'title']) ?? '');
    const images = toList(pick(q, ['image', 'images', 'img', 'imageUrl', 'image_url'])).map(String);

    let rawOpts = pick(q, ['options', 'choices', 'selections', 'answers_list']);
    let optKeys = null;
    if (rawOpts && !Array.isArray(rawOpts) && typeof rawOpts === 'object') {
      optKeys = Object.keys(rawOpts);
      rawOpts = optKeys.map(k => rawOpts[k]);
    }
    if (!Array.isArray(rawOpts) || rawOpts.length < 2) {
      throw new Error(`${where}: needs an "options" list with at least 2 entries.`);
    }

    const correct = new Set();
    const options = rawOpts.map((o, idx) => {
      if (o && typeof o === 'object') {
        if (o.correct === true || o.isCorrect === true) correct.add(idx);
        return {
          text: String(pick(o, ['text', 'label', 'option', 'value']) ?? ''),
          image: pick(o, ['image', 'img']) ? String(pick(o, ['image', 'img'])) : '',
        };
      }
      return { text: String(o), image: '' };
    });

    const ans = pick(q, ['answer', 'answers', 'correct', 'correctAnswer', 'correct_answer', 'correctAnswers', 'correct_answers']);
    let tokens = toList(ans);
    // "A,C" / "A, C" -> ["A","C"] (only when every part is a single letter)
    if (tokens.length === 1 && typeof tokens[0] === 'string' && /^\s*[A-Za-z]\s*(,\s*[A-Za-z]\s*)+$/.test(tokens[0])) {
      tokens = tokens[0].split(',');
    }
    for (const t of tokens) {
      if (typeof t === 'boolean') continue; // option-level "correct" handled above
      const idx = resolveAnswer(t, options, optKeys, indexBase);
      if (idx < 0) throw new Error(`${where}: answer ${JSON.stringify(t)} doesn't match any option.`);
      correct.add(idx);
    }
    if (!correct.size) throw new Error(`${where}: no correct answer given.`);

    const correctArr = [...correct].sort((a, b) => a - b);
    return {
      text,
      images,
      options,
      correct: correctArr,
      multiple: q.multiple === true || q.multi === true || correctArr.length > 1,
      explanation: String(pick(q, ['explanation', 'explain', 'reason', 'note']) ?? ''),
    };
  }

  function resolveAnswer(t, options, optKeys, indexBase) {
    if (typeof t === 'number') {
      const idx = t - indexBase;
      return idx >= 0 && idx < options.length ? idx : -1;
    }
    const s = String(t).trim();
    if (optKeys) {
      const k = optKeys.findIndex(key => key.trim().toLowerCase() === s.toLowerCase());
      if (k >= 0) return k;
    }
    if (/^[A-Za-z]$/.test(s)) {
      const idx = s.toUpperCase().charCodeAt(0) - 65;
      if (idx < options.length) return idx;
    }
    if (/^\d+$/.test(s)) {
      const idx = Number(s) - indexBase;
      if (idx >= 0 && idx < options.length) return idx;
    }
    const norm = x => x.trim().toLowerCase();
    return options.findIndex(o => norm(o.text) === norm(s));
  }

  window.QuizParser = { parseQuiz };
})();
