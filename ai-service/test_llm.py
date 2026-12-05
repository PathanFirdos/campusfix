from pathlib import Path
from dotenv import load_dotenv
from google import genai

# .env is one folder above ai-service
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

client = genai.Client()  # reads GEMINI_API_KEY from the environment
resp = client.models.generate_content(
    model="gemini-3.5-flash-lite",  # if "model not found", check Google's current model list
    contents="Say hello in Marathi."
)
print(resp.text)
