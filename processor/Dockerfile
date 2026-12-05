FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY processor/main.py ./processor/main.py
EXPOSE 8000
CMD ["python","-m","uvicorn","processor.main:app","--host","0.0.0.0"]
