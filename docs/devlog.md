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
├── services/kills.py      busca los kills de cada uno en Warcraft Logs
├── services/gargul.py     lee la exportación de loot
├── services/discord.py    canales de Discord
├── services/raid_helper.py    eventos de Raid-Helper y sus respuestas
├── services/warcraft_logs.py  pregunta a Warcraft Logs (token + GraphQL)
├── services/log_import.py     compara el log con la raid
├── services/blizzard.py   pregunta a Blizzard por un personaje
├── services/sheets.py     guarda las fichas y decide cuándo volver a preguntar
├── services/options.py    fechas de una misma raid: enlaza las partes y retira las que sobran
├── services/schedules.py       cuándo está disponible cada uno
├── services/performances.py    daño, curación y parse de cada uno en cada boss
├── services/pictures.py   recorta y guarda las imágenes
├── services/raid_photo.py congela la foto de las raids pasadas
└── api/routes/            players, raids, weeks
frontend/src/
├── App.tsx                pide los datos, elige pantalla
├── views/                 semana, raids, progreso, personajes, saves, bienvenida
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
character_kills           bosses que ha matado cada personaje, con cualquiera (Warcraft Logs y Blizzard)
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
- **Saves a mano:** cada uno marca los de sus personajes, y solo si no hay ni log ni raid nuestra: si los hay, la API no deja cambiarlos. Lo de "solo los tuyos" lo controla la web, no la API, por lo mismo que arriba.
- **La clase sale de Blizzard** al añadir un personaje. Si no contesta o no lo conoce, la API responde 424 y la web la pregunta.
- **Bosses en la página de una raid:** abren Warcraft Logs en su kill o, si siguen vivos, en el último intento (`link_bosses`), también si fue en una parte anterior. Hace falta el número del combate (`boss_pulls.fight_id`); en los logs importados antes de guardarlo, lo busca `fill_fights`. Sin log no enlazan. La guía es otra sección, `/guia` (antes `/raids`, que sigue valiendo).
- **Guía de las raids:** los textos están en `frontend/src/data/raids.ts` y `bosses.ts`.
- **Otros grupos, algún día:** hoy cada grupo sería otra copia de la app con su `.env` y su base de datos. Para compartir una sola, harían falta una tabla de grupos y su ID en `players` y `raids`; las guías, los items y los talentos ya son iguales para todos. Por eso la guía de las raids no enseña datos del grupo.
- **Un nick por dispositivo:** el navegador guarda un ID al azar y la API solo acepta un jugador con cada uno. Es un freno, no seguridad de verdad. Por IP no sirve: en una casa se comparte y en el móvil cambia.
- **Las raids son convocatorias:** se proponen varias fechas de golpe y la gente marca las que le van bien. Cada fecha es una fila de `raids`; no hay tabla de votaciones. Las de la misma raid y semana son un grupo, porque comparten save (`services/options.py`), y la web las junta en una tarjeta (`OptionsCard.tsx`).
- **Continuaciones:** `raids.continues_id` apunta a otra fila de la misma tabla (*self-referential foreign key*), y varias fechas pueden continuar la misma raid. Se enlazan solas (`arrange`): cada fecha pendiente sigue a la última raid hecha antes que ella, si le quedaban bosses. Los bosses muertos no se copian: cada parte los lee de las anteriores, así que corregir una corrige las demás.
- **La semana es una encuesta** (`WeekBoard.tsx`): una fila por raid y una columna por día, en vez de raids metidas en días, que parecían tres raids cada día. Lo hecho enseña el fondo de la raid y una barra con un trozo por boss (la calavera son bosses y la figura, gente); de las fechas por votar, la que va ganando es la única con el color entero. Los huecos no se pulsan: las fechas se proponen con el botón de arriba o desde Horarios.
- **Respuestas:** Voy, Quizá y No voy, en Discord Tentative y Absence. "No voy" es de la persona, no de un personaje. Late y Bench no se usan, pero si llegan de Discord cuentan como Voy y Quizá. Se marcan con ✓ ? ✕, como en un ready check; los bosses muertos llevan una calavera, para que la ✕ signifique una sola cosa.
- **Nada empuja la página:** quién viene a cada fecha se abre en un popup (`AnswersPopup.tsx`), con el atributo `popover` del navegador: sale por encima de todo y se cierra con Escape o con un clic fuera.
- **Raids hechas** (`DoneCard.tsx`): van aparte, debajo, acabadas o no. Fuera, lo del grupo: quién vino, la noche en cuatro números y el mejor kill. Lo de cada personaje, dentro de la raid.
- **Horarios** (`/horarios`, `services/schedules.py`): cada uno marca cuándo está disponible y sale un mapa de calor, para saber qué fechas merece la pena proponer. No apunta a nadie a nada: de momento es una prueba aparte del calendario.
  - Una fila por persona con su semana normal (`week` vacío) y otra por cada semana distinta, que la sustituye entera. `NULLS NOT DISTINCT` hace que solo pueda haber una normal.
  - Las horas son números desde las 00:00 del miércoles (22 es el miércoles a las 22:00; 25, la 01:00 de esa noche). Van de 10:00 a 02:00.
  - Las raids ya propuestas no suman gente al mapa: solo dejan una marca de su color en la hora en que empiezan.
  - En el popup salen las personas y no sus personajes: qué rol trae cada uno se decide al apuntarse a la raid. "Habitual" quiere decir que sale de su semana normal y que esta no la ha confirmado.
- **Días señalados** (`special_days`): los pone el admin y ocupan la columna del día, con título, mensaje, color e imagen. No impiden proponer raids: solo avisan. No van a Discord.
  - La imagen se recorta en el navegador (`lib/crop.ts`, con un `<canvas>`) y se sube ya pequeña, sin formulario: el cuerpo de la petición es el archivo. El servidor la vuelve a dibujar a 600 × 1250 (`save_upload`), así que lo que viniera escondido dentro del archivo se pierde.
- **Fechas que sobran:** cuando mueren todos los bosses, o si el admin la da por acabada, las demás fechas de la semana se retiran (`raids.is_retired`): salen de la web y de Discord, pero no se borran. El admin puede recuperarlas, y si a una le llega un log vuelve a salir. Limitación: un segundo grupo o una raid de alts en la misma semana se toma por otra fecha de la misma raid.
- **Dar por acabada:** `raids.is_finished`, en la última raid hecha de la semana. Retira las demás fechas; al reabrirla vuelven las que aún no han pasado.
- **Raids cerradas** (`Raid.is_closed`): tras el reset, o desde que tienen log, solo las cambia el admin. `was_logged` no se apaga nunca: si se quita el log se van el enlace, los wipes y los tiempos, pero los bosses, los asistentes y el loot se quedan. Tras el reset nadie puede crear una continuación. Un log que llega tarde lo puede añadir cualquiera.
- **Roles sin cupo:** cada boss pide una cosa distinta, así que solo se cuenta quién hay. `flex` es para quien se adapta.
- **Loot:** los logs de combate no lo traen; sale de Gargul. Solo se importa lo repartido entre 1 hora antes y 8 horas después de empezar la raid.
- **Versión nueva:** cada respuesta de la API lleva `X-App-Version`. Si cambia, la pestaña abierta es vieja y sale un aviso para recargar.
- **Un solo contenedor** para API y front, por la memoria del servidor (1 GB).

## Discord (canales y Raid-Helper)

```
cambio en la web ──► canal y evento de Discord          al momento
visita a la web  ──► leer canales y eventos ──► web     como mucho una vez por minuto
sin visitas      ──► lo mismo                           cada 5 minutos (`watch_discord` en main.py)
```

- **Un canal por raid,** en la categoría de su tamaño (10, 20 o 40), con su evento dentro. Se llama como la fecha (`vie-25-dic-22h`) y hereda los permisos de la categoría.
- **Dos bots:** Raid-Helper pone el evento, pero no sabe crear canales. De eso se encarga el nuestro (`services/discord.py`), que es solo un token: no hay ningún programa aparte.
- **Solo toca lo suyo:** el bot solo cambia o borra canales cuyo ID está en `raids.discord_channel_id`. El permiso que tiene es para todo el servidor, así que el token hay que guardarlo bien.
- **La web manda:** si alguien borra el canal o el evento, vuelve con las respuestas que hay aquí. Como mucho una vez cada 10 minutos, para no llenar Discord si algo falla. Un canal que no se puede ver (403) no cuenta como borrado.
- **A los 2 días** (`GONE_AFTER`) se borra el canal, se hiciera la raid o no. Las fechas que nadie hizo (sin log, ni bosses, ni loot) dejan de salir en la web, menos en el modo admin: `Raid.was_skipped`. No se borran, por si el log llega tarde.
- **Si esa noche se hizo otra raid**, las fechas que no salieron se van a las 6:00, con su canal (`night_end`). Si no se hizo ninguna esperan los 2 días, porque a lo mejor sí se hizo y falta el log.
- **Fechas pasadas:** nadie puede proponerlas, menos el admin con "Crear raid", que vale para cualquier día. Es la salida para arreglar algo borrado por error.
- **Título del evento:** Raid-Helper lo escribe con letras grandes si tiene 19 caracteres como mucho. Por eso allí es "Barrow Deeps part 2", sin coma y en inglés. Cuántos bosses han caído y cuáles quedan va en el texto, y se actualiza solo.
- **Renombrar** tiene un límite de 2 veces cada 10 minutos por canal. Si se pasa, se reintenta en la siguiente vuelta.
- **Comprobarlo todo de verdad:** `python -m raid_calendar.check_discord` crea un canal de prueba en cada categoría, lo usa y lo borra.
- **Las respuestas van en los dos sentidos.** `discord_signups` guarda lo que decía Discord la última vez (*three-way merge*): comparando eso con lo que dice ahora se sabe qué lado ha cambiado. Si han cambiado los dos, gana lo más nuevo.
- **Quién es quién:** `players.discord_id`, que pone el admin en su página. Quien no lo hace y los invitados salen en Discord solo por su nombre (`isFake`), y ahí manda la web.
- **El pasado no se toca:** al empezar la raid, o si ya tiene log, Discord deja de contar. Y una raid con log solo la cambia el admin (`KeepHistory` en `routes/raids.py`); los demás solo pueden sumar logs y loot.
- **Sin webhooks:** son de pago. Por eso se pregunta cada cierto tiempo.
- **Un error nunca borra a nadie:** si la respuesta no trae la lista de apuntados, no se toca nada.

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
- **Resumen:** `boss_logs` guarda wipes, duración y mejor intento de cada boss.
- **Solo cuenta lo cercano a la raid** (3 horas antes y 10 después), porque un log puede llevar varias.

### Números de cada personaje

- **De dónde salen:** `report.rankings` da, por cada kill, la cantidad y el parse de cada uno, y las muertes del grupo (`services/performances.py`). Hacen falta dos preguntas por log: con la de daño, los healers salen con su daño y no con su curación.
- **Resumen y rendimiento van aparte** (`RaidNumbers.tsx`, `Performances.tsx`): el primero es del grupo; el segundo, de un personaje, y empieza por el tuyo.
- **El parse va con el color de Warcraft Logs, pero lo que se compara es la cantidad.** El parse es una posición entre todos los que juegan esa spec, y baja si los demás se equipan más rápido, aunque uno mejore.
- **Cada uno contra sí mismo.** No hay ninguna lista que ordene a la gente. El récord y el porcentaje son solo para DPS: curar más suele significar que la raid recibió más daño.
- **Cuándo se pide:** una vez por raid, y otra al día siguiente, cuando los parses ya casi no se mueven. Si el log aún no los tiene, cada hora durante tres días. Los logs antiguos se rellenan solos.

- **Muertes:** cuentan también los wipes. Vienen de otra pregunta (`count_deaths`); si falla con un log, no sale ninguna.
- **Raids con otra gente** (`services/history.py`): la página de cada personaje en Warcraft Logs da todos sus kills de un boss en una sola consulta (`encounterRankings`), también los que no son nuestros. Suman en su evolución (puntos huecos), pero no cuentan para el grupo: ni progreso, ni récords, ni calendario.
  - Primero se pregunta cuántas veces ha matado cada boss (`zoneRankings`), y solo se pide el detalle de los que han cambiado.
  - Se mira al abrir la ficha, como mucho cada media hora, y si no cada 6 horas. Lo que nadie está esperando se para cuando se ha gastado el 60 % de los puntos de la hora.
  - Antes se leían logs enteros de otra gente: era lento y solo llegaba a los 20 últimos.
  - Si alguien de fuera grabó una raid nuestra no sale dos veces: un boss solo muere una vez por semana para cada personaje.
- **Récord:** contra el mejor tiempo del grupo antes de esa raid (`get_records`), así que las raids viejas no cambian.
- **Mejor kill:** el que más grupos del mundo dejó atrás en velocidad (`speed.rankPercent`), no el más corto, porque cada boss dura distinto.

## Fichas de personaje (API de Blizzard)

```
abrir ficha ─► ¿copia de hace menos de 6 h? ─ sí ─► se enseña
                          └─ no ─► preguntar a Blizzard ─► guardar ─► se enseña
```

- **REST en vez de GraphQL:** cada parte del personaje tiene su dirección (perfil, equipo, retrato, talentos, stats). El token se pide igual que en Warcraft Logs.
- **WoW Forever no está en la documentación oficial.** Todo sale de mirar respuestas reales (`tests/data/blizzard_character.json` es una, recortada y con otro nombre). Si falta el retrato, los talentos o las stats, la ficha sale sin ellos.
- **Blizzard omite campos sin avisar** (por ejemplo, encantamientos sin texto). El lector solo exige nombre y nivel; lo demás, si falta, se salta. Si aun así no entiende algo, el motivo queda en `docker compose logs`.
- **Caché en la base de datos** (`character_sheets`): una columna `JSONB` con la ficha entera. No se reparte en tablas porque es una copia que nunca se busca por dentro. Si Blizzard falla, se enseña la última copia y se avisa.
- **`game_items`:** icono y nivel de cada objeto. Casi nunca cambian y mucha gente comparte objetos, así que se guardan para siempre.
- **Al abrir Personajes** se responde enseguida con lo guardado y, después de responder, se actualizan las fichas viejas (`BackgroundTasks` de FastAPI).
- **Item level:** desde finales de noviembre la API no lo da en el equipo, y la mitad de los objetos responden 404. Sale de `data/item_levels.json`, sacado de los archivos del juego por [wowsims/forever](https://github.com/wowsims/forever). La API solo se usa para objetos nuevos. Si falta alguno, no se enseña ninguno.
- **Hit y crítico en porcentaje:** la API da puntos de rating en los objetos (14 de crítico) y el juego enseña 1 %. En las stats del personaje vienen los puntos y su porcentaje, así que la equivalencia sale de ahí. Si alguien no tiene ninguno, a nivel 60 son 10 puntos de hit y 14 de crítico por cada 1 %.
- **Textos de los talentos:** de los aprendidos se enseña el de Blizzard, que lleva los números del personaje. De los demás y del siguiente rango, el de wowsims, sin contar los stats (el daño sale en su valor base).
- **Bosses** (`/boss/nombre`): los resúmenes están en `frontend/src/data/bosses.ts`, escritos por nosotros tras leer varias guías y sin las cifras que cambian con cada hotfix. El loot sale de wowsims (`data/boss_loot.json`, se rehace con `scripts/update_game_data.py`, y de ahí salen también los stats de cada item, escritos como en el juego: comparados con un personaje real, coinciden), y los iconos que faltan se piden a Blizzard una sola vez. A quién le tocó cada pieza sale de lo importado de Gargul.
- **Caras de los bosses:** `frontend/public/bosses/ID.jpg`, con el ID de Warcraft Logs. Para cambiar una basta con sustituir el archivo. Si falta, salen las iniciales.
- **Fondos de los talentos:** los dibuja `scripts/draw_talent_backgrounds.py` con capas de ruido. Los del juego tienen dueño; estos son nuestros. Solo hay que volver a pasarlo si se quieren cambiar.
- **Tooltips** (`lib/useTooltip.ts`): flotan y no mueven la página. Con ratón se van al salir del item, y el ratón los atraviesa, para que no tapen a los demás. En el móvil se abren y cierran tocando.
- **Árbol de talentos:** la API dice qué talentos tienes, pero no dónde van. La posición sale de `frontend/src/data/talents.json`, del mismo proyecto, y se une por el ID del talento, que es el mismo.
- **Primaria y Secundaria:** la API no les pone nombre, pero vienen en el orden del juego (comprobado).
- **Tras un parche del juego:** `scripts/update_game_data.py` rehace los dos archivos.
- **Enlaces:** en Warcraft Logs, el *ruleset* (pvp, normal, roleplay) va donde antes iba el reino.
- **«Sin encantar»** solo sale en espalda, pecho, muñecas, manos, pies y arma.
- **Close-ups:** se recortan del modelo entero (`HEADS` en `services/pictures.py`). Cada raza y género sale siempre en la misma pose, así que basta una tabla con el sitio de la cabeza. Se guardan sin fondo; el color de clase lo pone la web. Faltan por medir las trolls, las taurens y la Alianza, que salen con un recorte más ancho.
- **El transmog del retrato** es el del primer outfit guardado en el juego, no el que se lleva puesto. Es un fallo de Blizzard, y la API solo da esa imagen.
- **De los saves, Blizzard solo sabe el de Onyxia:** en `achievements/statistics` está la fecha del último kill. `encounters/raids` viene vacío, y de Barrow Deeps y Hyjal solo hay logros, que dicen si un boss ha muerto alguna vez pero no cuándo fue la última.
- **Logs junto a cada save:** los mínimos que enseñan todos sus bosses (`needed_logs` en `services/saves.py`). Una raid partida en dos logs enseña los dos; si varios grabaron lo mismo, solo uno. Lo que solo dice Blizzard o se marcó a mano no tiene log.
- **El resto sale de Warcraft Logs** (`services/kills.py`): para cada personaje se piden sus últimos 20 logs, los suba quien los suba, y se guarda en `character_kills` qué bosses mató en la semana actual y en la anterior. Se mira cada 30 minutos. Un mismo log puede traer peleas en las que el personaje no estaba, así que se comprueba en cada una.
- **La ficha se refresca sola:** al abrirla se enseña lo guardado y se pregunta si hay algo más nuevo, como mucho cada 10 minutos. Por eso no hay botón de actualizar.

## Invitación corta y modo admin

- **`INVITE_WORD`:** `raids.gerardtorr.es/<palabra>` se cambia por la clave de verdad (`GET /api/invite/{palabra}`), que se guarda en el navegador como siempre. La clave no cambia, así que los enlaces viejos siguen valiendo. Una palabra se adivina mejor que una clave: con 20 fallos en un minuto deja de contestar.
- **Modo admin:** un botón arriba a la derecha, apagado por defecto. Apagado, el admin ve lo mismo que los demás. Es solo visual: la seguridad sigue siendo la clave de admin, que comprueba el servidor.
- **En raids pasadas** solo el admin cambia asistentes y bosses a mano. Lo normal es que lo diga el log.

## Varios logs en una raid

- Se guarda cada *pull* (`boss_pulls`), y los wipes, tiempos y kills se calculan sumando los de todos los logs.
- Un grupo solo puede hacer un pull a la vez, así que dos pulls del mismo boss que coinciden en el tiempo son el mismo, grabado por dos personas: cuenta una vez. Si el reloj de uno va varios minutos mal, contaría dos.
- Importar otra vez el mismo log lo sustituye.
- Las raids importadas antes de este cambio no tienen pulls: para sumar, hay que importar todos sus logs de nuevo.

## Raids que salen solas de los logs

- **`seen_logs`:** cada log público donde sale uno de nuestros personajes, con todos sus pulls y quién estaba. De ahí sale todo lo demás, así que un personaje añadido hoy aparece también en lo que hizo antes.
- **Outing** (`services/outings.py`): la misma gente en el mismo sitio esa noche. Dos logs con más de la mitad de la gente en común y a la misma hora son el mismo outing. Un log con varias noches se parte donde hay 6 horas sin pulls.
- **Raid nuestra:** con 3 personas del grupo o más (`MIN_PEOPLE`). Para el progreso hace falta más: ver «Progreso». Ocupa la fecha propuesta de esa raid que esté entre 10 horas antes y 3 después del primer pull; si no hay, se crea. Las de hace más de 7 días solo salen en Saves.
- **En curso** (`is_live`): crece con el log y se cierra tras 1 hora sin pulls, al caer todos los bosses o con «Hemos acabado». Hasta entonces no se toca ninguna otra fecha. Si después hay más pulls, se suman.
- **Las que hacen con otra gente** también salen en curso en Saves, con la misma hora sin pulls, y su log se lee cada 5 minutos (`find_live`).
- **Quién vino:** mientras está en curso manda el log. Una vez cerrada no se quita a nadie, por si alguien lo corrigió a mano.
- **3 para salir, 5 para decidir** (`MANY`): una raid que no se había propuesto y con menos de 5 de los nuestros sale en Raids hechas, pero no convierte las demás fechas en segundas partes ni las quita.
- **Para ocupar una propuesta** tiene que ir al menos la mitad de quienes dijeron que sí. Si no, es otra cosa y sale aparte.
- **Las raids de un solo boss no tienen partes.**
- **Quién grabó cada log** (`log_owners`): el nombre de su cuenta de Warcraft Logs, que se pide una sola vez por log.
- **Borrar una raid** marca sus logs (`is_ours = false`) para que no vuelva a crearse. El admin puede hacer lo contrario desde Saves.
- **La misma raid dos veces en una semana**, con otros personajes: si vuelve a morir un boss, no es la segunda parte, es otro grupo. La primera puede continuar igual.
- **Turnos:** se mira a cada personaje cada 30 minutos, una parte cada 5, aunque nadie abra la web. Una raid se descubre cuando le toca a cualquiera de los que están en ella. Las que están en curso se leen cada 5.

## Semana y Saves

- **Semana** es del grupo: arriba las fechas propuestas y debajo las raids hechas.
- **Saves** es de cada personaje: todo lo que ha hecho cada uno esa semana, con el grupo o por su cuenta, y debajo la tabla. Las del grupo llevan dibujo y las demás son un bloque liso de su color. Al pasar el ratón salen los nombres.
- Las tres filas de días salen de `DayGrid.tsx`.

## Propuestas

- **Como Raid-Helper** (`ProposalDialog.tsx`): mismo orden y mismos botones. Una propuesta no tiene página: su enlace abre la semana con ella encima.
- **Se apunta la persona, no el personaje.** Elige un sitio (tank, melee, ranged o healer) y `services/answers.py` busca el personaje: primero uno sin save, luego el que tenga esa spec activa y luego el que más haya ido con ese rol. Es una previsión: quién fue lo dice el log.
- **Qué puede hacer cada clase** está en `models/specs.py`, con los nombres de Raid-Helper, y repetido en `frontend/src/lib/spots.ts` para apagar los botones. La última palabra es del servidor.
- **En Discord nadie impide elegir un rol imposible.** Se enseña tal cual, con un aviso.
- **Al hacerse la raid** (`services/proposals.py`) lo propuesto se guarda aparte, en `raids.proposal`. Es la misma fila, para que su canal y sus enlaces sigan valiendo. Si se borra la raid hecha, la propuesta vuelve como estaba.
- **Sin log**, la propuesta queda apagada un día y luego deja de salir.

## Personajes

- **Roster:** los mains de nivel 60, con el modelo entero. Los demás van debajo, solo con la cara y el nivel. Subir a 60 con tu main te da la carta grande.
- **Main** (`characters.is_main`): solo se guarda si alguien lo elige. Si no, es su primer personaje de nivel 60 (`mainsOf` en `lib/roster.ts`). También desempata al elegir personaje para una propuesta. Cada persona tiene uno; dos, como excepción y como mucho, solo los puede dar el admin desde su panel.
- **Specs:** de cada build, el árbol con más puntos. Con dual spec salen dos y la que está en uso brilla, sin más importancia: mucha gente tiene una para farmear.

## Foto de grupo

- **Imágenes propias** (tabla `pictures`): Blizzard usa siempre la misma dirección y cambia la imagen de dentro. Se recortan con Pillow, se guardan en WebP (unos 20-40 KB) y su ID es el *hash* del contenido, así que la misma ropa en diez raids ocupa lo de una. `GET /api/pictures/{id}` va sin invitación: una etiqueta `<img>` no puede mandar cabeceras.
- **Congelada:** a las 5 horas de empezar la raid, `services/raid_photo.py` guarda en `raid_looks` qué imagen llevaba cada uno. Lo ya guardado no cambia. Se hace la próxima vez que alguien abre la web, y se sigue intentando 14 días por si el log llega tarde.
- **Invitados:** se busca su imagen por nombre y apellido desde que se añaden, y se renueva cada día hasta que pasa la raid. Si no aparece, se vuelve a intentar cada hora durante 14 días.
- **Colocación** (`lib/groupPhoto.ts`): tanks delante, casters y healers detrás, de 1 a 4 filas. Cada fila mira entre los huecos de la de delante, los altos van a los lados, y las diferencias de tamaño se reducen a la mitad para que los grandes no tapen. Los fondos son SVG dibujados aquí (`RaidScene.tsx`).
- **Espacio:** las imágenes viejas no se borran. Si la base de datos crece demasiado, se pueden limpiar las que no use nadie.

## Progreso

`services/progress.py` recorre todas las kills por fecha: la primera que aparece de cada boss es la primera kill. Usa un *outer join* con `boss_logs`, porque la mayoría de kills no tienen log y también cuentan.

**Dos reglas distintas, a propósito.** Con 3 de los nuestros (`MIN_PEOPLE`) una raid sale en la web como nuestra. Para contar como progreso, al menos la mitad de la gente que fue tiene que estar en el sistema: 5 de 10, 10 de 20 (`COUNTS`). Así, tres personas nuevas que se hagan una raid entera con desconocidos no suman progreso de la guild. La regla mira a quién fue a cada raid, no el tamaño de la guild, y se usa en Progreso, en los récords, en la página de cada boss y en «Con el grupo» de las fichas. No se guarda: si se corrige quién vino, se vuelve a contar. Un invitado de una raid cerrada sigue siendo invitado aunque luego entre en la guild.

Onyxia, que es un solo boss, cuenta también si alguien la mató con otra gente (`by_ourselves`). En las demás solo cuentan las raids del grupo.

## Posibles fuentes de errores

- **Emparejar el log con el grupo:** con nicks genéricos, nombres famosos o variantes con tildes, alguien de fuera puede coincidir con alguien del grupo. Por nick o nombre parecido siempre se pide confirmación, pero un personaje apuntado sin apellido se empareja solo si coinciden nombre y clase. Si da problemas: pedir confirmación también ahí, o exigir el apellido.

## Pendiente

- **Enlace para visitantes:** otra palabra que deje mirar pero no cambiar nada. El servidor tiene que rechazar los cambios, no basta con esconder los botones.
- Login opcional con Discord (OAuth2), si elegirse de la lista se queda corto.
- Histórico del grupo y asistencia, si la app se usa a largo plazo.
- Bot de Telegram.
- Specs: hablarlo antes con el grupo.
- **Varias raids ganan a la misma hora**, porque la gente vota lo mismo en todas. Dos ideas del grupo, sin decidir: dar prioridad (10, 20, 40: si empatan, la de 20 pasa a su segunda opción) o votar solo días, sin decir qué raid, y elegirla después.

## La guild entera

La web ya no es solo de quien se apunta: con `GUILD_NAME` en el `.env`, cada 6 horas se lee la guild (`services/guild.py`) y se crean los personajes que falten.

- **Personajes sin usuario:** `characters.player_id` puede estar vacío, y también el de `signups`, para quien fue a una raid y no tiene usuario. Para contar personas y no personajes está `person`: el usuario o, si no hay, el propio personaje.
- **Quedárselo:** cualquiera puede decir que uno libre es suyo. Cambiar el de otra persona o dejarlo sin usuario, solo el admin (`give`). Sus raids van con él.
- **Quién es quién:** Blizzard da a cada personaje un número que no cambia aunque cambie de nombre (`blizzard_id`). Los añadidos a mano se reconocen por el nombre la primera vez.
- **Irse de la guild:** quien no tiene usuario se archiva, no se borra, porque sus raids lo necesitan. Si Blizzard manda menos de la mitad de los miembros, no se toca nada.
- **Lo anterior no cambia:** las raids de antes de la primera lectura solo salen en Saves (`is_before_guild`), y los invitados de raids cerradas siguen siéndolo. Así el progreso no cambia de golpe.
- **Límite de Warcraft Logs:** no se buscan logs de personajes por debajo de nivel 60 (`may_raid`).
- **Lo que no hay:** la actividad y los logros de la guild existen en la API, pero vacíos, y los rangos vienen sin nombre.

## Loot de las raids

Cada objeto sale como en la Guía (`LootItem`), con la ficha al pasar el ratón. Los datos salen de nuestras listas de cada boss y, si no están ahí, de Blizzard, una sola vez por objeto (`services/items.py`, `game_items.details`). Se piden aparte de la semana para que nadie espere por ellos.

## Buscar mis logs ahora

El botón de Saves mira los personajes de quien lo pulsa sin esperar su turno (`kills.check_now`). Cada personaje, como mucho una vez cada 3 minutos, lo pida quien lo pida.
