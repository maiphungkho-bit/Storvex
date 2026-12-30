(() => {
  const original = globalThis.fetch.bind(globalThis);
  let csrf = "";
  globalThis.fetch = async function(input, options = {}) {
    const url = new URL(typeof input === "string" ? input : input.url, location.href), local = url.origin === location.origin && url.pathname === "/api/index";
    if (local && options.method === "POST") options = { ...options, headers: { ...options.headers, ...csrf ? { "X-Storvex-CSRF": csrf } : {} } };
    let response = await original(input, options);
    if (local) {
      let data;
      try {
        data = await response.clone().json();
      } catch {
        return response;
      }
      if (data.csrf) csrf = data.csrf;
      if (data.user) {
        globalThis.StorvexIdentity = data;
        globalThis.dispatchEvent(new CustomEvent("storvex-identity", { detail: data }));
      }
      if (data.stateTransfer && data.ok) {
        const transfer = data.stateTransfer, parts = new Array(transfer.count);
        try {
          for (let base = 0; base < transfer.count; base += 4) {
            await Promise.all(Array.from({ length: Math.min(4, transfer.count - base) }, async (_, n) => {
              const index = base + n, r = await globalThis.fetch("/api/index?action=execute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: "state.part", data: { id: transfer.id, index }, requestId: crypto.randomUUID() }) }), part = await r.json();
              if (!r.ok || !part.ok || part.index !== index || part.count !== transfer.count) throw Error(part.error || "Thiếu phần dữ liệu");
              parts[index] = part.text;
            }));
          }
          const raw = parts.join("");
          if (raw.length !== transfer.length) throw Error("Độ dài dữ liệu không khớp");
          if (crypto.subtle) {
            const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)), hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
            if (hash !== transfer.hash) throw Error("Checksum dữ liệu không khớp");
          }
          data.data = JSON.parse(raw);
          delete data.stateTransfer;
          response = new Response(JSON.stringify(data), { status: response.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        } catch (error) {
          return new Response(JSON.stringify({ ok: false, error: "Dữ liệu chưa tải đủ: " + error.message + ". Thử lại cùng mã yêu cầu." }), { status: 502, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
      }
      if (url.searchParams.get("action") === "logout" && data.ok) {
        csrf = "";
        globalThis.StorvexIdentity = null;
      }
    }
    return response;
  };
})();
