import { Button as BaseButton, type ButtonProps } from '@ui-sdk/react/button'
import { Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle } from '@ui-sdk/react/drawer'
import { X } from 'lucide-react'
import { Art, type ArtName } from './art'

export type Paper = 'cobalt' | 'tomato' | 'grass' | 'plum' | 'teal' | 'ink'

const variants = {
  solid: 'bg-ink text-on-ink',
  paper: 'bg-paper text-on-paper',
  soft: 'bg-well text-ink',
  plain: 'text-ink underline underline-offset-4',
}

export function Button({ variant = 'solid', className = '', ...props }: Omit<ButtonProps, 'className'> & { variant?: keyof typeof variants; className?: string }) {
  return (
    <BaseButton
      {...props}
      className={`inline-flex min-h-13 items-center justify-center gap-2 rounded-pill px-6 text-lead font-bold transition-transform duration-150 active:scale-[0.97] data-disabled:opacity-40 ${variants[variant]} ${className}`}
    />
  )
}

export function IconButton({ label, className = '', ...props }: Omit<ButtonProps, 'className'> & { label: string; className?: string }) {
  return <BaseButton {...props} aria-label={label} className={`grid size-11 shrink-0 place-items-center rounded-pill transition-transform active:scale-90 ${className}`} />
}

export function Avatar({ paper, name, size = 44 }: { paper: Paper; name: string; size?: number }) {
  return (
    <span data-paper={paper} aria-hidden="true" className="wrap-paper grid shrink-0 place-items-center rounded-pill" style={{ width: size, height: size }}>
      <span className="display grid place-items-center rounded-pill bg-paper text-on-paper" style={{ width: size * 0.7, height: size * 0.7, fontSize: size * 0.46, lineHeight: 1 }}>
        {name[0]}
      </span>
    </span>
  )
}

export function Bow({ still }: { still?: boolean }) {
  return (
    <svg viewBox="0 0 64 44" className={`w-[46%] ${still ? '' : 'bow'}`} aria-hidden="true">
      <path d="M32 22C22 2 2 4 6 18s18 10 26 4zM32 22C42 2 62 4 58 18s-18 10-26 4z" fill="#fff" />
      <path d="M32 22l-13 20 9-3 3 4zM32 22l13 20-9-3-3 4z" fill="#fff" />
      <circle cx="32" cy="22" r="6" fill="#fff" stroke="var(--paper)" strokeWidth="2" />
    </svg>
  )
}

/**
 * The signature. A gift someone has taken is wrapped in its recipient's paper.
 * Render it only for guests. An owner's screen never receives `wrapped`.
 */
export function GiftPicture({ art, paper, wrapped, animate, className = '' }: { art: ArtName; paper: Paper; wrapped?: boolean; animate?: boolean; className?: string }) {
  const move = (name: string) => (animate ? name : '')
  return (
    <span data-paper={paper} className={`relative block aspect-square overflow-hidden rounded-thumb ${className}`}>
      <Art name={art} />
      {wrapped && (
        <span className="absolute inset-0" aria-hidden="true">
          <span className={`absolute inset-y-0 left-0 w-1/2 overflow-hidden ${move('flap-l')}`}><span className="wrap-paper absolute inset-y-0 left-0 w-[200%]" /></span>
          <span className={`absolute inset-y-0 right-0 w-1/2 overflow-hidden ${move('flap-r')}`}><span className="wrap-paper absolute inset-y-0 right-0 w-[200%]" /></span>
          <span className={`absolute inset-y-0 left-1/2 w-[9%] -translate-x-1/2 origin-top bg-white ${move('ribbon-v')}`} />
          <span className={`absolute inset-x-0 top-1/2 h-[9%] -translate-y-1/2 origin-left bg-white ${move('ribbon-h')}`} />
          <span className="absolute inset-0 grid place-items-center justify-items-center"><Bow still={!animate} /></span>
        </span>
      )}
    </span>
  )
}

export function Sheet({ open, onClose, title, children, paper }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; paper?: Paper }) {
  return (
    <Drawer open={open} onOpenChange={(next) => !next && onClose()}>
      <DrawerBackdrop className="bg-black/45" />
      <DrawerContent data-sheet data-paper={paper}>
        <div aria-hidden="true" className="mx-auto h-1.5 w-10 shrink-0 rounded-pill bg-line" />
        <div className="flex items-start justify-between gap-3">
          <DrawerTitle className="display text-title">{title}</DrawerTitle>
          <DrawerClose aria-label="Закрити" className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-pill"><X size={22} /></DrawerClose>
        </div>
        {children}
      </DrawerContent>
    </Drawer>
  )
}

export function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 px-5">
      <div className="flex min-h-11 items-end justify-between gap-3">
        <h2 className="display text-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
