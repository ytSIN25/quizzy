/* Built-in copy of samples/sample-quiz.json (fetch() fails on file://). */
window.SAMPLE_QUIZ = {
  "title": "Sample Quiz: Science & Geography",
  "description": "Shows every feature: 4-6 options, multi-answer, images, explanations.",
  "questions": [
    {
      "question": "Which planet is known as the Red Planet?",
      "options": ["Venus", "Mars", "Jupiter", "Mercury"],
      "answer": "B",
      "explanation": "Iron oxide on its surface gives Mars its reddish colour."
    },
    {
      "question": "Which of these are **prime numbers**? (select all)",
      "options": ["2", "9", "11", "15", "17"],
      "answer": ["A", "C", "E"]
    },
    {
      "question": "What animal is shown in this picture?",
      "image": "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Cat03.jpg/500px-Cat03.jpg",
      "options": ["Dog", "Cat", "Fox", "Rabbit", "Ferret", "Otter"],
      "answer": "Cat"
    },
    {
      "question": "Which is the largest ocean on Earth?",
      "options": {
        "A": "Atlantic Ocean",
        "B": "Indian Ocean",
        "C": "Pacific Ocean",
        "D": "Arctic Ocean",
        "E": "Southern Ocean"
      },
      "answer": "C"
    },
    {
      "question": "Which gases make up most of Earth's atmosphere?",
      "options": [
        { "text": "Nitrogen", "correct": true },
        { "text": "Oxygen", "correct": true },
        { "text": "Carbon dioxide" },
        { "text": "Helium" }
      ],
      "explanation": "About 78% nitrogen and 21% oxygen."
    },
    {
      "question": "Images can also go inline in the text, like this:\n![Earth](https://upload.wikimedia.org/wikipedia/commons/thumb/9/97/The_Earth_seen_from_Apollo_17.jpg/500px-The_Earth_seen_from_Apollo_17.jpg)\nWhat is this?",
      "options": ["The Moon", "Earth", "Mars", "Neptune"],
      "answer": 1,
      "explanation": "\"answer\": 1 is a 0-based index (the 2nd option in the file). Letters like \"B\" avoid any confusion."
    }
  ]
};
