import { Meter, MeterIndicator, MeterTrack } from '@ui-sdk/react/meter'
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio'
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import { Switch, SwitchThumb } from '@ui-sdk/react/switch'
import { ArrowLeft, Check, ExternalLink, Eye, Link2, Plus, Share } from 'lucide-react'
import { useState } from 'react'
import { lists, people, type Item } from './data'
import { Art } from './ui/art'
import { Avatar, Bow, Button, GiftPicture, IconButton, Section, Sheet } from './ui/kit'

export type Claim = 'reserved' | 'bought'
export type AppState = {
  claims: Record<string, Claim>
  fresh?: string
  guest?: boolean
  claim: (id: string) => void
  unclaim: (id: string) => void
  buy: (id: string) => void
  go: (to: string) => void
  say: (title: string, description?: string, undo?: () => void) => void
}

const field = 'min-h-13 w-full rounded-field bg-well px-4 text-body text-ink placeholder:text-ink-2'

function Header({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-5 pt-6">
      <h1 className="display text-display">{title}</h1>
      {children}
    </header>
  )
}

export function Home({ go, claims }: AppState) {
  const next = people.olia
  const free = lists.olia.filter((i) => !i.taken && !claims[i.id])
  return (
    <div className="flex flex-col gap-8">
      <button data-paper={next.paper} onClick={() => go(next.id)} className="wrap-paper block w-full px-5 pt-16 pb-5 text-left md:rounded-sheet">
        <span className="block rounded-field bg-ground p-5">
          <span className="block text-body font-semibold text-paper-text">{next.date}, {next.when}</span>
          <span className="display mt-1 block text-poster">День народження Олі</span>
          <span className="mt-4 flex items-center gap-3">
            <span className="flex -space-x-3">
              {free.slice(0, 3).map((i) => (
                <span key={i.id} className="size-12 overflow-hidden rounded-pill ring-3 ring-ground"><Art name={i.art} /></span>
              ))}
            </span>
            <span className="text-body text-ink-2">{free.length} бажання ще вільні</span>
          </span>
        </span>
      </button>
      <Section title="Далі в календарі">
        <ul className="flex flex-col">
          {[people.maks, people.ira, people.tato].map((p) => (
            <li key={p.id} className="border-b border-line last:border-0">
              <button onClick={() => go(p.id)} className="flex w-full items-center gap-4 py-3 text-left">
                <Avatar paper={p.paper} name={p.name} size={56} />
                <span className="min-w-0 flex-1">
                  <span className="display block text-title">{p.name}</span>
                  <span className="block text-caption text-ink-2">{p.date}, {p.when}</span>
                </span>
                <span className="size-14 overflow-hidden rounded-thumb"><Art name={lists[p.id][0].art} /></span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

function Cover({ paper, title, sub, back, right }: { paper: string; title: string; sub: string; back: () => void; right?: React.ReactNode }) {
  return (
    <header data-paper={paper}>
      <div className="wrap-paper flex h-32 items-start justify-between p-3 md:rounded-sheet">
        <IconButton label="Назад" onClick={back} className="bg-ground text-ink"><ArrowLeft size={22} /></IconButton>
        {right}
      </div>
      <div className="relative -mt-8 mr-10 rounded-tr-sheet bg-ground px-5 pt-4">
        <h1 className="display text-poster">{title}</h1>
        <p className="mt-2 text-ink-2">{sub}</p>
      </div>
    </header>
  )
}

export function PersonList({ id, ...app }: AppState & { id: string }) {
  const person = people[id]
  const [open, setOpen] = useState<Item>()
  const [filter, setFilter] = useState('all')
  const isTaken = (i: Item) => Boolean(i.taken || app.claims[i.id])
  const items = lists[id].filter((i) => filter === 'all' || !isTaken(i))
  const mine = open && app.claims[open.id]
  return (
    <div data-paper={person.paper} className="flex flex-col gap-5">
      <Cover paper={person.paper} title={person.name} sub={`День народження ${person.date}, ${person.when}`} back={() => app.go('home')} />
      <div className="px-5">
        <SegmentedControl aria-label="Які бажання показати" value={filter} onValueChange={(v) => v && setFilter(v)} className="relative isolate grid grid-cols-2 rounded-pill bg-well p-1">
          <SegmentedControlIndicator className="absolute top-1 left-0 -z-10 h-[calc(100%-0.5rem)] w-(--segmented-control-indicator-width) translate-x-(--segmented-control-indicator-left) rounded-pill bg-ground transition-all duration-300 ease-out-soft not-data-visible:hidden" />
          <SegmentedControlItem value="all" className="min-h-11 font-bold">Усі бажання</SegmentedControlItem>
          <SegmentedControlItem value="free" className="min-h-11 font-bold">Ще вільні</SegmentedControlItem>
        </SegmentedControl>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 px-5 lg:grid-cols-3">
        {items.map((i) => (
          <li key={i.id}>
            <button onClick={() => setOpen(i)} className="flex w-full flex-col gap-2 text-left">
              <GiftPicture art={i.art} paper={person.paper} wrapped={isTaken(i)} animate={app.fresh === i.id} />
              <span className="line-clamp-2 leading-tight font-semibold">{i.title}</span>
              <span className="flex items-baseline justify-between gap-2 text-caption">
                <span className="text-ink-2">{i.price}</span>
                {app.claims[i.id] ? <span className="font-bold text-paper-text">Береш ти</span> : i.taken === 'pool' ? <span className="font-bold text-paper-text">Скидаються</span> : i.taken ? <span className="text-ink-2">Уже беруть</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={Boolean(open)} onClose={() => setOpen(undefined)} title={open?.title ?? ''} paper={person.paper}>
        {open && (
          <>
            <GiftPicture art={open.art} paper={person.paper} wrapped={isTaken(open)} animate={app.fresh === open.id} className="mx-auto w-56 shrink-0" />
            <p className="flex items-center justify-between gap-3">
              <span className="display text-title">{open.price}</span>
              <span className="inline-flex items-center gap-1.5 text-ink-2">{open.shop} <ExternalLink size={16} /></span>
            </p>
            {open.note && <p className="rounded-field bg-well p-4">{open.note}</p>}
            {mine ? (
              <div className="flex flex-col gap-2">
                <p className="text-center font-semibold">Ти береш це. {person.name} нічого не побачить.</p>
                {mine === 'reserved' && <Button variant="paper" onClick={() => app.buy(open.id)}>Уже купив</Button>}
                <Button variant="soft" onClick={() => app.unclaim(open.id)}>Передумав</Button>
              </div>
            ) : open.taken === 'pool' ? (
              <Button variant="paper" onClick={() => app.go('pool')}>Долучитися до спільного</Button>
            ) : open.taken ? (
              <p className="text-center text-ink-2">Це бажання вже взяли. Хто саме, не показуємо.</p>
            ) : (
              <div className="flex flex-col gap-2">
                <Button variant="paper" onClick={() => app.claim(open.id)}>Візьму це</Button>
                {!app.guest && <Button variant="soft" onClick={() => app.go('pool')}>Скинутися разом</Button>}
              </div>
            )}
          </>
        )}
      </Sheet>
    </div>
  )
}

const audiences = [
  ['private', 'Тільки я', 'Чернетка, ніхто не бачить'],
  ['selected', 'Вибрані люди й групи', 'Ти позначаєш, хто саме'],
  ['connections', 'Усі мої групи', 'Також ті, хто приєднається пізніше'],
  ['link', 'Будь-хто з посиланням', 'Читати можна без входу'],
]

export function MyList({ say, go }: AppState) {
  const [sheet, setSheet] = useState<'who' | 'add'>()
  const [who, setWho] = useState('selected')
  const [url, setUrl] = useState('')
  return (
    <div data-paper="teal" className="flex flex-col gap-5">
      <Header title="Мої списки">
        <IconButton label="Поділитися списком" onClick={() => say('Посилання скопійовано')} className="bg-well"><Share size={20} /></IconButton>
      </Header>
      <div className="flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
        {['День народження', 'Для дому', 'Колись'].map((name, i) => (
          <button key={name} aria-pressed={i === 0} className="min-h-11 shrink-0 rounded-pill bg-well px-4 font-bold aria-pressed:bg-ink aria-pressed:text-on-ink">{name}</button>
        ))}
      </div>
      <button onClick={() => setSheet('who')} className="mx-5 flex min-h-14 items-center gap-3 rounded-field border border-line px-4 text-left">
        <Eye size={20} className="shrink-0 text-paper-text" />
        <span className="flex-1">{audiences.find((a) => a[0] === who)![1] === 'Вибрані люди й групи' ? 'Бачать «Родина» та ще 2 людини' : audiences.find((a) => a[0] === who)![1]}</span>
        <span className="text-caption font-bold underline underline-offset-4">Змінити</span>
      </button>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 px-5 lg:grid-cols-3">
        {lists.me.map((i) => (
          <li key={i.id} className="flex flex-col gap-2">
            <GiftPicture art={i.art} paper="teal" />
            <span className="leading-tight font-semibold">{i.title}</span>
            <span className="text-caption text-ink-2">{i.price}</span>
          </li>
        ))}
        <li>
          <button onClick={() => setSheet('add')} className="grid aspect-square w-full place-items-center rounded-thumb border-2 border-dashed border-line font-bold">
            <span className="flex flex-col items-center gap-2"><Plus size={28} />Додати бажання</span>
          </button>
        </li>
      </ul>
      <p className="px-5 text-caption text-ink-2">Тут ніколи не видно, що вже взяли. Так і задумано: сюрприз лишається сюрпризом.</p>

      <Sheet open={sheet === 'who'} onClose={() => setSheet(undefined)} title="Хто бачить список" paper="teal">
        <RadioGroup value={who} onValueChange={(v) => v && setWho(v)} aria-label="Хто бачить список" className="flex flex-col">
          {audiences.map(([value, label, hint]) => (
            <label key={value} className="flex min-h-16 items-center gap-4 border-b border-line last:border-0">
              <Radio value={value} className="grid size-6 shrink-0 place-items-center rounded-pill border-2 border-ink-2 data-checked:border-paper-text">
                <RadioIndicator className="size-3 rounded-pill bg-paper" />
              </Radio>
              <span><span className="block font-bold">{label}</span><span className="block text-caption text-ink-2">{hint}</span></span>
            </label>
          ))}
        </RadioGroup>
        {who === 'selected' && (
          <div className="rounded-field bg-well px-4">
            {[['Родина', true], ['Робота', false]].map(([name, on]) => (
              <label key={String(name)} className="flex min-h-14 items-center justify-between font-semibold">
                {name}
                <Switch defaultChecked={Boolean(on)} className="flex h-8 w-14 rounded-pill bg-line p-1 transition-colors data-checked:bg-paper">
                  <SwitchThumb className="size-6 rounded-pill bg-white transition-transform data-checked:translate-x-6" />
                </Switch>
              </label>
            ))}
          </div>
        )}
        <Button onClick={() => { setSheet(undefined); say('Збережено') }}>Зберегти</Button>
      </Sheet>

      <Sheet open={sheet === 'add'} onClose={() => { setSheet(undefined); setUrl('') }} title="Нове бажання" paper="teal">
        <label className="flex flex-col gap-1.5 font-semibold">
          Посилання на товар
          <input className={field} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Встав посилання" inputMode="url" />
        </label>
        {!url ? (
          <Button variant="soft" onClick={() => setUrl('https://jysk.ua/plaid')}><Link2 size={20} />Вставити приклад</Button>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <span className="size-24 shrink-0 overflow-hidden rounded-thumb"><Art name="blanket" /></span>
              <p className="text-caption text-ink-2">Назву, фото й ціну взяли зі сторінки. Все можна змінити.</p>
            </div>
            <label className="flex flex-col gap-1.5 font-semibold">Назва<input className={field} defaultValue="Вовняний плед, 140×200" /></label>
            <label className="flex flex-col gap-1.5 font-semibold">Ціна, ₴<input className={field} defaultValue="2 300" inputMode="decimal" /></label>
          </>
        )}
        <Button variant="paper" disabled={!url} onClick={() => { setSheet(undefined); setUrl(''); say('Додано у «День народження»') }}>Додати бажання</Button>
        <button onClick={() => go('system')} className="sr-only">Дизайн-система</button>
      </Sheet>
    </div>
  )
}

export function Pool({ go, say }: AppState) {
  const [mine, setMine] = useState(0)
  const [value, setValue] = useState('800')
  const total = 2600 + mine
  const target = 4200
  return (
    <div data-paper="tomato" className="flex flex-col gap-6">
      <Cover paper="tomato" title="Фотоапарат" sub="Разом для Олі. Вона цієї сторінки не бачить." back={() => go('olia')} />
      <Meter value={total} max={target} aria-label="Зібрано на подарунок" className="flex flex-col gap-3 px-5">
        <p className="flex items-baseline gap-2"><span className="display text-poster text-paper-text">{total.toLocaleString('uk-UA')}</span><span className="text-lead text-ink-2">із 4 200 ₴</span></p>
        <MeterTrack className="h-5 overflow-hidden rounded-pill bg-well">
          <MeterIndicator className="wrap-paper h-full transition-all duration-700 ease-out-soft" />
        </MeterTrack>
        <p className="text-ink-2">{target - total > 0 ? `Залишилося ${(target - total).toLocaleString('uk-UA')} ₴` : 'Зібрано повністю'}</p>
      </Meter>
      <Section title="Хто скидається">
        <ul>
          {([['Максим', 'cobalt', '1 500 ₴', 'Передав'], ['Іра', 'plum', '1 100 ₴', 'Обіцяє'], ['Ти', 'teal', mine ? `${mine.toLocaleString('uk-UA')} ₴` : '', mine ? 'Обіцяєш' : 'Ще без суми']] as const).map(([name, paper, sum, state]) => (
            <li key={name} className="flex min-h-16 items-center gap-3 border-b border-line last:border-0">
              <Avatar paper={paper} name={name} />
              <span className="flex-1"><span className="block font-bold">{name}</span><span className="block text-caption text-ink-2">{state}</span></span>
              <span className="display text-title">{sum}</span>
            </li>
          ))}
        </ul>
      </Section>
      <form className="flex gap-2 px-5" onSubmit={(e) => { e.preventDefault(); setMine(Number(value) || 0); say('Записали твою суму', 'Гроші застосунок не переказує.') }}>
        <label className="flex-1"><span className="sr-only">Твоя сума в гривнях</span><input className={field} value={value} inputMode="numeric" onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} /></label>
        <Button variant="paper" type="submit">Скинутися</Button>
      </form>
    </div>
  )
}

export function Gifts({ claims, buy, unclaim, go }: AppState) {
  const mine = Object.entries(lists).flatMap(([owner, items]) => items.filter((i) => claims[i.id]).map((i) => ({ ...i, owner })))
  return (
    <div className="flex flex-col gap-6">
      <Header title="Я дарую" />
      {mine.length === 0 ? (
        <div className="mx-5 flex flex-col items-start gap-4 rounded-field bg-well p-6">
          <p className="display text-title">Поки порожньо</p>
          <p className="text-ink-2">Коли візьмеш чиєсь бажання, воно з’явиться тут, щоб не забути купити.</p>
          <Button onClick={() => go('olia')}>Подивитися бажання Олі</Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-5 px-5">
          {mine.map((i) => (
            <li key={i.id} data-paper={people[i.owner].paper} className="flex gap-4">
              <GiftPicture art={i.art} paper={people[i.owner].paper} wrapped={claims[i.id] === 'bought'} className="w-28 shrink-0 self-start" />
              <div className="flex flex-1 flex-col gap-1">
                <span className="leading-tight font-bold">{i.title}</span>
                <span className="text-caption text-ink-2">Для: {people[i.owner].name}, {people[i.owner].date}</span>
                <span className="mt-1 flex flex-wrap gap-2">
                  {claims[i.id] === 'reserved' ? (
                    <Button variant="paper" onClick={() => buy(i.id)} className="min-h-11 px-4 text-body">Уже купив</Button>
                  ) : (
                    <span className="inline-flex min-h-11 items-center gap-1.5 font-bold text-paper-text"><Check size={18} />Куплено</span>
                  )}
                  <Button variant="plain" onClick={() => unclaim(i.id)} className="min-h-11 px-2 text-body">Передумав</Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function People({ say, go }: AppState) {
  return (
    <div className="flex flex-col gap-8">
      <Header title="Люди">
        <IconButton label="Створити групу" onClick={() => say('Тут відкриється нова група')} className="bg-ink text-on-ink"><Plus size={22} /></IconButton>
      </Header>
      {([['Родина', ['olia', 'ira', 'tato']], ['Робота', ['maks', 'ira']]] as const).map(([name, ids]) => (
        <Section key={name} title={name} action={<Button variant="plain" onClick={() => say('Посилання-запрошення скопійовано', 'Діє 7 днів.')} className="min-h-11 px-0 text-body">Запросити</Button>}>
          <ul className="flex gap-4 overflow-x-auto pb-1 [scrollbar-width:none]">
            {ids.map((id) => (
              <li key={id}>
                <button onClick={() => go(id)} className="flex w-20 flex-col items-center gap-1.5">
                  <Avatar paper={people[id].paper} name={people[id].name} size={76} />
                  <span className="font-semibold">{people[id].name}</span>
                </button>
              </li>
            ))}
            {name === 'Родина' && (
              <li className="flex w-20 flex-col items-center gap-1.5">
                <span aria-hidden="true" className="display grid size-19 place-items-center rounded-pill border-2 border-dashed border-ink-2 text-title">М</span>
                <span className="font-semibold">Марко</span>
                <span className="-mt-1.5 text-caption text-ink-2">гість</span>
              </li>
            )}
          </ul>
        </Section>
      ))}
    </div>
  )
}

export function Events({ go }: AppState) {
  return (
    <div className="flex flex-col gap-6">
      <Header title="Події" />
      <div className="flex flex-col gap-3 px-5">
        <button data-paper="grass" onClick={() => go('santa')} className="wrap-paper rounded-field p-4 pt-20 text-left">
          <span className="block rounded-thumb bg-ground p-4">
            <span className="display block text-title">Таємний Санта, Родина</span>
            <span className="block text-ink-2">31 грудня, до 600 ₴, чотири учасники</span>
          </span>
        </button>
        <button data-paper="tomato" onClick={() => go('pool')} className="wrap-paper rounded-field p-4 pt-12 text-left">
          <span className="block rounded-thumb bg-ground p-4">
            <span className="display block text-title">Фотоапарат для Олі</span>
            <span className="block text-ink-2">Скидаємося до 28 грудня</span>
          </span>
        </button>
      </div>
    </div>
  )
}

export function Santa({ go }: AppState) {
  const [stage, setStage] = useState<'wrapped' | 'open'>('wrapped')
  return (
    <div data-paper="grass" className="flex flex-col gap-6">
      <Cover paper="grass" title="Таємний Санта" sub="Родина, 31 грудня, подарунок до 600 ₴" back={() => go('events')} />
      <div className="flex flex-col items-center gap-4 px-5">
        <p className="text-center text-lead">Жеребкування пройшло. Кому ти даруєш, знаєш лише ти.</p>
        <button onClick={() => setStage(stage === 'open' ? 'wrapped' : 'open')} aria-label={stage === 'wrapped' ? 'Розгорнути й дізнатися, кому даруєш' : 'Загорнути назад'} className="relative aspect-square w-64 overflow-hidden rounded-field">
          <span data-paper="tomato" className="absolute inset-0 grid place-items-center bg-well">
            {stage === 'open' && <span className="flex flex-col items-center gap-2"><Avatar paper="tomato" name="Оля" size={104} /><span className="display text-display">Оля</span></span>}
          </span>
          {(['left-0', 'right-0'] as const).map((side) => (
            <span key={side} data-paper="grass" className={`absolute inset-y-0 w-1/2 overflow-hidden transition-transform duration-700 ease-out-soft ${side} ${stage === 'open' ? (side === 'left-0' ? '-translate-x-full' : 'translate-x-full') : ''}`}>
              <span className={`wrap-paper absolute inset-y-0 w-64 ${side}`} />
              <span className={`absolute inset-y-0 w-3 bg-white ${side === 'left-0' ? 'right-0' : 'left-0'}`} />
              <span className="absolute inset-x-0 top-1/2 h-6 -translate-y-1/2 bg-white" />
            </span>
          ))}
          <span data-paper="grass" className={`absolute inset-0 grid place-items-center justify-items-center transition-opacity duration-300 ${stage === 'open' ? 'opacity-0' : ''}`}><Bow still /></span>
        </button>
        {stage === 'wrapped' ? (
          <Button variant="paper" onClick={() => setStage('open')}>Розгорнути</Button>
        ) : (
          <Button variant="paper" onClick={() => go('olia')}>Що хоче Оля</Button>
        )}
      </div>
    </div>
  )
}

const papersRow = ['tomato', 'cobalt', 'grass', 'plum', 'teal'] as const

function PaperBand() {
  return (
    <div className="grid grid-cols-5 gap-2 p-2" aria-hidden="true">
      {papersRow.map((p) => <span key={p} data-paper={p} className="wrap-paper h-24 rounded-field" />)}
    </div>
  )
}

function Credentials({ submit, onSubmit, name }: { submit: string; onSubmit: () => void; name?: boolean }) {
  const [code, setCode] = useState(false)
  if (code) {
    return (
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSubmit() }}>
        <label className="flex flex-col gap-1.5 font-semibold">Код із листа, 6 цифр<input className={`${field} display text-center text-display tracking-[0.3em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></label>
        <Button type="submit">Підтвердити</Button>
        <Button variant="plain" onClick={() => setCode(false)}>Змінити пошту</Button>
      </form>
    )
  }
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (name) setCode(true); else onSubmit() }}>
      {name && <label className="flex flex-col gap-1.5 font-semibold">Як тебе звати<input className={field} autoComplete="name" /></label>}
      <label className="flex flex-col gap-1.5 font-semibold">Пошта<input className={field} type="email" autoComplete="email" /></label>
      <label className="flex flex-col gap-1.5 font-semibold">Пароль<input className={field} type="password" autoComplete={name ? 'new-password' : 'current-password'} /></label>
      <Button type="submit">{submit}</Button>
    </form>
  )
}

export function SignIn({ go }: AppState) {
  const [register, setRegister] = useState(false)
  return (
    <div className="flex min-h-dvh flex-col">
      <PaperBand />
      <div className="flex flex-col gap-4 px-5 pt-4 pb-8">
        <h1 className="display text-display">Бажання видно. Сюрприз ні.</h1>
        <p className="text-ink-2">Списки бажань для рідних і друзів. Хто що дарує, іменинник не дізнається.</p>
        <Button variant="soft" onClick={() => go('home')}>Увійти через Google</Button>
        <p className="text-center text-caption text-ink-2">або поштою</p>
        <Credentials key={String(register)} name={register} submit={register ? 'Створити акаунт' : 'Увійти'} onSubmit={() => go('home')} />
        <Button variant="plain" onClick={() => setRegister(!register)}>{register ? 'Уже є акаунт' : 'Створити акаунт'}</Button>
      </div>
    </div>
  )
}

function EmailJoin({ onDone }: { onDone: () => void }) {
  const [register, setRegister] = useState(true)
  return (
    <>
      <Credentials key={String(register)} name={register} submit={register ? 'Створити й приєднатися' : 'Увійти й приєднатися'} onSubmit={onDone} />
      <Button variant="plain" onClick={() => setRegister(!register)}>{register ? 'Уже є акаунт' : 'Створити акаунт'}</Button>
    </>
  )
}

/** What someone sees after opening an invite link, before they have any account. */
export function Invite({ go }: AppState) {
  const [way, setWay] = useState<'guest' | 'register'>()
  return (
    <div data-paper="tomato" className="flex min-h-dvh flex-col">
      <PaperBand />
      <div className="flex flex-col gap-4 px-5 pt-4 pb-8">
        <h1 className="display text-display">Оля кличе тебе в групу «Родина»</h1>
        <div className="flex -space-x-2">
          {(['olia', 'ira', 'tato'] as const).map((id) => <span key={id} className="rounded-pill ring-3 ring-ground"><Avatar paper={people[id].paper} name={people[id].name} /></span>)}
        </div>
        <Button variant="paper" onClick={() => go('home')}>Приєднатися через Google</Button>
        <Button variant="soft" onClick={() => setWay('register')}>Увійти або зареєструватися поштою</Button>
        <Button variant="plain" onClick={() => setWay('guest')}>Зайти як гість</Button>
      </div>
      <Sheet open={way === 'guest'} onClose={() => setWay(undefined)} title="Зайти як гість" paper="tomato">
        <p className="text-ink-2">Бачитимеш тільки групу «Родина». Акаунт можна створити пізніше.</p>
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); go('guest') }}>
          <label className="flex flex-col gap-1.5 font-semibold">Як тебе звати<input className={field} autoComplete="name" required /></label>
          <Button variant="paper" type="submit">Зайти</Button>
        </form>
      </Sheet>
      <Sheet open={way === 'register'} onClose={() => setWay(undefined)} title="Поштою" paper="tomato">
        <EmailJoin onDone={() => go('home')} />
      </Sheet>
    </div>
  )
}

/** A guest's home: the one group they were invited to, with nothing to manage. */
export function Guest({ go }: AppState) {
  return (
    <div className="flex flex-col gap-6">
      <Header title="Родина" />
      <ul className="px-5">
        {(['olia', 'ira', 'tato'] as const).map((id) => (
          <li key={id} className="border-b border-line last:border-0">
            <button onClick={() => go(id)} className="flex w-full items-center gap-4 py-3 text-left">
              <Avatar paper={people[id].paper} name={people[id].name} size={56} />
              <span className="flex-1">
                <span className="display block text-title">{people[id].name}</span>
                <span className="block text-caption text-ink-2">{people[id].date}, {people[id].when}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mx-5 flex flex-col items-start gap-3 rounded-field bg-well p-5">
        <p className="font-semibold">Ти тут як гість. Щоб вести власні списки, створи акаунт.</p>
        <Button onClick={() => go('signin')}>Створити акаунт</Button>
      </div>
    </div>
  )
}
