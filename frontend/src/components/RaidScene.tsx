import { useId } from 'react'
import type { InstanceSlug } from '../lib/types'

/** The place where the group picture is taken. Drawn here, not taken from the game. */
export default function RaidScene({ instance, isBand }: { instance: InstanceSlug; isBand?: boolean }) {
  const Scene = { barrow_deeps: Barrow, hyjal_summit: Hyjal, onyxias_lair: Lair }[instance]
  return (
    <svg
      viewBox="0 0 1200 480"
      // The group stands on the ground, but in a narrow band the view is what matters
      preserveAspectRatio={isBand ? 'xMidYMid slice' : 'xMidYMax slice'}
      className="absolute inset-0 size-full"
      aria-hidden="true"
    >
      <Scene id={useId()} />
    </svg>
  )
}

function Fade({ id, colors, vertical = true }: { id: string; colors: [string, string][]; vertical?: boolean }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={vertical ? 0 : 1} y2={vertical ? 1 : 0}>
      {colors.map(([offset, color]) => (
        <stop key={offset} offset={offset} stopColor={color} />
      ))}
    </linearGradient>
  )
}

function Glow({ id, color, strength }: { id: string; color: string; strength: number }) {
  return (
    <radialGradient id={id}>
      <stop offset="0" stopColor={color} stopOpacity={strength} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  )
}

/** Barrow Deeps: a den under the roots, with moonlight coming through a hole. */
function Barrow({ id }: { id: string }) {
  return (
    <>
      <defs>
        <Fade id={`${id}wall`} colors={[['0', '#16222f'], ['1', '#2a4152']]} />
        <Fade id={`${id}ground`} colors={[['0', '#33495a'], ['1', '#131c25']]} />
        <Fade id={`${id}beam`} colors={[['0', '#cfe6ff'], ['1', '#8fbce800']]} />
        <Glow id={`${id}moon`} color="#a9d0f7" strength={0.55} />
        <Glow id={`${id}shroom`} color="#6fe0d2" strength={0.7} />
      </defs>
      <rect width="1200" height="480" fill={`url(#${id}wall)`} />
      <path d="M330 480V250q0-190 270-190t270 190v230z" fill="#3b586c" opacity=".55" />
      <path d="M420 480V280q0-140 180-140t180 140v200z" fill="#4f7389" opacity=".5" />
      <ellipse cx="600" cy="210" rx="420" ry="230" fill={`url(#${id}moon)`} />
      <path d="M540 0h110l150 360H400z" fill={`url(#${id}beam)`} opacity=".3" />
      <path d="M580 0h40l70 360H520z" fill={`url(#${id}beam)`} opacity=".3" />
      <path d="M0 330q150-46 320-26 280 20 560 0 170-20 320 22v154H0z" fill={`url(#${id}ground)`} />
      {/* Earth and roots */}
      <path
        d="M0 0h1200v120q-60 60-120 30-50-60-130-40-70 30-120-20-60-40-130-30-50-30-100-30t-110 30q-80-10-130 34-70 46-130 14-80-24-130 40-60 34-121-20z"
        fill="#0f171f"
      />
      <path d="M0 90q90 60 110 170 14 90-40 220H0zM1200 90q-90 60-110 170-14 90 40 220h70z" fill="#0f171f" />
      <g fill="none" stroke="#0f171f" strokeLinecap="round">
        <path d="M250 90q-20 80 24 130t-6 110" strokeWidth="16" />
        <path d="M268 210q40 20 44 70" strokeWidth="7" />
        <path d="M930 80q34 70-10 140t20 120" strokeWidth="18" />
        <path d="M922 214q-44 24-42 84" strokeWidth="7" />
        <path d="M420 60q10 50-14 84M770 50q-14 60 16 92M1040 120q-10 60 14 90M150 120q16 50-6 84" strokeWidth="6" />
      </g>
      {[
        [176, 352, 1],
        [214, 366, 0.7],
        [1010, 350, 0.9],
        [1052, 368, 0.7],
        [344, 326, 0.5],
        [862, 322, 0.5],
      ].map(([x, y, size]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
          <circle r="46" cy="-14" fill={`url(#${id}shroom)`} />
          <path d="M-3 0h6v-18h-6z" fill="#b9efe7" />
          <path d="M-17-16q2-18 17-18t17 18z" fill="#6fe0d2" />
        </g>
      ))}
    </>
  )
}

/** Hyjal Summit: the great tree over the mountains at sunset. */
function Hyjal({ id }: { id: string }) {
  return (
    <>
      <defs>
        <Fade id={`${id}sky`} colors={[['0', '#2d2440'], ['.45', '#8a4650'], ['.8', '#ee9c68']]} />
        <Fade id={`${id}ground`} colors={[['0', '#4a3a34'], ['1', '#1b1614']]} />
        <Glow id={`${id}sun`} color="#ffe0a8" strength={0.95} />
      </defs>
      <rect width="1200" height="480" fill={`url(#${id}sky)`} />
      <circle cx="600" cy="290" r="330" fill={`url(#${id}sun)`} />
      <g fill="#ffd9b0" opacity=".28">
        <path d="M60 120q90-22 200-6-40 16-200 6zM880 90q120-24 250-4-70 18-250 4zM760 170q60-12 130-2-40 10-130 2zM240 190q80-14 150 0-60 10-150 0z" />
      </g>
      <path
        d="M0 350l90-70 60 30 110-110 70 80 60-30 90 90h240l80-80 70 40 90-120 80 100 70-50 90 80v170H0z"
        fill="#7a4650"
        opacity=".75"
      />
      {/* The tree: trunk, branches and crown */}
      <g fill="#3a2635">
        <path d="M556 380q26-70 18-160-30-30-78-42 50-6 84 20-6-44-34-76 44 20 56 66 10-46 48-74-22 44-24 84 30-28 80-26-50 18-76 54-6 90 26 154z" />
        <path d="M600 20q70-16 118 20 70-6 86 44 40 24 14 62-20 34-70 22-30 26-74 8-32 20-74 8-42 12-74-8-44 18-74-8-50 12-70-22-26-38 14-62 16-50 86-44 48-36 118-20z" opacity=".94" />
      </g>
      <g fill="#573444">
        <path d="M520 62q60-28 120-8-50 0-120 8zM640 84q60-20 110 6-50-8-110-6zM430 106q50-18 100 4-50-6-100-4z" />
      </g>
      <path d="M0 392l130-66 90 44 120-34 110 34h300l120-36 110 34 100-40 120 58v94H0z" fill="#4d2f3a" />
      <path d="M0 370q260-44 600-34t600 34v110H0z" fill={`url(#${id}ground)`} />
      {/* Pines at both sides */}
      <g fill="#1d1518">
        {[
          [40, 420, 1.5],
          [118, 400, 1.1],
          [186, 388, 0.8],
          [1160, 420, 1.5],
          [1078, 402, 1.15],
          [1012, 388, 0.8],
        ].map(([x, y, size]) => (
          <path
            key={x}
            transform={`translate(${x} ${y}) scale(${size})`}
            d="M0-150l24 48h-12l26 44H24l28 48H8V0H-8v-10h-44l28-48h-14l26-44h-12z"
          />
        ))}
      </g>
      <g fill="#ffd38a">
        {[
          [300, 250, 2.5],
          [380, 170, 2],
          [842, 214, 2.5],
          [900, 300, 3],
          [250, 320, 3],
          [740, 260, 2],
          [460, 300, 2],
          [980, 180, 2],
        ].map(([x, y, r]) => (
          <circle key={x} cx={x} cy={y} r={r} opacity=".85" />
        ))}
      </g>
    </>
  )
}

/** Onyxia's Lair: a cave with lava and a nest of eggs. */
function Lair({ id }: { id: string }) {
  return (
    <>
      <defs>
        <Fade id={`${id}wall`} colors={[['0', '#1a1220'], ['1', '#432536']]} />
        <Fade id={`${id}lava`} colors={[['0', '#ffd257'], ['1', '#e8481c']]} />
        <Fade id={`${id}ground`} colors={[['0', '#3d2733'], ['1', '#170f16']]} />
        <Glow id={`${id}heat`} color="#ff7a2e" strength={0.6} />
        <Glow id={`${id}haze`} color="#c9a2ec" strength={0.35} />
      </defs>
      <rect width="1200" height="480" fill={`url(#${id}wall)`} />
      <ellipse cx="600" cy="150" rx="460" ry="220" fill={`url(#${id}haze)`} />
      <path d="M250 480V240l60-90 80 40 90-110 120 40 110-50 100 120 80-30 60 90v230z" fill="#5a3348" opacity=".6" />
      <ellipse cx="600" cy="330" rx="640" ry="130" fill={`url(#${id}heat)`} />
      <path d="M0 322q300-26 600-22t600 22v60H0z" fill={`url(#${id}lava)`} />
      <path
        d="M0 348l120-14 90 10 130-16 140 12 120-14 130 14 140-12 120 16 90-10 120 14v132H0z"
        fill={`url(#${id}ground)`}
      />
      <g fill="none" stroke="#ff8a35" strokeWidth="4" strokeLinejoin="round" opacity=".75">
        <path d="M210 356l40 26-18 28 52 30M960 352l-44 30 26 24-40 40M600 344l-20 24 30 22" />
      </g>
      {/* Rock teeth */}
      <g fill="#120c14">
        <path d="M0 0h1200v70l-50 90-34-84-50 30-40-60-60 100-44-110-90 26-70-40-60 70-50-64-110 20-60-30-70 84-50-74-90 30-40 80-54-104-60 40-44 70-34-60z" />
        <path d="M0 480V250l50 70 34-60 40 120 50 100zM1200 480V250l-50 70-34-60-40 120-50 100z" />
      </g>
      {[
        [196, 372, 1],
        [232, 380, 0.8],
        [164, 384, 0.75],
        [1000, 372, 1],
        [964, 382, 0.8],
        [1034, 386, 0.75],
      ].map(([x, y, size]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
          <path d="M0-54q24 18 24 36T0 2t-24-20T0-54z" fill="#6a4a80" />
          <path d="M-4-44q-13 12-13 26 0 8 5 13-1-22 8-39z" fill="#c9a2ec" opacity=".7" />
        </g>
      ))}
    </>
  )
}
