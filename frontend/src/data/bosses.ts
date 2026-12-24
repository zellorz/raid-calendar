import type { InstanceSlug } from '../lib/types'

/** What we tell about each boss. Written by us after reading several guides, in December 2026: the
 * fights are still being adjusted, so it leaves out numbers that change with every hotfix. */
export type BossInfo = {
  id: number // in Warcraft Logs: it is also the name of its picture
  instance: InstanceSlug
  place: string
  who: string
  /** The fight in one sentence. */
  summary: string
  /** Name of the ability, or of the moment, and what to do about it. */
  steps: [string, string][]
  /** Its page in wowfguides.com, if there is one. */
  guide?: string
}

export const BOSSES: Record<string, BossInfo> = {
  // Barrow Deeps
  Chillhowl: {
    id: 3491,
    instance: 'barrow_deeps',
    place: 'Entrada de Winterspring',
    who: 'Una bestia de hielo que va congelando la sala a medida que pelea.',
    summary: 'Separados todo el rato, y a correr lejos cada vez que os atraiga.',
    steps: [
      ['Frigid Squall', 'Os arrastra hacia él. Salid corriendo enseguida: lo siguiente es el golpe en área.'],
      ['Stalagmite Upheaval', 'Salpica a quien esté al lado. Rango y healers, a 5 metros entre sí.'],
      ['Snowlder Toss', 'Va a por una persona. Si eres tú, muévete unos pasos.'],
      ['Rime Slam', 'Cada golpe pega más fuerte al tank. Cooldowns con muchos stacks, o cambio de tank.'],
      ['Snowdrift', 'Deja hielo en el suelo. El tank lo va moviendo por el borde de la sala.'],
    ],
    guide: 'barrow-deeps/chillhowl/',
  },
  'Khalith the Dreadspinner': {
    id: 3489,
    instance: 'barrow_deeps',
    place: 'Parte abierta',
    who: 'Una araña que nunca pelea sola: la acompaña su pareja, Broodweaver Arrax.',
    summary: 'Dos arañas que tienen que morir casi a la vez.',
    steps: [
      ['Fixate', 'Khalith no se puede tankear: persigue a alguien. Si eres tú, dale vueltas alrededor de Arrax.'],
      ['Slows', 'Que Khalith vaya lenta siempre. Así no pilla a nadie y melee pega a las dos.'],
      ['Coiled Gallows', 'Deja a alguien colgado en un capullo. Rompedlo ya, sobre todo si es un healer.'],
      ['Ruinous Blight', 'Veneno a toda la raid. Se limpia empezando por quien tenga menos vida.'],
      ['Life Mate', 'La que sobrevive se vuelve loca. Bajadlas igualadas para que caigan seguidas.'],
    ],
    guide: 'barrow-deeps/khalith/',
  },
  Amethrax: {
    id: 3484,
    instance: 'barrow_deeps',
    place: 'Parte abierta',
    who: 'Un gigante de cristal que va llenando su cueva de amatistas.',
    summary: 'Una carrera: hay que matarlo antes de quedarse sin sitio.',
    steps: [
      ['Crystal Breaker', 'Golpe frontal que empuja y quita la amenaza. Tank contra la pared, y el otro provoca enseguida.'],
      ['Amethyst Attunement y Expulsion', 'Dejan cristales enormes. Toda la raid gira por la sala, siempre en el mismo sentido.'],
      ['Geode Pulse', 'Daño a todos, dos veces seguidas. Healers: la raid arriba entre una y otra.'],
      ['Espacio', 'No soltéis cristales por el medio. Quedarse sin suelo es wipe.'],
    ],
    guide: 'barrow-deeps/amethrax/',
  },
  'Ravus and Darlissa': {
    id: 3485,
    instance: 'barrow_deeps',
    place: "Vord'anaar Prison",
    who: 'Una pareja de demonios que comparte la vida y juega con el amor de los demás.',
    summary: 'Dos bosses separados, y nadie llega a los brazos de ninguno.',
    steps: [
      ['Juntos, no', 'Si están cerca se potencian. Un tank para cada uno y lejos entre sí.'],
      ['Primal Attraction', 'Dos personas caminan hacia un boss. Si llegan, las perdéis: slow, Polymorph y stuns.'],
      ['Tanks', 'Apartad al boss de quien vaya hacia él, para ganar tiempo.'],
      ['Vida compartida', 'Da igual a cuál peguéis. Id al que quede más cómodo.'],
    ],
    guide: 'barrow-deeps/ravus/',
  },
  'Elder Tangleclaw': {
    id: 3486,
    instance: 'barrow_deeps',
    place: 'Parte abierta',
    who: 'Un anciano que lucha rodeado de tótems y los planta sin parar.',
    summary: 'Los tótems van antes que él, siempre.',
    steps: [
      ['Fire Totem', 'El primero que hay que tirar: su daño en área crece cuanto más dura.'],
      ['Water Totem', 'Encierra a alguien en una burbuja. Rompedla rápido, sobre todo si es un healer.'],
      ['Wind Totem', 'Acelera al boss poco a poco. Cooldowns del tank mientras siga en pie.'],
      ['Earth Totem', 'Saca adds. Es el menos urgente; los recoge el tank.'],
      ['Chain Lightning', 'Rango y healers bien separados, para que no salte.'],
      ['Al 30 %', 'Saca los cuatro tótems a la vez y cura los que queden. Guardad los cooldowns para esto.'],
    ],
    guide: 'barrow-deeps/tangleclaw/',
  },
  'Well of Sorrow': {
    id: 3483,
    instance: 'barrow_deeps',
    place: 'Entrada de Mount Hyjal',
    who: 'Un elemental de agua corrompida, y la carrera de daño de la raid.',
    summary: 'Hay enrage: aprovechad el buff que os da, y soltadlo a tiempo.',
    steps: [
      ['Power Overwhelming', 'Tres personas lanzan gratis y más rápido, pero se queman por dentro. A 8 metros del resto.'],
      ['Charcos verdes', 'Pisar uno quita los stacks. Usadlo antes de que os mate, y cada uno el suyo.'],
      ['Corrupted Tears', 'Tres adds que dejan el charco al morir. El tank los junta, pero que no mueran en el mismo sitio.'],
      ['Merciless Flood', 'Golpe fuerte de frío a todos. La raid, con la vida alta antes.'],
      ['Violent Swell', 'Si no tiene a nadie en melee, revienta a la raid. Que siempre haya alguien pegado.'],
    ],
    guide: 'barrow-deeps/well/',
  },
  "Del'lynar Songwood": {
    id: 3487,
    instance: 'barrow_deeps',
    place: "Vord'anaar Prison",
    who: 'Un mago preso que juega con el tiempo y con copias de sí mismo.',
    summary: 'Todo gira alrededor del orbe. Se rinde al 10 %.',
    steps: [
      ['Arcane Orb', 'Se debilita al atravesar gente. Que cruce a tres personas antes de llegar al tank.'],
      ['Explosión del orbe', 'El tank se aleja para comérsela solo.'],
      ['Turnos', 'Quien toca el orbe recibe mucho más de los siguientes. Haced grupos de tres y rotad.'],
      ['Inexorable Advance', 'Se teletransporta con sus copias y deja charcos. Salid de ellos y no peguéis a las copias.'],
      ['Time Stop', 'Os para a todos unos segundos. Llegad con la vida alta.'],
    ],
    guide: 'barrow-deeps/dellynar/',
  },
  'Sonya Darkhallow': {
    id: 3490,
    instance: 'barrow_deeps',
    place: "Vord'anaar Prison",
    who: 'Ataca escondida en las sombras. Es la última de la lista oficial.',
    summary: 'Tres saltos a la oscuridad, y al final un avatar que hay que fundir.',
    steps: [
      ['Forceful Kick', 'Deja al tank sin armadura. El otro provoca al momento.'],
      ['Shadow Barrage', 'Deja charcos de sombra. Rango y healers separados, y fuera de ellos.'],
      ['Al 75, 50 y 25 %', 'Se esconde y salta sobre la gente. Moveos en círculo y usad las zonas seguras del suelo.'],
      ['Avatar of Vengeance', 'Aparece tras el último salto. Todo el daño ahí: si cae, ella queda aturdida.'],
      ['Al terminar', 'Si la resucitáis y habláis con ella, se abre el camino a Umbrinoth.'],
    ],
    guide: 'barrow-deeps/sonya/',
  },
  Umbrinoth: {
    id: 3488,
    instance: 'barrow_deeps',
    place: 'Boss oculto, tras Sonya',
    who: 'Un señor demoníaco de la Legión, y el verdadero secreto de la prisión.',
    summary: 'Opcional y el más duro de la raid: dispels perfectos o wipe.',
    steps: [
      ['Mark of Doom', 'Mata si no se quita. Apártate de los demás antes del dispel, porque salpica.'],
      ['Mark of Chaos', 'Deja fuego y luego sale un infernal. Llévala a la pared.'],
      ['Infernal Slash', 'Golpe que se reparte. Todos juntos delante de él.'],
      ['Nether Tear', 'Abre un portal de imps. Matadlos rápido, que no se acumulen.'],
      ['Rain of Chaos', 'Fuego en una zona. Salid sin dejar de pegar.'],
      ['Al 20 %', 'Olvidad los adds y todo a él. Tiene enrage.'],
    ],
    guide: 'barrow-deeps/umbrinoth/',
  },

  // Hyjal Summit
  Bandalar: {
    id: 3337,
    instance: 'hyjal_summit',
    place: 'Entrada',
    who: 'El guardián de la cima, y la primera prueba para quien quiera subir.',
    summary: 'El mismo ciclo cada minuto: adds, raíces y marcas.',
    steps: [
      ['Wild Slash', 'Golpe frontal. Mirando fuera de la raid, solo el tank delante.'],
      ['Force of Nature', 'Siete Treants que van a por los healers. El off-tank los lleva al boss y se matan en área.'],
      ['Entangling Roots', 'Dispel rápido, antes de que lleguen las marcas.'],
      ["Heaven's Wrath", 'Tres personas explotan. Fuera del grupo y a 10 metros entre ellas.'],
      ['Thorns Aura', 'Devuelve daño a los melee. Healers, ojo con ellos.'],
    ],
    guide: 'hyjal-summit/bandalar/',
  },
  'Ancient of Decay': {
    id: 3344,
    instance: 'hyjal_summit',
    place: 'Verdant Labyrinth',
    who: 'Un anciano árbol podrido por dentro, cubierto de setas y enfermedad.',
    summary: 'Enfermedad a un lado, setas al otro y la raid siempre junta.',
    steps: [
      ['Mycosis', 'Llévala al lado acordado y espera allí el dispel: deja setas en el sitio.'],
      ['Putrefaction', 'Crecen setas explosivas bajo los pies. Moveos todos juntos hacia el otro lado.'],
      ['Rotting Breath', 'Frontal que reduce la curación. Cambio de tank a 1 o 2 stacks.'],
      ['Setas del suelo', 'Pisarlas te contagia otra vez. Dejad el camino limpio.'],
    ],
    guide: 'hyjal-summit/ancientofdecay/',
  },
  'Time-Lost Battalion': {
    id: 3339,
    instance: 'hyjal_summit',
    place: 'Verdant Labyrinth',
    who: 'Tres comandantes de una guerra antigua: Vaelorian, Basaltus y Astraea.',
    summary: 'Salen por turnos y luego repiten, con la vida con la que se fueron.',
    steps: [
      ['Relevos', 'Cada uno se va a media vida. El off-tank espera al siguiente.'],
      ['Vaelorian', 'Lejos de sus fuegos. En Metamorphosis, separados, y el tank vuelve a provocar.'],
      ['Basaltus', 'Es el que más pega: el mejor tank. Apartaos cuando se gire a lanzar la roca.'],
      ['Astraea', 'Romped su escudo cuanto antes. Quien tenga Arcane Bloom sale antes del dispel.'],
      ['Phasic Rend', 'Cambio de tank antes del tercer stack.'],
    ],
    guide: 'hyjal-summit/battalion/',
  },
  'Sylvestris Dusksong': {
    id: 3340,
    instance: 'hyjal_summit',
    place: 'Verdant Labyrinth',
    who: 'Una arquera de élite que lucha junto a su hipogrifo, Stormwraith.',
    summary: 'Comparten vida: primero ella, luego él, y al final los dos.',
    steps: [
      ['Ricochet', 'Las flechas rebotan. Todos a unos 11 metros entre sí.'],
      ['Rain of Arrows', 'Sal de la zona en cuanto aparezca.'],
      ["Elune's Grace", 'Hacia el 80 % ella casi no recibe daño. Cambiad a Stormwraith.'],
      ['Ruination', 'Maldición que hay que quitar antes de 10 segundos.'],
      ['Desde el 60 %', 'Pelean juntos hasta el final. Cambio de tank con 2 o 3 stacks de Rupture.'],
      ['Lightning Aura', 'Daño constante a los melee hasta el final. Healers, a por ellos.'],
    ],
    guide: 'hyjal-summit/sylvestris/',
  },
  'Old Gloomlurker': {
    id: 3338,
    instance: 'hyjal_summit',
    place: 'Undergrove',
    who: 'Un horror del pantano que acecha en una niebla donde no se ve a 25 metros.',
    summary: 'Encontrar a los Horrors en la niebla y matarlos lejos del boss.',
    steps: [
      ['Al empezar', 'Van en sigilo él y un Foglurker. Entran los tanks primero, y al Foglurker no se le pega.'],
      ['Beseech the Mists', 'Sale un Horror que daña a toda la raid. Buscadlo y todo el daño a él.'],
      ['Renewing Fog', 'El Horror se cura si el boss está cerca. El tank se lo lleva lejos.'],
      ['Mournful Blow', 'Lanza lejos al tank: con una pared detrás apenas se mueve. El otro, atento a la amenaza.'],
      ['Gruesome Wail', 'Daño a todos los que estén cerca. Vida arriba entre uno y otro.'],
      ['Marcas', 'Marcad al tank y a cada Horror: con la niebla no se ve nada.'],
    ],
    guide: 'hyjal-summit/gloomlurker/',
  },
  'Gharalis the Abyssal': {
    id: 3345,
    instance: 'hyjal_summit',
    place: 'Undergrove',
    who: 'Un cocodrilo gigante poseído por el espíritu de Kathris.',
    summary: 'Matar al cocodrilo y fundir al fantasma antes de que lo reviva.',
    steps: [
      ['Para empezar', 'Hay que sacar las Pearls of Elune del agua. Venid con algo para respirar.'],
      ['Vicious Bite', 'Cambio de tank en cada mordisco. Tankead cerca del agua.'],
      ['Reeking Miasma', 'Se quita metiéndose en el agua. Nunca justo después de Boiling Scream: quema.'],
      ['Rotting Spit', 'Deja ácido en el suelo. Moveos.'],
      ['Sale Kathris', 'Tenéis 30 segundos para dejarla por debajo del 40 %. Todos los cooldowns ahí, o él vuelve más fuerte.'],
    ],
    guide: 'hyjal-summit/gharalis/',
  },
  'Kathris the Haunted': {
    id: 3346,
    instance: 'hyjal_summit',
    place: 'Undergrove',
    who: 'El espíritu que poseía a Gharalis. Arranca almas y las llama de vuelta.',
    summary: 'Empieza al 40 %. Que ningún alma llegue hasta ella.',
    steps: [
      ['Shriek', 'Cortadlo siempre, con dos o tres personas en rotación.'],
      ['Al 30, 20 y 10 %', 'Los marcados corren a la pared del fondo y sueltan allí las almas. Stuns y área antes de que lleguen.'],
      ['Tortured Mind', 'Maldición. Quitadla enseguida.'],
      ['Shrouding Bolt', 'Si repite sobre el mismo tank duele el doble. O cooldowns, o cambio en cada uno.'],
      ['Haunt', 'Daño de sombra a toda la raid.'],
    ],
    guide: 'hyjal-summit/haunted/',
  },
  'Anara Chillwind': {
    id: 3341,
    instance: 'hyjal_summit',
    place: 'Southern Peaks',
    who: 'Una sacerdotisa que usa la luna y su lado oscuro como armas.',
    summary: 'Una mitad de luna y otra de sombra. Las marcas, siempre fuera.',
    steps: [
      ['Lunar y Umbral Fire', 'Cambio de tank. El marcado se aleja antes del dispel.'],
      ['Lunar Mark', 'Tres personas salen de la raid antes del dispel: dejan estrellas.'],
      ['Starfall', 'Toda la raid se mueve junta después de cada uno.'],
      ['Lunar Cascade', 'Tres empujones seguidos. Cuidado con dónde caéis.'],
      ['Umbral Mark', 'Deja un agujero negro. Soltadlo lejos y salid de su alcance.'],
      ['Singularity', 'Tira de todos hacia el centro. Corred hacia fuera.'],
    ],
    guide: 'hyjal-summit/anara/',
  },
  'Elder Minderel': {
    id: 3342,
    instance: 'hyjal_summit',
    place: 'Southern Peaks',
    who: "Un druida anciano al que protegen dos cazadoras. Ala'ro, malherido, está de vuestro lado.",
    summary: "No se le puede tocar hasta curar del todo a Ala'ro.",
    steps: [
      ['Las dos Huntresses', 'Un tank para cada una y a 30 metros entre sí. Primero, ellas.'],
      ['Lunar Rage', 'Al 50 % matan a quien tengan cerca. Alejaos.'],
      ['Adds', 'Druid of the Claw, stun o kite; Druid of the Talon, para el rango: ataca a Ala\'ro.'],
      ["Curar a Ala'ro", 'Al 100 % empieza la fase 2. Esperad a que hayan muerto las dos.'],
      ['Faerie Fire', 'Ya en fase 2: cambio de tank.'],
      ['Cyclone', 'El tank lo gira hacia fuera antes del casteo.'],
    ],
    guide: 'hyjal-summit/minderel/',
  },
  'Tracker Stillwind': {
    id: 3343,
    instance: 'hyjal_summit',
    place: 'Southern Peaks',
    who: 'Un rastreador de las cumbres que alterna fuego y hielo.',
    summary: 'Aguantar en el centro: el viento os tira al vacío.',
    steps: [
      ['Howling Wind', 'Empuja hacia el borde y caer es morir. Corred contra el viento, desde el centro.'],
      ['Multi-Shot', 'Cono frontal. Salid de lado.'],
      ['Freezing Arrow', 'Trampas de hielo a los pies. Moveos juntos.'],
      ['Serrated Barb', 'Cinco sangrados a la vez. Healers, repartidlos.'],
      ['Pierce Armor', 'Cambio de tank.'],
      ['Burning Blade', 'Solo el tank delante; melee, detrás.'],
      ['Loot útil', 'Suelta el Tome of Tranquilizing Shot. Que lo aprenda un hunter antes del Council.'],
    ],
    guide: 'hyjal-summit/stillwind/',
  },
  'Council of Thorns': {
    id: 3347,
    instance: 'hyjal_summit',
    place: 'The Rootspire',
    who: 'Cuatro druidas que comparten la vida: Sendariel, Starsong, Ashleaf y Whisperwind.',
    summary: 'Cortar cada Tranquility. Uno que pase cura a los cuatro.',
    steps: [
      ['Tranquility', 'Lo lanza Mave Whisperwind. Interrupciones asignadas, con suplente.'],
      ['Baelin Ashleaf', 'Tranquilizing Shot a su enrage. En forma de oso, cooldowns del tank.'],
      ['Lady Starsong', 'Aparte de los demás. Dispel de Moonfire y limpiar los venenos.'],
      ['Elder Sendariel', 'Salid de Hurricane. Los Treants, al off-tank y en área.'],
      ['Barkskin', 'Quien lo tenga casi no recibe daño. Cambiad de objetivo.'],
    ],
    guide: 'hyjal-summit/council/',
  },
  'Nythus the Dreambound': {
    id: 3348,
    instance: 'hyjal_summit',
    place: 'The Rootspire',
    who: 'Un dragón atrapado en el Emerald Dream, que sueña mientras pelea.',
    summary: 'Cuando despierta queda aturdido y recibe el doble: ahí, todo. Se acaba al 10 %.',
    steps: [
      ['Breath of Decay', 'Mirando fuera de la raid. Cambio de tank a 1 o 2 stacks.'],
      ['Crushing Brambles', 'Cinco personas quedan atrapadas. Rompedles las raíces y curadlas.'],
      ['Emerald Lightning', 'Salta entre quienes estén cerca. Uno o dos de rango, lejos, para atraerlo.'],
      ['Unstable Dream', 'Os sobra el maná durante 30 segundos. Gastadlo sin miedo.'],
      ['Dreamless Waking', 'Aturdido y con doble daño. Guardad los cooldowns para esta ventana.'],
    ],
    guide: 'hyjal-summit/nythus/',
  },
  'The Wild King': {
    id: 3349,
    instance: 'hyjal_summit',
    place: 'Pinnacle of the Dream',
    who: 'Valdrus Blackthorne, que ha robado a Nordrassil el poder de varios Wild Gods.',
    summary: 'Cambia de forma cada medio minuto, y todo se acumula hacia el final.',
    steps: [
      ['Forma de araña', 'Silken Tomb encierra a gente: liberadla en área. Y limpiad los venenos.'],
      ['Forma de cuervo', 'Fear a la raid: Tremor Totem o dispel. Dire Laceration, cambio de tank.'],
      ['Forma de lagarto', 'Savage Slam y rayos que saltan. Sitio libre alrededor del tank.'],
      ['Dreamfall', 'Daño constante a todos desde el 85 %.'],
      ['Convoke the Spirits', 'Desde el 65 %, espíritus que persiguen a alguien. Llévalo hasta el boss para que melee le pegue.'],
      ['Assimilation', 'Desde el 45 %, charcos que dañan y lo curan. Boss en el centro y nadie dentro.'],
    ],
    guide: 'hyjal-summit/wildking/',
  },

  // Onyxia
  Onyxia: {
    id: 251084,
    instance: 'onyxias_lair',
    place: 'Dustwallow Marsh',
    who: 'La hija de Deathwing. Gobernó Stormwind en la sombra, disfrazada de Lady Katrana Prestor.',
    summary: 'Tres fases: suelo, aire desde el 65 % y suelo otra vez desde el 40 %.',
    steps: [
      ['En el suelo', 'De lado y con la cabeza a la pared. Nadie delante, y nadie detrás: la cola os tira a los huevos.'],
      ['Deep Breath', 'En el aire. Cuando avise, corred a los lados de la línea, nunca a lo largo.'],
      ['Fireball', 'También en el aire. 10 metros entre cada uno.'],
      ['Whelps', 'Salen de las dos cuevas. Off-tanks allí y a matarlas en área.'],
      ['Lair Guards', 'Dos guardias, un tank para cada uno y separados. Que mueran antes de que ella aterrice.'],
      ['Bellowing Roar', 'Al final, fear cada poco. Fear Ward al tank, Tremor Totem, y lejos de las grietas de lava.'],
    ],
    guide: 'onyxias-lair/',
  },
}

export const bossSlug = (boss: string) =>
  boss
    .toLowerCase()
    .replaceAll("'", '')
    .replaceAll(' ', '-')

export const findBoss = (slug: string) => Object.keys(BOSSES).find((boss) => bossSlug(boss) === slug)

/** The narrated 3D guide of the boss, in WoWF Guides. Some don't have one yet. */
export const guideUrl = (info: BossInfo) =>
  info.guide ? `https://www.wowfguides.com/${info.guide}` : null
