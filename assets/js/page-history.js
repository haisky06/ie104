/** @file Lưu trạng thái giao diện và vị trí cuộn trong từng mục lịch sử trình duyệt. */

/**
 * Tạo bộ lưu trạng thái cho một trang. Trang gọi restore() sau khi dựng xong nội dung động.
 * @param {string} key Khóa trạng thái dành riêng cho trang.
 * @param {() => object} readState Hàm đọc trạng thái giao diện hiện tại.
 * @returns {{state: object|undefined, save: () => void, restore: () => void}} Trạng thái ban đầu và bộ điều khiển.
 */
export function createPageHistory(key, readState) {
  const entry = history.state?.ie104?.[key];
  let ready = false;
  let scrollTimer = 0;
  let restorationFrame = 0;

  // Cuộn chỉ sau khi nội dung động đã có đủ chiều cao để khôi phục tọa độ.
  history.scrollRestoration = "manual";

  /** Ghi lại trạng thái hiện tại, kể cả vị trí cuộn bằng chuột hoặc bàn phím. @returns {void} */
  function save() {
    if (!ready) return;
    const current = history.state;
    history.replaceState({
      ...current,
      ie104: {
        ...current?.ie104,
        [key]: { state: readState(), x: window.scrollX, y: window.scrollY },
      },
    }, "");
  }

  /** Gom các sự kiện cuộn liên tiếp để tránh ghi liên tục vào lịch sử. @returns {void} */
  function scheduleSave() {
    if (!ready || scrollTimer) return;
    scrollTimer = window.setTimeout(() => {
      scrollTimer = 0;
      save();
    }, 200);
  }

  /**
   * Khôi phục vị trí cuộn khi nội dung đã được dựng và trình duyệt đã tính bố cục.
   * @param {{x: number, y: number}|undefined} previous Mục đã lưu của trang.
   * @returns {void}
   */
  function restoreScroll(previous) {
    if (!previous) {
      ready = true;
      return;
    }
    ready = false;
    cancelAnimationFrame(restorationFrame);
    restorationFrame = requestAnimationFrame(() => {
      restorationFrame = requestAnimationFrame(() => {
        window.scrollTo({ left: previous.x, top: previous.y, behavior: "instant" });
        ready = true;
      });
    });
  }

  /** Hoàn tất khởi tạo và khôi phục tọa độ của mục lịch sử hiện tại. @returns {void} */
  function restore() {
    restoreScroll(entry);
  }

  /** Lưu lần cuối trước khi trang rời khỏi màn hình hoặc đi vào BFCache. @returns {void} */
  function leavePage() {
    clearTimeout(scrollTimer);
    scrollTimer = 0;
    save();
  }

  /**
   * Khi BFCache trả lại DOM còn nguyên, áp dụng lại vị trí cuộn đã lưu.
   * @param {PageTransitionEvent} event Sự kiện hiển thị trang.
   * @returns {void}
   */
  function showPage(event) {
    if (event.persisted) restoreScroll(history.state?.ie104?.[key]);
  }

  window.addEventListener("scroll", scheduleSave, { passive: true });
  window.addEventListener("pagehide", leavePage);
  window.addEventListener("pageshow", showPage);
  return { state: entry?.state, save, restore };
}
