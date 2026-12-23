// The house as a static drawing: what the 3D page shows until the scene is
// ready, and keeps if it never is. Same shapes and units as drawHouse() in
// scene.ts (y points up): change both together.

function Window({ x, y }: { x: number; y: number }) {
  return (
    <>
      <path fill="#c2410c" d={`M${x - 0.88} ${y}h.4v1.15h-.4zM${x + 0.48} ${y}h.4v1.15h-.4z`} />
      <path fill="#262626" d={`M${x - 0.46} ${y}h.92v1.15h-.92z`} />
      <path fill="#fdba74" d={`M${x - 0.38} ${y + 0.08}h.34v.99h-.34zM${x + 0.04} ${y + 0.08}h.34v.99h-.34z`} />
      <path fill="#ededed" d={`M${x - 0.4} ${y + 0.66}h.8v.06h-.8z`} />
      <path fill="#bdbdbd" d={`M${x - 0.56} ${y - 0.12}h1.12v.12h-1.12z`} />
    </>
  )
}

export default function FlatHouse({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="-4.2 -7.4 8.4 7.4" aria-hidden="true" focusable="false">
      <g transform="scale(1 -1)">
        <path fill="#c2410c" d="M1.65 4.6h.75v2.2h-.75z" />
        <path fill="#f97316" d="M1.55 6.7h.95v.22h-.95z" />
        <path fill="#ededed" d="M-3 0H3V3.9L0 6.55L-3 3.9z" />
        <path fill="#d6d6d6" d="M-3 0H3V.35H-3z" />
        <path fill="#f97316" d="M-3.75 3.55L0 6.86L3.75 3.55V4L0 7.3L-3.75 4z" />
        <Window x={-1.85} y={0.95} />
        <Window x={1.85} y={0.95} />
        <Window x={-1.45} y={2.85} />
        <Window x={1.45} y={2.85} />
        <circle fill="#262626" cy="5.15" r=".44" />
        <circle fill="#fdba74" cy="5.15" r=".35" />
        <path fill="#262626" d="M-.03 4.75h.06v.8h-.06zM-.4 5.12h.8v.06h-.8zM-.62 0h1.24v2.15h-1.24z" />
        <path fill="#f97316" d="M-.52 0h1.04v2.05h-1.04z" />
        <path fill="#c2410c" d="M-.36 .25h.72v.7h-.72z" />
        <path fill="#fdba74" d="M-.36 1.15h.72v.65h-.72z" />
        <circle fill="#ededed" cx=".38" cy="1.03" r=".06" />
      </g>
    </svg>
  )
}
