FROM python:3.11-slim
WORKDIR /code

# CPU-only PyTorch first. The default install pulls GPU libraries (about 2 GB more) that a CPU server never uses.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu

# Dependencies before the source code, so Docker reuses this layer when only the code changes.
# requirements-ml.txt holds sentence-transformers (the duplicate check).
COPY requirements.txt requirements-ml.txt ./
RUN pip install --no-cache-dir -r requirements.txt -r requirements-ml.txt

# The embedding model is saved in /models, which docker-compose mounts as a volume (downloaded once).
# /models is created and owned by the app user BEFORE the volume is mounted, so the volume stays writable.
ENV HF_HOME=/models
RUN useradd --create-home app && mkdir /models && chown app /models

COPY app ./app

USER app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]