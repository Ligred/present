// Stand-ins for the pictures a real link preview brings. Not part of the design system.
export type ArtName = 'headphones' | 'mug' | 'book' | 'lamp' | 'sneaker' | 'camera' | 'plant' | 'blanket'

const art: Record<ArtName, [string, React.ReactNode]> = {
  headphones: ['#e9e4f7', <g key="g"><path d="M26 62V52a24 24 0 0 1 48 0v10" fill="none" stroke="#2b2d36" strokeWidth="6" /><rect x="20" y="56" width="16" height="24" rx="7" fill="#6a55c9" /><rect x="64" y="56" width="16" height="24" rx="7" fill="#6a55c9" /></g>],
  mug: ['#dff0ea', <g key="g"><path d="M62 46h6a11 11 0 0 1 0 22h-6" fill="none" stroke="#1d7a5f" strokeWidth="6" /><path d="M28 38h36v34a10 10 0 0 1-10 10H38a10 10 0 0 1-10-10z" fill="#259a78" /><path d="M40 30c-4-5 4-7 0-12M52 30c-4-5 4-7 0-12" fill="none" stroke="#8fbfae" strokeWidth="3" strokeLinecap="round" /></g>],
  book: ['#fbe6dc', <g key="g"><rect x="30" y="20" width="42" height="60" rx="3" fill="#c4553a" /><rect x="30" y="20" width="8" height="60" fill="#8f3b28" /><rect x="46" y="32" width="18" height="4" fill="#fbe6dc" /><rect x="46" y="40" width="12" height="4" fill="#fbe6dc" /></g>],
  lamp: ['#e2edf9', <g key="g"><path d="M36 22h28l10 28H26z" fill="#2f62b8" /><rect x="47" y="50" width="6" height="28" fill="#2b2d36" /><ellipse cx="50" cy="80" rx="18" ry="4" fill="#2b2d36" /></g>],
  sneaker: ['#eef0f2', <g key="g"><path d="M16 66V44l18 2 12 14 30 6c8 2 10 6 10 12H18z" fill="#d6472f" /><rect x="16" y="72" width="70" height="8" rx="4" fill="#fff" stroke="#2b2d36" strokeWidth="2" /><path d="M42 56l8-6M50 60l8-6" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></g>],
  camera: ['#e8f3f5', <g key="g"><rect x="20" y="36" width="60" height="42" rx="7" fill="#2b2d36" /><rect x="34" y="28" width="20" height="10" rx="2" fill="#2b2d36" /><circle cx="50" cy="57" r="15" fill="#8ccbd3" stroke="#fff" strokeWidth="4" /><circle cx="70" cy="45" r="3" fill="#f06a4c" /></g>],
  plant: ['#f4eee3', <g key="g"><path d="M50 60C30 56 26 40 28 30c14 2 24 12 22 30zM50 58c-2-24 10-36 24-38 2 18-6 34-24 38z" fill="#2f8a57" /><path d="M34 58h32l-5 24H39z" fill="#b5653f" /></g>],
  blanket: ['#f9e3ea', <g key="g"><rect x="20" y="32" width="60" height="44" rx="10" fill="#b8456b" /><path d="M20 48h60M20 62h60M38 32v44M62 32v44" stroke="#f9e3ea" strokeWidth="3" /></g>],
}

export function Art({ name, className = '' }: { name: ArtName; className?: string }) {
  const [bg, shape] = art[name]
  return (
    <svg viewBox="0 0 100 100" className={`block size-full ${className}`} style={{ background: bg }} aria-hidden="true">
      {shape}
    </svg>
  )
}
