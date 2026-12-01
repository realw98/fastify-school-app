import * as yup from "yup";

const tutorSchema = {
  body: yup.object({
    name: yup.string().required("Имя не может быть пустым").min(2, "Имя слишком короткое"),
    email: yup.string().email("Некорректный email").required("Email не может быть пустым"),
  }),
};

export default async (app, _opts) => {
  const { db } = app;

  // Просмотр списка учителей
  app.get("/tutors", { name: "tutors" }, async (req, res) => {
    const { name } = req.query;

    const { rows: tutors } = name
      ? await db.query("SELECT * FROM tutors WHERE name ILIKE $1", [`%${name}%`])
      : await db.query("SELECT * FROM tutors");

    return res.view("tutors/index", { tutors, flash: res.flash() });
  });

  // Форма создания нового учителя
  app.get("/tutors/new", { name: "newTutor" }, (_req, res) =>
    res.view("tutors/new", { flash: res.flash() }),
  );

  // Просмотр конкретного учителя
  app.get("/tutors/:id", { name: "tutor" }, async (req, res) => {
    const { rows } = await db.query("SELECT * FROM tutors WHERE id = $1", [req.params.id]);
    const tutor = rows[0];

    if (!tutor) {
      return res.code(404).send("Tutor not found");
    }

    return res.view("tutors/show", { tutor, flash: res.flash() });
  });

  // Создание учителя
  app.post("/tutors", { attachValidation: true, schema: tutorSchema }, async (req, res) => {
    const { name, email } = req.body;

    if (req.validationError) {
      req.flash("warning", req.validationError.message);
      return res.view("tutors/new", { name, email, flash: res.flash() });
    }

    await db.query("INSERT INTO tutors (name, email) VALUES ($1, $2)", [name, email]);

    req.flash("success", "Учитель успешно создан");
    return res.redirect(app.reverse("tutors"));
  });

  // Форма редактирования учителя
  app.get("/tutors/:id/edit", { name: "editTutor" }, async (req, res) => {
    const { rows } = await db.query("SELECT * FROM tutors WHERE id = $1", [req.params.id]);
    const tutor = rows[0];

    if (!tutor) {
      return res.code(404).send("Tutor not found");
    }

    return res.view("tutors/edit", { tutor, flash: res.flash() });
  });

  // Обновление учителя
  app.patch("/tutors/:id", { attachValidation: true, schema: tutorSchema }, async (req, res) => {
    const { id } = req.params;
    const { name, email } = req.body;

    if (req.validationError) {
      req.flash("warning", req.validationError.message);
      return res.view("tutors/edit", { tutor: { id, name, email }, flash: res.flash() });
    }

    await db.query("UPDATE tutors SET name = $1, email = $2 WHERE id = $3", [name, email, id]);

    req.flash("success", "Учитель успешно отредактирован");
    return res.redirect(app.reverse("tutors"));
  });

  // Удаление учителя
  app.delete("/tutors/:id", async (req, res) => {
    await db.query("DELETE FROM tutors WHERE id = $1", [req.params.id]);

    req.flash("success", "Учитель успешно удален");
    return res.redirect(app.reverse("tutors"));
  });
};
