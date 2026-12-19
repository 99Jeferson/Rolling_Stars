const request = require("supertest");
const app = require("../server");
const { closeDb } = require("../db");

describe("guest chat assistant", () => {
  test("answers a hotel location question with Warr, Zombo District", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Where is the hotel located?" });

    expect(response.status).toBe(200);
    expect(response.body.reply).toContain("Warr, Zombo District");
    expect(response.body.reply).not.toContain("Gulu City");
  });

  test("corrects a Gulu location assumption", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Is the hotel in Gulu City?" });

    expect(response.status).toBe(200);
    expect(response.body.reply).toContain("not Gulu City");
  });

  test("answers room and rate questions consistently", async () => {
    const rooms = await request(app)
      .post("/api/chat")
      .send({ message: "How many rooms do you have?" });
    const rates = await request(app)
      .post("/api/chat")
      .send({ message: "How much is a deluxe room?" });

    expect(rooms.body.reply).toContain("18 private cottages");
    expect(rates.body.reply).toContain("UGX 180,000");
  });

  test("rejects an empty message", async () => {
    const response = await request(app).post("/api/chat").send({ message: "" });
    expect(response.status).toBe(400);
  });

  test("returns a Kiswahili location response when requested", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Where is the hotel?", locale: "sw" });

    expect(response.status).toBe(200);
    expect(response.body.reply).toContain("Zombo");
  });

  test("uses English for Ateso until translations are reviewed", async () => {
    const response = await request(app)
      .post("/api/chat")
      .send({ message: "Where is the hotel?", locale: "teo" });

    expect(response.status).toBe(200);
    expect(response.body.reply).toBe(
      "Rolling Star Cottages & Lounge is in **Warr, Zombo District, Uganda**, in the West Nile region. Please use the Contact page map or tap WhatsApp for exact arrival directions."
    );
  });

  test.each(["ln", "al", "ac", "x", "rn", "lb"])(
    "uses English for %s until translations are reviewed",
    async (locale) => {
      const response = await request(app)
        .post("/api/chat")
        .send({ message: "Where is the hotel?", locale });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe(
        "Rolling Star Cottages & Lounge is in **Warr, Zombo District, Uganda**, in the West Nile region. Please use the Contact page map or tap WhatsApp for exact arrival directions."
      );
    }
  );
});

afterAll(async () => {
  await closeDb();
});
