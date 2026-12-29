import type { Tone } from "./tone";

const SIZES = { month: { width: 8, height: 44 }, week: { width: 6, height: 31 }, day: { width: 4, height: 18 } };

/**
 * The days a member has left, loaded on a bar the way plates are: a big plate is
 * a month, a middle one a week, a small one a day. An empty bar has run out.
 */
export function Plates({ days, tone }: { days: number; tone: Tone }) {
  const months = Math.min(12, Math.floor(days / 30));
  const rest = days - months * 30;
  const plates = [
    ...Array<keyof typeof SIZES>(months).fill("month"),
    ...Array<keyof typeof SIZES>(Math.floor((rest % 30) / 7)).fill("week"),
    ...Array<keyof typeof SIZES>((rest % 30) % 7).fill("day"),
  ];
  let x = 24;
  const drawn = plates.map((size, i) => {
    const { width, height } = SIZES[size];
    const plate = <rect key={i} x={x} y={22 - height / 2} width={width} height={height} rx={1.5} />;
    x += width + 2;
    return plate;
  });
  const end = Math.max(132, x + 14);
  return (
    <svg className="plates" viewBox={`0 0 ${end} 44`} fill="currentColor" aria-hidden="true" data-tone={tone}>
      <rect x={0} y={20} width={14} height={4} opacity={0.55} />
      <rect x={14} y={12} width={7} height={20} rx={1} opacity={0.55} />
      <rect x={21} y={18.5} width={end - 21} height={7} rx={1} opacity={0.55} />
      {drawn}
    </svg>
  );
}
