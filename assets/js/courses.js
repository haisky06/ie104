/** @file Tra cứu học phần UIT theo tầng kiến thức trên desktop và mobile. */
import { loadJson, loadResearch, flattenTopics, topicUrl, searchText, element } from "./data.js";
import { createPageHistory } from "./page-history.js";

const TIERS = [
  { id: "foundation", source: "Đại cương", label: "Nền tảng tiên quyết" },
  { id: "core-base", source: "Cơ sở ngành", label: "Kiến thức cơ sở" },
  { id: "specialization", source: "Chuyên ngành", label: "Kiến thức cốt lõi" },
];
const TIER_BY_SOURCE = new Map(TIERS.map((tier) => [tier.source, tier]));
const desktop = window.matchMedia("(min-width: 960px)");
const state = {
  courses: [], topicsByCode: new Map(), filtered: [],
  tier: "", major: "", courseType: "", query: "",
  openTiers: new Set(["foundation"]), selectedCode: "",
};

document.addEventListener("DOMContentLoaded", initCoursesPage);

/** Nạp dữ liệu, dựng danh mục và mở đúng học phần theo URL. @returns {Promise<void>} */
async function initCoursesPage() {
  const pageHistory = createPageHistory("courses", readCourseHistory);
  try {
    const [raw, research] = await Promise.all([
      loadJson("courses.json"),
      loadResearch().catch(() => null),
    ]);
    state.courses = raw.map(normalizeCourse).sort((a, b) => a.code.localeCompare(b.code, "vi"));
    if (research) state.topicsByCode = indexCourseTopics(flattenTopics(research));
    populateMajorOptions(state.courses);
    for (const tier of TIERS) {
      document.getElementById("course-tier").add(new Option(tier.label, tier.id));
    }
    const requestedCode = restoreUrlState();
    const saved = pageHistory.state;
    if (saved) restoreCourseHistory(saved);
    bindEvents();
    renderWorkspace(requestedCode, Boolean(saved));
    if (saved) {
      const details = document.querySelectorAll("#course-reader details");
      for (const index of saved.readerSections || []) {
        if (details[index]) details[index].open = true;
      }
      if (saved.descriptionExpanded) document.querySelector(".course-reader__more")?.click();
      for (const [tier, top] of Object.entries(saved.tierScroll || {})) {
        const list = document.getElementById("list-" + tier);
        if (list && Number.isFinite(top)) list.scrollTop = top;
      }
    } else if (requestedCode && requestedCode === state.selectedCode) {
      const button = document.getElementById("course-" + requestedCode);
      if (button && button.getBoundingClientRect().top >= window.innerHeight) {
        button.scrollIntoView({ block: "center" });
      }
    }
  } catch {
    document.getElementById("courses-status").hidden = false;
    document.getElementById("courses-status").textContent =
      "Không thể tải dữ liệu môn học. Hãy tải lại trang để thử lại.";
  } finally {
    pageHistory.restore();
  }
}

/** Lưu phần trạng thái danh mục nằm ngoài URL. @returns {object} Trạng thái khung đọc. */
function readCourseHistory() {
  const tierScroll = {};
  for (const tier of state.openTiers) {
    tierScroll[tier] = document.getElementById("list-" + tier)?.scrollTop || 0;
  }
  const readerSections = [];
  const sections = document.querySelectorAll("#course-reader details");
  for (let index = 0; index < sections.length; index++) {
    if (sections[index].open) readerSections.push(index);
  }
  return {
    openTiers: [...state.openTiers],
    selectedCode: state.selectedCode,
    filtersOpen: !document.getElementById("courses-filters").hidden,
    tierScroll,
    readerSections,
    descriptionExpanded: document.querySelector('.course-reader__more[aria-expanded="true"]') !== null,
  };
}

/** Khôi phục vùng đọc và các tầng đã mở. @param {object} saved Trạng thái đã lưu. @returns {void} */
function restoreCourseHistory(saved) {
  if (Array.isArray(saved.openTiers)) {
    state.openTiers = new Set(saved.openTiers.filter((id) => TIERS.some((tier) => tier.id === id)));
  }
  if (typeof saved.selectedCode === "string") state.selectedCode = saved.selectedCode;
  document.getElementById("courses-filters").hidden = !saved.filtersOpen;
  document.getElementById("courses-filter-toggle").setAttribute("aria-expanded", String(saved.filtersOpen));
}

/**
 * Lập chỉ mục các đề tài theo mã học phần được gợi ý trong cây kiến thức.
 * @param {object[]} entries Các cặp nhóm và đề tài.
 * @returns {Map<string, object[]>} Các đề tài theo mã học phần.
 */
function indexCourseTopics(entries) {
  const index = new Map();
  for (const entry of entries) {
    // Một môn có thể xuất hiện nhiều lần trong cùng một cây.
    for (const code of collectCourseCodes(entry.topic.keywords)) {
      if (!index.has(code)) index.set(code, []);
      index.get(code).push(entry);
    }
  }
  return index;
}

/**
 * Duyệt mọi cấp của cây để lấy mã môn học từ các nhãn gợi ý.
 * @param {object[]} [keywords=[]] Các mục kiến thức cần duyệt.
 * @returns {Set<string>} Tập mã môn xuất hiện trong cây.
 */
function collectCourseCodes(keywords = []) {
  const codes = new Set();
  const pending = [...keywords];
  while (pending.length) {
    const keyword = pending.pop();
    for (const subject of keyword.subjects || []) {
      // Nhãn trong roadmap có dạng “mã môn - tên môn”.
      codes.add(subject.trim().split(/\s+[-–—]\s+/, 1)[0].toUpperCase());
    }
    if (keyword.children) pending.push(...keyword.children);
  }
  return codes;
}

/**
 * Chuẩn hóa bản ghi môn học và ánh xạ sang tầng kiến thức tương ứng.
 * @param {object} item Bản ghi môn học từ courses.json.
 * @returns {object} Đối tượng môn học đã chuẩn hóa.
 */
function normalizeCourse(item) {
  const tier = TIER_BY_SOURCE.get(item?.knowledgeBlock) || TIERS[2];
  return {
    code: String(item?.code || "").trim(),
    name: String(item?.name || "").trim(),
    dept: String(item?.dept || "").trim(),
    courseType: String(item?.courseType || "").trim(),
    majors: Array.isArray(item?.majors) ? item.majors.filter(Boolean) : [],
    description:
      typeof item?.description === "string" && item.description.trim()
        ? item.description.trim()
        : "",
    tierId: tier.id,
  };
}

/**
 * Khôi phục trạng thái ?tier=&major=&type=&q=&code= từ URL nếu hợp lệ.
 * @returns {string|null} M? ???c y?u c?u ho?c null n?u kh?ng c? tham s? code.
 */
function restoreUrlState() {
  const params = new URLSearchParams(location.search);
  const tier = params.get("tier") || "";
  if (TIERS.some((t) => t.id === tier)) {
    state.tier = tier;
    document.getElementById("course-tier").value = tier;
  }

  const major = params.get("major") || "";
  const majorSelect = document.getElementById("course-major");
  if (major && majorSelect && [...majorSelect.options].some((o) => o.value === major)) {
    state.major = major;
    majorSelect.value = major;
  }

  const type = params.get("type") || "";
  const typeSelect = document.getElementById("course-type");
  if (type && typeSelect && [...typeSelect.options].some((o) => o.value === type)) {
    state.courseType = type;
    typeSelect.value = type;
  }

  const q = params.get("q") || "";
  if (q) {
    const search = document.getElementById("course-search");
    if (search) search.value = q;
    state.query = searchText(q);
  }

  const code = params.get("code");
  const requestedCode = code === null ? null : code.trim().toUpperCase();
  state.selectedCode = requestedCode || "";
  return requestedCode;
}

/**
 * Đồng bộ trạng thái lọc và môn đang chọn lên URL bằng history.replaceState.
 * @returns {void}
 */
function syncUrl() {
  const params = new URLSearchParams();
  if (state.tier) params.set("tier", state.tier);
  if (state.major) params.set("major", state.major);
  if (state.courseType) params.set("type", state.courseType);
  const rawQ = document.getElementById("course-search")?.value.trim() || "";
  if (rawQ) params.set("q", rawQ);
  if (state.selectedCode) params.set("code", state.selectedCode);

  const search = params.toString() ? "?" + params.toString() : "";
  const target = location.pathname + search + location.hash;
  if (target !== location.pathname + location.search + location.hash) {
    history.replaceState(history.state, "", target);
  }
}

/**
 * Điền danh sách các ngành áp dụng duy nhất vào thẻ select lọc ngành.
 * @param {object[]} courses Danh sách môn học.
 * @returns {void}
 */
function populateMajorOptions(courses) {
  const select = document.getElementById("course-major");
  if (!select) return;
  const majors = [...new Set(courses.flatMap((c) => c.majors))].sort((a, b) =>
    a.localeCompare(b, "vi"),
  );
  for (const major of majors) {
    const opt = element("option", "", major);
    opt.value = major;
    select.append(opt);
  }
}

/** Gắn thao tác lọc, chọn nhóm, chọn môn và thay đổi kích thước màn hình. @returns {void} */
function bindEvents() {
  const toggle = document.getElementById("courses-filter-toggle");
  const panel = document.getElementById("courses-filters");
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.getElementById("course-search").addEventListener("input", (event) => {
    state.query = searchText(event.target.value);
    renderWorkspace();
  });
  for (const [id, key] of [["course-tier", "tier"], ["course-major", "major"], ["course-type", "courseType"]]) {
    document.getElementById(id).addEventListener("change", (event) => {
      state[key] = event.target.value;
      renderWorkspace();
    });
  }
  document.getElementById("courses-reset").addEventListener("click", resetFilters);
  const list = document.getElementById("courses-list");
  list.addEventListener("click", (event) => {
    const group = event.target.closest("button[data-tier]");
    const row = event.target.closest("button[data-code]");
    if (group) {
      const tierId = group.dataset.tier;
      if (state.openTiers.has(tierId)) {
        state.openTiers.delete(tierId);
        // Nếu môn đang đọc nằm trong tầng vừa đóng thì chọn môn đầu tiên của tầng khác đang mở (nếu có).
        const selectedCourse = state.filtered.find((course) => course.code === state.selectedCode);
        if (selectedCourse?.tierId === tierId) {
          const fallback = state.filtered.find((course) => state.openTiers.has(course.tierId));
          state.selectedCode = desktop.matches && fallback ? fallback.code : "";
        }
      } else {
        state.openTiers.add(tierId);
        if (desktop.matches && !state.selectedCode) {
          const first = state.filtered.find((course) => course.tierId === tierId);
          if (first) state.selectedCode = first.code;
        }
      }
    } else if (row) {
      const collapse = !desktop.matches && state.selectedCode === row.dataset.code;
      state.selectedCode = collapse ? "" : row.dataset.code;
    } else {
      return;
    }
    renderSelection();
    // Khi một nhóm dài đóng lại, giữ nút vừa nhấn trong tầm nhìn.
    const button = group || row;
    if (button.getBoundingClientRect().top < 0) button.scrollIntoView({ block: "start" });
    syncUrl();
  });
  list.addEventListener("keydown", navigateCourseRows);
  desktop.addEventListener("change", () => {
    // Khi sang desktop từ một nhóm chưa chọn môn, mở bài đọc đầu tiên của tầng đang mở.
    if (desktop.matches && state.openTiers.size && !state.selectedCode) {
      state.selectedCode = state.filtered.find((course) => state.openTiers.has(course.tierId))?.code || "";
      renderSelection();
      syncUrl();
      return;
    }
    // Nếu đang đọc, chỉ đổi vị trí để giữ trạng thái các mục đã mở.
    const rows = document.querySelectorAll(".course-list__item");
    for (const row of rows) updateRowState(row);
    placeReader();
  });
}

/** Dùng phím mũi tên hoặc Home/End trong danh sách môn của tầng đang mở.
 * @param {KeyboardEvent} event Sự kiện bàn phím. @returns {void} */
function navigateCourseRows(event) {
  const row = event.target.closest("button[data-code]");
  if (!row || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const rows = [...row.closest(".course-tier__list").querySelectorAll("button[data-code]")];
  const index = rows.indexOf(row);
  const position = {
    ArrowDown: Math.min(rows.length - 1, index + 1),
    ArrowUp: Math.max(0, index - 1), Home: 0, End: rows.length - 1,
  };
  event.preventDefault();
  const next = rows[position[event.key]];
  next.focus();
  if (desktop.matches) next.click();
}

/** Xóa toàn bộ điều kiện lọc và trở về nhóm nền tảng. @returns {void} */
function resetFilters() {
  for (const id of ["course-search", "course-tier", "course-major", "course-type"]) {
    document.getElementById(id).value = "";
  }
  Object.assign(state, {
    tier: "", major: "", courseType: "", query: "",
    openTiers: new Set(["foundation"]), selectedCode: "",
  });
  renderWorkspace();
  document.getElementById("course-search").focus();
}

/**
 * Kiểm tra môn học có thỏa bộ lọc hiện tại hay không.
 * @param {object} course Bản ghi môn học.
 * @returns {boolean}
 */
function matchesFilter(course) {
  if (state.tier && course.tierId !== state.tier) return false;
  if (state.major && !course.majors.includes(state.major)) return false;
  if (state.courseType && course.courseType !== state.courseType) return false;
  if (state.query) {
    const haystack = searchText(
      `${course.code} ${course.name} ${course.description} ${course.dept}`,
    );
    if (!haystack.includes(state.query)) return false;
  }
  return true;
}

/**
 * Lọc danh mục, tính số môn theo tầng và kiểm tra liên kết trực tiếp lúc tải trang.
 * @param {string|null} [requestedCode=null] Mã từ URL, kể cả chuỗi rỗng nếu tham số code bị bỏ trống.
 * @param {boolean} [restoring=false] Có giữ trạng thái vùng đọc đang đóng hay không.
 * @returns {void}
 */
function renderWorkspace(requestedCode = null, restoring = false) {
  state.filtered = state.courses.filter(matchesFilter);
  const groups = TIERS.map((tier) => ({
    tier, courses: state.filtered.filter((course) => course.tierId === tier.id),
  })).filter((group) => group.courses.length);
  // Khi mở liên kết trực tiếp, chỉ hiện đúng học phần được yêu cầu.
  const missingCode = requestedCode !== null && !state.courses.some((course) => course.code === requestedCode);
  const excludedCode = requestedCode !== null && !missingCode &&
    !state.filtered.some((course) => course.code === requestedCode);
  let selected = state.filtered.find((course) => course.code === state.selectedCode);
  if (missingCode || excludedCode) selected = undefined;
  else if (!selected && !restoring) {
    selected = groups.find((group) => state.openTiers.has(group.tier.id))?.courses[0] || groups[0]?.courses[0];
  }
  state.selectedCode = selected?.code || "";
  // Giữ các tầng người dùng đang mở còn có môn học, đồng thời luôn mở tầng chứa môn đang chọn.
  const validTierIds = new Set(groups.map((group) => group.tier.id));
  for (const id of [...state.openTiers]) {
    if (!validTierIds.has(id)) state.openTiers.delete(id);
  }
  if (selected?.tierId) state.openTiers.add(selected.tierId);
  // Trả bài đọc về cột riêng trước khi thay các dòng chứa nó trên điện thoại.
  document.getElementById("reader-column").append(document.getElementById("course-reader"));
  document.getElementById("courses-list").replaceChildren(
    ...groups.map(({ tier, courses }) => createTier(tier, courses)),
  );
  const count = [state.tier, state.major, state.courseType].filter(Boolean).length;
  const filterCount = document.getElementById("filter-count");
  filterCount.textContent = String(count);
  filterCount.hidden = count === 0;
  const hasFilter = Boolean(count || state.query);
  document.getElementById("courses-reset").hidden = !hasFilter;
  const status = document.getElementById("courses-status");
  if (missingCode || excludedCode) {
    status.hidden = false;
    status.textContent = missingCode
      ? "Không tìm thấy môn học theo mã trên đường dẫn."
      : "Môn học trên đường dẫn không khớp bộ lọc hiện tại.";
  } else if (!state.filtered.length) {
    status.hidden = false;
    status.textContent = hasFilter ? "Không có môn học nào khớp bộ lọc." : "Chưa có môn học.";
  } else if (hasFilter) {
    status.hidden = false;
    status.textContent = `${state.filtered.length} / ${state.courses.length} môn học`;
  } else {
    status.hidden = true;
    status.textContent = "";
  }
  renderSelection();
  if (!missingCode && !excludedCode) syncUrl();
}

/** Tạo tiêu đề đóng/mở và các dòng mã môn của một tầng kiến thức.
 * @param {object} tier Thông tin tầng. @param {object[]} courses Các môn phù hợp. @returns {HTMLElement} Nhóm môn. */
function createTier(tier, courses) {
  const section = element("section", "course-tier");
  section.dataset.tier = tier.id;
  const heading = element("h2");
  const toggle = element("button", "course-tier__toggle");
  toggle.type = "button";
  toggle.dataset.tier = tier.id;
  const list = element("ul", "course-tier__list");
  list.id = "list-" + tier.id;
  toggle.setAttribute("aria-controls", list.id);
  const svgNS = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(svgNS, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(svgNS, "use");
  use.setAttribute("href", "#icon-" + tier.id);
  icon.append(use);
  toggle.append(icon, element("span", "course-tier__name", tier.label),
    element("span", "course-tier__count", courses.length + " môn"));
  heading.append(toggle);
  for (const course of courses) {
    const item = element("li", "course-list__entry");
    const row = element("button", "course-list__item");
    row.type = "button";
    row.id = "course-" + course.code;
    row.dataset.code = course.code;
    row.setAttribute("aria-controls", "course-reader");
    row.append(element("span", "course-list__code", course.code), element("span", "course-list__name", course.name));
    item.append(row);
    list.append(item);
  }
  section.append(heading, list);
  return section;
}

/** Mở đúng tầng và đánh dấu môn đang đọc. @returns {void} */
function renderSelection() {
  for (const toggle of document.querySelectorAll(".course-tier__toggle")) {
    const expanded = state.openTiers.has(toggle.dataset.tier);
    toggle.setAttribute("aria-expanded", String(expanded));
    document.getElementById(toggle.getAttribute("aria-controls")).hidden = !expanded;
  }
  for (const row of document.querySelectorAll(".course-list__item")) updateRowState(row);
  const course = state.filtered.find((item) => item.code === state.selectedCode);
  const reader = document.getElementById("course-reader");
  reader.hidden = !course;
  reader.replaceChildren();
  if (course) renderCourseReader(reader, course);
  placeReader();
}

/** Đồng bộ trạng thái nút với kiểu điều khiển ở mỗi kích thước.
 * @param {HTMLButtonElement} row Nút môn học. @returns {void} */
function updateRowState(row) {
  const selected = row.dataset.code === state.selectedCode;
  row.removeAttribute(desktop.matches ? "aria-expanded" : "aria-pressed");
  row.setAttribute(desktop.matches ? "aria-pressed" : "aria-expanded", String(selected));
}

/** Đặt bài đọc sau dòng môn trên mobile hoặc trong cột cố định bên cạnh trên desktop. @returns {void} */
function placeReader() {
  const reader = document.getElementById("course-reader");
  const row = document.getElementById("course-" + state.selectedCode);
  const parent = desktop.matches || !row ? document.getElementById("reader-column") : row.parentElement;
  if (reader.parentElement !== parent) parent.append(reader);
  if (desktop.matches && row) {
    // Chỉ cuộn danh sách bên trái, kể cả khi truy cập URL có sẵn mã môn.
    const list = row.closest(".course-tier__list");
    const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0) list.scrollTop += offset;
    else if (offset + row.offsetHeight > list.clientHeight) list.scrollTop += offset + row.offsetHeight - list.clientHeight;
  }
}

/** Hiển thị mô tả, thông tin học phần và liên kết đề tài của môn đang chọn.
 * @param {HTMLElement} reader Khung đọc. @param {object} course Học phần. @returns {void} */
function renderCourseReader(reader, course) {
  const header = element("header", "course-reader__header");
  if (course.courseType) header.append(element("span", "course-reader__type", course.courseType));
  header.append(element("h2", "course-reader__title", course.name));
  const label = element("h3", "course-reader__label", "Mô tả học phần");
  reader.append(header, label);
  const description = course.description || "Môn học này hiện chưa có mô tả chi tiết trong dữ liệu.";
  const paragraph = element("p", "course-reader__desc", description);
  paragraph.id = "course-description";
  reader.append(paragraph);
  // Trích đoạn chỉ phục vụ đọc nhanh; luôn cho phép xem nguyên văn.
  if (description.length > 225) {
    const excerpt = description.slice(0, 218).replace(/\s+\S*$/, "").trimEnd() + "…";
    paragraph.textContent = excerpt;
    const more = element("button", "course-reader__more", "Đọc tiếp mô tả");
    more.type = "button";
    more.setAttribute("aria-expanded", "false");
    more.setAttribute("aria-controls", paragraph.id);
    more.addEventListener("click", () => {
      const expand = more.getAttribute("aria-expanded") !== "true";
      more.setAttribute("aria-expanded", String(expand));
      more.textContent = expand ? "Thu gọn mô tả" : "Đọc tiếp mô tả";
      paragraph.textContent = expand ? description : excerpt;
    });
    reader.append(more);
  }
  const related = state.topicsByCode.get(course.code);
  if (related?.length) reader.append(createRelatedTopics(related));
  const info = element("details", "course-reader__details");
  info.append(element("summary", "", "Thông tin học phần"));
  const facts = element("dl", "course-reader__facts");
  for (const [name, value] of [
    ["Mã môn", course.code], ["Loại môn", course.courseType], ["Đơn vị phụ trách", course.dept],
    ["Ngành áp dụng", course.majors.join(", ")],
  ]) {
    if (value) facts.append(element("dt", "", name), element("dd", "", value));
  }
  info.append(facts);
  reader.append(info);
}

/** Liệt kê mỗi đề tài sử dụng môn hiện tại một lần, sắp xếp theo bảng chữ cái tiếng Việt.
 * @param {object[]} entries Các cặp nhóm và đề tài. @returns {HTMLDetailsElement} Danh sách liên kết. */
function createRelatedTopics(entries) {
  const section = element("details", "course-reader__details course-reader__details--topics");
  const list = element("ul", "course-reader__topics");
  const sortedEntries = [...entries].sort((a, b) =>
    a.topic.name.localeCompare(b.topic.name, "vi"),
  );
  for (const { group, topic } of sortedEntries) {
    const link = element("a", "course-reader__topic-link");
    link.href = topicUrl(group, topic);
    // Đưa tên dịch nhiều từ xuống dòng phụ; giữ viết tắt như (LLM) trong tiêu đề.
    const translation = topic.name.match(/\s+\(([A-Za-z][A-Za-z0-9 -]*\s[A-Za-z0-9 -]+)\)$/);
    const title = translation ? topic.name.slice(0, translation.index) : topic.name;
    const text = element("span", "course-reader__topic-title", title);
    if (translation) {
      text.append(" ", element("span", "course-reader__topic-translation", "(" + translation[1] + ")"));
      link.setAttribute("aria-label", topic.name);
    }
    link.append(text);
    const item = element("li", "course-reader__topic-item");
    item.append(link);
    list.append(item);
  }
  section.append(element("summary", "", `Đề tài liên quan (${sortedEntries.length})`), list);
  return section;
}
