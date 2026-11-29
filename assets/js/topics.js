/** @file Trang Khám phá Chủ đề: lọc theo nhóm, ưu tiên hồ sơ nghiên cứu đầy đủ và phân trang 12 mục. */
import {
  loadResearch,
  loadLecturers,
  flattenTopics,
  searchText,
  normalizeEmail,
  element,
  externalLink,
  extractLecturerScholarInfo,
  resolveGroupTone,
  topicUrl,
  lecturerUrl,
  createPaginationNav,
} from "./data.js";
import { createInlineRoadmapDrawer } from "./inline-roadmap.js";
import { createPageHistory } from "./page-history.js";

const pageSize = 12;
const MAX_COLLAPSED_GROUPS = 6;
const state = {
  entries: [],
  groups: [],
  lecturersByEmail: new Map(),
  completenessByEmail: new Map(),
  selected: new Set(),
  selectMultiple: false,
  expandedTopics: new Set(),
  roadmapViews: new Map(),
  query: "",
  page: 1,
  groupsExpanded: false,
};
const mountedDrawers = new Set();
let pageHistory;
const scholarPopoverState = {
  el: null,
  trigger: null,
  pinned: false,
  hideTimer: 0,
};
const status = document.getElementById("results-status");

document.addEventListener("DOMContentLoaded", initTopics);

/**
 * Khởi tạo trang khám phá sau khi DOM sẵn sàng: nạp JSON chủ đề và giảng viên,
 * khôi phục ?group=&q=&page= từ URL, dựng bộ lọc, gắn popover Scholar và hiển thị danh sách.
 * @returns {Promise<void>} Không trả về giá trị; cập nhật DOM theo trạng thái tải dữ liệu.
 */
async function initTopics() {
  pageHistory = createPageHistory("topics", readTopicsState);
  try {
    const [data, lecturerData] = await Promise.all([
      loadResearch(),
      loadLecturers().catch(() => null),
    ]);
    // Trải phẳng toàn bộ chủ đề kèm thông tin nhóm để lọc và sắp xếp đồng nhất.
    state.entries = flattenTopics(data);
    state.groups = data.groups.map(getGroup);
    const lecturerLookup = buildLecturerLookup(lecturerData);
    state.lecturersByEmail = lecturerLookup.lecturersByEmail;
    state.completenessByEmail = lecturerLookup.completenessByEmail;
    if (pageHistory.state) restoreTopicsState(pageHistory.state);
    else restoreUrlState();
    renderGroups();
    bindFilters();
    bindScholarPopover();
    renderTopics();
  } catch {
    if (status) {
      status.hidden = false;
      status.textContent = "Không thể tải dữ liệu chủ đề. Hãy tải lại trang để thử lại.";
    }
  } finally {
    pageHistory.restore();
  }
}

/**
 * Lập bản đồ hồ sơ và điểm đầy đủ nghiên cứu một lần theo email đã chuẩn hóa.
 * @param {object|null} lecturerData Dữ liệu đọc từ lecturers.json.
 * @returns {{lecturersByEmail: Map<string, object>, completenessByEmail: Map<string, number>}} Hai bản đồ tra cứu theo email.
 */
function buildLecturerLookup(lecturerData) {
  const lecturersByEmail = new Map();
  const completenessByEmail = new Map();
  const list = Array.isArray(lecturerData)
    ? lecturerData
    : Array.isArray(lecturerData?.lecturers)
      ? lecturerData.lecturers
      : [];
  for (const lecturer of list) {
    const email = normalizeEmail(lecturer?.email);
    if (!email) continue;
    lecturersByEmail.set(email, lecturer);
    completenessByEmail.set(email, countResearchCompleteness(lecturer));
  }
  return { lecturersByEmail, completenessByEmail };
}

/**
 * Đếm năm trường nghiên cứu hợp lệ: Scholar, ORCID, h-index, công bố và trích dẫn.
 * @param {object|null|undefined} lecturer Bản ghi giảng viên; có thể thiếu hoặc dùng schema cũ.
 * @returns {number} Số trường hợp lệ từ 0 đến 5, mỗi trường chỉ tính một lần.
 */
function countResearchCompleteness(lecturer) {
  if (!lecturer || typeof lecturer !== "object") return 0;
  const info = extractLecturerScholarInfo(lecturer);
  // Extractor chỉ trả chỉ số hữu hạn không âm; số 0 là dữ liệu hợp lệ.
  const hasOrcid = typeof lecturer.research?.orcid === "string" && Boolean(lecturer.research.orcid.trim());
  return Number(Boolean(info.scholarUrl)) +
    Number(hasOrcid) +
    Number(info.hIndex !== null) +
    Number(info.publicationCount !== null) +
    Number(info.citationCount !== null);
}

/**
 * Trích xuất metadata của một nhóm nghiên cứu từ bản ghi JSON nguồn.
 * @param {object} entry - Đối tượng nhóm nguồn trong dữ liệu nghiên cứu.
 * @returns {object} Đối tượng metadata chứa id và tên nhóm.
 */
function getGroup(entry) {
  return entry.group;
}

/**
 * C8 (UX-06): khôi phục trạng thái trang (nhóm, từ khóa, phân trang) từ chuỗi query
 * ?group=&q=&page= để reload/Back/Forward và link trực tiếp giữ đúng vị trí.
 * Chỉ áp dụng dữ liệu hợp lệ (mã nhóm tồn tại trong JSON, số trang >= 1) để tránh trạng thái giả.
 * @returns {void}
 */
function restoreUrlState() {
  const params = new URLSearchParams(location.search);

  // Liên kết trực tiếp dùng chế độ mặc định và chọn nhóm hợp lệ đầu tiên.
  const groupParam = params.get("group");
  if (groupParam) {
    for (const id of groupParam.split(",")) {
      const groupId = id.trim();
      if (groupId && state.groups.some((group) => group.id === groupId)) {
        state.selected.add(groupId);
        break;
      }
    }
  }

  // Từ khóa: khôi phục giá trị gốc vào ô tìm kiếm, state.query dùng bản chuẩn hóa không dấu.
  const queryParam = params.get("q");
  if (queryParam) {
    document.getElementById("topic-search").value = queryParam;
    state.query = searchText(queryParam);
  }

  // Chỉ nhận toàn bộ chuỗi số nguyên dương, không nhận tiền tố hoặc số thập phân.
  const pageValue = params.get("page") || "";
  const pageParam = /^[1-9]\d*$/.test(pageValue) ? Number(pageValue) : NaN;
  if (Number.isSafeInteger(pageParam) && pageParam >= 1) {
    state.page = pageParam; // renderTopics sẽ kẹp lại về khoảng hợp lệ sau khi lọc.
  }
}

/**
 * C8 (UX-06): ghi trạng thái lọc/phân trang hiện tại vào query ?group=&q=&page= bằng
 * history.replaceState (không tạo mục lịch sử mới). Gọi ở cuối renderTopics() để URL luôn
 * khớp giao diện; thay thế cơ chế xóa riêng lẻ trước đó (một cơ chế duy nhất, không rời rạc).
 * @returns {void}
 */
function syncUrl() {
  // Chỉ thay khóa thuộc bộ lọc; giữ tham số của tính năng khác.
  const params = new URLSearchParams(location.search);
  params.delete("group");
  params.delete("q");
  params.delete("page");

  // Giữ thứ tự chọn để liên kết chứa nhiều nhóm vẫn xác định được nhóm chọn sau cùng.
  const selectedIds = [...state.selected];
  if (selectedIds.length) params.set("group", selectedIds.join(","));

  // Chỉ ghi giá trị khác mặc định để URL ngắn gọn khi không có bộ lọc.
  const queryValue = document.getElementById("topic-search").value;
  if (queryValue) params.set("q", queryValue);
  if (state.page > 1) params.set("page", String(state.page));

  const search = params.toString() ? "?" + params.toString() : "";
  const target = location.pathname + search + location.hash;
  // Chỉ thay đổi khi URL thật sự khác hiện tại để tránh ghi thừa.
  if (target !== location.pathname + location.search + location.hash) {
    history.replaceState(history.state, "", target);
  }
}

/** Đọc bộ lọc và lộ trình của mục lịch sử hiện tại. @returns {object} Trạng thái để ghi vào lịch sử. */
function readTopicsState() {
  return {
    selected: [...state.selected],
    selectMultiple: state.selectMultiple,
    groupsExpanded: state.groupsExpanded,
    query: document.getElementById("topic-search").value,
    page: state.page,
    expandedTopics: [...state.expandedTopics],
    roadmapViews: [...state.roadmapViews],
  };
}

/**
 * Dựng lại bộ lọc và lộ trình từ mục lịch sử đang mở.
 * @param {object} saved Trạng thái đã được lưu trên trang chủ đề.
 * @returns {void}
 */
function restoreTopicsState(saved) {
  const knownGroups = new Set(state.groups.map(getGroupId));
  state.selected = new Set(saved.selected.filter((id) => knownGroups.has(id)));
  state.selectMultiple = saved.selectMultiple;
  state.groupsExpanded = saved.groupsExpanded;
  document.getElementById("topic-search").value = saved.query;
  state.query = searchText(saved.query);
  state.page = saved.page;
  state.expandedTopics = new Set(saved.expandedTopics);
  state.roadmapViews = new Map(saved.roadmapViews);
}

/**
 * Lấy mã định danh của nhóm nghiên cứu.
 * @param {object} group Nhóm nguồn.
 * @returns {string} Mã nhóm.
 */
function getGroupId(group) {
  return group.id;
}

/**
 * Đếm số lượng chủ đề thực tế của từng nhóm từ danh sách chủ đề đã nạp.
 * @param {Array<object>} entries - Danh sách bản ghi chủ đề kèm nhóm nguồn.
 * @returns {Map<string, number>} Bản đồ ánh xạ mã nhóm tới số lượng chủ đề thật.
 */
function countTopicsByGroup(entries) {
  const counts = new Map();
  // Cộng dồn theo group.id để luôn phản ánh đúng dữ liệu thật từ JSON.
  for (const entry of entries) {
    const groupId = entry.group.id;
    counts.set(groupId, (counts.get(groupId) || 0) + 1);
  }
  return counts;
}

/**
 * Xác định tập nút nhóm cần hiển thị theo ngưỡng thu gọn và các nhóm đang được chọn.
 * @returns {{visible: Array<object>, hiddenCount: number}} Danh sách nhóm hiển thị và số nhóm còn ẩn.
 */
function getVisibleGroups() {
  if (state.groups.length <= MAX_COLLAPSED_GROUPS || state.groupsExpanded) {
    return { visible: state.groups, hiddenCount: 0 };
  }
  // Giữ 6 nhóm đầu và các nhóm đang được chọn ở vị trí thứ 7 trở đi khi danh sách thu gọn.
  const visible = state.groups.filter(
    (group, index) => index < MAX_COLLAPSED_GROUPS || state.selected.has(group.id),
  );
  return { visible, hiddenCount: state.groups.length - visible.length };
}

/**
 * Tạo nút mở rộng hoặc thu gọn danh sách nhóm khi số nhóm vượt quá ngưỡng hiển thị mặc định.
 * @param {number} hiddenCount - Số lượng nhóm hiện đang được ẩn.
 * @returns {HTMLButtonElement} Phần tử nút có thuộc tính aria-expanded.
 */
function createGroupsToggleButton(hiddenCount) {
  const label = state.groupsExpanded ? "Thu gọn nhóm" : "+" + hiddenCount + " nhóm khác";
  const button = element("button", "topics-groups__button topics-groups__more", label);
  button.type = "button";
  button.setAttribute("aria-expanded", String(state.groupsExpanded));
  return button;
}

/**
 * Dựng hàng nút lọc nhóm kèm số lượng chủ đề thật; tự động co gọn khi có nhiều nhóm.
 * @returns {void}
 */
function renderGroups() {
  const counts = countTopicsByGroup(state.entries);
  const { visible, hiddenCount } = getVisibleGroups();
  const fragment = document.createDocumentFragment();
  // Nút mặc định "Tất cả (N)" giúp xóa nhanh lựa chọn nhóm đang bật.
  fragment.append(createGroupButton("", "Tất cả (" + state.entries.length + ")"));
  for (const group of visible) {
    const count = counts.get(group.id) || 0;
    fragment.append(createGroupButton(group.id, group.name + " (" + count + ")"));
  }
  // Chỉ thêm nút mở rộng/thu gọn khi tổng nhóm vượt ngưỡng và còn nhóm ẩn hoặc đang mở rộng.
  if (state.groups.length > MAX_COLLAPSED_GROUPS && (state.groupsExpanded || hiddenCount > 0)) {
    fragment.append(createGroupsToggleButton(hiddenCount));
  }
  document.getElementById("group-pills").replaceChildren(fragment);
}

/**
 * Tạo một nút lọc nhóm với thuộc tính data-group dùng cho trạng thái chọn OR.
 * @param {string} id - Mã nhóm hoặc chuỗi rỗng cho nút Tất cả.
 * @param {string} name - Nhãn hiển thị trên nút kèm số lượng chủ đề.
 * @returns {HTMLButtonElement} Phần tử button đã cấu hình sẵn.
 */
function createGroupButton(id, name) {
  const button = element("button", "topics-groups__button", name);
  button.type = "button";
  button.dataset.group = id;
  return button;
}

/**
 * Hiển thị dòng thống kê tổng quan thật từ dữ liệu JSON (số nhóm, chủ đề, giảng viên duy nhất).
 * @returns {void}
 */
function renderStats() {
  const lecturers = new Set(state.entries.map(getEmail));
  document.getElementById("data-stats").textContent =
    state.groups.length +
    " nhóm · " +
    state.entries.length +
    " chủ đề · " +
    lecturers.size +
    " giảng viên";
}

/**
 * Lấy email đã chuẩn hóa của giảng viên hướng dẫn để đếm không trùng lặp.
 * @param {object} entry - Bản ghi chủ đề kèm nhóm nguồn.
 * @returns {string} Email đã chuẩn hóa chữ thường và alias.
 */
function getEmail(entry) {
  return normalizeEmail(entry.topic.lecturer.email);
}

/**
 * Gắn toàn bộ sự kiện điều khiển một lần bằng event delegation cho nhóm và phân trang.
 * @returns {void}
 */
function bindFilters() {
  document.getElementById("topic-search").addEventListener("input", updateSearch);
  document.getElementById("reset-filters").addEventListener("click", resetFilters);
  document.getElementById("select-multiple-groups").addEventListener("click", toggleGroupMode);
  // Nút trong bảng rỗng dùng chung luồng reset để giữ nhất quán thao tác và focus.
  document
    .getElementById("topics-empty")
    .querySelector("[data-empty-reset]")
    .addEventListener("click", resetFilters);
  document.getElementById("group-pills").addEventListener("click", handleGroupAction);
  document.getElementById("topic-pagination").addEventListener("click", changePage);
}

/**
 * Phân luồng sự kiện click trong vùng lọc nhóm: mở rộng/thu gọn danh sách hoặc chọn nhóm.
 * @param {MouseEvent} event - Sự kiện click trên vùng chứa nút nhóm.
 * @returns {void}
 */
function handleGroupAction(event) {
  if (event.target.closest(".topics-groups__more")) {
    toggleGroupsExpanded();
    return;
  }
  const button = event.target.closest("button[data-group]");
  if (button) toggleGroup(button);
}

/**
 * Đảo trạng thái mở rộng/thu gọn nhóm và giữ focus trên nút điều khiển tương ứng.
 * @returns {void}
 */
function toggleGroupsExpanded() {
  state.groupsExpanded = !state.groupsExpanded;
  renderGroups();
  renderFilterState();
  document.querySelector("#group-pills .topics-groups__more")?.focus({ preventScroll: true });
  pageHistory.save();
}

/**
 * Đổi chế độ lọc nhóm, giữ nhóm được chọn gần nhất khi quay về chế độ một nhóm.
 * @returns {void}
 */
function toggleGroupMode() {
  state.selectMultiple = !state.selectMultiple;
  if (!state.selectMultiple && state.selected.size > 1) {
    // Set duy trì thứ tự chọn của các nhóm còn bật.
    state.selected = new Set([[...state.selected].at(-1)]);
  }
  state.page = 1;
  renderGroups();
  renderTopics();
}

/**
 * Bật/tắt nhóm nghiên cứu theo chế độ hiện tại hoặc xóa toàn bộ bằng nút Tất cả.
 * @param {HTMLButtonElement} button - Nút nhóm vừa được bấm.
 * @returns {void}
 */
function toggleGroup(button) {
  const id = button.dataset.group;
  if (!id) {
    state.selected.clear();
  } else if (state.selected.has(id)) {
    state.selected.delete(id);
  } else {
    if (!state.selectMultiple) state.selected.clear();
    state.selected.add(id);
  }
  state.page = 1;
  // Khi đang thu gọn nhiều nhóm, dựng lại danh sách nút để ẩn/hiện đúng các nhóm ngoài top 6.
  if (state.groups.length > MAX_COLLAPSED_GROUPS && !state.groupsExpanded) {
    renderGroups();
    const targetId = id || "";
    const buttons = [...document.querySelectorAll("#group-pills button[data-group]")];
    const target = buttons.find((item) => item.dataset.group === targetId);
    const fallback = buttons.find((item) => item.dataset.group === "");
    (target || fallback)?.focus({ preventScroll: true });
  }
  renderTopics();
}

/**
 * Cập nhật từ khóa tìm kiếm đã chuẩn hóa không dấu và quay về trang đầu.
 * @param {InputEvent} event - Sự kiện nhập liệu tại ô tìm kiếm.
 * @returns {void}
 */
function updateSearch(event) {
  state.query = searchText(event.target.value);
  state.page = 1;
  renderTopics();
}

/**
 * Khôi phục toàn bộ bộ lọc về mặc định, xóa query ?group= nếu có và trả focus về ô tìm kiếm.
 * @returns {void}
 */
function resetFilters() {
  state.query = "";
  state.page = 1;
  state.selected.clear();
  state.selectMultiple = false;
  state.groupsExpanded = false;
  // C8 (UX-06): không cần xóa riêng ?group= — renderTopics() -> syncUrl() sẽ dọn toàn bộ query
  // khi trạng thái về mặc định (group rỗng, q rỗng, page 1).
  document.getElementById("topic-search").value = "";
  renderGroups();
  // Nút Xóa bộ lọc sẽ ẩn sau renderTopics(); trả focus về ô tìm kiếm để không mất vị trí bàn phím.
  document.getElementById("topic-search").focus({ preventScroll: true });
  renderTopics();
}

/**
 * Kiểm tra chủ đề có thỏa bộ lọc AND giữa truy vấn tìm kiếm và tập nhóm đã chọn (OR) hay không.
 * @param {object} entry - Bản ghi chủ đề kèm nhóm nguồn.
 * @returns {boolean} True nếu chủ đề khớp cả nhóm lẫn từ khóa tìm kiếm.
 */
function matchesFilters(entry) {
  // Chỉ ghép tên đề tài và tên giảng viên để bảo toàn phạm vi tìm kiếm đã quy định.
  return (
    (!state.selected.size || state.selected.has(entry.group.id)) &&
    searchText(entry.topic.name + " " + entry.topic.lecturer.name).includes(state.query)
  );
}

/**
 * So sánh độ đầy đủ hồ sơ giảm dần, tên chủ đề tiếng Việt A–Z, rồi thứ tự nguồn.
 * @param {{entry: object, sourceIndex: number}} first Chủ đề thứ nhất và vị trí trong JSON.
 * @param {{entry: object, sourceIndex: number}} second Chủ đề thứ hai và vị trí trong JSON.
 * @returns {number} Thứ tự ưu tiên cho Array.sort.
 */
function compareTopicPriority(first, second) {
  const firstEmail = normalizeEmail(first.entry.topic.lecturer?.email);
  const secondEmail = normalizeEmail(second.entry.topic.lecturer?.email);
  // Hồ sơ thiếu hoặc tải lỗi không có trong cache nên nhận điểm 0.
  const firstScore = state.completenessByEmail.get(firstEmail) || 0;
  const secondScore = state.completenessByEmail.get(secondEmail) || 0;
  return secondScore - firstScore ||
    first.entry.topic.name.localeCompare(second.entry.topic.name, "vi") ||
    first.sourceIndex - second.sourceIndex;
}

/**
 * Lọc toàn bộ dữ liệu trước, sắp xếp theo hồ sơ và tên rồi mới phân trang.
 * @returns {Array<object>} Chủ đề khớp bộ lọc theo thứ tự ưu tiên.
 */
function getFilteredTopics() {
  const matches = [];
  for (let sourceIndex = 0; sourceIndex < state.entries.length; sourceIndex++) {
    const entry = state.entries[sourceIndex];
    if (matchesFilters(entry)) matches.push({ entry, sourceIndex });
  }
  matches.sort(compareTopicPriority);
  return matches.map(getEntry);
}

/**
 * Lấy bản ghi chủ đề khỏi phần tử kèm chỉ số nguồn sau khi sắp xếp.
 * @param {{entry: object, sourceIndex: number}} item Phần tử đã sắp xếp.
 * @returns {object} Bản ghi chủ đề để render.
 */
function getEntry(item) {
  return item.entry;
}

/**
 * Điều phối render danh sách chủ đề của trang hiện tại, trạng thái kết quả, nút lọc và phân trang.
 * @returns {void}
 */
function renderTopics() {
  closeScholarPopover();
  for (const drawer of mountedDrawers) drawer.dispose();
  mountedDrawers.clear();
  const entries = getFilteredTopics();
  const pageCount = Math.ceil(entries.length / pageSize);
  // Giới hạn state.page trong khoảng hợp lệ sau khi tập kết quả thay đổi.
  state.page = Math.max(1, Math.min(state.page, pageCount || 1));
  const start = (state.page - 1) * pageSize;
  const fragment = document.createDocumentFragment();
  const visibleEntries = entries.slice(start, start + pageSize);
  for (let i = 0; i < visibleEntries.length; i++) {
    fragment.append(createExpandableTopicItem(visibleEntries[i], start + i + 1));
  }
  document.getElementById("topics-list").replaceChildren(fragment);
  if (status) {
    status.textContent = "";
    status.hidden = true;
  }
  renderEmptyState(entries.length);
  renderFilterState();
  createPaginationNav(document.getElementById("topic-pagination"), state.page, pageCount, "topics-pagination__button");
  // C8 (UX-06): đồng bộ ?group=&q=&page= với trạng thái vừa render (một cơ chế duy nhất).
  syncUrl();
  pageHistory.save();
}

/** Tạo thẻ chủ đề phong cách InSecLab (tông xanh UIT + dải trái theo sắc độ nhóm) dành riêng cho trang Khám phá.
 * @param {{group: object, topic: object}} entry Chủ đề và nhóm nguồn.
 * @param {number} [headingLevel=2] Cấp heading của tên đề tài (2 hoặc 3).
 * @param {boolean} [showMeta=true] Có hiển thị dòng "Hướng dẫn:" (meta) hay không.
 * @param {{index?: number, enableScholarHelp?: boolean}} [options={}] Tùy chọn số thứ tự và nút trợ giúp Scholar.
 * @returns {HTMLElement} Article dạng thẻ InSecLab có dải màu trái, badge, tiêu đề, meta và link chi tiết.
 */
function createExploreTopicRow(entry, headingLevel = 2, showMeta = true, options = {}) {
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

  const groupBadge = element("span", "badge topic-row__group", group.name);
  groupBadge.dataset.domainTone = tone;

  // Tiêu đề chính của chủ đề.
  const heading = element(headingLevel === 3 ? "h3" : "h2", "topic-row__title");
  const link = element("a", "", topic.name);
  link.href = href;
  heading.append(link);

  body.append(heading);
  const meta = element("div", "topic-row__meta");
  meta.append(groupBadge);

  // Dòng giảng viên hướng dẫn (chỉ hiện ở trang Khám phá), hỗ trợ hover Scholar và nút ? trên mobile.
  if (showMeta && topic.lecturer) {
    const normalizedEmail = normalizeEmail(topic.lecturer.email);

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
  }
  body.append(meta);

  // Liên kết hành động đáy thẻ: nút xổ nhanh lộ trình (nếu bật ở trang Khám phá) và "Chi tiết →".
  const footer = element("div", "topic-row__footer");
  if (options.enableInlineRoadmap) {
    const roadmapBtn = element("button", "topic-row__roadmap-toggle");
    roadmapBtn.type = "button";
    roadmapBtn.setAttribute("aria-expanded", "false");
    roadmapBtn.append(
      element("span", "topic-row__roadmap-label", "Xem lộ trình"),
    );
    const chevron = element("span", "topic-row__roadmap-chevron", "▾");
    chevron.setAttribute("aria-hidden", "true");
    roadmapBtn.append(chevron);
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
 * Bọc thẻ chủ đề trong một khối 2 lớp (.topic-item): lớp trên là thẻ chủ đề,
 * lớp dưới liền kề là khung sơ đồ lộ trình xổ xuống khi người dùng nhấn vào thẻ.
 * @param {{group: object, topic: object}} entry Bản ghi chủ đề kèm nhóm nguồn.
 * @param {number} index Số thứ tự hiển thị (1-based).
 * @returns {HTMLDivElement} Khối chủ đề có khả năng xổ lộ trình trực tiếp.
 */
function createExpandableTopicItem(entry, index) {
  const tone = resolveGroupTone(entry.group.id);
  // Tên đề tài có thể trùng giữa nhóm hoặc giữa các giảng viên.
  const topicId = JSON.stringify([entry.group.id, entry.topic.name, getEmail(entry)]);
  const item = element("div", "topic-item");
  item.dataset.domainTone = tone;

  const row = createExploreTopicRow(entry, 2, true, {
    index,
    enableScholarHelp: true,
    enableInlineRoadmap: true,
  });
  row.classList.add("topic-row--expandable");

  let drawerCtrl = null;
  let expanded = false;
  const toggleBtn = row.querySelector(".topic-row__roadmap-toggle");
  const toggleLabel = toggleBtn?.querySelector(".topic-row__roadmap-label");

  /**
   * Bật hoặc tắt lớp sơ đồ lộ trình xổ xuống liền kề bên dưới thẻ chủ đề.
   * @param {boolean} [nextState=!expanded] Trạng thái mở/đóng mong muốn.
   * @returns {void}
   */
  function setExpanded(nextState = !expanded) {
    if (nextState === expanded) return;
    expanded = nextState;

    if (expanded && !drawerCtrl) {
      drawerCtrl = createInlineRoadmapDrawer(entry, {
        tone,
        savedView: state.roadmapViews.get(topicId),
        onChange: saveRoadmap,
      });
      mountedDrawers.add(drawerCtrl);
      item.append(drawerCtrl.element);
      toggleBtn?.setAttribute("aria-controls", drawerCtrl.element.id);
    }

    if (drawerCtrl) drawerCtrl.element.inert = !expanded;
    if (expanded) state.expandedTopics.add(topicId);
    else state.expandedTopics.delete(topicId);

    // Kích hoạt lớp chuyển động ở frame tiếp theo khi drawer vừa được gắn lần đầu.
    requestAnimationFrame(() => {
      item.classList.toggle("topic-item--expanded", expanded);
      if (expanded && item.isConnected) {
        drawerCtrl.mount();
      }
    });

    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", String(expanded));
      if (toggleLabel) {
        toggleLabel.textContent = expanded ? "Thu gọn lộ trình" : "Xem lộ trình";
      }
    }
  }

  /**
   * Lưu nhánh đang thu gọn và vị trí xem sơ đồ của chủ đề.
   * @param {object} view Trạng thái hiện tại của sơ đồ.
   * @returns {void}
   */
  function saveRoadmap(view) {
    state.roadmapViews.set(topicId, view);
    pageHistory.save();
  }

  row.addEventListener("click", (event) => {
    // Giữ nguyên hành vi mặc định cho các liên kết (tiêu đề, giảng viên, Chi tiết →) và nút ?.
    if (event.target.closest("a, .scholar-help-btn")) return;
    if (event.target.closest("button") && !event.target.closest(".topic-row__roadmap-toggle")) return;
    setExpanded(!expanded);
    item.classList.remove("topic-item--restored");
    pageHistory.save();
  });

  item.append(row);
  if (state.expandedTopics.has(topicId)) {
    item.classList.add("topic-item--restored");
    setExpanded(true);
  }
  return item;
}

/**
 * Tạo chuỗi thông báo số lượng kết quả đang hiển thị theo định dạng chuẩn.
 * @param {number} total - Tổng số chủ đề khớp bộ lọc.
 * @param {number} start - Chỉ số bắt đầu (0-based) của trang hiện tại.
 * @returns {string} Thông báo trạng thái dành cho #results-status.
 */
function buildStatus(total, start) {
  if (!state.entries.length) return "Chưa có dữ liệu chủ đề.";
  if (!total) return "Không có kết quả phù hợp. Hãy thử xóa bộ lọc.";
  return (
    start +
    1 +
    "–" +
    Math.min(start + pageSize, total) +
    " trong " +
    total +
    " chủ đề"
  );
}

/**
 * Bật/tắt khung thông báo rỗng khi có dữ liệu gốc nhưng không chủ đề nào khớp bộ lọc.
 * @param {number} total - Số chủ đề khớp bộ lọc hiện tại.
 * @returns {void}
 */
function renderEmptyState(total) {
  // Chỉ coi là "không khớp bộ lọc" khi dữ liệu gốc đã tải thành công.
  const isEmpty = !total && state.entries.length > 0;
  document.getElementById("topics-empty").hidden = !isEmpty;
}

/**
 * Kiểm tra người dùng có đang nhập từ khóa hoặc chọn ít nhất một nhóm lọc hay không.
 * @returns {boolean} True nếu bộ lọc đang khác trạng thái mặc định.
 */
function hasCustomFilter() {
  return Boolean(state.query) || state.selected.size > 0 || state.selectMultiple;
}

/**
 * Đồng bộ thuộc tính aria-pressed trên các nút nhóm và ẩn/hiện nút Xóa bộ lọc hợp lý.
 * @returns {void}
 */
function renderFilterState() {
  document.getElementById("select-multiple-groups").setAttribute("aria-pressed", String(state.selectMultiple));
  for (const button of document.querySelectorAll("#group-pills button[data-group]")) {
    const id = button.dataset.group;
    button.setAttribute("aria-pressed", String(id ? state.selected.has(id) : !state.selected.size));
  }
  // Ẩn nút Xóa bộ lọc ở khối tìm kiếm khi bảng rỗng đang hiện vì bảng rỗng đã có nút riêng tại chỗ.
  const emptyVisible = !document.getElementById("topics-empty").hidden;
  document.getElementById("reset-filters").hidden =
    emptyVisible || !hasCustomFilter();
}

/**
 * Chuyển sang trang mới khi bấm nút phân trang, sau đó đưa focus và cuộn về tiêu đề kết quả.
 * @param {MouseEvent} event - Sự kiện click trên thanh phân trang (hỗ trợ cả bàn phím).
 * @returns {void}
 */
function changePage(event) {
  const button = event.target.closest("button[data-page]");
  if (!button || button.disabled) return;
  state.page = Number(button.dataset.page);
  renderTopics();
  // Đưa focus tới #results-heading để người dùng bàn phím/screen reader tiếp tục từ đầu danh sách mới.
  const heading = document.getElementById("results-heading");
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: "start" });
}

/* ==========================================================================
   POPOVER THÔNG TIN GOOGLE SCHOLAR CỦA GIẢNG VIÊN (DESKTOP HOVER + MOBILE ?)
   ========================================================================== */

/**
 * Gắn event delegation cho danh sách chủ đề để hiện popover chỉ số Scholar khi hover tên giảng viên
 * (desktop) hoặc bấm nút dấu ? bên cạnh tên giảng viên (mobile).
 * @returns {void}
 */
function bindScholarPopover() {
  const listEl = document.getElementById("topics-list");
  if (!listEl) return;

  listEl.addEventListener("mouseover", handleLecturerHoverIn);
  listEl.addEventListener("mouseout", handleLecturerHoverOut);
  listEl.addEventListener("focusin", handleLecturerFocusIn);
  listEl.addEventListener("focusout", handleLecturerFocusOut);
  listEl.addEventListener("click", handleScholarHelpClick);

  document.addEventListener("click", handleOutsidePopoverClick, true);
  document.addEventListener("keydown", handlePopoverKeydown);
  window.addEventListener("pagehide", closeScholarPopover);
  window.addEventListener("pageshow", closeScholarPopover);
  window.addEventListener("scroll", handlePopoverScroll, { passive: true });
  window.addEventListener("resize", () => {
    if (scholarPopoverState.el && scholarPopoverState.trigger) {
      positionScholarPopover(scholarPopoverState.el, scholarPopoverState.trigger);
    }
  });
}

/**
 * Mở popover ở chế độ hover khi con trỏ đi vào tên giảng viên trên desktop.
 * @param {MouseEvent} event Sự kiện mouseover nổi bọt trên danh sách.
 * @returns {void}
 */
function handleLecturerHoverIn(event) {
  if (window.matchMedia("(hover: none)").matches) return;
  const link = event.target.closest(".topic-row__lecturer-link");
  if (!link) return;
  clearTimeout(scholarPopoverState.hideTimer);
  if (scholarPopoverState.trigger === link && scholarPopoverState.el) return;
  openScholarPopover(link, false);
}

/**
 * Hẹn đóng popover khi rời chuột khỏi tên giảng viên (cho phép di chuột vào khung popover).
 * @param {MouseEvent} event Sự kiện mouseout trên danh sách.
 * @returns {void}
 */
function handleLecturerHoverOut(event) {
  if (scholarPopoverState.pinned) return;
  const link = event.target.closest(".topic-row__lecturer-link");
  if (!link) return;
  scheduleCloseScholarPopover();
}

/**
 * Mở popover khi bàn phím điều hướng (focus-visible) vào liên kết tên giảng viên trên desktop.
 * @param {FocusEvent} event Sự kiện focusin.
 * @returns {void}
 */
function handleLecturerFocusIn(event) {
  if (window.matchMedia("(hover: none)").matches) return;
  const link = event.target.closest(".topic-row__lecturer-link");
  if (!link || !link.matches(":focus-visible")) return;
  clearTimeout(scholarPopoverState.hideTimer);
  openScholarPopover(link, false);
}

/**
 * Đóng popover khi focus rời khỏi tên giảng viên và không nằm trong popover.
 * @param {FocusEvent} event Sự kiện focusout.
 * @returns {void}
 */
function handleLecturerFocusOut(event) {
  if (scholarPopoverState.pinned) return;
  const next = event.relatedTarget;
  if (next && scholarPopoverState.el?.contains(next)) return;
  scheduleCloseScholarPopover();
}

/**
 * Bật/tắt popover ở chế độ ghim khi người dùng bấm nút ? (mobile), hoặc đóng sạch trước khi mở trang giảng viên.
 * @param {MouseEvent} event Sự kiện click trên danh sách.
 * @returns {void}
 */
function handleScholarHelpClick(event) {
  if (event.target.closest(".topic-row__lecturer-link")) {
    closeScholarPopover();
    return;
  }
  const btn = event.target.closest(".scholar-help-btn");
  if (!btn) return;
  event.preventDefault();
  event.stopPropagation();

  if (scholarPopoverState.trigger === btn && scholarPopoverState.el) {
    closeScholarPopover();
    btn.blur();
    return;
  }
  openScholarPopover(btn, true);
}

/**
 * Đóng popover khi bấm ra ngoài nút ? và khung popover:
 * (1) Bấm vào chính thẻ topic chứa tên giảng viên đó: chỉ đóng pop-up, gỡ highlight, tuyệt đối không xổ slide-down.
 * (2) Bấm vào thẻ topic khác hoặc vùng ngoài: đóng pop-up và gỡ highlight ở thẻ chứa nút ? gốc.
 * @param {MouseEvent} event Sự kiện click toàn cục (giai đoạn capture).
 * @returns {void}
 */
function handleOutsidePopoverClick(event) {
  if (!scholarPopoverState.el) return;
  if (scholarPopoverState.el.contains(event.target)) return;
  if (scholarPopoverState.trigger?.contains(event.target)) return;

  const originItem = scholarPopoverState.trigger?.closest(".topic-item");
  const clickedItem = event.target.closest?.(".topic-item");
  const isSameTopic = Boolean(originItem && clickedItem === originItem);

  closeScholarPopover();
  if (originItem && originItem.contains(document.activeElement)) {
    document.activeElement.blur();
  }

  if (isSameTopic) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/**
 * Đóng popover khi nhấn Escape và trả focus về nút kích hoạt nếu đang ở chế độ ghim.
 * @param {KeyboardEvent} event Sự kiện bàn phím toàn cục.
 * @returns {void}
 */
function handlePopoverKeydown(event) {
  if (event.key !== "Escape" || !scholarPopoverState.el) return;
  const trigger = scholarPopoverState.trigger;
  const wasPinned = scholarPopoverState.pinned;
  closeScholarPopover();
  if (wasPinned && trigger?.isConnected) {
    trigger.focus({ preventScroll: true });
  }
}

/**
 * Cập nhật vị trí hoặc ẩn popover hover khi người dùng cuộn trang.
 * @returns {void}
 */
function handlePopoverScroll() {
  if (!scholarPopoverState.el || !scholarPopoverState.trigger) return;
  if (!scholarPopoverState.pinned) {
    closeScholarPopover();
    return;
  }
  positionScholarPopover(scholarPopoverState.el, scholarPopoverState.trigger);
}

/**
 * Hẹn giờ đóng popover sau 180ms để người dùng có thể di chuột từ tên GV vào khung popover.
 * @returns {void}
 */
function scheduleCloseScholarPopover() {
  clearTimeout(scholarPopoverState.hideTimer);
  scholarPopoverState.hideTimer = window.setTimeout(() => {
    if (!scholarPopoverState.pinned) closeScholarPopover();
  }, 180);
}

/**
 * Đóng và gỡ hoàn toàn popover Scholar khỏi DOM, đồng bộ lại thuộc tính aria-expanded.
 * @returns {void}
 */
function closeScholarPopover() {
  clearTimeout(scholarPopoverState.hideTimer);
  if (scholarPopoverState.trigger?.classList.contains("scholar-help-btn")) {
    scholarPopoverState.trigger.setAttribute("aria-expanded", "false");
  }
  scholarPopoverState.trigger?.removeAttribute("aria-describedby");
  scholarPopoverState.el?.remove();
  scholarPopoverState.el = null;
  scholarPopoverState.trigger = null;
  scholarPopoverState.pinned = false;
}

/**
 * Tạo và hiển thị khung popover chỉ số Google Scholar cạnh phần tử kích hoạt.
 * @param {HTMLElement} trigger Liên kết tên giảng viên hoặc nút ?.
 * @param {boolean} pinned True nếu mở bằng click nút ? (giữ mở đến khi đóng thủ công).
 * @returns {void}
 */
function openScholarPopover(trigger, pinned) {
  closeScholarPopover();
  const email = trigger.dataset.lecturerEmail || "";
  const lecturer = state.lecturersByEmail.get(email) || null;
  const displayName = lecturer?.name || trigger.closest(".topic-row__lecturer-wrap")?.querySelector(".topic-row__lecturer-link")?.textContent || "Giảng viên";
  const info = extractLecturerScholarInfo(lecturer);

  const popover = buildScholarPopoverElement(displayName, info, pinned);
  document.body.append(popover);

  scholarPopoverState.el = popover;
  scholarPopoverState.trigger = trigger;
  scholarPopoverState.pinned = pinned;

  if (trigger.classList.contains("scholar-help-btn")) {
    trigger.setAttribute("aria-expanded", "true");
  }
  trigger.setAttribute("aria-describedby", popover.id);

  popover.addEventListener("mouseenter", () => clearTimeout(scholarPopoverState.hideTimer));
  popover.addEventListener("mouseleave", () => {
    if (!scholarPopoverState.pinned) scheduleCloseScholarPopover();
  });

  positionScholarPopover(popover, trigger);
}

/**
 * Dựng nội dung DOM an toàn cho popover thông tin Scholar; hiển thị "Chưa có dữ liệu" khi trống.
 * @param {string} displayName Tên giảng viên hiển thị ở tiêu đề popover.
 * @param {object} info Dữ liệu Scholar đã trích xuất từ extractLecturerScholarInfo.
 * @param {boolean} showCloseButton Có hiển thị nút đóng × (dùng cho chế độ ghim mobile) hay không.
 * @returns {HTMLDivElement} Phần tử popover hoàn chỉnh.
 */
function buildScholarPopoverElement(displayName, info, showCloseButton) {
  const box = element("div", "scholar-popover");
  box.id = "lecturer-scholar-popover";
  box.setAttribute("role", showCloseButton ? "dialog" : "tooltip");
  box.setAttribute("aria-label", "Thông tin nghiên cứu của " + displayName);

  const header = element("div", "scholar-popover__header");
  header.append(element("p", "scholar-popover__name", displayName));
  if (showCloseButton) {
    const closeBtn = element("button", "scholar-popover__close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Đóng thông tin Scholar");
    closeBtn.addEventListener("click", () => {
      const trigger = scholarPopoverState.trigger;
      closeScholarPopover();
      trigger?.focus({ preventScroll: true });
    });
    header.append(closeBtn);
  }
  box.append(header);

  if (!info.hasData) {
    box.append(element("p", "scholar-popover__empty", "Chưa có dữ liệu"));
    return box;
  }

  // Hàng các chỉ số Scholar (chỉ hiển thị các chỉ số có số thật, bảo toàn số 0).
  const metricPairs = [
    ["h-index", info.hIndex],
    ["Trích dẫn", info.citationCount],
    ["Công bố", info.publicationCount],
  ].filter(([, val]) => val !== null);

  if (metricPairs.length === 0 && info.i10Index !== null) {
    metricPairs.push(["i10-index", info.i10Index]);
  }

  if (metricPairs.length > 0) {
    const grid = element("div", "scholar-popover__metrics");
    grid.style.gridTemplateColumns = `repeat(${metricPairs.length}, minmax(0, 1fr))`;
    for (const [label, value] of metricPairs) {
      const cell = element("div", "scholar-popover__metric");
      cell.append(
        element("span", "scholar-popover__metric-val", String(value)),
        element("span", "scholar-popover__metric-lbl", label),
      );
      grid.append(cell);
    }
    box.append(grid);
  }

  // Nhãn phòng Lab nếu giảng viên đã có thông tin labs[].
  if (info.labs.length > 0) {
    const labsWrap = element("div", "scholar-popover__labs");
    for (const lab of info.labs) {
      if (lab.url) {
        const labLink = externalLink(lab.name, lab.url);
        if (labLink) {
          labLink.className = "badge badge--subject";
          labsWrap.append(labLink);
        }
      } else {
        labsWrap.append(element("span", "badge badge--subject", lab.name));
      }
    }
    box.append(labsWrap);
  }

  // Chân popover: link Google Scholar an toàn và ngày cập nhật.
  if (info.scholarUrl || info.orcidUrl || info.sourceUrl || info.asOf) {
    const footer = element("div", "scholar-popover__footer");
    if (info.scholarUrl) {
      const scholarLink = externalLink("Google Scholar ↗", info.scholarUrl);
      if (scholarLink) footer.append(scholarLink);
    }
    if (info.orcidUrl) {
      const orcidLink = externalLink("ORCID ↗", info.orcidUrl);
      if (orcidLink) footer.append(orcidLink);
    }
    if (info.sourceUrl && info.sourceUrl !== info.scholarUrl) {
      const sourceLink = externalLink("Nguồn chỉ số ↗", info.sourceUrl);
      if (sourceLink) footer.append(sourceLink);
    }
    if (info.asOf) {
      footer.append(element("span", "", "Cập nhật: " + info.asOf));
    }
    box.append(footer);
  }

  return box;
}

/**
 * Định vị popover gần nút kích hoạt: ưu tiên hiện ở PHÍA TRÊN để không che nội dung bên dưới,
 * chỉ tự lật xuống dưới khi gần mép trên viewport.
 * @param {HTMLElement} popover Phần tử popover đã gắn vào body.
 * @param {HTMLElement} trigger Phần tử kích hoạt.
 * @returns {void}
 */
function positionScholarPopover(popover, trigger) {
  const rect = trigger.getBoundingClientRect();
  const bounds = popover.getBoundingClientRect();
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - bounds.width - 12));
  const fitsAbove = rect.top - bounds.height - 8 >= 12;
  const top = fitsAbove
    ? rect.top - bounds.height - 8
    : Math.min(window.innerHeight - bounds.height - 12, rect.bottom + 8);
  popover.style.left = left + "px";
  popover.style.top = top + "px";
}
