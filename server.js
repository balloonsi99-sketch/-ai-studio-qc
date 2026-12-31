
import express from "express";
import cors from "cors";
import OpenAI from "openai";
import { GoogleGenerativeAI } from "@google/generative-ai";

const app = express();

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;

const gemini = new GoogleGenerativeAI(
  process.env.GEMINI_API_KEY || ""
);

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || ""
});

app.get("/api/status", (req, res) => {
  res.json({
    server: "online",
    gemini: Boolean(process.env.GEMINI_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY)
  });
});

app.post("/api/create", async (req, res) => {
  try {
    const { topic } = req.body;

    if (!topic || !topic.trim()) {
      return res.status(400).json({
        error: "กรุณาใส่หัวข้อคลิป"
      });
    }

    if (!process.env.GEMINI_API_KEY ||
        !process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: "ยังไม่ได้ตั้งค่า API Key"
      });
    }

    const model = gemini.getGenerativeModel({
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash"
    });

    let work = "";
    let review = null;

    for (let round = 1; round <= 10; round++) {

      const prompt = round === 1
        ? `สร้างบท YouTube Shorts ภาษาไทย หัวข้อ: ${topic}
           จัดทำ Hook 3 วินาทีแรก บทบรรยาย
           แบ่งฉาก ภาพ เสียง และคำสั่งสร้างวิดีโอ
           เนื้อหาต้องถูกต้องและน่าสนใจ`
        : `แก้ไขผลงานต่อไปนี้ตามคำวิจารณ์:
           ${JSON.stringify(review)}
           ผลงานเดิม: ${work}`;

      const result = await model.generateContent(prompt);
      work = result.response.text();

      const checked = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `คุณเป็นผู้ตรวจคุณภาพบท YouTube Shorts
ตรวจความถูกต้อง ความน่าสนใจ Hook ความต่อเนื่อง
คุณภาพบทพูด และความเหมาะสม
ตอบเป็น JSON เท่านั้น:
{"passed":true,"score":90,"feedback":"เหตุผล"}`
          },
          {
            role: "user",
            content: work
          }
        ]
      });

      review = JSON.parse(
        checked.choices[0].message.content
      );

      if (review.passed === true && review.score >= 85) {
        return res.json({
          success: true,
          round,
          work,
          review
        });
      }
    }

    res.json({
      success: false,
      round: 10,
      work,
      review,
      message: "ยังไม่ผ่านเกณฑ์ภายใน 10 รอบ"
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "เกิดข้อผิดพลาดในการทำงานของ AI",
      detail: error.message
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`AI Studio QC running on port ${PORT}`);
});
