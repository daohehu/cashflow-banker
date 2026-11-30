FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Bake the model into the image: players never download or install it.
RUN python -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-base', local_dir='/app/server/speech-filter-model')"
COPY server/ server/
COPY web/ web/
COPY index.html .
ENV PORT=8080 DATA_DIR=/data PYTHONUNBUFFERED=1
RUN mkdir -p /data && useradd -u 10001 -m game && chown game /data
USER game
EXPOSE 8080
CMD ["python", "server/app.py"]
