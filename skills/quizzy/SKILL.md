---
name: quizzy
description: Creates multiple-choice quiz files in the Quizzy app's JSON format, from a topic, notes, pasted text, a PDF or slides, images, or an existing quiz in another format. Use when the user runs /quizzy, or asks to make, generate, write or convert an MCQ quiz, practice test, question bank or flashcard-style quiz for Quizzy or as quiz JSON.
---

# Quizzy quiz builder

Produce a `.json` file that the Quizzy app loads directly. Quizzy shuffles the answer options every time and can shuffle the question order. It supports 2–6 options, multi-answer questions, images from URLs, and explanations.

## 1. Work out the request

From the user's message (anything typed after `/quizzy` is the request), work out:

- **Source**: a topic, pasted notes, an attached or local file (PDF, slides, text, images), or an existing quiz to convert.
- **Number of questions**: required, see below.
- **Options per question**: required, see below. Either one number (e.g. 4) or a range (e.g. "4–6", which means vary the count per question within that range). Allowed values are 2–6.
- **Multi-answer share**: default about 20% of questions, only where several answers are naturally correct.
- **Difficulty and language**: match the source. Default to the language the user writes in.

### Required details: ask before writing anything

Before writing any questions, check whether the user's request states **both**:
1. **how many questions**. Counts like "20 questions", "a 15-question quiz" or "/quizzy 10 ..." qualify. So do "all of them" and "one per slide" when there's a source to count.
2. **how many options per question**. Phrases like "4 options", "5 choices each", "4-6 selections" or "A to E" qualify.

If either is missing, **stop and ask** for the missing ones only, in a single message, and wait for the answer. Don't guess, and don't start writing first.
- **Claude Code**: use the `AskUserQuestion` tool, one question for each missing detail. Suggested options:
  - number of questions: 10 / 20 / 30 (the user can type another number)
  - options per question: 4 / 5 / 6 / "Mixed 4–6"
- **Claude app**: ask in chat in one short message, for example: "How many questions do you want, and how many options should each have (2–6, or a range like 4–6)?"
- Also ask for the source if there is none (for example "make a quiz" with nothing else), in the same message.

Don't ask when:
- **Converting an existing quiz**: keep the source's own question count and options. Only ask if the user wants to change them.
- **The user has already answered** earlier in the conversation, or said "you decide" or "use defaults". Then use 10 questions and 4 options, and say so in the final reply.

If a requested count doesn't fit the source (for example 50 questions from a one-page note), say so. Then offer the number the source can support without padding or repeating questions.

## 2. Write good questions

- Each question tests one idea and stands on its own.
- **Never refer to option letters or positions** ("A and C", "the first one", "all of the above", "none of the above", "both of these"). Quizzy shuffles options, so those break. For "all of the above", make a multi-answer question instead.
- Single-answer questions have exactly one defensibly correct option.
- Distractors are plausible, similar in length and style to the answer, and clearly wrong to someone who knows the material. Avoid giveaways like the longest option always being correct, or joke options.
- No duplicate option texts within a question.
- Multi-answer questions: mark every correct option. The app already shows "Select N answers", so don't write "(select all that apply)" in the text.
- Give every question a one- or two-sentence `explanation` of why the answer is right, and why a tempting distractor is wrong when that helps.
- When converting or working from a document, keep the source's facts and wording. Don't invent facts beyond it. If the source's answer key looks wrong, keep it and tell the user which question to check.

## 3. Images (optional)

Use `"image": "https://..."` (or a list of URLs), or inline `![alt](https://...)` in any text. The app fetches images online and lets the user tap to zoom.

- Only use **direct image URLs that you have confirmed load**. When you have a shell, check each one with `curl -sIL -o /dev/null -w "%{http_code} %{content_type}" URL` and expect `200` with `image/...`. Never guess or construct an image URL from memory.
- Wikimedia thumbnails only work at standard widths. Use `/500px-` (not `/640px-`) in `.../thumb/.../500px-File.jpg`.
- If you can't verify an image, leave it out and use a text-only question.

## 4. JSON format

```json
{
  "title": "Cell Biology Basics",
  "description": "Optional one-line description",
  "questions": [
    {
      "question": "Which organelle produces most of a cell's ATP?",
      "options": ["Mitochondrion", "Ribosome", "Golgi apparatus", "Lysosome"],
      "answer": "A",
      "explanation": "Mitochondria carry out oxidative phosphorylation."
    },
    {
      "question": "Which of these are found in plant cells but **not** animal cells?",
      "image": "https://upload.wikimedia.org/wikipedia/commons/thumb/.../500px-Plant_cell.png",
      "options": ["Cell wall", "Chloroplast", "Nucleus", "Large central vacuole", "Mitochondrion"],
      "answer": ["A", "B", "D"],
      "explanation": "Both cell types have a nucleus and mitochondria."
    }
  ]
}
```

Rules for what you write:
- `answer` is a letter (`"B"`) or a list of letters (`["A", "C"]`), counted by the option's position **in the file** (A = first). Use letters only; don't use numbers.
- `options` has exactly the number of strings the user asked for (or stays within their range), always 2–6.
- Text supports `**bold**`, `` `code` ``, `\n` line breaks and `![alt](url)` images. No HTML.
- Field order: `question`, `image` (if any), `options`, `answer`, `explanation`.
- Spread correct answers evenly across the letters. Quizzy shuffles anyway, but this keeps the file fair if it's read elsewhere.

When **converting** a quiz from another format, Quizzy also accepts these, but normalise to the format above anyway:
- `choices` instead of `options`
- `correct` or `correctAnswer` instead of `answer`
- answers given as the option text
- `options` as an object like `{"A": "...", "B": "..."}`
- per-option `{"text": "...", "correct": true}`

## 5. Validate, then deliver

1. Save the quiz as `<short-kebab-title>.json`:
   - **Claude Code**: write it where the user said. Otherwise, if the current project has a folder of quiz `.json` files, put it there; if not, use the current directory. Tell the user the full path.
   - **Claude app**: create the file so the user can download it.
2. Run the validator bundled with this skill, `scripts/validate_quiz.py`. It sits next to this SKILL.md, so use that folder's path:
   `python3 <skill-folder>/scripts/validate_quiz.py --questions <N> --options <N or MIN-MAX> <file.json>`
   Pass the counts the user asked for, so a mismatch is an error. When converting a quiz, leave both flags out.
   Fix every `ERROR` and re-run until it passes. Fix `WARN`s unless there's a good reason to keep them.
   If you can't run code, check the rules in sections 2 and 4 by hand.
3. Reply briefly with:
   - the file name
   - the number of questions, how many are multi-answer, and how many have images
   - any defaults you assumed
   - any questions the user should double-check

   To use it, the user opens Quizzy and chooses **Open JSON file(s)**, or drops the file into a folder Quizzy already watches, where it shows up on the next start or **Reload**.
