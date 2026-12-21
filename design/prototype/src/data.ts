import type { ArtName } from './ui/art'
import type { Paper } from './ui/kit'

export type Person = { id: string; name: string; paper: Paper; when?: string; date?: string }
export const people: Record<string, Person> = {
  olia: { id: 'olia', name: 'Оля', paper: 'tomato', when: 'через 6 днів', date: '28 грудня' },
  maks: { id: 'maks', name: 'Максим', paper: 'cobalt', when: 'через 19 днів', date: '10 січня' },
  ira: { id: 'ira', name: 'Іра', paper: 'plum', when: 'через 2 місяці', date: '14 лютого' },
  tato: { id: 'tato', name: 'Тато', paper: 'grass', when: 'через 3 місяці', date: '3 березня' },
  me: { id: 'me', name: 'Тарас', paper: 'teal' },
}

export type Item = { id: string; art: ArtName; title: string; price: string; note?: string; shop: string; taken?: 'other' | 'pool' }
export const lists: Record<string, Item[]> = {
  olia: [
    { id: 'o1', art: 'headphones', title: 'Бездротові навушники', price: '6 499 ₴', note: 'Будь-який колір, аби не білі.', shop: 'rozetka.com.ua' },
    { id: 'o2', art: 'lamp', title: 'Лампа для читання', price: '1 850 ₴', shop: 'jysk.ua', taken: 'other' },
    { id: 'o3', art: 'book', title: '«Місто» Підмогильного, подарункове видання', price: '540 ₴', shop: 'yakaboo.ua' },
    { id: 'o4', art: 'camera', title: 'Плівковий фотоапарат', price: '4 200 ₴', note: 'Можна вживаний, але перевірений.', shop: 'olx.ua', taken: 'pool' },
    { id: 'o5', art: 'blanket', title: 'Вовняний плед', price: '2 300 ₴', shop: 'gunia.ua' },
    { id: 'o6', art: 'mug', title: 'Керамічна чашка на 400 мл', price: '420 ₴', shop: 'etsy.com' },
  ],
  maks: [
    { id: 'm1', art: 'sneaker', title: 'Кросівки для бігу, 43', price: '4 900 ₴', shop: 'intertop.ua' },
    { id: 'm2', art: 'mug', title: 'Термочашка', price: '890 ₴', shop: 'rozetka.com.ua', taken: 'other' },
  ],
  ira: [{ id: 'i1', art: 'plant', title: 'Монстера в горщику', price: '750 ₴', shop: 'flora.ua' }],
  tato: [{ id: 't1', art: 'book', title: 'Атлас гірських маршрутів', price: '680 ₴', shop: 'yakaboo.ua' }],
  me: [
    { id: 'x1', art: 'camera', title: 'Об’єктив 35 мм', price: '9 800 ₴', shop: 'e-server.com.ua' },
    { id: 'x2', art: 'lamp', title: 'Настільна лампа', price: '2 100 ₴', shop: 'ikea.com' },
    { id: 'x3', art: 'book', title: 'Книжка про хліб на заквасці', price: '610 ₴', shop: 'yakaboo.ua' },
  ],
}
