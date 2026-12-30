export function attachInventoryUX({ api, mode }) {
  let mediaPromise = null, identity = "";
  const loaded = /* @__PURE__ */ new WeakSet();
  async function load(img) {
    if (loaded.has(img)) return;
    loaded.add(img);
    if (mode() !== "live" || !(globalThis.StorvexCan?.("files", "read") ?? false)) return;
    const user = globalThis.StorvexIdentity?.user?.id || "";
    if (user !== identity) {
      identity = user;
      mediaPromise = null;
    }
    try {
      mediaPromise = mediaPromise || api("execute", { command: "storage.list", data: {}, requestId: crypto.randomUUID() });
      const result = await mediaPromise, rows = result.media.filter((m2) => m2.kind === "product" && m2.ownerId === img.dataset.productThumb && !m2.deleted && m2.mime.startsWith("image/")), m = rows.find((x) => x.primary) || rows[0];
      if (!m) return;
      const file = await api("execute", { command: "storage.file", data: { id: m.id }, requestId: crypto.randomUUID() });
      if (img.isConnected && identity === user) img.src = "data:" + file.mime + ";base64," + file.base64;
    } catch {
    }
  }
  const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
    for (const x of entries) if (x.isIntersecting) {
      observer.unobserve(x.target);
      load(x.target);
    }
  }) : null;
  function enhance() {
    if (!globalThis.document) return;
    for (const img of document.querySelectorAll("[data-product-thumb]")) {
      if (observer) observer.observe(img);
      else load(img);
    }
    for (const row of document.querySelectorAll(".table-wrap tbody tr")) {
      if (row.dataset.swipeReady) continue;
      row.dataset.swipeReady = "1";
      let x = 0, y = 0;
      row.addEventListener("touchstart", (ev) => {
        x = ev.touches[0]?.clientX || 0;
        y = ev.touches[0]?.clientY || 0;
      }, { passive: true });
      row.addEventListener("touchend", (ev) => {
        const t = ev.changedTouches[0];
        if (!t || Math.abs(t.clientY - y) > 40) return;
        if (Math.abs(t.clientX - x) > 90) {
          const detail = row.querySelector("[data-act^=view-product-],[data-act^=view-],[data-work=detail]");
          detail?.click();
        }
      }, { passive: true });
    }
  }
  new MutationObserver(enhance).observe(document.querySelector("#app"), { childList: true, subtree: true });
  enhance();
}
