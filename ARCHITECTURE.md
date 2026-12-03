# Spinly — Plan de Arquitectura y Dirección Visual (Fase 1 MVP)

Este documento define la arquitectura de software y el sistema de diseño de **Spinly** (Fase 1 MVP), aplicando estrictamente los principios de **módulos profundos** (`codebase-design`) y **dirección visual intencional** (`frontend-design`).

---

## 1. Principios Arquitectónicos (`codebase-design`)

La arquitectura evita capas superficiales (*pass-throughs*) y organiza el sistema en **módulos profundos** (*deep modules*): mucha lógica de negocio, geometría y renderizado encapsulada detrás de **interfaces** pequeñas, expresivas y verificables.

### Glosario aplicado al dominio
- **Module**: Unidad con una **Interface** única y una **Implementation** encapsulada (`wheel-engine`, `wheel-renderer`, `wheel-store`, `workspace-ui`).
- **Interface**: Todo lo que el invocador necesita saber para usar cada módulo correctamente: tipos, invariantes geométricos, restricciones de orden, manejo de estados vacíos y garantías de rendimiento a 60–120 fps.
- **Seam** y **Adapter**: Solo introducimos un *seam* donde existen al menos dos *adapters* reales (producción y pruebas deterministas):
  1. `RandomSource`: *Adapter* criptográfico con `crypto.getRandomValues()` en producción vs. *adapter* determinista en pruebas.
  2. `StateStorage`: *Adapter* `window.localStorage` en navegador vs. *adapter* en memoria para pruebas y renderizado inicial en servidor (SSR).
- **Depth, Leverage & Locality**: Toda la matemática angular ponderada, normalización en $[0, 2\pi)$, interpolación física *ease-out* cúbica y resolución del ganador viven en un único lugar (`wheel-engine`). Ni la interfaz de usuario ni el lienzo Canvas duplican cálculos trigonométricos.

---

## 2. Estructura de Carpetas

```text
Spinly/
├── ARCHITECTURE.md
├── package.json
├── tsconfig.json
├── next.config.ts
├── src/
│   ├── app/
│   │   ├── layout.tsx              # Tipografía deliberada, tema oscuro zinc/slate base
│   │   ├── page.tsx                # Punto de entrada que monta el espacio de trabajo
│   │   └── globals.css             # Tokens CSS de diseño, foco accesible y scrollbars sutiles
│   └── modules/
│       ├── wheel-engine/           # Módulo profundo: geometría ponderada, CSPRNG y física
│       │   ├── index.ts            # Interface pública del módulo
│       │   ├── types.ts            # Modelo de datos e invariantes matemáticos
│       │   ├── implementation.ts   # Cálculo de arcos, resolución a 0 rad, ease-out cúbico
│       │   └── wheel-engine.test.ts# Pruebas sobre la interface del módulo
│       ├── wheel-renderer/         # Módulo profundo: motor HTML5 Canvas de alta densidad (DPR)
│       │   ├── index.ts            # Interface pública: renderWheelFrame()
│       │   └── implementation.ts   # Escalado devicePixelRatio, cuñas, tipografía radial y puntero fijo
│       ├── audio-engine/           # Módulo profundo: síntesis Web Audio API (GainNode) y Web Speech API
│       │   ├── index.ts            # Interface pública: playSpinTick, playPostSpinSound, previewSound, stopSound, speakWinner
│       │   └── implementation.ts   # Síntesis sin MP3 externos, control real de ganancia y lectura de voz
│       ├── file-importer/          # Módulo profundo: importador Excel/CSV/TXT/MD/JSON 100% navegador (re-exportado en src/lib/fileImporter.ts)
│       │   ├── index.ts            # Interface pública: parseImportFile, buildImportedEntries
│       │   ├── implementation.ts   # Detección de hojas, encabezados, columna de nombres/peso, limpieza y duplicados
│       │   └── file-importer.test.ts
│       ├── winner-effects/         # Módulo profundo: partículas post-giro con canvas-confetti
│       │   ├── index.ts            # Interface pública: triggerWinnerEffect, cancelWinnerEffects
│       │   ├── implementation.ts   # Efectos confetti, fireworks, stars, cannon y limpieza de temporizadores
│       │   └── winner-effects.test.ts
│       ├── wheel-store/            # Módulo profundo: estado reactivo y persistencia localStorage
│       │   ├── index.ts            # Hook y factory createWheelStore() (entradas, soundSettings, winnerEffects)
│       │   └── palette.ts          # Paleta cromática curada para segmentos nuevos
│       └── wheel-workspace/        # Módulo de interfaz interactiva (escenario + panel + modales)
│           ├── index.tsx           # Composición principal y temporizador seguro autoRemoveAfter2s
│           ├── wheel-stage.tsx     # Contenedor responsivo del Canvas, rAF loop, audio ticks y botón Settings
│           ├── entries-panel.tsx   # Lista interactiva y modo texto rápido, pesos, ocultar, mezclar, ordenar
│           ├── wheel-settings-dialog.tsx # Modal Wheel Settings (While Spinning, Post-Spin, Wheel Design)
│           └── winner-dialog.tsx   # Modal configurable (popupTitle, animate, Remove condicional, countdown 2s)
```

---

## 3. Modelo de Datos (`src/modules/wheel-engine/types.ts`)

```typescript
/** Entrada individual editable por el usuario. */
export interface WheelEntry {
  /** Identificador único estable. */
  id: string;
  /** Texto visible en el segmento y en el editor. */
  text: string;
  /** Color hexadecimal (#RRGGBB) asignado al segmento. */
  color: string;
  /** Peso relativo estrictamente positivo (> 0). Por defecto: 1. */
  weight: number;
  /** Si es true, la entrada permanece en el editor pero no ocupa arco en la ruleta. */
  hidden: boolean;
}

/** Segmento geométrico calculado para entradas activas (!hidden && weight > 0). */
export interface WheelSlice {
  entry: WheelEntry;
  /** Ángulo inicial en radianes dentro de [0, 2π), sentido horario desde +X (0 rad). */
  startAngle: number;
  /** Ángulo final en radianes dentro de (0, 2π], con endAngle > startAngle. */
  endAngle: number;
  /** Amplitud angular en radianes: (weight / totalWeight) * 2π. */
  sweepAngle: number;
  /** Ángulo medio para renderizar la etiqueta radial: (startAngle + endAngle) / 2. */
  midAngle: number;
  /** Proporción normalizada en [0, 1]. */
  share: number;
}

/** Fuente de aleatoriedad en [0, 1) (Seam con adapters CSPRNG y determinista). */
export type RandomSource = () => number;

/** Plan inmutable de un giro físico completo. */
export interface SpinPlan {
  /** Ángulo inicial de la ruleta en radianes. */
  initialAngle: number;
  /** Ángulo final exacto tras N vueltas completas + desplazamiento aleatorio uniforme. */
  targetAngle: number;
  /** Duración total del giro en milisegundos. */
  durationMs: number;
  /** Ganador pre-verificado exactamente en targetAngle respecto al puntero en 0 rad. */
  expectedWinner: WheelSlice;
}
```

---

## 4. Diseño de Módulos Profundos e Invariantes Matemáticos

### 4.1 Módulo `wheel-engine`
- **Interface**:
  - `computeWheelSlices(entries: readonly WheelEntry[]): WheelSlice[]`
  - `resolveSliceAtPointer(slices: readonly WheelSlice[], wheelAngle: number): WheelSlice | null`
  - `createSpinPlan(slices: readonly WheelSlice[], currentAngle: number, options?: SpinOptions): SpinPlan | null`
  - `sampleSpinAngle(plan: SpinPlan, elapsedMs: number): { angle: number; progress: number; done: boolean }`
  - `cryptoRandomUnit(): number`
  - `shuffleEntries(entries: readonly WheelEntry[], random?: RandomSource): WheelEntry[]`
- **Invariantes matemáticos críticos**:
  1. **Convención angular única con HTML5 Canvas**: En Canvas 2D, `0` radianes apunta hacia la derecha (`+X`, las 3 en punto) y los ángulos crecen en **sentido horario**.
  2. **Rotación y puntero fijo en `0 rad`**: Cuando el disco se dibuja rotado por `wheelAngle` radianes (`ctx.rotate(wheelAngle)`), un punto local $\theta \in [0, 2\pi)$ de la ruleta aparece en pantalla en el ángulo $(\theta + \text{wheelAngle}) \pmod{2\pi}$. Por tanto, el ángulo local $\theta_{\text{puntero}}$ situado exactamente bajo el puntero fijo a la derecha (`0 rad`) cumple:
     $$\theta_{\text{puntero}} = \bigl((-\text{wheelAngle}) \bmod 2\pi + 2\pi\bigr) \bmod 2\pi$$
     *(Con ajuste a `0` si por redondeo en coma flotante resulta `2π`).*
  3. **Probabilidad exacta proporcional a `weight`**: `cryptoRandomUnit()` extrae 53 bits uniformes mediante `crypto.getRandomValues(new Uint32Array(2))`. Al sumar $K$ vueltas enteras ($K \in [6, 9]$) más un desplazamiento uniforme $\Delta \in [0, 2\pi)$, el ángulo final módulo $2\pi$ es estrictamente uniforme en $[0, 2\pi)$. Como cada segmento activo ocupa $\frac{w_i}{\sum w} \cdot 2\pi$ radianes, su probabilidad de selección es exactamente $\frac{w_i}{\sum w}$.
  4. **Desaceleración física**: Interpolación *ease-out* cúbica $e(t) = 1 - (1 - t)^3$ para $t = \text{clamp}(\text{elapsedMs} / \text{durationMs}, 0, 1)$, garantizando velocidad inicial enérgica y parada suave y legible sobre el segmento ganador.
  5. **Fuente única de verdad**: Al terminar `requestAnimationFrame` (`t = 1`), el ángulo de la ruleta queda fijado exactamente en `plan.targetAngle` y el ganador mostrado en el modal se evalúa con la misma función `resolveSliceAtPointer(slices, finalAngle)` usada para iluminar el puntero en el Canvas.

### 4.2 Módulo `wheel-renderer`
- **Interface**:
  - `renderWheelFrame(canvas: HTMLCanvasElement, metrics: ViewportMetrics, state: WheelRenderState): void`
- **Implementation encapsulada**:
  - Sincroniza `canvas.width = Math.round(size * dpr)` y `canvas.height = Math.round(size * dpr)` con `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` evitando desenfoque en pantallas Retina/HiDPI y sin acumular escalas entre *frames*.
  - Dibuja bisel exterior mecanizado en tonos zinc, cuñas proporcionales con separadores nítidos, clavijas perimetrales en cada unión de segmento, texto radial auto-truncado con contraste óptico calculado por luminancia relativa, núcleo central metálico y **puntero fijo a la derecha (`0 rad`)** apuntando directamente al borde derecho del disco.

### 4.3 Módulo `wheel-store`
- **Interface**:
  - Hook `useWheelStore` + fábrica `createWheelStore(storageAdapter?)` para pruebas aisladas.
- **Implementation encapsulada**:
  - Gestiona entradas (`addEntry`, `updateEntry`, `removeEntry`, `toggleEntryHidden`, `replaceEntriesFromText`, `shuffle`, `sortAlphabetical`, `resetDemoEntries`), estado del ángulo actual (`wheelAngle`), giro activo y último ganador (`winnerSlice`, `dismissWinner`, `hideWinnerAndDismiss`).
  - Persiste únicamente datos durables (`entries`, `sortDirection`) en `localStorage` bajo la clave `spinly:wheel-state:v1` usando el middleware `persist` de Zustand, excluyendo estados efímeros de animación para evitar bloqueos tras recargar la página.

---

## 5. Dirección Visual en Dos Pasadas (`frontend-design`)

### Pasada 1 — Sistema de Tokens, Tipografía y Layout
- **Concepto de producto**: Instrumento de estudio táctil y preciso para sorteos y decisiones en vivo. La ruleta actúa como una pieza física de aluminio anodizado oscuro con pigmentos minerales nítidos, acompañada de una mesa de control silenciosa y disciplinada.
- **Paleta base (Modo oscuro Slate/Zinc minimalista)**:
  - `#09090B` (`--bg-canvas`): Fondo principal zinc profundo sin tintes artificiales.
  - `#111216` (`--bg-panel`): Superficie del panel de entradas y barra superior discreta.
  - `#181A20` (`--bg-elevated`): Filas interactivas, controles segmentados y modal.
  - `#272A34` (`--border-subtle`): Líneas estructurales de 1px que separan zonas funcionales.
  - `#F4F4F6` (`--text-primary`): Texto principal de alta legibilidad.
  - `#9498A6` (`--text-muted`): Metadatos reales (conteo de opciones activas, porcentaje angular).
- **Paleta de segmentos de la ruleta**: Pigmentos minerales equilibrados en saturación para que ningún gajo deslumbre ni apague el texto (`#E11D48`, `#2563EB`, `#059669`, `#D97706`, `#7C3AED`, `#0891B2`, `#DB2777`, `#4F46E5`).
- **Tipografía**:
  - Display, títulos, etiquetas radiales del Canvas y modal de ganador: **`Bricolage Grotesque`** (personalidad geométrica con carácter óptico claro en números y palabras cortas).
  - Interfaz de edición, entradas e inputs: **`Plus Jakarta Sans`** (lectura limpia en listas interactivas densas).
- **Layout y alineación**:
  ```text
  +-----------------------------------------------------------------------+
  | Spinly                                         6 opciones activas     |
  +-------------------------------------------+---------------------------+
  |                                           | Opciones   [Lista|Texto]  |
  |             .---~~~~~~~---.               | [Mezclar] [Ordenar A-Z]   |
  |          .-~               ~-.            | ------------------------- |
  |         /                     \           | [●] Cenar ramen    [1] 👁 |
  |        |          (●)          | <== [◄]  | [●] Noche de cine  [2] 👁 |
  |         \                     /  (0 rad)  | [●] Juegos de mesa [1] 👁 |
  |          '-.               .-'            | + Nueva opción...         |
  |             '---_______---'               | ------------------------- |
  |                                           | [     Girar ruleta      ] |
  +-------------------------------------------+---------------------------+
  ```
  - En escritorio (`lg:`): Escenario izquierdo amplio (60%–65% del ancho) centrado ópticamente con la ruleta como único protagonista visual; panel derecho fijo (380px–440px) alineado a la izquierda con jerarquía limpia y botón prominente de giro siempre accesible.
  - En móvil: Flujo vertical sin solapamientos; ruleta arriba a ancho completo con botón táctil inmediato y editor debajo.

### Pasada 2 — Autocrítica y Refinamiento frente a clichés genéricos
- **Eliminación de marcas de plantilla IA**:
  - Cero etiquetas *eyebrow* en MAYÚSCULAS espaciadas encima de los títulos.
  - Cero palabras sueltas coloreadas o en cursiva dentro de titulares.
  - Cero separadores con puntos medios (`A · B · C`), guiones largos decorativos (`PALABRA — fragmento`) o flechas `→` añadidas a los botones.
  - Cero tarjetas idénticas anidadas con sombras blandas repetitivas: la división principal usa estructura limpia de estudio (borde arquitectónico de 1px entre escenario y mesa de edición).
  - La audacia visual se concentra en **un solo lugar**: la rueda de alta precisión y su aguja indicadora mecánica en `0 rad` con respuesta visual inmediata sobre el segmento apuntado. Todo el resto de la interfaz se mantiene sobrio para no competir con la ruleta.
