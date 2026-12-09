# WaveMusic kit

Implementacion local del backend de catalogo + modulo iOS.

## Requisitos

- Node 22.5 o superior (recomendado 24). Usa el modulo node:sqlite, sin dependencias nativas.
- Xcode 15 o superior para la parte iOS.

## Arranque del backend

    cd server
    npm install
    npm run ingest -- --limit 40      # descarga audio real desde Internet Archive
    npm start                          # http://localhost:8787

Si no quieres red, arranca solo con npm start: el catalogo queda vacio hasta que ingieras.

## Endpoints

    GET  /v1/health
    GET  /v1/home?userId=local
    GET  /v1/search?q=ambient
    GET  /v1/radio/:seedId?limit=10
    POST /v1/plays        { trackId, prevTrackId }
    GET  /v1/library
    POST /v1/library/like { trackId }
    GET  /media/:file

## Aviso legal

La ingesta filtra items con licenseurl. Conserva el campo license y attributionURL en la ficha y muestralos en la app: varias licencias CC exigen credito.

## Estado

v0.1 es un esqueleto funcional, sin autenticacion. No lo expongas a Internet tal cual.