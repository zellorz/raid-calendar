/** Bosses killed. */
export default function SkullIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <path
        d="M50 6C25 6 9 22 9 44c0 13 6 22 15 27v11q0 5 5 5h5v-8h7v11h18V79h7v8h5q5 0 5-5V71c9-5 15-14 15-27C91 22 75 6 50 6Z"
        fill="#ece6d8"
        stroke="#17181a"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M21 45q1-11 12-10 11 1 10 11-1 11-12 11-11-1-10-12ZM79 45q-1-11-12-10-11 1-10 11 1 11 12 11 11-1 10-12ZM50 57l7 12q-7 3-14 0Z"
        fill="#17181a"
      />
    </svg>
  )
}
