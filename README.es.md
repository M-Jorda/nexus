# NEXUS — un «segundo cerebro» local-first con IA

[English](README.md) · [Français](README.fr.md) · **Español**

Una aplicación Android y su API autoalojada: notas y dictado, calendario, nutrición, entrenamiento, hábitos y un juego
de progresión, con una IA que clasifica, relaciona y aconseja. La construí porque quería una sola herramienta para mi
día a día, y es donde aprendo a entregar funciones de IA que deben aguantar fuera de una demo.

**[Demo web](https://melchior-jorda.online/nexus)** — datos ficticios, no se guarda nada. La aplicación completa es
para Android.

<p>
  <img src="docs/screenshots/health.png" width="260" alt="Pantalla Salud">
  <img src="docs/screenshots/sport.png" width="260" alt="Pantalla Deporte">
  <img src="docs/screenshots/journey.png" width="260" alt="Pantalla Camino">
</p>

| | |
| --- | --- |
| **Marco** | Proyecto en solitario, junio de 2026 – actualidad |
| **Código** | Monorepo TypeScript: app Expo / React Native, API Fastify, paquete compartido |
| **Datos** | PostgreSQL (60 modelos Prisma), Redis + BullMQ, Neo4j, SQLite en el teléfono |
| **IA** | Claude y Gemini, embeddings y búsqueda, transcripción, salidas estructuradas, acciones sobre los datos |
| **Pruebas** | 1094 pruebas unitarias y de integración de la API (Vitest) |

## Problemas de ingeniería interesantes

1. **El teléfono funciona sin el servidor.** Todo se lee y escribe en local; las escrituras se encolan y se envían a
   `/api/v1/sync` (clave de idempotencia, gana la última escritura, borrados como «tombstones»). Las reglas comunes son
   funciones puras en [`packages/types`](packages/types/src).
2. **Un proveedor de IA fallará.** Claude responde primero; los errores se clasifican y Gemini toma el relevo. Si el
   servidor no está disponible, el teléfono llama a Gemini directamente y el servidor reutiliza después ese resultado
   ([`services/ai`](apps/api/src/services/ai)).
3. **La salida de un modelo no es fiable.** Esquema obligatorio y validación; cada acción del asistente se puede
   deshacer, y un borrado o más de tres cambios esperan un «sí»; un texto que inventa una cifra se rechaza.
4. **Búsqueda ajustada con medidas.** El umbral de similitud pasó de 0,55 a 0,70 tras comprobar que notas sin relación
   llegaban a 0,64 ([`rag-service.ts`](apps/api/src/services/rag-service.ts)).
5. **La aplicación enseña su propio código.** Cada noche, una lección basada en los archivos reales del repositorio y
   cuestionarios de repetición espaciada.
6. **Lo básico.** scrypt, JWT con renovación, 2FA TOTP cifrada (AES-256-GCM), límite de peticiones, validación Zod,
   trabajos de IA de fondo en cola, copias de seguridad con simulacro de restauración y pruebas de integración que solo aceptan
   una base `_test`.

## Cómo trabajo con IA

Este proyecto se escribió en gran parte con **Claude Code**. Mi parte: decidir qué construir y por qué, elegir la
arquitectura, escribir y zanjar las especificaciones, probar en un teléfono real y fijar las reglas de los agentes. El
método está a la vista: [`CLAUDE.md`](CLAUDE.md), [`.claude/agents/`](.claude/agents) y
[`_bmad-output/`](_bmad-output).

**Flujo multiagente:** Opus revisa, Sonnet implementa, Haiku compila. Una sesión entregó 4 funciones con 826/827
pruebas de API superadas en ese momento, con entre un 27 y un 53 % menos de tokens que con un solo agente (estimación
simulada, no medida).

**Un fallo de anclaje que recordar:** una nota escrita sin conexión se fechaba al llegar al servidor, y el modelo
programaba «mañana» con un día de retraso. Las fechas relativas de una nota cuentan ahora desde el día en que se escribió.

## Lo que falta

- No hay pruebas automáticas de la interfaz móvil.
- Todavía no hay un banco de evaluación para las funciones de IA.
- Pensado para una persona o unas pocas cuentas de confianza.

## Ejecutar el proyecto

Consulta [INSTALLATION.md](INSTALLATION.md) (en inglés). Licencia [MIT](LICENSE) © Melchior Jorda. Fuentes de datos:
ver el [README en inglés](README.md#credits-and-licence).
