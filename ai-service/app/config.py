import os
from pathlib import Path

from dotenv import load_dotenv

# .env sits in the main campusfix folder (two levels above this file).
# Inside Docker there is no .env file, and the values come from docker-compose instead.
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://campusfix:campusfix@localhost:5432/campusfix")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

# Duplicate detection. The model gives 384 numbers per text, which matches vector(384) in schema.sql.
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "paraphrase-multilingual-MiniLM-L12-v2")
EMBEDDING_DIMENSIONS = 384
# Chosen on the 30 tuning pairs with the multilingual MiniLM model (see eval/run_duplicates.py). Re-run the eval if you change the model.
DUPLICATE_THRESHOLD = float(os.getenv("DUPLICATE_THRESHOLD", "0.54"))
