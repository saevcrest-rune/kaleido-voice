# Kaleido Voice
One page. Every format. One conversation.

Voice-first adaptive study helper: upload a PDF/photo, speak a request (English, Hindi, Marathi, Hinglish), get spoken + on-screen adapted content, then ask follow-ups.

## Run
    docker compose up --build      # open http://localhost:3000
    # optional AI features:
    ANTHROPIC_API_KEY=sk-... docker compose up --build

Without a key the app starts and shows a "key not set" banner.

## How it works
- Extraction/OCR: Claude reads PDFs and images and returns structured headings, text, diagrams and tables.
- Speech-to-text: browser Web Speech API (use Chrome). Low confidence triggers a confirm step; failures offer retry and typed input.
- Text-to-speech: browser speechSynthesis (en-IN, hi-IN, mr-IN).
- Follow-ups: document and chat history are sent with each turn.
