---
name: fastify-school-app-conventions
description: "Соглашения учебного проекта Fastify (fastify-school-app): именованные маршруты и app.reverse, флеш-сообщения через req.flash, схемы валидации yup, подмена HTTP-метода через _method, структура CRUD-роутов и работа с PGlite через app.db. Используй этот скилл при любых изменениях в routes/, views/ и plugins/ этого репозитория — добавление маршрута, формы, валидации, редиректа или теста — даже если пользователь не просит «скилл» явно. Скилл даёт принятые в проекте соглашения и чеклист проверки кода."
---

# Соглашения fastify-school-app

Проект собран через `fastify-cli`: точка входа `app.js` подключает `plugins/` и `routes/` через `@fastify/autoload`. Приложение нигде не создаётся вручную и не вызывает `listen()`. Читайте этот файл перед тем, как писать или менять маршруты, шаблоны, валидацию и тесты, и сверяйте результат с чеклистом в конце.

## Быстрый чеклист

- Новый GET-маршрут, на который ссылаются из кода или шаблона, получает `name`; ссылку в шаблоне строят через `it.route(name, params)`.
- Любой рендер через `res.view` в шаблоне с лэйаутом получает `flash: res.flash()`.
- Изменение данных заканчивается `req.flash(...)` и `res.redirect(app.reverse(...))`.
- Валидация — yup-схема в опциях маршрута плюс `attachValidation: true`; обработчик сам решает, что делать с `req.validationError`.
- HTML-форма для PATCH/DELETE отправляет POST с `?_method=PATCH` / `?_method=DELETE`.
- В тестах `app.inject` использует настоящие HTTP-глаголы; `_method` — только для браузерных форм.

## Имена маршрутов и `app.reverse`

Имя задаётся в опциях маршрута и попадает в хук `onRoute` плагина `plugins/reverse.js`:

```js
app.get("/courses", { name: "courses" }, handler);          // список
app.get("/courses/new", { name: "newCourse" }, handler);    // форма создания
app.get("/courses/:id", { name: "course" }, handler);       // одна запись
app.get("/courses/:id/edit", { name: "editCourse" }, handler); // форма правки
```

Принятые соглашения об именах:

- коллекция — множественное число (`courses`, `users`), одна запись — единственное (`course`, `user`);
- формы — `new<Entity>` и `edit<Entity>` в camelCase (`newCourse`, `editCourse`);
- мутирующие маршруты (POST, PATCH, DELETE) имён не имеют: после успешной операции всегда редирект на именованный GET;
- корневой `/` безымянный, ссылка на него в лэйауте написана напрямую.

`app.reverse(name, params)` возвращает URL по имени и подставляет заполнители вида `:id`:

```js
app.reverse("courses");                 // "/courses"
app.reverse("course", { id: 7 });       // "/courses/7"
app.reverse("editUser", { id: user.id }); // "/users/1/edit"
```

Реализация хранит реестр в `Map` на конкретном инстансе Fastify (плагин обёрнут в `fastify-plugin`), поэтому каждый подъём приложения в тестах начинается с чистого реестра. Неизвестное имя и отсутствующий параметр бросают ошибку — это способ быстро найти сломанную ссылку. Плагин пропускает автоматические HEAD-маршруты и запрещает дубли имён.

В Eta-шаблонах доступен хелпер `it.route(name, params)` из `defaultContext` в `plugins/web.js`; он просто вызывает `fastify.reverse`. Используйте его для всех внутренних ссылок и `action` форм, а не хардкодьте пути:

```eta
<a href="<%= it.route('users') %>">Пользователи</a>
<form action="<%= it.route('course', { id: it.course.id }) %>?_method=PATCH" method="post">
```

## Флеш-сообщения через `req.flash`

Флеш живёт в сессии: `plugins/web.js` регистрирует `formbody`, cookie, `@fastify/secure-session` и `@fastify/flash`. Пишет сообщение обработчик через `req.flash(type, message)`, читает и одновременно очищает — `res.flash()`.

Используются три типа: `success`, `warning`, `info`. Лэйаут `views/layouts/index.eta` каждый из них проверяет и выводит массивом через `forEach`, поэтому в шаблон нужно передать всё прочитанное сразу:

```js
return res.view("courses/index", { courses, flash: res.flash() });
```

Шаблон без `flash` в контексте просто не покажет сообщения — но если вы рендерите форму после ошибки, флеш нужно прочитать в том же ответе, иначе сообщение пропадёт между запросами.

Типичный сценарий — Post/Redirect/Get:

```js
if (req.validationError) {
  req.flash("warning", req.validationError.message);
  return res.view("courses/new", { title, description, flash: res.flash() });
}

await db.query("INSERT INTO courses (title, description) VALUES ($1, $2)", [title, description]);
req.flash("success", "Курс успешно создан");
return res.redirect(app.reverse("courses"));
```

Тексты сообщений в проекте на русском; ошибки валидации почти всегда уходят как `warning`, успешные CREATE/UPDATE/DELETE — как `success`. После редиректа следующий GET обязан передать `flash: res.flash()` в `res.view`, иначе пользователь ничего не увидит.

## Схемы yup и валидация

Схемы описаны на yup, а не в JSON Schema. Вызов валидатора настроен один раз в `plugins/web.js` через `fastify.setValidatorCompiler`: он берёт схему из опций маршрута и выполняет `schema.validateSync(data)`, возвращая `{ value }` или `{ error }`. Благодаря обёртке `fastify-plugin` компилятор виден обработчикам в `routes/`.

```js
const courseSchema = {
  body: yup.object({
    title: yup.string().min(2),
  }),
};

app.post("/courses", { attachValidation: true, schema: courseSchema }, handler);
app.patch("/courses/:id", { attachValidation: true, schema: courseSchema }, handler);
```

Ключи объекта схемы соответствуют частям запроса (`body`, `query`, `params`, `headers`); в проекте используется `body`. `attachValidation: true` принципиален: Fastify не вернёт автоматический 400, а положит ошибку в `req.validationError`, и обработчик сам рендерит форму с сохранёнными пользовательскими значениями.

```js
if (req.validationError) {
  req.flash("warning", req.validationError.message);
  return res.view("users/new", { name, email, flash: res.flash() });
}
```

Для сообщений, понятных пользователю, задавайте их в самой схеме. Пример из `routes/users.js` — сравнение поля с другим полем через `yup.ref`:

```js
passwordConfirmation: yup
  .string()
  .oneOf([yup.ref("password")], "Пароль и подтверждение не совпадают"),
```

Не вызывайте `validateSync` вручную в обработчике и не переписывайте схему в JSON Schema: компилятор уже настроен, а дублирование валидации разводит правила. Не забывайте `attachValidation`, иначе ошибка уйдёт клиенту как 400 без формы и флеша.

## Подмена метода через `_method`

Браузерные формы умеют только GET и POST, поэтому PATCH и DELETE приезжают как POST с параметром `_method` в query-строке. Подмена происходит в `rewriteUrl` файла `app.js` **до маршрутизации**, поэтому обработчики объявлены на настоящих глаголах (`app.patch`, `app.delete`) и не знают про `_method`:

```js
const allowedMethods = ["HEAD", "PUT", "DELETE", "OPTIONS", "PATCH"];

if (req.method.toUpperCase() === "POST") {
  const { searchParams } = new URL(req.url, "http://localhost");
  const method = searchParams.get("_method")?.toUpperCase();
  if (method && allowedMethods.includes(method)) {
    req.method = method;
  }
}
```

Важные детали:

- подменяется только POST; GET и произвольные значения игнорируются, белый список задан в `app.js`;
- `_method` пишется в query, а не в тело формы: `formbody` обрабатывает body уже после выбора маршрута;
- `rewriteUrl` лежит в экспорте `options`, поэтому приложение запускается с `-o` / `--options` (команды `start` и `dev`) и тесты собираются через `helper.build(["--options", ...])`;
- в шаблоне `method="post"`, а `action` — URL из `it.route(...)` плюс `?_method=PATCH` или `?_method=DELETE`. Если базовый URL уже содержит query, используйте `&_method=...`;
- в тестах `app.inject` спокойно отправляет `{ method: "PATCH", url: "/courses/1" }` или DELETE напрямую — подмена нужна только HTML-формам.

## CRUD и база данных

`routes/` подключён через `@fastify/autoload`: один файл на сущность (`courses.js`, `users.js`), внутри — набор GET/POST/PATCH/DELETE для одного ресурса. Порядок обработчиков в файле повторяет логический: список, формы, получения записи, мутации; статические `/new` и `/:id/edit` идут раньше `/:id`.

База — PostgreSQL внутри процесса через PGlite (`plugins/database.js`): отдельный сервер БД не нужен, таблицы и тестовые строки создаются при старте. Плагин обёрнут в `fastify-plugin` и decorate'ит приложение методом `app.db`; закрытие происходит в хуке `onClose`.

```js
const { db } = app;
const { rows } = await db.query("SELECT * FROM courses WHERE id = $1", [req.params.id]);
const course = rows[0];

if (!course) {
  return res.code(404).send("Course not found");
}
```

Запросы асинхронные, значения подставляются метками `$1`, `$2`, ... (никогда не интерполируйте строку в SQL), результат чтения лежит в `rows`. Отсутствующая запись — явный `404` с коротким текстом. Все мутации идут по одному сценарию: запрос → `req.flash("success", ...)` → `res.redirect(app.reverse("..."))`.

Тесты поднимают приложение заново перед каждым case (`helper.build`) и работают с той же in-memory базой, поэтому проверяйте побочные эффекты через последующий GET, а не только код ответа.

## Пример: добавление нового ресурса

1. Добавить таблицу и начальные данные в `plugins/database.js` (если нужны).
2. Создать `routes/<entities>.js` с именованными GET (`<entities>`, `new<Entity>`, `<entity>`, `edit<Entity>`) и безымянными POST/PATCH/DELETE.
3. Описать `{ body: yup.object({...}) }` и передать `{ attachValidation: true, schema }` в мутирующие маршруты.
4. В обработчиках на `req.validationError` — `req.flash("warning", ...)` и рендер формы с прежними значениями; после успеха — `req.flash("success", ...)` и `res.redirect(app.reverse("<entities>"))`.
5. Создать шаблоны в `views/<entities>/`, передавать `flash: res.flash()` туда, где используется лэйаут; ссылки и `action` — через `it.route(...)`.
6. Для PATCH/DELETE в формах: `method="post"` и `?_method=PATCH` / `?_method=DELETE` в `action`.
7. Добавить тесты через `app.inject` с настоящими глаголами и проверить редирект, флеш и изменение списка.
