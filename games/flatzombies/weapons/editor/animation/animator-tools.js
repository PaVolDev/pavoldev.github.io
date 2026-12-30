// ============================================================================
// Расширенные инструменты редактора: буфер обмена, история, горячие клавиши,
// контекстное меню, навигация по ключам, зеркалирование и управление плеером.
// Загружается последним из animator-скриптов: использует ядро (animator.js),
// события (animator-events.js) и Canvas-редактор (animator-curve-editor.js).
// ============================================================================

// --- История правок (Undo / Redo) ---
let historyUndoStack = []; // стек снимков клипа для отмены правок
let historyRedoStack = []; // стек снимков клипа для повтора отменённых правок
let historySceneRecordTimer = null; // таймер отложенной записи правок, пришедших из сцены
let isRestoringHistory = false; // флаг восстановления снимка: подавляет повторную запись истории

// Создаёт снимок редактируемых данных клипа без ссылок на исходные объекты.
function createHistorySnapshot(label = "") {
	syncFilteredCurvesBackToSource();
	return {
		label,
		curves: getFullAnimationCurves().map(curve => curve instanceof AnimationCurve ? curve.toJSON() : { ...curve, keys: (curve.keys || []).map(key => ({ ...key })) }),
		events: JSON.parse(JSON.stringify(animationData.events || [])),
		currentTime: config.currentTime
	};
}

// Записывает текущее состояние клипа в стек отмены, игнорируя неизменившиеся данные.
function recordHistory(label = tr("Правка")) {
	if (isRestoringHistory) return;
	const snapshot = createHistorySnapshot(label); // снимок состояния после правки
	const previous = historyUndoStack[historyUndoStack.length - 1]; // последний снимок для сравнения
	const signature = JSON.stringify({ curves: snapshot.curves, events: snapshot.events }); // сигнатура данных без служебных полей
	if (previous && previous.signature === signature) return;
	snapshot.signature = signature;
	historyUndoStack.push(snapshot);
	if (historyUndoStack.length > 100) historyUndoStack.shift();
	historyRedoStack = [];
	updateHistoryButtons();
}

// Откладывает запись истории после серии правок из сцены (drag объекта, инспектор).
function scheduleSceneHistoryRecord() {
	if (isRestoringHistory) return;
	clearTimeout(historySceneRecordTimer);
	historySceneRecordTimer = setTimeout(() => recordHistory(tr("Правка из сцены")), 400);
}

// Восстанавливает клип из снимка истории и обновляет таймлайн и сцену.
// Позиция предпросмотра (playhead) не входит в отменяемое состояние: она сохраняется
// и возвращается после восстановления, чтобы Отмена/Повтор не сбрасывали playhead в ноль.
function restoreHistorySnapshot(snapshot) {
	isRestoringHistory = true;
	const previewTime = Math.max(0, Number(config.currentTime) || 0); // текущее время предпросмотра до восстановления снимка
	try {
		const restoredCurves = snapshot.curves.map(curve => new AnimationCurve(curve)); // восстановленные экземпляры кривых клипа
		sourceAnimationCurves = restoredCurves;
		animationData.curves = restoredCurves;
		animationData.events = JSON.parse(JSON.stringify(snapshot.events));
		filteredAnimationCurves = getFilteredCurvesBySearch(currentTimelineSearchText);
		animationData.curves = filteredAnimationCurves;
		syncSourceCurvesIntoVisibleList(animationData.curves);
		selectedKeyframes = [];
		selectedMasterTimes = [];
		selectedEventIndexes = [];
		updateGlobalAnimationCurveReferences();
		window.AnimationBinding?.resetSceneState?.();
		config.forceAnimationRefresh = true;
		renderPropertyList();
		renderTracks();
		updateRulers();
		updatePlayhead();
		eventInspectorPanelEl.style.display = "none";
	} finally {
		config.currentTime = previewTime; // возвращаем playhead на место после отмены/повтора
		updatePlayhead();
		isRestoringHistory = false;
	}
	updateHistoryButtons();
}

// Отменяет последнюю правку клипа (Ctrl+Z или кнопка).
function undoHistory() {
	if (historyUndoStack.length <= 1) {
		showEditorToast(tr("Нечего отменять"));
		return;
	}
	const current = historyUndoStack.pop(); // снимок отменяемой правки
	historyRedoStack.push(current);
	restoreHistorySnapshot(historyUndoStack[historyUndoStack.length - 1]);
	showEditorToast(`${tr("Отменено:")} ${current.label}`);
}

// Повторяет ранее отменённую правку клипа (Ctrl+Y / Ctrl+Shift+Z).
function redoHistory() {
	const snapshot = historyRedoStack.pop(); // снимок возвращаемой правки
	if (!snapshot) {
		showEditorToast(tr("Нечего повторять"));
		return;
	}
	historyUndoStack.push(snapshot);
	restoreHistorySnapshot(snapshot);
	showEditorToast(`${tr("Повтор:")} ${snapshot.label}`);
}

// Синхронизирует доступность кнопок Undo/Redo с состоянием стеков истории.
function updateHistoryButtons() {
	if (undoBtn) undoBtn.disabled = historyUndoStack.length <= 1;
	if (redoBtn) redoBtn.disabled = historyRedoStack.length === 0;
}

// --- Буфер обмена ключевых кадров и событий ---
// При копировании смещения ключей нормализуются от крайнего левого ключа группы (>= 0).
// При вставке группа начинается от якоря (крайний ЛЕВЫЙ выделенный ключ назначения
// или позиция playhead) и раскладывается ВПРАВО, ложась поверх выделения.
// Буфер хранится в localStorage и общий для всех вкладок редактора: скопировал в одной — вставил в другой.
// Буфер НЕ очищается после вставки и остаётся доступным для повторных вставок.
const keyframeClipboardStorageKey = "animationEditorKeyframeClipboard"; // ключ localStorage с общим буфером обмена ключей/событий
let keyframeClipboard = null; // буфер обмена в памяти вкладки (резерв, если localStorage недоступен): { kind, anchorTime, tracks: [...] }

// Читает буфер обмена из localStorage, чтобы вставка видела кадры, скопированные в любой вкладке.
function getKeyframeClipboard() {
	try {
		const raw = localStorage.getItem(keyframeClipboardStorageKey); // JSON-строка буфера, записанная любой вкладкой
		if (raw === null) {
			keyframeClipboard = null; // в хранилище буфера нет — синхронизируем копию в памяти
			return null;
		}
		const parsed = JSON.parse(raw); // содержимое буфера, восстановленное из JSON
		if (parsed && (parsed.kind === "keys" || parsed.kind === "events")) {
			keyframeClipboard = parsed;
			return parsed;
		}
		keyframeClipboard = null; // данные в хранилище повреждены — считаем буфер пустым
		return null;
	} catch (e) {
		return keyframeClipboard; // localStorage недоступен — используем копию в памяти текущей вкладки
	}
}

// Записывает буфер обмена в localStorage: он сохраняется после вставки и доступен другим вкладкам.
function setKeyframeClipboard(buffer) {
	keyframeClipboard = buffer;
	try {
		if (buffer) localStorage.setItem(keyframeClipboardStorageKey, JSON.stringify(buffer));
		else localStorage.removeItem(keyframeClipboardStorageKey); // восстановление пустого буфера (например, после дублирования)
	} catch (e) {
		// localStorage недоступен — буфер живёт только в памяти текущей вкладки
	}
}

// Сбрасывает выделение после копирования: пользователь сам укажет место вставки
// курсором или новым выделением, иначе вставка легла бы поверх скопированных кадров.
function clearSelectionAfterCopy() {
	selectedKeyframes = [];
	selectedMasterTimes = [];
	selectedEventIndexes = [];
	updateKeyframeSelectionVisuals();
	updateMasterSelectionVisuals();
	updateEventSelectionVisuals();
	eventInspectorPanelEl.style.display = "none";
}

// Копирует выделенные ключи (или события) в буфер и сбрасывает выделение.
function copySelectedKeyframes() {
	if (!timelineEventsMode && selectedKeyframes.length > 0) {
		const entries = getSelectedKeyframeEntries(); // актуальные ссылки на выделенные ключи
		if (entries.length === 0) return false;
		const anchorTime = Math.min(...entries.map(entry => snapTimeToFrame(Number(entry.keyframe.time)))); // крайний левый выделенный ключ — начало скопированной группы
		const displayRows = getDisplayTrackRows(); // отображаемые строки с учётом группировки свойств
		const tracksMap = new Map(); // группировка скопированных ключей по дорожкам
		entries.forEach(entry => {
			if (!tracksMap.has(entry.trackId)) {
				tracksMap.set(entry.trackId, {
					trackId: entry.trackId,
					rowIndex: Math.max(0, getDisplayRowIndexByCurve(displayRows, entry.curve)), // позиция отображаемой строки для переноса вставки по Y
					keys: []
				});
			}
			tracksMap.get(entry.trackId).keys.push({
				offset: snapTimeToFrame(Number(entry.keyframe.time)) - anchorTime, // смещение ключа вправо от начала группы (>= 0)
				key: { ...entry.keyframe }
			});
		});
		setKeyframeClipboard({ kind: "keys", anchorTime, tracks: Array.from(tracksMap.values()) });
		clearSelectionAfterCopy();
		showEditorToast(`${tr("Скопировано ключей:")} ${entries.length} (${tr("якорь")} ${anchorTime.toFixed(3)}s)`);
		return true;
	}

	const selectedEvents = getSelectedEventsForInspector(); // выделенные события для копирования
	if (selectedEvents.length > 0) {
		const anchorTime = Math.min(...selectedEvents.map(entry => snapTimeToFrame(Number(entry.event.time)))); // крайнее левое выделенное событие — начало группы
		const functionOrder = getEventFunctionTracks().map(group => group.name); // порядок функций в списке для переноса вставки по Y (как дорожки у ключей)
		setKeyframeClipboard({
			kind: "events",
			anchorTime,
			events: selectedEvents.map(entry => ({
				offset: snapTimeToFrame(Number(entry.event.time)) - anchorTime,
				rowIndex: Math.max(0, functionOrder.indexOf(entry.event.functionName || "")), // позиция функции события в отображаемом списке
				event: { ...entry.event }
			}))
		});
		clearSelectionAfterCopy();
		showEditorToast(`${tr("Скопировано событий:")} ${selectedEvents.length}`);
		return true;
	}

	showEditorToast(tr("Нет выделения для копирования"));
	return false;
}

// Вычисляет точку вставки по X: крайний левый (минимальный) выделенный ключ или позиция playhead.
// Скопированная группа ложится поверх выделения, начиная с его минимального времени.
function getPasteAnchorTime(kind) {
	if (kind === "events") {
		const selectedEvents = getSelectedEventsForInspector(); // выделенные события назначения
		if (selectedEvents.length > 0) {
			return Math.min(...selectedEvents.map(entry => snapTimeToFrame(Number(entry.event.time))));
		}
		return snapTimeToFrame(Math.max(0, Number(config.currentTime) || 0));
	}
	const entries = getSelectedKeyframeEntries(); // выделенные ключи назначения
	if (entries.length > 0) {
		return Math.min(...entries.map(entry => snapTimeToFrame(Number(entry.keyframe.time))));
	}
	return snapTimeToFrame(Math.max(0, Number(config.currentTime) || 0));
}

// Находит индекс отображаемой строки, которой принадлежит кривая (групповая строка содержит несколько кривых).
function getDisplayRowIndexByCurve(displayRows, curve) {
	return displayRows.findIndex(row => row.kind === "group" ? row.curves.includes(curve) : row.curve === curve);
}

// Собирает кривые назначения для вставки буфера по отображаемым строкам от базовой строки.
// В групповую строку попадают только свойства с теми же именами, что и в буфере:
// если у объекта назначения одно свойство из трёх скопированных — вставится только оно, без затирания чужих значений.
// В обычные строки буфер раскладывается по Y со смещением, как раньше.
function resolvePasteTargetsByRows(displayRows, baseRowIndex, bufferTracks) {
	const targets = new Map(); // trackId буфера -> кривая назначения.
	if (displayRows.length === 0 || baseRowIndex < 0) return targets;
	const minRow = Math.min(...bufferTracks.map(track => track.rowIndex)); // верхняя дорожка буфера для нормализации смещений по Y
	bufferTracks.forEach(track => {
		const rowIndexOffset = track.rowIndex - minRow; // смещение дорожки относительно верхней дорожки буфера
		const targetRowIndex = Math.min(displayRows.length - 1, Math.max(0, baseRowIndex + rowIndexOffset)); // строка назначения со смещением по Y
		const targetRow = displayRows[targetRowIndex]; // отображаемая строка назначения
		const sourceTrack = getTrack(track.trackId); // свойство исходной дорожки буфера
		if (targetRow.kind === "group") {
			// Только свойство с тем же именем: отсутствующие у объекта свойства пропускаются.
			const matchedCurve = targetRow.curves.find(curve => curve.propertyName === sourceTrack.propertyName && (curve.type || "") === sourceTrack.type);
			if (matchedCurve) targets.set(track.trackId, matchedCurve);
			return;
		}
		targets.set(track.trackId, targetRow.curve);
	});
	return targets;
}

// Определяет базовую отображаемую строку вставки: верхняя выделенная ключами строка,
// иначе выбранная строка списка свойств, иначе первая строка (вставка от playhead).
function getPasteBaseRowIndex(displayRows) {
	const selectedEntries = getSelectedKeyframeEntries(); // выделение назначения для привязки по Y
	if (selectedEntries.length > 0) {
		const targetIndexes = selectedEntries.map(entry => getDisplayRowIndexByCurve(displayRows, entry.curve)).filter(index => index >= 0); // индексы выделенных строк
		if (targetIndexes.length > 0) return Math.min(...targetIndexes);
	}
	const selectedLi = document.querySelector("#property-list li.selected"); // выбранная строка списка свойств
	if (selectedLi) return Number(selectedLi.dataset.trackIndex) || 0;
	return 0;
}

// Вставляет скопированные ключи поверх имеющихся: первый ключ группы попадает в якорь,
// остальные раскладываются вправо от него. anchorOverride задаёт точку вставки явно (дублирование),
// targetTrackIdOverride — свойство назначения под курсором (вставка из контекстного меню).
function pasteClipboardKeyframes(anchorOverride = null, targetTrackIdOverride = null) {
	const clipboard = getKeyframeClipboard(); // снимок буфера из localStorage: кадры могли быть скопированы в другой вкладке
	if (!clipboard || clipboard.kind !== "keys" || !clipboard.tracks.length) return false;

	const anchorTime = Number.isFinite(anchorOverride) ? snapTimeToFrame(anchorOverride) : getPasteAnchorTime("keys"); // точка вставки по X: группа раскладывается вправо от неё
	const insertedSnapshots = []; // снимки вставленных ключей для восстановления выделения
	const touchedCurves = new Set(); // изменённые кривые для сортировки и merge
	const displayRows = getDisplayTrackRows(); // отображаемые строки с учётом группировки свойств
	const overrideBaseIndex = targetTrackIdOverride
		? getDisplayRowIndexByCurve(displayRows, getCurveById(targetTrackIdOverride))
		: -1; // индекс строки свойства под курсором в отображаемом списке (-1 — вставка по обычным правилам)

	// Базовая строка вставки: свойство под курсором имеет приоритет, иначе выделение/выбранная строка списка.
	const baseRowIndex = overrideBaseIndex >= 0 ? overrideBaseIndex : getPasteBaseRowIndex(displayRows);
	const pasteTargets = resolvePasteTargetsByRows(displayRows, baseRowIndex, clipboard.tracks); // карта назначений буфера по свойствам

	clipboard.tracks.forEach(track => {
		const targetCurve = pasteTargets.get(track.trackId); // дорожка назначения по Y (null — свойства нет у объекта назначения)
		if (!targetCurve) return;

		const targetTrackId = getTrackId(targetCurve); // идентификатор дорожки назначения
		track.keys.forEach(item => {
			const newTime = snapTimeToFrame(anchorTime + item.offset); // время вставляемого ключа: якорь + смещение вправо
			const pastedKey = AnimationCurve.normalizeKey({ ...item.key, time: newTime }); // вставляемый ключ с сохранёнными касательными
			// Вставка поверх: удаляем существующие ключи в том же кадре.
			targetCurve.keys = targetCurve.keys.filter(key => Math.abs(snapTimeToFrame(Number(key.time)) - newTime) >= 0.001);
			targetCurve.keys.push(pastedKey);
			touchedCurves.add(targetCurve);
			insertedSnapshots.push({ trackId: targetTrackId, time: newTime, value: pastedKey.value });
		});
	});

	if (insertedSnapshots.length === 0) {
		showEditorToast(tr("Не найдено дорожек для вставки"));
		return false;
	}

	touchedCurves.forEach(curve => {
		curve.keys.sort((a, b) => a.time - b.time);
		// Несколько дорожек буфера могли попасть в одну цель у края списка: убираем дубли в пользу вставленных.
		insertedSnapshots.filter(snapshot => snapshot.trackId === getTrackId(curve)).forEach(snapshot => {
			const preferredKeys = curve.keys.filter(key => Math.abs(key.time - snapshot.time) < 0.001 && Math.abs(key.value - snapshot.value) < 0.000001); // вставленные ключи этого времени
			mergeOverlappingKeyframes(curve, snapshot.time, preferredKeys);
		});
	});

	// Все дорожки назначения взяты из видимого списка: синхронизируем его с полным списком клипа.
	syncFilteredCurvesBackToSource();
	applyTimelineSearchFilter(currentTimelineSearchText);
	rebuildSelectionAfterKeyframeMerge(insertedSnapshots);
	config.forceAnimationRefresh = true;
	renderTracks();
	updateRulers();
	updatePlayhead();
	recordHistory(tr("Вставка ключей"));
	showEditorToast(`${tr("Вставлено ключей:")} ${insertedSnapshots.length} (${tr("якорь")} ${anchorTime.toFixed(3)}s)`);
	return true;
}

// Вставляет скопированные события поверх имеющихся: первое событие группы попадает в якорь,
// остальные раскладываются вправо от него. anchorOverride задаёт точку вставки явно (курсор, дублирование),
// targetFunctionNameOverride — функция события назначения (вставка в другое событие под курсором/выделением).
function pasteClipboardEvents(anchorOverride = null, targetFunctionNameOverride = null) {
	const clipboard = getKeyframeClipboard(); // снимок буфера из localStorage: события могли быть скопированы в другой вкладке
	if (!clipboard || clipboard.kind !== "events" || !clipboard.events.length) return false;

	const anchorTime = Number.isFinite(anchorOverride) ? snapTimeToFrame(anchorOverride) : getPasteAnchorTime("events"); // точка вставки событий по X: группа раскладывается вправо
	if (!Array.isArray(animationData.events)) animationData.events = [];
	const hasFunctionOverride = typeof targetFunctionNameOverride === "string"; // признак переноса вставки в другую функцию события
	const functionGroups = getEventFunctionTracks(); // отображаемый список функций для раскладки группы по Y
	const overrideBaseIndex = hasFunctionOverride
		? functionGroups.findIndex(group => group.name === targetFunctionNameOverride)
		: -1; // индекс функции назначения в списке (-1 — перенос без раскладки по строкам)
	const minRow = Math.min(...clipboard.events.map(item => item.rowIndex ?? 0)); // верхняя функция буфера для нормализации смещений по Y

	// Сначала собираем всю группу: вставка по одному событию с filter на каждой итерации
	// сдвигала индексы уже вставленных событий и могла удалять их при переносе в одну функцию.
	const pastedEvents = clipboard.events.map(item => {
		const newTime = snapTimeToFrame(anchorTime + item.offset); // время вставляемого события: якорь + смещение вправо
		const pastedEvent = { ...item.event, time: newTime }; // вставляемое событие с новым временем
		// Как у ключей: группа раскладывается по строкам от функции назначения,
		// сохраняя относительные позиции функций, а не сливаясь в одну.
		if (hasFunctionOverride) {
			if (overrideBaseIndex >= 0 && functionGroups.length > 0) {
				const targetIndex = Math.min(functionGroups.length - 1, Math.max(0, overrideBaseIndex + ((item.rowIndex ?? 0) - minRow))); // строка функции назначения с учётом смещения
				pastedEvent.functionName = functionGroups[targetIndex].name;
			} else {
				pastedEvent.functionName = targetFunctionNameOverride; // запасной вариант: список функций недоступен
			}
		}
		return pastedEvent;
	});
	// Вставка поверх: одним проходом удаляем старые события тех же функций в тех же кадрах.
	animationData.events = animationData.events.filter(event => !pastedEvents.some(pasted =>
		Math.abs(snapTimeToFrame(Number(event.time)) - snapTimeToFrame(Number(pasted.time))) < 0.001 &&
		(event.functionName || "") === (pasted.functionName || "")
	));
	animationData.events.push(...pastedEvents);
	// Индексы определяем по ссылкам на объекты после всех изменений массива.
	const insertedIndexes = pastedEvents.map(pasted => animationData.events.indexOf(pasted)); // индексы новых событий для выделения

	selectedKeyframes = [];
	selectedMasterTimes = [];
	selectedEventIndexes = insertedIndexes;
	if (hasFunctionOverride) selectedEventFunctionName = targetFunctionNameOverride; // подсветка функции назначения в списке слева
	refreshTimelineAfterEventChange();
	showEventDetails(getSelectedEventsForInspector());
	showEditorToast(`${tr("Вставлено событий:")} ${insertedIndexes.length}`);
	return true;
}

// Вставляет содержимое буфера обмена в зависимости от его типа и текущего режима.
function pasteClipboard() {
	const clipboard = getKeyframeClipboard(); // читаем буфер из localStorage: кадры могли быть скопированы в другой вкладке
	if (!clipboard) {
		showEditorToast(tr("Буфер обмена пуст"));
		return false;
	}
	if (clipboard.kind === "events") {
		const selectedEvents = getSelectedEventsForInspector(); // выделенные события назначения
		// Как у ключей: вставка на выделение переносит группу в функцию выделенного события.
		const targetFunctionName = selectedEvents.length > 0 ? (selectedEvents[0].event.functionName || "") : null; // функция назначения из выделения
		return pasteClipboardEvents(null, targetFunctionName);
	}
	if (timelineEventsMode) {
		showEditorToast(tr("Буфер содержит ключи: переключитесь в режим свойств"));
		return false;
	}
	return pasteClipboardKeyframes();
}

// Вставка из контекстного меню: события ложатся под новое выделение, а без него — под курсор.
function pasteClipboardFromContext() {
	const clipboard = getKeyframeClipboard(); // читаем буфер из localStorage: кадры могли быть скопированы в другой вкладке
	if (!clipboard) {
		showEditorToast(tr("Буфер обмена пуст"));
		return false;
	}
	if (clipboard.kind === "events") {
		const context = timelineContextMenuContext; // контекст показа меню с позицией курсора и событием под ним
		// Новое выделение имеет приоритет, как у ключей свойств; иначе якорь — позиция курсора.
		const cursorAnchor = selectedEventIndexes.length === 0 && context
			? getTimelineTimeFromClientX(context.clientX, context.element)
			: null; // время под курсором для вставки без выделения
		const targetFunctionName = context && context.functionName !== null && context.functionName !== undefined
			? context.functionName
			: null; // функция события под курсором — назначение вставки
		return pasteClipboardEvents(cursorAnchor, targetFunctionName);
	}
	if (timelineEventsMode) {
		showEditorToast(tr("Буфер содержит ключи: переключитесь в режим свойств"));
		return false;
	}
	const context = timelineContextMenuContext; // контекст показа меню с позицией курсора и свойством под ним
	// Без нового выделения вставляем под курсор в свойство, на котором открыто меню.
	if (selectedKeyframes.length === 0 && context && context.trackId) {
		const cursorAnchor = getTimelineTimeFromClientX(context.clientX, context.element); // время под курсором для вставки
		return pasteClipboardKeyframes(cursorAnchor, context.trackId);
	}
	return pasteClipboardKeyframes();
}

// Вырезает выделенные ключи: копирует в буфер и удаляет из клипа (Ctrl+X).
function cutSelectedKeyframes() {
	// Копирование сбрасывает выделение, поэтому запоминаем его для последующего удаления.
	const savedKeySelection = [...selectedKeyframes]; // выделенные ключи до копирования
	const savedEventSelection = [...selectedEventIndexes]; // выделенные события до копирования
	if (!copySelectedKeyframes()) return false;
	if (getKeyframeClipboard()?.kind === "events") {
		selectedEventIndexes = savedEventSelection;
		return deleteSelectedEvents();
	}
	selectedKeyframes = savedKeySelection;
	return deleteSelectedKeyframes();
}

// Дублирует выделение сразу после крайнего правого ключа, не затирая буфер обмена (Ctrl+D).
function duplicateSelectedKeyframes() {
	const savedClipboard = getKeyframeClipboard(); // буфер обмена до дублирования (снимок из localStorage)
	// Якорь и ширина считаются ДО копирования: copy сбрасывает выделение.
	const entries = getSelectedKeyframeEntries(); // выделенные ключи для дублирования
	const events = getSelectedEventsForInspector(); // выделенные события для дублирования
	let duplicateAnchor = null; // точка вставки дубликата
	if (!timelineEventsMode && entries.length > 0) {
		const times = entries.map(entry => snapTimeToFrame(Number(entry.keyframe.time))); // времена выделения
		duplicateAnchor = Math.max(...times) + 1 / getTimelineFrameRate(); // кадр сразу за крайним правым выделенным ключом
	} else if (events.length > 0) {
		duplicateAnchor = Math.max(...events.map(entry => snapTimeToFrame(Number(entry.event.time)))) + 1 / getTimelineFrameRate(); // кадр за крайним правым событием
	}
	if (duplicateAnchor === null) {
		showEditorToast(tr("Нет выделения для дублирования"));
		return false;
	}
	if (!copySelectedKeyframes()) return false;
	const buffer = getKeyframeClipboard(); // свежая копия выделения
	let pasted = false;
	if (buffer.kind === "events") {
		const savedCurrentTime = config.currentTime; // позиция playhead до временной подмены
		selectedEventIndexes = [];
		config.currentTime = duplicateAnchor;
		pasted = pasteClipboardEvents();
		config.currentTime = savedCurrentTime;
		updatePlayhead();
	} else {
		pasted = pasteClipboardKeyframes(duplicateAnchor);
	}
	setKeyframeClipboard(savedClipboard); // дублирование не должно затирать буфер обмена (в том числе в localStorage)
	return pasted;
}

// --- Выделение всего и зеркалирование ---

// Выделяет все ключи клипа (или все события в режиме событий) — Ctrl+A.
function selectAllTimelineItems() {
	if (timelineEventsMode) {
		selectedEventIndexes = (animationData.events || []).map((_, index) => index);
		selectedKeyframes = [];
		selectedMasterTimes = [];
		updateEventSelectionVisuals();
		showEventDetails(getSelectedEventsForInspector());
		return selectedEventIndexes.length > 0;
	}
	const allSelection = []; // выделение всех видимых ключей
	const allTimes = new Set(); // времена всех ключей для master-выделения
	animationData.curves.forEach(curve => {
		const trackId = getTrackId(curve); // идентификатор дорожки
		curve.keys.forEach((key, keyIndex) => {
			allSelection.push({ trackId, keyIndex });
			allTimes.add(snapTimeToFrame(Number(key.time)));
		});
	});
	selectedKeyframes = allSelection;
	selectedMasterTimes = Array.from(allTimes).sort((a, b) => a - b);
	selectedEventIndexes = [];
	updateKeyframeSelectionVisuals();
	updateMasterSelectionVisuals();
	updateEventSelectionVisuals();
	return allSelection.length > 0;
}

// Выделяет все ключи, отображаемые в #tracks, у дорожек с указанными trackId (общая основа для выделения свойства/объекта).
function selectRenderedKeyframesByTrackIds(trackIds) {
	if (timelineEventsMode || !trackIds || trackIds.size === 0) return false;
	const selection = []; // выделение ключей только из отрисованных дорожек
	const times = new Set(); // времена выделенных ключей для master-выделения
	tracksEl.querySelectorAll(".keyframe").forEach(keyEl => {
		if (!trackIds.has(keyEl.dataset.trackId)) return;
		// Групповой ключ выделяет все скрытые ключи свойств объекта в этом кадре.
		getKeyframeSelectionEntries(keyEl).forEach(entry => selection.push({ trackId: entry.trackId, keyIndex: Number(entry.keyIndex) }));
		times.add(snapTimeToFrame(Number(keyEl.dataset.time)));
	});
	if (selection.length === 0) return false;
	selectedKeyframes = selection;
	selectedMasterTimes = Array.from(times).sort((a, b) => a - b);
	selectedEventIndexes = [];
	updateKeyframeSelectionVisuals();
	updateMasterSelectionVisuals();
	updateEventSelectionVisuals();
	return true;
}

// Выделяет все отображаемые ключи свойства, на котором был сделан правый клик (пункт контекстного меню).
function selectPropertyKeyframesFromContext() {
	const trackId = timelineContextMenuContext ? timelineContextMenuContext.trackId : null; // свойство под курсором при открытии меню
	if (!trackId) {
		showEditorToast(tr("Не удалось определить свойство под курсором"));
		return false;
	}
	return selectRenderedKeyframesByTrackIds(new Set([trackId]));
}

// Выделяет все отображаемые ключи всех свойств объекта, извлечённого из свойства под курсором (пункт контекстного меню).
function selectObjectKeyframesFromContext() {
	const trackId = timelineContextMenuContext ? timelineContextMenuContext.trackId : null; // свойство под курсором при открытии меню
	if (!trackId) {
		showEditorToast(tr("Не удалось определить объект под курсором"));
		return false;
	}
	const objectPath = trackId.split("|")[0]; // имя объекта — первая часть trackId (path|type|propertyName)
	const objectTrackIds = new Set(); // дорожки всех свойств этого объекта, отображаемые в #tracks
	tracksEl.querySelectorAll(".keyframe").forEach(keyEl => {
		const keyTrackId = keyEl.dataset.trackId; // дорожка отрисованного ключа
		if (keyTrackId.split("|")[0] === objectPath) objectTrackIds.add(keyTrackId);
	});
	return selectRenderedKeyframesByTrackIds(objectTrackIds);
}

// Выделяет все отображаемые метки функции события под курсором (режим событий, пункт контекстного меню).
function selectEventMarkersFromContext() {
	const functionName = timelineContextMenuContext ? timelineContextMenuContext.functionName : null; // функция события под курсором при открытии меню
	if (!timelineEventsMode || functionName === null || functionName === undefined) {
		showEditorToast(tr("Не удалось определить событие под курсором"));
		return false;
	}
	const indexes = []; // индексы событий функции, отображаемые в #tracks (с учётом поиска)
	getEventFunctionTracks().forEach(group => {
		if (group.name !== functionName) return;
		group.entries.forEach(entry => indexes.push(entry.index));
	});
	if (indexes.length === 0) return false;
	selectedEventIndexes = indexes;
	selectedKeyframes = [];
	selectedMasterTimes = [];
	selectedEventFunctionName = functionName;
	renderPropertyList();
	updateEventSelectionVisuals();
	updateKeyframeSelectionVisuals();
	updateMasterSelectionVisuals();
	showEventDetails(getSelectedEventsForInspector());
	return true;
}

// Зеркально разворачивает выделенные ключи во времени вокруг центра выделения (клавиша M).
function mirrorSelectedKeyframes() {
	const entries = getSelectedKeyframeEntries(); // выделенные ключи для разворота
	if (entries.length < 2) {
		showEditorToast(tr("Выделите минимум два ключа для разворота"));
		return false;
	}
	const times = entries.map(entry => snapTimeToFrame(Number(entry.keyframe.time))); // времена выделения
	const minTime = Math.min(...times); // левая граница выделения
	const maxTime = Math.max(...times); // правая граница выделения
	const movedSnapshots = []; // снимки ключей после разворота

	entries.forEach(entry => {
		const oldTime = snapTimeToFrame(Number(entry.keyframe.time)); // время ключа до разворота
		const newTime = snapTimeToFrame(minTime + maxTime - oldTime); // зеркальное время ключа
		const oldInTangent = entry.keyframe.inTangent; // старый левый наклон
		const oldOutTangent = entry.keyframe.outTangent; // старый правый наклон
		entry.keyframe.time = newTime;
		// При развороте времени касательные меняются местами и знаком.
		entry.keyframe.inTangent = Number.isFinite(Number(oldOutTangent)) ? -Number(oldOutTangent) : oldOutTangent;
		entry.keyframe.outTangent = Number.isFinite(Number(oldInTangent)) ? -Number(oldInTangent) : oldInTangent;
		const oldInMode = entry.keyframe.inMode; // старый режим левого рычага
		entry.keyframe.inMode = entry.keyframe.outMode;
		entry.keyframe.outMode = oldInMode;
		const oldInWeight = entry.keyframe.inWeight; // старый вес левого рычага
		entry.keyframe.inWeight = entry.keyframe.outWeight;
		entry.keyframe.outWeight = oldInWeight;
		movedSnapshots.push({ trackId: entry.trackId, time: newTime, value: entry.keyframe.value });
	});

	const touchedCurves = new Set(entries.map(entry => entry.curve)); // кривые с развёрнутыми ключами
	touchedCurves.forEach(curve => {
		curve.keys.sort((a, b) => a.time - b.time);
		const curveTimes = Array.from(new Set(curve.keys.map(key => snapTimeToFrame(Number(key.time))))); // уникальные времена после разворота
		curveTimes.forEach(time => mergeOverlappingKeyframes(curve, time));
		curve.keys.sort((a, b) => a.time - b.time);
	});

	rebuildSelectionAfterKeyframeMerge(movedSnapshots);
	config.forceAnimationRefresh = true;
	renderTracks();
	updateRulers();
	updatePlayhead();
	recordHistory(tr("Разворот ключей"));
	showEditorToast(`${tr("Развёрнуто ключей:")} ${entries.length}`);
	return true;
}

// --- Навигация по ключам и покадровое редактирование ---

// Собирает отсортированные уникальные времена всех ключей (или событий в режиме событий).
function collectTimelineNavigationTimes() {
	if (timelineEventsMode) {
		return Array.from(new Set((animationData.events || []).map(event => snapTimeToFrame(Number(event.time) || 0)))).sort((a, b) => a - b);
	}
	return Array.from(new Set(getFullAnimationCurves().flatMap(curve => curve.keys.map(key => snapTimeToFrame(Number(key.time) || 0))))).sort((a, b) => a - b);
}

// Перемещает playhead к соседнему ключу: direction = -1 (предыдущий) или +1 (следующий).
function jumpToAdjacentKeyframe(direction) {
	const times = collectTimelineNavigationTimes(); // все времена ключей клипа
	if (times.length === 0) return;
	const currentTime = snapTimeToFrame(Number(config.currentTime) || 0); // текущая позиция playhead
	const eps = 0.0005; // допуск сравнения времён
	let targetTime = null; // время перехода
	if (direction > 0) {
		targetTime = times.find(time => time > currentTime + eps) ?? times[0];
	} else {
		targetTime = [...times].reverse().find(time => time < currentTime - eps) ?? times[times.length - 1];
	}
	config.currentTime = targetTime;
	updatePlayhead();
}

// Перемещает playhead к началу или концу клипа (Home / End).
function jumpPlayheadToBoundary(toEnd) {
	config.currentTime = toEnd ? Math.max(0, Number(config.duration) || 0) : 0;
	updatePlayhead();
}

// Сдвигает выделенные ключи на целое число кадров (стрелки ←/→); без выделения двигает playhead.
function nudgeSelectionByFrames(frameDelta) {
	if (selectedEventIndexes.length > 0) {
		const timeDelta = frameDelta / getTimelineFrameRate(); // сдвиг времени событий
		selectedEventIndexes.forEach(index => {
			const event = animationData.events?.[index]; // сдвигаемое событие
			if (!event) return;
			event.time = snapTimeToFrame(Math.max(0, Number(event.time) + timeDelta));
		});
		refreshTimelineAfterEventChange();
		showEventDetails(getSelectedEventsForInspector());
		return;
	}

	const entries = getSelectedKeyframeEntries(); // выделенные ключи для сдвига
	if (entries.length === 0) {
		config.currentTime = Math.max(0, snapTimeToFrame((Number(config.currentTime) || 0) + frameDelta / getTimelineFrameRate()));
		updatePlayhead();
		return;
	}

	const timeDelta = frameDelta / getTimelineFrameRate(); // сдвиг времени ключей
	const minTime = Math.min(...entries.map(entry => snapTimeToFrame(Number(entry.keyframe.time)))); // крайний левый ключ выделения
	const allowedDelta = Math.max(timeDelta, -minTime); // сдвиг с защитой от отрицательного времени
	if (Math.abs(allowedDelta) < 0.000001) return;
	const movedSnapshots = []; // снимки сдвинутых ключей

	entries.forEach(entry => {
		entry.keyframe.time = snapTimeToFrame(Math.max(0, Number(entry.keyframe.time) + allowedDelta));
		movedSnapshots.push({ trackId: entry.trackId, time: entry.keyframe.time, value: entry.keyframe.value });
	});

	const touchedCurves = new Set(entries.map(entry => entry.curve)); // изменённые кривые
	touchedCurves.forEach(curve => {
		curve.keys.sort((a, b) => a.time - b.time);
		const curveTimes = Array.from(new Set(curve.keys.map(key => snapTimeToFrame(Number(key.time))))); // времена для устранения дублей
		curveTimes.forEach(time => mergeOverlappingKeyframes(curve, time, entries.filter(entry => entry.curve === curve).map(entry => entry.keyframe)));
		curve.keys.sort((a, b) => a.time - b.time);
	});

	rebuildSelectionAfterKeyframeMerge(movedSnapshots);
	config.forceAnimationRefresh = true;
	renderTracks();
	updateRulers();
	updatePlayhead();
	recordHistory(tr("Сдвиг ключей"));
}

// Смещает значения выделенных ключей на величину шага (стрелки ↑/↓).
function offsetSelectedKeyframeValues(valueDelta) {
	const entries = getSelectedKeyframeEntries(); // выделенные ключи для изменения значений
	if (entries.length === 0) return false;
	entries.forEach(entry => {
		entry.keyframe.value = Number(entry.keyframe.value) + valueDelta;
	});
	config.forceAnimationRefresh = true;
	refreshTimelineAfterKeyframeChange({ preserveSelection: true, hideInspector: false });
	recordHistory(tr("Смещение значений"));
	return true;
}

// --- Горячие клавиши редактора ---

// Проверяет, что открыто модальное окно, перехватывающее горячие клавиши таймлайна.
function isModalEditorOpen() {
	return Boolean(curveEditorModal?.classList.contains("visible") || addPropertyModal?.classList.contains("visible"));
}

window.addEventListener("keydown", e => {
	if (isEditingTextField(e.target)) return;
	const key = e.key.toLowerCase(); // нормализованная клавиша для раскладконезависимых шорткатов
	const code = e.code; // физическая клавиша (работает и в русской раскладке)
	const ctrl = e.ctrlKey || e.metaKey; // модификатор Ctrl/Cmd

	if (ctrl && code === "KeyZ") {
		e.preventDefault();
		if (e.shiftKey) redoHistory(); else undoHistory();
		return;
	}
	if (ctrl && code === "KeyY") {
		e.preventDefault();
		redoHistory();
		return;
	}
	if (isModalEditorOpen()) return;
	if (isDraggingKeyframe || isSelecting || isPanning || isDraggingPlayhead) return;

	if (ctrl && code === "KeyC") {
		e.preventDefault();
		copySelectedKeyframes();
		return;
	}
	if (ctrl && code === "KeyX") {
		e.preventDefault();
		cutSelectedKeyframes();
		return;
	}
	if (ctrl && code === "KeyV") {
		e.preventDefault();
		pasteClipboard();
		return;
	}
	if (ctrl && code === "KeyD") {
		e.preventDefault();
		duplicateSelectedKeyframes();
		return;
	}
	if (ctrl && code === "KeyA") {
		e.preventDefault();
		selectAllTimelineItems();
		return;
	}
	if (ctrl) return;

	if (code === "Comma") {
		e.preventDefault();
		jumpToAdjacentKeyframe(-1);
		return;
	}
	if (code === "Period") {
		e.preventDefault();
		jumpToAdjacentKeyframe(1);
		return;
	}
	if (key === "home") {
		e.preventDefault();
		jumpPlayheadToBoundary(false);
		return;
	}
	if (key === "end") {
		e.preventDefault();
		jumpPlayheadToBoundary(true);
		return;
	}
	if (code === "ArrowLeft" || code === "ArrowRight") {
		e.preventDefault();
		const frames = (e.shiftKey ? 10 : 1) * (code === "ArrowLeft" ? -1 : 1); // шаг сдвига в кадрах
		nudgeSelectionByFrames(frames);
		return;
	}
	if (code === "ArrowUp" || code === "ArrowDown") {
		const step = (e.shiftKey ? 1 : 0.1) * (code === "ArrowUp" ? 1 : -1); // шаг изменения значения
		if (offsetSelectedKeyframeValues(step)) e.preventDefault();
		return;
	}
	if (code === "KeyM") {
		if (selectedKeyframes.length > 0) {
			e.preventDefault();
			mirrorSelectedKeyframes();
		}
		return;
	}
	if (key === " " || code === "Space") {
		e.preventDefault();
		togglePlayback();
	}
});

// --- Контекстное меню таймлайна ---
let timelineContextMenuEl = null; // DOM-элемент контекстного меню таймлайна
let timelineContextMenuItems = null; // кэш пунктов меню: { button, isDisabled }, создаётся один раз
let timelineContextMenuContext = null; // контекст текущего показа меню (позиция курсора и элемент)

// Создаёт (при первом вызове) кнопки контекстного меню и вешает обработчики один раз.
function buildTimelineContextMenuItems(menu) {
	const definitions = [ // статичные описания команд: { label, action, isDisabled }
		{ label: tr("Копировать (Ctrl+C)"), action: copySelectedKeyframes, isDisabled: () => selectedKeyframes.length === 0 && selectedEventIndexes.length === 0 },
		{ label: tr("Вырезать (Ctrl+X)"), action: cutSelectedKeyframes, isDisabled: () => selectedKeyframes.length === 0 && selectedEventIndexes.length === 0 },
		{ label: tr("Вставить (Ctrl+V)"), action: pasteClipboardFromContext, isDisabled: () => !getKeyframeClipboard() },
		{ label: tr("Дублировать (Ctrl+D)"), action: duplicateSelectedKeyframes, isDisabled: () => selectedKeyframes.length === 0 && selectedEventIndexes.length === 0 },
		{ label: tr("Удалить (Del)"), action: () => (selectedEventIndexes.length > 0 ? deleteSelectedEvents() : deleteSelectedKeyframes()), isDisabled: () => selectedKeyframes.length === 0 && selectedEventIndexes.length === 0 },
		{ label: tr("Изменить значение..."), action: editSelectedKeyframeValuePrompt, isDisabled: () => selectedKeyframes.length === 0 || timelineEventsMode },
		{ label: tr("Инвертировать кадры (M)"), action: mirrorSelectedKeyframes, isDisabled: () => selectedKeyframes.length < 2 },
		{ label: tr("Выделить всё (Ctrl+A)"), action: selectAllTimelineItems, isDisabled: () => false },
		{ label: tr("Выделить кадры свойства"), action: selectPropertyKeyframesFromContext, isDisabled: () => timelineEventsMode || !timelineContextMenuContext || !timelineContextMenuContext.trackId },
		{ label: tr("Выделить кадры объекта"), action: selectObjectKeyframesFromContext, isDisabled: () => timelineEventsMode || !timelineContextMenuContext || !timelineContextMenuContext.trackId },
		{ label: tr("Выделить метки события"), action: selectEventMarkersFromContext, isDisabled: () => !timelineEventsMode || !timelineContextMenuContext || timelineContextMenuContext.functionName === null || timelineContextMenuContext.functionName === undefined },
		{ label: tr("Добавить кадр"), action: () => addMasterKeyframeAtTimelinePosition(timelineContextMenuContext.clientX, timelineContextMenuContext.element), isDisabled: () => timelineEventsMode },
		{ label: tr("Добавить событие"), action: () => addEventAtTimelinePosition(timelineContextMenuContext.clientX, eventsTrackEl), isDisabled: () => false },
		{ label: tr("Режимы рычагов"), isSeparator: true, isDisabled: () => selectedKeyframes.length === 0 || timelineEventsMode },
		{ label: tr("Рычаги: Free"), action: () => setSelectedKeyframesTangentMode("free"), isDisabled: () => selectedKeyframes.length === 0 || timelineEventsMode },
		{ label: tr("Рычаги: Linear"), action: () => setSelectedKeyframesTangentMode("linear"), isDisabled: () => selectedKeyframes.length === 0 || timelineEventsMode },
		{ label: tr("Рычаги: Constant"), action: () => setSelectedKeyframesTangentMode("constant"), isDisabled: () => selectedKeyframes.length === 0 || timelineEventsMode },
		{ label: tr("Рычаги: Weighted"), action: () => setSelectedKeyframesTangentMode("weighted"), isDisabled: () => selectedKeyframes.length === 0 || timelineEventsMode },
	];
	timelineContextMenuItems = definitions.map(definition => {
		if (definition.isSeparator) {
			const separator = document.createElement("div"); // заголовок-разделитель группы пунктов меню (создаётся один раз)
			separator.className = "timeline-context-menu-separator";
			separator.textContent = definition.label;
			menu.appendChild(separator);
			return { button: separator, isDisabled: definition.isDisabled };
		}
		const button = document.createElement("button"); // пункт контекстного меню (создаётся один раз)
		button.type = "button";
		button.textContent = definition.label;
		button.addEventListener("click", () => {
			hideTimelineContextMenu();
			definition.action();
		});
		menu.appendChild(button);
		return { button, isDisabled: definition.isDisabled };
	});
}

// Создаёт (при первом вызове) и возвращает контейнер контекстного меню с закэшированными кнопками.
function getTimelineContextMenu() {
	if (timelineContextMenuEl) return timelineContextMenuEl;
	timelineContextMenuEl = document.createElement("div");
	timelineContextMenuEl.className = "timeline-context-menu";
	timelineContextMenuEl.style.display = "none";
	document.body.appendChild(timelineContextMenuEl);
	buildTimelineContextMenuItems(timelineContextMenuEl);
	return timelineContextMenuEl;
}

// Скрывает контекстное меню таймлайна.
function hideTimelineContextMenu() {
	if (timelineContextMenuEl) timelineContextMenuEl.style.display = "none";
}

// Запрашивает через window.prompt новое значение и применяет его ко всем выделенным ключам.
function editSelectedKeyframeValuePrompt() {
	const entries = getSelectedKeyframeEntries(); // выделенные ключи для изменения значения
	if (entries.length === 0) return;

	const firstValue = entries[0].keyframe.value; // значение первого ключа для подстановки в prompt
	const hasDifferentValue = entries.some(entry => Math.abs(entry.keyframe.value - firstValue) >= 0.000001); // признак разных значений в выделении
	const defaultValue = hasDifferentValue ? "" : `${firstValue}`; // значение по умолчанию в окне ввода
	const input = window.prompt(`${tr("Новое значение для выделенных ключей (")}${entries.length}):`, defaultValue); // результат ввода пользователя
	if (input === null) return; // пользователь нажал "Отмена"

	const parsedValue = parseFloat(input); // новое значение ключевых кадров
	if (!Number.isFinite(parsedValue)) return;

	entries.forEach(entry => {
		entry.keyframe.value = parsedValue;
	});
	config.forceAnimationRefresh = true; // флаг принудительного обновления сцены после изменения value
	refreshTimelineAfterKeyframeChange({ preserveSelection: true, hideInspector: false });
	recordHistory(tr("Изменение значения ключей"));
}

// Применяет режим обоим рычагам всех выделенных ключей разных кривых (аналог curveKeyBothModeSelect без открытия редактора кривой).
function setSelectedKeyframesTangentMode(mode) {
	const entries = getSelectedKeyframeEntries(); // выделенные ключи разных кривых для пакетной смены режима
	if (entries.length === 0) return;
	entries.forEach(entry => {
		entry.keyframe.linkMode = "broken";
		setCurveTangentMode(entry.keyframe, "in", mode);
		setCurveTangentMode(entry.keyframe, "out", mode);
	});
	config.forceAnimationRefresh = true; // флаг принудительного обновления сцены после смены режимов рычагов
	refreshTimelineAfterKeyframeChange({ preserveSelection: true, hideInspector: false });
	recordHistory(tr("Смена режима рычагов"));
}

// Показывает контекстное меню с командами для текущей позиции и выделения.
function showTimelineContextMenu(clientX, clientY, context) {
	const menu = getTimelineContextMenu(); // контейнер меню с закэшированными кнопками
	timelineContextMenuContext = context; // запоминаем контекст для команд "на позиции курсора"
	timelineContextMenuItems.forEach(item => {
		const disabled = Boolean(item.isDisabled()); // доступность пункта по текущему выделению
		if (item.button.tagName === "DIV") item.button.classList.toggle("separator-disabled", disabled); // затемнение заголовка группы без выделения
		else item.button.disabled = disabled;
	});
	menu.style.display = "block";
	const menuRect = menu.getBoundingClientRect(); // размеры меню для placement у краёв экрана
	menu.style.left = `${Math.min(clientX, window.innerWidth - menuRect.width - 8)}px`;
	menu.style.top = `${Math.min(clientY, window.innerHeight - menuRect.height - 8)}px`;
}

timelinePanel.addEventListener("contextmenu", e => {
	e.preventDefault();
	// Правый клик по ключу добавляет его в выделение, если его там ещё нет.
	const keyEl = e.target.closest(".keyframe"); // ключ под курсором
	if (keyEl && !timelineEventsMode) {
		const trackId = keyEl.dataset.trackId; // дорожка ключа под курсором
		const keyIndex = Number(keyEl.dataset.keyIndex); // индекс ключа под курсором
		if (!selectedKeyframes.some(s => s.trackId === trackId && Number(s.keyIndex) === keyIndex)) {
			selectKeyframes(keyEl);
			updateKeyframeSelectionVisuals();
		}
	}
	const markerEl = e.target.closest(".event-marker"); // маркер события под курсором
	if (markerEl) {
		const indexes = (markerEl.dataset.eventIndexes || "").split(",").filter(Boolean).map(Number); // индексы событий маркера
		if (!indexes.some(index => selectedEventIndexes.includes(index))) {
			selectedEventIndexes = Array.from(new Set([...selectedEventIndexes, ...indexes]));
			selectedKeyframes = [];
			selectedMasterTimes = [];
			updateEventSelectionVisuals();
			updateKeyframeSelectionVisuals();
			updateMasterSelectionVisuals();
		}
	}
	const element = e.target.closest(".tracks, .master-track, .events-track") || tracksEl; // элемент для пересчёта координат времени
	// Определяем свойство под курсором: сначала по ключу/дорожке, затем по строке на высоте курсора.
	const trackEl = e.target.closest(".keyframe, .track-row"); // ключ или дорожка под курсором
	let contextTrackId = trackEl ? (trackEl.dataset.trackId ?? null) : null; // trackId свойства под курсором (у групповой дорожки — первая кривая группы)
	let contextFunctionName = trackEl && trackEl.classList.contains("event-function-row") ? trackEl.dataset.functionName : null; // функция события под курсором (режим событий)
	if (contextTrackId === null && contextFunctionName === null && tracksEl.contains(e.target)) {
		const rowAtCursor = Array.from(tracksEl.querySelectorAll(".track-row")).find(row => {
			const rowRect = row.getBoundingClientRect(); // границы строки дорожки для проверки попадания по Y
			return e.clientY >= rowRect.top && e.clientY <= rowRect.bottom;
		}); // строка дорожки на высоте курсора (клик по пустому месту внутри tracks)
		if (rowAtCursor) {
			contextTrackId = rowAtCursor.dataset.trackId ?? null;
			if (rowAtCursor.classList.contains("event-function-row")) contextFunctionName = rowAtCursor.dataset.functionName;
		}
	}
	if (timelineEventsMode && contextFunctionName === null) {
		if (markerEl) {
			const firstIndex = Number((markerEl.dataset.eventIndexes || "").split(",")[0]); // первый индекс события маркера (например, на сводной дорожке)
			contextFunctionName = animationData.events?.[firstIndex]?.functionName || "";
		} else {
			contextFunctionName = selectedEventFunctionName; // запасной вариант: выбранная функция в списке слева
		}
	}
	showTimelineContextMenu(e.clientX, e.clientY, { clientX: e.clientX, element, trackId: contextTrackId, functionName: contextFunctionName });
});

// Клик по дорожке в #tracks сразу переключает выделенное свойство/событие в #property-list.
// Ключи и маркеры событий обрабатывают выделение сами (mousedown со stopPropagation),
// сюда доходят клики по строке дорожки и пустому месту внутри неё.
tracksEl.addEventListener("mousedown", e => {
	const row = e.target.closest(".track-row"); // дорожка под курсором
	if (!row) return;
	blurActiveTextField(); // клик по дорожке снимает фокус с полей инспектора: Ctrl+C/V не должны гаситься guard'ом ввода
	if (timelineEventsMode) {
		const functionName = row.dataset.functionName; // функция события этой дорожки
		if (functionName === undefined) return;
		selectedEventFunctionName = functionName;
		propertyListEl.querySelectorAll("li").forEach(item => item.classList.toggle("selected", item.dataset.functionName === functionName));
		return;
	}
	const trackId = row.dataset.trackId; // свойство этой дорожки (у групповой — первая кривая группы)
	if (!trackId) return;
	if (row.dataset.groupPath) {
		// Групповая дорожка выделяет групповую строку объекта в списке свойств.
		propertyListEl.querySelectorAll("li").forEach(item => item.classList.toggle("selected", item.dataset.groupPath === row.dataset.groupPath));
		return;
	}
	propertyListEl.querySelectorAll("li").forEach(item => item.classList.toggle("selected", item.dataset.trackId === trackId));
});

window.addEventListener("mousedown", e => {
	if (timelineContextMenuEl && !timelineContextMenuEl.contains(e.target)) hideTimelineContextMenu();
});
window.addEventListener("blur", hideTimelineContextMenu);
window.addEventListener("resize", hideTimelineContextMenu);

// --- Уведомления редактора (тосты) ---
let editorToastEl = null; // DOM-элемент всплывающего уведомления
let editorToastTimer = null; // таймер скрытия уведомления

// Показывает короткое уведомление о выполненной операции в правом нижнем углу.
function showEditorToast(message) {
	if (!editorToastEl) {
		editorToastEl = document.createElement("div");
		editorToastEl.className = "editor-toast";
		document.body.appendChild(editorToastEl);
	}
	editorToastEl.textContent = message;
	editorToastEl.classList.add("visible");
	clearTimeout(editorToastTimer);
	editorToastTimer = setTimeout(() => editorToastEl.classList.remove("visible"), 2200);
}

// --- Управление воспроизведением: скорость и зацикливание ---
const undoBtn = document.getElementById("undo-btn"); // кнопка отмены последней правки (устаревшая, может отсутствовать)
const redoBtn = document.getElementById("redo-btn"); // кнопка повтора отменённой правки (устаревшая, может отсутствовать)
const playbackSpeedSelect = document.getElementById("playback-speed"); // выбор множителя скорости (устаревший, может отсутствовать)
const loopPlaybackCheckbox = document.getElementById("loop-playback"); // переключатель зацикливания (устаревший, может отсутствовать)

// Применяет множитель скорости воспроизведения и перезапускает плеер при необходимости.
function setPlaybackSpeed(value) {
	const speed = Number(value); // выбранный множитель скорости
	config.playbackSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
	if (config.playing) {
		// Перезапуск нужен, чтобы новая скорость применялась от текущей позиции.
		togglePlayback();
		togglePlayback();
	}
}

undoBtn?.addEventListener("click", undoHistory);
redoBtn?.addEventListener("click", redoHistory);
playbackSpeedSelect?.addEventListener("change", () => setPlaybackSpeed(playbackSpeedSelect.value));
loopPlaybackCheckbox?.addEventListener("change", () => {
	config.loopPlayback = loopPlaybackCheckbox.checked;
});
if (playbackSpeedSelect) config.playbackSpeed = Number(playbackSpeedSelect.value) || 1;
if (loopPlaybackCheckbox) config.loopPlayback = loopPlaybackCheckbox.checked;

// --- Выпадающие меню верхней панели ("Файл" и "Меню") ---
const fileMenuBtn = document.getElementById("file-menu-btn"); // кнопка открытия меню "Файл"
const editMenuBtn = document.getElementById("edit-menu-btn"); // кнопка открытия меню правок и настроек плеера
const playbackSpeedOptions = [0.25, 0.5, 1, 1.5, 2]; // доступные множители скорости воспроизведения
let fileMenuEl = null; // контейнер выпадающего меню "Файл"
let editMenuEl = null; // контейнер выпадающего меню "Меню"
let speedSubmenuEl = null; // подменю выбора скорости воспроизведения
let languageSubmenuEl = null; // подменю выбора языка интерфейса
let loopMenuItemEl = null; // пункт-переключатель "Зациклить воспроизведение"
let groupPropertiesMenuItemEl = null; // пункт-переключатель "Группировать свойства"
let keyframeHighlightMenuItemEl = null; // пункт-переключатель "Подсветка кадров"
let speedMenuItemEl = null; // пункт, открывающий подменю скорости
let languageMenuItemEl = null; // пункт, открывающий подменю выбора языка
let submenuHideTimer = null; // таймер отложенного скрытия подменю скорости и языка

// Создаёт кнопку-пункт выпадающего меню с подписью и действием.
function createMenuButtonItem(label, action) {
	const item = document.createElement("button"); // кнопка пункта меню
	item.type = "button";
	item.textContent = tr(label); // подпись переводится через словарь lang/
	item.addEventListener("click", () => {
		hideTopMenus();
		action();
	});
	return item;
}

// Размещает выпадающее меню под кнопкой с ограничением по краям экрана.
function positionTopMenu(menu, anchorBtn) {
	const rect = anchorBtn.getBoundingClientRect(); // позиция кнопки, открывшей меню
	menu.style.display = "block";
	const menuRect = menu.getBoundingClientRect(); // размеры меню для ограничения по краям экрана
	menu.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - menuRect.width - 8))}px`;
	menu.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - menuRect.height - 8)}px`;
}

// Скрывает подменю скорости воспроизведения.
function hideSpeedSubmenu() {
	if (speedSubmenuEl) speedSubmenuEl.style.display = "none";
}

// Скрывает подменю выбора языка интерфейса.
function hideLanguageSubmenu() {
	if (languageSubmenuEl) languageSubmenuEl.style.display = "none";
}

// Скрывает оба выпадающих меню верхней панели и все подменю.
function hideTopMenus() {
	if (fileMenuEl) fileMenuEl.style.display = "none";
	if (editMenuEl) editMenuEl.style.display = "none";
	hideSpeedSubmenu();
	hideLanguageSubmenu();
}

// Обновляет галочки и подписи пунктов меню "Меню" по текущему состоянию конфига.
function refreshEditMenuState() {
	if (loopMenuItemEl) {
		const loopEnabled = config.loopPlayback !== false; // текущее состояние зацикливания
		loopMenuItemEl.textContent = `${loopEnabled ? "☑" : "☐"} ${tr("Зациклить воспроизведение")}`;
		loopMenuItemEl.classList.toggle("checked", loopEnabled);
	}
	if (groupPropertiesMenuItemEl) {
		groupPropertiesMenuItemEl.textContent = `${propertyGroupingEnabled ? "☑" : "☐"} ${tr("Группировать свойства")}`;
		groupPropertiesMenuItemEl.classList.toggle("checked", propertyGroupingEnabled);
	}
	if (keyframeHighlightMenuItemEl) {
		keyframeHighlightMenuItemEl.textContent = `${keyframeHighlightEnabled ? "☑" : "☐"} ${tr("Подсветка кадров")}`;
		keyframeHighlightMenuItemEl.classList.toggle("checked", keyframeHighlightEnabled);
	}
	if (speedMenuItemEl) {
		speedMenuItemEl.textContent = `${tr("Скорость воспроизведения:")} ×${config.playbackSpeed} ▸`;
	}
	if (speedSubmenuEl) {
		speedSubmenuEl.querySelectorAll("button").forEach(item => {
			const isActive = Number(item.dataset.speed) === Number(config.playbackSpeed); // выбран ли этот множитель скорости
			item.textContent = `${isActive ? "☑" : "☐"} ×${item.dataset.speed}`;
			item.classList.toggle("checked", isActive);
		});
	}
	if (languageMenuItemEl) {
		languageMenuItemEl.textContent = `${tr("Язык")} ▸`;
	}
	if (languageSubmenuEl) {
		const currentLang = localStorage.getItem('selectedLanguage') || 'ru'; // текущий код языка интерфейса
		languageSubmenuEl.querySelectorAll("button").forEach(item => {
			const isActive = item.dataset.lang === currentLang; // выбран ли этот язык
			item.textContent = `${isActive ? "☑" : "☐"} ${item.dataset.langName}`;
			item.classList.toggle("checked", isActive);
		});
	}
}

// Размещает подменю рядом с пунктом-родителем с ограничением по краям экрана.
function positionSubmenu(submenuEl, parentItemEl) {
	const rect = parentItemEl.getBoundingClientRect(); // позиция пункта-родителя подменю
	submenuEl.style.display = "block";
	const subRect = submenuEl.getBoundingClientRect(); // размеры подменю для ограничения по краям экрана
	const openToLeft = rect.right + subRect.width + 8 > window.innerWidth; // не помещается справа — открываем слева
	submenuEl.style.left = `${Math.max(4, openToLeft ? rect.left - subRect.width - 4 : rect.right + 4)}px`;
	submenuEl.style.top = `${Math.max(4, Math.min(rect.top - 4, window.innerHeight - subRect.height - 8))}px`;
}

// Показывает подменю скорости рядом с пунктом "Скорость воспроизведения".
function showSpeedSubmenu() {
	if (!speedSubmenuEl || !speedMenuItemEl) return;
	hideLanguageSubmenu(); // одновременно открыто только одно подменю
	positionSubmenu(speedSubmenuEl, speedMenuItemEl);
	refreshEditMenuState();
}

// Показывает подменю выбора языка рядом с пунктом "Язык".
function showLanguageSubmenu() {
	if (!languageSubmenuEl || !languageMenuItemEl) return;
	hideSpeedSubmenu(); // одновременно открыто только одно подменю
	positionSubmenu(languageSubmenuEl, languageMenuItemEl);
	refreshEditMenuState();
}

// Создаёт (при первом вызове) выпадающее меню "Файл": Открыть + опции сохранения из getSaveOptions().
function getFileMenu() {
	if (fileMenuEl) return fileMenuEl;
	fileMenuEl = document.createElement("div"); // контейнер меню "Файл"
	fileMenuEl.className = "timeline-context-menu top-menu";
	fileMenuEl.style.display = "none";
	fileMenuEl.appendChild(createMenuButtonItem("Открыть", () => {
		const input = document.getElementById("json-file-input"); // скрытый input выбора файла анимации
		input?.click();
	}));
	getSaveOptions().forEach(option => {
		fileMenuEl.appendChild(createMenuButtonItem(option.label, option.action));
	});
	document.body.appendChild(fileMenuEl);
	return fileMenuEl;
}

// Создаёт (при первом вызове) выпадающее меню "Меню": отмена/повтор, зацикливание и скорость.
function getEditMenu() {
	if (editMenuEl) return editMenuEl;
	editMenuEl = document.createElement("div"); // контейнер меню "Меню"
	editMenuEl.className = "timeline-context-menu top-menu";
	editMenuEl.style.display = "none";
	editMenuEl.appendChild(createMenuButtonItem("Отмена Ctrl+Z", undoHistory));
	editMenuEl.appendChild(createMenuButtonItem("Повторить Ctrl+Y", redoHistory));

	loopMenuItemEl = document.createElement("button"); // пункт-переключатель зацикливания воспроизведения
	loopMenuItemEl.type = "button";
	loopMenuItemEl.className = "menu-check-item";
	loopMenuItemEl.addEventListener("click", () => {
		config.loopPlayback = config.loopPlayback === false; // инвертируем текущее состояние зацикливания
		if (loopPlaybackCheckbox) loopPlaybackCheckbox.checked = config.loopPlayback;
		refreshEditMenuState();
	});
	editMenuEl.appendChild(loopMenuItemEl);

	groupPropertiesMenuItemEl = document.createElement("button"); // пункт-переключатель группировки свойств объекта
	groupPropertiesMenuItemEl.type = "button";
	groupPropertiesMenuItemEl.className = "menu-check-item";
	groupPropertiesMenuItemEl.addEventListener("click", () => {
		setPropertyGroupingEnabled(!propertyGroupingEnabled); // сворачиваем/разворачиваем групповые свойства всех объектов
		refreshEditMenuState();
	});
	editMenuEl.appendChild(groupPropertiesMenuItemEl);

	keyframeHighlightMenuItemEl = document.createElement("button"); // пункт-переключатель подсветки кадров выбранных объектов
	keyframeHighlightMenuItemEl.type = "button";
	keyframeHighlightMenuItemEl.className = "menu-check-item";
	keyframeHighlightMenuItemEl.addEventListener("click", () => {
		setKeyframeHighlightEnabled(!keyframeHighlightEnabled); // серым показываем кадры невыбранных объектов или возвращаем обычные цвета
		refreshEditMenuState();
	});
	editMenuEl.appendChild(keyframeHighlightMenuItemEl);

	speedMenuItemEl = document.createElement("button"); // пункт, открывающий подменю скорости
	speedMenuItemEl.type = "button";
	speedMenuItemEl.className = "menu-submenu-item";
	speedMenuItemEl.addEventListener("click", () => {
		if (speedSubmenuEl && speedSubmenuEl.style.display !== "none") {
			hideSpeedSubmenu(); // повторный клик (тап на мобильном) закрывает подменю
			return;
		}
		showSpeedSubmenu();
	});
	// Наведение открывает подменю только на устройствах с мышью: на тач-экранах
	// эмулируемый mouseenter иначе конфликтовал бы с кликом (открыл бы и сразу закрыл).
	if (window.matchMedia("(hover: hover)").matches) {
		speedMenuItemEl.addEventListener("mouseenter", showSpeedSubmenu); // на десктопе подменю открывается наведением
	}
	editMenuEl.appendChild(speedMenuItemEl);

	speedSubmenuEl = document.createElement("div"); // контейнер подменю выбора скорости
	speedSubmenuEl.className = "timeline-context-menu top-menu-speed-submenu";
	speedSubmenuEl.style.display = "none";
	playbackSpeedOptions.forEach(speedValue => {
		const item = document.createElement("button"); // пункт выбора множителя скорости
		item.type = "button";
		item.className = "menu-check-item";
		item.dataset.speed = String(speedValue);
		item.addEventListener("click", () => {
			setPlaybackSpeed(speedValue);
			if (playbackSpeedSelect) playbackSpeedSelect.value = String(speedValue);
			hideTopMenus();
		});
		speedSubmenuEl.appendChild(item);
	});

	languageMenuItemEl = document.createElement("button"); // пункт, открывающий подменю выбора языка
	languageMenuItemEl.type = "button";
	languageMenuItemEl.className = "menu-submenu-item";
	languageMenuItemEl.addEventListener("click", () => {
		if (languageSubmenuEl && languageSubmenuEl.style.display !== "none") {
			hideLanguageSubmenu(); // повторный клик (тап на мобильном) закрывает подменю
			return;
		}
		showLanguageSubmenu();
	});
	if (window.matchMedia("(hover: hover)").matches) {
		languageMenuItemEl.addEventListener("mouseenter", showLanguageSubmenu); // на десктопе подменю открывается наведением
	}
	editMenuEl.appendChild(languageMenuItemEl);

	languageSubmenuEl = document.createElement("div"); // контейнер подменю выбора языка интерфейса
	languageSubmenuEl.className = "timeline-context-menu top-menu-speed-submenu top-menu-language-submenu";
	languageSubmenuEl.style.display = "none";
	(window.availableLanguages || []).forEach(lang => {
		const item = document.createElement("button"); // пункт выбора языка интерфейса
		item.type = "button";
		item.className = "menu-check-item";
		item.dataset.lang = lang.code;
		item.dataset.langName = lang.name; // название языка на самом языке — не переводится
		item.addEventListener("click", () => {
			hideTopMenus();
			switchLanguage(lang.code); // сохраняет язык и перезагружает страницу
		});
		languageSubmenuEl.appendChild(item);
	});
	document.body.appendChild(editMenuEl); // меню должно быть в DOM, иначе display:block не покажет его на экране
	document.body.appendChild(speedSubmenuEl);
	document.body.appendChild(languageSubmenuEl);

	// Подменю остаётся открытым, пока курсор над пунктом-родителем или самим подменю.
	const keepSubmenuAlive = () => {
		clearTimeout(submenuHideTimer);
	};
	// Отложенно скрывает оба подменю после ухода курсора из меню.
	const scheduleSubmenuHide = () => {
		clearTimeout(submenuHideTimer);
		submenuHideTimer = setTimeout(() => { hideSpeedSubmenu(); hideLanguageSubmenu(); }, 250);
	};
	speedMenuItemEl.addEventListener("mouseenter", keepSubmenuAlive);
	speedSubmenuEl.addEventListener("mouseenter", keepSubmenuAlive);
	languageMenuItemEl.addEventListener("mouseenter", keepSubmenuAlive);
	languageSubmenuEl.addEventListener("mouseenter", keepSubmenuAlive);
	editMenuEl.addEventListener("mouseleave", scheduleSubmenuHide);
	speedSubmenuEl.addEventListener("mouseleave", scheduleSubmenuHide);
	languageSubmenuEl.addEventListener("mouseleave", scheduleSubmenuHide);

	refreshEditMenuState();
	return editMenuEl;
}

// Переключает видимость выпадающего меню по клику на его кнопку.
function toggleTopMenu(menu, anchorBtn) {
	const wasVisible = menu.style.display !== "none"; // было ли меню открыто до клика
	hideTopMenus();
	if (wasVisible) return;
	refreshEditMenuState(); // обновляем галочки ДО показа: размеры меню считаются уже с финальными подписями
	positionTopMenu(menu, anchorBtn);
}

if (fileMenuBtn) {
	fileMenuBtn.addEventListener("click", e => {
		e.stopPropagation();
		toggleTopMenu(getFileMenu(), fileMenuBtn);
	});
}
if (editMenuBtn) {
	editMenuBtn.addEventListener("click", e => {
		e.stopPropagation();
		toggleTopMenu(getEditMenu(), editMenuBtn);
	});
}

// Клик вне меню и его кнопок закрывает выпадающие меню.
// Слушаем на window в фазе всплытия: stopPropagation на самой кнопке больше не мешает логике,
// а сторонние обработчики document не могут перехватить клик раньше закрытия.
window.addEventListener("click", e => {
	if (fileMenuEl?.contains(e.target) || editMenuEl?.contains(e.target) || speedSubmenuEl?.contains(e.target) || languageSubmenuEl?.contains(e.target)) return;
	if (fileMenuBtn?.contains(e.target) || editMenuBtn?.contains(e.target)) return;
	hideTopMenus();
});
document.addEventListener("keydown", e => {
	if (e.key === "Escape") hideTopMenus();
});
window.addEventListener("resize", hideTopMenus);
window.addEventListener("blur", hideTopMenus);

// Первичный снимок истории и фиксация последующих правок из сцены.
recordHistory(tr("Исходное состояние"));
window.addEventListener("scene-drag-ended", scheduleSceneHistoryRecord);
window.addEventListener("scene-object-changed", scheduleSceneHistoryRecord);

window.undoHistory = undoHistory;
window.redoHistory = redoHistory;
window.copySelectedKeyframes = copySelectedKeyframes;
window.pasteClipboard = pasteClipboard;
window.cutSelectedKeyframes = cutSelectedKeyframes;
window.duplicateSelectedKeyframes = duplicateSelectedKeyframes;
window.mirrorSelectedKeyframes = mirrorSelectedKeyframes;
window.selectAllTimelineItems = selectAllTimelineItems;
window.selectPropertyKeyframesFromContext = selectPropertyKeyframesFromContext;
window.selectObjectKeyframesFromContext = selectObjectKeyframesFromContext;
window.selectEventMarkersFromContext = selectEventMarkersFromContext;
window.pasteClipboardFromContext = pasteClipboardFromContext;
window.showEditorToast = showEditorToast;
