import type { VegType } from "@/lib/db/schema";

const VEG = {
  veg: { label: "Vegetarian", border: "border-leaf", fill: "bg-leaf" },
  egg: { label: "Contains egg", border: "border-marigold", fill: "bg-marigold" },
  nonveg: { label: "Non-vegetarian", border: "border-chilli", fill: "bg-chilli" },
} as const;

/** The square veg/non-veg mark printed on Indian food packaging. */
export function VegMark({ type }: { type: VegType }) {
  const { label, border, fill } = VEG[type];
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-grid size-4 shrink-0 place-items-center rounded-[3px] border-2 ${border}`}
    >
      <span className={`size-1.5 rounded-full ${fill}`} />
    </span>
  );
}

export function SpiceLevel({ level }: { level: number }) {
  return (
    <span
      role="img"
      aria-label={`Spice level ${level} of 5`}
      className="inline-flex items-center gap-1"
    >
      <span aria-hidden>Spice</span>
      <span aria-hidden className="inline-flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`h-2 w-1 rounded-sm ${n <= level ? "bg-chilli" : "bg-line"}`} />
        ))}
      </span>
    </span>
  );
}

export function Rating({ value }: { value: number }) {
  return (
    <span aria-label={`Rated ${value.toFixed(1)} of 5`}>
      <span aria-hidden className="text-marigold">
        ★
      </span>{" "}
      {value.toFixed(1)}
    </span>
  );
}
