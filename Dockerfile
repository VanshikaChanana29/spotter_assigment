FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py risk.py index.html *.json ./
COPY public/ public/
USER 10001
EXPOSE 8000
CMD ["waitress-serve","--listen=0.0.0.0:8000","app:application"]
