# Integracion iOS

## Pasos

1. Arrastra la carpeta WaveMusicKit al target del proyecto en Xcode.
2. En Info.plist anade UIBackgroundModes con el valor audio.
3. Arranca el backend y apunta APIClient.baseURL a http://localhost:8787.
4. En iOS 14+ el HTTP local requiere NSAppTransportSecurity > NSAllowsLocalNetworking en true.
5. Crea una instancia de PlaybackEngine, inyectala en el entorno y llama a loadHome() en el arranque.

## Lo que ya resuelve

- Cola con relleno automatico desde /v1/radio cuando quedan 3 pistas.
- AVAudioSession en categoria playback, interrupciones y desconexion de auriculares.
- MPNowPlayingInfoCenter y MPRemoteCommandCenter completos.
- Registro de reproducciones que alimenta la tabla affinity.

## Lo que falta a proposito

- Autenticacion. Todo va con userId local.
- Cache de audio en disco. Usa URLSession con background para el modo offline.
- Pantallas. El kit solo cubre datos y reproduccion.

## Nota

En dispositivo real, localhost es el telefono. Usa la IP de tu Mac en la red local o un tunel.