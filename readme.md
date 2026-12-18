# Quizzy

A multiple-choice quiz app that runs your own quiz JSON files. One web app (`web/`), packaged three ways:

| Target | Folder | How to run |
|---|---|---|
| Static webpage | `web/` | **Live: https://ytsin25.github.io/quizzy/** (redeployed from `web/` on every push). Or open `web/index.html` locally |
| Arch Linux app | `desktop/` | `cd desktop && makepkg -si` → run `quizzy` (uses the system `electron` package). Dev: `electron desktop` |
| Android app | `mobile/` | Download the APK from [Releases](https://github.com/ytSIN25/quizzy/releases/latest). Build it yourself with `./mobile/setup.sh` |

After changing anything in `web/`, rebuild the APK with `cd mobile && npm run apk`
(the Linux package picks up `web/` when you run `makepkg -si` again).

## Features

- **Open a JSON file** (or several) or **open a folder**. Everything is remembered. Remembered folders are re-read
  on every start, so edits you make to the files show up without importing again.
  - Linux app / Android app: the folder is remembered and re-read automatically.
  - Web, Chrome/Edge: same. After a browser restart, you may need to click *Reload* once to re-grant access.
  - Web, Firefox: you can only load a one-off copy of the folder. *Reload* asks you to pick the folder again.
- 2–6+ options per question; **multi-answer** questions use checkboxes and show "Select N answers".
- **Images** from links, in the question or the options. Tap to enlarge. In the viewer, scroll or pinch to zoom,
  drag to pan, and double-click to toggle zoom.
- **Random question order** (optional) and **answer options are always shuffled**.
- Optional instant feedback (shows right/wrong plus the explanation after each question), or answer everything and see results at the end.
- Pick how many questions to do. A quiz in progress survives closing the app.
- **Reports** tab: every finished attempt with its mark. Open one and switch between **Wrong** and **All** questions,
  **Retry wrong** (a new quiz made of only the ones you missed), or **Retake**.
- Keyboard (desktop): `1–6`/`A–F` choose, `Enter` check/next, `←`/`→` move.

## Quiz JSON format

```json
{
  "title": "My Quiz",
  "description": "optional",
  "questions": [
    {
      "question": "Which planet is red?",
      "options": ["Venus", "Mars", "Jupiter", "Mercury"],
      "answer": "B",
      "explanation": "optional, shown after answering"
    },
    {
      "question": "Pick the primes",
      "image": "https://example.com/picture.png",
      "options": ["2", "9", "11", "15", "17"],
      "answer": ["A", "C", "E"]
    }
  ]
}
```

- `answer` can be a **letter** (`"B"`), the **option text** (`"Mars"`), a **0-based index** (`1`), or a **list** of these
  for multi-answer. `"A, C"` also works. To use 1-based numbers, add `"answerIndexBase": 1` at the top level.
- Instead of `answer`, you can mark options directly: `"options": [{"text": "Nitrogen", "correct": true}, ...]`.
- `options` may also be an object: `{"A": "...", "B": "..."}`, with `"answer": "C"`.
- `image` can be one URL or a list. Images can also go inline in any text as `![alt](https://...)`.
- In text, `**bold**`, `` `code` `` and newlines (`\n`) are supported.
- The file can also be just the array of questions, with no wrapper object.
- Also accepted: `choices` for `options`, `text`/`q` for `question`, `correct`/`correctAnswer` for `answer`, `images` for `image`.

See `web/samples/sample-quiz.json`.

## Notes

- Data is stored in the app's IndexedDB (browser profile, Electron profile or Android WebView), not in the quiz files.
- Images need an internet connection. A broken link shows a warning in place of the image.
- Folder mode reads only `.json` files directly inside the folder (no subfolders).

## `/quizzy` skill (Claude Code & Claude app)

`skills/quizzy/` is a skill that writes quiz files in this format. You give it a topic, notes, a PDF or an
existing quiz, and it checks its output with `scripts/validate_quiz.py`.

- **Claude Code**: copy the folder to `~/.claude/skills/quizzy` (all projects) or `.claude/skills/quizzy`
  (this project only), then type `/quizzy 15 questions on TCP/IP from notes.pdf`.
- **Claude app**: Settings → Capabilities → Skills → upload `skills/quizzy.zip` (code execution must be on).
  Then use `/quizzy ...`, or just ask for a Quizzy quiz.
- Validate any quiz yourself: `python3 skills/quizzy/scripts/validate_quiz.py my-quiz.json`
