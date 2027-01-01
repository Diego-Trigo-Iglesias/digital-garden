# Digital Garden

Ocho flores de **59.338 glifos** que nacen de la tierra y florecen en tiempo real sobre un fondo casi negro: **rosa**, **lirio violeta**, **girasol**, **tulipán**, **peonía**, **margarita**, **amapola** y **gerbera**. WebGL2 puro, sin frameworks, sin dependencias y **sin audio**: solo visual.

![Digital Garden](assets/preview.png)

## Verlo en local

Necesitas Node.js 18 o superior.

```bash
npm start        # http://127.0.0.1:4173/
npm run dev      # igual, pero abre el navegador
npm test         # hashes de línea base y contrato del builder
```

No hace falta instalar nada: el servidor (`server.mjs`) usa solo la librería estándar de Node. También puedes servir la carpeta con cualquier servidor estático (por ejemplo `npx serve .`). Abrir `index.html` con doble clic no funciona, porque los módulos ES necesitan http(s).

## Flores de la galería

Los botones de la parte superior (o las teclas `1`–`8`) cambian de flor. Cada una tiene su propia geometría, paleta de color, tema del HUD y encuadre; al elegirla la escena se funde a negro y la nueva flor aparece ya crecida y termina de abrirse en unos segundos. En móvil, la pista de gestos se muestra hasta el primer arrastre o pellizco y el encuadre mide el HUD real (incluido el safe area) para no tapar ninguna flor. Cuando la pantalla no da para los ocho botones, el selector ocupa su propia fila y se desplaza en horizontal, manteniendo activa la flor elegida a la vista.

| # | Flor | Modelo | Rasgos |
| --- | --- | --- | --- |
| 1 | **Rosa** | Superficie paramétrica de Paul Nylander | Pétalos rosas en espiral, 5 sépalos y 3 hojas |
| 2 | **Lirio violeta** | Procedural propio (6 pétalos en dos verticilos) | Pétalos violetas puntiagudos y estambres dorados en el centro |
| 3 | **Girasol** | Procedural propio (30 lígulas + disco) | Pétalos amarillos dorados alrededor de un disco central |
| 4 | **Tulipán** | Procedural propio (copa de 6 pétalos) | Copa roja cerrada con hojas largas y estrechas |
| 5 | **Peonía** | Procedural propio (5 verticilos de pétalos rizados) | Copa frondosa de pétalos ondulados y estambres dorados |
| 6 | **Margarita** | Procedural propio (38 pétalos finos en dos vueltas) | Pétalos blancos estrechos y disco central dorado |
| 7 | **Amapola** | Procedural propio (4 pétalos anchos rizados) | Pétalos rojos de papel con estambres oscuros y hojas lobuladas |
| 8 | **Gerbera** | Procedural propio (3 anillos de lígulas + disco) | Lígulas naranjas anchas en tres vueltas, disco central oscuro con polen dorado y hojas basales lobuladas |

Todas comparten el mismo contrato: 59.338 glifos en escritorio (~33.229 en móvil), el mismo crecimiento en espiral desde el montículo de tierra y el mismo ciclo de 450 fotogramas.

## Controles

| Acción | Cómo |
| --- | --- |
| Cambiar de flor | Botones de la parte superior, teclas `1`–`8` o flechas `←` / `→` dentro del selector |
| Reproducir / pausar la floración | Botón de color del dock o tecla `Espacio` |
| Llevar la floración a un punto | Arrastra el deslizador del dock (o `←` / `→` fuera del selector) |
| Girar la flor | Arrastra sobre la escena (en móvil, un dedo) |
| Acercar / alejar | Rueda del ratón o pellizco en móvil |
| Centrar la vista | Doble clic / doble toque o tecla `R` |
| Ocultar / mostrar la interfaz | Botón del ojo o tecla `H` |
| Pantalla completa | Botón de esquinas o tecla `F` |

La pieza se reinicia en bucle cada 15 segundos (450 fotogramas a 30 fps): aparece la tierra de glifos, de ella brota la planta en espiral, se forma el capullo y la flor se abre, con un pequeño rebote orgánico al asentarse. El deslizador del dock recorre todo ese ciclo. Si el sistema pide reducir el movimiento, empieza pausada con la flor ya abierta.

## Cómo funciona

- **Atlas de glifos** (`src/glyphAtlas.js`): un canvas de 1024×1024 con una rejilla de 16×16 glifos (letras, dígitos y símbolos) que se sube como textura. Cada punto de la flor elige un glifo del atlas.
- **Geometría** (`src/roseGeometry.js`, `src/models.js`, `src/math.js` y `src/geometry.js`): la rosa parte de la superficie paramétrica de Paul Nylander y se muestrea por área. El lirio, el girasol, el tulipán, la peonía, la margarita, la amapola y la gerbera se construyen con generadores procedurales propios (pétalos en verticilos, con rizo opcional, hojas, tallo, centro y polvo) usando el mismo formato de atributos. Un único `createGeometryBuilder` escribe directamente sobre los `Float32Array` que consume el renderizador y las funciones de matemáticas (ruido determinista, `smoothstep`, normales) viven en `src/math.js` y `src/geometry.js`, compartidas por todos los modelos. Cada glifo guarda además un atributo `edge` que marca su borde y su punta para el fleco luminoso.
- **Carga** (`src/geometryLoader.js` y `src/geometryWorker.js`): las geometrías se construyen una a una en un Web Worker de módulo, que devuelve los búferes transferidos, de modo que el hilo principal nunca se bloquea al arrancar ni al cambiar de flor. El cargador guarda cada flor en caché, precarga las demás en segundo plano cuando la primera flor ya ha florecido (solo en escritorio) y, si el navegador no permite workers, construye la geometría en el hilo principal como respaldo.
- **Render** (`src/renderer.js`): shader de puntos aditivos en WebGL2. Primero cada glifo nace de la tierra: brota del montículo en la base del tallo, sube en espiral por el eje del tallo y, a la altura que le toca, se despliega hacia su posición de brote (primero el tallo, luego las hojas y al final los pétalos que forman el capullo). Después llega el morph brote→flor (`smoothstep` con retardo por capa), la iluminación half-Lambert, el balanceo, la respiración continua, el rebote de asentamiento y el polvo de glifos con pétalos y polen flotando. El color de cada flor entra por uniformes (pétalo, centro, tallo, hoja y destello), así que cambiar de flor no recompila el shader. La escena se dibuja en un framebuffer **HDR** (`RGBA16F` si el navegador lo permite, con respaldo `RGBA8`) para que las luces altas no se recorten antes del bloom; los bordes de pétalos y hojas reciben un fleco luminoso. Al final, un pase de bloom (bright pass + desenfoque separable en dos amplitudes) y la composición con tone mapping filmícola ACES, gamma, viñeta y grano ligero.
- **Render por fotograma**: las matrices de cámara se escriben in-place, la paleta se sube con una lista de uniformes precalculada al cambiar de flor y el bucle de `main.js` reutiliza un único objeto de estado, sin reservar memoria por fotograma.
- **Interfaz** (`src/main.js`, `src/styles.css`): HUD con la marca, selector de flores en la parte superior, pista de uso y dock de floración con el porcentaje. El tema de color del HUD cambia con cada flor y el cambio de flor se hace con un fundido cruzado. El diseño es responsive y el encuadre reserva automáticamente la franja del HUD para que la flor nunca quede tapada.

No hay audio, ni Web Audio, ni archivos de sonido en ninguna parte.

## Estructura

```
digital-garden/
├─ index.html
├─ assets/preview.png
├─ src/
│  ├─ main.js            # bucle, estado, galería, controles e interfaz
│  ├─ models.js          # paletas, modelos procedurales y registro de flores
│  ├─ renderer.js        # renderizador WebGL2 (cámara, escena HDR, bloom, composición)
│  ├─ roseGeometry.js    # generación determinista de la rosa
│  ├─ geometry.js        # builder compartido, borde y normales por diferencias finitas
│  ├─ math.js            # TAU, clamp, lerp, smoothstep, mulberry32 y selectores
│  ├─ geometryLoader.js  # carga en worker, caché por flor y respaldo síncrono
│  ├─ geometryWorker.js  # Web Worker de módulo que construye geometrías
│  ├─ glyphAtlas.js      # atlas de glifos
│  └─ styles.css         # estilos del HUD
├─ tests/geometry.test.js # hashes de línea base y contrato del builder
├─ server.mjs            # servidor estático local sin dependencias
├─ package.json
└─ .github/workflows/pages.yml
```

## Parámetros de URL (depuración)

`?flor=rose|lily|sunflower|tulip|peony|daisy|poppy|gerbera` elige la flor inicial. `?t=0.8` fija la línea de tiempo (0–1): `0.02` es la tierra, `0.44` el capullo formado y `0.86` la flor abierta. `pause=1` arranca pausado, `ui=0` oculta la interfaz, `glyphs=20000` cambia el número de glifos, `zoom`, `yaw`, `pitch` y `target` ajustan la cámara, `bs` y `ex` el bloom y la exposición y `debug=1` expone `window.__gardenDebug` (con `flower`, `geometry`, `grow` y `bloom`).

## Tests

`npm test` ejecuta `tests/geometry.test.js` con el runner de Node: comprueba que las ocho flores de escritorio (59.338 glifos) y móvil (33.229) producen exactamente la misma geometría que la línea base (hash FNV-1a de todos sus atributos, incluido `edge`), que las longitudes y los valores son válidos y que el builder compartido crece al superar su capacidad. `npm run check` valida la sintaxis de todos los módulos.

## Publicar en GitHub Pages

El repositorio incluye un workflow (`.github/workflows/pages.yml`) que publica la página en cada push a `main`.

1. Sube el proyecto a un repositorio de GitHub (rama `main`).
2. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. El siguiente push (o *Run workflow*) deja la pieza en `https://<tu-usuario>.github.io/<repo>/`.

## Créditos

- Superficie paramétrica de la rosa: [Paul Nylander, *Rose-Shaped Parametric Surface* (2006)](https://nylander.wordpress.com/2006/06/21/rose-shaped-parametric-surface/).
- Lirio, girasol, tulipán, peonía, margarita, amapola y gerbera: modelos procedurales propios creados para esta pieza.
- Tipografía de los glifos: JetBrains Mono si está instalada; si no, la fuente monoespaciada del sistema.
- Inspirado en un reel de Instagram.

## Licencia

MIT. Consulta [LICENSE](LICENSE).
