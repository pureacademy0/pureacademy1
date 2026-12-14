FROM mcr.microsoft.com/powershell:lts-ubuntu-22.04

WORKDIR /app
COPY . /app
RUN mkdir -p /app/default-data && cp /app/data/course-videos.json /app/default-data/course-videos.json

ENV DATA_PATH=/app/data
EXPOSE 8080

CMD ["pwsh", "-NoLogo", "-File", "/app/server.ps1"]
