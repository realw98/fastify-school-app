import { beforeEach, describe, expect, it } from "vitest";
import helper from "fastify-cli/helper.js";

let app;

beforeEach(async () => {
  app = await helper.build(["--options", "-l", "silent", "app.js"], {});
  return () => app.close();
});

const form = (payload) => ({
  headers: { "content-type": "application/x-www-form-urlencoded" },
  payload: new URLSearchParams(payload).toString(),
});

// Сборка стилей проверяется прогоном: её отказ выглядит как успех, потому что
// `main.css` оказывается на месте, а классов из шаблонов в нём нет, и страница
// приходит без оформления.
describe("assets", () => {
  it("отдаёт собранный css с классами из шаблонов", async () => {
    const res = await app.inject({ method: "GET", url: "/assets/main.css" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain(".max-w-5xl");
    expect(res.payload).toContain(".bg-green-50");
  });
});

describe("courses", () => {
  it("отдаёт список", async () => {
    const res = await app.inject({ method: "GET", url: "/courses" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("JavaScript");
  });

  it("отдаёт 404 на несуществующий курс", async () => {
    const res = await app.inject({ method: "GET", url: "/courses/999" });

    expect(res.statusCode).toBe(404);
  });

  it("создаёт курс", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/courses",
      ...form({ title: "Python", description: "Курс по Python" }),
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/courses");

    const list = await app.inject({ method: "GET", url: "/courses" });
    expect(list.payload).toContain("Python");
  });

  it("не создаёт курс с коротким названием", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/courses",
      ...form({ title: "a", description: "" }),
    });

    expect(res.statusCode).toBe(200);

    const list = await app.inject({ method: "GET", url: "/courses" });
    expect(list.payload).not.toContain(">a<");
  });

  it("удаляет курс", async () => {
    const res = await app.inject({ method: "DELETE", url: "/courses/1" });

    expect(res.statusCode).toBe(302);

    const list = await app.inject({ method: "GET", url: "/courses" });
    expect(list.payload).not.toContain("JavaScript");
  });
});

describe("users", () => {
  it("отдаёт страницу пользователя", async () => {
    const res = await app.inject({ method: "GET", url: "/users/1" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("admin@example.com");
  });

  it("не создаёт пользователя с неверным подтверждением пароля", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/users",
      ...form({
        name: "bob",
        email: "bob@example.com",
        password: "secret",
        passwordConfirmation: "other",
      }),
    });

    expect(res.statusCode).toBe(200);

    const list = await app.inject({ method: "GET", url: "/users" });
    expect(list.payload).not.toContain("bob@example.com");
  });
});

describe("tutors", () => {
  it("отдаёт список", async () => {
    const res = await app.inject({ method: "GET", url: "/tutors" });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("Иван Петров");
    expect(res.payload).toContain("maria@example.com");
  });

  it("ищет учителя по имени", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/tutors?name=${encodeURIComponent("Иван")}`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.payload).toContain("Иван Петров");
    expect(res.payload).not.toContain("Мария Сидорова");
  });

  it("отдаёт 404 на несуществующего учителя", async () => {
    const res = await app.inject({ method: "GET", url: "/tutors/999" });

    expect(res.statusCode).toBe(404);
  });

  it("создаёт учителя", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/tutors",
      ...form({ name: "Анна Смирнова", email: "anna@example.com" }),
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/tutors");

    const list = await app.inject({ method: "GET", url: "/tutors" });
    expect(list.payload).toContain("Анна Смирнова");
  });

  it("показывает понятные ошибки валидации", async () => {
    const shortName = await app.inject({
      method: "POST",
      url: "/tutors",
      ...form({ name: "a", email: "short@example.com" }),
    });
    expect(shortName.statusCode).toBe(200);
    expect(shortName.payload).toContain("Имя слишком короткое");

    const emptyName = await app.inject({
      method: "POST",
      url: "/tutors",
      ...form({ name: "", email: "short@example.com" }),
    });
    expect(emptyName.payload).toContain("Имя не может быть пустым");

    const emptyEmail = await app.inject({
      method: "POST",
      url: "/tutors",
      ...form({ name: "Анна", email: "" }),
    });
    expect(emptyEmail.payload).toContain("Email не может быть пустым");

    const invalidEmail = await app.inject({
      method: "POST",
      url: "/tutors",
      ...form({ name: "Анна", email: "not-an-email" }),
    });
    expect(invalidEmail.payload).toContain("Некорректный email");

    const list = await app.inject({ method: "GET", url: "/tutors" });
    expect(list.payload).not.toContain("short@example.com");
  });

  it("редактирует учителя", async () => {
    const res = await app.inject({
      method: "PATCH",
      url: "/tutors/1",
      ...form({ name: "Иван Петрович", email: "ivan.new@example.com" }),
    });

    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/tutors");

    const show = await app.inject({ method: "GET", url: "/tutors/1" });
    expect(show.payload).toContain("Иван Петрович");
    expect(show.payload).toContain("ivan.new@example.com");
  });

  it("удаляет учителя", async () => {
    const res = await app.inject({ method: "DELETE", url: "/tutors/1" });

    expect(res.statusCode).toBe(302);

    const list = await app.inject({ method: "GET", url: "/tutors" });
    expect(list.payload).not.toContain("Иван Петров");
  });
});
