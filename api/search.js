// Vercel Serverless Function: GET /api/search?q=품번
// 환경변수 필요: SERPER_API_KEY (https://serper.dev - 무료 가입 시 2,500 크레딧)
// 전략:
// 1) Google 일반 웹 검색(Serper /search)으로 정확한 품번 매칭 결과(현대Hmall·모다아울렛·무신사·KREAM 등) 우선 조회
// 2) 품번이 포함된 요청은 다른 상품(오매칭)을 필터링해 제거
// 3) 품번이 없는 일반 검색어이거나 웹 검색 가격 결과가 없으면 Google Shopping(/shopping)으로 보조 조회

function extractKrwPrices(text) {
  if (!text) return [];
  const s = String(text);
  const found = [];
  // 예: 125,100원 / 125,100 / ₩125,100 / KRW 125,100
  const re = /(?:₩\s*|KRW\s*)?([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{4,6})\s*원?/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const rawMatch = m[0];
    const hasCurrency = /원|₩|KRW/i.test(rawMatch);
    if (!hasCurrency) continue;
    const before = s.slice(Math.max(0, m.index - 8), m.index);
    const after = s.slice(m.index + rawMatch.length, m.index + rawMatch.length + 10);
    // "30,000원 할인", "19,900원 쿠폰", "월 19,900원", "배송비 3,000원" 등 부가 금액 제외
    if (/(?:월|할인|쿠폰|적립|캐시백|포인트|배송비|무료배송)\s*$/.test(before)) continue;
    if (/^\s*(?:할인|쿠폰|적립|캐시백|포인트|차감|인하|이상|이하|카드|청구)/.test(after)) continue;
    const num = Number(m[1].replace(/,/g, ""));
    if (num >= 10000 && num <= 5000000) {
      found.push(num);
    }
  }
  return found;
}

function parseKrwSingle(raw) {
  if (raw == null) return 0;
  const s = String(raw).trim();
  if (/^\$|USD|EUR|GBP|JPY|¥|€/i.test(s) && !/₩|KRW|원/i.test(s)) return 0;
  const digits = s.replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

function mallFromUrl(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\.|^m\./, "");
    const map = {
      "musinsa.com": "무신사",
      "kream.co.kr": "KREAM",
      "hmall.com": "현대Hmall",
      "ssg.com": "SSG닷컴",
      "lotteon.com": "롯데ON",
      "gmarket.co.kr": "G마켓",
      "11st.co.kr": "11번가",
      "coupang.com": "쿠팡",
      "smartstore.naver.com": "네이버 스마트스토어",
      "brand.naver.com": "네이버 브랜드스토어",
      "shopping.naver.com": "네이버 쇼핑",
      "modaoutlet.com": "모다아울렛",
      "wconcept.co.kr": "W컨셉",
      "29cm.co.kr": "29CM",
      "ssfshop.com": "SSF샵",
      "kolonmall.com": "코오롱몰",
      "thehyundai.com": "더현대닷컴",
      "shinsegaemall.ssg.com": "신세계몰",
      "a-bly.com": "에이블리",
      "zigzag.kr": "지그재그",
      "nature.co.kr": "내셔널지오그래픽"
    };
    for (const [k, v] of Object.entries(map)) {
      if (host === k || host.endsWith("." + k)) return v;
    }
    return host;
  } catch {
    return "판매처";
  }
}

function normalizeCode(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function findModelCode(query) {
  const tokens = String(query || "").split(/\s+/);
  for (const t of tokens) {
    const clean = t.replace(/[^A-Za-z0-9]/g, "");
    // 영문+숫자가 섞여 있고 6자 이상이면 품번으로 판단
    if (clean.length >= 6 && /[A-Za-z]/.test(clean) && /\d/.test(clean)) {
      return clean.toUpperCase();
    }
  }
  return "";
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

  const code = findModelCode(q);
  const headers = {
    "X-API-KEY": key,
    "Content-Type": "application/json"
  };

  async function searchWebForCode(targetQuery, targetCode) {
    const webQuery = /가격|최저가/.test(targetQuery) ? targetQuery : (targetQuery + " 가격");
    const webRes = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers,
      body: JSON.stringify({ q: webQuery, gl: "kr", hl: "ko", num: 10 })
    });
    const out = [];
    if (!webRes.ok) return out;
    const webData = await webRes.json();
    const organic = Array.isArray(webData.organic) ? webData.organic : [];
    for (const r of organic) {
      const hay = normalizeCode((r.title || "") + " " + (r.snippet || "") + " " + (r.link || ""));
      if (targetCode && !hay.includes(targetCode)) continue;
      let prices = [];
      if (r.priceRange) prices = prices.concat(extractKrwPrices(r.priceRange));
      if (r.snippet) prices = prices.concat(extractKrwPrices(r.snippet));
      if (r.title) prices = prices.concat(extractKrwPrices(r.title));
      const lowest = prices.length ? Math.min(...prices) : 0;
      out.push({
        title: r.title || "",
        lprice: lowest,
        rawPrice: lowest ? ("₩" + lowest.toLocaleString("ko-KR")) : "",
        mallName: mallFromUrl(r.link || ""),
        link: r.link || "",
        image: "",
        delivery: lowest ? "웹 검색 추출 · 상세 확인" : "판매처에서 가격 확인"
      });
    }
    return out;
  }

  try {
    // 1) Google 일반 웹 검색 (/search) — 한국 의류 품번 정확도 최고!
    let usedCode = code;
    let items = await searchWebForCode(q, code);

    // 바코드에 색상·사이즈(보통 끝 3~6자리)가 붙어 0건일 때 자동 축약 재검색
    if (code && items.length === 0 && code.length >= 12) {
      for (const trim of [6, 5, 3]) {
        const shortCode = code.slice(0, code.length - trim);
        if (shortCode.length < 7) continue;
        const retryItems = await searchWebForCode(shortCode, shortCode);
        if (retryItems.length > 0) {
          items = retryItems;
          usedCode = shortCode;
          break;
        }
      }
    }

    // 가격이 잡힌 웹 검색 결과가 있으면 이상치(할인액/적립금 등) 제외 후 가격 낮은 순으로 반환
    let pricedWeb = items.filter(i => i.lprice > 0).sort((a, b) => a.lprice - b.lprice);
    if (pricedWeb.length >= 3) {
      const median = pricedWeb[Math.floor(pricedWeb.length / 2)].lprice;
      const sane = pricedWeb.filter(i => i.lprice >= median * 0.45);
      if (sane.length > 0) pricedWeb = sane;
    }
    const unpricedWeb = items.filter(i => i.lprice === 0).slice(0, 3);

    if (pricedWeb.length > 0) {
      return res.status(200).json({
        mode: "web",
        codeDetected: usedCode || null,
        items: pricedWeb.concat(unpricedWeb).slice(0, 8)
      });
    }

    // 품번이 있었는데 가격 추출이 안 된 경우: 오매칭되는 Shopping 결과를 띄우지 말고 정확한 링크 목록 반환
    if (code && items.length > 0) {
      return res.status(200).json({
        mode: "web_links",
        codeDetected: code,
        items: items.slice(0, 6)
      });
    }

    // 2) 품번이 없는 일반 검색어 → Google Shopping (/shopping) 보조 조회
    if (!code) {
      const shopRes = await fetch("https://google.serper.dev/shopping", {
        method: "POST",
        headers,
        body: JSON.stringify({ q, gl: "kr", hl: "ko", num: 10 })
      });
      if (shopRes.ok) {
        const shopData = await shopRes.json();
        const rawItems = Array.isArray(shopData.shopping) ? shopData.shopping : [];
        const shopItems = rawItems
          .map(i => ({
            title: i.title || "",
            lprice: parseKrwSingle(i.price),
            rawPrice: i.price || "",
            mallName: i.source || "판매처",
            link: i.link || "",
            image: i.imageUrl || "",
            delivery: i.delivery || ""
          }))
          .filter(i => i.lprice > 0 && i.link)
          .sort((a, b) => a.lprice - b.lprice)
          .slice(0, 8);
        return res.status(200).json({ mode: "shopping", items: shopItems });
      }
    }

    return res.status(200).json({ mode: "empty", codeDetected: code || null, items: [] });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
