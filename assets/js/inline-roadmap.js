/**
 * @file inline-roadmap.js
 * @description Bộ dựng sơ đồ lộ trình kiến thức ngang (mở sẵn toàn bộ) nhúng trực tiếp
 * bên dưới thẻ chủ đề ở trang Khám phá chủ đề (tách lớp layer 2 liền kề thẻ topic).
 */
import { countTopicNodes, createSubjectBadge, element } from "./data.js";

const INLINE_CONFIG = {
  MIN_COL_GAP: 72,
  NODE_MARGIN_Y: 22,
  START_X: 32,
  START_Y: 32,
  MIN_ZOOM: 0.15,
  MAX_ZOOM: 2.0,
  ZOOM_STEP: 0.2,
  DRAG_THRESHOLD: 6,
};

let drawerInstanceCounter = 0;

/**
 * Dựng panel lộ trình xổ xuống gắn liền bên dưới một thẻ chủ đề ở trang Khám phá.
 * @param {{group: object, topic: object}} entry Cặp nhóm và chủ đề nguồn.
 * @param {{tone: string, courseCodes: Set<string>}} options Màu theo nhóm chủ đề.
 * @returns {{element: HTMLElement, mount: () => void, refit: () => void}} Bộ điều khiển panel lộ trình.
 */
export function createInlineRoadmapDrawer(entry, options) {
  const { topic } = entry;
  const { tone, courseCodes } = options;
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
  const hint = element("p", "topic-inline-roadmap__hint", "Chọn một ô kiến thức để xem mô tả và môn gợi ý.");
  titleWrap.append(count, hint);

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

  // Mô tả và môn học của ô kiến thức đang chọn.
  const detailPanel = element("div", "inline-roadmap__detail");
  detailPanel.id = drawer.id + "-detail";
  detailPanel.hidden = true;
  detailPanel.addEventListener("keydown", handleDetailKey);
  inner.append(bar, viewport, detailPanel);
  collapseWrap.append(inner);
  drawer.append(collapseWrap);

  // Trạng thái riêng của từng panel lộ trình inline.
  const localState = {
    rootNode: buildExpandedTree(topic, instanceId),
    selectedNode: null,
    panX: 24,
    panY: 24,
    scale: 1,
    bounds: null,
    mounted: false,
    isDragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    originPanX: 0,
    originPanY: 0,
    moved: false,
  };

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
  });

  bindViewportPan();
  collapseWrap.addEventListener("transitionend", (event) => {
    if (event.target === collapseWrap && event.propertyName === "grid-template-rows") {
      fitToViewport();
    }
  });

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
    if (!localState.rootNode.children.length) {
      controls.hidden = true;
      hint.hidden = true;
      viewport.replaceChildren(
        element("p", "inline-roadmap__empty", "Chủ đề này chưa có dữ liệu lộ trình kiến thức nền."),
      );
      localState.mounted = true;
      return;
    }
    if (!localState.mounted) {
      localState.mounted = true;
      renderTree(true);
    } else {
      requestAnimationFrame(() => fitToViewport());
    }
  }

  /**
   * Dựng DOM các node đang mở, đo kích thước thật, xếp cột ngang, vẽ đường cong và căn vừa khung.
   * @param {boolean} [shouldFit=false] Có căn vừa toàn bộ sơ đồ vào viewport hay không.
   * @returns {void}
   */
  function renderTree(shouldFit = false) {
    const { visibleNodes, links } = collectVisible(localState.rootNode);
    if (localState.selectedNode && !visibleNodes.includes(localState.selectedNode)) closeNodeDetail();
    const fragment = document.createDocumentFragment();
    for (const node of visibleNodes) {
      node.domElement = createNodeElement(node);
      fragment.append(node.domElement);
    }
    nodesLayer.replaceChildren(fragment);
    linksGroup.replaceChildren();

    requestAnimationFrame(() => {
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
      if (shouldFit) fitToViewport();
      else applyTransform();
    });
  }

  /**
   * Dựng thẻ DOM cho một node kiến thức trong sơ đồ inline.
   * @param {object} node Node dữ liệu trong cây lộ trình.
   * @returns {HTMLDivElement} Phần tử node.
   */
  function createNodeElement(node) {
    const levelClass = getNodeLevelClass(node);
    const wrap = element("div", `inline-roadmap__node ${levelClass}`);
    if (localState.selectedNode?.id === node.id) {
      wrap.classList.add("inline-roadmap__node--selected");
    }

    const cardBtn = element("button", "inline-roadmap__card", node.name);
    cardBtn.type = "button";
    cardBtn.setAttribute("aria-controls", detailPanel.id);
    cardBtn.setAttribute("aria-expanded", String(localState.selectedNode?.id === node.id));
    cardBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (localState.moved) return;
      selectNode(node);
    });
    wrap.append(cardBtn);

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
        renderTree(false);
        node.domElement.querySelector(".inline-roadmap__toggle").focus();
      });
      wrap.append(toggle);
    }

    return wrap;
  }

  /**
   * Chọn một node và hiển thị tóm tắt đầu ra kỳ vọng + môn học gợi ý ngay bên dưới sơ đồ.
   * @param {object} node Node vừa được bấm.
   * @returns {void}
   */
  function selectNode(node) {
    if (localState.selectedNode?.id === node.id) {
      closeNodeDetail();
      return;
    }
    localState.selectedNode = node;
    updateSelectedClass();

    const frag = document.createDocumentFragment();
    const head = element("div", "inline-roadmap__detail-head");
    head.append(
      element("span", "badge inline-roadmap__detail-level", getNodeLevelLabel(node)),
      element("strong", "inline-roadmap__detail-name", node.name),
    );
    const closeDetail = element("button", "inline-roadmap__detail-close", "×");
    closeDetail.type = "button";
    closeDetail.setAttribute("aria-label", "Đóng chi tiết mục kiến thức");
    closeDetail.addEventListener("click", closeNodeDetailAndFocus);
    head.append(closeDetail);
    frag.append(head);

    if (node.outcome) {
      const outcome = element("p", "inline-roadmap__detail-outcome");
      outcome.append(element("strong", "", "Đầu ra: "), node.outcome);
      frag.append(outcome);
    } else if (node.isRoot) {
      frag.append(
        element(
          "p",
          "inline-roadmap__detail-outcome",
          "Đây là chủ đề nghiên cứu mục tiêu. Các nhánh bên phải là kiến thức nền cần chuẩn bị theo thứ tự mũi tên.",
        ),
      );
    }

    if (node.subjects.length > 0) {
      const subjectsWrap = element("div", "inline-roadmap__detail-subjects");
      subjectsWrap.append(element("span", "inline-roadmap__detail-sublabel", "Môn gợi ý:"));
      for (const subject of node.subjects) {
        subjectsWrap.append(createSubjectBadge(subject, courseCodes));
      }
      frag.append(subjectsWrap);
    }

    detailPanel.replaceChildren(frag);
    detailPanel.hidden = false;
  }


  /** Ẩn chi tiết và xóa trạng thái chọn. @returns {void} */
  function closeNodeDetail() {
    localState.selectedNode = null;
    detailPanel.hidden = true;
    updateSelectedClass();
  }

  /** Đóng chi tiết và trả focus về ô vừa chọn. @returns {void} */
  function closeNodeDetailAndFocus() {
    const trigger = localState.selectedNode?.domElement?.querySelector(".inline-roadmap__card");
    closeNodeDetail();
    trigger?.focus();
  }

  /**
   * Dùng Escape để đóng chi tiết khi focus đang ở trong panel.
   * @param {KeyboardEvent} event Sự kiện bàn phím.
   * @returns {void}
   */
  function handleDetailKey(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    closeNodeDetailAndFocus();
  }

  /**
   * Đồng bộ lớp CSS đánh dấu node đang được chọn.
   * @returns {void}
   */
  function updateSelectedClass() {
    for (const el of nodesLayer.querySelectorAll(".inline-roadmap__node--selected")) {
      el.classList.remove("inline-roadmap__node--selected");
      el.querySelector(".inline-roadmap__card").setAttribute("aria-expanded", "false");
    }
    if (localState.selectedNode?.domElement) {
      localState.selectedNode.domElement.classList.add("inline-roadmap__node--selected");
      localState.selectedNode.domElement.querySelector(".inline-roadmap__card").setAttribute("aria-expanded", "true");
    }
  }

  /**
   * Căn vừa toàn bộ sơ đồ đang mở vào kích thước hiện tại của viewport inline.
   * @returns {void}
   */
  function fitToViewport() {
    if (!localState.bounds) return;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    if (!vw || !vh) return;

    const { minX, minY, maxX, maxY } = localState.bounds;
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const pad = 28;
    const scaleX = (vw - pad * 2) / contentW;
    const scaleY = (vh - pad * 2) / contentH;
    localState.scale = Math.max(INLINE_CONFIG.MIN_ZOOM, Math.min(1, scaleX, scaleY));
    localState.panX = (vw - contentW * localState.scale) / 2 - minX * localState.scale;
    localState.panY = (vh - contentH * localState.scale) / 2 - minY * localState.scale;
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
    applyTransform();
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

    function getPinchGeometry() {
      const [p1, p2] = [...activePointers.values()];
      const rect = viewport.getBoundingClientRect();
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;
      return { dist, midX, midY };
    }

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
        applyTransform();
      }
    });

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
        window.setTimeout(() => {
          localState.moved = false;
        }, 200);
        return;
      }

      if (!localState.isDragging || event.pointerId !== localState.pointerId) return;
      localState.isDragging = false;
      localState.pointerId = null;
      viewport.classList.remove("inline-roadmap__viewport--dragging");
      if (localState.moved) {
        window.setTimeout(() => {
          localState.moved = false;
        }, 60);
      }
    };

    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  }

  return {
    element: drawer,
    mount,
    refit: fitToViewport,
  };
}

/**
 * Chuyển chủ đề nguồn thành cây node mở sẵn toàn bộ các nhánh (collapsed: false).
 * @param {object} topic Chủ đề nguồn từ research-data.json.
 * @param {number} instanceId Mã phiên bản drawer để tránh trùng ID node.
 * @returns {object} Node gốc của cây lộ trình.
 */
function buildExpandedTree(topic, instanceId) {
  let counter = 1;
  const root = {
    id: `inline_${instanceId}_root`,
    name: topic.name,
    depth: 0,
    isRoot: true,
    collapsed: false,
    outcome: "",
    subjects: [],
    children: [],
  };

  function convert(kw, depth, parent) {
    const node = {
      id: `inline_${instanceId}_${counter++}`,
      name: kw.name || "",
      depth,
      isRoot: false,
      collapsed: false,
      outcome: kw.outcome || "",
      subjects: Array.isArray(kw.subjects) ? kw.subjects : [],
      parent,
      children: [],
    };
    if (Array.isArray(kw.children)) {
      for (const child of kw.children) {
        node.children.push(convert(child, depth + 1, node));
      }
    }
    return node;
  }

  const keywords = Array.isArray(topic.keywords) ? topic.keywords : [];
  for (const kw of keywords) {
    root.children.push(convert(kw, 1, root));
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

function computeSpan(node) {
  let childrenSpan = 0;
  if (!node.collapsed) {
    for (const child of node.children) childrenSpan += computeSpan(child);
  }
  node.span = Math.max(childrenSpan, node.height + INLINE_CONFIG.NODE_MARGIN_Y);
  return node.span;
}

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

function shiftSubtree(node, offset) {
  node.y += offset;
  if (!node.collapsed) {
    for (const child of node.children) shiftSubtree(child, offset);
  }
}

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

function getNodeLevelClass(node) {
  if (node.isRoot) return "inline-roadmap__node--root";
  if (node.depth === 1) return "inline-roadmap__node--pillar";
  if (!node.children.length) return "inline-roadmap__node--leaf";
  return "inline-roadmap__node--intermediate";
}

/**
 * Lấy nhãn cấp kiến thức.
 * @param {object} node Ô chủ đề hoặc kiến thức.
 * @returns {string} Nhãn tiếng Việt của cấp kiến thức.
 */
function getNodeLevelLabel(node) {
  if (node.isRoot) return "Chủ đề mục tiêu";
  if (node.depth === 1) return "Trụ cột kiến thức";
  if (!node.children.length) return "Kiến thức nền gốc";
  return "Kiến thức trung gian";
}
