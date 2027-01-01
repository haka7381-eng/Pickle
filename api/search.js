// Vercel Serverless Function: GET /api/search?q=검색어&category=fashion|beauty|goods
// 환경변수 필요: SERPER_API_KEY (https://serper.dev - 무료 가입 시 2,500 크레딧)
// 전략:
// 1) 의류 품번(영문+숫자 6자+) → Google 일반 웹 검색(/search)으로 정확한 품번 매칭 우선 + 바코드 끝자리 자동 축약
// 2) 화장품·굿즈 및 일반 키워드 → Google 웹 검색(/search) + 필요 시 Google Shopping(/shopping) 보조 조회
// 3) CDN 캐시(1시간)로 동일 검색어 중복 크레딧 소모 방지

const BLOCKED_WORDS = [
  // 욕설·비속어
  "시발", "씨발", "씨팔", "시팔", "씹할", "ㅅㅂ", "ㅆㅂ", "병신", "ㅂㅅ", "개새끼", "새끼", "개색기",
  "존나", "ㅈㄴ", "지랄", "ㅈㄹ", "닥쳐", "꺼져", "쌍년", "쌍놈", "년놈", "좆", "보지", "자지", "창녀", "걸레",
  "fuck", "shit", "bitch", "asshole", "bastard", "dick", "pussy",
  // 19금·성인
  "성인용품", "야동", "야설", "섹스", "자위", "딜도", "오나홀", "리얼돌", "바이브레이터",
  "포르노", "에로", "19금", "성매매", "조건만남", "출장안마", "오피", "룸살롱", "유흥업소",
  "porn", "hentai", "nsfw", "xxx", "sextoy", "onlyfans",
  // 불법·유해
  "필로폰", "대마초", "마약", "코카인", "헤로인", "케타민", "불법도박", "사설토토", "바카라", "카지노"
];

function hasBlockedWord(text) {
  if (!text) return false;
  const raw = String(text).toLowerCase();
  const compact = raw.replace(/[\s._\-*!?~`'"^|/\\()\[\]{}]+/g, "");
  return BLOCKED_WORDS.some(w => {
    const key = w.toLowerCase();
    return raw.includes(key) || compact.includes(key);
  });
}

function extractKrwPrices(text) {
  if (!text) return [];
  const s = String(text);
  const found = [];
  const re = /(?:₩\s*|KRW\s*)?([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{3,6})\s*원?/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const rawMatch = m[0];
    const hasCurrency = /원|₩|KRW/i.test(rawMatch);
    if (!hasCurrency) continue;
    const before = s.slice(Math.max(0, m.index - 8), m.index);
    const after = s.slice(m.index + rawMatch.length, m.index + rawMatch.length + 10);
    if (/(?:월|할인|쿠폰|적립|캐시백|포인트|배송비|무료배송)\s*$/.test(before)) continue;
    if (/^\s*(?:할인|쿠폰|적립|캐시백|포인트|차감|인하|이상|이하|카드|청구)/.test(after)) continue;
    const num = Number(m[1].replace(/,/g, ""));
    if (num >= 1000 && num <= 5000000) {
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
      "oliveyoung.co.kr": "올리브영",
      "hwahae.co.kr": "화해",
      "10x10.co.kr": "텐바이텐",
      "artbox.co.kr": "아트박스",
      "poom.co.kr": "품(아트박스)",
      "bunjang.co.kr": "번개장터(중고)",
      "daangn.com": "당근(중고)",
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
      "nature.co.kr": "내셔널지오그래픽",
      "danawa.com": "다나와"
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
    // 영문+숫자 혼합 6자+ (의류 품번 등)
    if (clean.length >= 6 && /[A-Za-z]/.test(clean) && /\d/.test(clean)) {
      return clean.toUpperCase();
    }
  }
  return "";
}

function findBarcode(query) {
  const tokens = String(query || "").split(/\s+/);
  for (const t of tokens) {
    const digits = t.replace(/[^0-9]/g, "");
    if (digits.length === 13 || digits.length === 12 || digits.length === 8) return digits;
  }
  return "";
}

export default async function handler(req, res) {
  const q = (req.query.q || "").toString().trim();
  const category = ["fashion", "beauty", "goods"].includes(req.query.category)
    ? req.query.category
    : "fashion";
  const fallbackName = (req.query.name || "").toString().trim();

  if (!q) return res.status(400).json({ error: "검색어가 필요해요." });
  if (hasBlockedWord(q) || hasBlockedWord(fallbackName)) {
    return res.status(400).json({
      error: "부적절한 검색어는 조회할 수 없어요.",
      blocked: true
    });
  }

  const key = process.env.SERPER_API_KEY;
  if (!key) {
    return res.status(500).json({
      error: "SERPER_API_KEY 환경변수가 아직 설정되지 않았어요."
    });
  }

  // 동일 검색어는 Vercel 엣지 캐시(1시간)로 크레딧 절약
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=21600");

  const code = category === "fashion" ? findModelCode(q) : "";
  const barcode = category !== "fashion" ? findBarcode(q) : "";
  const headers = {
    "X-API-KEY": key,
    "Content-Type": "application/json"
  };

  async function searchWeb(targetQuery, mustContain) {
    const cleanBase = /가격|최저가/.test(targetQuery) ? targetQuery : (targetQuery + " 가격");
    const webQuery =
      cleanBase +
      " -site:blog.naver.com -site:cafe.naver.com -site:post.naver.com -site:tistory.com -site:youtube.com -site:instagram.com";
    const webRes = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers,
      body: JSON.stringify({ q: webQuery, gl: "kr", hl: "ko", num: 10 })
    });
    const out = [];
    if (!webRes.ok) return out;
    const blockedHosts = [
      "blog.naver.com", "cafe.naver.com", "post.naver.com", "in.naver.com", "news.naver.com", "n.news.naver.com", "v.daum.net", "news.daum.net",
      "tistory.com", "brunch.co.kr", "velog.io",
      "youtube.com", "youtu.be", "instagram.com", "facebook.com", "x.com", "twitter.com", "threads.net",
      "namu.wiki", "wikipedia.org", "dcinside.com", "theqoo.net", "ppomppu.co.kr", "fmkorea.com", "ruliweb.com", "clien.net", "instiz.net", "fomos.kr",
      "chosun.com", "donga.com", "joongang.co.kr", "hankyung.com", "mk.co.kr", "mt.co.kr", "yonhapnews.co.kr", "yna.co.kr",
      "newsis.com", "news1.kr", "edaily.co.kr", "fnnews.com", "sedaily.com", "heraldcorp.com", "asiae.co.kr",
      "munhwa.com", "khan.co.kr", "hani.co.kr", "hankookilbo.com", "segye.com", "kmib.co.kr", "kukinews.com",
      "sbs.co.kr", "kbs.co.kr", "mbc.co.kr", "jtbc.co.kr", "ytn.co.kr", "tvchosun.com", "mbn.co.kr",
      "zdnet.co.kr", "etnews.com", "bloter.net", "newspim.com", "wikitree.co.kr", "insight.co.kr", "dispatch.co.kr",
      "fashionbiz.co.kr", "apparelnews.co.kr", "beautynury.com", "cosinkorea.com", "cncnews.co.kr", "cmn.co.kr",
      "bntnews.co.kr", "topstarnews.net", "sportschosun.com", "osen.co.kr", "xportsnews.com", "newsen.com", "mydaily.co.kr",
      "news.nate.com", "news.zum.com", "news.sbs.co.kr", "news.kbs.co.kr", "news.jtbc.co.kr"
    ];
    const knownMallHosts = [
      "danawa.com", "enuri.com", "shoppinghow.kakao.com", "smartstore.naver.com", "brand.naver.com", "shopping.naver.com",
      "coupang.com", "musinsa.com", "kream.co.kr", "oliveyoung.co.kr", "hwahae.co.kr", "10x10.co.kr", "artbox.co.kr", "poom.co.kr",
      "bunjang.co.kr", "daangn.com", "hmall.com", "ssg.com", "lotteon.com", "gmarket.co.kr", "auction.co.kr", "11st.co.kr",
      "wconcept.co.kr", "29cm.co.kr", "ssfshop.com", "kolonmall.com", "thehyundai.com", "shinsegaemall.ssg.com",
      "a-bly.com", "zigzag.kr", "gsshop.com", "cjonstyle.com", "shoppingntmall.com", "elandmall.co.kr", "fashionplus.co.kr",
      "halfclub.com", "lfmall.co.kr", "shinsegaetvshopping.com", "ohou.se", "gift.kakao.com", "eqlstore.com", "trenbe.com", "mustit.co.kr", "balaan.co.kr",
      "nature.co.kr", "torriden.com", "kakaostyle.com"
    ];
    const productPathRe = /\/(goods|product|products|item|items|shop|mall|display\/goods|display\/detail|goods_view|pcode=)/i;
    const articlePathRe = /\/(news|article|articles|press|magazine|editorial|story|board|community|forum|review|blog)\//i;
    const newsHostRe = /(^|\.)(news|mnews|entertain|sports|media|press|biz|magazine)\./i;

    const webData = await webRes.json();
    const organic = Array.isArray(webData.organic) ? webData.organic : [];
    for (const r of organic) {
      let host = "";
      let path = "";
      try {
        const u = new URL(r.link || "");
        host = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
        path = (u.pathname || "") + (u.search || "");
      } catch {}
      if (blockedHosts.some(b => host === b || host.endsWith("." + b))) continue;
      if (newsHostRe.test(host) || articlePathRe.test(path)) continue;
      const isKnownMall = knownMallHosts.some(k => host === k || host.endsWith("." + k));
      const isProductPage = productPathRe.test(path);
      if (!isKnownMall && !isProductPage) continue;
      const hay = normalizeCode((r.title || "") + " " + (r.snippet || "") + " " + (r.link || ""));
      if (mustContain && !hay.includes(mustContain)) continue;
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
        image: r.imageUrl || r.thumbnailUrl || "",
        delivery: lowest ? "웹 검색 추출 · 상세 확인" : "판매처에서 가격 확인"
      });
    }
    return out;
  }

  async function fetchImages(targetQuery) {
    try {
      const imgRes = await fetch("https://google.serper.dev/images", {
        method: "POST",
        headers,
        body: JSON.stringify({ q: targetQuery, gl: "kr", hl: "ko", num: 8 })
      });
      if (!imgRes.ok) return [];
      const imgData = await imgRes.json();
      return Array.isArray(imgData.images) ? imgData.images : [];
    } catch {
      return [];
    }
  }

  function attachImages(list, imgList) {
    if (!Array.isArray(list) || !list.length || !Array.isArray(imgList) || !imgList.length) return list;
    const pool = imgList
      .map(im => ({
        url: im.thumbnailUrl || im.imageUrl || "",
        domain: (im.domain || "").toLowerCase(),
        link: im.link || ""
      }))
      .filter(im => im.url);
    if (!pool.length) return list;
    let cursor = 0;
    return list.map(item => {
      if (item.image) return item;
      let host = "";
      try { host = new URL(item.link || "").hostname.toLowerCase().replace(/^www\.|^m\./, ""); } catch {}
      const byDomain = pool.find(im => host && (im.domain.includes(host) || im.link.includes(host)));
      const pick = byDomain ? byDomain.url : pool[cursor++ % pool.length].url;
      return { ...item, image: pick };
    });
  }

  async function searchShopping(targetQuery) {
    const shopRes = await fetch("https://google.serper.dev/shopping", {
      method: "POST",
      headers,
      body: JSON.stringify({ q: targetQuery, gl: "kr", hl: "ko", num: 10 })
    });
    if (!shopRes.ok) return [];
    const shopData = await shopRes.json();
    const rawItems = Array.isArray(shopData.shopping) ? shopData.shopping : [];
    return rawItems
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
  }

  try {
    // 1) 화장품 / 굿즈: Google 웹 검색(/search) + 이미지 검색(/images) 병렬!
    if (category === "beauty" || category === "goods") {
      const primaryQuery = barcode && fallbackName ? fallbackName : q;
      const imgQuery = barcode ? (fallbackName || barcode) : primaryQuery;
      const [webItems, imgList] = await Promise.all([
        searchWeb(imgQuery, ""),
        fetchImages(imgQuery)
      ]);
      let priced = webItems.filter(i => i.lprice > 0).sort((a, b) => a.lprice - b.lprice);
      if (priced.length >= 3) {
        const median = priced[Math.floor(priced.length / 2)].lprice;
        const sane = priced.filter(i => i.lprice >= median * 0.4);
        if (sane.length > 0) priced = sane;
      }
      const unpriced = webItems.filter(i => i.lprice === 0).slice(0, 3);
      if (priced.length > 0) {
        return res.status(200).json({
          mode: "web",
          category,
          items: attachImages(priced.concat(unpriced).slice(0, 8), imgList)
        });
      }
      const shopItems = await searchShopping(primaryQuery);
      if (shopItems.length > 0) {
        return res.status(200).json({ mode: "shopping", category, items: shopItems });
      }
      return res.status(200).json({
        mode: unpriced.length ? "web_links" : "empty",
        category,
        items: attachImages(unpriced.slice(0, 6), imgList)
      });
    }

    // 2) 옷: 품번이 있으면 웹 검색 정확 매칭 + 바코드 끝자리 자동 축약 + 이미지 병렬
    let usedCode = code;
    const [firstItems, imgList] = await Promise.all([
      searchWeb(q, code),
      fetchImages(code || q)
    ]);
    let items = firstItems;
    if (code && items.length === 0 && code.length >= 12) {
      for (const trim of [6, 5, 3]) {
        const shortCode = code.slice(0, code.length - trim);
        if (shortCode.length < 7) continue;
        const retryItems = await searchWeb(shortCode, shortCode);
        if (retryItems.length > 0) {
          items = retryItems;
          usedCode = shortCode;
          break;
        }
      }
    }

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
        category,
        codeDetected: usedCode || null,
        items: attachImages(pricedWeb.concat(unpricedWeb).slice(0, 8), imgList)
      });
    }

    if (code && items.length > 0) {
      return res.status(200).json({
        mode: "web_links",
        category,
        codeDetected: code,
        items: attachImages(items.slice(0, 6), imgList)
      });
    }

    if (!code) {
      const shopItems = await searchShopping(q);
      return res.status(200).json({ mode: "shopping", category, items: shopItems });
    }

    return res.status(200).json({ mode: "empty", category, codeDetected: code || null, items: [] });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
