# Compilar y cómo está hecha

No hace falta Android Studio. En Ubuntu:

```bash
sudo apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java android-framework-res default-jdk-headless zip
VC=12 VN=2.1 bash app/build.sh
```

Sale en `app/out/Vereda.apk`. `VC` tiene que subir en cada versión.

**La firma no está publicada.** Si compilas tú, se crea una de pruebas y Android no dejará instalar tu versión encima de la oficial: tendrás que desinstalar antes, y eso borra los datos.

## Carpetas

| Carpeta | Contenido |
|---|---|
| `app/` | La aplicación |
| `docs/` | Las guías |
| `licencias/` | Las licencias de las piezas de otros |
| `descargas/` | Los APK |

`app/assets/routes.json`, `pts.json` y `zona.json` permiten llevar rutas, sitios y una zona de serie. Aquí van vacíos.

`descargas/version.json` es lo que mira la app para saber si hay versión nueva: número, huella SHA-256 del APK y novedades.

## Piezas

| Archivo | Qué hace |
|---|---|
| `app.js` | Pantallas, historial, notas, grupo y compartir |
| `geo.js` | Distancias, giros, subida, tiempos y lectura de GPX, KML y TCX |
| `plan.js` | Propone rutas |
| `style.js`, `contour.js` | Dibujo del mapa y curvas de nivel |
| `TrackService.java` | Graba y habla, también con la pantalla apagada |
| `Nav.java` | Sabe por dónde vas y decide cada aviso |
| `MainActivity.java` | Permisos, internet y archivos |
| `Tiles.java` | Descarga y guarda el mapa |
| `Update.java` | Descarga y comprueba las versiones nuevas |
| `Media.java`, `ShareProvider.java` | Fotos, vídeos y archivos compartidos |

## Qué está probado

Caminatas simuladas y pruebas de pantalla en un ordenador. Esas pruebas no están en este repositorio. La cámara, la voz, el GPS en el campo y la batería no tienen prueba automática en un móvil real.
