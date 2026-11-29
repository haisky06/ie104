/**
 * @file inline-roadmap.js
 * @description Bộ dựng sơ đồ lộ trình kiến thức ngang (mở sẵn toàn bộ) nhúng trực tiếp
 * bên dưới thẻ chủ đề ở trang Khám phá chủ đề (tách lớp layer 2 liền kề thẻ topic).
 */
import { countTopicNodes, element } from "./data.js";

const INLINE_CONFIG = {
  MIN_COL_GAP: 72,
  NODE_MARGIN_Y: 22,
  START_X: 32,
  START_Y: 32,
  MIN_ZOOM: 0.08,
  MAX_ZOOM: 2.0,
  ZOOM_STEP: 0.2,
  DRAG_THRESHOLD: 6,
  FIT_PADDING: 12,
};

let drawerInstanceCounter = 0;

/**
 * Dựng panel lộ trình xổ xuống gắn liền bên dưới một thẻ chủ đề ở trang Khám phá.
 * @param {{group: object, topic: object}} entry Cặp nhóm và chủ đề nguồn.
 * @param {{tone: string, savedView?: object, onChange: (view: object) => void}} options Màu theo nhóm và trạng thái sơ đồ.
 * @returns {{element: HTMLElement, mount: () => void, dispose: () => void}} Bộ điều khiển panel lộ trình.
 */
export function createInlineRoadmapDrawer(entry, options) {
  const { topic } = entry;
  const { tone, savedView, onChange } = options;
  const instanceId = ++drawerInstanceCounter;
  const markerId = `inline-roadmap-arrow-${instanceId}`;

  const drawer = element("div", "topic-inline-roadmap");
  drawer.id = `inline-roadmap-${instanceId}`;
  drawer.dataset.domainTone = tone;
  drawer.setAttribute("role", "region");
  drawer.setAttribute("aria-label", "Lộ trình kiến thức nền của " + topic.name);

  const collapseWrap = element("div", "topic-inline-roadmap__collapse");
  const inner = element("div", "topic-inline-roadmap__inner");

  // Thanh đầu panel: tiêu đề lớp 2 + công cụ thu phóng.
  const bar = element("div", "topic-inline-roadmap__bar");
  const titleWrap = element("div", "topic-inline-roadmap__heading");
  titleWrap.append(element("span", "topic-inline-roadmap__title", "Lộ trình"));
  const { nodeCount } = countTopicNodes(Array.isArray(topic.keywords) ? topic.keywords : []);
  const count = element("span", "topic-inline-roadmap__count", nodeCount + " mục kiến thức");
  titleWrap.append(count);

  const controls = element("div", "topic-inline-roadmap__controls");
  const btnZoomOut = createControlButton("−", "Thu nhỏ sơ đồ");
  const btnFit = createControlButton("Vừa khung", "Vừa khung", "topic-inline-roadmap__btn--text");
  const btnZoomIn = createControlButton("+", "Phóng to sơ đồ");

  controls.append(btnZoomOut, btnFit, btnZoomIn);
  bar.append(titleWrap, controls);

  // Sân khấu sơ đồ ngang.
  const viewport = element("div", "inline-roadmap__viewport");
  viewport.dataset.domainTone = tone;

  const stage = element("div", "inline-roadmap__stage");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "inline-roadmap__svg");
  svg.setAttribute("aria-hidden", "true");
  const linksGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
  svg.append(createArrowDefs(markerId), linksGroup);

  const nodesLayer = element("div", "inline-roadmap__nodes");
  stage.append(svg, nodesLayer);
  viewport.append(stage);

  inner.append(bar, viewport);
  collapseWrap.append(inner);
  drawer.append(collapseWrap);

  // Trạng thái riêng của từng panel lộ trình inline.
  const collapsed = new Set(savedView?.collapsed);
  const localState = {
    rootNode: buildExpandedTree(topic, collapsed),
    panX: savedView?.panX ?? 24,
    panY: savedView?.panY ?? 24,
    scale: savedView?.scale ?? 1,
    manualView: savedView?.manualView ?? false,
    bounds: null,
    width: 0,
    mounted: false,
    isDragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    originPanX: 0,
    originPanY: 0,
    moved: false,
  };
  const listeners = new AbortController();
  const observer = new ResizeObserver(handleViewportResize);

  btnZoomOut.addEventListener("click", (e) => {
    e.stopPropagation();
    zoomBy(-INLINE_CONFIG.ZOOM_STEP);
  });
  btnZoomIn.addEventListener("click", (e) => {
    e.stopPropagation();
    zoomBy(INLINE_CONFIG.ZOOM_STEP);
  });
  btnFit.addEventListener("click", (e) => {
    e.stopPropagation();
    fitToViewport();
    saveView();
  });

  bindViewportPan();

  /**
   * Tạo nút điều khiển chuẩn kích thước tối thiểu 36px trên thanh công cụ inline.
   * @param {string} label Nhãn nút.
   * @param {string} ariaLabel Mô tả trợ năng.
   * @param {string} [extraClass=""] Lớp CSS bổ sung.
   * @returns {HTMLButtonElement} Phần tử button.
   */
  function createControlButton(label, ariaLabel, extraClass = "") {
    const btn = element("button", "topic-inline-roadmap__btn" + (extraClass ? " " + extraClass : ""), label);
    btn.type = "button";
    btn.setAttribute("aria-label", ariaLabel);
    return btn;
  }

  /**
   * Tạo và định vị toàn bộ cây lộ trình mở sẵn; gọi một lần khi panel bắt đầu mở.
   * @returns {void}
   */
  function mount() {
    if (localState.mounted) return;
    localState.mounted = true;
    if (!localState.rootNode.children.length) {
      controls.hidden = true;
      viewport.classList.add("inline-roadmap__viewport--empty");
      viewport.replaceChildren(
        element("p", "inline-roadmap__empty", "Chủ đề này chưa có dữ liệu lộ trình kiến thức nền."),
      );
      return;
    }
    renderTree(!localState.manualView);
    observer.observe(viewport);
  }

  /** Ngừng theo dõi kích thước và thao tác kéo sau khi bỏ panel. @returns {void} */
  function dispose() {
    observer.disconnect();
    listeners.abort();
  }

  /** Lưu nhánh thu gọn và tọa độ hiện tại của sơ đồ. @returns {void} */
  function saveView() {
    const { scale, panX, panY, manualView } = localState;
    onChange({ collapsed: [...collapsed], scale, panX, panY, manualView });
  }

  /**
   * Dựng DOM các node đang mở, đo kích thước thật, xếp cột ngang, vẽ đường cong và căn vừa khung.
   * @param {boolean} [shouldFit=false] Có căn vừa toàn bộ sơ đồ vào viewport hay không.
   * @returns {void}
   */
  function renderTree(shouldFit = false) {
    const { visibleNodes, links } = collectVisible(localState.rootNode);
    const fragment = document.createDocumentFragment();
    for (const node of visibleNodes) {
      node.domElement = createNodeElement(node);
      fragment.append(node.domElement);
    }
    nodesLayer.replaceChildren(fragment);
    linksGroup.replaceChildren();

    // Panel đã được gắn vào DOM khi mount(), nên đo được cả các nhãn nhiều dòng.
    for (const node of visibleNodes) {
      node.width = node.domElement.offsetWidth || 180;
      node.height = node.domElement.offsetHeight || 40;
    }

    const columns = groupByDepth(visibleNodes);
    const rightEdges = positionColumns(localState.rootNode, columns);
    positionRows(localState.rootNode, columns);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = 0;
    let maxY = 0;

    for (const node of visibleNodes) {
      const top = node.y - node.height / 2;
      node.domElement.style.left = node.x + "px";
      node.domElement.style.top = top + "px";
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, top);
      maxX = Math.max(maxX, node.x + node.width);
      maxY = Math.max(maxY, top + node.height);
    }

    const canvasW = Math.max(maxX, rightEdges[rightEdges.length - 1] || 400) + 60;
    const canvasH = maxY + 60;
    svg.setAttribute("width", String(canvasW));
    svg.setAttribute("height", String(canvasH));
    svg.setAttribute("viewBox", `0 0 ${canvasW} ${canvasH}`);
    localState.bounds = { minX, minY, maxX, maxY };

    drawBezierLinks(linksGroup, links, markerId);
    updateViewportHeight();
    if (shouldFit) fitToViewport();
    else applyTransform();
  }

  /**
   * Dựng thẻ DOM cho một node kiến thức trong sơ đồ inline.
   * @param {object} node Node dữ liệu trong cây lộ trình.
   * @returns {HTMLDivElement} Phần tử node.
   */
  function createNodeElement(node) {
    const levelClass = getNodeLevelClass(node);
    const wrap = element("div", `inline-roadmap__node ${levelClass}`);
    wrap.append(element("span", "inline-roadmap__card", node.name));

    if (!node.isRoot && node.children.length > 0) {
      const toggle = element("button", "inline-roadmap__toggle", node.collapsed ? "+" : "−");
      toggle.type = "button";
      toggle.setAttribute(
        "aria-label",
        (node.collapsed ? "Mở rộng nhánh " : "Thu gọn nhánh ") + node.name,
      );
      toggle.setAttribute("aria-expanded", String(!node.collapsed));
      toggle.addEventListener("click", (event) => {
        event.stopPropagation();
        node.collapsed = !node.collapsed;
        if (node.collapsed) collapsed.add(node.id);
        else collapsed.delete(node.id);
        renderTree(!localState.manualView);
        node.domElement.querySelector(".inline-roadmap__toggle").focus({ preventScroll: true });
        saveView();
      });
      wrap.append(toggle);
    }

    return wrap;
  }

  /** Tính chiều cao cần thiết sau khi vừa chiều ngang trên thiết bị nhỏ. @returns {void} */
  function updateViewportHeight() {
    const { minX, minY, maxX, maxY } = localState.bounds;
    const width = viewport.clientWidth;
    const padding = INLINE_CONFIG.FIT_PADDING * 2;
    const widthScale = Math.min(1, Math.max(1, width - padding) / (maxX - minX));
    localState.width = width;
    viewport.style.setProperty("--inline-roadmap-height", Math.ceil((maxY - minY) * widthScale + padding) + "px");
  }

  /** Tính lại khung sơ đồ khi chiều rộng khả dụng thay đổi. @returns {void} */
  function handleViewportResize() {
    if (!localState.bounds || localState.width === viewport.clientWidth || !viewport.clientWidth) return;
    updateViewportHeight();
    if (!localState.manualView) fitToViewport();
  }

  /** Căn vừa toàn bộ sơ đồ đang mở vào khung. @returns {void} */
  function fitToViewport() {
    if (!localState.bounds) return;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    if (!vw || !vh) return;

    const { minX, minY, maxX, maxY } = localState.bounds;
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const pad = INLINE_CONFIG.FIT_PADDING;
    const scaleX = (vw - pad * 2) / contentW;
    const scaleY = (vh - pad * 2) / contentH;
    localState.scale = Math.max(INLINE_CONFIG.MIN_ZOOM, Math.min(1, scaleX, scaleY));
    localState.panX = (vw - contentW * localState.scale) / 2 - minX * localState.scale;
    localState.panY = (vh - contentH * localState.scale) / 2 - minY * localState.scale;
    localState.manualView = false;
    applyTransform();
  }

  /**
   * Phóng to hoặc thu nhỏ sơ đồ giữ nguyên tâm viewport.
   * @param {number} delta Độ lệch tỉ lệ zoom.
   * @returns {void}
   */
  function zoomBy(delta) {
    const next = Math.max(
      INLINE_CONFIG.MIN_ZOOM,
      Math.min(INLINE_CONFIG.MAX_ZOOM, localState.scale + delta),
    );
    if (next === localState.scale) return;
    const cx = viewport.clientWidth / 2;
    const cy = viewport.clientHeight / 2;
    const ratio = next / localState.scale;
    localState.panX = cx - (cx - localState.panX) * ratio;
    localState.panY = cy - (cy - localState.panY) * ratio;
    localState.scale = next;
    localState.manualView = true;
    applyTransform();
    saveView();
  }

  /**
   * Áp dụng transform dịch chuyển & thu phóng lên sân khấu sơ đồ.
   * @returns {void}
   */
  function applyTransform() {
    stage.style.transform = `translate3d(${localState.panX}px, ${localState.panY}px, 0) scale(${localState.scale})`;
  }

  /**
   * Gắn thao tác kéo pan 2 chiều (1 ngón/chuột) và chụm 2 ngón để thu phóng trên vùng sân khấu inline.
   * @returns {void}
   */
  function bindViewportPan() {
    const activePointers = new Map();
    let isPinching = false;
    let pinchStartDist = 1;
    let pinchStartScale = 1;
    let pinchWorldX = 0;
    let pinchWorldY = 0;

    /** Đọc khoảng cách và trung điểm giữa hai con trỏ. @returns {{dist: number, midX: number, midY: number}} Tọa độ và khoảng cách. */
    function getPinchGeometry() {
      const [p1, p2] = [...activePointers.values()];
      const rect = viewport.getBoundingClientRect();
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;
      return { dist, midX, midY };
    }

    /**
     * Bắt đầu thao tác kéo sơ đồ với một con trỏ.
     * @param {number} pointerId Mã con trỏ.
     * @param {{x: number, y: number}} pos Tọa độ hiện tại.
     * @param {boolean} [alreadyMoved=false] Đã kéo từ thao tác chụm hay chưa.
     * @returns {void}
     */
    function startSinglePan(pointerId, pos, alreadyMoved = false) {
      localState.isDragging = true;
      localState.pointerId = pointerId;
      localState.startX = pos.x;
      localState.startY = pos.y;
      localState.originPanX = localState.panX;
      localState.originPanY = localState.panY;
      localState.moved = alreadyMoved;
    }

    viewport.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.target.closest(".inline-roadmap__toggle")) return;

      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (activePointers.size === 1) {
        startSinglePan(event.pointerId, { x: event.clientX, y: event.clientY }, false);
      } else if (activePointers.size === 2) {
        isPinching = true;
        localState.isDragging = false;
        const prevId = localState.pointerId;
        localState.pointerId = null;
        localState.moved = true;
        viewport.classList.remove("inline-roadmap__viewport--dragging");
        try {
          if (prevId !== null && viewport.hasPointerCapture?.(prevId)) {
            viewport.releasePointerCapture(prevId);
          }
        } catch {
          // Bỏ qua nếu không thể nhả pointer capture
        }
        const { dist, midX, midY } = getPinchGeometry();
        pinchStartDist = dist;
        pinchStartScale = localState.scale;
        pinchWorldX = (midX - localState.panX) / localState.scale;
        pinchWorldY = (midY - localState.panY) / localState.scale;
      }
    });

    window.addEventListener("pointermove", (event) => {
      if (!activePointers.has(event.pointerId)) return;
      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (isPinching && activePointers.size >= 2) {
        const { dist, midX, midY } = getPinchGeometry();
        const nextScale = Math.min(
          Math.max(pinchStartScale * (dist / pinchStartDist), INLINE_CONFIG.MIN_ZOOM),
          INLINE_CONFIG.MAX_ZOOM,
        );
        localState.scale = nextScale;
        localState.panX = midX - pinchWorldX * nextScale;
        localState.panY = midY - pinchWorldY * nextScale;
        localState.manualView = true;
        applyTransform();
        return;
      }

      if (!localState.isDragging || event.pointerId !== localState.pointerId) return;
      const dx = event.clientX - localState.startX;
      const dy = event.clientY - localState.startY;
      if (!localState.moved && Math.hypot(dx, dy) >= INLINE_CONFIG.DRAG_THRESHOLD) {
        localState.moved = true;
        viewport.classList.add("inline-roadmap__viewport--dragging");
        if (event.pointerType === "mouse") {
          try {
            viewport.setPointerCapture(event.pointerId);
          } catch {
            // Bỏ qua nếu trình duyệt không hỗ trợ capture trong ngữ cảnh hiện tại.
          }
        }
      }
      if (localState.moved) {
        localState.panX = localState.originPanX + dx;
        localState.panY = localState.originPanY + dy;
        localState.manualView = true;
        applyTransform();
      }
    }, { signal: listeners.signal });

    /**
     * Kết thúc thao tác kéo/chụm và lưu khung nhìn đã chỉnh.
     * @param {PointerEvent} event Sự kiện nhấc hoặc hủy con trỏ.
     * @returns {void}
     */
    const endDrag = (event) => {
      if (event?.pointerId !== undefined) {
        activePointers.delete(event.pointerId);
      }

      if (isPinching) {
        if (activePointers.size >= 2) return;
        isPinching = false;
        if (activePointers.size === 1) {
          const [remId, remPos] = activePointers.entries().next().value;
          startSinglePan(remId, remPos, true);
          return;
        }
        localState.isDragging = false;
        localState.pointerId = null;
        viewport.classList.remove("inline-roadmap__viewport--dragging");
        if (localState.manualView) saveView();
        localState.moved = false;
        return;
      }

      if (!localState.isDragging || event.pointerId !== localState.pointerId) return;
      localState.isDragging = false;
      localState.pointerId = null;
      viewport.classList.remove("inline-roadmap__viewport--dragging");
      if (localState.moved) {
        saveView();
        localState.moved = false;
      }
    };

    window.addEventListener("pointerup", endDrag, { signal: listeners.signal });
    window.addEventListener("pointercancel", endDrag, { signal: listeners.signal });
  }

  return {
    element: drawer,
    mount,
    dispose,
  };
}

/**
 * Chuyển chủ đề nguồn thành cây và khôi phục trạng thái các nhánh đã thu gọn.
 * @param {object} topic Chủ đề nguồn từ research-data.json.
 * @param {Set<number>} collapsed Chỉ số nhánh đã thu gọn theo thứ tự trong cây nguồn.
 * @returns {object} Node gốc của cây lộ trình.
 */
function buildExpandedTree(topic, collapsed) {
  let counter = 1;
  const root = {
    id: 0,
    name: topic.name,
    depth: 0,
    isRoot: true,
    collapsed: false,
    children: [],
  };

  /**
   * Chuyển một mục kiến thức và các mục con sang cây vẽ.
   * @param {object} kw Mục kiến thức nguồn.
   * @param {number} depth Độ sâu theo cột.
   * @returns {object} Node của cây vẽ.
   */
  function convert(kw, depth) {
    const id = counter++;
    const node = {
      id,
      name: kw.name || "",
      depth,
      isRoot: false,
      collapsed: collapsed.has(id),
      children: [],
    };
    if (Array.isArray(kw.children)) {
      for (const child of kw.children) {
        node.children.push(convert(child, depth + 1));
      }
    }
    return node;
  }

  const keywords = Array.isArray(topic.keywords) ? topic.keywords : [];
  for (const kw of keywords) {
    root.children.push(convert(kw, 1));
  }
  return root;
}

/**
 * Thu thập các node và cạnh nối đang hiển thị của cây.
 * @param {object} rootNode Node gốc.
 * @returns {{visibleNodes: object[], links: Array<{parent: object, child: object}>}} Danh sách node và đường nối.
 */
function collectVisible(rootNode) {
  const visibleNodes = [];
  const links = [];
  /** Duyệt nhánh đang hiện. @param {object} node Node hiện tại. @returns {void} */
  function walk(node) {
    visibleNodes.push(node);
    if (!node.collapsed && node.children.length > 0) {
      for (const child of node.children) {
        links.push({ parent: node, child });
        walk(child);
      }
    }
  }
  walk(rootNode);
  return { visibleNodes, links };
}

/**
 * Gom các node theo độ sâu cột.
 * @param {object[]} nodes Danh sách node đang hiển thị.
 * @returns {object[][]} Mảng cột theo độ sâu.
 */
function groupByDepth(nodes) {
  const cols = [];
  for (const node of nodes) {
    if (!cols[node.depth]) cols[node.depth] = [];
    cols[node.depth].push(node);
  }
  return cols;
}

/**
 * Xếp tọa độ ngang của các cột từ trái sang phải.
 * @param {object} rootNode Node gốc.
 * @param {object[][]} columns Các cột node.
 * @returns {number[]} Mép phải lớn nhất của mỗi cột.
 */
function positionColumns(rootNode, columns) {
  const rightEdges = [];
  rootNode.x = INLINE_CONFIG.START_X;
  rightEdges[0] = rootNode.x + rootNode.width;

  for (let d = 1; d < columns.length; d++) {
    const x = (rightEdges[d - 1] || 220) + INLINE_CONFIG.MIN_COL_GAP;
    let right = x;
    for (const node of columns[d]) {
      node.x = x;
      right = Math.max(right, x + node.width);
    }
    rightEdges[d] = right;
  }
  return rightEdges;
}

/**
 * Xếp tọa độ dọc cho toàn bộ cây và xử lý chống chồng lấn cùng cột.
 * @param {object} rootNode Node gốc.
 * @param {object[][]} columns Các cột node.
 * @returns {void}
 */
function positionRows(rootNode, columns) {
  computeSpan(rootNode);
  assignRows(rootNode, INLINE_CONFIG.START_Y);
  resolveOverlaps(columns);
  centerParents(rootNode);
}

/** Tính chiều cao tối thiểu cho nhánh. @param {object} node Gốc của nhánh. @returns {number} Chiều cao. */
function computeSpan(node) {
  let childrenSpan = 0;
  if (!node.collapsed) {
    for (const child of node.children) childrenSpan += computeSpan(child);
  }
  node.span = Math.max(childrenSpan, node.height + INLINE_CONFIG.NODE_MARGIN_Y);
  return node.span;
}

/**
 * Xếp các nhánh con từ trên xuống và căn node cha theo tâm các nhánh con.
 * @param {object} node Gốc của nhánh.
 * @param {number} startY Tọa độ trên cùng của vùng dành cho nhánh.
 * @returns {void}
 */
function assignRows(node, startY) {
  if (node.collapsed || !node.children.length) {
    node.y = startY + node.span / 2;
    return;
  }
  let nextY = startY;
  for (const child of node.children) {
    assignRows(child, nextY);
    nextY += child.span;
  }
  node.y = (node.children[0].y + node.children[node.children.length - 1].y) / 2;
}

/** Tách các node bị chồng lấn trong từng cột. @param {object[][]} columns Danh sách cột. @returns {void} */
function resolveOverlaps(columns) {
  for (const col of columns) {
    const ordered = [...col].sort((a, b) => a.y - b.y);
    for (let i = 1; i < ordered.length; i++) {
      const prev = ordered[i - 1];
      const curr = ordered[i];
      const overlap =
        prev.y + prev.height / 2 + INLINE_CONFIG.NODE_MARGIN_Y - (curr.y - curr.height / 2);
      if (overlap > 0) shiftSubtree(curr, overlap);
    }
  }
}

/**
 * Dời cả nhánh theo chiều dọc.
 * @param {object} node Gốc của nhánh.
 * @param {number} offset Khoảng cách theo trục dọc.
 * @returns {void}
 */
function shiftSubtree(node, offset) {
  node.y += offset;
  if (!node.collapsed) {
    for (const child of node.children) shiftSubtree(child, offset);
  }
}

/** Căn lại node cha sau khi tránh chồng lấn. @param {object} node Gốc của nhánh. @returns {void} */
function centerParents(node) {
  if (node.collapsed || !node.children.length) return;
  for (const child of node.children) centerParents(child);
  node.y = (node.children[0].y + node.children[node.children.length - 1].y) / 2;
}

/**
 * Tạo định nghĩa đầu mũi tên SVG riêng cho mỗi instance drawer.
 * @param {string} markerId ID duy nhất của marker.
 * @returns {SVGDefsElement} Phần tử defs SVG.
 */
function createArrowDefs(markerId) {
  const ns = "http://www.w3.org/2000/svg";
  const defs = document.createElementNS(ns, "defs");
  const marker = document.createElementNS(ns, "marker");
  marker.id = markerId;
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "9");
  marker.setAttribute("refY", "5");
  marker.setAttribute("markerWidth", "6");
  marker.setAttribute("markerHeight", "6");
  marker.setAttribute("orient", "auto");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M 0 1.5 L 10 5 L 0 8.5 z");
  path.setAttribute("fill", "currentColor");
  marker.append(path);
  defs.append(marker);
  return defs;
}

/**
 * Vẽ các đường cong Bezier nối từ kiến thức tiên quyết (con) về kiến thức đích (cha).
 * @param {SVGGElement} group Nhóm SVG chứa đường nối.
 * @param {Array<{parent: object, child: object}>} links Danh sách liên kết.
 * @param {string} markerId ID mũi tên.
 * @returns {void}
 */
function drawBezierLinks(group, links, markerId) {
  const ns = "http://www.w3.org/2000/svg";
  const frag = document.createDocumentFragment();
  for (const { parent, child } of links) {
    const startX = child.x;
    const startY = child.y;
    const endX = parent.x + parent.width + 2;
    const endY = parent.y;
    const midX = (startX + endX) / 2;
    const path = document.createElementNS(ns, "path");
    path.setAttribute("class", "inline-roadmap__curve");
    path.setAttribute("d", `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`);
    path.setAttribute("marker-end", `url(#${markerId})`);
    frag.append(path);
  }
  group.replaceChildren(frag);
}

/** Lấy lớp CSS theo cấp của node. @param {object} node Node đang dựng. @returns {string} Lớp CSS. */
function getNodeLevelClass(node) {
  if (node.isRoot) return "inline-roadmap__node--root";
  if (node.depth === 1) return "inline-roadmap__node--pillar";
  if (!node.children.length) return "inline-roadmap__node--leaf";
  return "inline-roadmap__node--intermediate";
}
