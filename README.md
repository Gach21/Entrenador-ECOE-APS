# ECOE APS — Open-Source OSCE / ECOE Trainer

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Status](https://img.shields.io/badge/status-active-brightgreen.svg)
![Python](https://img.shields.io/badge/python-3.11%2B-blue.svg)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688.svg)

An open-source clinical exam simulator designed to help medical students practice **OSCE / ECOE** (*Objective Structured Clinical Examination*) stations in Primary Health Care (*Atención Primaria de Salud — APS*) through conversational AI patients, timed stations, automated rubric scoring, and standardized clinical checklists.

*(Versión en español: Simulador clínico web open-source para que estudiantes de medicina practiquen estaciones ECOE de Atención Primaria de Salud con pacientes conversacionales, voz, variantes de casos, cronómetro y evaluación estandarizada por checklist).*

> **Educational Disclaimer:** All cases are synthetic. Scoring is orientative, cannot validate physical motor execution, and does not replace official OSCE/ECOE evaluations or faculty supervision.

---

## Why This Project Exists

Preparing for **OSCE / ECOE** exams is stressful, high-stakes, and expensive. Most medical students—especially in Latin America and Spanish-speaking regions—lack consistent access to standardized patients or affordable simulation platforms. **ECOE APS** democratizes high-quality clinical practice by providing a free, extensible, local-first trainer backed by **48 base cases and 96 clinical variants** grounded in primary care clinical guidelines.

## Demo / Screenshots

**Live Demo:** [https://entrenador-ecoe-aps.onrender.com/](https://entrenador-ecoe-aps.onrender.com/) *(hosted on Render free tier — first load may take ~30–60s to wake up)*

<img src="docs/screenshot.jpg" alt="ECOE APS — Case Bank and Station Interface" width="360" />

## Key Features

- **Interactive Clinical Stations:** Conversational patient simulation where the AI patient holds a confidential history (never volunteering everything upfront) and responds to history taking and verbalized physical exam maneuvers.
- **Practice & Exam Modes:** Run untimed **Practice** sessions or strict **Exam** simulations where the chat locks when the station timer expires.
- **Voice-Enabled Interaction:** Patient speech synthesis via Microsoft Edge TTS (`es-CL-CatalinaNeural` / `es-CL-LorenzoNeural`) and student speech recognition via the browser's Web Speech API (`es-CL`), with full text fallback.
- **Standardized Rubrics & Safety Checks:** Automated post-station evaluation checking observable checklist items, critical safety omissions, diagnostic hypotheses, management plans, evidence quotes, and model answers.
- **Extensible Case Format:** Cases are defined in structured JSON validated against [`data/case_schema.json`](data/case_schema.json). Every attempt runs on one of two distinct clinical variants rather than the raw template.
- **Privacy-First & Local-Friendly:** Runs locally on `127.0.0.1:8765` with session history stored locally in SQLite (`data/ecoe.db`). API keys entered in the UI stay in memory/browser only, and any OpenAI-compatible endpoint is supported—including local LLMs (Ollama, LM Studio) so zero data leaves your machine.
- **Cloud-Ready for Cohorts:** Includes a `Dockerfile` for easy deployment (e.g., Hugging Face Spaces or Render) with configurable daily shared quotas (`ECOE_DAILY_SHARED_LIMIT`).

## Case Bank Coverage (48 Base Cases / 96 Variants)

- **Mental Health (11):** depression, suicide risk, bipolar disorder, psychosis, ADHD, ASD, cognitive impairment, alcohol use, anxiety, panic, and insomnia.
- **Respiratory (11):** bronchiolitis, wheezing, asthma, acute asthma exacerbation, pneumonia, COPD, exercise-induced bronchoconstriction, and post-COVID rehabilitation.
- **Pain & Osteoarthritis (10):** osteoarthritis, low back/radicular pain, fibromyalgia, neuropathy, pain with suicide risk, neck pain, and chronic opioid use.
- **Hypertension (4):** diagnostic confirmation, adherence & control, cardiovascular risk, and severe hypertension.
- **Type 2 Diabetes (4):** initial diagnosis, suboptimal control, diabetic foot, and hypoglycemia.
- **Pediatrics (4):** well-child & nutrition checkup, constipation, breastfeeding support, and developmental red flags.
- **Pregnancy / Prenatal Care (4):** initial prenatal visit, preeclampsia, urinary tract infection, and decreased fetal movements.

## Tech Stack

- **Backend:** Python 3.11+, FastAPI, Uvicorn, Pydantic, httpx, python-dotenv, jsonschema
- **Frontend:** Vanilla HTML/CSS/JavaScript (zero external frontend dependencies) + Web Speech API (`es-CL`)
- **AI & Voice:** Any OpenAI-compatible LLM API (OpenAI, Anthropic/OpenAI-compatible proxies, Google Gemini, NVIDIA NIM, Groq, OpenRouter, Ollama, LM Studio) + `edge-tts`
- **Storage & Testing:** SQLite (`data/ecoe.db`), `pytest`
- **Deployment:** Docker (`Dockerfile`), PowerShell launcher (`iniciar.ps1`)

## Quick Start

### Option 1: Windows One-Click Launcher
1. Install **Python 3.11+**.
2. Clone the repository and run `iniciar.ps1`:
   ```powershell
   git clone https://github.com/Gach21/Entrenador-ECOE-APS.git
   cd Entrenador-ECOE-APS
   powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
   ```
3. The script creates `.venv`, installs dependencies, and opens `http://127.0.0.1:8765`.

### Option 2: Cross-Platform / Manual Setup
```bash
git clone https://github.com/Gach21/Entrenador-ECOE-APS.git
cd Entrenador-ECOE-APS
python -m venv .venv
```

Activate `.venv` (on Windows: `.venv\Scripts\activate`; on Linux/macOS: `source .venv/bin/activate`), then install and run:
```bash
pip install -r requirements-dev.txt
pytest
uvicorn app.main:app --host 127.0.0.1 --port 8765
```

### API Configuration
Click **Configurar API** in the web UI and enter:
- **URL:** Your OpenAI-compatible base URL (e.g., `https://api.openai.com/v1`, `https://integrate.api.nvidia.com/v1`, or a local Ollama/LM Studio URL).
- **Model:** Exact model ID enabled on your account.
- **API Key:** Kept in memory only (or configure persistently via `.env` from `.env.example`).

## Project Structure

```text
entrenador_ecoe/
├── app/                 # FastAPI backend, case loader, session store, LLM client, Edge TTS
├── data/
│   ├── cases/           # 7 primary-care clinical case banks (JSON)
│   └── case_schema.json # JSON Schema contract for base cases & variants
├── scripts/             # Case generation and maintenance scripts
├── static/              # Dependency-free web UI (HTML/CSS/JS)
├── tests/               # Automated pytest suite (API, cases, LLM)
├── .env.example         # Environment configuration template
├── Dockerfile           # Container image for Hugging Face Spaces / Render
├── iniciar.ps1          # Windows quick-start launcher
└── requirements.txt     # Runtime dependencies
```

## Cloud Deployment (Docker / Hugging Face Spaces)

The included `Dockerfile` supports deploying a shared instance with a per-user daily limit (`ECOE_DAILY_SHARED_LIMIT=5`). Set `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, and optionally `ECOE_STATS_TOKEN` (for `/stats?token=...`) as environment variables/secrets in your hosting provider.

## Roadmap

- [x] Core station timer, conversational AI patient, & standardized checklist engine
- [x] 48 base cases / 96 clinical variants across 7 primary care domains
- [x] Voice I/O (Edge TTS + Web Speech API) & Docker deployment support
- [ ] Peer-reviewed community library expansion & specialty tracks
- [ ] Full bilingual UI & case support (ES / EN)
- [ ] Exportable PDF/CSV performance reports for students and faculty
- [ ] Automated clinical evaluation benchmarks & expanded test coverage

## Contributing

Contributions from developers, medical students, and clinicians are welcome!
- **Developers:** Open an issue or submit a pull request for backend improvements, UI enhancements, or test coverage (`pytest`).
- **Medical Students & Educators:** Submit new clinical cases or peer-review existing checklists using [`data/case_schema.json`](data/case_schema.json).

## License

Distributed under the MIT License. See [`LICENSE`](LICENSE) for more information.
