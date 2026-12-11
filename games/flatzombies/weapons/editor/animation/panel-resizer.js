// panel-resizer.js — перетаскиваемые полоски-разделители панелей редактора.
// Меняет размеры #scene-panel, .objectList, #sceneObjectInspector (через .scene-info) и .properties-panel,
// сохраняет размеры в localStorage как доли от окна/контейнера и восстанавливает их при загрузке.

(function () {
	const STORAGE_KEY = 'editorPanelSizes'; // ключ localStorage с размерами панелей
	const root = document.documentElement; // элемент, на котором живут CSS-переменные размеров
	const sceneInfoEl = document.querySelector('.scene-info'); // контейнер списка объектов и инспектора
	const sceneCanvasEl = document.getElementById('scene'); // канвас предпросмотра сцены
	const objectListEl = document.querySelector('.objectList'); // список объектов сцены
	const scenePanelEl = document.getElementById('scene-panel'); // панель предпросмотра сцены
	const propertiesPanelEl = document.querySelector('.properties-panel'); // список анимируемых свойств таймлайна

	let sizes = loadSizes(); // размеры панелей в долях (0..1) от базового размера окна/контейнера
	let syncScheduled = false; // флаг отложенной синхронизации канваса и таймлайна через rAF

	// Читает сохранённые размеры панелей из localStorage (пустой объект, если данных нет или они повреждены).
	function loadSizes() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY); // строка JSON с размерами
			const parsed = raw ? JSON.parse(raw) : {}; // разобранные размеры
			return (parsed && typeof parsed === 'object') ? parsed : {};
		} catch (e) {
			return {};
		}
	}

	// Записывает текущие размеры панелей в localStorage.
	function saveSizes() {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(sizes));
		} catch (e) {
			// localStorage недоступен — размеры просто не сохраняются
		}
	}

	// Описания разделителей: какой элемент тянем, какую CSS-переменную меняем и от чего считаем долю.
	const resizers = [
		{
			id: 'resizer-scene',
			key: 'sceneWidth',
			axis: 'x',
			cssVar: '--scene-width',
			getTarget: () => scenePanelEl,
			getBase: () => window.innerWidth,
			min: 150,
			getMax: () => window.innerWidth - 260
		},
		{
			id: 'resizer-object-list',
			key: 'objectListWidth',
			axis: 'x',
			cssVar: '--object-list-width',
			getTarget: () => objectListEl,
			getBase: () => sceneInfoEl ? sceneInfoEl.clientWidth : window.innerWidth,
			min: 100,
			getMax: () => (sceneInfoEl ? sceneInfoEl.clientWidth : window.innerWidth) - 160
		},
		{
			id: 'resizer-scene-height',
			key: 'sceneHeight',
			axis: 'y',
			cssVar: '--scene-height',
			getTarget: () => sceneInfoEl,
			getBase: () => window.innerHeight,
			min: 120,
			getMax: () => window.innerHeight - 150
		},
		{
			id: 'resizer-properties',
			key: 'propertiesWidth',
			axis: 'x',
			cssVar: '--properties-width',
			getTarget: () => propertiesPanelEl,
			getBase: () => window.innerWidth,
			min: 120,
			getMax: () => window.innerWidth - 260
		}
	];

	// Применяет размер панели в пикселях через CSS-переменную и планирует синхронизацию зависимых элементов.
	function applySizePx(def, px) {
		root.style.setProperty(def.cssVar, Math.round(px) + 'px');
		scheduleSync();
	}

	// Восстанавливает все сохранённые размеры (доли пересчитываются в пиксели под текущее окно).
	// Синхронизация запускается только при реальном изменении значений, иначе событие resize
	// из scheduleSync() зациклило бы пересчёт через requestAnimationFrame.
	function applySavedSizes() {
		let changed = false; // признак того, что хотя бы одна CSS-переменная изменилась
		resizers.forEach(def => {
			const fraction = sizes[def.key]; // сохранённая доля размера
			if (typeof fraction !== 'number' || !(fraction > 0)) return;
			const px = Math.min(def.getMax(), Math.max(def.min, fraction * def.getBase())); // размер в пикселях с ограничениями
			const value = Math.round(px) + 'px'; // строковое значение CSS-переменной
			if (root.style.getPropertyValue(def.cssVar) !== value) {
				root.style.setProperty(def.cssVar, value);
				changed = true;
			}
		});
		if (changed) scheduleSync();
	}

	// Отложенная синхронизация: подгоняет разрешение канваса под его CSS-размер, перерисовывает сцену
	// и уведомляет таймлайн событием resize (renderTracks/updatePlayhead/updateTimelineScrollbar слушают его).
	function scheduleSync() {
		if (syncScheduled) return;
		syncScheduled = true;
		requestAnimationFrame(() => {
			syncScheduled = false;
			if (sceneCanvasEl) {
				const w = Math.max(1, Math.round(sceneCanvasEl.clientWidth)); // отображаемая ширина канваса
				const h = Math.max(1, Math.round(sceneCanvasEl.clientHeight)); // отображаемая высота канваса
				if (sceneCanvasEl.width !== w) sceneCanvasEl.width = w;
				if (sceneCanvasEl.height !== h) sceneCanvasEl.height = h;
			}
			if (typeof window.renderScene === 'function') window.renderScene();
			window.dispatchEvent(new Event('resize'));
		});
	}

	// Подключает перетаскивание к одной полоске-разделителю.
	function setupResizer(def) {
		const splitter = document.getElementById(def.id); // элемент-полоска
		if (!splitter) return;
		let startPos = 0; // координата курсора в начале перетаскивания
		let startSize = 0; // размер целевой панели в начале перетаскивания

		splitter.addEventListener('pointerdown', event => {
			const target = def.getTarget(); // панель, размер которой меняем
			if (!target) return;
			startPos = def.axis === 'x' ? event.clientX : event.clientY;
			const rect = target.getBoundingClientRect(); // текущие геометрия панели
			startSize = def.axis === 'x' ? rect.width : rect.height;
			splitter.setPointerCapture(event.pointerId);
			splitter.classList.add('dragging');
			document.body.classList.add('panel-resizing', def.axis === 'x' ? 'resizing-x' : 'resizing-y');
			event.preventDefault();
		});

		splitter.addEventListener('pointermove', event => {
			if (!splitter.hasPointerCapture(event.pointerId)) return;
			event.preventDefault();
			const delta = (def.axis === 'x' ? event.clientX : event.clientY) - startPos; // смещение курсора от точки нажатия
			const next = Math.min(def.getMax(), Math.max(def.min, startSize + delta)); // новый размер с ограничениями
			sizes[def.key] = next / Math.max(1, def.getBase());
			applySizePx(def, next);
		});

		// Завершает перетаскивание: снимает захват курсора и сохраняет размеры.
		function endDrag(event) {
			if (!splitter.hasPointerCapture(event.pointerId)) return;
			splitter.releasePointerCapture(event.pointerId);
			splitter.classList.remove('dragging');
			document.body.classList.remove('panel-resizing', 'resizing-x', 'resizing-y');
			saveSizes();
			scheduleSync();
		}
		splitter.addEventListener('pointerup', endDrag);
		splitter.addEventListener('pointercancel', endDrag);

		// Двойной клик сбрасывает размер этой панели к значению по умолчанию из CSS.
		splitter.addEventListener('dblclick', () => {
			delete sizes[def.key];
			root.style.removeProperty(def.cssVar);
			saveSizes();
			scheduleSync();
		});
	}

	resizers.forEach(setupResizer);
	applySavedSizes();
	scheduleSync(); // первичная подгонка разрешения канваса под его CSS-размер
	window.addEventListener('resize', applySavedSizes);
})();
