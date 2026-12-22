# Devlog · Raid Calendar

Notas para volver a entender el proyecto más adelante. La base (Docker, FastAPI, SQLAlchemy, tests, CI) es la del monitor de servicios; aquí solo está lo que cambia.

## Mapa

```
Navegador (React)
   │  https://raids.gerardtorr.es
   ▼
Caddy del monitor ── red Docker "edge" ──► app (FastAPI + front compilado)
                                              │  red propia
                                              ▼
                                           PostgreSQL
```

```
src/raid_calendar/
├── core/weeks.py          cuándo empieza y acaba una semana de raid
├── core/instances.py      raids y jefes (datos fijos, no van en la base de datos)
├── models/                tablas
├── services/saves.py      calcula los saves
├── services/gargul.py     lee la exportación de loot
├── services/warcraft_logs.py  pregunta a Warcraft Logs (token + GraphQL)
├── services/log_import.py     compara el log con la raid
└── api/routes/            players, raids, weeks
frontend/src/
├── App.tsx                pide los datos, elige pantalla
├── views/                 semana, saves, raid, personajes, bienvenida
└── lib/                   API, fechas, composición por rol
```

## Modelo de datos (lo nuevo respecto al monitor)

```
players 1──N characters
   │             │
   └──► signups ◄┘        una respuesta por jugador y raid
           │
           ▼
         raids 1──N guests, boss_kills, loot_awards

manual_saves              saves de raids hechas con otra gente
```

- **`signups` es una tabla intermedia** (relación muchos a muchos): un jugador va a muchas raids y una raid tiene muchos jugadores. Además guarda datos propios: estado, personaje y rol.
- **`UNIQUE (raid_id, player_id)`**: la base de datos impide dos respuestas de la misma persona. El endpoint usa un *upsert* (`INSERT ... ON CONFLICT DO UPDATE`): crea la respuesta o cambia la que había, en una sola operación.
- **Clave primaria compuesta** en `boss_kills` (`raid_id`, `boss`): un jefe no puede morir dos veces en la misma raid.
- **Los saves no se guardan, se calculan**: apuntados + jefes muertos de la semana. Si se corrige la raid, el save se corrige solo.
- **Los personajes se archivan, no se borran**, para no perder el historial.

## Decisiones

- **Semana:** el reset es el miércoles a las 04:00 UTC (05:00 en invierno). Blizzard no ha dicho qué pasa con el horario de verano; si cambia, se toca `core/weeks.py`.
- **Sin cuentas:** una clave compartida en el enlace. Quien la tiene puede editarlo todo. Para echar a alguien, se cambia `INVITE_KEY` y se pasa el enlace nuevo.
- **Admin:** segunda clave (`ADMIN_KEY`). La API la comprueba al borrar raids y jugadores. Cambiar cosas de otros solo está oculto en la web: sin cuentas, la API no puede saber quién es quién.
- **Un nick por dispositivo:** el navegador guarda un ID al azar y la API solo acepta un jugador con cada uno. Es un freno, no seguridad de verdad. Por IP no sirve: en una casa se comparte y en el móvil cambia.
- **Continuaciones:** `raids.continues_id` apunta a otra fila de la misma tabla (*self-referential foreign key*). Los bosses muertos no se copian: la segunda parte los lee de la primera, así que corregir una corrige la otra. Las dos partes tienen que ser de la misma semana, porque comparten save.
- **Roles sin cupo:** cada boss pide una cosa distinta, así que solo se cuenta quién hay. `flex` es para quien se adapta.
- **Loot:** los logs de combate no lo traen; sale de Gargul. Solo se importa lo repartido entre 1 hora antes y 8 horas después de empezar la raid.
- **Versión nueva:** cada respuesta de la API lleva `X-App-Version`. Si cambia, la pestaña abierta es vieja y sale un aviso para recargar.
- **Un solo contenedor** para API y front, por la memoria del servidor (1 GB).

## Warcraft Logs

```
enlace ─► código ─► token ─► consulta GraphQL ─► comparar con la raid ─► vista previa ─► guardar
```

- **GraphQL:** una sola URL y la consulta dice qué campos se quieren. Responde `200` aunque algo vaya mal: el problema viene dentro, en `errors`.
- **Client credentials (OAuth2):** se identifica la aplicación, no una persona. Con el ID y el Secret se pide un token, que se guarda en memoria y se reutiliza hasta que caduca.
- **`fights` y `actors`:** los combates traen números y la agenda dice quién es cada número. Es la misma idea que una *foreign key*. Los asistentes se juntan sin repetir, y quien solo pasaba cerca (`Unknown`) no cuenta.
- **Bosses por `encounterID`,** no por nombre: en el log es «Bandalar, Summit Guardian» y aquí «Bandalar». Los IDs están en `core/instances.py`.
- **Vista previa y luego guardar:** son dos endpoints. El primero no toca la base de datos; el segundo guarda todo junto o nada.
- **Roles:** se piden en una segunda consulta (`playerDetails`), para que si falla no estropee el resto. Quien sale en dos listas cambió de rol entre bosses y queda como `flex`. Si el log no lo dice, el invitado queda «Sin rol».
- **Quién es quién:** primero por nombre exacto del personaje. Si no, se propone por nombre parecido o por el nick, y una persona confirma. Al confirmar se crea o se corrige el personaje, así que la próxima vez se reconoce solo.
- **Resumen:** `boss_logs` guarda wipes, duración y mejor intento de cada boss. Sin DPS ni parses a propósito: para eso está el enlace.
- **Solo cuenta lo cercano a la raid** (3 horas antes y 10 después), porque un log puede llevar varias.

## Progreso

`services/progress.py` recorre todas las kills por fecha: la primera que aparece de cada boss es la primera kill. Usa un *outer join* con `boss_logs`, porque la mayoría de kills no tienen log y también cuentan.

## Pendiente

- Raid-Helper (Discord) y login opcional con Discord (OAuth2).
- Ficha de personaje con la API de Blizzard.
- Histórico del grupo y asistencia, si la app se usa a largo plazo.
- Bot de Telegram.
- Specs: hablarlo antes con el grupo.
