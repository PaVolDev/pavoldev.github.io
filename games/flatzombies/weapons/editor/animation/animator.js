//Скрипт для работы с ключевыми кадрами анимации

// Класс кривой анимации: хранит ключи, вычисляет значение и сериализует их для JSON.
class AnimationCurve {
	constructor(data = {}) {
		this.path = data.path || ""; // Путь объекта для Unity AnimationClip.
		this.propertyName = data.propertyName || ""; // Имя анимируемого свойства.
		this.type = typeof data.type === "string" ? data.type : ""; // Тип Unity-компонента, которому принадлежит propertyName.
		this.flags = data.flags ?? 0; // Флаги Unity-кривой.
		this.keys = []; // Нормализованный массив ключевых кадров.
		this.loadKeys(data.keys || []);
	}

	// Нормализует ключ, совместимый со старыми Unity JSON-клипами.
	static normalizeKey(key = {}) {
		const inTangent = key.inTangent ?? 0; // Входящий наклон касательной ключа.
		const outTangent = key.outTangent ?? 0; // Исходящий наклон касательной ключа.
		const isInConstant = inTangent === "Infinity" || inTangent === Infinity; // Признак Unity Constant у левой касательной.
		const isOutConstant = outTangent === "Infinity" || outTangent === Infinity; // Признак Unity Constant у правой касательной.
		const inferredLinkMode = key.linkMode || "broken"; // Редакторский режим связи рычагов по умолчанию.
		const inferredInMode = key.inMode || (isInConstant ? "constant" : (Number(inTangent) !== 0 ? "free" : "free")); // Режим левого рычага старого ключа.
		const inferredOutMode = key.outMode || (isOutConstant ? "constant" : (Number(outTangent) !== 0 ? "free" : "free")); // Режим правого рычага старого ключа.
		return {
			...key,
			time: Number(key.time) || 0,
			value: Number(key.value) || 0,
			inTangent,
			outTangent,
			inMode: inferredInMode,
			outMode: inferredOutMode,
			linkMode: inferredLinkMode,
			inWeight: Number(key.inWeight) || 1 / 3,
			outWeight: Number(key.outWeight) || 1 / 3,
			weightedMode: key.weightedMode ?? 0
		};
	}

	// Загружает ключи из JSON-массива и сортирует их по времени.
	loadKeys(keys) {
		this.keys = Array.isArray(keys) ? keys.map(AnimationCurve.normalizeKey) : []; // Копия нормализованных ключей.
		this.sortKeys();
		return this;
	}

	// Возвращает JSON-массив ключей без внутренних ссылок.
	toKeyJson() {
		return this.keys.map(key => ({ ...key }));
	}

	// Возвращает совместимый с AnimationClip JSON объект кривой.
	toJSON() {
		return {
			path: this.path,
			propertyName: this.propertyName,
			type: this.type, //тип объекта, к которому относится propertyName
			flags: this.flags,
			keys: this.toKeyJson()
		};
	}

	// Сортирует ключи, когда пользователь меняет их время.
	sortKeys() {
		this.keys.sort((leftKey, rightKey) => leftKey.time - rightKey.time);
	}

	// Вычисляет автоматическую касательную без выброса за диапазон соседних сегментов.
	getAutoTangent(keyIndex) {
		const currentKey = this.keys[keyIndex]; // Текущий автоматически сглаживаемый ключ.
		const previousKey = this.keys[keyIndex - 1]; // Предыдущий ключ кривой.
		const nextKey = this.keys[keyIndex + 1]; // Следующий ключ кривой.
		if (!previousKey && !nextKey) return 0;
		if (!previousKey) return (nextKey.value - currentKey.value) / (nextKey.time - currentKey.time);
		if (!nextKey) return (currentKey.value - previousKey.value) / (currentKey.time - previousKey.time);
		const leftSlope = (currentKey.value - previousKey.value) / (currentKey.time - previousKey.time); // Наклон левого сегмента.
		const rightSlope = (nextKey.value - currentKey.value) / (nextKey.time - currentKey.time); // Наклон правого сегмента.
		if (leftSlope * rightSlope <= 0) return 0;
		return Math.sign(leftSlope) * Math.min(Math.abs((leftSlope + rightSlope) / 2), Math.abs(leftSlope) * 3, Math.abs(rightSlope) * 3);
	}

	// Возвращает отдельный режим левого или правого рычага.
	getTangentMode(keyIndex, side) {
		const key = this.keys[keyIndex]; // Ключ требуемого рычага.
		return side === "in" ? key?.inMode : key?.outMode;
	}

	// Возвращает наклон касательной для стороны ключа.
	getTangent(keyIndex, side) {
		const key = this.keys[keyIndex]; // Ключ, которому принадлежит касательная.
		const tangentMode = this.getTangentMode(keyIndex, side); // Режим конкретного рычага.
		if (!key || tangentMode === "constant") return 0;
		if (key.linkMode === "auto") return this.getAutoTangent(keyIndex);
		if (tangentMode === "linear") {
			const neighbor = side === "in" ? this.keys[keyIndex - 1] : this.keys[keyIndex + 1]; // Соседний ключ прямой касательной.
			return neighbor ? (key.value - neighbor.value) / (key.time - neighbor.time) : 0;
		}
		const tangent = side === "in" ? key.inTangent : key.outTangent; // Сохранённый наклон свободной касательной.
		return Number.isFinite(Number(tangent)) ? Number(tangent) : 0;
	}

	// Аналог Unity AnimationCurve.Evaluate: возвращает Y в заданный момент X.
	Evaluate(time) {
		if (this.keys.length === 0) return 0;
		if (time <= this.keys[0].time) return this.keys[0].value;
		const lastKey = this.keys[this.keys.length - 1]; // Последний ключ для проверки границы.
		if (time >= lastKey.time) return lastKey.value;

		for (let index = 0; index < this.keys.length - 1; index++) {
			const leftKey = this.keys[index]; // Начальный ключ сегмента.
			const rightKey = this.keys[index + 1]; // Конечный ключ сегмента.
			if (time < leftKey.time || time > rightKey.time) continue;
			const leftMode = this.getTangentMode(index, "out"); // Режим выхода сегмента.
			const rightMode = this.getTangentMode(index + 1, "in"); // Режим входа сегмента.
			if (leftMode === "constant" || rightMode === "constant") return leftKey.value;
			const duration = rightKey.time - leftKey.time; // Длина сегмента по времени.
			if (duration <= 0) return rightKey.value;
			const normalizedTime = (time - leftKey.time) / duration; // Время сегмента от нуля до единицы.
			if (leftMode === "linear" && rightMode === "linear") return leftKey.value + (rightKey.value - leftKey.value) * normalizedTime;
			const outWeight = leftMode === "weighted" ? Math.max(0.001, leftKey.outWeight) : 1 / 3; // Относительная длина правого рычага.
			const inWeight = rightMode === "weighted" ? Math.max(0.001, rightKey.inWeight) : 1 / 3; // Относительная длина левого рычага.
			const controlLeft = leftKey.value + this.getTangent(index, "out") * duration * outWeight; // Y первой управляющей точки Безье.
			const controlRight = rightKey.value - this.getTangent(index + 1, "in") * duration * inWeight; // Y второй управляющей точки Безье.
			const inverseTime = 1 - normalizedTime; // Инвертированное параметрическое время.
			return inverseTime * inverseTime * inverseTime * leftKey.value + 3 * inverseTime * inverseTime * normalizedTime * controlLeft + 3 * inverseTime * normalizedTime * normalizedTime * controlRight + normalizedTime * normalizedTime * normalizedTime * rightKey.value;
		}
		return lastKey.value;
	}
}

window.AnimationCurve = AnimationCurve; // Экспорт класса для проигрывания и внешних инструментов.

// Данные анимации из Unity AnimationClip JSON
let animationData = { curves: [], events: [], newObjects: [] }; // Основной объект данных анимации: содержит кривые, события и добавленные объекты сцены.
let createdSceneObjectNames = new Set(); // Имена объектов, созданных через панель и подлежащих экспорту.
let animationLoadedFromWeaponEditor = false; // Признак клипа, полученного из редактора оружия через localStorage: при сохранении newObjects не экспортируется.
// Экспортируем в global для доступа из animation-scene-binding.js
window.animationData = animationData;
window.timelineAnimationData = animationData;

// Объект конфигурации: хранит настройки воспроизведения, масштаб, текущее время и состояние анимации
let config = {
	fps: 30, // Будет установится из JSON
	duration: 0, // Будет установлено из JSON в секундах
	offsetSeconds: 0, // Смещение времени в секундах
	scale: 400, // Пикселей на секунду
	playing: false,
	currentTime: 0, // в секундах
	playbackSpeed: 1, // множитель скорости воспроизведения клипа
	loopPlayback: true, // признак зацикливания воспроизведения клипа
	animationId: null
};
//Список анимируемых свойств, которые следует убрать при загрузки клипа из файла, т.к. эти свойства не используются в игре
const propertyNameIgnoreFilter = ["localEulerAnglesRaw.y", "localEulerAnglesRaw.x", "m_LocalPosition.z"];
//Список свойств, которые визуально объединяются в одну групповую дорожку с именем объекта (позиция и угол)
const propertyNameGroupFilter = ["localEulerAnglesRaw.z", "m_LocalPosition.x", "m_LocalPosition.y"];
const propertyGroupingStorageKey = "animationEditorPropertyGrouping"; // Ключ localStorage для сохранения режима группировки свойств.

let propertyGroupingEnabled = (localStorage.getItem(propertyGroupingStorageKey) ?? "true") === "true"; // Режим группировки свойств: true — свойства из propertyNameGroupFilter скрыты под общей дорожкой объекта.
const keyframeHighlightStorageKey = "animationEditorKeyframeHighlight"; // Ключ localStorage для сохранения режима подсветки кадров выбранных объектов.
let keyframeHighlightEnabled = (localStorage.getItem(keyframeHighlightStorageKey) ?? "false") === "true"; // Подсветка кадров: true — кадры невыбранных объектов показываются серым цветом.
const expandedGroupPaths = new Set(); // Пути объектов, чьи групповые свойства развёрнуты в обычный список (кнопка «Развернуть свойства»).
let sourceAnimationCurves = []; // Полный список кривых анимации без фильтра поиска.
let filteredAnimationCurves = []; // Временный список кривых, подходящих под текущий поиск.
let currentTimelineSearchText = ""; // Текущий текст поиска по списку свойств.
let timelineSelectionFilterEnabled = false; // Показывать свойства только выбранных объектов сцены.
let timelineEventsMode = false; // Вместо кривых показываем дорожки функций событий.
const timelineSearchByMode = { properties: "", events: "" }; // Независимый поиск в двух режимах.
let selectedEventFunctionName = null; // Выбранная строка функции, включая функцию с пустым именем.
// Экспортируем в global для доступа из animation-scene-binding.js
window.config = config;

//Массив выделенных ключей: [{trackId, keyIndex}]
let selectedKeyframes = []; // массив выделенных ключей: [{trackId, keyIndex}] — хранит выбранные ключевые кадры для редактирования
let selectedMasterTimes = []; // массив выделенных master-ключей (время) — хранит выбранные временные метки мастер-трека
let selectedEventIndexes = []; // Массив выделенных событий — хранит индексы выбранных событий анимации для редактирования

//Функция для снятия выделения со всех ключевых кадров
function deselectAllKeyframes() { // начало функции для снятия выделения со всех ключевых кадров
	selectedKeyframes = []; // очищаем массив выделенных ключевых кадров
	selectedMasterTimes = []; // очищаем выделение master-ключей
	renderTracks(); // перерисовываем треки
}

function cleanupSelectionState() {
	const validSelection = [];
	const validMasterTimes = new Set();

	selectedKeyframes.forEach(selection => {
		const curve = getCurveById(selection.trackId);
		const keyIndex = Number(selection.keyIndex);
		if (!curve || !curve.keys || !curve.keys[keyIndex]) return;

		validSelection.push({
			trackId: selection.trackId,
			keyIndex
		});
		validMasterTimes.add(snapTimeToFrame(curve.keys[keyIndex].time));
	});

	selectedKeyframes = validSelection;
	selectedMasterTimes = Array.from(validMasterTimes).sort((a, b) => a - b);
	selectedEventIndexes = selectedEventIndexes.filter(index => animationData?.events?.[index]);
}

function refreshTimelineAfterKeyframeChange(options = {}) {
	const {
		preserveSelection = false,
		restoreScene = false,
		hideInspector = true
	} = options;

	if (preserveSelection) {
		cleanupSelectionState();
	} else {
		selectedKeyframes = [];
		selectedMasterTimes = [];
	}

	if (hideInspector && selectedEventIndexes.length === 0) {
		eventInspectorPanelEl.style.display = "none";
	}

	if (restoreScene && window.AnimationBinding?.resetSceneState) {
		window.AnimationBinding.resetSceneState();
	}

	config.forceAnimationRefresh = true; // флаг принудительного обновления сцены после изменения ключей
	updateRulers();
	renderTracks();
	updatePlayhead();
	scheduleSceneHistoryRecord();
}

// Открывает диалог добавления числового свойства и Unity-компонента для выбранного объекта.
function addNewProperty() {
	const sceneObj = window.selectedObject; // Выбранный в сцене объект для нового свойства.
	if (!sceneObj) {
		alert(tr('Сначала выберите объект на сцене.'));
		return;
	}

	addPropertyNameInput.value = "";
	addPropertyTypeInput.value = "";
	addPropertyModal.classList.add("visible");
	addPropertyModal.setAttribute("aria-hidden", "false");
	addPropertyNameInput.focus();
}

// Закрывает диалог добавления свойства без изменения анимации.
function closeAddPropertyModal() {
	addPropertyModal.classList.remove("visible");
	addPropertyModal.setAttribute("aria-hidden", "true");
}

// Создаёт компонентное свойство и первый ключ кривой из значений диалога.
function createNewProperty() {
	const sceneObj = window.selectedObject; // Выбранный в сцене объект для нового свойства.
	const normalizedPropertyName = addPropertyNameInput.value.trim(); // Имя свойства без лишних пробелов.
	const componentType = addPropertyTypeInput.value.trim(); // Полное имя типа Unity-компонента.
	if (!sceneObj) {
		alert(tr('Сначала выберите объект на сцене.'));
		closeAddPropertyModal();
		return;
	}
	if (!normalizedPropertyName || !componentType) {
		alert(tr('Введите имя свойства и тип Unity-компонента.'));
		return;
	}

	if (!Array.isArray(sceneObj.componentProperties)) sceneObj.componentProperties = [];
	let componentProperty = sceneObj.componentProperties.find(item => item?.propertyName === normalizedPropertyName && item?.type === componentType); // Запись свойства конкретного Unity-компонента.
	if (!componentProperty) {
		componentProperty = { propertyName: normalizedPropertyName, type: componentType, value: 0 };
		sceneObj.componentProperties.push(componentProperty);
	}

	const objectPath = window.AnimationBinding?.buildObjectPath?.(sceneObj); // Полный путь объекта для новой кривой.
	if (!objectPath || !window.AnimationBinding?.addKeyframe) {
		alert(tr('Не удалось создать кривую: привязка анимации не инициализирована.'));
		return;
	}

	const currentTime = window.config?.currentTime ?? 0; // Время первого ключа нового свойства.
	window.AnimationBinding.addKeyframe(objectPath, normalizedPropertyName, currentTime, componentProperty.value, componentType);
	window.renderComponentProperties?.(sceneObj);
	closeAddPropertyModal();
}

window.addNewProperty = addNewProperty;
window.closeAddPropertyModal = closeAddPropertyModal;
window.createNewProperty = createNewProperty;

function deleteSelectedKeyframes() {
	if (!animationData?.curves || selectedKeyframes.length === 0) return false;

	const groupedSelection = new Map();
	selectedKeyframes.forEach(selection => {
		if (!groupedSelection.has(selection.trackId)) {
			groupedSelection.set(selection.trackId, new Set());
		}
		groupedSelection.get(selection.trackId).add(Number(selection.keyIndex));
	});

	let removedCount = 0;
	animationData.curves.forEach(curve => {
		const trackId = getTrackId(curve);
		const selectedIndexes = groupedSelection.get(trackId);
		if (!selectedIndexes || !curve.keys?.length) return;

		curve.keys = curve.keys.filter((_, keyIndex) => {
			const shouldKeep = !selectedIndexes.has(keyIndex);
			if (!shouldKeep) removedCount++;
			return shouldKeep;
		});
	});

	if (removedCount === 0) return false;

	refreshTimelineAfterKeyframeChange({
		preserveSelection: false,
		restoreScene: true
	});
	recordHistory(tr("Удаление ключей"));
	return true;
}

//Флаги для обработки drag-and-drop
let isDraggingKeyframe = false; // Флаг, активна ли операция перетаскивания (для keyframe и event-marker)
let dragStartX = 0; // Начальная X-координата курсора при начале перетаскивания — используется для вычисления смещения
let dragStartActualTime = 0; // Фактическое время активного элемента в начале перетаскивания — начальная временная метка
let dragStartAllKeyTimes = new Map(); // Карта для хранения начальных времен всех выделенных ключей — сохраняет состояние до перетаскивания
let dragStartAllEventTimes = new Map(); // Карта для хранения начальных времен выделенных событий — сохраняет время событий до перетаскивания
let activeDragSession = null; // Текущая сессия перетаскивания (type: keyframe | event) — хранит информацию о типе и параметрах текущей операции drag

//Отображаемые секунды (видимая область)
let displaySeconds = 10; // Количество секунд, отображаемых в видимой области таймлайна
let displayFrames = 0; // Будет вычислено из displaySeconds * fps — общее количество кадров в видимой области

// DOM элементы
const timelinePanel = document.getElementById("timeline-panel"); // Основная панель таймлайна, содержит все элементы управления
const fpsInput = document.getElementById("fps-input"); // Поле ввода для установки FPS (кадров в секунду)
const playBtn = document.getElementById("play-btn"); // Кнопка воспроизведения/паузы анимации
const prevKeyframeBtn = document.getElementById("prev-keyframe-btn"); // Кнопка перехода к предыдущему ключевому кадру
const nextKeyframeBtn = document.getElementById("next-keyframe-btn"); // Кнопка перехода к следующему ключевому кадру
const prevFrameBtn = document.getElementById("prev-frame-btn"); // Кнопка шага на один кадр назад
const nextFrameBtn = document.getElementById("next-frame-btn"); // Кнопка шага на один кадр вперёд
const currentTimeEl = document.getElementById("current-time"); // Элемент отображения текущего времени и номера кадра
const playheadEl = document.getElementById("playhead"); // Вертикальная линия (указатель) текущей позиции воспроизведения, указатель-курсор для таймлайна
const propertyListEl = document.getElementById("property-list"); // Список свойств/треков для выбора
const tracksEl = document.getElementById("tracks"); // Контейнер для отрисовки треков с ключевыми кадрами
const masterTrackEl = document.getElementById("master-track"); // Мастер-трек для группировки ключей по времени
const eventsTrackEl = document.getElementById("events-track"); // Трек для отображения событий анимации
const eventInspectorPanelEl = document.getElementById("event-inspector"); // Панель инспектора для редактирования событий
const eventDetailsContentEl = document.getElementById("event-details-content"); // Контейнер содержимого деталей событий
const frameRulerEl = document.getElementById("frame-ruler"); // Шкала отображения номеров кадров
const timeRulerEl = document.getElementById("time-ruler"); // Шкала отображения времени в секундах
const timelineHeaderEl = document.querySelector(".timeline-header"); // Панель над таймлайном для перемещения playhead
const tracksContainerEl = document.querySelector(".tracks-container"); // Контейнер для всех треков
const timelineHScrollEl = document.getElementById("timeline-hscroll"); // Горизонтальная полоса прокрутки внизу таймлайна
const timelineHScrollContentEl = document.getElementById("timeline-hscroll-content"); // Внутренний контент полосы прокрутки, задаёт полную ширину таймлайна в пикселях
const timelineScrollerEl = document.querySelector(".timeline-scroller"); // Прокручиваемая область таймлайна (шапка + дорожки)
const timelineMainContainerEl = document.querySelector(".main-container"); // Общий контейнер списка свойств и таймлайна (строка грида растягивается под полосу прокрутки)
const timelineSearchInput = document.getElementById("timeline-search"); // Поле поиска и фильтрации списка свойств таймлайна.
const toggleEventsModeBtn = document.getElementById("toggle-events-mode"); // Переключатель свойств и функций событий.
const toggleSelectionFilterBtn = document.getElementById("toggle-selection-filter"); // Кнопка показа свойств только выбранных объектов сцены.
const addPropertyModal = document.getElementById("add-property-modal"); // Модальное окно добавления свойства.
const addPropertyNameInput = document.getElementById("new-property-name"); // Поле имени нового Unity-свойства.
const addPropertyTypeInput = document.getElementById("new-property-type"); // Поле типа Unity-компонента нового свойства.

//Вспомогательные функции - преобразование времени и кадров
const timeToFrame = (time) => time * config.fps;
const frameToTime = (frame) => frame / config.fps;
const timeToPx = (time) => (time - config.offsetSeconds) * config.scale;
const pxToTime = (px) => px / config.scale + config.offsetSeconds;
const frameToPx = (frame) => frameToTime(frame) * config.scale - config.offsetSeconds * config.scale;

function getTimelineFrameRate() {
	const frameRate = Number(animationData?.frameRate);
	if (Number.isFinite(frameRate) && frameRate > 0) return frameRate;
	if (Number.isFinite(config.fps) && config.fps > 0) return config.fps;
	return 30;
}

function snapTimeToFrame(time) {
	const fps = getTimelineFrameRate();
	return Math.round(time * fps) / fps;
}

function clampAndSnapTime(time, maxTime = config.duration) {
	const normalizedMaxTime = Number.isFinite(maxTime) ? Math.max(0, maxTime) : Math.max(0, config.duration);
	const clampedTime = Math.max(0, Math.min(normalizedMaxTime, time));
	return snapTimeToFrame(clampedTime);
}

//Получение уникального ID трека
function getTrackId(track) {
	return `${track.path}|${track.type || ""}|${track.propertyName}`;
}

//Получение кривой по ID
function getCurveById(trackId) {
	return animationData.curves.find(c => getTrackId(c) === trackId);
}

// --- Группировка свойств объекта (позиция и угол под общей дорожкой) ---

// Проверяет, входит ли свойство кривой в список группируемых свойств.
function isGroupableCurve(curve) {
	return propertyNameGroupFilter.includes(curve?.propertyName);
}

// Сортирует кривые по алфавиту: сначала по имени объекта (с числовым сравнением: arm2 < arm3 < arm10), затем по имени свойства.
// Сортируются только копии массивов для отображения — исходный порядок кривых клипа не меняется.
function sortCurvesForDisplay(curves) {
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }); // Алфавитный компаратор с учётом чисел в именах.
	return [...curves].sort((leftCurve, rightCurve) => {
		const pathCompare = collator.compare(leftCurve.path || "", rightCurve.path || ""); // Сравнение полных путей объектов.
		if (pathCompare !== 0) return pathCompare;
		return collator.compare(leftCurve.propertyName || "", rightCurve.propertyName || "");
	});
}

// Строит отображаемые строки списка свойств и дорожек: групповые строки сворачивают
// свойства объекта в одну линию, остальные свойства показываются по отдельности.
// Строки отсортированы по алфавиту, чтобы свойства одного объекта не разрывались чужими объектами.
function getDisplayTrackRows() {
	const rows = []; // Отображаемые строки: { kind: "curve"|"group", curve?, curves?, path? }.
	const groupsByPath = new Map(); // Группы объектов по пути: path -> строка kind "group".
	if (!Array.isArray(animationData?.curves)) return rows;
	sortCurvesForDisplay(animationData.curves).forEach(curve => {
		const canGroup = propertyGroupingEnabled && isGroupableCurve(curve) && !expandedGroupPaths.has(curve.path); // Признак сворачивания свойства в группу.
		if (!canGroup) {
			rows.push({ kind: "curve", curve });
			return;
		}
		let group = groupsByPath.get(curve.path); // Существующая группа этого объекта.
		if (!group) {
			group = { kind: "group", path: curve.path, curves: [] };
			groupsByPath.set(curve.path, group);
			rows.push(group);
		}
		group.curves.push(curve);
	});
	// Финальная сортировка строк: групповая строка сравнивается по имени объекта, обычная — по "путь.свойство".
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }); // Алфавитный компаратор с учётом чисел в именах.
	const getRowSortKey = row => row.kind === "group" ? row.path : `${row.curve.path}.${row.curve.propertyName}`; // Ключ сортировки отображаемой строки.
	rows.sort((leftRow, rightRow) => collator.compare(getRowSortKey(leftRow), getRowSortKey(rightRow)));
	return rows;
}

// Переключает режим группировки свойств: перестраивает список свойств и дорожки таймлайна, сохраняет режим в localStorage.
function setPropertyGroupingEnabled(enabled) {
	propertyGroupingEnabled = Boolean(enabled);
	try {
		localStorage.setItem(propertyGroupingStorageKey, String(propertyGroupingEnabled)); // Запоминаем выбор пользователя между сессиями.
	} catch (error) {
		console.warn("Не удалось сохранить режим группировки свойств:", error);
	}
	expandedGroupPaths.clear(); // Смена режима возвращает все объекты к единому состоянию (свёрнуто/развёрнуто).
	applyTimelineSearchFilter(currentTimelineSearchText);
}

// Разворачивает групповые свойства объекта в обычный список "имяОбъекта.свойство".
function expandPropertyGroup(groupPath) {
	expandedGroupPaths.add(groupPath);
	renderPropertyList();
	renderTracks();
}

// Сворачивает свойства объекта обратно под общую групповую дорожку с именем объекта.
function collapsePropertyGroup(groupPath) {
	expandedGroupPaths.delete(groupPath);
	renderPropertyList();
	renderTracks();
}

function getFullAnimationCurves() { // Возвращает полный список кривых для внешних систем и предпросмотра.
	if (Array.isArray(sourceAnimationCurves) && sourceAnimationCurves.length > 0) {
		return sourceAnimationCurves;
	}
	return Array.isArray(animationData?.curves) ? animationData.curves : [];
}

function updateGlobalAnimationCurveReferences() { // Синхронизирует глобальные ссылки на полные и отфильтрованные curves.
	if (!window.animationData || window.animationData === animationData) {
		window.animationData = {
			...animationData,
			curves: getFullAnimationCurves()
		};
	} else {
		window.animationData.curves = getFullAnimationCurves();
		window.animationData.events = animationData.events;
		window.animationData.newObjects = animationData.newObjects;
		window.animationData.frameRate = animationData.frameRate;
		window.animationData.length = animationData.length;
		window.animationData.clipName = animationData.clipName;
	}

	window.timelineAnimationData = {
		...animationData,
		curves: Array.isArray(filteredAnimationCurves) ? filteredAnimationCurves : animationData.curves
	};
}

//Получение трека по trackId
function getTrack(trackId) {
	const [path, type, propertyName] = trackId.split('|');
	return { path, type, propertyName };
}

function syncFilteredCurvesBackToSource() { // Сохраняет изменения из отфильтрованного списка обратно в полный список кривых.
	if (!Array.isArray(sourceAnimationCurves) || sourceAnimationCurves.length === 0) return;
	if (!Array.isArray(animationData?.curves) || animationData.curves.length === 0) return;

	const sourceCurveById = new Map(); // Карта полных кривых по trackId.
	sourceAnimationCurves.forEach(curve => {
		sourceCurveById.set(getTrackId(curve), curve);
	});

	animationData.curves.forEach(curve => {
		const sourceCurve = sourceCurveById.get(getTrackId(curve));
		if (!sourceCurve) return;
		sourceCurve.keys = curve.keys;
	});
}

function syncSourceCurvesIntoVisibleList(visibleCurves) { // Переносит актуальные данные из полного списка в отображаемый список кривых.
	if (!Array.isArray(visibleCurves)) return;
	if (!Array.isArray(sourceAnimationCurves) || sourceAnimationCurves.length === 0) return;

	const sourceCurveById = new Map(); // Карта исходных кривых по trackId.
	sourceAnimationCurves.forEach(curve => {
		sourceCurveById.set(getTrackId(curve), curve);
	});

	visibleCurves.forEach(curve => {
		const sourceCurve = sourceCurveById.get(getTrackId(curve));
		if (!sourceCurve) return;
		curve.keys = sourceCurve.keys;
	});
}

// Проверяет, совпадает ли путь кривой с путём одного из выбранных объектов сцены (с учётом относительных Unity-путей).
function isPathOfSelectedObjects(curvePath, selectedSceneObjects) {
	const buildObjectPath = window.AnimationBinding?.buildObjectPath; // Функция построения полного пути объекта сцены.
	if (!buildObjectPath) return false;
	return selectedSceneObjects.some(sceneObj => {
		const scenePath = buildObjectPath(sceneObj); // Полный путь выбранного объекта в иерархии сцены.
		return curvePath === scenePath || curvePath.endsWith("/" + scenePath);
	});
}

// Проверяет, принадлежит ли кривая одному из выбранных объектов сцены (с учётом относительных Unity-путей).
function isCurveOfSelectedObjects(curve) {
	const selectedSceneObjects = window.getSelectedObjects?.() || []; // Выбранные объекты сцены.
	if (!selectedSceneObjects.length) return false;
	return isPathOfSelectedObjects(curve.path || "", selectedSceneObjects);
}

function getFilteredCurvesBySearch(searchText) { // Возвращает список кривых, совпадающих с текущим текстом поиска.
	if (!Array.isArray(sourceAnimationCurves)) return [];
	// Поиск функций не должен исключать кривые из мастер-перемещения и записи сцены.
	if (timelineEventsMode) return sourceAnimationCurves;
	let visibleCurves = sourceAnimationCurves; // Кривые после фильтра выбранных объектов.
	if (timelineSelectionFilterEnabled) {
		visibleCurves = visibleCurves.filter(isCurveOfSelectedObjects);
	}
	const normalizedSearchText = (searchText || "").trim().toLowerCase(); // Нормализованный текст поиска.
	if (!normalizedSearchText) {
		return visibleCurves;
	}

	return visibleCurves.filter(curve => {
		const fileName = (curve.path || "").split('/').pop();
		const searchableText = `${curve.path || ""} ${fileName} ${curve.propertyName || ""}`.toLowerCase();
		return searchableText.includes(normalizedSearchText);
	});
}

// Переключает режим показа свойств только для выбранных объектов сцены.
function setTimelineSelectionFilter(enabled) {
	timelineSelectionFilterEnabled = Boolean(enabled);
	toggleSelectionFilterBtn?.setAttribute("aria-pressed", String(timelineSelectionFilterEnabled));
	applyTimelineSearchFilter(currentTimelineSearchText);
}

function applyTimelineSearchFilter(searchText = "") { // Применяет поиск к списку редактируемых кривых таймлайна.
	syncFilteredCurvesBackToSource();
	if (timelineEventsMode && currentTimelineSearchText !== searchText) {
		selectedEventIndexes = [];
		eventInspectorPanelEl.style.display = "none";
	}
	currentTimelineSearchText = searchText;
	timelineSearchByMode[timelineEventsMode ? "events" : "properties"] = searchText;
	if (timelineSearchInput) timelineSearchInput.value = searchText;
	filteredAnimationCurves = getFilteredCurvesBySearch(searchText); // Кривые, подходящие под активный фильтр поиска.
	syncSourceCurvesIntoVisibleList(filteredAnimationCurves);
	animationData.curves = filteredAnimationCurves;
	updateGlobalAnimationCurveReferences();
	cleanupSelectionState();
	renderPropertyList();
	renderTracks();
}

// Запись из сцены изменяет полный список кривых, включая скрытые поиском кости.
// Не копируем устаревшие видимые keys обратно поверх только что записанной позы.
window.refreshTimelineAfterSceneEdit = function (curveListChanged = false) {
	// В том числе первая кривая пустого клипа при включённом поиске.
	if (Array.isArray(window.animationData?.curves)) sourceAnimationCurves = window.animationData.curves;
	if (curveListChanged) {
		filteredAnimationCurves = getFilteredCurvesBySearch(currentTimelineSearchText);
		animationData.curves = filteredAnimationCurves;
	}
	syncSourceCurvesIntoVisibleList(animationData.curves);
	updateGlobalAnimationCurveReferences();
	if (curveListChanged) {
		cleanupSelectionState();
		renderPropertyList();
	}
	renderTracks();
	updatePlayhead();
	scheduleSceneHistoryRecord();
};

// Адаптивная шкала времени (Semantic Zoom): шаг делений подбирается динамически,
// чтобы при любом зуме подписи оставались читаемыми и не уходили за экран.
// Вычисляет "красивый" шаг (1, 2, 5 * 10^n) под минимальное расстояние между подписями в пикселях.
function getSecondsStep(minPixelSpacing = 70) {
	const rawStep = Math.max(1e-6, minPixelSpacing / Math.max(1e-4, config.scale)); // минимальный шаг в секундах для заданного интервала
	const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep))); // порядок величины шага
	const residual = rawStep / magnitude; // нормализованная мантисса в диапазоне [1, 10)
	let niceFactor = 10; // множитель "красивого" шага по умолчанию
	if (residual <= 1.2) niceFactor = 1;
	else if (residual <= 2.5) niceFactor = 2;
	else if (residual <= 6.0) niceFactor = 5;
	return niceFactor * magnitude;
}

// Вычисляет шаг шкалы кадров, кратный шагу секунд, чтобы числа кадров не накладывались.
function getFrameRulerStep(secondsStep, minPixelSpacing = 40) {
	const fps = getTimelineFrameRate(); // текущая частота кадров клипа
	const rawFrames = Math.max(1, minPixelSpacing / Math.max(1e-4, config.scale) * fps); // минимальный шаг в кадрах
	const niceFrameSteps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]; // допустимые "красивые" шаги кадров
	let frameStep = niceFrameSteps.find(step => step >= rawFrames) ?? Math.ceil(rawFrames / 100) * 100; // выбранный шаг кадров
	const framesPerSecondsStep = secondsStep * fps; // количество кадров в шаге секундной шкалы
	if (Number.isFinite(framesPerSecondsStep) && framesPerSecondsStep >= 1) {
		// Согласуем сетку кадров с секундной: берём делитель шага секунд, не меньший rawFrames.
		const divisor = Math.max(1, Math.round(framesPerSecondsStep / frameStep)); // число промежуточных делений внутри шага секунд
		frameStep = framesPerSecondsStep / divisor;
	}
	return frameStep;
}

// Интерполяция массива ключей через временный AnimationCurve для обратной совместимости.
function interpolateValue(keys, time) {
	const curve = new AnimationCurve({ keys }); // Временная кривая для старых вызовов функции.
	return curve.Evaluate(time);
}

//Обход всех ключей и получение значения в заданное время
function getKeyValueAtTime(trackId, time) {
	const curve = getCurveById(trackId);
	if (!curve) return 0;

	const keys = curve.keys;
	if (!keys || keys.length === 0) return 0;

	for (let i = 0; i < keys.length; i++) {
		if (Math.abs(keys[i].time - time) < 0.001) {
			return keys[i].value;
		}
	}

	return typeof curve.Evaluate === "function" ? curve.Evaluate(time) : interpolateValue(keys, time);
}

// Обновление шкал (фреймов и времени) с адаптивным шагом делений под текущий зум.
function updateRulers() {
	frameRulerEl.innerHTML = "";
	timeRulerEl.innerHTML = "";

	const fps = getTimelineFrameRate(); // частота кадров для обеих шкал
	const secondsStep = getSecondsStep(); // адаптивный шаг секундной шкалы
	const frameStep = getFrameRulerStep(secondsStep); // адаптивный шаг кадровой шкалы
	const frameTimeStep = frameStep / fps; // шаг кадровой шкалы в секундах
	const labelPrecision = Math.max(2, -Math.floor(Math.log10(secondsStep)) + 1); // знаков после запятой для подписей времени
	const visibleStart = config.offsetSeconds; // левая граница видимой области
	const visibleEnd = config.offsetSeconds + displaySeconds; // правая граница видимой области

	// Шкала времени: подписи только в видимой области, шаг растёт/дробится при зуме.
	const startTimeIndex = Math.floor(visibleStart / secondsStep); // индекс первого деления времени
	const endTimeIndex = Math.ceil(visibleEnd / secondsStep); // индекс последнего деления времени
	for (let index = startTimeIndex; index <= endTimeIndex; index++) {
		const t = index * secondsStep; // время деления без накопления ошибки сложения
		const leftPx = timeToPx(t); // позиция деления в пикселях
		if (leftPx < -40 || leftPx > displaySeconds * config.scale + 40) continue;
		const timeSpan = document.createElement("span"); // подпись секундной шкалы
		timeSpan.textContent = Number(t.toFixed(Math.min(8, labelPrecision))).toString();
		timeSpan.style.left = `${leftPx}px`;
		timeRulerEl.appendChild(timeSpan);
	}

	// Шкала кадров: независимый адаптивный шаг, согласованный с секундной сеткой.
	const startFrameIndex = Math.floor(visibleStart / frameTimeStep); // индекс первого деления кадров
	const endFrameIndex = Math.ceil(visibleEnd / frameTimeStep); // индекс последнего деления кадров
	for (let index = startFrameIndex; index <= endFrameIndex; index++) {
		const frameNum = Math.round(index * frameStep); // номер кадра деления
		const leftPx = timeToPx(frameNum / fps); // позиция деления в пикселях
		if (leftPx < -40 || leftPx > displaySeconds * config.scale + 40) continue;
		const frameSpan = document.createElement("span"); // подпись кадровой шкалы
		frameSpan.textContent = frameNum;
		frameSpan.style.left = `${leftPx}px`;
		frameRulerEl.appendChild(frameSpan);
	}

	updateTimelineScrollbar();
}

// Показывает горизонтальную полосу прокрутки, когда кадры уходят за пределы timeline-panel,
// и синхронизирует позицию бегунка с текущим смещением таймлайна (config.offsetSeconds).
// Полоса фиксирована у нижнего края окна, поэтому её координаты пересчитываются из позиции панели.
function updateTimelineScrollbar() {
	if (!timelineHScrollEl || !timelineHScrollContentEl) return;
	const panelRect = timelinePanel.getBoundingClientRect(); // границы панели таймлайна в координатах окна
	const panelWidth = panelRect.width; // видимая ширина панели таймлайна
	const viewportHeight = window.innerHeight; // высота видимой области окна
	// Панель не видна на экране (например, прокрутили к предпросмотру сцены) — прячем полосу
	if (!panelWidth || panelRect.bottom <= 0 || panelRect.top >= viewportHeight) {
		timelineHScrollEl.classList.remove("visible");
		if (timelineScrollerEl) timelineScrollerEl.classList.remove("hscroll-active");
		if (timelineMainContainerEl) timelineMainContainerEl.classList.remove("hscroll-active");
		return;
	}
	if (!Number.isFinite(config.scale) || config.scale <= 0) return;
	const totalWidth = Math.max(displaySeconds, config.offsetSeconds + panelWidth / config.scale) * config.scale; // полная ширина контента с учётом прокрутки вправо за конец клипа
	timelineHScrollContentEl.style.width = `${Math.ceil(totalWidth)}px`;
	const overflow = totalWidth > panelWidth + 1; // кадры не помещаются в панель по ширине
	timelineHScrollEl.classList.toggle("visible", overflow);
	if (timelineScrollerEl) timelineScrollerEl.classList.toggle("hscroll-active", overflow);
	if (timelineMainContainerEl) timelineMainContainerEl.classList.toggle("hscroll-active", overflow);
	if (!overflow) return;
	// Прижимаем полосу к низу окна или к низу панели, если панель заканчивается выше
	timelineHScrollEl.style.left = `${panelRect.left}px`;
	timelineHScrollEl.style.width = `${panelWidth}px`;
	timelineHScrollEl.style.bottom = `${Math.max(0, viewportHeight - panelRect.bottom)}px`;
	const targetScrollLeft = Math.max(0, config.offsetSeconds * config.scale); // позиция бегунка, соответствующая смещению таймлайна
	if (Math.abs(timelineHScrollEl.scrollLeft - targetScrollLeft) > 1) {
		timelineHScrollEl.scrollLeft = targetScrollLeft;
	}
}

// Обновление позиции playhead
function updatePlayhead() {
	const leftPx = timeToPx(config.currentTime);
	playheadEl.style.left = `${leftPx}px`;
	const frame = Math.round(config.currentTime * config.fps);
	currentTimeEl.textContent = `Frame: ${frame} • Time: ${config.currentTime.toFixed(2)}s`;

	// Применяем анимацию к сцене
	if (window.AnimationBinding) {
		window.AnimationBinding.applyAnimationToScene();
	}
}
// Экспортируем функции в window для доступа из animation-scene-binding.js
window.updatePlayhead = updatePlayhead;
window.renderTracks = renderTracks;
window.renderPropertyList = renderPropertyList;
window.setKeyframeHighlightEnabled = setKeyframeHighlightEnabled; // переключатель "Подсветка кадров" из меню animator-tools.js

// Удаляет одну или несколько кривых свойств (всю группу объекта) из полного списка текущего AnimationClip.
function deleteAnimationCurves(curves) {
	const removedTrackIds = new Set(curves.map(curve => getTrackId(curve))); // Идентификаторы удаляемых треков до изменения данных.
	const removeCurve = item => !curves.includes(item) && !removedTrackIds.has(getTrackId(item)); // Предикат исключения кривых из списка.
	sourceAnimationCurves = sourceAnimationCurves.filter(removeCurve); // Удаление из полного списка клипа.
	animationData.curves = animationData.curves.filter(removeCurve); // Удаление из текущего отфильтрованного списка.
	filteredAnimationCurves = filteredAnimationCurves.filter(removeCurve); // Удаление из списка результатов поиска.
	selectedKeyframes = selectedKeyframes.filter(selection => !removedTrackIds.has(selection.trackId)); // Снятие выделения ключей удалённых свойств.

	if (window.AnimationBinding?.resetSceneState) {
		window.AnimationBinding.resetSceneState();
	}

	applyTimelineSearchFilter(currentTimelineSearchText);
	recordHistory(tr(curves.length > 1 ? "Удаление группы свойств" : "Удаление свойства"));
}

// Удаляет кривую свойства из полного списка текущего AnimationClip.
function deleteAnimationCurve(curve) {
	deleteAnimationCurves([curve]);
}

// Переименовывает свойство кривой во всех представлениях текущего AnimationClip.
function renameAnimationCurve(curve) {
	const oldTrackId = getTrackId(curve); // Идентификатор кривой до переименования.
	const newPropertyName = window.prompt(tr("Введите новое имя анимируемого свойства:"), curve.propertyName); // Имя, введённое пользователем.
	if (newPropertyName === null) return;

	const normalizedPropertyName = newPropertyName.trim(); // Имя без начальных и конечных пробелов.
	if (!normalizedPropertyName || normalizedPropertyName === curve.propertyName) return;

	const hasDuplicate = sourceAnimationCurves.some(item => item !== curve && item.path === curve.path && (item.type || "") === (curve.type || "") && item.propertyName === normalizedPropertyName); // Признак конфликта идентификатора трека.
	if (hasDuplicate) {
		window.alert(tr("Свойство с таким именем уже существует для этого объекта."));
		return;
	}

	const sourceCurve = sourceAnimationCurves.find(item => item === curve || getTrackId(item) === oldTrackId); // Исходная кривая полного списка.
	curve.propertyName = normalizedPropertyName;
	if (sourceCurve && sourceCurve !== curve) {
		sourceCurve.propertyName = normalizedPropertyName;
	}

	selectedKeyframes.forEach(selection => {
		if (selection.trackId === oldTrackId) {
			selection.trackId = getTrackId(curve);
		}
	});
	applyTimelineSearchFilter(currentTimelineSearchText);
	recordHistory(tr("Переименование свойства"));
}

// Меняет только представление таймлайна, не преобразуя события в кривые.
function setTimelineEventsMode(enabled) {
	if (isDraggingKeyframe || isSelecting) return;
	timelineEventsMode = Boolean(enabled);
	selectedKeyframes = [];
	selectedMasterTimes = [];
	selectedEventIndexes = [];
	eventInspectorPanelEl.style.display = "none";
	toggleEventsModeBtn?.setAttribute("aria-pressed", String(timelineEventsMode));
	if (toggleEventsModeBtn) {
		toggleEventsModeBtn.textContent = tr(timelineEventsMode ? "Свойства" : "События");
		toggleEventsModeBtn.title = tr(timelineEventsMode ? "Вернуться к свойствам объектов" : "Показать функции событий и время их вызова");
	}
	if (timelineSearchInput) timelineSearchInput.placeholder = tr(timelineEventsMode ? "Найти функцию" : "Найти свойства");
	applyTimelineSearchFilter(timelineSearchByMode[timelineEventsMode ? "events" : "properties"]);
	updateRulers();
}

// Индексы всегда относятся к исходному events: фильтр и группировка не меняют данные.
// Сортировка выполняется только на уровне групп: исходный массив events не трогаем,
// чтобы не сломать selectedEventIndexes и data-original-index инспектора.
function getEventFunctionTracks() {
	const groups = new Map();
	const search = currentTimelineSearchText.trim().toLowerCase();
	(animationData.events || []).forEach((event, index) => {
		const name = event.functionName || "";
		// Поиск ведётся по отображаемому имени (displayName), functionName остаётся внутренним ключом группы.
		if (search && !getEventDisplayName(name).toLowerCase().includes(search)) return;
		if (!groups.has(name)) groups.set(name, { name, entries: [] });
		groups.get(name).entries.push({ event, index });
	});
	// Список функций и дорожки сортируются по индексу функции в eventFunctionsMetaData.
	return Array.from(groups.values()).sort((a, b) =>
		getEventFunctionOrderIndex(a.name) - getEventFunctionOrderIndex(b.name)
	);
}

function renderEventFunctionList() {
	const groups = getEventFunctionTracks();
	if (!groups.some(group => group.name === selectedEventFunctionName)) {
		selectedEventFunctionName = groups[0]?.name ?? null;
	}
	groups.forEach(group => {
		const li = document.createElement("li");
		li.dataset.functionName = group.name;
		const meta = findEventFunctionMeta(group.name); // метаинформация функции события из eventFunctionsMetaData
		if (meta && meta.comment) li.dataset.tooltip = trLines(meta.comment);
		li.classList.toggle("selected", group.name === selectedEventFunctionName);
		const nameEl = document.createElement("span");
		nameEl.className = "property-name";
		nameEl.textContent = getEventDisplayName(group.name) || tr("(Без имени)");
		li.title = `${nameEl.textContent} ${tr("— вызовов:")} ${group.entries.length}`;
		li.appendChild(nameEl);
		li.addEventListener("click", () => {
			selectedEventFunctionName = group.name;
			propertyListEl.querySelectorAll("li").forEach(item => item.classList.toggle("selected", item === li));
		});
		propertyListEl.appendChild(li);
	});
}

function renderEventFunctionTracks() {
	getEventFunctionTracks().forEach(group => {
		const row = document.createElement("div");
		row.className = "track-row event-function-row";
		row.dataset.functionName = group.name;
		appendEventMarkerLines(row, group); // Линии рисуем до маркеров, чтобы маркеры были поверх линий.
		appendEventMarkers(row, group.entries);
		tracksEl.appendChild(row);
	});
}

// Рисует горизонтальные линии между парами ключевых кадров функции с ключом drawLine в eventFunctionsMetaData.
// Метки сортируются по времени и берутся парами: 2 метки — одна линия, 3 — одна линия (третья игнорируется),
// 4 — две отдельные независимые линии и т.д.
function appendEventMarkerLines(row, group) {
	const meta = findEventFunctionMeta(group.name); // Метаинформация функции события из конфигурации.
	if (!meta || meta.drawLine !== true) return;

	const times = Array.from(new Set(group.entries.map(entry => snapTimeToFrame(Number(entry.event.time) || 0))))
		.sort((a, b) => a - b); // Уникальные временные метки функции, отсортированные по возрастанию.

	for (let i = 0; i + 1 < times.length; i += 2) {
		const leftPx = timeToPx(times[i]); // Позиция начала линии в пикселях.
		const widthPx = timeToPx(times[i + 1]) - leftPx; // Длина линии между метками пары в пикселях.
		const line = document.createElement("div"); // DOM-элемент горизонтальной линии между парой меток.
		line.className = "event-marker-line";
		line.style.left = `${leftPx}px`;
		line.style.width = `${widthPx}px`;
		line.title = `${times[i].toFixed(3)}s → ${times[i + 1].toFixed(3)}s`;
		row.appendChild(line);
	}
}

// Рендер списка свойств ( треков)
function renderPropertyList() {
	const savedScrollTop = propertyListEl.scrollTop; // позиция вертикальной прокрутки до перерисовки списка
	propertyListEl.innerHTML = "";

	if (timelineEventsMode) {
		renderEventFunctionList();
		propertyListEl.scrollTop = savedScrollTop;
		return;
	}
	if (!animationData || !animationData.curves) {
		return;
	}

	getDisplayTrackRows().forEach((displayRow, rowIndex) => {
		if (displayRow.kind === "group") {
			propertyListEl.appendChild(createGroupPropertyListItem(displayRow, rowIndex));
			return;
		}
		propertyListEl.appendChild(createCurvePropertyListItem(displayRow.curve, rowIndex));
	});

	if (propertyListEl.firstElementChild) {
		propertyListEl.firstElementChild.classList.add("selected");
	}
	propertyListEl.scrollTop = savedScrollTop;
}

// Создаёт строку списка свойств для отдельного (не сгруппированного) свойства объекта.
function createCurvePropertyListItem(curve, rowIndex) {
	const trackId = getTrackId(curve); // Идентификатор отображаемого трека.
	const li = document.createElement("li"); // Элемент списка анимируемого свойства.
	const fileName = curve.path.split('/').pop(); // Имя объекта без полного пути.
	const nameEl = document.createElement("span"); // Текст имени анимируемого свойства.
	const curveButton = document.createElement("button"); // Кнопка открытия редактора кривой.
	const actionsButton = document.createElement("button"); // Кнопка открытия меню действий свойства.
	const collapseButton = document.createElement("button"); // Кнопка «Свернуть свойства» для развёрнутой группы объекта.
	nameEl.className = "property-name";
	nameEl.textContent = fileName + "." + curve.propertyName;
	curveButton.type = "button";
	curveButton.className = "curve-open-button";
	curveButton.textContent = "📈";
	curveButton.title = tr("Редактировать AnimationCurve");
	curveButton.style.display = "none";
	actionsButton.type = "button";
	actionsButton.className = "curve-open-button";
	actionsButton.textContent = "🛠";
	actionsButton.title = tr("Действия со свойством");
	actionsButton.style.display = "none";
	collapseButton.type = "button";
	collapseButton.className = "curve-open-button";
	collapseButton.textContent = "➖";
	collapseButton.title = tr("Свернуть свойства");
	collapseButton.style.display = "none";
	curveButton.addEventListener("click", event => {
		event.stopPropagation();
		openCurveEditor(curve);
	});
	actionsButton.addEventListener("click", event => {
		event.stopPropagation();
		const buttonRect = actionsButton.getBoundingClientRect(); // Координаты кнопки для показа меню под ней.
		showPropertyActionsMenu(curve, buttonRect.left, buttonRect.bottom);
	});
	collapseButton.addEventListener("click", event => {
		event.stopPropagation();
		collapsePropertyGroup(curve.path);
	});
	li.append(nameEl, actionsButton);
	li.appendChild(curveButton);
	// Кнопка сворачивания показывается у развёрнутых свойств объекта, у которого есть групповые свойства.
	const hasGroupableSiblings = propertyGroupingEnabled && animationData.curves.some(item => item.path === curve.path && isGroupableCurve(item)); // Признак наличия группируемых свойств у объекта.
	if (hasGroupableSiblings && expandedGroupPaths.has(curve.path)) li.appendChild(collapseButton);
	li.dataset.trackId = trackId;
	li.dataset.trackIndex = rowIndex;
	li.dataset.path = curve.path;
	li.dataset.property = curve.propertyName;
	li.classList.toggle("scene-selected", isCurveOfSelectedObjects(curve));

	li.addEventListener("mouseenter", () => {
		curveButton.style.display = "block";
		actionsButton.style.display = "block";
		collapseButton.style.display = "block";
	});
	li.addEventListener("mouseleave", () => {
		curveButton.style.display = "none";
		actionsButton.style.display = "none";
		collapseButton.style.display = "none";
	});
	li.addEventListener("click", () => {
		document.querySelectorAll("#property-list li").forEach(el => el.classList.remove("selected"));
		li.classList.add("selected");
	});
	li.addEventListener("contextmenu", event => {
		event.preventDefault();
		event.stopPropagation();
		document.querySelectorAll("#property-list li").forEach(el => el.classList.remove("selected"));
		li.classList.add("selected");
		showPropertyActionsMenu(curve, event.clientX, event.clientY);
	});
	return li;
}

// Создаёт групповую строку списка свойств: показывает только имя объекта и кнопку «Развернуть свойства».
// Если в группе единственная кривая, рядом с «Развернуть свойства» показывается кнопка редактора кривой.
function createGroupPropertyListItem(displayRow, rowIndex) {
	const li = document.createElement("li"); // Групповая строка списка свойств объекта.
	const fileName = displayRow.path.split('/').pop(); // Имя объекта без полного пути.
	const nameEl = document.createElement("span"); // Текст имени объекта групповой дорожки.
	const actionsButton = document.createElement("button"); // Кнопка открытия меню действий группового свойства.
	const expandButton = document.createElement("button"); // Кнопка «Развернуть свойства» групповой дорожки.
	const curveButton = document.createElement("button"); // Кнопка редактора кривой для группы с единственной кривой.
	const hasSingleCurve = displayRow.curves.length === 1; // Признак группы с единственным анимируемым свойством.
	li.classList.add("group-property");
	nameEl.className = "property-name";
	nameEl.textContent = fileName;
	actionsButton.type = "button";
	actionsButton.className = "curve-open-button";
	actionsButton.textContent = "🛠";
	actionsButton.title = tr("Действия со свойством");
	actionsButton.style.display = "none";
	expandButton.type = "button";
	expandButton.className = "curve-open-button";
	expandButton.textContent = "➕";
	expandButton.title = tr("Развернуть свойства");
	expandButton.style.display = "none";
	curveButton.type = "button";
	curveButton.className = "curve-open-button";
	curveButton.textContent = "📈";
	curveButton.title = tr("Редактировать AnimationCurve");
	curveButton.style.display = "none";
	actionsButton.addEventListener("click", event => {
		event.stopPropagation();
		const buttonRect = actionsButton.getBoundingClientRect(); // Координаты кнопки для показа меню под ней.
		showPropertyActionsMenu(displayRow.curves[0], buttonRect.left, buttonRect.bottom, displayRow.curves);
	});
	expandButton.addEventListener("click", event => {
		event.stopPropagation();
		expandPropertyGroup(displayRow.path);
	});
	curveButton.addEventListener("click", event => {
		event.stopPropagation();
		openCurveEditor(displayRow.curves[0]);
	});
	li.append(nameEl, actionsButton);
	if (hasSingleCurve) li.appendChild(curveButton);
	li.appendChild(expandButton);
	li.dataset.groupPath = displayRow.path;
	li.dataset.trackIndex = rowIndex;
	li.dataset.path = displayRow.path;
	li.dataset.trackIds = displayRow.curves.map(curve => getTrackId(curve)).join(",");
	// Групповая строка ссылается на первую кривую группы для логики, ожидающей data-track-id.
	li.dataset.trackId = getTrackId(displayRow.curves[0]);
	li.classList.toggle("scene-selected", isCurveOfSelectedObjects(displayRow.curves[0]));

	li.addEventListener("mouseenter", () => {
		actionsButton.style.display = "block";
		expandButton.style.display = "block";
		if (hasSingleCurve) curveButton.style.display = "block";
	});
	li.addEventListener("mouseleave", () => {
		actionsButton.style.display = "none";
		expandButton.style.display = "none";
		curveButton.style.display = "none";
	});
	li.addEventListener("click", () => {
		document.querySelectorAll("#property-list li").forEach(el => el.classList.remove("selected"));
		li.classList.add("selected");
	});
	li.addEventListener("contextmenu", event => {
		event.preventDefault();
		event.stopPropagation();
		document.querySelectorAll("#property-list li").forEach(el => el.classList.remove("selected"));
		li.classList.add("selected");
		showPropertyActionsMenu(displayRow.curves[0], event.clientX, event.clientY, displayRow.curves);
	});
	return li;
}

// --- Контекстное меню действий свойства (список #property-list) ---
let propertyActionsMenuEl = null; // DOM-элемент закэшированного меню действий свойства.
let propertyActionsMenuCurve = null; // Кривая, для которой сейчас показано меню действий.
let propertyActionsMenuCurves = null; // Все кривые группы объекта, если меню открыто для групповой строки.
let propertyActionsMenuItems = null; // Кэш пунктов меню действий: { button, isDisabled }, создаётся один раз.

// Создаёт (при первом вызове) меню действий свойства в стиле timeline-context-menu и кэширует его.
function getPropertyActionsMenu() {
	if (propertyActionsMenuEl) return propertyActionsMenuEl;
	propertyActionsMenuEl = document.createElement("div");
	propertyActionsMenuEl.className = "timeline-context-menu";
	propertyActionsMenuEl.style.display = "none";
	const definitions = [ // Статичные описания команд меню: { label, action, isDisabled }.
		{ label: tr("Переименовать"), action: curve => renameAnimationCurve(curve), isDisabled: () => (propertyActionsMenuCurves?.length || 0) > 1 },
		{ label: tr("Удалить"), action: curve => deleteAnimationCurves(propertyActionsMenuCurves || [curve]) },
	];
	propertyActionsMenuItems = definitions.map(definition => {
		const button = document.createElement("button"); // Пункт меню действий свойства (создаётся один раз).
		button.type = "button";
		button.textContent = definition.label;
		button.addEventListener("click", () => {
			const curve = propertyActionsMenuCurve; // Кривая, для которой была вызвана команда.
			const curves = propertyActionsMenuCurves; // Кривые группы объекта для групповых команд.
			hidePropertyActionsMenu();
			if (!curve) return;
			propertyActionsMenuCurves = curves; // восстанавливаем контекст группы: hide очистил его до вызова команды
			definition.action(curve);
			propertyActionsMenuCurves = null;
		});
		propertyActionsMenuEl.appendChild(button);
		return { button, isDisabled: definition.isDisabled };
	});
	document.body.appendChild(propertyActionsMenuEl);
	return propertyActionsMenuEl;
}

// Скрывает меню действий свойства.
function hidePropertyActionsMenu() {
	if (propertyActionsMenuEl) propertyActionsMenuEl.style.display = "none";
	propertyActionsMenuCurve = null;
	propertyActionsMenuCurves = null;
}

// Показывает меню действий для указанной кривой в заданных экранных координатах.
// groupCurves — все кривые групповой строки объекта: команды применяются сразу ко всей группе.
function showPropertyActionsMenu(curve, clientX, clientY, groupCurves = null) {
	if (!curve) return;
	hideTimelineContextMenu();
	const menu = getPropertyActionsMenu(); // Закэшированный контейнер меню.
	propertyActionsMenuCurve = curve;
	propertyActionsMenuCurves = groupCurves;
	propertyActionsMenuItems.forEach(item => {
		item.button.disabled = item.isDisabled ? Boolean(item.isDisabled()) : false; // доступность пункта для одиночной/групповой строки
	});
	menu.style.display = "block";
	const menuRect = menu.getBoundingClientRect(); // Размеры меню для placement у краёв экрана.
	menu.style.left = `${Math.min(clientX, window.innerWidth - menuRect.width - 8)}px`;
	menu.style.top = `${Math.min(clientY, window.innerHeight - menuRect.height - 8)}px`;
}

window.addEventListener("mousedown", event => {
	if (propertyActionsMenuEl && !propertyActionsMenuEl.contains(event.target)) hidePropertyActionsMenu();
});
window.addEventListener("blur", hidePropertyActionsMenu);
window.addEventListener("resize", hidePropertyActionsMenu);

//Получение всех уникальных путей из кривых (не используется, но оставил на случай)
function getAllPaths() {
	const paths = {};
	animationData.curves.forEach(curve => {
		paths[curve.path] = (paths[curve.path] || 0) + 1;
	});
	return Object.keys(paths);
}

// Визуально приглушает выделенное (.selected) свойство на время hover-подсветки дорожки,
// чтобы одновременно не отображались два выделенных свойства. Класс .selected не снимается,
// чтобы не ломать логику, которая ищет выделенное свойство через li.selected.
function suppressPropertySelectionForHover() {
	const selectedLi = propertyListEl.querySelector("li.selected"); // текущий выделенный элемент списка свойств
	if (selectedLi) selectedLi.classList.add("selection-muted");
}

// Снимает визуальное приглушение выделения после ухода курсора с дорожки.
function restoreSuppressedPropertySelection() {
	propertyListEl.querySelectorAll("li.selection-muted").forEach(li => li.classList.remove("selection-muted"));
}

// Рендер треков
function renderTracks() {
	const savedScrollTop = tracksContainerEl.scrollTop; // позиция вертикальной прокрутки дорожек до перерисовки
	// Снимаем hover-подсветку и возвращаем скрытое выделение: при перерисовке mouseleave может не сработать
	propertyListEl.querySelectorAll("li.hover-highlight").forEach(li => li.classList.remove("hover-highlight"));
	restoreSuppressedPropertySelection();
	tracksEl.innerHTML = "";
	//tracksEl.style.width = `${displaySeconds * config.scale}px`;

	if (!animationData || !animationData.curves) {
		return;
	}

	// Длительность не зависит от режима/поиска; учитываем клипы только с событиями.
	let maxTime = Number(animationData.length) || 0;
	getFullAnimationCurves().forEach(curve => curve.keys.forEach(key => {
		maxTime = Math.max(maxTime, snapTimeToFrame(Number(key.time) || 0));
	}));
	(animationData.events || []).forEach(event => {
		maxTime = Math.max(maxTime, snapTimeToFrame(Number(event.time) || 0));
	});
	config.duration = maxTime;
	displaySeconds = config.duration + 1;
	//tracksEl.style.width = `${displaySeconds * config.scale}px`;

	if (timelineEventsMode) renderEventFunctionTracks();
	else getDisplayTrackRows().forEach((displayRow, rowIndex) => {
		if (displayRow.kind === "group") tracksEl.appendChild(createGroupTrackRow(displayRow, rowIndex));
		else tracksEl.appendChild(createCurveTrackRow(displayRow.curve, rowIndex));
	});

	config.duration = maxTime;
	if (animationData) {
		animationData.length = config.duration;
	}
	displaySeconds = config.duration + 1;
	tracksContainerEl.scrollTop = savedScrollTop;

	// Рендер master-track (общие ключи по времени)
	renderMasterTrack();
	renderEventsTrack();
	updateSceneSelectionKeyframeHighlight();
	updateTimelineScrollbar();
	updatePlayhead();
}

// Возвращает список выделения {trackId, keyIndex} для DOM-элемента ключа:
// у группового ключа — все скрытые ключи свойств объекта в этом кадре, у обычного — один ключ.
function getKeyframeSelectionEntries(keyEl) {
	if (keyEl.dataset.groupEntries) {
		try {
			return JSON.parse(keyEl.dataset.groupEntries); // Записи всех кривых группы в этом кадре.
		} catch (error) {
			console.warn("Не удалось разобрать groupEntries ключа:", error);
		}
	}
	return [{ trackId: keyEl.dataset.trackId, keyIndex: Number(keyEl.dataset.keyIndex) }];
}

// Подсвечивает связанную строку списка свойств при наведении на дорожку (общая логика обычной и групповой дорожки).
function attachTrackRowHoverHighlight(row, trackId) {
	row.addEventListener("mouseenter", () => {
		const propLi = propertyListEl.querySelector(`li[data-track-id="${CSS.escape(trackId)}"]`); // элемент списка свойств, связанный с дорожкой
		if (!propLi) return;
		// Если подсвечиваем не выделенное свойство — временно скрываем текущее выделение
		if (!propLi.classList.contains("selected")) {
			suppressPropertySelectionForHover();
		}
		propLi.classList.add("hover-highlight");
	});
	row.addEventListener("mouseleave", () => {
		const propLi = propertyListEl.querySelector(`li[data-track-id="${CSS.escape(trackId)}"]`); // элемент списка свойств, связанный с дорожкой
		if (propLi) propLi.classList.remove("hover-highlight");
		restoreSuppressedPropertySelection();
	});
}

// Подсвечивает свойства в #property-list по data-track-id, если они принадлежат выбранным объектам сцены.
function updateSceneSelectionPropertyHighlight() {
	const selectedSceneObjects = window.getSelectedObjects?.() || []; // Выбранные объекты сцены.
	propertyListEl.querySelectorAll("li[data-track-id]").forEach(li => {
		const curvePath = (li.dataset.trackId || "").split("|")[0]; // Путь объекта — первая часть trackId (path|type|propertyName).
		const isSelectedObject = selectedSceneObjects.length > 0 && isPathOfSelectedObjects(curvePath, selectedSceneObjects); // Принадлежность свойства выбранному объекту.
		li.classList.toggle("scene-selected", isSelectedObject);
	});
}

// Проверяет, относится ли путь кривой к выбранным объектам сцены (для подсветки кадров).
function isKeyframeOfHighlightedObjects(curvePath, selectedSceneObjects) {
	return selectedSceneObjects.length > 0 && isPathOfSelectedObjects(curvePath, selectedSceneObjects);
}

// Серым помечает кадры (обычные, групповые и сводные) объектов, не входящих в выбор сцены (при включённой опции "Подсветка кадров").
function updateSceneSelectionKeyframeHighlight() {
	const active = keyframeHighlightEnabled && !timelineEventsMode; // подсветка работает только в режиме свойств
	const selectedSceneObjects = active ? (window.getSelectedObjects?.() || []) : []; // выбранные объекты сцены
	document.querySelectorAll(".keyframe, .object-summary-keyframe").forEach(keyEl => {
		let dimmed = false; // признак приглушения кадра невыбранного объекта
		if (active && selectedSceneObjects.length > 0) {
			const entries = getKeyframeSelectionEntries(keyEl); // ключи всех свойств объекта в этом кадре
			dimmed = !entries.some(entry => isKeyframeOfHighlightedObjects((entry.trackId || "").split("|")[0], selectedSceneObjects));
		}
		keyEl.classList.toggle("scene-dimmed", dimmed);
	});
}

// Переключает режим подсветки кадров выбранных объектов и сохраняет его в localStorage.
function setKeyframeHighlightEnabled(enabled) {
	keyframeHighlightEnabled = Boolean(enabled);
	try {
		localStorage.setItem(keyframeHighlightStorageKey, String(keyframeHighlightEnabled)); // запоминаем выбор пользователя между сессиями
	} catch (error) {
		console.warn("Не удалось сохранить режим подсветки кадров:", error);
	}
	updateSceneSelectionKeyframeHighlight();
}

// Создаёт дорожку таймлайна для отдельного (не сгруппированного) свойства объекта.
function createCurveTrackRow(curve, rowIndex) {
	const trackId = getTrackId(curve); // Идентификатор отображаемого трека.
	const row = document.createElement("div"); // Строка дорожки ключевых кадров свойства.
	row.className = "track-row";
	row.dataset.trackId = trackId;
	row.dataset.trackIndex = rowIndex;
	attachTrackRowHoverHighlight(row, trackId);

	// always render, because all curves are important
	curve.keys.forEach((key, keyIndex) => {
		const time = snapTimeToFrame(parseFloat(key.time)); // Время ключа, привязанное к кадру.
		const leftPx = timeToPx(time); // Позиция ключа в пикселях.
		if (leftPx < -20 || leftPx > displaySeconds * config.scale + 20) return; // пропуск ключей за пределами видимой области
		const keyframeEl = document.createElement("div"); // DOM-элемент ключевого кадра.
		keyframeEl.className = "keyframe";
		keyframeEl.style.left = `${leftPx}px`;
		keyframeEl.dataset.trackId = trackId;
		keyframeEl.dataset.trackIndex = rowIndex;
		keyframeEl.dataset.keyIndex = parseInt(keyIndex);
		keyframeEl.dataset.time = time;
		keyframeEl.dataset.value = key.value;
		keyframeEl.title = `${curve.propertyName}: t=${time.toFixed(3)}s, v=${key.value}`;

		// Проверка выделения
		const isSelected = selectedKeyframes.some(s => s.trackId == trackId && s.keyIndex == keyIndex); // Признак выделенного ключа.
		keyframeEl.classList.toggle("selected", isSelected);

		keyframeEl.addEventListener("mousedown", e => {
			if (e.button !== 0) return; // Только ЛКМ
			if (e.shiftKey === false && selectedKeyframes.length <= 1) deselectAllKeyframes();
			e.stopPropagation();
			e.preventDefault();
			// Вызываем функцию перетаскивания
			startDraggingKeyframe(keyframeEl, curve, keyIndex, e);
		});
		row.appendChild(keyframeEl);
	});
	return row;
}

// Создаёт групповую дорожку таймлайна: одна линия с объединёнными ключами всех свойств группы объекта.
function createGroupTrackRow(displayRow, rowIndex) {
	const groupCurves = displayRow.curves; // Кривые свойств, скрытых под групповой дорожкой.
	const firstTrackId = getTrackId(groupCurves[0]); // Идентификатор первой кривой группы для совместимости data-track-id.
	const row = document.createElement("div"); // Групповая строка дорожки объекта.
	row.className = "track-row group-track-row";
	row.dataset.trackId = firstTrackId;
	row.dataset.trackIndex = rowIndex;
	row.dataset.groupPath = displayRow.path;
	row.dataset.trackIds = groupCurves.map(curve => getTrackId(curve)).join(",");
	attachTrackRowHoverHighlight(row, firstTrackId);

	// Объединяем ключи всех кривых группы по времени: один маркер на кадр.
	const entriesByTime = new Map(); // time -> [{ trackId, keyIndex, curve, key }] по всем свойствам группы.
	groupCurves.forEach(curve => {
		const trackId = getTrackId(curve); // Идентификатор кривой группы.
		curve.keys.forEach((key, keyIndex) => {
			const time = snapTimeToFrame(parseFloat(key.time)); // Время ключа, привязанное к кадру.
			if (!entriesByTime.has(time)) entriesByTime.set(time, []);
			entriesByTime.get(time).push({ trackId, keyIndex, curve, key });
		});
	});

	Array.from(entriesByTime.keys()).sort((a, b) => a - b).forEach(time => {
		const entries = entriesByTime.get(time); // Ключи всех свойств группы в этом кадре.
		const leftPx = timeToPx(time); // Позиция группового ключа в пикселях.
		if (leftPx < -20 || leftPx > displaySeconds * config.scale + 20) return; // пропуск ключей за пределами видимой области
		const keyframeEl = document.createElement("div"); // DOM-элемент группового ключевого кадра.
		keyframeEl.className = "keyframe group-keyframe";
		keyframeEl.style.left = `${leftPx}px`;
		keyframeEl.dataset.trackId = entries[0].trackId;
		keyframeEl.dataset.trackIndex = rowIndex;
		keyframeEl.dataset.keyIndex = entries[0].keyIndex;
		keyframeEl.dataset.time = time;
		keyframeEl.dataset.value = entries[0].key.value;
		keyframeEl.dataset.groupPath = displayRow.path;
		// Полный список скрытых ключей: выделение группового ключа выделяет все свойства группы в этом кадре.
		keyframeEl.dataset.groupEntries = JSON.stringify(entries.map(entry => ({ trackId: entry.trackId, keyIndex: entry.keyIndex })));
		const fileName = displayRow.path.split('/').pop(); // Имя объекта без полного пути.
		keyframeEl.title = `${fileName}: t=${time.toFixed(3)}s\n` + entries.map(entry => `${entry.curve.propertyName}: v=${entry.key.value}`).join("\n");

		// Групповой ключ выделен, если выделен хотя бы один из его скрытых ключей.
		const isSelected = entries.some(entry => selectedKeyframes.some(s => s.trackId === entry.trackId && Number(s.keyIndex) === entry.keyIndex)); // Признак выделения группового ключа.
		keyframeEl.classList.toggle("selected", isSelected);

		keyframeEl.addEventListener("mousedown", e => {
			if (e.button !== 0) return; // Только ЛКМ
			const selectionEntries = getKeyframeSelectionEntries(keyframeEl); // Скрытые ключи этого группового кадра.
			const allSelected = selectionEntries.every(entry => selectedKeyframes.some(s => s.trackId === entry.trackId && Number(s.keyIndex) === entry.keyIndex)); // Все ли скрытые ключи уже выделены.
			if (!e.shiftKey && !allSelected) {
				selectedKeyframes = [];
				selectedMasterTimes = [];
			}
			e.stopPropagation();
			e.preventDefault();
			// Вызываем функцию перетаскивания: selectKeyframes внутри добавит все скрытые ключи группы.
			startDraggingKeyframe(keyframeEl, entries[0].curve, entries[0].keyIndex, e);
		});
		row.appendChild(keyframeEl);
	});
	return row;
}

// Добавляет ключевой кадр сразу во все свойства групповой дорожки в позиции двойного клика.
function addGroupKeyframeAtTimelinePosition(groupPath, clickClientX, timelineElement) {
	const groupCurves = animationData.curves.filter(curve => curve.path === groupPath && isGroupableCurve(curve)); // Кривые групповых свойств объекта.
	if (groupCurves.length === 0) return;
	const newTime = getTimelineTimeFromClientX(clickClientX, timelineElement); // Время нового ключа под курсором.
	groupCurves.forEach(curve => {
		const interpolatedValue = getKeyValueAtTime(getTrackId(curve), newTime); // Текущее интерполированное значение свойства.
		addKeyframeToCurve(curve, newTime, interpolatedValue);
	});
	finalizeTimelineAfterKeyframeInsert();
}

// Создаём обработчик клика
function frameClickHandler(e) {
	e.stopPropagation();
	if (e.shiftKey) {
		// Удаление ключа
		curve.keys.splice(e.target.dataset.keyIndex, 1);
		renderTracks();
	}
};


// Общая отрисовка маркеров для сводной дорожки и отдельной функции.
function appendEventMarkers(container, entries) {
	const timeMap = new Map();
	entries.forEach(entry => {
		const time = snapTimeToFrame(entry.event.time);
		if (!timeMap.has(time)) timeMap.set(time, []);
		timeMap.get(time).push(entry);
	});
	Array.from(timeMap.keys()).sort((a, b) => a - b).forEach(time => {
		const eventsInFrame = timeMap.get(time);
		const marker = document.createElement("div");
		marker.className = "event-marker";
		marker.style.left = `${timeToPx(time)}px`;
		marker.dataset.time = time;
		const indexes = eventsInFrame.map(entry => entry.index);
		marker.dataset.eventIndexes = indexes.join(",");
		marker.title = `${tr("Кадр:")} ${Math.round(time * getTimelineFrameRate())} • ${time.toFixed(3)}s\n${eventsInFrame.map(entry => getEventDisplayName(entry.event.functionName) || tr("(Без имени)")).join(", ")}`;
		marker.classList.toggle("selected", indexes.some(index => selectedEventIndexes.includes(index)));
		marker.addEventListener("mousedown", e => {
			if (e.button !== 0) return;
			e.stopPropagation();
			e.preventDefault();
			// Новый маркер заменяет выбор; Shift добавляет, выбранный сохраняет группу для drag.
			if (!e.shiftKey && !indexes.every(index => selectedEventIndexes.includes(index))) selectedEventIndexes = [];
			selectedEventIndexes = Array.from(new Set([...selectedEventIndexes, ...indexes]));
			selectedKeyframes = [];
			selectedMasterTimes = [];
			if (timelineEventsMode) {
				selectedEventFunctionName = eventsInFrame[0].event.functionName || "";
				renderPropertyList();
			}
			updateKeyframeSelectionVisuals();
			updateMasterSelectionVisuals();
			updateEventSelectionVisuals();
			showEventDetails(getSelectedEventsForInspector());
			startDraggingEventMarker(marker, selectedEventIndexes, e);
		});
		container.appendChild(marker);
	});
}

function renderEventsTrack() {
	eventsTrackEl.innerHTML = "";
	//eventsTrackEl.style.width = `${displaySeconds * config.scale}px`;
	eventsTrackEl.title = tr(timelineEventsMode ? "Сводные ключи объектов" : "События анимации");
	if (timelineEventsMode) {
		renderMasterTrack(eventsTrackEl, false);
		return;
	}
	appendEventMarkers(eventsTrackEl, (animationData.events || []).map((event, index) => ({ event, index })));
}

//Рендер master-track (показывает группы ключей в одно время)
function renderMasterTrack(container = masterTrackEl, includeEvents = true) {
	container.innerHTML = "";
	//container.style.width = `${displaySeconds * config.scale}px`;

	if (!animationData || !animationData.curves) {
		return;
	}

	// Группируем ключи по времени
	const timeMap = {};
	animationData.curves.forEach((curve, trackIndex) => {
		curve.keys.forEach((key, keyIndex) => {
			const t = snapTimeToFrame(key.time);
			if (!timeMap[t]) timeMap[t] = [];
			timeMap[t].push({ trackId: getTrackId(curve), trackIndex, keyIndex, key });
		});
	});

	// Мастер объединяет и кадры, в которых есть только вызовы функций.
	if (includeEvents) (animationData.events || []).forEach((event, index) => {
		const time = snapTimeToFrame(event.time);
		if (!timeMap[time]) timeMap[time] = [];
		timeMap[time].push({ eventIndex: index });
	});
	// Сортируем время
	const times = Object.keys(timeMap).sort((a, b) => parseFloat(a) - parseFloat(b));

	times.forEach(timeStr => {
		const time = parseFloat(timeStr);
		const entries = timeMap[timeStr];
		const leftPx = timeToPx(time);

		const masterKeyEl = document.createElement("div");
		masterKeyEl.className = includeEvents ? "master-keyframe" : "object-summary-keyframe";
		masterKeyEl.style.left = `${leftPx}px`;
		const eventCount = entries.filter(entry => entry.eventIndex !== undefined).length;
		masterKeyEl.title = `t=${time.toFixed(3)}s (${entries.length - eventCount} keys, ${eventCount} events)`;
		masterKeyEl.dataset.time = time;

		const isSelected = selectedMasterTimes.some(t => Math.abs(t - time) < 0.001);
		masterKeyEl.classList.toggle("selected", isSelected);

		masterKeyEl.addEventListener("mousedown", e => {
			if (e.button !== 0) return;
			e.stopPropagation();
			e.preventDefault();

			const clickedTime = snapTimeToFrame(time);
			const alreadySelected = selectedMasterTimes.some(t => Math.abs(t - clickedTime) < 0.001);

			if (!e.shiftKey && !alreadySelected) {
				selectedMasterTimes = [clickedTime];
			} else {
				const selectedSet = new Set(selectedMasterTimes.map(t => snapTimeToFrame(t)));
				selectedSet.add(clickedTime);
				selectedMasterTimes = Array.from(selectedSet).sort((a, b) => a - b);
			}

			selectedKeyframes = [];
			selectedMasterTimes.forEach(selectedTime => {
				selectedKeyframes.push(...collectKeyframesByTime(selectedTime));
			});
			const uniqueSelection = new Map(selectedKeyframes.map(s => [`${s.trackId}|${s.keyIndex}`, s]));
			selectedKeyframes = Array.from(uniqueSelection.values());
			selectedEventIndexes = [];

			eventInspectorPanelEl.style.display = "none";

			updateKeyframeSelectionVisuals();
			updateMasterSelectionVisuals();
			updateEventSelectionVisuals();

			startDraggingMasterKeys(e, includeEvents);
		});

		container.appendChild(masterKeyEl);
	});
	updateSceneSelectionKeyframeHighlight();
}

//Функция для проверки, попадает ли элемент в прямоугольник выделения
function isElementInRect(element, rect) {
	const elementRect = element.getBoundingClientRect();
	return !(
		elementRect.right < rect.left ||
		elementRect.left > rect.right ||
		elementRect.bottom < rect.top ||
		elementRect.top > rect.bottom
	);
}


function updateKeyframeSelectionVisuals() {
	const selectedSet = new Set(selectedKeyframes.map(s => `${s.trackId}|${s.keyIndex}`));
	document.querySelectorAll('.keyframe').forEach(keyEl => {
		// Групповой ключ выделен, если выделен хотя бы один из его скрытых ключей свойств.
		const isSelected = getKeyframeSelectionEntries(keyEl).some(entry => selectedSet.has(`${entry.trackId}|${entry.keyIndex}`));
		keyEl.classList.toggle('selected', isSelected);
	});
}

function updateEventSelectionVisuals() {
	const selectedSet = new Set(selectedEventIndexes);
	document.querySelectorAll('.event-marker').forEach(eventEl => {
		const indexes = (eventEl.dataset.eventIndexes || "")
			.split(',')
			.filter(Boolean)
			.map(v => parseInt(v, 10));
		const isSelected = indexes.some(index => selectedSet.has(index));
		eventEl.classList.toggle('selected', isSelected);
	});
}

function updateMasterSelectionVisuals() {
	document.querySelectorAll('.master-keyframe, .object-summary-keyframe').forEach(masterEl => {
		const masterTime = parseFloat(masterEl.dataset.time || 0);
		const isSelected = selectedMasterTimes.some(t => Math.abs(t - masterTime) < 0.001);
		masterEl.classList.toggle('selected', isSelected);
	});
}

function collectKeyframesByTime(time, eps = 0.001) {
	const result = [];
	if (!animationData || !animationData.curves) return result;

	animationData.curves.forEach(curve => {
		const trackId = getTrackId(curve);
		curve.keys.forEach((key, keyIndex) => {
			if (Math.abs(snapTimeToFrame(Number(key.time)) - snapTimeToFrame(Number(time))) < eps) {
				result.push({ trackId, keyIndex });
			}
		});
	});

	return result;
}

//Обработка выделения прямоугольником (для tracks/master/events)
let isSelecting = false; // Флаг активного выделения прямоугольником — true во время рисования рамки выделения
let selectionRect = null; // DOM-элемент прямоугольника выделения — визуальная рамка, отображаемая при выделении
let selectStartX = 0, selectStartY = 0; // Начальные координаты X и Y для рисования прямоугольника выделения
let selectionContext = null; // { containerEl, mode } — контекст выделения: контейнер и режим (tracks/master/events)
let selectionHadDrag = false; // Флаг наличия значимого перемещения при выделении — отличает клик от выделения рамкой

function startRectSelection(e, containerEl, mode) {
	if (e.button !== 0) return; // Только ЛКМ
	blurActiveTextField(); // выделение рамкой на таймлайне снимает фокус с полей инспектора для работы хоткеев
	if (e.target.closest('.event-marker, .object-summary-keyframe')) return;
	// Клик по вертикальной полосе прокрутки дорожек не должен начинать выделение рамкой
	if (e.clientX - containerEl.getBoundingClientRect().left > containerEl.clientWidth) return;
	if (timelineEventsMode && mode === 'tracks') mode = 'event-functions';
	if (timelineEventsMode && mode === 'events') mode = 'object-summary';
	if (isDraggingKeyframe || isPanning || isDraggingPlayhead) return;

	if (mode === 'tracks' && (e.target.closest('.keyframe') || e.target.closest('.master-keyframe'))) return;
	if (mode === 'master' && e.target.closest('.master-keyframe')) return;
	if (mode === 'events' && e.target.closest('.event-marker')) return;

	const rect = containerEl.getBoundingClientRect();
	selectStartX = e.clientX - rect.left;
	selectStartY = e.clientY - rect.top;
	if (containerEl === tracksContainerEl) {
		// Дорожки прокручиваются: рамка живёт в системе координат контента, а не видимой области
		selectStartX += containerEl.scrollLeft;
		selectStartY += containerEl.scrollTop;
	}
	isSelecting = true;
	selectionHadDrag = false;
	selectionContext = { containerEl, mode };
}

tracksContainerEl.addEventListener("mousedown", e => startRectSelection(e, tracksContainerEl, 'tracks'));
masterTrackEl.addEventListener("mousedown", e => startRectSelection(e, masterTrackEl, 'master'));
eventsTrackEl.addEventListener("mousedown", e => startRectSelection(e, eventsTrackEl, 'events'));

tracksContainerEl.addEventListener("click", e => { // Отслеживаем событие клика на tracksContainerEl
	if (e.button === 0 && !isDraggingKeyframe && !e.target.closest('.keyframe') && !e.target.closest('.master-keyframe') && !e.target.closest('.track-row')) {
		// deselectAllKeyframes();
	}
});

function getTimelineTimeFromClientX(clickClientX, timelineElement) {
	const timelineRect = timelineElement.getBoundingClientRect();
	const clickTime = pxToTime(clickClientX - timelineRect.left);
	// Не ограничиваем время текущей длительностью: до первого добавленного кадра
	// displaySeconds рассчитывается из неё и мог принудительно сдвинуть ключ влево.
	return snapTimeToFrame(Math.max(0, clickTime));
}

function addKeyframeToCurve(curve, time, value) {
	if (!curve) return;

	curve.keys.push(AnimationCurve.normalizeKey({
		time,
		value,
		inTangent: 0,
		outTangent: 0,
		mode: "smooth"
	}));

	curve.keys.sort((a, b) => a.time - b.time);
	mergeOverlappingKeyframes(curve, time);
}

function finalizeTimelineAfterKeyframeInsert() {
	config.forceAnimationRefresh = true;
	renderTracks();
	updateRulers();
	updatePlayhead();
	recordHistory(tr("Добавление ключа"));
}

function addKeyframeAtTimelinePosition(targetTrackId, clickClientX, timelineElement) {
	if (!targetTrackId) {
		console.error("Не удалось определить targetTrackId для добавления ключевого кадра.");
		return;
	}

	const curve = getCurveById(targetTrackId);
	if (!curve) return;

	const newTime = getTimelineTimeFromClientX(clickClientX, timelineElement);
	addKeyframeToCurve(curve, newTime, 0);
	finalizeTimelineAfterKeyframeInsert();
}

function addMasterKeyframeAtTimelinePosition(clickClientX, timelineElement) {
	if (!animationData?.curves?.length) return;

	const newTime = getTimelineTimeFromClientX(clickClientX, timelineElement);
	const insertedSelections = [];
	const insertedSnapshots = [];
	const interpolatedValuesByTrack = new Map();

	animationData.curves.forEach(curve => {
		const trackId = getTrackId(curve);
		interpolatedValuesByTrack.set(trackId, getKeyValueAtTime(trackId, newTime));
	});

	animationData.curves.forEach(curve => {
		const trackId = getTrackId(curve);
		const interpolatedValue = interpolatedValuesByTrack.get(trackId) ?? 0;
		addKeyframeToCurve(curve, newTime, interpolatedValue);

		const insertedIndex = curve.keys.findIndex(key => {
			return Math.abs(key.time - newTime) < 0.001 && Math.abs(key.value - interpolatedValue) < 0.000001;
		});
		if (insertedIndex === -1) return;

		insertedSelections.push({ trackId, keyIndex: insertedIndex });
		insertedSnapshots.push({
			trackId,
			time: newTime,
			value: interpolatedValue
		});
	});

	selectedMasterTimes = [newTime];
	selectedKeyframes = insertedSelections;

	finalizeTimelineAfterKeyframeInsert();
	rebuildSelectionAfterKeyframeMerge(insertedSnapshots);
}

// Создание вызова addEventAtTimelinePosition вынесено в animator-events.js.

tracksContainerEl.addEventListener("dblclick", e => { // Отслеживаем двойной клик на tracksContainerEl
	if (timelineEventsMode) {
		if (e.target.closest('.event-marker')) return;
		const row = e.target.closest('.event-function-row');
		const name = row ? row.dataset.functionName : selectedEventFunctionName;
		if (name === null) return;
		addEventAtTimelinePosition(e.clientX, tracksEl, name);
		return;
	}
	const clickedElement = e.target.closest('.track-row'); // Ищем track-row, на который был двойной клик

	if (clickedElement && clickedElement.dataset.groupPath) { // Двойной клик по групповой дорожке — ключ во все свойства группы.
		addGroupKeyframeAtTimelinePosition(clickedElement.dataset.groupPath, e.clientX, tracksEl);
		return;
	}

	let targetTrackId = null;

	if (clickedElement) { // Если двойной клик был по конкретному track-row
		targetTrackId = clickedElement.dataset.trackId;
	} else { // Если двойной клик был в пустое место tracksContainerEl
		const selectedPropertyLi = document.querySelector("#property-list li.selected");
		if (!selectedPropertyLi) {
			alert(tr("Выберите трек в списке свойств для добавления ключевого кадра."));
			return;
		}
		if (selectedPropertyLi.dataset.groupPath) { // Выбрана групповая строка — добавляем ключи всем её свойствам.
			addGroupKeyframeAtTimelinePosition(selectedPropertyLi.dataset.groupPath, e.clientX, tracksEl);
			return;
		}
		targetTrackId = selectedPropertyLi.dataset.trackId; // Берем trackId из выбранного элемента
	}

	addKeyframeAtTimelinePosition(targetTrackId, e.clientX, tracksEl);
});

masterTrackEl.addEventListener("dblclick", e => {
	if (e.target.closest('.master-keyframe')) return;
	addMasterKeyframeAtTimelinePosition(e.clientX, masterTrackEl);
});

eventsTrackEl.addEventListener("dblclick", e => {
	if (e.button !== 0 || e.target.closest('.event-marker, .object-summary-keyframe')) return;
	addEventAtTimelinePosition(e.clientX, eventsTrackEl);
});

window.addEventListener("mousemove", e => {
	if (!isSelecting || !selectionContext) return;

	const { containerEl, mode } = selectionContext;
	const rect = containerEl.getBoundingClientRect();
	let currentX = e.clientX - rect.left; // координата курсора в системе контента контейнера
	let currentY = e.clientY - rect.top; // координата курсора в системе контента контейнера
	if (containerEl === tracksContainerEl) {
		currentX += containerEl.scrollLeft;
		currentY += containerEl.scrollTop;
	}

	const hasMeaningfulMove = mode === 'tracks' || mode === 'event-functions'
		? (Math.abs(currentX - selectStartX) > 5 || Math.abs(currentY - selectStartY) > 5)
		: (Math.abs(currentX - selectStartX) > 5);

	if (!selectionRect && hasMeaningfulMove) {
		selectionRect = document.createElement("div");
		selectionRect.className = "selection-rect";
		containerEl.appendChild(selectionRect);
		selectionHadDrag = true;
	}

	if (!selectionRect) return;

	const width = Math.abs(currentX - selectStartX);
	const left = Math.min(selectStartX, currentX);
	selectionRect.style.left = `${left}px`;
	selectionRect.style.width = `${width}px`;

	if (mode === 'tracks' || mode === 'event-functions') {
		const height = Math.abs(currentY - selectStartY);
		const top = Math.min(selectStartY, currentY);
		selectionRect.style.top = `${top}px`;
		selectionRect.style.height = `${height}px`;

		selectedMasterTimes = [];
		updateMasterSelectionVisuals();
		if (mode === 'event-functions') {
			selectedKeyframes = [];
			selectedEventIndexes = collectEventsInSelectionRect(containerEl);
			updateKeyframeSelectionVisuals();
			updateEventSelectionVisuals();
			return;
		}
		const newSelection = [];
		containerEl.querySelectorAll('.keyframe').forEach(keyEl => {
			if (isElementInRect(keyEl, selectionRect.getBoundingClientRect())) {
				// Групповой ключ добавляет в выделение все скрытые ключи свойств объекта в этом кадре.
				newSelection.push(...getKeyframeSelectionEntries(keyEl));
			}
		});
		selectedKeyframes = newSelection;
		updateKeyframeSelectionVisuals();
		selectedEventIndexes = [];
		updateEventSelectionVisuals();
		return;
	}

	const fixedHeight = 10;
	const fixedTop = Math.max(0, (rect.height - fixedHeight) / 2);
	selectionRect.style.top = `${fixedTop}px`;
	selectionRect.style.height = `${fixedHeight}px`;

	if (mode === 'master' || mode === 'object-summary') {
		const selectedTimes = [];
		containerEl.querySelectorAll('.master-keyframe, .object-summary-keyframe').forEach(masterEl => {
			if (isElementInRect(masterEl, selectionRect.getBoundingClientRect())) {
				const time = snapTimeToFrame(parseFloat(masterEl.dataset.time));
				selectedTimes.push(time);
			}
		});

		selectedMasterTimes = Array.from(new Set(selectedTimes)).sort((a, b) => a - b);
		const newSelection = [];
		selectedMasterTimes.forEach(time => {
			newSelection.push(...collectKeyframesByTime(time));
		});
		const unique = new Map(newSelection.map(s => [`${s.trackId}|${s.keyIndex}`, s]));
		selectedKeyframes = Array.from(unique.values());
		selectedEventIndexes = [];
		updateKeyframeSelectionVisuals();
		updateMasterSelectionVisuals();
		updateEventSelectionVisuals();
		return;
	}

	if (mode === 'events') {
		selectedKeyframes = [];
		selectedMasterTimes = [];
		selectedEventIndexes = collectEventsInSelectionRect(containerEl);
		updateKeyframeSelectionVisuals();
		updateMasterSelectionVisuals();
		updateEventSelectionVisuals();
	}
});

function collectEventsInSelectionRect(containerEl) {
	const indexes = new Set();
	const rect = selectionRect.getBoundingClientRect();
	containerEl.querySelectorAll('.event-marker').forEach(marker => {
		if (!isElementInRect(marker, rect)) return;
		marker.dataset.eventIndexes.split(',').forEach(index => indexes.add(Number(index)));
	});
	return Array.from(indexes).sort((a, b) => a - b);
}

window.addEventListener("mouseup", () => {
	if (!isSelecting) return;

	const mode = selectionContext?.mode;
	const selectingEvents = mode === 'events' || mode === 'event-functions';
	isSelecting = false;

	if (selectionRect && selectionContext?.containerEl?.contains(selectionRect)) {
		selectionContext.containerEl.removeChild(selectionRect);
	}
	selectionRect = null;

	if (!selectionHadDrag && !isDraggingKeyframe) {
		if (mode === 'tracks' && selectedKeyframes.length > 0) {
			deselectAllKeyframes();
		} else if ((mode === 'master' || mode === 'object-summary') && selectedMasterTimes.length > 0) {
			selectedMasterTimes = [];
			selectedKeyframes = [];
			updateMasterSelectionVisuals();
			updateKeyframeSelectionVisuals();
		} else if (selectingEvents && selectedEventIndexes.length > 0) {
			selectedEventIndexes = [];
			updateEventSelectionVisuals();
			eventInspectorPanelEl.style.display = "none";
		}
	}

	if (selectingEvents && selectedEventIndexes.length > 0) {
		showEventDetails(getSelectedEventsForInspector());
	} else {
		eventInspectorPanelEl.style.display = "none";
	}

	selectionContext = null;
	selectionHadDrag = false;
});

// Снимает фокус с активного поля ввода при клике по таймлайну.
// Mousedown по ключам вызывает preventDefault, поэтому поле инспектора само фокус не теряет,
// и guard isEditingTextField молча гасит горячие клавиши (Ctrl+C/V/X/D и др.) после работы с инспектором.
function blurActiveTextField() {
	const activeEl = document.activeElement; // элемент, удерживающий фокус ввода
	if (isEditingTextField(activeEl)) activeEl.blur();
}

// Перетаскивание элементов таймлайна (keyframe / event-marker)
function startDraggingTimelineItems(options, mouseEvent) {
	if (mouseEvent.button !== 0) return;
	blurActiveTextField(); // клик по таймлайну переводит фокус из инспектора: хоткеи копирования/вставки должны работать
	isDraggingKeyframe = true;
	dragStartX = mouseEvent.clientX;
	dragStartActualTime = options.startTime;
	// Фиксируем границы на весь drag и ограничиваем общий сдвиг, а не каждый ключ отдельно.
	const initialTimes = [];
	if (options.type !== "event") initialTimes.push(...dragStartAllKeyTimes.values());
	if (options.type !== "keyframe") initialTimes.push(...dragStartAllEventTimes.values());
	options.minTime = initialTimes.reduce((min, time) => Math.min(min, snapTimeToFrame(Number(time))), Infinity);
	options.maxTime = initialTimes.reduce((max, time) => Math.max(max, snapTimeToFrame(Number(time))), 0);
	options.maxDragTime = Math.max(config.duration, config.offsetSeconds + displaySeconds);
	activeDragSession = options;
	document.addEventListener("mousemove", onTimelineItemDrag);
	document.addEventListener("mouseup", onTimelineItemDragEnd);
}

//Перетаскивание выделенных ключей
function startDraggingKeyframe(keyEl, curve, keyIndex, mouseEvent) {
	const trackId = keyEl.dataset.trackId;
	document.querySelectorAll("#property-list li").forEach(el => el.classList.remove("selected"));
	// Групповой ключ подсвечивает групповую строку объекта, обычный — строку своего свойства.
	const propLi = keyEl.dataset.groupPath
		? document.querySelector(`#property-list li[data-group-path="${CSS.escape(keyEl.dataset.groupPath)}"]`)
		: document.querySelector(`#property-list li[data-track-id="${CSS.escape(trackId)}"]`);
	if (propLi) propLi.classList.add("selected");

	selectKeyframes(keyEl);
	selectedEventIndexes = [];
	eventInspectorPanelEl.style.display = "none";
	updateEventSelectionVisuals();
	selectedMasterTimes = [];
	updateMasterSelectionVisuals();
	dragStartAllKeyTimes.clear();
	selectedKeyframes.forEach(s => {
		const dragCurve = getCurveById(s.trackId);
		if (dragCurve && dragCurve.keys[s.keyIndex]) {
			dragStartAllKeyTimes.set(`${s.trackId}|${s.keyIndex}`, dragCurve.keys[s.keyIndex].time);
		}
	});

	startDraggingTimelineItems({
		type: "keyframe",
		startTime: parseFloat(keyEl.dataset.time)
	}, mouseEvent);
}

function startDraggingEventMarker(eventMarkerEl, eventIndexes, mouseEvent) {
	dragStartAllEventTimes.clear();
	eventIndexes.forEach(index => {
		if (animationData?.events?.[index]) {
			dragStartAllEventTimes.set(index, animationData.events[index].time);
		}
	});

	const startTime = parseFloat(eventMarkerEl.dataset.time || 0);
	startDraggingTimelineItems({
		type: "event",
		startTime,
		eventIndexes: [...eventIndexes]
	}, mouseEvent);
}

function getSelectedEventsForInspector() {
	return selectedEventIndexes.filter(index => animationData?.events?.[index]).map(index => ({ event: animationData.events[index], index }));
}

// Добавляем текущий keyframe в selectedKeyframes, если его там нет.
// Для группового ключа добавляются все скрытые ключи свойств объекта в этом кадре.
function selectKeyframes(keyEl) {
	blurActiveTextField(); // выделение с таймлайна (в т.ч. правым кликом) снимает фокус с полей инспектора
	getKeyframeSelectionEntries(keyEl).forEach(entry => {
		const trackId = entry.trackId; // trackId выделяемого ключевого кадра
		const keyIndex = Number(entry.keyIndex); // keyIndex выделяемого ключевого кадра
		const existsIdx = selectedKeyframes.findIndex(s => s.trackId == trackId && Number(s.keyIndex) === keyIndex); // индекс уже выделенного ключа
		if (existsIdx === -1) {
			selectedKeyframes.push({ trackId, keyIndex });
		}
	});
}

function onTimelineItemDrag(e) {
	if (!activeDragSession) return;
	e.preventDefault();
	const currentX = e.clientX;
	const deltaX = currentX - dragStartX;
	const deltaTime = Math.max(-activeDragSession.minTime, Math.min(
		activeDragSession.maxDragTime - activeDragSession.maxTime,
		snapTimeToFrame(deltaX / config.scale)
	));

	if (activeDragSession.type === "keyframe" || activeDragSession.type === "master") {
		const maxDragTime = activeDragSession.maxDragTime;
		selectedKeyframes.forEach(s => {
			const dragCurve = getCurveById(s.trackId);
			const initialTime = dragStartAllKeyTimes.get(`${s.trackId}|${s.keyIndex}`);
			if (dragCurve && dragCurve.keys[s.keyIndex] !== undefined && initialTime !== undefined) {
				let newTime = snapTimeToFrame(Number(initialTime)) + deltaTime;
				newTime = clampAndSnapTime(newTime, maxDragTime);
				dragCurve.keys[s.keyIndex].time = newTime;
			}
		});

		if (activeDragSession.type === "master" && activeDragSession.masterStartTimes) {
			selectedMasterTimes = activeDragSession.masterStartTimes
				.map(startTime => clampAndSnapTime(startTime + deltaTime, maxDragTime));
			selectedMasterTimes = Array.from(new Set(selectedMasterTimes)).sort((a, b) => a - b);

			if (activeDragSession.eventIndexes?.length) {
				activeDragSession.eventIndexes.forEach(index => {
					const initialTime = dragStartAllEventTimes.get(index);
					if (animationData?.events?.[index] && initialTime !== undefined) {
						let newTime = snapTimeToFrame(Number(initialTime)) + deltaTime;
						newTime = clampAndSnapTime(newTime, maxDragTime);
						animationData.events[index].time = newTime;
					}
				});
			}
		}

		// Во время drag не сортируем ключи, чтобы индексы выбранных keyframe
		// оставались стабильными и не происходило преждевременное "затирание" ключей.
		// Сортировка и merge выполняются только при завершении drag (mouseup) в onTimelineItemDragEnd.
		config.forceAnimationRefresh = true; // флаг принудительного обновления сцены во время drag ключей
		renderTracks();
		updateRulers();
		updatePlayhead();
		return;
	}

	if (activeDragSession.type === "event") {
		activeDragSession.eventIndexes.forEach(index => {
			const initialTime = dragStartAllEventTimes.get(index);
			if (animationData?.events?.[index] && initialTime !== undefined) {
				let newTime = snapTimeToFrame(Number(initialTime)) + deltaTime;
				newTime = clampAndSnapTime(newTime, activeDragSession.maxDragTime);
				animationData.events[index].time = newTime;
			}
		});
		renderTracks();
		updateRulers();
		updatePlayhead();
	}
}

function onTimelineItemDragEnd() {
	if (!activeDragSession) return;

	const dragType = activeDragSession.type;
	const movedSnapshots = [];

	if (dragType === "keyframe" || dragType === "master") {
		selectedKeyframes.forEach(selection => {
			const curve = getCurveById(selection.trackId);
			const keyframe = curve?.keys?.[selection.keyIndex];
			if (!curve || !keyframe) return;

			movedSnapshots.push({
				trackId: selection.trackId,
				time: snapTimeToFrame(keyframe.time),
				value: keyframe.value
			});
		});
	}

	isDraggingKeyframe = false;
	document.removeEventListener("mousemove", onTimelineItemDrag);
	document.removeEventListener("mouseup", onTimelineItemDragEnd);

	if (dragType === "keyframe" || dragType === "master") {
		const preferredKeysByTrack = new Map();
		selectedKeyframes.forEach(selection => {
			const curve = getCurveById(selection.trackId);
			const keyframe = curve?.keys?.[selection.keyIndex];
			if (!curve || !keyframe) return;

			if (!preferredKeysByTrack.has(selection.trackId)) {
				preferredKeysByTrack.set(selection.trackId, []);
			}
			preferredKeysByTrack.get(selection.trackId).push(keyframe);
		});

		animationData.curves.forEach(curve => {
			const trackId = getTrackId(curve);
			const preferredKeys = preferredKeysByTrack.get(trackId) || [];

			// После drag ключи могут быть в несортированном порядке,
			// а интерполяция в applyAnimationToScene предполагает сортировку по времени.
			curve.keys.sort((a, b) => a.time - b.time);

			const uniqueTimes = Array.from(new Set(curve.keys.map(key => snapTimeToFrame(key.time))));
			uniqueTimes.forEach(time => {
				mergeOverlappingKeyframes(curve, time, preferredKeys);
			});

			// Повторная сортировка гарантирует корректный порядок даже после merge.
			curve.keys.sort((a, b) => a.time - b.time);
		});
		const masterTimes = [...selectedMasterTimes];
		rebuildSelectionAfterKeyframeMerge(movedSnapshots);
		if (dragType === "master") selectedMasterTimes = masterTimes;
		renderTracks();
		renderMasterTrack();
		updatePlayhead();
	}

	if (dragType === "event") {
		refreshTimelineAfterEventChange();
		const eventsInFrame = getSelectedEventsForInspector();
		if (eventsInFrame.length > 0) {
			showEventDetails(eventsInFrame);
		}
	}

	recordHistory(tr(dragType === "event" ? "Перемещение событий" : "Перемещение ключей"));
	activeDragSession = null;
}

//Перетаскивание выбранных master-ключей
function startDraggingMasterKeys(mouseEvent, includeEvents = true) {
	if (mouseEvent.button !== 0) return;
	if (!selectedMasterTimes.length) return;

	selectedKeyframes = [];
	selectedMasterTimes.forEach(time => {
		selectedKeyframes.push(...collectKeyframesByTime(time));
	});
	const uniqueSelection = new Map(selectedKeyframes.map(s => [`${s.trackId}|${s.keyIndex}`, s]));
	selectedKeyframes = Array.from(uniqueSelection.values());

	dragStartAllKeyTimes.clear();
	selectedKeyframes.forEach(s => {
		const dragCurve = getCurveById(s.trackId);
		if (dragCurve && dragCurve.keys[s.keyIndex]) {
			dragStartAllKeyTimes.set(`${s.trackId}|${s.keyIndex}`, dragCurve.keys[s.keyIndex].time);
		}
	});

	dragStartAllEventTimes.clear();
	const selectedMasterTimeSet = new Set(selectedMasterTimes.map(time => snapTimeToFrame(time))); // набор времён выделенных master-ключей
	const linkedEventIndexes = []; // события, привязанные ко времени выбранных master-ключей
	(animationData?.events || []).forEach((event, index) => {
		const eventTime = snapTimeToFrame(event.time); // время события для сравнения
		if (!includeEvents || !selectedMasterTimeSet.has(eventTime)) return;
		dragStartAllEventTimes.set(index, event.time);
		linkedEventIndexes.push(index);
	});

	startDraggingTimelineItems({
		type: "master",
		startTime: selectedMasterTimes[0],
		masterStartTimes: [...selectedMasterTimes],
		eventIndexes: linkedEventIndexes
	}, mouseEvent);
}

//Объединение ключей в том же времени
function mergeOverlappingKeyframes(curve, targetTime, preferredKeys = []) {
	const eps = 0.001;
	const duplicates = curve.keys.filter(k => Math.abs(k.time - targetTime) < eps);

	if (duplicates.length > 1) {
		const preferredMatch = preferredKeys.find(preferredKey => {
			return duplicates.includes(preferredKey);
		});
		const survivor = preferredMatch || duplicates[0];
		const unique = curve.keys.filter(k => Math.abs(k.time - targetTime) >= eps || k === survivor);
		curve.keys = unique.sort((a, b) => a.time - b.time);
	}
}

// Инспектор событий, диалог добавления вызова и удаление событий вынесены в animator-events.js.

// Функция для получения выделенных ключевых кадров для редактирования
function getSelectedKeyframeEntries() { // Возвращает актуальные ссылки на выбранные ключевые кадры
	const entries = []; // массив найденных выделенных ключей

	selectedKeyframes.forEach(selection => {
		const curve = getCurveById(selection.trackId); // кривая для выделенного ключа
		const keyIndex = Number(selection.keyIndex); // индекс выделенного ключа
		const keyframe = curve?.keys?.[keyIndex]; // ссылка на ключевой кадр
		if (!curve || !keyframe) return;

		entries.push({
			trackId: selection.trackId,
			keyIndex,
			curve,
			keyframe
		});
	});

	return entries;
}


function rebuildSelectionAfterKeyframeMerge(movedSnapshots = []) {
	const movedSelection = [];
	const movedMasterTimes = new Set();

	movedSnapshots.forEach(snapshot => {
		const curve = getCurveById(snapshot.trackId);
		if (!curve?.keys?.length) return;

		const matchedKeyIndex = curve.keys.findIndex(key => {
			return Math.abs(key.time - snapshot.time) < 0.001 && Math.abs(key.value - snapshot.value) < 0.000001;
		});
		if (matchedKeyIndex === -1) return;

		movedSelection.push({
			trackId: snapshot.trackId,
			keyIndex: matchedKeyIndex
		});
		movedMasterTimes.add(snapTimeToFrame(curve.keys[matchedKeyIndex].time));
	});

	selectedKeyframes = movedSelection;
	selectedMasterTimes = Array.from(movedMasterTimes).sort((a, b) => a - b);
}

// Функция для пересчёта времени клипа при смене FPS.
function retimeClipForFpsChange(previousFps, nextFps) {
	const normalizedPreviousFps = Number(previousFps); // предыдущее FPS клипа
	const normalizedNextFps = Number(nextFps); // новое FPS клипа
	if (!Number.isFinite(normalizedPreviousFps) || normalizedPreviousFps <= 0) return;
	if (!Number.isFinite(normalizedNextFps) || normalizedNextFps <= 0) return;
	if (Math.abs(normalizedPreviousFps - normalizedNextFps) < 0.000001) return;

	const timeScale = normalizedPreviousFps / normalizedNextFps; // коэффициент пересчёта времени ключей и длины клипа
	const fullCurves = getFullAnimationCurves(); // полный набор кривых клипа
	fullCurves.forEach(curve => {
		if (!Array.isArray(curve?.keys)) return;
		curve.keys.forEach(key => {
			const keyTime = Number(key.time) || 0; // исходное время ключа
			key.time = keyTime * timeScale;
		});
		curve.keys.sort((a, b) => a.time - b.time);
	});

	if (Array.isArray(animationData?.events)) {
		animationData.events.forEach(event => {
			const eventTime = Number(event.time) || 0; // исходное время события
			event.time = eventTime * timeScale;
		});
		// Масштабирование времени не требует сортировки: сохраняем индексы инспектора.
	}
	const currentTime = Number(config.currentTime) || 0; // текущая позиция playhead до пересчёта
	config.currentTime = currentTime * timeScale;

	const clipDuration = Math.max(0, (Number(animationData?.length) || Number(config.duration) || 0) * timeScale); // новая длительность клипа
	config.duration = clipDuration;
	if (animationData) {
		animationData.length = clipDuration;
		animationData.frameRate = normalizedNextFps;
	}
	if (window.animationData) {
		window.animationData.frameRate = normalizedNextFps;
		window.animationData.length = clipDuration;
	}
	if (selectedEventIndexes.length > 0) showEventDetails(getSelectedEventsForInspector());
}

// Воспроизведение анимации
function togglePlayback() {
	if (config.playing && config.animationId) {
		cancelAnimationFrame(config.animationId);
		config.animationId = null;
	}

	config.playing = !config.playing;
	playBtn.textContent = config.playing ? "⏸" : "▶";

	if (config.playing) {
		const playbackStartTimestamp = performance.now(); // время старта текущего цикла воспроизведения
		const playbackStartFrame = timeToFrame(clampAndSnapTime(config.currentTime)); // стартовый кадр воспроизведения
		const clipFrameCount = Math.max(0, Math.round((Number(config.duration) || 0) * config.fps)); // общее количество кадров клипа

		const animate = (now) => {
			if (!config.playing) return;
			const elapsedSeconds = (now - playbackStartTimestamp) / 1000; // прошедшее реальное время воспроизведения
			const playbackSpeed = Number(config.playbackSpeed) > 0 ? Number(config.playbackSpeed) : 1; // текущий множитель скорости воспроизведения
			const elapsedFrames = elapsedSeconds * config.fps * playbackSpeed; // сколько кадров клипа прошло за это время
			if (clipFrameCount <= 0) {
				config.currentTime = 0;
			} else {
				const nextFrame = playbackStartFrame + elapsedFrames; // следующий кадр воспроизведения до зацикливания
				if (config.loopPlayback === false && nextFrame >= clipFrameCount) {
					config.currentTime = frameToTime(clipFrameCount); // остановка на последнем кадре клипа без зацикливания
					updatePlayhead();
					togglePlayback();
					return;
				}
				config.currentTime = frameToTime(nextFrame % clipFrameCount);
			}
			updatePlayhead();
			config.animationId = requestAnimationFrame(animate);
		};
		config.animationId = requestAnimationFrame(animate);
	} else {
		config.animationId = null;
	}
}

// Перемещение playhead
let isDraggingPlayhead = false; // Флаг перетаскивания указателя воспроизведения (playhead) — активен при перемещении playhead мышью
let playheadDragFreeMode = false; // Режим свободного перемещения playhead (без снапа к кадру), активируется через Shift

timelineHeaderEl.addEventListener("mousedown", e => {
	if (e.button !== 0) return; // Только ЛКМ
	blurActiveTextField(); // установка playhead мышью снимает фокус с полей инспектора: вставка пойдёт от playhead
	if (e.target.closest('.keyframe') || e.target.closest('.master-keyframe')) return;
	isDraggingPlayhead = true;
	playheadDragFreeMode = e.shiftKey === true;
	updatePlayheadFromMouse(e, { smooth: playheadDragFreeMode });
	if (config.playing) togglePlayback();
});

window.addEventListener("mousemove", e => {
	if (isDraggingPlayhead) {
		updatePlayheadFromMouse(e, { smooth: playheadDragFreeMode });
	}
});

window.addEventListener("mouseup", () => {
	if (isDraggingPlayhead) {
		isDraggingPlayhead = false;
		playheadDragFreeMode = false;
	}
});

function updatePlayheadFromMouse(e, options = {}) {
	const rect = timelineHeaderEl.getBoundingClientRect();
	const x = e.clientX - rect.left;
	const time = pxToTime(x);
	// Ручная установка позиции не меняет длительность клипа и может выходить за его конец.
	const timelineTime = Math.max(0, time);
	const smooth = options.smooth === true;
	config.currentTime = smooth ? timelineTime : snapTimeToFrame(timelineTime);
	updatePlayhead();
}

// Zoom и панорамирование
let isPanning = false; // Флаг активного панорамирования — true во время перемещения таймлайна средней кнопкой мыши
let panStartX = 0; // Начальная X-координата курсора при начале панорамирования — используется для вычисления смещения
let panStartY = 0; // Начальная Y-координата курсора при начале панорамирования — используется для вычисления вертикального смещения
let panStartOffset = 0; // Начальное смещение (offsetSeconds) при начале панорамирования — базовое значение для расчёта нового offset
let panStartScrollTop = 0; // Начальная вертикальная прокрутка дорожек при начале панорамирования — базовое значение для расчёта нового scrollTop

timelinePanel.addEventListener("mousedown", e => {
	if (isPanning || isDraggingPlayhead || isSelecting) return;
	if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
		isPanning = true;
		panStartX = e.clientX;
		panStartY = e.clientY;
		panStartOffset = config.offsetSeconds;
		panStartScrollTop = tracksContainerEl.scrollTop;
		timelinePanel.style.cursor = "grabbing";
		e.preventDefault();
	}
});

window.addEventListener("mousemove", e => {
	if (isPanning) {
		const deltaX = e.clientX - panStartX;
		const deltaY = e.clientY - panStartY; // вертикальное смещение курсора от точки начала панорамирования
		const deltaSeconds = -deltaX / config.scale;
		config.offsetSeconds = panStartOffset + deltaSeconds;
		if (config.offsetSeconds < 0) config.offsetSeconds = 0;
		// Вертикальное панорамирование: прокручиваем дорожки, список свойств синхронизируется через syncVerticalScroll
		tracksContainerEl.scrollTop = panStartScrollTop - deltaY;
		updateRulers();
		renderTracks();
		updatePlayhead();
	}
});

window.addEventListener("mouseup", () => {
	if (isPanning) {
		isPanning = false;
		timelinePanel.style.cursor = "";
	}
});
timelinePanel.addEventListener("wheel", e => {
	e.preventDefault();

	if (e.shiftKey) {
		// Горизонтальная прокрутка (панорамирование)
		const deltaSeconds = -e.deltaY / config.scale;
		config.offsetSeconds += deltaSeconds;
		if (config.offsetSeconds < 0) config.offsetSeconds = 0;
		updateRulers();
		renderTracks();
		updatePlayhead();
	} else {
		// Zoom с якорем под курсором: кадр под мышью остаётся примерно на месте
		const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1; // множитель масштаба: колесо вниз — отдаление, вверх — приближение
		const mouseX = e.clientX - timelineHeaderEl.getBoundingClientRect().left; // X курсора относительно начала шкалы (система координат timeToPx)
		const timeAtMouse = pxToTime(mouseX); // время анимации под курсором до изменения масштаба

		config.scale *= zoomFactor;
		config.scale = Math.min(10000, Math.max(5, config.scale));

		// Подбираем offset так, чтобы timeAtMouse после зума снова отображался в точку mouseX
		config.offsetSeconds = timeAtMouse - mouseX / config.scale;
		if (config.offsetSeconds < 0) config.offsetSeconds = 0;

		updateRulers();
		renderTracks();
		updatePlayhead();
	}
});

// Прокрутка таймлайна горизонтальным scrollbar: смещаем видимую область и перерисовываем
if (timelineHScrollEl) {
	timelineHScrollEl.addEventListener("scroll", () => {
		const newOffset = Math.max(0, timelineHScrollEl.scrollLeft / config.scale); // смещение таймлайна из позиции бегунка
		const expectedScrollLeft = Math.max(0, config.offsetSeconds * config.scale); // позиция бегунка для текущего смещения (с учётом clamp в 0)
		// Игнорируем "эхо" от программной установки scrollLeft в updateTimelineScrollbar
		if (Math.abs(timelineHScrollEl.scrollLeft - expectedScrollLeft) <= 1) return;
		config.offsetSeconds = newOffset;
		updateRulers();
		renderTracks();
		updatePlayhead();
	});
	window.addEventListener("resize", updateTimelineScrollbar);
	// Полоса фиксирована у низа окна: при вертикальной прокрутке страницы её координаты нужно обновлять.
	// События от самой полосы игнорируем, иначе capture-обработчик сбросил бы scrollLeft до ввода нового offset.
	window.addEventListener("scroll", (event) => {
		if (event.target === timelineHScrollEl) return;
		updateTimelineScrollbar();
	}, { passive: true, capture: true });
}

// Синхронная вертикальная прокрутка списка свойств и дорожек ключевых кадров (как в Unity Animation Window):
// строки обоих контейнеров одинаковой высоты (30px), поэтому scrollTop копируется напрямую.
// Проверка неравенства значений гасит "эхо" встречного scroll-события и предотвращает зацикливание.
function syncVerticalScroll(sourceEl, targetEl) {
	if (!sourceEl || !targetEl) return;
	sourceEl.addEventListener("scroll", () => {
		if (Math.abs(targetEl.scrollTop - sourceEl.scrollTop) > 0.5) {
			targetEl.scrollTop = sourceEl.scrollTop;
		}
	}, { passive: true });
}
syncVerticalScroll(propertyListEl, tracksContainerEl);
syncVerticalScroll(tracksContainerEl, propertyListEl);

// Обработка FPS
fpsInput.addEventListener("change", () => {
	const previousFps = getTimelineFrameRate(); // FPS клипа до изменения
	const newFps = Math.max(1, Math.min(120, parseInt(fpsInput.value, 10) || 30)); // новое FPS из поля ввода
	config.fps = newFps;
	retimeClipForFpsChange(previousFps, newFps);
	fpsInput.value = newFps;
	updateGlobalAnimationCurveReferences();
	refreshTimelineAfterKeyframeChange({
		preserveSelection: true,
		restoreScene: true,
		hideInspector: false
	});
	recordHistory(tr("Смена FPS"));
});

function isEditingTextField(target) {
	if (!target) return false;
	const tagName = target.tagName;
	return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || target.isContentEditable;
}

window.addEventListener("keydown", e => {
	if (e.key !== "Delete") return;
	if (curveEditorModal?.classList.contains("visible") && selectedCurveKeyIndexes.length > 0) {
		e.preventDefault();
		selectedCurveKeyIndexes.sort((leftIndex, rightIndex) => rightIndex - leftIndex).forEach(keyIndex => editedAnimationCurve.keys.splice(keyIndex, 1));
		selectedCurveKeyIndex = -1;
		selectedCurveKeyIndexes = [];
		commitCurveEditorChange();
		return;
	}
	if (isEditingTextField(e.target)) return;

	if (selectedEventIndexes.length > 0) {
		e.preventDefault();
		deleteSelectedEvents();
		return;
	}

	if (selectedKeyframes.length === 0 && selectedMasterTimes.length === 0) return;

	e.preventDefault();
	deleteSelectedKeyframes();
});

// Останавливает воспроизведение перед ручной навигацией playhead по кадрам и ключам.
function stopPlaybackForNavigation() {
	if (config.playing) togglePlayback();
}

// Перемещает playhead на заданное количество кадров (отрицательное значение — назад).
function stepPlayheadFrames(frameDelta) {
	stopPlaybackForNavigation();
	const currentFrame = Math.round(timeToFrame(config.currentTime)); // текущий кадр playhead
	const nextFrame = Math.max(0, currentFrame + frameDelta); // целевой кадр без ухода в отрицательное время
	config.currentTime = frameToTime(nextFrame);
	updatePlayhead();
}

// Собирает уникальные времена ключевых кадров всех кривых клипа, отсортированные по возрастанию.
function getSortedKeyframeTimes() {
	const times = new Set(); // уникальные времена ключей без дубликатов
	getFullAnimationCurves().forEach(curve => {
		if (!Array.isArray(curve?.keys)) return;
		curve.keys.forEach(key => {
			const keyTime = Number(key.time); // время ключевого кадра
			if (Number.isFinite(keyTime)) times.add(keyTime);
		});
	});
	return [...times].sort((a, b) => a - b);
}

// Перемещает playhead к ближайшему ключевому кадру в заданном направлении (1 — вперёд, -1 — назад).
function gotoAdjacentKeyframe(direction) {
	stopPlaybackForNavigation();
	const keyTimes = getSortedKeyframeTimes(); // отсортированные времена всех ключей клипа
	if (keyTimes.length === 0) return;
	const epsilon = 1e-6; // допуск сравнения времён, чтобы ключ на текущей позиции не выбирался повторно
	const currentTime = Number(config.currentTime) || 0; // текущая позиция playhead в секундах
	let targetTime = null; // время целевого ключа, null если дальше ключей нет
	if (direction > 0) {
		targetTime = keyTimes.find(time => time > currentTime + epsilon) ?? null;
	} else {
		for (let index = keyTimes.length - 1; index >= 0; index--) {
			if (keyTimes[index] < currentTime - epsilon) {
				targetTime = keyTimes[index];
				break;
			}
		}
	}
	if (targetTime === null) return;
	config.currentTime = targetTime;
	updatePlayhead();
}

// Кнопка воспроизведения
playBtn.addEventListener("click", togglePlayback);

// Кнопки покадровой и поключевой навигации
prevKeyframeBtn?.addEventListener("click", () => gotoAdjacentKeyframe(-1));
nextKeyframeBtn?.addEventListener("click", () => gotoAdjacentKeyframe(1));
prevFrameBtn?.addEventListener("click", () => stepPlayheadFrames(-1));
nextFrameBtn?.addEventListener("click", () => stepPlayheadFrames(1));

const EVENT_KEY_TIME_EPSILON = 0.002; // Максимальная дистанция в секундах, на которой время события притягивается к ближайшему ключу кривой.

// Привязывает время событий к ближайшим ключам кривых, чтобы в Unity событие и ключ имели одинаковый time.
// Для каждого события ищется ключ любой кривой на дистанции не больше maxDistance, и время события заменяется временем этого ключа.
// Возвращает количество событий, у которых время было изменено.
function alignEventTimesToCurveKeys(exportData, maxDistance = EVENT_KEY_TIME_EPSILON) {
	if (!Array.isArray(exportData?.events) || !Array.isArray(exportData?.curves)) return 0;
	const keyTimes = new Set(); // Уникальные времена ключей всех кривых.
	exportData.curves.forEach(curve => {
		(curve?.keys || []).forEach(key => {
			const keyTime = Number(key?.time); // Время ключа кривой.
			if (Number.isFinite(keyTime)) keyTimes.add(keyTime);
		});
	});
	const sortedKeyTimes = Array.from(keyTimes).sort((a, b) => a - b); // Отсортированные времена ключей для поиска ближайшего значения.
	if (sortedKeyTimes.length === 0) return 0;
	let changedCount = 0; // Количество событий с изменённым временем.
	exportData.events.forEach(event => {
		const eventTime = Number(event?.time); // Исходное время события.
		if (!Number.isFinite(eventTime)) return;
		let nearestTime = null; // Ближайшее время ключа в пределах допустимой дистанции.
		let nearestDistance = maxDistance; // Лучшая найденная дистанция до ключа.
		for (const keyTime of sortedKeyTimes) {
			if (keyTime < eventTime - maxDistance) continue;
			if (keyTime > eventTime + maxDistance) break;
			const distance = Math.abs(keyTime - eventTime); // Дистанция между событием и ключом.
			if (distance <= nearestDistance) {
				nearestDistance = distance;
				nearestTime = keyTime;
			}
		}
		if (nearestTime === null || nearestTime === eventTime) return;
		console.log(`Событие "${event.functionName}": время ${eventTime} → ${nearestTime} (ключ кривой)`);
		event.time = nearestTime;
		changedCount++;
	});
	return changedCount;
}

// Собирает данные клипа для экспорта: общая логика для сохранения в файл и в редактор оружия
function buildAnimationExportData() {
	if (!animationData) {
		alert(tr("Нет данных для сохранения!"));
		return null;
	}

	// Поиск меняет только видимый список кривых, поэтому перед экспортом возвращаем полный набор.
	syncFilteredCurvesBackToSource();
	updateGlobalAnimationCurveReferences();
	const curvesForExport = getFullAnimationCurves(); // Полный набор кривых, независимый от значения поля #timeline-search.

	// Копируем данные через toJSON AnimationCurve, чтобы сохранить только JSON-совместимые поля.
	let exportData = JSON.parse(JSON.stringify({ ...animationData, curves: curvesForExport }));
	const ignoredPropertyNames = new Set(propertyNameIgnoreFilter); // Набор игнорируемых имён свойств для фильтрации при сохранении

	// Очищаем browser-специфичные свойства
	delete exportData.__metadata__;

	if (Array.isArray(exportData.curves)) {
		exportData.curves = exportData.curves.filter(curve => !ignoredPropertyNames.has(curve?.propertyName));
	}

	if (animationLoadedFromWeaponEditor) {
		// Клип из редактора оружия: объекты будут созданы в игре, сохраняем только кривые для них.
		delete exportData.newObjects;
	} else {
		const sceneObjects = window.scene?.getAllObjects?.() || []; // Актуальные объекты из сцены рендерера.
		const configuredObjectNames = Array.isArray(saveSceneObjects) ? saveSceneObjects : []; // Имена объектов из конфигурации, обязательных для экспорта.
		const objectNamesToExport = new Set([...createdSceneObjectNames, ...configuredObjectNames]); // Объединённый набор имён новых и настроенных объектов.
		exportData.newObjects = sceneObjects
			.filter(sceneObject => objectNamesToExport.has(sceneObject.name))
			.map(sceneObject => ({
				name: sceneObject.name,
				parent: sceneObject.parent || "",
				localPosition: {
					x: sceneObject.localPosition?.x ?? 0,
					y: sceneObject.localPosition?.y ?? 0
				},
				localAngle: sceneObject.localAngle ?? 0,
				sortingOrder: sceneObject.sortingOrder ?? 0,
				pixelPerUnit: sceneObject.pixelPerUnit ?? 100,
				pivotPoint: {
					x: sceneObject.pivotPoint?.x ?? 0.5,
					y: sceneObject.pivotPoint?.y ?? 0.5
				},
				texture: sceneObject.texture || "",
				enabled: sceneObject.enabled !== false,
				isActive: sceneObject.isActive !== false,
				canChangePivot: sceneObject.canChangePivot !== false,
				canChangeLocalAngle: sceneObject.canChangeLocalAngle !== false,
				canMove: sceneObject.canMove !== false
			}));
	}

	const { events, newObjects, ...exportDataWithoutEvents } = exportData; // Данные экспорта без полей, которые требуется расположить рядом.
	exportData = {
		...exportDataWithoutEvents,
		events: Array.isArray(events) ? events : [],
		...(newObjects !== undefined ? { newObjects } : {})
	};
	alignEventTimesToCurveKeys(exportData); // Время события должно совпадать со временем ключа кривой, иначе Unity не найдёт ключ в кадре события
	onSaveFile(exportData);
	return exportData;
}

//Сохранение JSON в файл
function saveAnimationJson(filename) {
	const exportData = buildAnimationExportData(); // Данные клипа, подготовленные к экспорту
	if (!exportData) return;
	const jsonString = JSON.stringify(exportData, null, 2);

	// Создаём Blob и ссылку для скачивания
	const blob = new Blob([jsonString], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename || "animation_export.json";
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);

	console.log("Animation saved:", filename || "animation_export.json");
}

// Добавляет в сцену объекты из JSON или обновляет существующие с тем же именем и родителем.
// resetList = true: объекты только создаются на сцене, но не добавляются в createdSceneObjectNames и не экспортируются в JSON.
function applyNewObjectsToScene(newObjects, resetList = false) {
	const scene = window.scene; // Экземпляр сцены рендерера.
	const SceneObject = window.SceneObject; // Конструктор объекта сцены.

	if (!scene || !SceneObject || !Array.isArray(newObjects)) return;

	newObjects.forEach(objectData => {
		const name = typeof objectData?.name === "string" ? objectData.name.trim() : ""; // Нормализованное имя объекта из JSON.
		const hasParent = typeof objectData?.parent === "string"; // Указан ли родитель в JSON.
		const parent = hasParent ? objectData.parent : ""; // Имя родителя объекта из JSON.
		if (!name) return;

		const allObjects = scene.getAllObjects(); // Все объекты сцены.
		// С родителем: ищем по имени и родителю; без родителя: только по имени.
		let sceneObject = hasParent
			? allObjects.find(item => item.name === name && item.parent === parent)
			: allObjects.find(item => item.name === name); // Существующий объект сцены.
		if (!sceneObject) {
			sceneObject = new SceneObject(name, parent); // Новый объект сцены.
			scene.addObject(sceneObject);
		}

		if (objectData.localPosition) {
			sceneObject.localPosition = {
				x: objectData.localPosition.x ?? sceneObject.localPosition?.x ?? 0,
				y: objectData.localPosition.y ?? sceneObject.localPosition?.y ?? 0
			};
		}
		sceneObject.localAngle = objectData.localAngle ?? sceneObject.localAngle;
		sceneObject.sortingOrder = objectData.sortingOrder ?? sceneObject.sortingOrder;
		sceneObject.pixelPerUnit = objectData.pixelPerUnit ?? sceneObject.pixelPerUnit;
		if (objectData.pivotPoint) {
			sceneObject.pivotPoint = {
				x: objectData.pivotPoint?.x ?? 0.5,
				y: objectData.pivotPoint?.y ?? 0.5
			};
		}
		sceneObject.texture = objectData.texture || sceneObject.texture;
		if (typeof objectData.enabled === "boolean") sceneObject.enabled = objectData.enabled;
		if (typeof objectData.isActive === "boolean") sceneObject.isActive = objectData.isActive;
		// Старые файлы без этих полей сохраняют текущие разрешения или значения конструктора.
		for (const propertyName of ["canChangePivot", "canChangeLocalAngle", "canMove"]) {
			if (Object.prototype.hasOwnProperty.call(objectData, propertyName) && typeof objectData[propertyName] === "boolean") {
				sceneObject[propertyName] = objectData[propertyName];
			}
		}
		if (!resetList) {
			createdSceneObjectNames.add(name);
		}
	});

	window.updateImageCache?.();
	window.refreshHierarchy?.();
	window.renderScene?.();
}

//Загрузка JSON файла
// fromWeaponEditor = true: клип передан из редактора оружия через localStorage, при сохранении newObjects не экспортируется.
function loadAnimationJson(file, fromWeaponEditor = false) {
	const reader = new FileReader(); // Читатель файла JSON анимации
	reader.onload = function (e) {
		try {
			animationLoadedFromWeaponEditor = fromWeaponEditor === true; // Запоминаем источник клипа для поведения при сохранении.
			const parsedAnimationData = JSON.parse(e.target.result); // Распарсенные данные анимации из JSON
			onLoadFile(parsedAnimationData);
			const animationDataWithoutSprites = Object.fromEntries(Object.entries(parsedAnimationData).filter(([propertyName]) => propertyName !== "sprites")); // Данные JSON без устаревшего массива sprites.
			const ignoredPropertyNames = new Set(propertyNameIgnoreFilter); // Набор игнорируемых имён свойств для фильтрации при загрузке
			const filteredCurves = Array.isArray(parsedAnimationData?.curves)
				? parsedAnimationData.curves.filter(curve => !ignoredPropertyNames.has(curve?.propertyName))
				: [];
			const animationCurves = filteredCurves.map(curve => new AnimationCurve(curve)); // Объекты кривых, созданные из JSON curves.
			animationData = {
				...animationDataWithoutSprites,
				curves: animationCurves,
				events: Array.isArray(parsedAnimationData?.events) ? parsedAnimationData.events : [],
				newObjects: Array.isArray(parsedAnimationData?.newObjects) ? parsedAnimationData.newObjects : []
			};
			sourceAnimationCurves = animationCurves; // Постоянные ссылки на объекты AnimationCurve полного клипа.
			filteredAnimationCurves = sourceAnimationCurves; // Отображаемый список сохраняет методы Evaluate кривых.
			currentTimelineSearchText = "";
			initializeFromJson();
			console.log("Animation loaded:", animationData);
		} catch (err) {
			console.error("Error parsing JSON:", err);
			alert(tr("Ошибка при загрузке JSON файла: ") + err.message);
		}
	};
	reader.onerror = function () {
		alert(tr("Ошибка чтения файла"));
	};
	reader.readAsText(file);
}

//Инициализация из JSON
function initializeFromJson() {
	selectedKeyframes = [];
	selectedMasterTimes = [];
	selectedEventIndexes = [];
	selectedEventFunctionName = null;
	timelineSearchByMode.properties = "";
	timelineSearchByMode.events = "";
	currentTimelineSearchText = "";
	eventInspectorPanelEl.style.display = "none";
	animationData.curves = Array.isArray(animationData.curves) ? animationData.curves : [];
	animationData.events = Array.isArray(animationData.events) ? animationData.events : [];
	animationData.newObjects = Array.isArray(animationData.newObjects) ? animationData.newObjects : [];
	// Однократная сортировка events при загрузке: выделение и буфер обмена ещё пусты,
	// поэтому перестановка индексов безопасна. Порядок: индекс в eventFunctionsMetaData, затем время.
	animationData.events.sort((a, b) => {
		const orderCompare = getEventFunctionOrderIndex(a.functionName) - getEventFunctionOrderIndex(b.functionName); // сравнение позиций функций в eventFunctionsMetaData
		return orderCompare !== 0 ? orderCompare : (Number(a.time) || 0) - (Number(b.time) || 0);
	});
	sourceAnimationCurves = Array.isArray(sourceAnimationCurves) && sourceAnimationCurves.length > 0
		? sourceAnimationCurves
		: animationData.curves.map(curve => curve instanceof AnimationCurve ? curve : new AnimationCurve(curve));
	animationData.curves = sourceAnimationCurves; // Данные таймлайна всегда используют экземпляры AnimationCurve.
	filteredAnimationCurves = animationData.curves;
	config.fps = animationData.frameRate || 30;
	config.duration = animationData.length || 10;
	config.offsetSeconds = 0;
	config.currentTime = 0;
	displaySeconds = config.duration + 1;

	// Обновляем глобальные ссылки
	window.animationData = animationData;
	window.config = config;
	updateGlobalAnimationCurveReferences();

	createdSceneObjectNames = new Set();
	applyNewObjectsToScene(animationData.newObjects, animationLoadedFromWeaponEditor);

	applyTimelineSearchFilter(currentTimelineSearchText);
	renderEventsTrack();
	updateRulers();
	updatePlayhead();

	// Новый клип начинает собственную историю правок.
	historyUndoStack = [];
	historyRedoStack = [];
	recordHistory(tr("Загрузка клипа"));

	console.log('[Animator] Animation loaded:', {
		clipName: animationData.clipName,
		curvesCount: animationData.curves?.length || 0,
		eventsCount: animationData.events?.length || 0,
		newObjectsCount: animationData.newObjects?.length || 0,
		duration: config.duration
	});
}

// Загрузка файла по клику на кнопку в HTML
const loadJsonBtn = document.getElementById("load-json-btn"); // Кнопка загрузки JSON-файла анимации
const saveJsonBtn = document.getElementById("save-json-btn"); // Кнопка сохранения отредактированной анимации в JSON-файл
const fileInput = document.getElementById("json-file-input"); // Скрытый input элемент для выбора файла анимации

if (loadJsonBtn && fileInput) {
	loadJsonBtn.addEventListener("click", () => fileInput.click());
}

// Обработчик выбора файла не зависит от кнопки: файл может открываться и через меню "Файл".
if (fileInput) {
	fileInput.addEventListener("change", e => {
		const file = e.target.files[0];
		if (file) {
			loadAnimationJson(file);
		}
	});
}

const animationEditorClipStorageKey = "animationEditorClip"; // Ключ localStorage для передачи клипа обратно в редактор оружия (должен совпадать с config.js редактора оружия)
let saveOptionsMenuEl = null; // Контейнер меню выбора способа сохранения клипа

// Сохраняет клип в localStorage, чтобы редактор оружия забрал его при открытии вкладки
function saveAnimationToWeaponEditor() {
	const exportData = buildAnimationExportData(); // Данные клипа, подготовленные к экспорту
	if (!exportData) return;
	try {
		localStorage.setItem(animationEditorClipStorageKey, JSON.stringify(exportData));
	} catch (err) {
		console.error("Ошибка сохранения клипа в localStorage:", err);
		alert(tr("Не удалось сохранить клип для редактора оружия: ") + err.message);
		return;
	}
	window.showEditorToast?.(tr("Клип сохранён. Откройте вкладку редактора оружия, чтобы применить его."));
}

// Возвращает список опций сохранения клипа: подпись и действие (используется меню сохранения и меню "Файл")
function getSaveOptions() {
	return [ // Пункты меню: подпись и действие
		{ label: tr("Сохранить в оружие"), action: saveAnimationToWeaponEditor },
		{ label: tr("Сохранить в файлы..."), action: () => saveAnimationJson((animationData.clipName || "animation") + "_edited.json") }
	];
}

// Создаёт (при первом вызове) меню с опциями сохранения клипа
function getSaveOptionsMenu() {
	if (saveOptionsMenuEl) return saveOptionsMenuEl;
	saveOptionsMenuEl = document.createElement("div"); // Контейнер меню опций сохранения
	saveOptionsMenuEl.className = "timeline-context-menu";
	saveOptionsMenuEl.style.display = "none";
	const options = getSaveOptions(); // Пункты меню сохранения из общего списка опций
	options.forEach(option => {
		const button = document.createElement("button"); // Кнопка пункта меню сохранения
		button.type = "button";
		button.textContent = option.label;
		button.addEventListener("click", () => {
			hideSaveOptionsMenu();
			option.action();
		});
		saveOptionsMenuEl.appendChild(button);
	});
	document.body.appendChild(saveOptionsMenuEl);
	return saveOptionsMenuEl;
}

// Скрывает меню выбора способа сохранения
function hideSaveOptionsMenu() {
	if (saveOptionsMenuEl) saveOptionsMenuEl.style.display = "none";
}

// Показывает меню выбора способа сохранения под кнопкой Save
function showSaveOptionsMenu() {
	const menu = getSaveOptionsMenu(); // Контейнер меню опций сохранения
	const rect = saveJsonBtn.getBoundingClientRect(); // Позиция кнопки Save для размещения меню
	menu.style.display = "block";
	const menuRect = menu.getBoundingClientRect(); // Размеры меню для ограничения по краям экрана
	menu.style.left = `${Math.min(rect.left, window.innerWidth - menuRect.width - 8)}px`;
	menu.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - menuRect.height - 8)}px`;
}

// Сохранение по клику на кнопку: показать список опций сохранения
if (saveJsonBtn) {
	saveJsonBtn.addEventListener("click", () => {
		if (!animationData) {
			alert(tr("Нет данных для сохранения! Сначала загрузите JSON файл."));
			return;
		}
		if (saveOptionsMenuEl && saveOptionsMenuEl.style.display !== "none") {
			hideSaveOptionsMenu(); // Повторный клик по кнопке закрывает меню
			return;
		}
		showSaveOptionsMenu();
	});
	// Клик вне меню закрывает его
	document.addEventListener("click", e => {
		if (!saveOptionsMenuEl || saveOptionsMenuEl.style.display === "none") return;
		if (saveOptionsMenuEl.contains(e.target) || saveJsonBtn.contains(e.target)) return;
		hideSaveOptionsMenu();
	});
	document.addEventListener("keydown", e => {
		if (e.key === "Escape") hideSaveOptionsMenu();
	});
}

toggleEventsModeBtn?.addEventListener("click", () => setTimelineEventsMode(!timelineEventsMode));

toggleSelectionFilterBtn?.addEventListener("click", () => setTimelineSelectionFilter(!timelineSelectionFilterEnabled));

// При смене выбора объектов обновляем подсветку списка свойств и сам список, если включён фильтр по выбору.
window.addEventListener("scene-selection-changed", () => {
	updateSceneSelectionPropertyHighlight();
	updateSceneSelectionKeyframeHighlight();
	if (timelineSelectionFilterEnabled && !timelineEventsMode) applyTimelineSearchFilter(currentTimelineSearchText);
});

if (timelineSearchInput) {
	timelineSearchInput.addEventListener("input", e => {
		applyTimelineSearchFilter(e.target.value || "");
	});
}

// Инициализация (пустое состояние)
applyTimelineSearchFilter("");

window.addEventListener("resize", () => {
	renderTracks();
	updatePlayhead();
});



function showSelect(idElement) {
	document.getElementById(idElement).showPicker(); //Вызывает нативное окно выбора (поддерживается современными браузерами)
}

// Открывает панель добавления объекта и обновляет список доступных родителей.
function addNewObject() {
	const panel = document.getElementById("add-object-panel"); // Панель добавления объекта.
	const parentSelect = document.getElementById("new-object-parent"); // Список родительских объектов.
	const nameInput = document.getElementById("new-object-name"); // Поле имени создаваемого объекта.
	const sceneObjects = window.scene?.getAllObjects?.() || []; // Текущие объекты сцены.

	if (!panel || !parentSelect || !nameInput) return;

	parentSelect.innerHTML = "";
	const rootOption = document.createElement("option"); // Пункт для создания корневого объекта.
	rootOption.value = "";
	rootOption.textContent = tr("Без родителя");
	parentSelect.appendChild(rootOption);

	sceneObjects.forEach(sceneObject => {
		const option = document.createElement("option"); // Пункт выбора объекта в качестве родителя.
		option.value = sceneObject.name;
		option.textContent = sceneObject.name;
		parentSelect.appendChild(option);
	});

	nameInput.value = "";
	panel.style.display = "block";
	nameInput.focus();
}

// Скрывает панель добавления объекта и очищает введённое имя.
function closeAddNewObjectPanel() {
	const panel = document.getElementById("add-object-panel"); // Панель добавления объекта.
	const nameInput = document.getElementById("new-object-name"); // Поле имени создаваемого объекта.

	if (panel) panel.style.display = "none";
	if (nameInput) nameInput.value = "";
}

// Создаёт объект сцены с выбранным родителем и обновляет её отображение.
function createNewObject() {
	const parentSelect = document.getElementById("new-object-parent"); // Список родительских объектов.
	const nameInput = document.getElementById("new-object-name"); // Поле имени создаваемого объекта.
	const objectName = nameInput?.value.trim(); // Нормализованное имя нового объекта.
	const parentName = parentSelect?.value || ""; // Имя выбранного родителя.
	const scene = window.scene; // Экземпляр сцены рендерера.

	if (!scene || !window.SceneObject || !objectName) {
		alert(tr("Укажите имя нового объекта."));
		return;
	}

	if (scene.getObject(objectName)) {
		alert(tr("Объект с таким именем уже существует."));
		return;
	}

	const newObject = new window.SceneObject(objectName, parentName); // Новый объект сцены со стандартными свойствами.
	if (!scene.addObject(newObject)) return;
	createdSceneObjectNames.add(newObject.name);

	window.updateImageCache?.();
	window.refreshHierarchy?.();
	window.selectObject?.(newObject);
	window.renderScene?.();
	closeAddNewObjectPanel();
}

window.addNewObject = addNewObject;
window.closeAddNewObjectPanel = closeAddNewObjectPanel;
window.createNewObject = createNewObject;

// Canvas-редактор AnimationCurve вынесен в animator-curve-editor.js.

// Обработчики диалога добавления свойства (использует addPropertyModal из ядра).
document.getElementById("add-property-cancel")?.addEventListener("click", closeAddPropertyModal);
document.getElementById("add-property-form")?.addEventListener("submit", event => {
	event.preventDefault();
	createNewProperty();
});
addPropertyModal?.addEventListener("mousedown", event => { if (event.target === addPropertyModal) closeAddPropertyModal(); });
window.addEventListener("keydown", event => {
	if (event.key !== "Escape") return;
	if (curveEditorModal?.classList.contains("visible")) closeCurveEditor();
	if (addPropertyModal?.classList.contains("visible")) closeAddPropertyModal();
});

// Расширенные инструменты (буфер обмена, история, горячие клавиши, контекстное меню,
// навигация по ключам, зеркалирование, управление плеером) вынесены в animator-tools.js.