/** One big number, inside a dl. */
export default function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-display text-2xl leading-tight font-semibold">{value}</dd>
    </div>
  )
}
