#!/usr/bin/env python3
"""Validate a Quizzy quiz JSON file.

Usage: python3 validate_quiz.py [--questions N] [--options N | --options MIN-MAX] quiz.json [more.json ...]

--questions / --options check the quiz against what the user asked for (errors if it differs).
Exit code 0 = no errors (warnings allowed), 1 = errors found.

ERRORs are things the Quizzy app rejects or gets wrong.
WARNs are quality problems (option letters in text, missing explanations, ...).
"""
import json
import re
import sys
from collections import Counter

LETTER_REF = re.compile(
    r"\b(all|none|both|neither) of (the )?(above|these|them)\b"
    r"|\b(options?|answers?|choices?) [A-F]\b"
    r"|\b[A-F] (and|&|or) [A-F]\b",
    re.IGNORECASE,
)
INLINE_IMG = re.compile(r"!\[[^\]]*\]\(([^)\s]+)\)")


def as_list(v):
    if v is None or v == "":
        return []
    return v if isinstance(v, list) else [v]


def first(d, keys):
    for k in keys:
        if d.get(k) is not None:
            return d[k]
    return None


def resolve(token, texts, keys, base):
    """Mirror of the app's answer resolution. Returns option index or -1."""
    if isinstance(token, bool):
        return -1
    if isinstance(token, (int, float)):
        i = int(token) - base
        return i if 0 <= i < len(texts) else -1
    s = str(token).strip()
    if keys:
        for i, k in enumerate(keys):
            if k.strip().lower() == s.lower():
                return i
    if re.fullmatch(r"[A-Za-z]", s):
        i = ord(s.upper()) - 65
        if i < len(texts):
            return i
    if s.isdigit():
        i = int(s) - base
        if 0 <= i < len(texts):
            return i
    for i, t in enumerate(texts):
        if t.strip().lower() == s.lower():
            return i
    return -1


def check_url(url, where, errors):
    if not re.match(r"^(https?://|data:image/)", str(url).strip(), re.IGNORECASE):
        errors.append(f"{where}: image is not an http(s) URL: {url!r}")


def validate(path, want_q=None, want_opts=None):
    errors, warns = [], []
    try:
        with open(path, encoding="utf-8") as f:
            raw = json.load(f)
    except Exception as e:  # noqa: BLE001
        return [f"not valid JSON: {e}"], [], {}

    base = 0
    if isinstance(raw, list):
        qs, title = raw, None
    elif isinstance(raw, dict):
        qs = first(raw, ["questions", "items", "quiz", "data"])
        title = first(raw, ["title", "name", "quiz_title"])
        base = 1 if raw.get("answerIndexBase") == 1 else 0
        if not title:
            warns.append('no "title" (the file name will be used)')
    else:
        return ["top level must be an object with \"questions\" or an array"], [], {}

    if not isinstance(qs, list) or not qs:
        return ['no non-empty "questions" array'], warns, {}

    stats = Counter()
    seen = {}
    letter_counts = Counter()
    for n, q in enumerate(qs, 1):
        w = f"Q{n}"
        if not isinstance(q, dict):
            errors.append(f"{w}: not an object")
            continue
        text = str(first(q, ["question", "text", "q", "prompt", "title"]) or "")
        if not text.strip():
            warns.append(f"{w}: empty question text")
        key = text.strip().lower()
        if key and key in seen:
            warns.append(f"{w}: same question text as Q{seen[key]}")
        seen.setdefault(key, n)

        imgs = as_list(first(q, ["image", "images", "img", "imageUrl", "image_url"]))
        imgs += INLINE_IMG.findall(text)
        for u in imgs:
            check_url(u, w, errors)
        if imgs:
            stats["images"] += 1

        opts = first(q, ["options", "choices", "selections", "answers_list"])
        keys = None
        if isinstance(opts, dict):
            keys = list(opts.keys())
            opts = list(opts.values())
        if not isinstance(opts, list) or len(opts) < 2:
            errors.append(f'{w}: needs an "options" list with at least 2 entries')
            continue
        if want_opts and not (want_opts[0] <= len(opts) <= want_opts[1]):
            span = str(want_opts[0]) if want_opts[0] == want_opts[1] else f"{want_opts[0]}-{want_opts[1]}"
            errors.append(f"{w}: has {len(opts)} options, user asked for {span}")
        if len(opts) > 6:
            warns.append(f"{w}: {len(opts)} options (Quizzy is designed for up to 6)")

        texts, correct = [], set()
        for i, o in enumerate(opts):
            if isinstance(o, dict):
                if o.get("correct") is True or o.get("isCorrect") is True:
                    correct.add(i)
                t = str(first(o, ["text", "label", "option", "value"]) or "")
                if o.get("image"):
                    check_url(o["image"], f"{w} option {i + 1}", errors)
            else:
                t = str(o)
            texts.append(t)
            for u in INLINE_IMG.findall(t):
                check_url(u, f"{w} option {i + 1}", errors)
            if not t.strip() and not (isinstance(o, dict) and o.get("image")):
                errors.append(f"{w}: option {i + 1} is empty")

        dup = [t for t, c in Counter(x.strip().lower() for x in texts).items() if c > 1 and t]
        if dup:
            errors.append(f"{w}: duplicate options: {dup}")

        ans = first(q, ["answer", "answers", "correct", "correctAnswer", "correct_answer",
                        "correctAnswers", "correct_answers"])
        tokens = as_list(ans)
        if len(tokens) == 1 and isinstance(tokens[0], str) and re.fullmatch(
                r"\s*[A-Za-z]\s*(,\s*[A-Za-z]\s*)+", tokens[0]):
            tokens = tokens[0].split(",")
        for t in tokens:
            if isinstance(t, bool):
                continue
            i = resolve(t, texts, keys, base)
            if i < 0:
                errors.append(f"{w}: answer {t!r} doesn't match any option")
            else:
                correct.add(i)
            if isinstance(t, (int, float)):
                warns.append(f"{w}: numeric answer {t!r}; letters like \"B\" are unambiguous")

        if not correct:
            errors.append(f"{w}: no correct answer")
            continue
        if len(correct) == len(texts):
            warns.append(f"{w}: every option is correct")
        multi = len(correct) > 1 or q.get("multiple") is True
        stats["multi"] += multi
        for i in correct:
            letter_counts["ABCDEFGH"[i] if i < 8 else "?"] += 1

        for t in [text] + texts:
            if LETTER_REF.search(t):
                warns.append(f"{w}: refers to option letters/positions ({LETTER_REF.search(t).group(0)!r}); "
                             "options are shuffled in Quizzy")
                break
        if not str(first(q, ["explanation", "explain", "reason", "note"]) or "").strip():
            stats["no_expl"] += 1

    stats["questions"] = len(qs)
    if want_q is not None and len(qs) != want_q:
        errors.append(f"has {len(qs)} questions, user asked for {want_q}")
    if stats["no_expl"]:
        warns.append(f"{stats['no_expl']} question(s) have no explanation")
    single = [k for k, _ in letter_counts.most_common()]
    if len(qs) >= 8 and single and letter_counts[single[0]] > 0.5 * sum(letter_counts.values()):
        warns.append(f"answers are bunched on {single[0]} ({dict(letter_counts)})")
    return errors, warns, {"title": title, **stats, "answer_letters": dict(letter_counts)}


def parse_args(argv):
    want_q = want_opts = None
    paths = []
    it = iter(argv)
    for a in it:
        if a in ("--questions", "--options"):
            v = next(it, "")
            m = re.fullmatch(r"(\d+)(?:-(\d+))?", v)
            if not m:
                raise SystemExit(f"bad value for {a}: {v!r}")
            lo, hi = int(m.group(1)), int(m.group(2) or m.group(1))
            if a == "--questions":
                want_q = lo
            else:
                want_opts = (lo, hi)
        else:
            paths.append(a)
    return paths, want_q, want_opts


def main(argv):
    paths, want_q, want_opts = parse_args(argv)
    if not paths:
        print(__doc__)
        return 2
    bad = False
    for p in paths:
        errors, warns, info = validate(p, want_q, want_opts)
        print(f"== {p}")
        if info:
            print(f"   title: {info.get('title')!r} | questions: {info.get('questions', 0)} | "
                  f"multi-answer: {info.get('multi', 0)} | with images: {info.get('images', 0)}")
        for e in errors:
            print(f"   ERROR {e}")
        for w in warns:
            print(f"   WARN  {w}")
        print("   OK" if not errors else f"   FAILED ({len(errors)} error(s))")
        bad |= bool(errors)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
