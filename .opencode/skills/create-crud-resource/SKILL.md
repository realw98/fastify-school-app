---
name: create-crud-resource
description: >
  Пошаговый сценарий добавления нового CRUD-ресурса в это Fastify-приложение:
  таблица PGlite с сидами в plugins/database.js, новый файл роутов в routes/
  (по имени ресурса) с семью REST-действиями и yup-схемой, четыре Eta-шаблона
  в каталоге views/ (по имени ресурса), ссылка в навигации и тесты в
  test/routes.test.js — по образцу ресурса courses.
  Используй при любой просьбе добавить, создать или сделать новый ресурс,
  сущность, «модель» или CRUD (например «добавь lessons», «создай CRUD для
  teachers», «нужны страницы для departments»), даже если слово «CRUD»
  не прозвучало.
---

# Создание нового CRUD-ресурса

Сценарий добавляет ресурс по образцу `courses`. Точек правок пять — база,
роуты, вьюхи, навигация, тесты. Живой эталон лежит в репозитории: держи
открытыми `routes/courses.js`, `views/courses/` и `describe("courses")`
в `test/routes.test.js` — ниже объясняется, что из них брать, а не
переписывается весь код.

## Как устроен проект (прочитай, прежде чем начать)

Чтобы не искать слоёв, которых здесь нет:

- **Стек**: Fastify 5 в стиле fastify-cli. `app.js` автозагружает `plugins/`
  и `routes/` через `@fastify/autoload` — новый файл роутов подхватывается
  сам, никакой регистрации не нужно.
- **База**: PGlite (`@electric-sql/pglite`) — настоящий PostgreSQL, собранный
  в WebAssembly и работающий внутри процесса Node. Миграций и ORM нет: DDL и
  демо-данные лежат прямо в `plugins/database.js`, доступ — сырой SQL через
  `app.db.query("... WHERE id = $1", [id])`, результат в `{ rows }`.
- **Шаблоны**: Eta в `views/`, рендер — `res.view("courses/index", {...})`.
- **Валидация**: yup. Схема описывается в файле роутов; глобальный
  компилятор уже настроен в `plugins/web.js`, поэтому маршруту достаточно
  передать `schema` и `attachValidation: true`.
- **Flash-сообщения**: `@fastify/flash`. Запись — `req.flash("success", ...)`,
  чтение — `res.flash()` при каждом рендере; рисует их общий лейаут.
- **Именованные маршруты**: `plugins/reverse.js` даёт `app.reverse(name,
  params)` и проверяет уникальность имён.
- **PATCH и DELETE**: HTML-формы умеют только GET/POST, поэтому `app.js`
  подменяет метод по параметру `?_method=PATCH` в query-string до
  маршрутизации.

Отсюда главное: не добавляй knex/objection, каталог migrations, модели или
JSON Schema — в проекте их нет. Новый ресурс — это правки пяти существующих
точек, а не новая архитектура.

## Шаг 0. Определи параметры ресурса

Прежде чем писать код, зафиксируй:

1. **Имя ресурса** — существительное во множественном числе по-английски.
   Из него выводится всё: `courses` → таблица `courses`, файл
   `routes/courses.js`, каталог `views/courses/`.
2. **Четыре имени маршрутов**: `<множественное>` (список), `new<Единственное>`
   (форма создания), `<Единственное>` (одна запись), `edit<Единственное>`
   (форма редактирования). Для courses это `courses`, `newCourse`, `course`,
   `editCourse`.
3. **Поля и правила**: что обязательно, что нет. Поле обязательно → `NOT NULL`
   в таблице и правило в yup-схеме. Кросс-полевые проверки (вроде
   подтверждения пароля у users) делаются прямо в yup —
   `yup.string().oneOf([yup.ref("password")], ...)`.
4. **Фильтр списка**: нужен ли поиск. У courses есть `?title=` (ILIKE),
   у users фильтра нет — это опциональная часть.
5. **Подписи интерфейса** — на русском в духе проекта: «Новый курс»,
   «Список курсов», «Курс успешно создан».

Если пользователь не назвал поля или правила — спроси, а не додумывай.

## Шаг 1. База: plugins/database.js

В существующий блок `db.exec(...)` допиши свою таблицу, а рядом с сидами
courses — свои демо-записи:

```js
await db.exec(`
  // ...таблицы courses и users уже объявлены выше

  CREATE TABLE departments (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT
  );
`);

const departments = [
  { name: "Sales", description: "Отдел продаж" },
  { name: "Support", description: "Отдел поддержки" },
];

for (const department of departments) {
  await db.query("INSERT INTO departments (name, description) VALUES ($1, $2)", [
    department.name,
    department.description,
  ]);
}
```

Двух-трёх сид-строк достаточно: тесты поднимают приложение целиком в каждом
случае (`helper.build`) — схема и данные создаются при каждом старте, и тесты
опираются на эти предсказуемые строки. Обёртка `fp` (fastify-plugin) в файле
обязательна и уже стоит: без неё `app.db` не добирался бы до обработчиков.

## Шаг 2. Роуты: routes/departments.js

Новый файл, один на ресурс. Скелет — ровно как в `routes/courses.js`: семь
действий, четыре имени маршрутов, yup-схема сверху. Образец ключевых мест:

```js
import * as yup from "yup";

const departmentSchema = {
  body: yup.object({
    name: yup.string().min(2),
  }),
};

export default async (app, _opts) => {
  const { db } = app;

  // Список, с опциональным фильтром
  app.get("/departments", { name: "departments" }, async (req, res) => {
    const { name } = req.query;

    const { rows: departments } = name
      ? await db.query("SELECT * FROM departments WHERE name ILIKE $1", [`%${name}%`])
      : await db.query("SELECT * FROM departments");

    return res.view("departments/index", { departments, flash: res.flash() });
  });

  // Создание: при ошибке валидации форма перерисовывается с введёнными значениями
  app.post("/departments", { attachValidation: true, schema: departmentSchema }, async (req, res) => {
    const { name, description } = req.body;

    if (req.validationError) {
      req.flash("warning", req.validationError.message);
      return res.view("departments/new", { name, description, flash: res.flash() });
    }

    await db.query("INSERT INTO departments (name, description) VALUES ($1, $2)", [
      name,
      description,
    ]);

    req.flash("success", "Отдел успешно создан");
    return res.redirect(app.reverse("departments"));
  });
};
```

Остальные пять действий бери один в один из `routes/courses.js`, заменив
имена: `GET /departments/new` (форма), `GET /departments/:id` (просмотр,
404 через `res.code(404).send(...)` при пустой выборке), `GET
/departments/:id/edit`, `PATCH /departments/:id` (та же схема и та же ветка
`req.validationError`, что в create, но форма перерисовывается с
`department: { id, name, description }`), `DELETE /departments/:id`.

Правила, которые держат весь файл в согласии с проектом:

- Валидация — только через `schema` + `attachValidation: true`: тогда Fastify
  не отвечает ошибкой сам, а отдаёт решение обработчику (`req.validationError`),
  и тот перерисовывает форму с уже введёнными значениями.
- Каждый успешный create/update/delete заканчивается
  `req.flash("success", ...)` и `res.redirect(app.reverse(...))`.
- Чувствительные поля (пароли) при ошибке валидации в форму не возвращаются —
  см. `routes/users.js`.

## Шаг 3. Вьюхи: views/departments/

Четыре файла: `index.eta`, `new.eta`, `show.eta`, `edit.eta`. Конвенции общие,
образцы — в `views/courses/`:

- Первая строка каждого шаблона подключает общий лейаут и задаёт заголовок:

```eta
<% layout("../layouts/index", { header: "Список отделов" }) %>
```

- Все адреса строятся через именованные маршруты — хардкод URL в проекте не
  используется:

```eta
<a href="<%= it.route('newDepartment') %>">Новый отдел</a>
<a href="<%= it.route('department', { id: department.id }) %>"><%= department.name %></a>
```

- Формы редактирования и удаления отправляют POST, а настоящий метод едёт в
  query-string параметра `action` (так устроен override в `app.js`):

```eta
<form action="<%= it.route('department', { id: it.department.id }) %>?_method=PATCH" method="post">
<form action="<%= it.route('department', { id: department.id }) %>?_method=DELETE" method="post">
```

- Поля формы создания заполнены из данных запроса с защитой от undefined —
  при ошибке валидации обработчик перерисовывает форму с введёнными
  значениями, и они не должны теряться:

```eta
<input id="name" name="name" value="<%= it.name ?? '' %>">
<textarea id="description" name="description" rows="4"><%= it.description ?? '' %></textarea>
```

- Фильтр на странице списка — GET-форма с полем фильтра; образец есть в
  `views/courses/index.eta`.
- Оформление — существующие классы Tailwind из шаблонов courses. Классы
  собираются из `views/` (`@source "../views"` в `src/styles.css`): если
  введёшь класс, которого в проекте ещё нет, нужен `make build`, иначе
  страница приедет без стилей.

## Шаг 4. Навигация: views/layouts/index.eta

Добавь ссылку в блок навигации рядом с «Пользователи» и «Курсы»:

```eta
<a class="text-sm text-gray-600 hover:text-gray-900" href="<%= it.route('departments') %>">Отделы</a>
```

## Шаг 5. Тесты: test/routes.test.js

В общий файл добавь `describe("departments", ...)` по образцу `describe("courses")`.
Хелперы уже есть и их трогать не нужно: `beforeEach` собирает приложение
(флаг `--options` там обязателен — без него не работает подмена `_method`, и
PATCH/DELETE-тесты падают), а `form()` кодирует полезную нагрузку как
urlencoded-форму.

Пять канонических случаев:

```js
it("отдаёт список", async () => {
  const res = await app.inject({ method: "GET", url: "/departments" });

  expect(res.statusCode).toBe(200);
  expect(res.payload).toContain("Sales");
});

it("создает отдел", async () => {
  const res = await app.inject({
    method: "POST",
    url: "/departments",
    ...form({ name: "Marketing", description: "Отдел маркетинга" }),
  });

  expect(res.statusCode).toBe(302);
  expect(res.headers.location).toBe("/departments");
});

it("не создает отдел с коротким названием", async () => {
  const res = await app.inject({
    method: "POST",
    url: "/departments",
    ...form({ name: "a", description: "" }),
  });

  expect(res.statusCode).toBe(200);

  const list = await app.inject({ method: "GET", url: "/departments" });
  expect(list.payload).not.toContain(">a<");
});
```

Плюс 404 на несуществующий id и удаление seeded-строки (302 + строка
пропадает из списка). Для ресурса с фильтром добавь тест поиска
(`GET /departments?name=...`).

## Шаг 6. Проверка

```
make test    # vitest: все тесты, включая новые
make lint    # oxlint
```

`make build` нужен только если в шаблоны введены классы Tailwind, которых в
проекте не было.

Чек-лист перед сдачей:

- [ ] таблица и 2-3 сид-строки в `plugins/database.js`
- [ ] `routes/<имя>.js`: семь действий, четыре именованных маршрута,
      редиректы через `app.reverse(...)`
- [ ] `views/<имя>/`: четыре шаблона, layout-строка, `it.route(...)`,
      `?_method=` в query-string, `?? ''` в полях форм
- [ ] ссылка в навигации `views/layouts/index.eta`
- [ ] `describe(...)` в тестах: список, 404, создание, невалидное создание,
      удаление
- [ ] `make test` и `make lint` зелёные

## Частые ошибки

1. **`_method` — в query-string, не в hidden-поле.** Override в `app.js`
   смотрит на URL формы, hidden-инпут он не увидит, и PATCH/DELETE уедут как
   POST — Fastify ответит 404.
2. **`flash: res.flash()` — в каждом `res.view`.** Сообщения рисует лейаут;
   без передачи они до шаблона не доедут. В GET-обработчике `courses/new`
   эту передачу забыли — не копируй это место.
3. **Редирект через `app.reverse("...")`**, а не строку `/departments`: имена
   маршрутов переживают изменение URL.
4. **Ошибка валидации — перерисовка формы (200) с введёнными значениями**, а
   не редирект: пользователь не должен заново набивать то, что уже набрал.
5. **Не выдумывай миграции, модели и JSON Schema** — их нет в проекте, они
   здесь не нужны.
6. **Связи между таблицами пока не реализованы ни для одного ресурса.** Если
   просят ресурс с внешним ключом — это первый такой случай в проекте:
   сначала обсудите с пользователем, как хранить и показывать связь, и только
   потом отклоняйся от сценария.
