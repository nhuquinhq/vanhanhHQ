// Vercel Serverless Function (CommonJS) — ĐẦU NHẬN tin nhắn Telegram (webhook)
// Kế toán tag bot trong box rồi hỏi tên NCC → bot trả lời số tiền nên nạp,
// căn cứ MỨC TIÊU BÌNH QUÂN 3 NGÀY GẦN NHẤT trên tab "Data Chi tiết".
//
// Quy tắc nạp (đổi ở NGAY_DU bên dưới):
//   tiêu < 1.000/ngày  → nạp cho 3 ngày (OG, Galaxylink, RBX…)
//   1.000 – 2.000/ngày → nạp cho 2 ngày
//   > 2.000/ngày       → nạp cho 1 ngày, tức nạp hàng ngày (giftcard BSV…)
//
// Bật webhook: gọi /api/tele?hook=set&key=<TELE_SECRET> (xem thêm ?hook=info · ?hook=del)
const tele = require("./tele.js");

const fmt = n => Math.round(n).toLocaleString("vi-VN");
const fu = n => n ? n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) : "0";
const stripD = s => { try { return ("" + s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); } catch (e) { return ("" + s).toLowerCase(); } };

/* số ngày nên nạp trước theo mức tiêu bình quân (tính bằng USDT, nguồn VNĐ quy ra để so) */
function ngayDu(bqUSDT) {
  if (bqUSDT < 1000) return { ngay: 3, muc: "thấp (dưới 1.000/ngày)" };
  if (bqUSDT < 2000) return { ngay: 2, muc: "vừa (1.000–2.000/ngày)" };
  return { ngay: 1, muc: "cao (trên 2.000/ngày) — nên nạp hàng ngày" };
}
/* làm tròn LÊN cho số tiền đề xuất: USDT lên bội số 100, VNĐ lên bội số 1 triệu */
const tronLen = (n, b) => Math.ceil(n / b) * b;

/* tên gọi tắt kế toán hay dùng → tên cột trên sheet (so khớp sau khi bỏ dấu, bỏ khoảng trắng) */
const nen = s => stripD(s).replace(/[^a-z0-9]/g, "");
const BIET_DANH = {
  "seagm": "seagmapi", "seagmapi": "seagmapi",
  "bep": "bepbsv", "bepbsv": "bepbsv", "conggame": "bepbsv",
  "trc": "trcbsv", "trcbsv": "trcbsv",
  "gc": "gcthucong", "gcthucong": "gcthucong", "thucong": "gcthucong",
  "galaxy": "galaxylink", "glx": "galaxylink",
  "sc": "supercell",
  /* nguồn Razer/Fazer card trên sheet ghi tắt là "FZR" — gọi kiểu nào cũng ra */
  "fzr": "fzr", "fazer": "fzr", "fazercard": "fzr", "fazecard": "fzr",
  "razer": "fzr", "razercard": "fzr", "razergold": "fzr", "rz": "fzr", "rzcard": "fzr",
  "oggaming": "og", "ogg": "og"
};
/* từ quá chung, đứng một mình thì KHÔNG được dùng để dò: "card" nằm trong "Giftcard"
   nên "/nap razer card" từng trả về số của Giftcard — sai nguồn, sai tiền nạp. */
const TU_CHUNG = ["card", "gold", "data", "ncc", "vi", "san"];
/* trả về DANH SÁCH nguồn khớp — "bsv" khớp cả BEP - BSV và TRC - BSV nên phải trả nhiều */
function timNguon(P, chu) {
  const t = nen(chu);
  if (!t) return [];
  const ten = s => nen(s.name).replace(/^data/, "");
  const hit = P.src.filter(s => t === ten(s) || t.indexOf(ten(s)) > -1);
  if (hit.length) return hit;
  const tu = stripD(chu).replace(/[^a-z0-9]/g, " ").split(/\s+/).filter(Boolean);
  const do1 = w => P.src.filter(s => ten(s) === w || ten(s).indexOf(w) > -1 || w.indexOf(ten(s)) > -1);
  /* GHÉP TỪ TRƯỚC: "bep bsv" · "razer card" · "galaxy link" phải thắng từ đơn,
     nếu không "card" trong "razer card" sẽ dính sang Giftcard */
  for (let i = 0; i + 1 < tu.length; i++) {
    const gh = tu[i] + tu[i + 1];
    for (const w of [BIET_DANH[gh], gh]) { if (!w) continue; const m = do1(w); if (m.length) return m; }
  }
  /* rồi mới tới từng từ một — bỏ qua các từ quá chung */
  for (const w0 of tu) {
    if (TU_CHUNG.indexOf(w0) > -1) continue;
    for (const w of [BIET_DANH[w0], w0]) { if (!w) continue; const m = do1(w); if (m.length) return m; }
  }
  return [];
}

/* n ngày gần nhất CÓ SỐ trên tab (ngày trống chưa nhập liệu thì không tính) */
function mayNgay(P, n) {
  const tong = k => P.src.reduce((a, s) => a + (s.daily[k] || 0), 0);
  return P.days.filter(k => tong(k) > 0).slice(-n);
}
const baNgay = P => mayNgay(P, 3);
const nhan = k => k.slice(3) + "/" + k.slice(0, 2);
const tenNg = n => n.replace(/^data\s+/i, "");

/* NCC nhập bằng USDT · IDR (ALG, DON) · VNĐ — giữ nguyên tệ của NCC khi trả lời,
   chỉ quy về USDT ở bước xếp mức tiêu để dùng chung một thước đo. */
const DV = { USDT: " USDT", IDR: " IDR" };
const dvTien = t => DV[t] || " đ";
const soTien = (t, v) => t === "USDT" ? fu(v) : fmt(v);
/* bình quân quy ra USDT: IDR → VNĐ → USDT */
const quyUSDT = (t, v, rate, rIdr, k) => t === "USDT" ? v : v * (t === "IDR" ? rIdr(k) : 1) / rate(k);

function traLoiMot(P, rate, rIdr, s, ks0) {
  const tien = s.tien || (s.usd ? "USDT" : "VNĐ"), usd = tien === "USDT";
  let ks = ks0, ghiChu = "";
  /* NCC mua theo đợt (Galaxylink, Razer…) có thể 3 ngày liền không phát sinh —
     lúc đó lấy bình quân 7 ngày để con số còn dùng được, và nói rõ là đã nới ra 7 ngày */
  if (!ks.reduce((a, k) => a + (s.daily[k] || 0), 0)) {
    const k7 = mayNgay(P, 7);
    if (k7.reduce((a, k) => a + (s.daily[k] || 0), 0)) { ks = k7; ghiChu = "ℹ️ 3 ngày gần nhất không phát sinh nên lấy bình quân 7 ngày."; }
  }
  const so = ks.map(k => s.daily[k] || 0);
  const bq = so.reduce((a, b) => a + b, 0) / (ks.length || 1);
  const bqUSDT = quyUSDT(tien, bq, rate, rIdr, ks[ks.length - 1] || "");
  const R = ngayDu(bqUSDT);
  const can = tronLen(bq * R.ngay, usd ? 100 : 1e6);
  const dv = dvTien(tien);
  const mm = (ks[ks.length - 1] || "").slice(0, 2);
  const thang = P.days.filter(k => k.slice(0, 2) === mm).reduce((a, k) => a + (s.daily[k] || 0), 0);
  /* mỗi ngày một dòng cho dễ đọc trên điện thoại */
  const L = ["💰 <b>Nạp NCC — " + tenNg(s.name) + "</b>", ""];
  L.push("🗓 " + ks.length + " ngày gần nhất:");
  ks.forEach((k, i) => L.push(nhan(k) + "  " + soTien(tien, so[i])));
  L.push("");
  L.push("📊 Bình quân: <b>" + soTien(tien, bq) + dv + "/ngày</b> · mức tiêu " + R.muc);
  /* so với bình quân THÁNG TRƯỚC (tính trên các ngày tháng đó có số) để thấy xu hướng */
  const pad2 = x => String(x).padStart(2, "0");
  const coSo = k => P.src.reduce((a, x) => a + (x.daily[k] || 0), 0) > 0;
  const kTr = P.days.filter(k => k.slice(0, 2) === pad2(+mm - 1) && coSo(k));
  if (kTr.length) {
    const bqTr = kTr.reduce((a, k) => a + (s.daily[k] || 0), 0) / kTr.length;
    const xu = !bqTr ? "" : (bq >= bqTr ? " (↑ " : " (↓ ") + (Math.abs(bq - bqTr) / bqTr * 100).toFixed(1).replace(".", ",") + "%)";
    L.push("🆚 Bình quân tháng " + (+mm - 1) + ": " + soTien(tien, bqTr) + dv + "/ngày" + xu);
  }
  L.push("👉 <b>Đề xuất nạp: " + fmt(can) + dv + "</b> (đủ dùng ~" + R.ngay + " ngày)");
  L.push("📈 Đã nhập tháng " + (+mm) + ": " + soTien(tien, thang) + dv);
  if (ghiChu) L.push(ghiChu);
  if (!bq) L.push("⚠️ 7 ngày gần nhất chưa phát sinh đơn nào — chưa có căn cứ để tính, chị kiểm tra lại tên NCC giúp em.");
  return L.join("\n");
}

function traLoiTatCa(P, rate, rIdr, ks, loc) {
  const src = loc && loc.length ? loc : P.src;
  const L = ["💰 <b>Gợi ý nạp theo NCC</b> — bình quân " + ks.length + " ngày gần nhất (" + ks.map(nhan).join(" · ") + ")"];
  const ds = src.map(s => {
    const bq = ks.reduce((a, k) => a + (s.daily[k] || 0), 0) / (ks.length || 1);
    const tien = s.tien || (s.usd ? "USDT" : "VNĐ");
    const bqUSDT = quyUSDT(tien, bq, rate, rIdr, ks[ks.length - 1] || "");
    const R = ngayDu(bqUSDT);
    const can = tronLen(bq * R.ngay, tien === "USDT" ? 100 : 1e6);
    return { n: tenNg(s.name), tien: tien, bq: bq, bqUSDT: bqUSDT, ngay: R.ngay, can: can };
  }).filter(x => x.bq > 0).sort((a, b) => b.bqUSDT - a.bqUSDT);
  if (!ds.length) return "Chưa có số nhập nào trong 3 ngày gần nhất.";
  ds.forEach(x => L.push(" • <b>" + x.n + "</b>: tiêu " + soTien(x.tien, x.bq) + dvTien(x.tien) +
    "/ngày → nạp <b>" + fmt(x.can) + dvTien(x.tien) + "</b> (~" + x.ngay + " ngày)"));
  L.push("", "<i>Quy tắc: dưới 1.000/ngày nạp 3 ngày · 1.000–2.000 nạp 2 ngày · trên 2.000 nạp hàng ngày.</i>");
  L.push("<i>Hỏi riêng một NCC: “/nap seagm” · “/nap bepbsv” · “/nap trc bsv” · “/nap galaxy” · “/nap og”.</i>");
  return L.join("\n");
}

module.exports = async (req, res) => {
  const SECRET = (process.env.TELE_SECRET || "").trim();
  const q = req.query || {};
  const hdr = req.headers["x-telegram-bot-api-secret-token"] || "";
  if (SECRET && hdr !== SECRET && q.k !== SECRET) { res.status(401).json({ error: "unauthorized" }); return; }

  let up = req.body;
  if (!up || typeof up !== "object") {           /* phòng khi Vercel không tự đọc JSON */
    try { up = JSON.parse(await new Promise(r => { let b = ""; req.on("data", c => b += c); req.on("end", () => r(b || "{}")); })); }
    catch (e) { up = {}; }
  }
  const msg = up.message || up.edited_message;
  const text = msg && (msg.text || msg.caption);
  if (!msg || !text) { res.status(200).json({ ok: true, bo_qua: "khong_phai_tin_chu" }); return; }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const api = (m, b) => fetch("https://api.telegram.org/bot" + token + "/" + m, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b)
  }).then(x => x.json()).catch(e => ({ ok: false, description: "" + e }));

  /* chỉ trả lời trong các box đã khai (box bắn báo cáo + TELE_BOT_CHATS nếu có) */
  const dsBox = ((process.env.TELE_BOT_CHATS || "") + "," + (tele.BOX_MAC_DINH && tele.BOX_MAC_DINH.nhap || "") + "," +
                 (process.env.TELEGRAM_TARGETS || "") + "," + (process.env.TELEGRAM_CHAT_ID || "") + "," + (process.env.TELEGRAM_CHAT_ID_2 || ""))
    .split(/[,;\s]+/).filter(Boolean).map(x => x.split(":")[0]);
  const chat = "" + (msg.chat && msg.chat.id);
  if (dsBox.length && dsBox.indexOf(chat) < 0) { res.status(200).json({ ok: true, bo_qua: "box_khong_trong_danh_sach", chat: chat }); return; }

  /* có gọi bot không: /nap… hoặc @tên_bot hoặc trả lời chính tin của bot */
  let me = "";
  try { const g = await api("getMe", {}); me = (g && g.result && g.result.username) ? g.result.username.toLowerCase() : ""; } catch (e) {}
  const low = text.toLowerCase();
  const goiBot = /^\/nap/i.test(text.trim()) || (me && low.indexOf("@" + me) > -1) ||
                 !!(msg.reply_to_message && msg.reply_to_message.from && msg.reply_to_message.from.is_bot);
  if (!goiBot) { res.status(200).json({ ok: true, bo_qua: "khong_goi_bot" }); return; }

  const D = await tele.docNhap();
  const tra = t => api("sendMessage", Object.assign({
    chat_id: msg.chat.id, text: t, parse_mode: "HTML", disable_web_page_preview: true,
    reply_to_message_id: msg.message_id
  }, msg.message_thread_id ? { message_thread_id: msg.message_thread_id } : {}));

  if (!D.P) { await tra("Chưa đọc được tab “Data Chi tiết” nên chưa tính được. Kiểm tra lại link Đăng lên web giúp em."); res.status(200).json({ ok: true, loi: "khong_doc_duoc" }); return; }

  const ks = baNgay(D.P);
  if (!ks.length) { await tra("Tab “Data Chi tiết” chưa có số của 3 ngày gần nhất."); res.status(200).json({ ok: true, loi: "chua_co_so" }); return; }

  /* bỏ phần gọi bot ra khỏi câu hỏi rồi tìm tên NCC trong phần còn lại */
  const hoi = text.replace(/^\/nap(@\S+)?/i, " ").replace(new RegExp("@" + (me || "x"), "ig"), " ")
    .replace(/\b(nap|nạp|tien|tiền|bao nhieu|bao nhiêu|ncc|cho|can|cần)\b/gi, " ").trim();
  const ds = timNguon(D.P, hoi);
  /* đúng một NCC → trả lời chi tiết · nhiều NCC (vd hỏi "bsv") → liệt kê gọn từng NCC */
  const loi = ds.length === 1 ? traLoiMot(D.P, D.rate, D.rateIdr, ds[0], ks) : traLoiTatCa(D.P, D.rate, D.rateIdr, ks, ds);
  const j = await tra(loi + (D.coTyGia ? "" : "\n<i>⚠ chưa đọc được bảng tỷ giá tuần, số quy đổi đang tạm tính</i>"));
  res.status(200).json({ ok: !!(j && j.ok), ncc: ds.map(x => x.name), ngay: ks });
};
