import type { Span } from './types';

/**
 * Russian and Ukrainian names. The model does not read Cyrillic, so these come from a list of
 * first names in all their cases ("Анна", "Анну", "Анной") and from the word next to them.
 */
const FIRST = `
Александр Алексей Анатолий Андрей Антон Аркадий Артём Артем Борис Вадим Валентин Валерий Василий Виктор Виталий Владимир
Владислав Вячеслав Геннадий Георгий Глеб Григорий Даниил Данила Денис Дмитрий Евгений Егор Иван Игорь Илья Кирилл Константин
Леонид Максим Матвей Михаил Никита Николай Олег Павел Пётр Петр Руслан Сергей Станислав Степан Тимофей Тимур Фёдор Федор
Эдуард Юрий Ярослав Семён Семен Артур Александра Алина Алиса Алла Анастасия Ангелина Анна Валентина Валерия Варвара Вероника
Виктория Галина Дарья Диана Ева Евгения Екатерина Елена Елизавета Жанна Зинаида Инна Ирина Карина Кира Кристина Ксения Лариса
Лидия Людмила Маргарита Марина Мария Наталья Наталия Нина Оксана Ольга Полина Раиса Светлана София Софья Тамара Татьяна Ульяна
Юлия Яна Саша Маша Даша Наташа Катя Оля Лена Таня Аня Юля Настя Ваня Вова Дима Коля Миша Паша Петя Серёжа Сережа Женя Костя
Лёша Леша Витя Ира Люба Соня Ксюша Вика Юра Рустам Марат Ринат Ильдар Камиль Рамиль Фарид Мурат Ахмед Магомед Заур Гульнара
Айгуль Динара Зарина Алия Святослав Ростислав Всеволод Злата
Олександр Олексій Анатолій Андрій Богдан Валерій Василь Віктор Віталій Володимир Геннадій Григорій Данило Дмитро Євген Іван
Ігор Ігорь Ілля Кирило Костянтин Леонід Матвій Михайло Микита Микола Назар Остап Павло Петро Сергій Станіслав Тарас Тимофій
Федір Юрій Олександра Аліна Анастасія Ганна Вікторія Дарина Дарія Діана Єва Євгенія Катерина Олена Єлизавета Зінаїда Інна Ірина
Кіра Христина Ксенія Лідія Марія Наталія Наталя Ніна Поліна Світлана Софія Тетяна Уляна Юлія Соломія Мирослава Леся Зеновій Орест Любомир Роксолана Ростислав Святослав`;
/** Also ordinary words (faith, hope, love, novel, lion, glory, light, brand): only with a surname behind them. */
const DOUBTFUL = 'Вера Надежда Любовь Роман Лев Слава Света Марк Віра Надія Любов';
const ODD = 'Павла Павлу Павлом Павле Льва Льву Львом Любови Любовью Любові Любов’ю Ользі';

const ENDINGS: [RegExp, string][] = [
  [/я$/, 'я и і е ю ей ею ї єю є'],
  [/а$/, 'а ы и і е у ой ою ей ею о'],
  [/й$/, 'й я ю ем єм є еві єві и ї'],
  [/ь$/, 'ь я ю ем е еві'],
  [/о$/, 'о а у ом ові е'],
];
function forms(names: string): Set<string> {
  const all = new Set<string>();
  for (const name of names.trim().split(/\s+/)) {
    const [cut, ends] = ENDINGS.find(([re]) => re.test(name)) ?? [/$/, ' а у ом ем е і ові'];
    for (const e of ends.split(' ')) all.add(name.replace(cut, '') + e);
  }
  return all;
}
const SURE = forms(FIRST), MAYBE = forms(DOUBTFUL);
for (const w of ODD.split(' ')) (/^(?:Пав|Оль)/.test(w) ? SURE : MAYBE).add(w);

const SURNAME = new RegExp(
  '(?:(?:[оеёє]в|[иыії]н)(?:а|у|ы|ым|им|ом|е|ой|ою|і|ій)?' +
  '|(?:[сц]к|[сцз]ьк)(?:ий|ого|ому|им|ом|ая|ой|ую|а|ої|ій|у|ою)' +
  '|(?:енк|йк|шк|чк)(?:о|а|у|ом|ові)|(?:[чщ]ук|юк|[ая]к|ич|[ая]р|ян|ль)(?:а|я|у|ю|ом|ем|е|ові|еві)?|дзе|швили|швілі|их|ых|ей|ец|єць|ець)$', 'u');
const PATRONYMIC = /(?:ович|евич|йович|ьич|овна|евна|івна|ївна|ична)(?:а|у|ем|е|ы|і|ой|ою)?$|(?:овн|евн|івн|ївн)(?:ы|е|у|ой|ою|і)$/u;
const NOT_SURNAMES = new Set('Вы Вас Вам Вами Ваш Ваша Ваше Ваши Ви Вашу Ваші Вашей Вашего Вашему Вашим Вашими Ваших Вашею Вашої Вашого Вашій Украина Украины Украине Украину Украиной Україна України Україні Україну Україною'.split(' '));
/** Words that end like a surname and like to stand before a first name. */
const NOT_BEFORE = new Set('Гражданин Господин Один Магазин Пан Товарищ Брат'.split(' '));
const WORD = /(?<!\p{L})[А-ЯЁІЇЄҐ][а-яёіїєґ'’]+(?:-[А-ЯЁІЇЄҐ][а-яёіїєґ'’]+)?(?!\p{L})/gu;

export function findCyrillicNames(text: string): Span[] {
  const out: Span[] = [];
  const words = [...text.matchAll(WORD)].map((m) => ({ w: m[0], start: m.index, end: m.index + m[0].length }));
  /** Do two words stand side by side on one line? */
  const beside = (i: number) => i >= 0 && i + 1 < words.length && text.slice(words[i].end, words[i + 1].start) === ' ';
  for (let i = 0; i < words.length; i++) {
    const { w } = words[i];
    const sure = SURE.has(w);
    if (!sure && !MAYBE.has(w)) {
      // "Шевченко" can hardly be anything but a surname
      if (/^.{3,}енк(?:о|ом|ові)$/u.test(w)) out.push({ start: words[i].start, end: words[i].end, kind: 'Person', source: 'rule', score: 0.8 });
      continue;
    }
    let from = i, to = i;
    const next = (at: number) => beside(at) && !NOT_SURNAMES.has(words[at + 1].w) && !SURE.has(words[at + 1].w);
    if (next(to) && PATRONYMIC.test(words[to + 1].w)) to++;
    // "Роман Достоевского" is a novel: the two words are in different cases
    if (next(to) && (sure || (SURNAME.test(words[to + 1].w) && !/[ое]го$/.test(words[to + 1].w)))) to++;
    if (to === i && beside(i - 1) && SURNAME.test(words[i - 1].w) && !NOT_BEFORE.has(words[i - 1].w)) from--;
    if (!sure && from === to) continue;
    out.push({ start: words[from].start, end: words[to].end, kind: 'Person', source: 'rule', score: 0.9 });
    i = to;
  }
  return out;
}
