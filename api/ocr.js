// Vercel Serverless Function: POST /api/ocr
// 환경변수 필요: GEMINI_API_KEY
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
      '이 옷 가격택(또는 상품 라벨) 사진에서 브랜드/상품명, 기본 품번(모델코드), 최종 판매(할인) 가격 숫자를 찾아 JSON으로만 답해 주세요. ' +
      '바코드 아래에 색상·사이즈 코드가 붙은 긴 번호가 아니라, "품번" 옆에 적힌 짧은 기본 품번(예: N264UDW020)만 code에 넣으세요. ' +
      '할인가가 없으면 정가를 storePrice에 넣으세요. ' +
      '형식: {"name":"","code":"","storePrice":0}. 없는 항목은 빈 문자열 또는 0.';

    const r = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" +
        encodeURIComponent(key),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64 } }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1
          }
        })
      }
    );

    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({
        error: data?.error?.message || ("Gemini API 오류 (" + r.status + ")")
      });
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const raw = parts.map(p => p.text || "").join("\n").trim();
    if (!raw) {
      return res.status(502).json({
        error: "Gemini 응답이 비어 있어요 (" + (data?.candidates?.[0]?.finishReason || "unknown") + ")"
      });
    }

    const match = raw.match(/\{[\s\S]*\}/);
    const jsonText = match ? match[0] : raw.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(jsonText);

    return res.status(200).json({
      name: parsed.name || "",
      code: parsed.code || "",
      storePrice: Number(String(parsed.storePrice || 0).replace(/[^0-9]/g, "")) || 0
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
