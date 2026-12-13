# ECOE APS — Simulador clínico ambulatorio

Aplicación web local para practicar estaciones ECOE con casos sintéticos basados en los materiales de estudio de esta carpeta. Incluye entrevista conversacional, voz del paciente, variantes de casos, cronómetro, cierre clínico, evaluación por checklist e historial.

> Herramienta educativa. La puntuación es orientativa y no equivale a una evaluación ECOE oficial ni reemplaza la revisión docente.

## Inicio rápido en Windows

1. Instala **Python 3.11 o superior**.
2. Haz clic derecho en `iniciar.ps1` y selecciona **Ejecutar con PowerShell**. Si la política de ejecución lo impide, abre PowerShell en esta carpeta y ejecuta:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\iniciar.ps1
   ```

3. La primera ejecución crea `.venv` e instala las dependencias dentro del proyecto.
4. Se abrirá `http://127.0.0.1:8765`.
5. Pulsa **Configurar API** e ingresa:
   - URL: `https://api.openai.com/v1` o la URL de otro proveedor compatible con OpenAI.
   - Modelo: el identificador habilitado en tu cuenta.
   - Clave API.

La clave ingresada en la interfaz se mantiene **solo en memoria** y se borra al cerrar el servidor. Para configurarla de forma persistente y local, copia `.env.example` como `.env` y completa los valores. No compartas ese archivo.

## Banco de casos

El banco incluye **48 casos base y 96 variantes** (cada intento usa una variante, nunca la plantilla):

- **Salud mental (11):** depresión, riesgo suicida, bipolaridad, psicosis, TDAH, TEA, deterioro cognitivo, consumo de alcohol, ansiedad, pánico e insomnio.
- **Respiratorio (11):** bronquiolitis, sibilancias, asma, crisis asmática, neumonía, EPOC, broncoconstricción por ejercicio y rehabilitación posterior a COVID.
- **Dolor y artrosis (10):** artrosis, dolor lumbar y radicular, fibromialgia, neuropatía, dolor con riesgo suicida, cervicalgia y uso prolongado de opioides.
- **Hipertensión arterial (4):** confirmación diagnóstica, control y adherencia, riesgo cardiovascular y cifras severas.
- **Diabetes tipo 2 (4):** diagnóstico inicial, control inadecuado, pie diabético e hipoglucemia.
- **Pediatría (4):** control de salud infantil y alimentación, constipación, apoyo a la lactancia y alertas del desarrollo.
- **Embarazo (4):** control prenatal inicial, preeclampsia, infección urinaria y disminución de movimientos fetales.

Cada caso declara sus fuentes locales (resúmenes y autoevaluaciones de la carpeta APS) y un checklist con ítems críticos de seguridad.

## Uso de una estación

1. Filtra el banco o selecciona un caso aleatorio.
2. Escoge una de las dos variantes o deja que el sistema elija.
3. Selecciona **Práctica** (el tiempo no bloquea) o **Examen** (el chat se bloquea al cumplirse el tiempo).
4. Realiza la anamnesis mediante texto o micrófono. El paciente responde según la información confidencial del caso, sin entregar voluntariamente toda la historia.
5. Verbaliza las maniobras de examen físico que deseas realizar.
6. Finaliza y registra tu hipótesis diagnóstica y plan de manejo.
7. Revisa el checklist, las evidencias, las omisiones críticas, la respuesta modelo y las fuentes.

## Voz

- **Voz del paciente:** Edge TTS, con voces `es-CL-CatalinaNeural` y `es-CL-LorenzoNeural`. Requiere conexión a internet.
- **Reconocimiento del alumno:** Web Speech API del navegador (`es-CL`), normalmente disponible en Microsoft Edge o Google Chrome. Según el navegador, el reconocimiento puede utilizar un servicio externo.
- Si el reconocimiento no está disponible o no concedes permiso para el micrófono, puedes continuar siempre por texto.
- El botón de voz del paciente puede desactivarse durante cualquier estación.

## Privacidad

Los casos son sintéticos. No ingreses datos identificables de pacientes reales. Las preguntas, respuestas y cierres clínicos se envían al proveedor API configurado para generar la conversación y la evaluación. El historial local se guarda en `data/ecoe.db` y no contiene la clave API.

Cada proveedor aplica sus propias condiciones a ese contenido. Los endpoints de prueba de NVIDIA (`integrate.api.nvidia.com`) declaran que las entradas y salidas pueden registrarse y usarse para mejorar sus productos; los planes gratuitos de Google, Groq y OpenRouter también pueden usar el contenido para mejorar sus servicios. Si eso no es aceptable, usa un modelo local (LM Studio u Ollama), donde nada sale de tu equipo.

## Estructura

```text
entrenador_ecoe/
├── app/                 # API, casos, sesiones, LLM y Edge TTS
├── data/
│   ├── cases/           # Banco de casos por tema
│   └── case_schema.json # Contrato de cada caso y sus variantes
├── static/              # Interfaz web sin dependencias externas
├── tests/               # Pruebas automatizadas
├── .env.example
├── iniciar.ps1
└── requirements.txt
```

Cada caso tiene información pública, historia confidencial, hallazgos por maniobra, checklist observable, respuesta modelo, fuentes y dos variantes. El caso base actúa como plantilla común; cada intento utiliza una de las dos variantes.

## Compartir en la nube (gratis, sin que tus compañeros instalen nada)

El proyecto incluye `Dockerfile` listo para desplegar en **Hugging Face Spaces (Docker)** o **Render** con una API compartida de NVIDIA y límite de **5 casos diarios por usuario** (`ECOE_DAILY_SHARED_LIMIT=5`). Si alguien agota su cuota diaria, puede ingresar su propia clave gratuita (por ejemplo Google Gemini) desde **Configurar API**; esa clave se guarda solo en su navegador.

Variables de entorno recomendadas en el hosting (como *Secrets*):

- `OPENAI_API_KEY`: tu clave de NVIDIA NIM (`nvapi-...`).
- `OPENAI_BASE_URL`: `https://integrate.api.nvidia.com/v1`
- `OPENAI_MODEL`: `mistralai/mistral-large-4-1t-a52b` (o el modelo que prefieras en NVIDIA).
- `ECOE_DAILY_SHARED_LIMIT`: `5`
- `ECOE_STATS_TOKEN`: clave privada opcional para consultar el panel `/stats?token=TU_CLAVE` (sin ella, las estadísticas quedan deshabilitadas).

### Pasos rápidos en Hugging Face Spaces
1. Crea una cuenta en [huggingface.co](https://huggingface.co) y pulsa **New Space**.
2. Elige **Docker** (plantilla *Blank*) y visibilidad **Public** (o *Private* si prefieres).
3. Sube el contenido de `entrenador_ecoe/` (sin `.env` ni `.venv`).
4. En **Settings → Variables and secrets**, agrega `OPENAI_API_KEY` como **Secret** y `OPENAI_BASE_URL`, `OPENAI_MODEL`, `ECOE_DAILY_SHARED_LIMIT` como **Variables**.
5. Comparte el enlace del Space con tus compañeros.

## Instalación y pruebas manuales

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8765
```

## Solución de problemas

- **La API no está configurada:** abre Configurar API antes de conversar o evaluar.
- **Error 400 “unexpected model name format”:** estás usando el nombre de pantalla. El campo Modelo lleva el identificador exacto, sin espacios ni mayúsculas: `gemini-3.8-flash`, no `Gemini 3.8 Flash`. Usa **Ver modelos** para que el proveedor devuelva los identificadores válidos con tu clave.
- **Error 401/403:** revisa la clave, el proveedor y sus permisos.
- **Error 404 del modelo:** verifica el identificador exacto del modelo y la URL base.
- **Error 429:** la cuenta no tiene cuota disponible o alcanzó un límite temporal.
- **No habla el paciente:** revisa internet, el volumen y que la voz esté activada. Edge TTS es independiente de la API de conversación.
- **No funciona el micrófono:** usa Edge/Chrome, concede el permiso en `localhost` o continúa por texto.

## Límites de la simulación

La aplicación puede evaluar si una maniobra fue mencionada y si su interpretación es coherente, pero no puede validar su ejecución motora. Complementa el entrenamiento con práctica presencial y revisión de las pautas por parte de docentes.
