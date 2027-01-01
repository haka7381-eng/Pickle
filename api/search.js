// Vercel Serverless Function: GET /api/search?q=품번
// 환경변수 필요: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET
export default async function handler(req, res) {
  const q = (req.query.q || "").toString().trim();
  if (!q) return res.status(400).json({ error: "검색어가 필요해요." });

  const id = process.env.NAVER_CLIENT_ID;
  const secret = process.env.NAVER_CLIENT_SECRET;
  if (!id || !secret) {
    return res.status(500).json({ error: "네이버 API 키 환경변수가 아직 설정되지 않았어요." });
  }

  try {
    const url =
      "https://openapi.naver.com/v1/search/shop.json?display=5&sort=asc&query=" +
      encodeURIComponent(q);
    const r = await fetch(url, {
      headers: {
        "X-Naver-Client-Id": id,
        "X-Naver-Client-Secret": secret
      }
    });
    if (!r.ok) {
      const text = await r.text();
      return res.status(r.status).json({ error: "네이버 API 오류", detail: text });
    }
    const data = await r.json();
    return res.status(200).json({ items: data.items || [] });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
