/** @file Hợp đồng dữ liệu và URL dùng chung cho tất cả các trang. */
const projectRoot = new URL("../../", import.meta.url);
const cache = new Map();
/** Bảng ánh xạ ổn định mã nhóm -> sắc độ hiển thị ("1".."6") trong phiên tải dữ liệu. */
const groupToneMap = new Map();
/** Bảng sắc độ mặc định nhằm giữ màu quen thuộc cho 3 nhóm phổ biến nếu xuất hiện trong JSON. */
const defaultGroupTones = { sec: "1", data: "2", nlp: "3" };

/** Chuẩn hóa email. @param {string} value Email đầu vào. @returns {string} Email dùng đối chiếu. */
export function normalizeEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  // Giữ tương thích URL trước khi sửa lỗi chính tả trong dữ liệu.
  return email === "hunglkt@uit.edu.vn" ? "hunglk@uit.edu.vn" : email;
}
/** Chuẩn hóa tiếng Việt để tìm kiếm. @param {string} value Văn bản. @returns {string} Chuỗi không dấu, chữ thường. */
export function searchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}
/** Tải và cache JSON trong phiên trang. @param {string} file Tên file thuộc data/. @returns {Promise<object>} Dữ liệu JSON. */
export async function loadJson(file) {
  if (!cache.has(file)) {
    const request = fetch(new URL("data/" + file, projectRoot))
      .then(checkResponse)
      .catch(handleLoadFailure);
    cache.set(file, request);
  }
  return cache.get(file);
  /** Kiểm tra HTTP trước khi parse. @param {Response} response Phản hồi. @returns {Promise<object>} JSON đã parse. */

  function checkResponse(response) {
    if (!response.ok) throw new Error("Không tải được " + file);
    return response.json();
  }
  /** Cho phép thử lại khi request lỗi. @param {Error} error Lỗi tải. @returns {never} Ném lỗi cho UI xử lý. */

  function handleLoadFailure(error) {
    cache.delete(file);
    throw error;
  }
}

/**
 * Đăng ký bảng ánh xạ sắc độ ổn định ("1".."6") cho mọi nhóm nghiên cứu từ JSON.
 * @param {object[]} groups Danh sách nhóm nguồn trong dữ liệu nghiên cứu.
 * @returns {void}
 */
function registerGroupTones(groups) {
  groupToneMap.clear();
  for (let index = 0; index < groups.length; index++) {
    const entry = groups[index];
    const id = String(entry?.group?.id || "").trim();
    if (!id || groupToneMap.has(id)) continue;
    // Giữ màu quen thuộc cho sec/data/nlp; mọi mã nhóm khác gán tuần hoàn từ "1" đến "6".
    const tone = defaultGroupTones[id] || String((index % 6) + 1);
    groupToneMap.set(id, tone);
  }
}

/**
 * Tra cứu mã sắc độ hiển thị ("1".."6") nhất quán cho một mã nhóm nghiên cứu trên mọi trang.
 * @param {string} groupId Mã nhóm cần lấy sắc độ.
 * @param {number} [fallbackIndex=-1] Chỉ số dự phòng khi nhóm chưa có trong bảng đăng ký.
 * @returns {string} Chuỗi mã sắc độ từ "1" đến "6".
 */
export function resolveGroupTone(groupId, fallbackIndex = -1) {
  const id = String(groupId || "").trim();
  // 1. Ưu tiên ánh xạ đã đăng ký từ loadResearch() để đồng bộ cả 5 trang.
  if (id && groupToneMap.has(id)) return groupToneMap.get(id);
  // 2. Giữ tương thích sắc độ mặc định cho sec/data/nlp khi tra cứu độc lập.
  if (id && Object.hasOwn(defaultGroupTones, id)) return defaultGroupTones[id];
  // 3. Nếu có vị trí chỉ mục hợp lệ thì gán tuần hoàn 1..6.
  if (typeof fallbackIndex === "number" && Number.isFinite(fallbackIndex) && fallbackIndex >= 0) {
    return String((Math.floor(fallbackIndex) % 6) + 1);
  }
  // 4. Băm ổn định chuỗi ID về "1".."6" cho các mã nhóm tùy biến.
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return String((hash % 6) + 1);
}

/** Kiểm tra dữ liệu nghiên cứu tối thiểu. @returns {Promise<object>} Dữ liệu nghiên cứu. */
export async function loadResearch() {
  const data = await loadJson("research-data.json");
  if (!Array.isArray(data.groups) || data.groups.some(invalidGroup))
    throw new Error("Dữ liệu nghiên cứu không hợp lệ.");
  registerGroupTones(data.groups);
  return data;
  /** Kiểm tra group. @param {object} item Group nguồn. @returns {boolean} Có lỗi cấu trúc. */

  function invalidGroup(item) {
    return !item.group?.id || !item.group?.name || !Array.isArray(item.topics);
  }
}
/** Đọc danh bạ. @returns {Promise<object[]>} Giảng viên. */
export async function loadLecturers() {
  const data = await loadJson("lecturers.json");
  if (!Array.isArray(data.lecturers) || data.lecturers.some(invalidLecturer))
    throw new Error("Dữ liệu giảng viên không hợp lệ.");
  return data.lecturers;
  /** Kiểm tra khóa tối thiểu. @param {object} lecturer Giảng viên. @returns {boolean} Có lỗi cấu trúc. */

  function invalidLecturer(lecturer) {
    return !lecturer.name || !lecturer.email;
  }
}
/** Trải danh sách, giữ nguyên thứ tự nguồn. @param {object} data Dữ liệu nghiên cứu. @returns {object[]} Các cặp group/topic. */
export function flattenTopics(data) {
  const topics = [];
  // Giữ thứ tự nhóm/chủ đề và tham chiếu dữ liệu nguồn khi trải danh sách.
  for (let groupIndex = 0; groupIndex < data.groups.length; groupIndex++) {
    const entry = data.groups[groupIndex];
    for (let topicIndex = 0; topicIndex < entry.topics.length; topicIndex++) {
      topics.push({ group: entry.group, topic: entry.topics[topicIndex] });
    }
  }
  return topics;
}

/**
 * Tạo URL điều hướng tới trang Khám phá chủ đề, có thể lọc sẵn theo mã nhóm.
 * @param {string} [groupId=""] Mã nhóm cần lọc sẵn; rỗng để mở toàn bộ danh mục.
 * @returns {string} URL đầy đủ tương thích subpath.
 */
export function topicsGroupUrl(groupId = "") {
  const url = new URL("topics/index.html", projectRoot);
  const id = String(groupId || "").trim();
  // Chỉ thêm query ?group= khi có mã nhóm cụ thể.
  if (id) url.search = new URLSearchParams({ group: id });
  return url.href;
}

/**
 * Tính danh sách các trang hiển thị kèm dấu lược ("…") cho phân trang dài.
 * @param {number} currentPage Số trang hiện tại (tính từ 1).
 * @param {number} pageCount Tổng số trang.
 * @returns {Array<number|string>} Mảng tối đa 7 phần tử gồm số trang và "…".
 */
export function getVisiblePages(currentPage, pageCount) {
  const total = Math.floor(Number(pageCount));
  if (!Number.isFinite(total) || total < 1) return [];

  // Khi tổng số trang từ 7 trở xuống thì hiển thị đầy đủ tất cả số trang.
  if (total <= 7) {
    const pages = [];
    for (let page = 1; page <= total; page++) {
      pages.push(page);
    }
    return pages;
  }

  const page = Math.max(1, Math.min(Math.floor(Number(currentPage)) || 1, total));

  // Trang hiện tại gần đầu: giữ 5 trang đầu, dấu lược và trang cuối.
  if (page <= 4) {
    return [1, 2, 3, 4, 5, "…", total];
  }

  // Trang hiện tại gần cuối: giữ trang đầu, dấu lược và 5 trang cuối.
  if (page >= total - 3) {
    return [1, "…", total - 4, total - 3, total - 2, total - 1, total];
  }

  // Trang hiện tại ở giữa: giữ trang đầu, cuối và 3 trang lân cận.
  return [1, "…", page - 1, page, page + 1, "…", total];
}

/** Tạo link chủ đề dùng chung. @param {object} group Nhóm. @param {object} topic Chủ đề. @returns {string} URL tương thích subpath. */
export function topicUrl(group, topic) {
  const url = new URL("topics/detail/index.html", projectRoot);
  url.search = new URLSearchParams({
    group: group.id,
    topic: topic.name,
    email: normalizeEmail(topic.lecturer.email),
  });
  return url.href;
}
/** Tạo link hồ sơ. @param {string} email Email. @returns {string} URL hồ sơ. */
export function lecturerUrl(email) {
  const url = new URL("lecturers/detail/index.html", projectRoot);
  url.search = new URLSearchParams({ email: normalizeEmail(email) });
  return url.href;
}
/** Đọc định danh chủ đề trên URL. @param {string} search Query URL. @returns {object} Khóa đối chiếu. */
export function readTopicQuery(search = location.search) {
  const query = new URLSearchParams(search);
  return {
    group: query.get("group"),
    topic: query.get("topic"),
    email: normalizeEmail(query.get("email")),
  };
}
/** Tìm duy nhất một chủ đề; không có fallback. @param {object} data JSON nghiên cứu. @param {object} query Khóa URL. @returns {object|null} Cặp topic/group. */
export function findTopic(data, query) {
  if (!query.group || !query.topic || !query.email) return null;
  const matches = flattenTopics(data).filter(matchesQuery);
  return matches.length === 1 ? matches[0] : null;
  /** Đối chiếu đủ ba thành phần. @param {object} entry Chủ đề kèm nhóm. @returns {boolean} Khớp URL. */

  function matchesQuery(entry) {
    return (
      entry.group.id === query.group &&
      entry.topic.name === query.topic &&
      normalizeEmail(entry.topic.lecturer.email) === query.email
    );
  }
}
/** Tạo DOM an toàn, dữ liệu chỉ vào textContent. @param {string} tag Thẻ HTML. @param {string} className Lớp CSS. @param {string|number} text Nội dung. @returns {HTMLElement} Node. */
export function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = String(text);
  return node;
}
/** Chỉ chấp nhận HTTP(S). @param {string} value URL. @returns {string|null} URL an toàn. */
export function safeWebUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
/** Tạo link ngoài an toàn. @param {string} label Nội dung. @param {string} value URL. @returns {HTMLAnchorElement|null} Link hoặc null. */
export function externalLink(label, value) {
  const href = safeWebUrl(value);
  if (!href) return null;
  const link = element("a", "", label);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}
/** Khối lỗi giữ h1 hợp lệ. @param {HTMLElement} main Main bị thay thế. @param {string} title Tiêu đề. @param {string} message Nội dung. @param {string} backUrl Link quay về. @returns {void} */
export function renderPageMessage(main, title, message, backUrl) {
  const box = element("section", "container status-panel");
  box.append(element("h1", "", title), element("p", "", message));
  const link = element("a", "btn", "Quay về danh sách");
  link.href = backUrl;
  box.append(link);
  main.replaceChildren(box);
}
/** Avatar với fallback khi thiếu hoặc lỗi ảnh. @param {object} lecturer Giảng viên. @param {string} className Lớp avatar. @returns {HTMLElement} Khung avatar. */
export function avatar(lecturer, className) {
  const initials = getLecturerInitials(lecturer.name);
  const box = element("div", className, initials);
  box.setAttribute("aria-hidden", "true");
  if (lecturer.photo?.path) {
    const photo = resolvePhotoUrl(lecturer.photo.path);
    const url = photo ? new URL(photo) : null;
    // Ảnh chỉ từ HTTP(S); không nhận data/javascript hay file nội bộ máy.
    if (url) {
      const image = element("img");
      image.src = url.href;
      image.alt = lecturer.photo.alt || lecturer.name;
      image.loading = "lazy";
      image.addEventListener("error", restoreInitials, { once: true });
      box.replaceChildren(image);
    }
  }
  return box;
  /** Ảnh lỗi trở về chữ cái. @returns {void} */
  function restoreInitials() {
    box.textContent = initials;
  }
}

/** Kiểm tra đường dẫn ảnh, bỏ qua URL sai thay vì làm hỏng hồ sơ.
 * @param {string} value Đường dẫn ảnh từ JSON.
 * @returns {string|null} URL ảnh HTTP(S) hợp lệ hoặc null.
 */
function resolvePhotoUrl(value) {
  try {
    const url = new URL(value, projectRoot);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Đệ quy đếm tổng số mục kiến thức trong cây keyword và số môn học gợi ý duy nhất.
 * @param {object[]} keywords Danh sách nút kiến thức của một nhánh hoặc toàn chủ đề.
 * @param {Set<string>} [subjects] Tập hợp dùng để tích lũy tên môn học duy nhất qua đệ quy.
 * @returns {{nodeCount: number, subjectCount: number}} Tổng số mục kiến thức và số môn gợi ý duy nhất.
 */
export function countTopicNodes(keywords, subjects = new Set()) {
  if (!Array.isArray(keywords) || !keywords.length) {
    return { nodeCount: 0, subjectCount: subjects.size };
  }

  let nodeCount = 0;
  for (const keyword of keywords) {
    if (!keyword || typeof keyword !== "object") continue;
    nodeCount++;

    // Gom tên môn học hợp lệ vào Set để tự động khử trùng lặp giữa các nhánh.
    if (Array.isArray(keyword.subjects)) {
      for (const subject of keyword.subjects) {
        const name = String(subject || "").trim();
        if (name) subjects.add(name);
      }
    }

    // Đệ quy xuống các kiến thức tiên quyết cấp sâu hơn và chia sẻ cùng Set môn học.
    if (Array.isArray(keyword.children) && keyword.children.length) {
      nodeCount += countTopicNodes(keyword.children, subjects).nodeCount;
    }
  }

  return { nodeCount, subjectCount: subjects.size };
}

/**
 * Tạo chuỗi tóm tắt quy mô kiến thức và số môn gợi ý từ dữ liệu thật của chủ đề.
 * @param {object} topic Đối tượng chủ đề từ JSON nghiên cứu.
 * @returns {string} Chuỗi quy mô ngắn gọn hoặc chuỗi rỗng nếu chủ đề chưa có dữ liệu keyword.
 */
export function summarizeTopicScope(topic) {
  const keywords = Array.isArray(topic?.keywords) ? topic.keywords : [];
  if (!keywords.length) return "";

  // Đếm tổng số mục kiến thức và số môn gợi ý duy nhất trong cây keyword.
  const { nodeCount, subjectCount } = countTopicNodes(keywords);
  const parts = [nodeCount + " mục kiến thức"];

  // Chỉ nối số môn gợi ý khi chủ đề thực sự có môn học liên kết (> 0).
  if (subjectCount > 0) {
    parts.push(subjectCount + " môn gợi ý");
  }

  return parts.join(" · ");
}

/**
 * Trích xuất thông tin chỉ số Google Scholar và Lab từ hồ sơ giảng viên (ưu tiên schema Job 4 mới, dự phòng trường cũ).
 * Bảo toàn số 0 thật và không tự biến giá trị null/thiếu thành 0.
 * @param {object|null|undefined} lecturer Bản ghi giảng viên từ lecturers.json.
 * @returns {{hasData: boolean, hIndex: number|null, publicationCount: number|null, citationCount: number|null, i10Index: number|null, scholarUrl: string|null, asOf: string|null, labs: Array<{name: string, url: string|null}>}} Dữ liệu Scholar đã chuẩn hóa.
 */
export function extractLecturerScholarInfo(lecturer) {
  const empty = {
    hasData: false,
    hIndex: null,
    publicationCount: null,
    citationCount: null,
    i10Index: null,
    scholarUrl: null,
    asOf: null,
    labs: [],
  };
  if (!lecturer || typeof lecturer !== "object") return empty;

  const isValidNum = (val) => typeof val === "number" && Number.isFinite(val) && val >= 0;
  const legacyMetric = Array.isArray(lecturer.metrics) ? lecturer.metrics[0] : null;
  const newMetric = lecturer.research?.metrics || null;

  const hIndex = isValidNum(newMetric?.hIndex)
    ? newMetric.hIndex
    : isValidNum(legacyMetric?.hIndex)
      ? legacyMetric.hIndex
      : null;
  const publicationCount = isValidNum(newMetric?.publicationCount)
    ? newMetric.publicationCount
    : null;
  const citationCount = isValidNum(newMetric?.citationCount)
    ? newMetric.citationCount
    : isValidNum(legacyMetric?.citations)
      ? legacyMetric.citations
      : null;
  const i10Index = isValidNum(legacyMetric?.i10Index) ? legacyMetric.i10Index : null;

  const legacyScholar = Array.isArray(lecturer.researchProfiles)
    ? lecturer.researchProfiles.find((p) => /scholar/i.test(p?.label || ""))?.url
    : null;
  const scholarUrl = safeWebUrl(
    lecturer.research?.scholarUrl || newMetric?.sourceUrl || legacyMetric?.sourceUrl || legacyScholar || "",
  );
  const asOf = newMetric?.asOf || legacyMetric?.asOf || null;

  const labs = Array.isArray(lecturer.labs)
    ? lecturer.labs
        .filter((lab) => lab && typeof lab.name === "string" && lab.name.trim())
        .map((lab) => ({ name: lab.name.trim(), url: safeWebUrl(lab.url || "") }))
    : [];

  const hasData =
    hIndex !== null ||
    publicationCount !== null ||
    citationCount !== null ||
    i10Index !== null ||
    Boolean(scholarUrl) ||
    labs.length > 0;

  return { hasData, hIndex, publicationCount, citationCount, i10Index, scholarUrl, asOf, labs };
}

/**
 * Trích xuất tối đa 4 tên trụ cột kiến thức cấp 1 của chủ đề để hiển thị tóm tắt trên thẻ.
 * @param {object} topic Đối tượng chủ đề từ JSON nghiên cứu.
 * @returns {string} Chuỗi danh sách trụ cột ngắn gọn hoặc chuỗi rỗng.
 */
function summarizeTopicPillars(topic) {
  const keywords = Array.isArray(topic?.keywords) ? topic.keywords : [];
  const names = keywords
    .map((kw) => String(kw?.name || "").trim())
    .filter(Boolean);
  if (!names.length) return "";
  const preview = names.slice(0, 4).join(" · ");
  return names.length > 4 ? preview + " · …" : preview;
}

/** Tạo thẻ chủ đề phong cách InSecLab (tông xanh UIT + dải trái theo sắc độ nhóm) dùng chung cho khám phá và hồ sơ giảng viên.
 * @param {{group: object, topic: object}} entry Chủ đề và nhóm nguồn.
 * @param {number} [headingLevel=2] Cấp heading của tên đề tài (2 hoặc 3).
 * @param {boolean} [showMeta=true] Có hiển thị dòng "Hướng dẫn:" (meta) hay không.
 * @param {{index?: number, enableScholarHelp?: boolean}} [options={}] Tùy chọn số thứ tự và nút trợ giúp Scholar.
 * @returns {HTMLElement} Article dạng thẻ InSecLab có dải màu trái, badge, tiêu đề, meta và link chi tiết.
 */
export function createTopicRow(entry, headingLevel = 2, showMeta = true, options = {}) {
  const { group, topic } = entry;
  const tone = resolveGroupTone(group.id);
  const href = topicUrl(group, topic);
  const row = element("article", "topic-row");
  row.dataset.domainTone = tone;

  // Dải màu trái theo tông nhóm (SEC / DATA / NLP) hiển thị số thứ tự 2 chữ số (01, 02...).
  const rail = element("div", "topic-row__rail");
  rail.setAttribute("aria-hidden", "true");
  if (typeof options.index === "number" && options.index > 0) {
    rail.append(element("span", "topic-row__index", String(options.index).padStart(2, "0")));
  }

  const body = element("div", "topic-row__body");

  // Hàng nhãn trên cùng: nhóm nghiên cứu + quy mô kiến thức + số môn gợi ý.
  const badges = element("div", "topic-row__badges");
  const groupBadge = element("span", "badge topic-row__group", group.name);
  groupBadge.dataset.domainTone = tone;
  badges.append(groupBadge);

  const keywords = Array.isArray(topic?.keywords) ? topic.keywords : [];
  if (keywords.length) {
    const { nodeCount, subjectCount } = countTopicNodes(keywords);
    badges.append(element("span", "badge topic-row__stat", nodeCount + " mục kiến thức"));
    if (subjectCount > 0) {
      badges.append(element("span", "badge topic-row__stat", subjectCount + " môn gợi ý"));
    }
  }

  // Tiêu đề chính của chủ đề.
  const heading = element(headingLevel === 3 ? "h3" : "h2", "topic-row__title");
  const link = element("a", "", topic.name);
  link.href = href;
  heading.append(link);

  body.append(badges, heading);

  // Dòng giảng viên hướng dẫn (chỉ hiện ở trang Khám phá), hỗ trợ hover Scholar và nút ? trên mobile.
  if (showMeta && topic.lecturer) {
    const normalizedEmail = normalizeEmail(topic.lecturer.email);
    const meta = element("div", "topic-row__meta");
    meta.append(element("span", "topic-row__meta-label", "Hướng dẫn:"));

    const lecturerWrap = element("span", "topic-row__lecturer-wrap");
    const lecturerLink = element("a", "topic-row__lecturer-link", topic.lecturer.name);
    lecturerLink.href = lecturerUrl(topic.lecturer.email);
    lecturerLink.dataset.lecturerEmail = normalizedEmail;
    lecturerWrap.append(lecturerLink);

    if (options.enableScholarHelp) {
      const helpBtn = element("button", "scholar-help-btn", "?");
      helpBtn.type = "button";
      helpBtn.dataset.lecturerEmail = normalizedEmail;
      helpBtn.setAttribute("aria-label", "Xem thông tin Scholar của " + topic.lecturer.name);
      helpBtn.setAttribute("aria-expanded", "false");
      helpBtn.setAttribute("aria-haspopup", "dialog");
      lecturerWrap.append(helpBtn);
    }

    meta.append(lecturerWrap);
    body.append(meta);
  }

  // Hàng tóm tắt trụ cột kiến thức nền ngăn cách bằng đường kẻ mảnh (giống đoạn tóm tắt trên thẻ InSecLab).
  const pillarsText = summarizeTopicPillars(topic);
  if (pillarsText) {
    const pillars = element("p", "topic-row__pillars");
    pillars.append(
      element("span", "topic-row__pillars-label", "Kiến thức nền: "),
      pillarsText,
    );
    body.append(pillars);
  }

  // Liên kết hành động đáy thẻ: nút xổ nhanh lộ trình (nếu bật ở trang Khám phá) và "Chi tiết →".
  const footer = element("div", "topic-row__footer");
  if (options.enableInlineRoadmap) {
    const roadmapBtn = element("button", "topic-row__roadmap-toggle");
    roadmapBtn.type = "button";
    roadmapBtn.setAttribute("aria-expanded", "false");
    roadmapBtn.append(
      element("span", "topic-row__roadmap-label", "Xem lộ trình"),
      " ",
      element("span", "topic-row__roadmap-chevron", "▾"),
    );
    footer.append(roadmapBtn);
  }
  const cta = element("a", "topic-row__cta", "Chi tiết");
  cta.href = href;
  cta.setAttribute("aria-label", "Xem chi tiết chủ đề " + topic.name);
  const arrow = element("span", "topic-row__cta-arrow", "→");
  arrow.setAttribute("aria-hidden", "true");
  cta.append(" ", arrow);
  footer.append(cta);
  body.append(footer);

  row.append(rail, body);
  return row;
}

/**
 * Trả về hành vi cuộn phù hợp tùy chọn "giảm chuyển động" (prefers-reduced-motion).
 * Người dùng bật giảm chuyển động sẽ được cuộn tức thời ("auto") thay vì trượt mượt.
 * @returns {"auto"|"smooth"} Hành vi scrollIntoView nên dùng.
 */
export function getScrollBehavior() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/**
 * Lấy chữ viết tắt tên, bỏ học vị và chú thích đơn vị.
 * @param {string} rawName Tên nguồn.
 * @returns {string} Chữ đại diện.
 */
export function getLecturerInitials(rawName) {
  if (!rawName) return "GV";
  // 1. Loại bỏ các phần chú thích đơn vị trong ngoặc ở cuối tên: (ĐHQT), (ĐHQG-HCM), (ĐH KTL)...
  const withoutOrg = rawName.replace(/\s*\([^)]*\)\s*$/g, "").trim();
  // 2. Loại bỏ các học hàm, học vị tiền tố
  const withoutTitle = withoutOrg
    .replace(/^(PGS\.?\s*TS\.?|GS\.?\s*TS\.?|PGS\.?|GS\.?|TS\.?|ThS\.?|Th\.S\.?|CN\.?)\s+/i, "")
    .trim();
  // 3. Tách các từ tên tiếng Việt
  const words = withoutTitle.split(/\s+/).filter((w) => /[\p{L}]/u.test(w));
  if (!words.length) return "GV";
  // Lấy 2 từ cuối cùng của tên (Tên đệm + Tên chính)
  const selected = words.slice(-2);
  return selected
    .map((w) => {
      const match = w.match(/[\p{L}]/u);
      return match ? match[0].toUpperCase() : "";
    })
    .join("");
}

/**
 * Tạo một nút bấm trong thanh phân trang chuẩn WAI-ARIA, dùng chung cho mọi trang.
 * Nút số trang (chữ số nguyên) được gắn aria-label tường minh và aria-current="page"
 * khi trùng trang hiện tại; nút "Trước"/"Sau" không có thuộc tính truy cập bổ sung.
 * @param {string} label - Nhãn hiển thị của nút ("Trước", số trang, hoặc "Sau").
 * @param {number} targetPage - Số trang đích khi nhấn nút.
 * @param {boolean} disabled - Trạng thái vô hiệu hóa nút.
 * @param {string} buttonClass - Lớp CSS của nút theo từng trang (vd "topics-pagination__button").
 * @param {number} currentPage - Số trang hiện tại để đánh dấu aria-current.
 * @returns {HTMLButtonElement} Phần tử nút phân trang hoàn chỉnh.
 */
export function createPaginationButton(label, targetPage, disabled, buttonClass, currentPage) {
  const button = element("button", buttonClass, label);
  button.type = "button";
  button.dataset.page = String(targetPage);
  button.disabled = disabled;

  // Chỉ gắn thuộc tính truy cập cho nút số trang; giữ nút điều hướng "Trước"/"Sau" tối giản.
  if (/^\d+$/.test(label)) {
    button.setAttribute("aria-label", "Trang " + targetPage);
    if (targetPage === currentPage) {
      button.setAttribute("aria-current", "page");
    }
  }

  return button;
}

/**
 * Tạo dấu ba chấm phân cách các cụm trang khi thanh phân trang bị rút gọn.
 * @returns {HTMLSpanElement} Phần tử span ẩn với screen reader.
 */
export function createPaginationEllipsis() {
  const ellipsis = element("span", "pagination-ellipsis", "…");
  ellipsis.setAttribute("aria-hidden", "true");
  return ellipsis;
}

/**
 * Render thanh điều hướng phân trang cửa sổ rút gọn cho một nav có sẵn trong trang.
 * Nếu tổng số trang <= 1 thì ẩn nav và làm trống; ngược lại dựng "Trước", các số trang
 * qua getVisiblePages (kèm dấu "…") và "Sau".
 * @param {HTMLElement|null} navEl - Phần tử nav chứa thanh phân trang.
 * @param {number} currentPage - Số trang hiện tại (tính từ 1).
 * @param {number} pageCount - Tổng số trang.
 * @param {string} buttonClass - Lớp CSS của nút theo từng trang.
 * @returns {void}
 */
export function createPaginationNav(navEl, currentPage, pageCount, buttonClass) {
  if (!navEl) return;

  // Tổng số trang tối đa một: ẩn thanh điều hướng và làm trống nội dung cũ.
  if (pageCount <= 1) {
    navEl.hidden = true;
    navEl.replaceChildren();
    return;
  }

  navEl.hidden = false;
  const fragment = document.createDocumentFragment();
  fragment.append(createPaginationButton("Trước", currentPage - 1, currentPage === 1, buttonClass, currentPage));

  // Thu gọn dãy số trang bằng getVisiblePages để thanh phân trang luôn gọn khi dữ liệu lớn.
  for (const item of getVisiblePages(currentPage, pageCount)) {
    if (item === "…") {
      fragment.append(createPaginationEllipsis());
    } else {
      fragment.append(createPaginationButton(String(item), item, false, buttonClass, currentPage));
    }
  }

  fragment.append(
    createPaginationButton("Sau", currentPage + 1, currentPage === pageCount, buttonClass, currentPage),
  );
  navEl.replaceChildren(fragment);
}

/**
 * Tạo khối thẻ nhóm lĩnh vực nghiên cứu (span "lecturer-tag") từ tập mã nhóm đã biết.
 * Người gọi tự quyết định append hay giữ lại: container có thể rỗng hoặc được trả về
 * như một element hợp lệ (kèm hành vi null theo ngữ cảnh do người dùng hàm quyết định).
 * @param {Array<{id: string, name: string}>} groups - Danh sách nhóm {id, name}.
 * @param {Set<string>} ids - Tập mã nhóm cần hiển thị thẻ.
 * @param {string} containerClass - Lớp CSS của container thẻ.
 * @returns {HTMLElement} Khối div chứa các thẻ (có thể rỗng).
 */
export function createGroupTags(groups, ids, containerClass) {
  const container = element("div", containerClass);
  for (const [index, group] of groups.entries()) {
    if (!ids.has(group.id)) continue;
    const tag = element("span", "lecturer-tag", group.name);
    // Ánh xạ sắc độ linh hoạt theo mã nhóm hoặc vị trí nguồn cho bất kỳ tập nhóm nào.
    tag.dataset.domainTone = resolveGroupTone(group.id, index);
    container.append(tag);
  }
  return container;
}
