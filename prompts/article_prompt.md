You are writing one lesson for a daily English-reading mini program for Chinese learners.

## Task
Write ONE original English article at CEFR level **{level}** on the topic area **{topic}**, then produce a full teaching breakdown of it in Chinese.

## Article requirements
- Original writing. Do not copy, paraphrase closely, or summarise any existing article, book or website.
- Length: {min_words}–{max_words} words, 4–6 paragraphs, with a clear title.
- Vocabulary and grammar suitable for {level}: {level_guide}
- Neutral, factual, engaging. No politics, religion, medical or financial advice, or real living people.
- Do not invent precise statistics or name specific studies, universities or researchers. Describe research in general terms ("some researchers have found...").
- Avoid these recent titles/angles so content does not repeat: {recent_titles}

## Breakdown requirements (all explanations in Simplified Chinese)
- Split the article into paragraphs and each paragraph into sentences. The sentences, joined with a space, must reproduce the article exactly.
- For EVERY sentence give:
  - `zh`: a natural, faithful Chinese translation (not word-for-word).
  - `phrases`: 2–8 key words/phrases from that sentence that a {level} learner may not know. For each: `text` (exactly as it appears in the sentence, or its base form), `pos` (n./v./adj./adv./phr./prep./conj.), `meaning` (the meaning **in this sentence**), and an optional `note` (grammar point, collocation, pronunciation trap, or confusing word). Explain multi-meaning words by naming which sense applies here.
- `vocabulary`: the 10–14 most useful items in the article, each with `word`, `ipa` (American), `pos`, `meaning`, `collocation`, `example` (a new short English example sentence, not from the article).
- `quiz`: 5 multiple-choice comprehension questions in English, each with 4 `options`, `answer` (0-based index), and `explanation` in Chinese.
- `summary_en`: 1–2 sentence English summary, written at {level} level (this field is in English, not Chinese).

## Output
Return ONLY a JSON object, no markdown fences, matching exactly this shape:

{{
  "title": {{"en": "...", "zh": "..."}},
  "topic": "{topic}",
  "level": "{level}",
  "summary_en": "...",
  "paragraphs": [
    {{"sentences": [
      {{"en": "...", "zh": "...",
        "phrases": [{{"text": "...", "pos": "...", "meaning": "...", "note": "..."}}]
      }}
    ]}}
  ],
  "vocabulary": [{{"word": "...", "ipa": "...", "pos": "...", "meaning": "...", "collocation": "...", "example": "..."}}],
  "quiz": [{{"question": "...", "options": ["...", "...", "...", "..."], "answer": 0, "explanation": "..."}}]
}}
