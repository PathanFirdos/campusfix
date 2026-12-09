"""Turns text into numbers (an "embedding") so that similar meanings are close together.

Uses a free multilingual model that runs on your own laptop, so it needs no API key
and works for English, Hindi and Marathi. Install it with: pip install -r requirements-ml.txt
The first run downloads the model (about 120 MB).
"""
from app.config import EMBEDDING_MODEL


class LocalEmbedder:
    def __init__(self, model_name: str = EMBEDDING_MODEL):
        self.model_name = model_name
        self._model = None

    def _load(self):
        if self._model is None:
            from sentence_transformers import SentenceTransformer  # heavy import, so it is done late
            self._model = SentenceTransformer(self.model_name)
        return self._model

    def embed(self, texts: list[str]) -> list[list[float]]:
        """One normalized vector per text. For normalized vectors, similarity = dot product."""
        vectors = self._load().encode(texts, normalize_embeddings=True)
        return [[float(x) for x in v] for v in vectors]


_embedder: LocalEmbedder | None = None


def get_embedder() -> LocalEmbedder:
    global _embedder
    if _embedder is None:
        _embedder = LocalEmbedder()
    return _embedder
