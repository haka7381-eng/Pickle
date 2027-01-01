// Vercel Serverless Function: POST /api/ocr
// 환경변수 필요 (선택): GEMINI_API_KEY
// 없어도 품번 직접 입력 기능은 100% 정상 동작합니다.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 허용돼요." });

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(501).json({ error: "GEMINI_API_KEY 환경변수가 설정되지 않았어요." });
  }

  const { image } = req.body || {};
  if (!image || typeof image !== "string" || !image.includes(",")) {
    return res.status(400).json({ error: "이미지 데이터가 올바르지 않아요." });
  }

  const [meta, base64] = image.split(",");
  const mimeType = (meta.match(/data:(.*?);base64/) || [])[1] || "image/jpeg";

  try {
    const prompt =
      '이 옷 가격택 사진에서 브랜드/상품명, 품번, 최종 판매(할인) 가격 숫자를 찾아 JSON으로만 답해 주세요. ' +
      '형식: {"name":"","code":"","storePrice":0}. 없으면 빈 문자열/0.';
    const r = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" +
        encodeURIComponent(key),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }] }]
        })
      }
    );
    const data = await r.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const jsonText = raw.replace(/```json|```/g, "").trim();
    return res.status(200).json(JSON.parse(jsonText));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
