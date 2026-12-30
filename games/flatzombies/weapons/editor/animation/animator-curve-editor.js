//Интерактивный Canvas-редактор AnimationCurve: график, ключи, касательные и инспектор точки.
//Загружается после animator.js и animator-events.js: использует AnimationCurve, animationData,
//config, renderTracks/renderPropertyList/updatePlayhead и recordHistory из animator-tools.js.

// Инициализирует интерактивный Canvas-редактор AnimationCurve.
const curveEditorModal = document.getElementById("curve-editor-modal"); // Модальное окно кривой.
const curveEditorCanvas = document.getElementById("curve-editor-canvas"); // Canvas графика.
const curveEditorTitle = document.getElementById("curve-editor-title"); // Заголовок редактора.
const curveKeyTimeInput = document.getElementById("curve-key-time"); // Поле времени ключа.
const curveKeyValueInput = document.getElementById("curve-key-value"); // Поле значения ключа.
const curveKeyModeSelect = document.getElementById("curve-key-mode"); // Выбор связи рычагов ключа.
const curveKeyInModeSelect = document.getElementById("curve-key-in-mode"); // Выбор режима левого рычага.
const curveKeyOutModeSelect = document.getElementById("curve-key-out-mode"); // Выбор режима правого рычага.
const curveKeyBothModeSelect = document.getElementById("curve-key-both-mode"); // Выбор режима обоих рычагов.
const curveDeleteKeyButton = document.getElementById("curve-delete-key"); // Кнопка удаления точки.
let editedAnimationCurve = null; // Открытая для редактирования кривая.
let selectedCurveKeyIndex = -1; // Основная выбранная Canvas-точка.
let selectedCurveKeyIndexes = []; // Все точки текущего мультивыделения Canvas.
let curveEditorDrag = null; // Состояние процесса перемещения точек у кривой анимации в отдельном окне
let curveEditorView = { offsetX: 50, offsetY: 210, scaleX: 180, scaleY: 100 }; // Преобразование модели в экран.

// Преобразует координаты кривой в CSS-пиксели Canvas.
function curveToCanvas(time, value) {
	return { x: curveEditorView.offsetX + time * curveEditorView.scaleX, y: curveEditorView.offsetY - value * curveEditorView.scaleY };
}

// Преобразует CSS-пиксели Canvas в координаты кривой.
function canvasToCurve(x, y) {
	return { time: (x - curveEditorView.offsetX) / curveEditorView.scaleX, value: (curveEditorView.offsetY - y) / curveEditorView.scaleY };
}

// Автоматически подбирает масштаб и смещение так, чтобы все ключи кривой были видимы в Canvas.
function fitCurveEditorViewToKeys() {
	const keys = editedAnimationCurve?.keys?.filter(key => Number.isFinite(Number(key.time)) && Number.isFinite(Number(key.value))) ?? []; // Ключи с допустимыми координатами.
	if (keys.length === 0 || !curveEditorCanvas) return;
	const rect = curveEditorCanvas.getBoundingClientRect(); // Размер доступной области просмотра в CSS-пикселях.
	const width = Math.max(1, rect.width); // Ширина области просмотра.
	const height = Math.max(1, rect.height); // Высота области просмотра.
	const padding = 40; // Безопасный отступ ключей от границ Canvas.
	const minTime = Math.min(...keys.map(key => Number(key.time))); // Минимальная координата времени.
	const maxTime = Math.max(...keys.map(key => Number(key.time))); // Максимальная координата времени.
	const minValue = Math.min(...keys.map(key => Number(key.value))); // Минимальное значение кривой.
	const maxValue = Math.max(...keys.map(key => Number(key.value))); // Максимальное значение кривой.
	const timeRange = Math.max(0.001, maxTime - minTime); // Ненулевой диапазон времени для одной точки.
	const valueRange = Math.max(0.001, maxValue - minValue); // Ненулевой диапазон значения для одной точки.
	curveEditorView.scaleX = (width - padding * 2) / timeRange;
	curveEditorView.scaleY = (height - padding * 2) / valueRange;
	curveEditorView.offsetX = padding - minTime * curveEditorView.scaleX;
	curveEditorView.offsetY = height - padding + minValue * curveEditorView.scaleY;
}

// Вычисляет "красивый" динамический шаг делений сетки (1, 2, 5 * 10^n) под заданное минимальное расстояние в пикселях.
function getCurveEditorDynamicTickStep(scale, minPixelSpacing = 60) {
	const rawStep = Math.max(1e-6, minPixelSpacing / Math.max(1e-4, scale)); // Необработанный шаг в единицах значений.
	const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep))); // Порядок величины.
	const residual = rawStep / magnitude; // Нормализованная мантисса в диапазоне [1, 10).
	let niceFactor = 10;
	if (residual <= 1.2) niceFactor = 1;
	else if (residual <= 2.5) niceFactor = 2;
	else if (residual <= 6.0) niceFactor = 5;
	return niceFactor * magnitude;
}

// Форматирует числовое значение деления сетки без накапливающихся погрешностей двоичной арифметики.
function formatCurveEditorTickLabel(val, step) {
	const precision = Math.max(0, -Math.floor(Math.log10(step)) + 1); // Необходимое количество знаков после запятой.
	const rounded = Number(Math.round(val / step) * step); // Округление до целого кратного шага.
	return Number(rounded.toFixed(Math.min(8, precision))).toString();
}

// Возвращает мышь относительно Canvas.
function getCurveCanvasMousePosition(event) {
	const rect = curveEditorCanvas.getBoundingClientRect(); // Границы Canvas.
	return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

// Перерисовывает Canvas-сетку, вычисленную кривую, ключи и касательные.
function drawCurveEditor() {
	if (!curveEditorModal?.classList.contains("visible")) return;
	const rect = curveEditorCanvas.getBoundingClientRect(); // CSS-границы Canvas.
	const ratio = window.devicePixelRatio || 1; // Коэффициент пикселей экрана.
	const width = Math.max(1, Math.round(rect.width)); // Ширина в CSS-пикселях.
	const height = Math.max(1, Math.round(rect.height)); // Высота в CSS-пикселях.
	if (curveEditorCanvas.width !== width * ratio || curveEditorCanvas.height !== height * ratio) {
		curveEditorCanvas.width = width * ratio;
		curveEditorCanvas.height = height * ratio;
	}
	const context = curveEditorCanvas.getContext("2d"); // Контекст отрисовки.
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	context.clearRect(0, 0, width, height);
	context.fillStyle = "#202124";
	context.fillRect(0, 0, width, height);
	const gridColor = "#303236"; // Цвет линий сетки.
	const gridLabelColor = "#B3B3B3"; // Контрастный цвет числовых подписей сетки.
	context.strokeStyle = gridColor;
	context.lineWidth = 1;
	context.fillStyle = gridLabelColor;
	context.font = "11px Segoe UI, sans-serif";
	context.textBaseline = "top";
	const stepX = getCurveEditorDynamicTickStep(curveEditorView.scaleX, 65); // Динамический шаг сетки времени с минимальным отступом 65px.
	const stepY = getCurveEditorDynamicTickStep(curveEditorView.scaleY, 35); // Динамический шаг сетки значения с минимальным отступом 35px.
	const limits = { left: canvasToCurve(0, 0).time, right: canvasToCurve(width, 0).time, top: canvasToCurve(0, 0).value, bottom: canvasToCurve(0, height).value }; // Видимая область модели.
	const startXIndex = Math.floor(limits.left / stepX);
	const endXIndex = Math.ceil(limits.right / stepX);
	for (let i = startXIndex; i <= endXIndex; i++) {
		const time = i * stepX;
		const point = curveToCanvas(time, 0); // Позиция вертикальной линии.
		const label = formatCurveEditorTickLabel(time, stepX); // Четкая округленная подпись времени.
		context.beginPath(); context.moveTo(point.x, 0); context.lineTo(point.x, height); context.stroke();
		if (point.x >= 2 && point.x <= width - 35) context.fillText(label, point.x + 3, 3);
	}
	const startYIndex = Math.floor(limits.bottom / stepY);
	const endYIndex = Math.ceil(limits.top / stepY);
	for (let i = startYIndex; i <= endYIndex; i++) {
		const value = i * stepY;
		const point = curveToCanvas(0, value); // Позиция горизонтальной линии.
		const label = formatCurveEditorTickLabel(value, stepY); // Четкая округленная подпись значения.
		context.beginPath(); context.moveTo(0, point.y); context.lineTo(width, point.y); context.stroke();
		if (point.y >= 2 && point.y <= height - 14) context.fillText(label, 3, point.y + 2);
	}
	const origin = curveToCanvas(0, 0); // Пересечение осей.
	context.strokeStyle = "#68707a"; context.beginPath(); context.moveTo(origin.x, 0); context.lineTo(origin.x, height); context.moveTo(0, origin.y); context.lineTo(width, origin.y); context.stroke();
	if (!editedAnimationCurve?.keys.length) return;
	context.strokeStyle = "#67ff90"; context.lineWidth = 2; context.beginPath();
	for (let x = 0; x <= width; x += 2) {
		const time = canvasToCurve(x, 0).time; // Время пикселя линии.
		const y = curveToCanvas(time, editedAnimationCurve.Evaluate(time)).y; // Высота через AnimationCurve.Evaluate.
		if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
	}
	context.stroke();
	editedAnimationCurve.keys.forEach((key, index) => {
		const point = curveToCanvas(key.time, key.value); // Экранная позиция ключа.
		if (index === selectedCurveKeyIndex && selectedCurveKeyIndexes.length === 1) {
			for (const side of ["in", "out"]) {
				const tangentMode = editedAnimationCurve.getTangentMode(index, side); // Режим отображаемого рычага.
				if (tangentMode === "linear" || tangentMode === "constant") continue;
				const direction = side === "in" ? -1 : 1; // Направление рычага.
				const tangent = editedAnimationCurve.getTangent(index, side); // Наклон рычага.
				const weight = tangentMode === "weighted" ? (side === "in" ? key.inWeight : key.outWeight) : 1 / 3; // Длина рычага в режиме Weighted.
				const handleLength = Math.max(0.08, weight) * 1.05; // Временная длина рычага.
				const handle = curveToCanvas(key.time + direction * handleLength, key.value + direction * handleLength * tangent); // Конец рычага.
				context.strokeStyle = "#f3cf64"; context.lineWidth = 1; context.beginPath(); context.moveTo(point.x, point.y); context.lineTo(handle.x, handle.y); context.stroke();
				context.fillStyle = "#f3cf64"; context.beginPath(); context.arc(handle.x, handle.y, 5, 0, Math.PI * 2); context.fill();
			}
		}
		context.fillStyle = selectedCurveKeyIndexes.includes(index) ? "#ff31c5" : "#4fc3f7"; context.strokeStyle = "#fff"; context.beginPath(); context.arc(point.x, point.y, 6, 0, Math.PI * 2); context.fill(); context.stroke();
	});
	if (curveEditorDrag?.type === "select") {
		const left = Math.min(curveEditorDrag.startX, curveEditorDrag.currentX); // Левая граница прямоугольника выделения.
		const top = Math.min(curveEditorDrag.startY, curveEditorDrag.currentY); // Верхняя граница прямоугольника выделения.
		context.fillStyle = "rgba(79, 195, 247, 0.16)"; context.strokeStyle = "#4fc3f7"; //context.setLineDash([5, 3]);
		context.fillRect(left, top, Math.abs(curveEditorDrag.currentX - curveEditorDrag.startX), Math.abs(curveEditorDrag.currentY - curveEditorDrag.startY));
		context.strokeRect(left, top, Math.abs(curveEditorDrag.currentX - curveEditorDrag.startX), Math.abs(curveEditorDrag.currentY - curveEditorDrag.startY)); context.setLineDash([]);
	}
}

// Синхронизирует инспектор выбранной точки с моделью.
function updateCurveKeyInspector() {
	const key = editedAnimationCurve?.keys[selectedCurveKeyIndex]; // Основной выбранный ключ.
	const enabled = selectedCurveKeyIndexes.length > 0 && Boolean(key); // Доступность полей.
	const isMultiple = selectedCurveKeyIndexes.length > 1; // Признак пакетного редактирования.
	curveKeyTimeInput.disabled = !enabled; curveKeyValueInput.disabled = !enabled; curveKeyModeSelect.disabled = !enabled; curveKeyInModeSelect.disabled = !enabled; curveKeyOutModeSelect.disabled = !enabled; curveKeyBothModeSelect.disabled = !enabled; curveDeleteKeyButton.disabled = !enabled;
	curveKeyTimeInput.value = enabled && !isMultiple ? key.time.toFixed(3) : "";
	curveKeyValueInput.value = enabled && !isMultiple ? `${key.value}` : "";
	curveKeyModeSelect.value = enabled && !isMultiple ? key.linkMode : "";
	curveKeyInModeSelect.value = enabled && !isMultiple ? key.inMode : "";
	curveKeyOutModeSelect.value = enabled && !isMultiple ? key.outMode : "";
	curveKeyBothModeSelect.value = enabled && !isMultiple && key.inMode === key.outMode ? key.inMode : "";
}

// Применяет изменение Canvas-кривой к таймлайну, JSON и сцене.
function commitCurveEditorChange() {
	if (!editedAnimationCurve) return;
	editedAnimationCurve.sortKeys();
	editedAnimationCurve.keys.forEach((key, keyIndex) => {
		if (key.linkMode !== "auto") return;
		const tangent = editedAnimationCurve.getAutoTangent(keyIndex); // Актуальный автоматический наклон после изменения соседей.
		key.inTangent = tangent; key.outTangent = tangent; key.inMode = "free"; key.outMode = "free";
	});
	config.forceAnimationRefresh = true;
	updateGlobalAnimationCurveReferences();
	renderTracks(); renderPropertyList(); updatePlayhead(); updateCurveKeyInspector(); drawCurveEditor();
}

// Открывает Canvas-редактор указанной кривой.
function openCurveEditor(curve) {
	editedAnimationCurve = curve; // Кривая выбранного свойства.
	if (!(editedAnimationCurve instanceof AnimationCurve)) {
		editedAnimationCurve = new AnimationCurve(curve);
		const curveIndex = animationData.curves.indexOf(curve); // Индекс преобразуемой старой кривой.
		if (curveIndex >= 0) animationData.curves[curveIndex] = editedAnimationCurve;
	}
	selectedCurveKeyIndex = -1;
	selectedCurveKeyIndexes = [];
	curveEditorTitle.textContent = `${curve.path}.${curve.propertyName}`;
	curveEditorModal.classList.add("visible"); curveEditorModal.setAttribute("aria-hidden", "false");
	fitCurveEditorViewToKeys();
	updateCurveKeyInspector(); drawCurveEditor();
}

// Синхронизирует ключи открытой AnimationCurve с визуальными треками timeline.
function syncCurveEditorToTimeline() {
	if (!editedAnimationCurve) return;
	editedAnimationCurve.sortKeys();
	config.forceAnimationRefresh = true;
	updateGlobalAnimationCurveReferences();
	updateRulers();
	renderTracks();
	renderMasterTrack();
	renderEventsTrack();
	updatePlayhead();
}

// Закрывает Canvas-редактор и принудительно обновляет timeline из AnimationCurve.
function closeCurveEditor() {
	syncCurveEditorToTimeline();
	curveEditorModal.classList.remove("visible"); curveEditorModal.setAttribute("aria-hidden", "true");
	editedAnimationCurve = null; selectedCurveKeyIndex = -1; selectedCurveKeyIndexes = []; curveEditorDrag = null;
	recordHistory(tr("Редактор кривой"));
}

// Находит ключ или рычаг под мышью.
function hitTestCurveEditor(position) {
	if (!editedAnimationCurve) return null;
	for (let index = editedAnimationCurve.keys.length - 1; index >= 0; index--) {
		const key = editedAnimationCurve.keys[index]; // Проверяемый ключ.
		const point = curveToCanvas(key.time, key.value); // Позиция проверяемого ключа.
		if (Math.hypot(point.x - position.x, point.y - position.y) < 9) return { type: "key", index };
		if (index !== selectedCurveKeyIndex) continue;
		for (const side of ["in", "out"]) {
			const tangentMode = editedAnimationCurve.getTangentMode(index, side); // Режим проверяемого рычага.
			if (tangentMode === "linear" || tangentMode === "constant") continue;
			const direction = side === "in" ? -1 : 1; // Сторона касательной.
			const weight = tangentMode === "weighted" ? (side === "in" ? key.inWeight : key.outWeight) : 1 / 3; // Длина проверяемого рычага.
			const handleLength = Math.max(0.08, weight) * 1.05; // Временная длина рычага.
			const handle = curveToCanvas(key.time + direction * handleLength, key.value + direction * handleLength * editedAnimationCurve.getTangent(index, side)); // Позиция рычага.
			if (Math.hypot(handle.x - position.x, handle.y - position.y) < 9) return { type: "handle", index, side };
		}
	}
	return null;
}

curveEditorCanvas?.addEventListener("mousedown", event => {
	const position = getCurveCanvasMousePosition(event); // Позиция начала drag.
	if (event.button === 1 || event.shiftKey) { // Нажата средняя кнопка мыши или Shift.
		event.preventDefault(); //Отменяем прокрутку всей страницы
		curveEditorDrag = { type: "pan", startX: position.x, startY: position.y, offsetX: curveEditorView.offsetX, offsetY: curveEditorView.offsetY };
		curveEditorCanvas.style.cursor = "grabbing";
	} else if (event.button === 0) {
		const hit = hitTestCurveEditor(position); // Интерактивный объект под курсором.
		if (!hit) {
			selectedCurveKeyIndex = -1; selectedCurveKeyIndexes = [];
			curveEditorDrag = { type: "select", startX: position.x, startY: position.y, currentX: position.x, currentY: position.y };
			updateCurveKeyInspector(); drawCurveEditor();
			return;
		}
		selectedCurveKeyIndex = hit.index; selectedCurveKeyIndexes = [hit.index]; curveEditorDrag = hit; updateCurveKeyInspector(); drawCurveEditor();
	}
}, { passive: false });

window.addEventListener("mousemove", event => {
	if (!curveEditorDrag || !editedAnimationCurve) return;
	const position = getCurveCanvasMousePosition(event); // Текущая позиция drag.
	if (curveEditorDrag.type === "pan") {
		curveEditorView.offsetX = curveEditorDrag.offsetX + position.x - curveEditorDrag.startX; curveEditorView.offsetY = curveEditorDrag.offsetY + position.y - curveEditorDrag.startY; drawCurveEditor(); return;
	}
	if (curveEditorDrag.type === "select") {
		curveEditorDrag.currentX = position.x; curveEditorDrag.currentY = position.y;
		const left = Math.min(curveEditorDrag.startX, position.x); // Левая граница выделения.
		const right = Math.max(curveEditorDrag.startX, position.x); // Правая граница выделения.
		const top = Math.min(curveEditorDrag.startY, position.y); // Верхняя граница выделения.
		const bottom = Math.max(curveEditorDrag.startY, position.y); // Нижняя граница выделения.
		selectedCurveKeyIndexes = editedAnimationCurve.keys.reduce((indexes, key, keyIndex) => {
			const point = curveToCanvas(key.time, key.value); // Позиция проверяемой точки.
			if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom) indexes.push(keyIndex);
			return indexes;
		}, []);
		selectedCurveKeyIndex = selectedCurveKeyIndexes[0] ?? -1;
		updateCurveKeyInspector(); drawCurveEditor(); return;
	}
	const key = editedAnimationCurve.keys[curveEditorDrag.index]; // Редактируемый ключ.
	const curvePosition = canvasToCurve(position.x, position.y); // Координаты мыши в модели.
	if (curveEditorDrag.type === "key") {
		key.time = Math.max(0, curvePosition.time); key.value = curvePosition.value;
		if (key.linkMode === "free-smooth") key.inTangent = key.outTangent;
	}
	else {
		const side = curveEditorDrag.side; // Сторона перетаскиваемого рычага.
		const deltaTime = curvePosition.time - key.time; // Смещение касательной по X.
		if (Math.abs(deltaTime) < 0.001) return;
		const tangent = (curvePosition.value - key.value) / deltaTime; // Новый угол рычага.
		const tangentField = side === "in" ? "inTangent" : "outTangent"; // Поле наклона выбранной стороны.
		const oppositeField = side === "in" ? "outTangent" : "inTangent"; // Поле наклона противоположной стороны.
		const weightField = side === "in" ? "inWeight" : "outWeight"; // Поле веса выбранной стороны.
		key[tangentField] = tangent;
		if (key.linkMode === "free-smooth") key[oppositeField] = tangent;
		if (editedAnimationCurve.getTangentMode(curveEditorDrag.index, side) === "weighted") key[weightField] = Math.max(0.01, Math.abs(deltaTime));
	}
	commitCurveEditorChange();
});

window.addEventListener("mouseup", () => { if (curveEditorDrag) { curveEditorDrag = null; if (curveEditorCanvas) curveEditorCanvas.style.cursor = "crosshair"; drawCurveEditor(); } });
curveEditorCanvas?.addEventListener("dblclick", event => {
	if (!editedAnimationCurve) return;
	const mouse = getCurveCanvasMousePosition(event); // Позиция новой точки на Canvas.
	const position = canvasToCurve(mouse.x, mouse.y); // Новая точка в координатах кривой.
	const key = AnimationCurve.normalizeKey({ time: Math.max(0, position.time), value: position.value, linkMode: "broken", inMode: "free", outMode: "free" }); // Новый ключ с независимыми рычагами.
	editedAnimationCurve.keys.push(key); editedAnimationCurve.sortKeys(); selectedCurveKeyIndex = editedAnimationCurve.keys.indexOf(key); selectedCurveKeyIndexes = [selectedCurveKeyIndex]; commitCurveEditorChange();
});
curveEditorCanvas?.addEventListener("wheel", event => {
	event.preventDefault();
	event.stopPropagation();
	const mouse = getCurveCanvasMousePosition(event); // Точка масштаба.
	const fixed = canvasToCurve(mouse.x, mouse.y); // Координата, сохраняющая положение.
	const factor = event.deltaY > 0 ? 0.9 : 1.1; // Коэффициент zoom.
	if (event.ctrlKey) {
		curveEditorView.scaleX = curveEditorView.scaleX * factor;
	} else if (event.shiftKey) {
		curveEditorView.scaleY = curveEditorView.scaleY * factor;
	} else {
		curveEditorView.scaleX = curveEditorView.scaleX * factor;
		curveEditorView.scaleY = curveEditorView.scaleY * factor;
	}
	curveEditorView.offsetX = mouse.x - fixed.time * curveEditorView.scaleX; curveEditorView.offsetY = mouse.y + fixed.value * curveEditorView.scaleY; drawCurveEditor();
}, { passive: false });

let curveEditorPinch = null; // Состояние масштабирования двумя пальцами.

// Возвращает центр и расстояние между двумя первыми касаниями.
function getCurveTouchesInfo(touches) {
	const dx = touches[1].clientX - touches[0].clientX; // Разница касаний по X.
	const dy = touches[1].clientY - touches[0].clientY; // Разница касаний по Y.
	return { clientX: (touches[0].clientX + touches[1].clientX) / 2, clientY: (touches[0].clientY + touches[1].clientY) / 2, distance: Math.max(1, Math.hypot(dx, dy)) };
}

curveEditorCanvas?.addEventListener("touchstart", event => {
	if (event.touches.length !== 2) return;
	event.preventDefault();
	curveEditorDrag = null; // Отменяем drag, пока идёт pinch.
	const info = getCurveTouchesInfo(event.touches); // Данные начальных касаний.
	curveEditorPinch = { distance: info.distance, scaleX: curveEditorView.scaleX, scaleY: curveEditorView.scaleY, fixed: canvasToCurve(getCurveCanvasMousePosition(info).x, getCurveCanvasMousePosition(info).y) };
}, { passive: false });

curveEditorCanvas?.addEventListener("touchmove", event => {
	if (!curveEditorPinch || event.touches.length !== 2) return;
	event.preventDefault();
	const info = getCurveTouchesInfo(event.touches); // Текущие данные касаний.
	const center = getCurveCanvasMousePosition(info); // Центр касаний на Canvas.
	const factor = info.distance / curveEditorPinch.distance; // Коэффициент масштаба относительно начала жеста.
	curveEditorView.scaleX = curveEditorPinch.scaleX * factor;
	curveEditorView.scaleY = curveEditorPinch.scaleY * factor;
	curveEditorView.offsetX = center.x - curveEditorPinch.fixed.time * curveEditorView.scaleX;
	curveEditorView.offsetY = center.y + curveEditorPinch.fixed.value * curveEditorView.scaleY;
	drawCurveEditor();
}, { passive: false });

const endCurvePinch = event => { if (curveEditorPinch && event.touches.length < 2) curveEditorPinch = null; }; // Завершает pinch-жест.
curveEditorCanvas?.addEventListener("touchend", endCurvePinch);
curveEditorCanvas?.addEventListener("touchcancel", endCurvePinch);

// Блокирует масштаб страницы Ctrl+колесом, пока курсор находится в Canvas редактора.
window.addEventListener("wheel", event => {
	if (!event.ctrlKey || event.target !== curveEditorCanvas) return;
	event.preventDefault();
}, { passive: false, capture: true });

// Записывает числовые поля инспектора в выбранный ключ.
function getSelectedCurveKeys() { // Возвращает ссылки на все выбранные ключи Canvas.
	if (!editedAnimationCurve) return [];
	return selectedCurveKeyIndexes.map(keyIndex => editedAnimationCurve.keys[keyIndex]).filter(Boolean);
}

function updateCurveKeyFromInspector() {
	const keys = getSelectedCurveKeys(); // Все ключи для пакетного изменения.
	if (keys.length === 0) return;
	const timeText = curveKeyTimeInput.value.trim(); // Введённое время без лишних пробелов.
	const valueText = curveKeyValueInput.value.trim(); // Введённое значение без лишних пробелов.
	const time = Number(timeText); // Преобразованное время.
	const value = Number(valueText); // Преобразованное значение.
	if (timeText && Number.isFinite(time)) keys.forEach(key => { key.time = Math.max(0, time); });
	if (valueText && Number.isFinite(value)) keys.forEach(key => { key.value = value; });
	commitCurveEditorChange();
	selectedCurveKeyIndexes = keys.map(key => editedAnimationCurve.keys.indexOf(key)).filter(keyIndex => keyIndex >= 0);
	selectedCurveKeyIndex = selectedCurveKeyIndexes[0] ?? -1;
	updateCurveKeyInspector();
}

curveKeyTimeInput?.addEventListener("change", updateCurveKeyFromInspector);
curveKeyValueInput?.addEventListener("change", updateCurveKeyFromInspector);
// Применяет отдельный режим к конкретному рычагу и нормализует Unity tangent-данные.
function setCurveTangentMode(key, side, mode) {
	const modeField = side === "in" ? "inMode" : "outMode"; // Поле режима выбранной стороны.
	const tangentField = side === "in" ? "inTangent" : "outTangent"; // Поле наклона выбранной стороны.
	const weightField = side === "in" ? "inWeight" : "outWeight"; // Поле веса выбранной стороны.
	key[modeField] = mode;
	if (mode === "constant") key[tangentField] = "Infinity";
	if (mode === "linear") key[tangentField] = 0;
	if (mode === "weighted") {
		if (!Number.isFinite(Number(key[weightField])) || Number(key[weightField]) <= 0) key[weightField] = 1 / 3;
		key.weightedMode = side === "in" ? (Number(key.weightedMode) || 0) | 1 : (Number(key.weightedMode) || 0) | 2;
	}
	if (mode !== "weighted") key.weightedMode = side === "in" ? (Number(key.weightedMode) || 0) & ~1 : (Number(key.weightedMode) || 0) & ~2;
}

// Устанавливает редакторский режим связи и сразу пересчитывает связанные рычаги.
function setCurveLinkMode(key, keyIndex, mode) {
	key.linkMode = mode;
	if (mode === "auto") {
		const tangent = editedAnimationCurve.getAutoTangent(keyIndex); // Автоматически ограниченный наклон.
		key.inTangent = tangent; key.outTangent = tangent; key.inMode = "free"; key.outMode = "free";
	}
	if (mode === "free-smooth") {
		const tangent = Number.isFinite(Number(key.outTangent)) ? Number(key.outTangent) : editedAnimationCurve.getAutoTangent(keyIndex); // Базовый наклон связанной пары.
		key.inTangent = tangent; key.outTangent = tangent; key.inMode = "free"; key.outMode = "free";
	}
	if (mode === "flat") {
		key.inTangent = 0; key.outTangent = 0; key.inMode = "free"; key.outMode = "free";
		key.linkMode = "broken";
	}
}

curveKeyModeSelect?.addEventListener("change", () => {
	const keys = getSelectedCurveKeys(); // Выбранные ключи для смены связи.
	if (keys.length === 0) return;
	keys.forEach(key => setCurveLinkMode(key, editedAnimationCurve.keys.indexOf(key), curveKeyModeSelect.value));
	commitCurveEditorChange();
});
curveKeyInModeSelect?.addEventListener("change", () => {
	const mode = curveKeyInModeSelect.value; // Выбранный режим левого рычага.
	if (!mode) return;
	getSelectedCurveKeys().forEach(key => { key.linkMode = "broken"; setCurveTangentMode(key, "in", mode); });
	commitCurveEditorChange();
});
curveKeyOutModeSelect?.addEventListener("change", () => {
	const mode = curveKeyOutModeSelect.value; // Выбранный режим правого рычага.
	if (!mode) return;
	getSelectedCurveKeys().forEach(key => { key.linkMode = "broken"; setCurveTangentMode(key, "out", mode); });
	commitCurveEditorChange();
});
curveKeyBothModeSelect?.addEventListener("change", () => {
	const mode = curveKeyBothModeSelect.value; // Выбранный общий режим.
	if (!mode) return;
	getSelectedCurveKeys().forEach(key => { key.linkMode = "broken"; setCurveTangentMode(key, "in", mode); setCurveTangentMode(key, "out", mode); });
	commitCurveEditorChange();
});
curveDeleteKeyButton?.addEventListener("click", () => {
	if (!editedAnimationCurve || selectedCurveKeyIndexes.length === 0) return;
	selectedCurveKeyIndexes.sort((leftIndex, rightIndex) => rightIndex - leftIndex).forEach(keyIndex => editedAnimationCurve.keys.splice(keyIndex, 1));
	selectedCurveKeyIndex = -1; selectedCurveKeyIndexes = []; commitCurveEditorChange();
});
document.getElementById("curve-editor-close")?.addEventListener("click", closeCurveEditor);
curveEditorModal?.addEventListener("mousedown", event => { if (event.target === curveEditorModal) closeCurveEditor(); });
window.addEventListener("resize", drawCurveEditor);
window.openCurveEditor = openCurveEditor;
