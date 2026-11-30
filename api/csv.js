// Vercel Serverless Function (CommonJS) — đọc CSV từ link PUBLISH của Google Sheet
// Gọi: /api/csv?gid=<gid>[&f=<file>]  (f=def: Dash Report PCU 2026 · f=ton: Tồn kho PVH6 · f=sla: SLA PVH10 · f=kho: Tồn kho chi tiết HQGROUP)
module.exports = async (req, res) => {
  const FILES = {
    def: "2PACX-1vSe-ef8TakONHHOrCz3zef2l8rbluKBwRFmOOIJKDXjU62zI91CM-9sPobr0kxyDUkNBmg3UA8Zssgn",
    def_old: "2PACX-1vSve6XRHg5gWRzqkazHm5zvlrkTkAMLa7TJms_U-ebAFcrDAmcvCYfNJ50hrvV988tXyKC7q70LQgPc",
    ton: "2PACX-1vQToyJFyIIxiDtucrAhxnTVZmjNWF2InPci5r-C75DfkHR6aQbUrmZNBcwDDadNrET82VwxtdjDhITE",
    sla: "2PACX-1vRHGRhq3zSjBYecJRUbTLwlgjvx-A7hIu8J0eSkUKuXZI7uMWYLjyUeIKefumrnQLC5jIbW55y0lE1W",
    kho: "2PACX-1vRdHQpyZ6zwGPYrrPX51UWzlHKunxOiHOCofQHSaCK_DCu_7-FZ-gdD-sVDT3t5uoYglVmggXDtziz5",
    gc13: "2PACX-1vSlOzVTuSNAfW-lVKF7xjLAPwVtnebtOFxCDiJKaseD8xQ9NfRpAWRQG-ivkUSMM83Tf1Ea2xnnRX_4",
    glx: "2PACX-1vT0ni4Ntgb0PgMYKwJGdrcYrA4P7t7Be0jem5w7n58dksNt3DrlzBDqSobmyRn9Bi0dFWDknEE9i2uJ",
    glx2: "2PACX-1vQq0flVcmBo_tCnguArmDmbqpTSPMoiAJUM7nRP1-R2LMECKMm6ofwiQC89Y9HXtJguwq600o7oDMie",
    /* HQS - BẢNG TỶ GIÁ HÀNG TUẦN: hàng "USDT/VND · CO Rate" dùng để quy giá nhập hàng ra VNĐ */
    fxw: "2PACX-1vRBzYH7dMHHBU1PhVf368oCNlLhKhGFclc4VuH9nucqShlrk5fxbYtUUBUUAbYXzm7c3nXO6P7Yb9vQ",
    /* UPDATE GAME TOPUP LOGIN — lịch update (bot "upd" và PVH17 mục 3) */
    upd: "2PACX-1vRYl694JJAvEPsY8uNOXxsLh626QgOQvJGB7SPNwza5qA6Bg0aCb8zUYEEii_OxfO4eydGWaYz0thbX",
    /* PVH17 · Topup login — mỗi ví một file riêng */
    tp_steam: "2PACX-1vS5qz5JikgaL2nCpmln9LkcgSlvwDswXFbIb4y8iLem5NYusVqxJtx1rkz3yy6gpspfW8X2aeI-1hVL",
    tp_gopay: "2PACX-1vRomqAFm8lMvTv01E-7k6ClJfzvNIexg_BWU0wKkIqRw4xC3oLXzJFfexXjus30sEdcacqKHOl-8H98",
    tp_genshin: "2PACX-1vQG1EflqxcfdlkW5YfF8GU6dy0I_u0a-ZSqjk6JmLe-HH_CxgbZlNPTYuDxd1sEjg4y2xL91p-PAZU-"
  };
  const ALLOW = {
    def: new Set([
      "460836856","1758921427","163849763","562469906","61864847",
      "1043029815","1868031300","793401472","1289659560","1711960798",
      "153250085","386815906","182113446","1267159006","564846337","1785292172",
      "14100067"   /* Nhập chi tiết (nguồn mới cho PVH15 · Báo cáo tuần) */
    ]),
    ton: new Set(["0"]),
    sla: new Set(["1982526665","511745866","1496740945","287243650","423402286"]),
    kho: new Set(["1926394974","502344740"]),   /* "Tổng tồn HQ": gid cũ + gid hiện tại */
    gc13: new Set(["505929777","1216897209"]),
    glx: new Set(["1473618411"]),
    glx2: new Set(["511652200"]),
    fxw: new Set(["1739295342"]),
    upd: new Set(["1870309430","1695083394"]),
    tp_steam: new Set(["1811720206"]),
    tp_gopay: new Set(["1811720206"]),
    tp_genshin: new Set(["1620592319"])
  };
  const f = String((req.query && req.query.f) || "def");
  const gid = String((req.query && req.query.gid) || "");
  if (!FILES[f] || !ALLOW[f] || !ALLOW[f].has(gid)) { res.status(400).send("nguon khong hop le: " + f + "/" + gid); return; }
  // Google phục vụ link publish qua CDN nên hay trả lại bản chụp cũ → thêm tham số rác đổi
  // theo phút để luôn lấy bản mới nhất (bộ đệm của chính trang vẫn giữ ở Cache-Control bên dưới)
  const mk = (key, moi) => "https://docs.google.com/spreadsheets/d/e/" + key +
              "/pub?gid=" + gid + "&single=true&output=csv" + (moi ? "&_=" + Math.floor(Date.now() / 60000) : "");
  const bad = t => !t || t.trimStart().slice(0, 200).toLowerCase().startsWith("<") || t.length < 40;
  const lay = async (key, moi) => {
    try {
      const r = await fetch(mk(key, moi), { redirect: "follow", cache: "no-store",
        headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" } });
      return await r.text();
    } catch (e) { return ""; }
  };
  try {
    let text = await lay(FILES[f], 1);
    if (bad(text)) text = await lay(FILES[f], 0);   // Google không chịu tham số lạ → link trơn
    // file "def" mới có thể chưa chứa tab cũ — rơi về file cũ để trang không bị trống
    if (f === "def" && bad(text)) {
      const t2 = await lay(FILES.def_old, 0); if (!bad(t2)) text = t2;
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=120");
    res.status(200).send(text);
  } catch (e) {
    res.status(502).send("Loi doc Google Sheet: " + (e && e.message ? e.message : e));
  }
};
