import { Avatar, Button, GiftPicture, Section, type Paper } from './ui/kit'
import type { AppState } from './screens'

const papers: [Paper, string][] = [['tomato', 'Крапки'], ['cobalt', 'Смуги'], ['grass', 'Клітинка'], ['plum', 'Хвилі'], ['teal', 'Трикутники']]
const ink = [['ground', 'Тло'], ['well', 'Заглиблення'], ['line', 'Лінія'], ['ink-2', 'Другорядний текст'], ['ink', 'Текст і головна дія'], ['danger', 'Помилка']]
const type = [['text-poster', 'Постер', 'Оля'], ['text-display', 'Назва екрана', 'Мої списки'], ['text-title', 'Розділ', 'Далі в календарі']]

export function System({ go, theme, setTheme }: AppState & { theme: string; setTheme: (t: string) => void }) {
  return (
    <div className="flex flex-col gap-10 pt-6">
      <header className="flex flex-col gap-3 px-5">
        <h1 className="display text-display">Дизайн-система</h1>
        <p className="text-ink-2">Інтерфейс чорно-білий. Колір належить людям: у кожного свій папір, і все про людину бере його колір. Взятий подарунок загортається в папір того, кому його дарують.</p>
        <div className="flex gap-2">
          {[['light', 'Світла'], ['dark', 'Темна']].map(([id, label]) => (
            <Button key={id} variant={theme === id ? 'solid' : 'soft'} onClick={() => setTheme(id)}>{label}</Button>
          ))}
        </div>
        <Button variant="plain" onClick={() => go('signin')} className="self-start px-0">Показати екран входу</Button>
        <Button variant="plain" onClick={() => go('invite')} className="self-start px-0">Показати запрошення в групу</Button>
      </header>
      <Section title="Папери">
        <ul className="grid grid-cols-2 gap-3">
          {papers.map(([p, name]) => (
            <li key={p} data-paper={p} className="flex flex-col gap-1">
              <span className="wrap-paper h-24 rounded-field" />
              <span className="font-bold">{name}</span>
              <span className="text-caption text-ink-2">{p}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Чорнило">
        <ul>
          {ink.map(([token, name]) => (
            <li key={token} className="flex min-h-14 items-center gap-4">
              <span className="size-10 rounded-pill border border-line" style={{ background: `var(--${token})` }} />
              <span className="flex-1 font-semibold">{name}</span>
              <span className="text-caption text-ink-2">{token}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Шрифт">
        {type.map(([cls, name, sample]) => (
          <div key={cls}><p className={`display ${cls}`}>{sample}</p><p className="text-caption text-ink-2">{name}, Sofia Sans Extra Condensed 800</p></div>
        ))}
        <p>Основний текст набраний Sofia Sans 16 px. Дати, ціни й підписи кнопок читаються з першого погляду: 28 грудня, 6 499 ₴, «Візьму це».</p>
      </Section>
      <Section title="Кнопки">
        <div data-paper="tomato" className="flex flex-col gap-2">
          <Button variant="paper">Дія про людину</Button>
          <Button>Головна дія</Button>
          <Button variant="soft">Друга дія</Button>
          <Button variant="plain">Тиха дія</Button>
          <Button disabled>Недоступна</Button>
        </div>
      </Section>
      <Section title="Подарунок">
        <div className="grid grid-cols-2 gap-3">
          <figure><GiftPicture art="headphones" paper="tomato" /><figcaption className="mt-1 text-caption text-ink-2">Вільний, і все, що бачить власник</figcaption></figure>
          <figure><GiftPicture art="headphones" paper="tomato" wrapped /><figcaption className="mt-1 text-caption text-ink-2">Взятий, бачать лише гості</figcaption></figure>
        </div>
      </Section>
      <Section title="Люди">
        <div className="flex flex-wrap gap-3">{papers.map(([p], i) => <Avatar key={p} paper={p} name={['Оля', 'Максим', 'Тато', 'Іра', 'Тарас'][i]} size={56} />)}</div>
      </Section>
      <Section title="Стани">
        <div className="rounded-field bg-ink p-4 text-on-ink">Немає інтернету. Показуємо те, що вже завантажили.</div>
        <div className="rounded-field bg-well p-4">Сервер прокидається. Спробуємо ще раз за кілька секунд.</div>
        <div className="grid grid-cols-2 gap-3" aria-label="Завантаження">
          {[0, 1].map((i) => <span key={i} className="aspect-square animate-pulse rounded-thumb bg-well" />)}
        </div>
        <p className="font-semibold text-danger">Не вдалося зберегти. Перевір інтернет і натисни «Зберегти» ще раз.</p>
      </Section>
    </div>
  )
}
