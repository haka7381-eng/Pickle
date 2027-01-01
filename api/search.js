// Vercel Serverless Function: GET /api/search?q=품번
// 환경변수 필요: SERPER_API_KEY (https://serper.dev - 무료 가입 시 2,500 크레딧)
// 참고: 2026-07-31 네이버 개발자센터 쇼핑 검색 API 종료로 Google Shopping(Serper)으로 전환
function parseKrwPrice(raw) {
  if (raw == null) return 0;
  const s = String(raw).trim();
  // 외화($, USD, EUR 등)만 있는 결과는 원화 비교에서 제외
  if (/^\$|USD|EUR|GBP|JPY|¥|€/i.test(s) && !/₩|KRW|원/i.test(s)) return 0;
  const digits = s.replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

export default async function handler(req, res) {
  const q = (req.query.q || "").toString().trim();
  if (!q) return res.status(400).json({ error: "검색어가 필요해요." });

  const key = process.env.SERPER_API_KEY;
  if (!key) {
    return res.status(500).json({
      error: "SERPER_API_KEY 환경변수가 아직 설정되지 않았어요."
    });
  }

  try {
    const r = await fetch("https://google.serper.dev/shopping", {
      method: "POST",
      headers: {
        "X-API-KEY": key,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        q,
        gl: "kr",
        hl: "ko",
        num: 10
      })
    });
    if (!r.ok) {
      const text = await r.text();
      return res.status(r.status).json({ error: "Google 쇼핑 검색 API 오류", detail: text });
    }
    const data = await r.json();
    const rawItems = Array.isArray(data.shopping) ? data.shopping : [];

    const items = rawItems
      .map(i => ({
        title: i.title || "",
        lprice: parseKrwPrice(i.price),
        rawPrice: i.price || "",
        mallName: i.source || "판매처",
        link: i.link || "",
        image: i.imageUrl || "",
        delivery: i.delivery || ""
      }))
      .filter(i => i.lprice > 0 && i.link)
      .sort((a, b) => a.lprice - b.lprice)
      .slice(0, 8);

    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
