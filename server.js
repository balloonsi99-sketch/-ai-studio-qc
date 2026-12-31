
import express from "express";
import cors from "cors";
import { GoogleGenerativeAI } from "@google/generative-ai";

const app = express();

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;

const gemini = new GoogleGenerativeAI(
  process.env.GEMINI_API_KEY || ""
);

const MODEL_NAME = "gemini-3.5-flash-lite";

app.get("/api/status", (req, res) => {
  res.json({
    server: "online",
    gemini: Boolean(process.env.GEMINI_API_KEY),
    mode: "Gemini Only"
  });
});

// ฟังก์ชันเรียก Gemini
async function askGemini(prompt, jsonMode = false) {
  const model = gemini.getGenerativeModel({
    model: MODEL_NAME,
    ...(jsonMode
      ? { generationConfig: { responseMimeType: "application/json" } }
      : {})
  });

  const result = await model.generateContent(prompt);
  return result.response.text();
}

// ฟังก์ชันอ่าน JSON อย่างปลอดภัย
function parseReview(text) {
  const cleaned = text
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("Gemini ส่งผลตรวจสอบไม่ใช่ JSON");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

// ระบบผลิตและตรวจสอบคลิป
app.post("/api/create", async (req, res) => {
  try {
    const { topic } = req.body;

    if (!topic || typeof topic !== "string" || !topic.trim()) {
      return res.status(400).json({
        error: "กรุณาใส่หัวข้อคลิป"
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Render"
      });
    }

    let work = "";
    let review = null;

    // วนแก้ไขสูงสุด 10 รอบ
    for (let round = 1; round <= 10; round++) {

      const productionPrompt = round === 1
        ? `
คุณคือผู้ผลิตคลิป YouTube Shorts มืออาชีพ

หัวข้อคลิป: ${topic}

สร้างผลงานภาษาไทยตามข้อกำหนด:

1. ความยาว 40-50 วินาที
2. เปิด Hook ให้ดึงดูดภายใน 3 วินาทีแรก
3. มีบทบรรยายภาษาไทยที่เป็นธรรมชาติ
4. แบ่งฉากอย่างละเอียด
5. ระบุภาพที่ต้องสร้างในแต่ละฉาก
6. เขียน Prompt สร้างวิดีโอเป็นภาษาอังกฤษ
7. ระบุเสียงประกอบ
8. ข้อมูลต้องถูกต้องและตรวจสอบเหตุผลได้
9. จังหวะการเล่าเรื่องต้องน่าสนใจ
10. จบคลิปอย่างน่าจดจำ

กลุ่มเป้าหมายคือผู้ชมชาวไทย
เน้นสไตล์สารคดีความรู้ที่ดูสนุกและเข้าใจง่าย
`
        : `
คุณเป็นผู้ผลิตคลิป YouTube Shorts มืออาชีพ

โปรดปรับปรุงผลงานตามผลตรวจสอบต่อไปนี้

ผลตรวจสอบ:
${JSON.stringify(review)}

ผลงานเดิม:
${work}

แก้ไขทุกข้อที่ยังมีปัญหา
รักษาส่วนที่ดีเอาไว้
สร้างผลงานฉบับใหม่ที่มีคุณภาพสูงขึ้น
`;

      // ขั้นที่ 1: Gemini ผลิตผลงาน
      work = await askGemini(productionPrompt);

      if (!work || !work.trim()) {
        throw new Error("Gemini ไม่ได้สร้างผลงาน");
      }

      // ขั้นที่ 2: Gemini ตรวจสอบผลงาน
      const reviewPrompt = `
คุณคือผู้ตรวจสอบคุณภาพคลิป YouTube Shorts อย่างเข้มงวด

ตรวจสอบผลงานต่อไปนี้:

${work}

เกณฑ์ตรวจสอบ:
1. ความถูกต้องของข้อมูล
2. ความน่าสนใจของ Hook
3. ความต่อเนื่องของเนื้อหา
4. คุณภาพบทบรรยาย
5. ความเหมาะสมสำหรับ YouTube Shorts
6. คุณภาพของคำสั่งสร้างภาพและวิดีโอ
7. ความยาวและจังหวะของคลิป
8. ความน่าสนใจสำหรับผู้ชมชาวไทย

ให้คะแนนเต็ม 100

เกณฑ์ผ่าน:
คะแนนตั้งแต่ 85 ขึ้นไป และไม่มีข้อผิดพลาดร้ายแรง

ตอบเป็น JSON เท่านั้น ตามรูปแบบนี้:

{
  "passed": true,
  "score": 90,
  "feedback": "เหตุผลที่ให้คะแนน"
}

ห้ามใส่ Markdown หรือข้อความอื่นนอก JSON
`;

      const reviewText = await askGemini(reviewPrompt, true);
      review = parseReview(reviewText);

      const score = Number(review.score);

      if (
        review.passed === true &&
        Number.isFinite(score) &&
        score >= 85
      ) {
        return res.json({
          success: true,
          round,
          work,
          review: {
            ...review,
            score
          }
        });
      }

      // หากไม่ผ่าน จะนำคำวิจารณ์ไปแก้ไขในรอบต่อไป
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
      error: "เกิดข้อผิดพลาดในการทำงานของ Gemini",
      detail: error.message || "ไม่ทราบสาเหตุ"
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`AI Studio QC running on port ${PORT}`);
  console.log(`AI Mode: Gemini Only (${MODEL_NAME})`);
});
