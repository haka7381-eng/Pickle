// Vercel Serverless Function: POST /api/ocr
// 환경변수 필요: GEMINI_API_KEY
// 선택 파라미터: category ("fashion" | "beauty" | "goods")
const PROMPTS = {
  fashion:
    '이 옷 가격택(또는 상품 라벨) 사진에서 브랜드/상품명, 기본 품번(모델코드), 최종 판매(할인) 가격 숫자를 찾아 JSON으로만 답해 주세요. ' +
    '바코드 아래에 색상·사이즈 코드가 붙은 긴 번호가 아니라, "품번" 옆에 적힌 짧은 기본 품번(예: N264UDW020)만 code에 넣으세요. ' +
    '할인가가 없으면 정가를 storePrice에 넣으세요. ' +
    '형식: {"name":"","code":"","storePrice":0}. 없는 항목은 빈 문자열 또는 0.',
  beauty:
    '이 화장품/뷰티 제품(또는 매장 가격표) 사진에서 브랜드+상품명+용량/호수(예: "토리든 다이브인 세럼 50ml")를 name에, ' +
    '13자리 바코드 숫자가 보이면 code에(없으면 빈 문자열), 판매/할인 가격 숫자를 storePrice에 넣어 JSON으로만 답해 주세요. ' +
    '리필/기획세트 여부가 보이면 name에 함께 적으세요. ' +
    '형식: {"name":"","code":"","storePrice":0}. 없는 항목은 빈 문자열 또는 0.',
  goods:
    '이 소품·캐릭터 굿즈(인형/피규어/문구 등) 택 또는 패키지 사진에서 캐릭터명+시리즈+상품명을 name에(한국어·영어·일본어 중 가장 명확한 이름), ' +
    'JAN/EAN 13자리 바코드나 모델번호가 보이면 code에(없으면 빈 문자열), 판매 가격 숫자를 storePrice에 넣어 JSON으로만 답해 주세요. ' +
    '엔화(¥)나 위안화(元)만 보이면 storePrice는 0으로 두세요. ' +
    '형식: {"name":"","code":"","storePrice":0}. 없는 항목은 빈 문자열 또는 0.'
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 허용돼요." });

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(501).json({ error: "GEMINI_API_KEY 환경변수가 설정되지 않았어요." });
  }

  const { image, category } = req.body || {};
  if (!image || typeof image !== "string" || !image.includes(",")) {
    return res.status(400).json({ error: "이미지 데이터가 올바르지 않아요." });
  }

  const cat = PROMPTS[category] ? category : "fashion";
  const [meta, base64] = image.split(",");
  const mimeType = (meta.match(/data:(.*?);base64/) || [])[1] || "image/jpeg";

  try {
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
                { text: PROMPTS[cat] },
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
      category: cat,
      name: parsed.name || "",
      code: parsed.code || "",
      storePrice: Number(String(parsed.storePrice || 0).replace(/[^0-9]/g, "")) || 0
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
