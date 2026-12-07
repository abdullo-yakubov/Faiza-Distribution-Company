FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /source
COPY src/ ./src/
RUN dotnet publish src/FaizaDistribution.Api/FaizaDistribution.Api.csproj -c Release -o /out
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out .
ENV ASPNETCORE_URLS=http://+:8080
# pg_dump и pg_restore той же основной версии, что и сервер. Старшую версию сервера pg_dump не принимает.
ADD --chmod=644 https://www.postgresql.org/media/keys/ACCC4CF8.asc /usr/share/keyrings/postgresql.asc
# Зеркала Ubuntu — по HTTPS: сертификаты CA уже есть в базовом образе, а прозрачные HTTP-прокси провайдеров
# подменяют индексы APT (ошибка «File has unexpected size»). Подписи пакетов проверяются как и прежде.
RUN sed -i 's|http://archive.ubuntu.com|https://archive.ubuntu.com|g; s|http://security.ubuntu.com|https://security.ubuntu.com|g' /etc/apt/sources.list.d/ubuntu.sources \
 && apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && . /etc/os-release \
 && echo "deb [signed-by=/usr/share/keyrings/postgresql.asc] https://apt.postgresql.org/pub/repos/apt $VERSION_CODENAME-pgdg main" > /etc/apt/sources.list.d/postgresql.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client-18 \
 && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /keys /backups && chown $APP_UID /keys /backups && chmod 700 /keys /backups
ENV Backups__Directory=/backups Backups__PostgresBin=/usr/lib/postgresql/18/bin
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet","FaizaDistribution.Api.dll"]
