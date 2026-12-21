import '@fontsource-variable/sofia-sans'
import '@fontsource-variable/sofia-sans-extra-condensed'
import './index.css'
import { createToaster, Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle } from '@ui-sdk/react/toast'
import { CalendarDays, Gift, House, ListChecks, Palette, Users } from 'lucide-react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Events, Gifts, Guest, Home, Invite, MyList, People, PersonList, Pool, Santa, SignIn, type AppState, type Claim } from './screens'
import { System } from './System'

const tabs = [
  ['home', 'Головна', House],
  ['mine', 'Мої списки', ListChecks],
  ['gifts', 'Я дарую', Gift],
  ['people', 'Люди', Users],
  ['events', 'Події', CalendarDays],
] as const
const parent: Record<string, string> = { olia: 'home', maks: 'home', ira: 'home', tato: 'home', pool: 'events', santa: 'events' }
const toaster = createToaster()
const TOAST_MS = 4000

const route = () => location.hash.slice(1) || 'home'

function App() {
  const [screen, setScreen] = useState(route)
  const [claims, setClaims] = useState<Record<string, Claim>>({})
  const [fresh, setFresh] = useState<string>()
  const [guest, setGuest] = useState(() => route() === 'guest')
  const [theme, setTheme] = useState(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))

  useEffect(() => {
    const onHash = () => { const next = route()
      if (next === 'guest') setGuest(true)
      if (next === 'signin' || next === 'home') setGuest(false)
      setScreen(next); setFresh(undefined); scrollTo(0, 0) }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  const unclaim = (id: string) => {
    setFresh(undefined)
    setClaims(({ [id]: _, ...rest }) => rest)
  }
  const app: AppState = {
    claims,
    fresh,
    guest,
    unclaim,
    claim: (id) => {
      setFresh(id)
      setClaims((c) => ({ ...c, [id]: 'reserved' }))
      toaster('Ти береш це', { duration: TOAST_MS, description: 'Іменинник не побачить.', action: { label: 'Скасувати', onAction: () => unclaim(id) } })
    },
    buy: (id) => { setFresh(undefined); setClaims((c) => ({ ...c, [id]: 'bought' })) },
    go: (to) => { location.hash = to },
    say: (title, description) => { toaster(title, { description, duration: TOAST_MS }) },
  }

  const themed = (next: string) => { setTheme(next); document.documentElement.dataset.theme = next }

  const view =
    screen === 'mine' ? <MyList {...app} /> :
    screen === 'gifts' ? <Gifts {...app} /> :
    screen === 'people' ? <People {...app} /> :
    screen === 'events' ? <Events {...app} /> :
    screen === 'pool' ? <Pool {...app} /> :
    screen === 'santa' ? <Santa {...app} /> :
    screen === 'system' ? <System {...app} theme={theme} setTheme={themed} /> :
    screen === 'signin' ? <SignIn {...app} /> :
    screen === 'invite' ? <Invite {...app} /> :
    screen === 'guest' ? <Guest {...app} /> :
    screen in parent ? <PersonList key={screen} id={screen} {...app} go={(to) => app.go(guest && to === 'home' ? 'guest' : to)} /> :
    <Home {...app} />

  const active = guest && parent[screen] === 'home' ? 'guest' : (parent[screen] ?? screen)
  const bare = screen === 'signin' || screen === 'invite'
  const items = guest ? [['guest', 'Група', Users] as const, tabs[2]] : [...tabs, ['system', 'Система', Palette] as const]

  return (
    <>
      <main key={screen} className={`mx-auto w-full max-w-2xl ${bare ? '' : 'pb-28 md:pt-4 md:pb-12'}`}>{view}</main>
      {!bare && (
        <nav aria-label="Розділи" className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-ground pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:w-24 md:border-t-0 md:border-r">
          <ul className={`grid ${guest ? 'grid-cols-2' : 'grid-cols-5'} md:flex md:h-full md:flex-col md:gap-2 md:pt-6`}>
            {items.map(([id, label, Icon]) => (
              <li key={id} className={id === 'system' ? 'hidden md:mt-auto md:block md:pb-4' : ''}>
                <a href={`#${id}`} aria-current={active === id ? 'page' : undefined} className="group flex min-h-16 flex-col items-center justify-center gap-0.5 text-caption text-ink-2 aria-[current=page]:font-bold aria-[current=page]:text-ink">
                  <span className="grid h-8 w-14 place-items-center rounded-pill group-aria-[current=page]:bg-ink group-aria-[current=page]:text-on-ink"><Icon size={20} /></span>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {screen === 'home' && (
        <a href="#system" className="absolute top-2 right-3 grid size-9 place-items-center rounded-pill bg-well text-ink md:hidden" aria-label="Дизайн-система"><Palette size={18} /></a>
      )}
      <ToastRegion toaster={toaster} className="fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 mx-auto flex max-w-sm flex-col gap-2">
        {() => (
          <Toast className="flex items-center gap-3 rounded-field bg-ink p-4 text-on-ink">
            <div className="flex-1"><ToastTitle className="font-bold" /><ToastDescription className="text-caption opacity-80" /></div>
            <ToastAction className="min-h-11 shrink-0 rounded-pill px-3 font-bold underline underline-offset-4" />
          </Toast>
        )}
      </ToastRegion>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
