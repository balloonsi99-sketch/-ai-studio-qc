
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

// ตรวจสอบสถานะเซิร์ฟเวอร์และ API
app.get("/api/status", (req, res) => {
  res.json({
    server: "online",
    gemini: Boolean(process.env.GEMINI_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY)
  });
});

// สร้างและตรวจสอบผลงาน
app.post("/api/create", async (req, res) => {
  try {
    const { topic } = req.body;

    if (!topic || typeof topic !== "string" || !topic.trim()) {
      return res.status(400).json({
        error: "กรุณาใส่หัวข้อคลิป"
      });
    }

    if (!process.env.GEMINI_API_KEY ||
        !process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: "ยังไม่ได้ตั้งค่า API Key ใน Render"
      });
    }

    // ใช้โมเดล Gemini รุ่นใหม่
    const model = gemini.getGenerativeModel({
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"
    });

    let work = "";
    let review = null;

    for (let round = 1; round <= 10; round++) {

      const prompt = round === 1
        ? `คุณเป็นผู้ผลิตคลิป YouTube Shorts มืออาชีพ

สร้างบท YouTube Shorts ภาษาไทย
หัวข้อ: ${topic}

ข้อกำหนด:
1. ความยาวประมาณ 40-50 วินาที
2. เปิดด้วย Hook ที่ดึงดูดภายใน 3 วินาที
3. เขียนบทบรรยายภาษาไทย
4. แบ่งฉากอย่างชัดเจน
5. ระบุภาพที่ต้องสร้างในแต่ละฉาก
6. เขียน Prompt สำหรับสร้างวิดีโอแต่ละฉาก
7. ระบุเสียงประกอบ
8. เนื้อหาต้องถูกต้อง มีเหตุผล และน่าสนใจ
9. จบด้วยประโยคที่ทำให้คนดูจดจำ

จัดรูปแบบให้อ่านง่าย`
        : `คุณเป็นผู้ผลิตคลิป YouTube Shorts มืออาชีพ

โปรดแก้ไขผลงานตามคำวิจารณ์จากผู้ตรวจสอบ

คำวิจารณ์:
${JSON.stringify(review)}

ผลงานเดิม:
${work}

สร้างผลงานฉบับแก้ไขที่มีคุณภาพสูงขึ้น
ห้ามละเลยข้อผิดพลาดที่ผู้ตรวจสอบแจ้ง`;

      const result = await model.generateContent(prompt);
      work = result.response.text();

      if (!work || !work.trim()) {
        throw new Error("Gemini ไม่ได้ส่งเนื้อหากลับมา");
      }

      const checked = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        response_format: {
          type: "json_object"
        },
        messages: [
          {
            role: "system",
            content: `คุณเป็นผู้ตรวจสอบคุณภาพบท YouTube Shorts อย่างเข้มงวด

ตรวจสอบ:
1. ความถูกต้องของข้อมูล
2. ความน่าสนใจของ Hook
3. ความต่อเนื่องของเนื้อหา
4. คุณภาพบทพูด
5. ความเหมาะสมสำหรับ Shorts
6. ความชัดเจนของภาพและ Prompt
7. ความยาวและจังหวะของคลิป

ให้คะแนนเต็ม 100
ผ่านเมื่อคะแนนตั้งแต่ 85 ขึ้นไป

ตอบเป็น JSON เท่านั้น:
{"passed":true,"score":90,"feedback":"เหตุผล"}`
          },
          {
            role: "user",
            content: work
          }
        ]
      });

      const reviewText = checked.choices[0]?.message?.content;

      if (!reviewText) {
        throw new Error("OpenAI ไม่ได้ส่งผลตรวจสอบกลับมา");
      }

      review = JSON.parse(reviewText);

      if (review.passed === true && review.score >= 85) {
        return res.json({
          success: true,
          round,
          work,
          review
        });
      }
    }

    return res.json({
      success: false,
      round: 10,
      work,
      review,
      message: "ยังไม่ผ่านเกณฑ์ภายใน 10 รอบ"
    });

  } catch (error) {
    console.error("AI Studio QC Error:", error);

    return res.status(500).json({
      error: "เกิดข้อผิดพลาดในการทำงานของ AI",
      detail: error.message || "ไม่ทราบสาเหตุ"
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`AI Studio QC running on port ${PORT}`);
});
