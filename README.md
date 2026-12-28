# Vereda

**Una app de Android para salir a andar: busca rutas, te guía por el camino y guarda lo que has andado.**

Pesa menos de 1 MB y funciona desde Android 8. Sin cuentas, sin anuncios y sin coste. Hecha con mapas y datos abiertos.

| Buscar rutas | Ver una ruta | Seguirla |
|---|---|---|
| ![Lista de rutas](docs/img/rutas.png) | ![Ficha de una ruta](docs/img/ruta1.png) | ![Avisos de giro](docs/img/nav1.png) |

> *English: Vereda is a tiny (<1 MB) Android hiking app for Spain: trail search, turn-by-turn guidance, offline maps, route suggestions, notes with photos and walk history. No accounts, no ads. The app and docs are in Spanish.*

## Descargar

1. Baja **[Vereda.apk](https://github.com/BonelessChickenIAL/vereda-app/raw/main/descargas/Vereda.apk)** (versión 2.0).
2. Ábrelo en el móvil y acepta instalar apps de ese origen.
3. Sigue la [guía de instalación](docs/instalar.md).

Las siguientes no hay que venir a buscarlas: desde la 1.8, la app avisa cuando hay una versión nueva y se actualiza con un botón.

¿Buscas una versión anterior? Están todas en [descargas/versiones](descargas/versiones).

<sub>SHA-256 de la 2.0: `fb92c436ed7ffc095765385c5f9cf5bea6a972478f051b1c2346eeb6a7e8e362`</sub>

## Qué hace

- **Rutas de toda España en el mapa**, separando las oficiales de las populares. Dile por dónde quieres andar y descarga las de esa zona.
- **Te guía con voz y vibración:** avisa de los giros, de si te sales del camino y de si vas al revés, también con la pantalla apagada.
- **Volver por donde has venido:** si te das la vuelta, te guía hasta la salida por tu propio rastro, también sin cobertura.
- **«Proponme una ruta»:** le dices la salida, el destino o los dos y busca caminos a tu medida: circular o de ida y vuelta, con poco asfalto, con miradores…
- **Mapa sin cobertura:** guarda la ruta entera antes de salir.
- **El tiempo de hoy, hora a hora,** en el inicio de cada ruta.
- **Horas de luz que te quedan** mientras andas, con aviso si vas a llegar de noche.
- **Modo oscuro,** también en el mapa: sigue al móvil o lo eliges tú.
- **Notas en el camino** con símbolos, fotos y vídeos.
- **Historial y grupo:** kilómetros, tiempos y las salidas que hacéis juntos.
- **Compartir** rutas y salidas con sus notas por WhatsApp. Abre y exporta GPX.

| El tiempo hoy | Modo oscuro | Historial |
|---|---|---|
| ![El tiempo por horas](docs/img/tiempo.png) | ![Modo oscuro en ruta](docs/img/noche.png) | ![Historial](docs/img/hist.png) |

| Crear una ruta | Notas | Mapa |
|---|---|---|
| ![Propuestas de ruta](docs/img/crear4.png) | ![Añadir una nota](docs/img/nota.png) | ![Mapa](docs/img/mapa.png) |

*Las capturas usan una zona inventada: los pueblos, las rutas, las salidas y los nombres no existen.*

## Documentación

- [Instalar y empezar](docs/instalar.md)
- [Guía de uso](docs/uso.md)
- [Privacidad: qué sale de tu móvil y a quién](docs/privacidad.md)
- [Compilar y cómo está hecha](docs/compilar.md)
- [Cambios de cada versión](CHANGELOG.md)
- [Todo en un PDF](docs/Vereda-Documentacion.pdf)

## Seguridad

- Los mapas pueden tener errores y los caminos cambian. Lleva agua, batería de sobra y otra forma de orientarte.
- **Nadie ha andado las rutas que propone la app.** Puede haber vallas, fincas o pasos cortados.
- Avisa a alguien de por dónde vas. En una emergencia, llama al 112.
- La app se ofrece sin garantía.

## Licencia

El código es [MIT](LICENSE). Los mapas, los datos, la letra y las bibliotecas tienen sus propias licencias: están en [TERCEROS.md](TERCEROS.md).

Vereda es un proyecto independiente. No tiene relación con Wikiloc, Google, el IGN ni ninguno de los servicios que consulta.
