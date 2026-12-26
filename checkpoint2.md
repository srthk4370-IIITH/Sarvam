# Checkpoint 2 submission

**Demo video (15 s):** https://drive.google.com/file/d/1OMMD_UpOc1mlD5IoFARZz1AS8W-SRtVf/view?usp=sharing

| Field | Answer |
| --- | --- |
| Project name | Reading Companion |
| Track | Read More Books |
| Problem | People start books and drop them. Dense or old books are hard to follow, many readers would rather read in their own language, and people forget what they've read. Most reading aids spoil the plot or just summarise. |
| Solution | A reading companion that reads with you in your language, remembers the book for you, and never spoils it. Tools appear only when you ask for them. |
| Sarvam product used | Bulbul v4 (text to speech), Sarvam Translate, sarvam-105b. Also built on: Sarvam Vision (Document AI), Saaras v4 (speech to text), Sarvam Prism (Decisions). |
| What it does | Upload a book or a scan, or photograph a page. Listen to any page in 9 Indian languages, with a different voice for each character, and see the translation beside the original. |
| How it's connected | The Next.js frontend calls our FastAPI backend. The backend calls Sarvam through the official `sarvamai` Python SDK: sarvam-105b works out who speaks each line, Sarvam Translate translates the page, and Bulbul speaks each part in its own voice. The API key stays on the server only, and results are cached to save credits. |

## What the video shows
Pride and Prejudice, chapter 1, in the dark reader. Listen is set to Tamil: the Tamil translation appears beside the English, and the narrator (`gokul_ta_narration`) and Mrs. Bennet (`meenakshi_ta_narration`) speak in different Bulbul voices.
