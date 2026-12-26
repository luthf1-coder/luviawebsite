// ==========================================
// CEK STATUS LIVE ODYSEE (lewat server Cloudflare)
// Cara pakai: /api/odysee-status?channel=@namakanal:x
// ==========================================
export async function onRequestGet(context) {
    const url = new URL(context.request.url);
    const channel = (url.searchParams.get("channel") || "").trim();
    if (!/^(@[^\/\s?#]{1,80}|[a-f0-9]{40})$/i.test(channel)) {
        return kirim({ ok: false, pesan: "Isi channel salah. Contoh: @namakanal:a" }, 400);
    }
    try {
        // 1. Cari ID kanal
        let idKanal = channel;
        if (channel.startsWith("@")) {
            const alamat = "lbry://" + channel;
            const r = await sdk("resolve", { urls: [alamat] });
            idKanal = r && r[alamat] && r[alamat].claim_id;
            if (!idKanal) return kirim({ ok: false, pesan: "Kanal Odysee tidak ditemukan" }, 404);
        }

        // 2. Tanya status live
        const data = await cekLive(idKanal);
        if (!data) return kirim({ ok: false, pesan: "Server live Odysee tidak menjawab" }, 502);
        const klaim = data.ActiveClaim && data.ActiveClaim.ClaimID;
        if (!data.Live || !klaim) return kirim({ ok: true, live: false }, 200);

        // 3. Cari nama siaran untuk membuat alamat embed
        const c = await sdk("claim_search", { claim_ids: [klaim], page_size: 1, no_totals: true });
        const nama = c && c.items && c.items[0] && c.items[0].name;
        if (!nama) return kirim({ ok: false, pesan: "Data siaran tidak ditemukan" }, 502);

        return kirim({
            ok: true,
            live: true,
            viewers: data.ViewerCount || 0,
            mulai: data.Start || "",
            embed: "https://odysee.com/$/embed/" + encodeURIComponent(nama) + "/" + klaim + "?autoplay=true"
        }, 200);
    } catch (e) {
        return kirim({ ok: false, pesan: e.message }, 502);
    }
}

async function sdk(method, params) {
    const res = await fetch("https://api.na-backend.odysee.com/api/v1/proxy?m=" + method, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method: method, params: params, id: 1 })
    });
    if (!res.ok) throw new Error("Odysee menjawab " + res.status);
    const j = await res.json();
    return j.result;
}

async function cekLive(idKanal) {
    const alamat = "https://api.odysee.live/livestream/is_live";
    const cara = [
        () => fetch(alamat + "?channel_claim_id=" + idKanal),
        () => fetch(alamat, { method: "POST", body: new URLSearchParams({ channel_claim_id: idKanal }) })
    ];
    for (const coba of cara) {
        try {
            const res = await coba();
            if (!res.ok) continue;
            const j = await res.json();
            if (j && j.data) return j.data;
        } catch (e) { /* coba cara berikutnya */ }
    }
    return null;
}

function kirim(obj, status) {
    return new Response(JSON.stringify(obj), {
        status: status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": status === 200 ? "public, max-age=15" : "no-store"
        }
    });
}
