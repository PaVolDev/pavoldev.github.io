// Дополнительный код мобильного интерфейса редактора анимаций.
// Основные скрипты (animator.js, render.js и др.) получают элементы по тем же id, что и в десктопной версии.

(function () {
	const viewportEl = document.getElementById('m-viewport'); // зона предпросмотра сцены
	const middleEl = document.getElementById('m-middle'); // зона иерархии и инспектора
	const canvasEl = document.getElementById('scene'); // canvas сцены

	// Подгоняет внутреннее разрешение canvas под размер зоны предпросмотра
	function resizeSceneCanvas() {
		if (!viewportEl || !canvasEl) {
			return;
		}
		const rect = viewportEl.getBoundingClientRect(); // размеры зоны в CSS-пикселях
		const dpr = window.devicePixelRatio || 1; // плотность пикселей экрана
		const w = Math.max(1, Math.round(rect.width * dpr)); // ширина в физических пикселях
		const h = Math.max(1, Math.round(rect.height * dpr)); // высота в физических пикселях
		if (canvasEl.width !== w || canvasEl.height !== h) {
			canvasEl.width = w;
			canvasEl.height = h;
			// Изменение размера canvas очищает его — сразу перерисовываем сцену
			if (typeof window.renderScene === 'function') {
				window.renderScene();
			}
			window.dispatchEvent(new CustomEvent('mobile-canvas-resized', { detail: { width: w, height: h } }));
		}
	}

	const PANEL_SIZES_KEY = 'mobileEditorPanelSizes'; // ключ localStorage для сохранённых размеров панелей

	// Читает сохранённые размеры панелей (доли высоты окна) из localStorage
	function loadPanelSizes() {
		try {
			return JSON.parse(localStorage.getItem(PANEL_SIZES_KEY)) || {};
		} catch (e) {
			return {};
		}
	}

	// Сохраняет высоту зоны как долю высоты окна, чтобы размер сохранялся при повороте экрана
	function savePanelSize(targetId, heightPx) {
		const sizes = loadPanelSizes(); // уже сохранённые размеры
		sizes[targetId] = heightPx / window.innerHeight;
		try {
			localStorage.setItem(PANEL_SIZES_KEY, JSON.stringify(sizes));
		} catch (e) {
			// localStorage недоступен — размеры просто не сохраняются
		}
	}

	// Подключает перетаскиваемый разделитель, меняющий высоту целевой зоны
	function setupSplitter(splitterId) {
		const splitter = document.getElementById(splitterId); // элемент-разделитель
		if (!splitter) {
			return;
		}
		const target = document.getElementById(splitter.dataset.target); // зона, высоту которой меняем

		// Применяет сохранённую высоту зоны (с ограничением по текущей высоте окна)
		function applySavedSize() {
			const fraction = loadPanelSizes()[target.id]; // сохранённая доля высоты окна
			if (typeof fraction === 'number' && fraction > 0) {
				const h = Math.min(window.innerHeight - 200, Math.max(60, fraction * window.innerHeight)); // высота в пикселях
				target.style.flex = '0 0 ' + h + 'px';
			}
		}
		applySavedSize();
		window.addEventListener('resize', applySavedSize);
		let startY = 0; // координата Y начала перетаскивания
		let startH = 0; // высота зоны в начале перетаскивания

		splitter.addEventListener('pointerdown', (event) => {
			startY = event.clientY;
			startH = target.getBoundingClientRect().height;
			splitter.setPointerCapture(event.pointerId);
			splitter.classList.add('dragging');
			event.preventDefault();
		});
		splitter.addEventListener('pointermove', (event) => {
			if (!splitter.hasPointerCapture(event.pointerId)) {
				return;
			}
			event.preventDefault();
			const minH = 60; // минимальная высота зоны
			const maxH = window.innerHeight - 200; // максимальная высота зоны
			const newH = Math.min(maxH, Math.max(minH, startH + event.clientY - startY)); // новая высота зоны
			target.style.flex = '0 0 ' + newH + 'px';
			resizeSceneCanvas();
		});
		const endDrag = (event) => {
			if (splitter.hasPointerCapture(event.pointerId)) {
				splitter.releasePointerCapture(event.pointerId);
			}
			splitter.classList.remove('dragging');
			savePanelSize(target.id, target.getBoundingClientRect().height);
			resizeSceneCanvas();
		}; // завершение перетаскивания разделителя
		splitter.addEventListener('pointerup', endDrag);
		splitter.addEventListener('pointercancel', endDrag);
	}

	setupSplitter('m-splitter-top');
	setupSplitter('m-splitter-bottom');

	window.addEventListener('resize', resizeSceneCanvas);
	window.addEventListener('orientationchange', () => setTimeout(resizeSceneCanvas, 200));
	if (window.ResizeObserver && viewportEl) {
		new ResizeObserver(resizeSceneCanvas).observe(viewportEl);
	}
	resizeSceneCanvas();

	// Синхронизирует высоту заглушки слева с высотой шапки таймлайна справа,
	// чтобы строки свойств строго совпадали с дорожками ключевых кадров
	const headEl = document.getElementById('m-sticky-head'); // шапка таймлайна (линейки, общие ключи, события)
	const spacerEl = document.getElementById('m-head-spacer'); // заглушка над списком свойств
	function syncHeadSpacer() {
		if (headEl && spacerEl) {
			spacerEl.style.height = headEl.getBoundingClientRect().height + 'px';
		}
	}
	if (window.ResizeObserver && headEl) {
		new ResizeObserver(syncHeadSpacer).observe(headEl);
	}
	window.addEventListener('resize', syncHeadSpacer);
	syncHeadSpacer();

	const TIMELINE_LEFT_MARGIN = 0.25; // доля ширины панели, на которую можно сдвинуть начало таймлайна вправо

	// Минимально допустимое смещение таймлайна (отрицательное): слева остаётся пустая область в 25% ширины
	function getMinOffsetSeconds() {
		const panel = document.getElementById('timeline-panel'); // панель таймлайна
		if (!panel || typeof config === 'undefined') {
			return 0;
		}
		return -(panel.clientWidth * TIMELINE_LEFT_MARGIN) / config.scale;
	}

	// animator.js сбрасывает смещение в 0 (загрузка клипа, ограничение "offset >= 0"),
	// из-за чего начало таймлайна прижималось к левому краю. Перехватываем запись в offsetSeconds:
	// значение 0 заменяется на минимальное смещение (с пустой областью слева), остальные значения не ниже минимума.
	if (typeof config !== 'undefined') {
		let offsetValue = config.offsetSeconds || 0; // фактическое значение смещения таймлайна
		let negativeSetInThisTick = false; // true, если в текущем цикле событий уже записано отрицательное значение
		Object.defineProperty(config, 'offsetSeconds', {
			configurable: true,
			enumerable: true,
			get() {
				return offsetValue;
			},
			set(value) {
				const minOffset = getMinOffsetSeconds(); // минимальное смещение с учётом пустой области слева
				if (value === 0 && negativeSetInThisTick) {
					// animator.js сразу после записи отрицательного значения сбрасывает его в 0 (clamp) — игнорируем, чтобы не было скачка
					return;
				}
				if (value < 0) {
					negativeSetInThisTick = true;
					queueMicrotask(() => {
						negativeSetInThisTick = false;
					});
				}
				// Явный сброс в 0 (например, загрузка клипа) ставит таймлайн в положение с пустой областью слева
				offsetValue = (value === 0 || value < minOffset) ? minOffset : value;
			}
		});
		config.offsetSeconds = 0;
	}

	// Подгоняет масштаб таймлайна так, чтобы вся анимация помещалась по ширине экрана.
	// Возвращает true, если масштаб изменился.
	function fitTimelineToScreen() {
		const panel = document.getElementById('timeline-panel'); // панель таймлайна
		if (!panel || typeof config === 'undefined' || typeof displaySeconds === 'undefined') {
			return false;
		}
		const availableWidth = panel.clientWidth * (1 - TIMELINE_LEFT_MARGIN) - 16; // ширина под дорожки за вычетом левого отступа и отступа справа
		const targetScale = Math.max(5, availableWidth / Math.max(0.01, displaySeconds)); // пикселей на секунду
		if (availableWidth <= 0) {
			return false;
		}
		config.scale = targetScale;
		config.offsetSeconds = getMinOffsetSeconds();
		return true;
	}

	// Оборачиваем renderTracks: масштаб подгоняется только когда загружен новый клип
	if (typeof renderTracks === 'function') {
		const originalRenderTracks = renderTracks; // исходная функция отрисовки дорожек
		let fittedData = null; // объект клипа, для которого масштаб уже подогнан
		renderTracks = function () {
			originalRenderTracks.apply(this, arguments);
			if (animationData && animationData !== fittedData && fitTimelineToScreen()) {
				fittedData = animationData;
				updateRulers();
				originalRenderTracks.apply(this, arguments);
				updatePlayhead();
			}
		};
		// Пустая область слева от кадра 0: затемнение и линия начала кадров
		const zeroShadeEl = document.createElement('div'); // затемнение области до начала анимации
		zeroShadeEl.style.cssText = 'position:absolute;top:0;bottom:0;left:0;width:0;background:rgba(0,0,0,0.35);border-right:1px solid #4fc3f7;pointer-events:none;z-index:90;';
		document.getElementById('timeline-panel').appendChild(zeroShadeEl);

		// Оборачиваем updateRulers: убираем подписи до нуля и обновляем область слева от нуля
		const originalUpdateRulers = updateRulers; // исходная функция отрисовки шкал
		updateRulers = function () {
			originalUpdateRulers.apply(this, arguments);
			const zeroPx = timeToPx(0); // позиция кадра 0 в пикселях
			[frameRulerEl, timeRulerEl].forEach((ruler) => {
				Array.from(ruler.children).forEach((span) => {
					if (parseFloat(span.style.left) < zeroPx - 1) {
						span.remove();
					}
				});
			});
			zeroShadeEl.style.width = Math.max(0, zeroPx) + 'px';
		};

		// При повороте экрана зум сохраняется, обновляется только отрисовка
		window.addEventListener('resize', () => {
			updateRulers();
			originalRenderTracks();
			updatePlayhead();
		});
		renderTracks();
		updateRulers();
		updatePlayhead();
	}

	// Жесты на таймлайне: два пальца — зум, один палец по горизонтали — перемещение
	const timelinePanelEl = document.getElementById('timeline-panel'); // панель таймлайна
	let pinchStartDist = 0; // расстояние между пальцами в начале щипка
	let pinchStartScale = 0; // масштаб в начале щипка
	let pinchCenterTime = 0; // время под центром щипка
	let panLastX = null; // последняя координата X при перемещении одним пальцем
	let panLastY = null; // последняя координата Y при перемещении одним пальцем
	let panActive = false; // идёт горизонтальное перемещение

	// Перерисовывает таймлайн после изменения масштаба или смещения
	function redrawTimeline() {
		updateRulers();
		renderTracks();
		updatePlayhead();
	}

	// Расстояние между двумя касаниями
	function touchDistance(touches) {
		return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
	}

	if (timelinePanelEl) {
		timelinePanelEl.addEventListener('touchstart', (event) => {
			if (event.touches.length === 2) {
				const rect = timelinePanelEl.getBoundingClientRect(); // границы панели
				const centerX = (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left; // центр щипка
				pinchStartDist = touchDistance(event.touches);
				pinchStartScale = config.scale;
				pinchCenterTime = pxToTime(centerX);
				panActive = false;
				panLastX = null;
			} else if (event.touches.length === 1) {
				panLastX = event.touches[0].clientX;
				panLastY = event.touches[0].clientY;
				panActive = false;
				pinchStartDist = 0;
			}
		}, { passive: true });

		timelinePanelEl.addEventListener('touchmove', (event) => {
			if (event.touches.length === 2 && pinchStartDist > 0) {
				event.preventDefault();
				const rect = timelinePanelEl.getBoundingClientRect(); // границы панели
				const centerX = (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left; // центр щипка
				config.scale = Math.min(10000, Math.max(5, pinchStartScale * touchDistance(event.touches) / pinchStartDist));
				config.offsetSeconds = Math.max(getMinOffsetSeconds(), pinchCenterTime - centerX / config.scale);
				redrawTimeline();
			} else if (event.touches.length === 1 && panLastX !== null) {
				const dx = event.touches[0].clientX - panLastX; // сдвиг по X с прошлого события
				const dy = event.touches[0].clientY - panLastY; // сдвиг по Y с прошлого события
				if (!panActive && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 4) {
					panActive = true;
				}
				if (panActive) {
					event.preventDefault();
					config.offsetSeconds = Math.max(getMinOffsetSeconds(), config.offsetSeconds - dx / config.scale);
					panLastX = event.touches[0].clientX;
					panLastY = event.touches[0].clientY;
					redrawTimeline();
				}
			}
		}, { passive: false });

		const endTouch = (event) => {
			if (event.touches.length < 2) {
				pinchStartDist = 0;
			}
			if (event.touches.length === 0) {
				panLastX = null;
				panActive = false;
			}
		};
		timelinePanelEl.addEventListener('touchend', endTouch, { passive: true });
		timelinePanelEl.addEventListener('touchcancel', endTouch, { passive: true });
	}

	// Кнопки действий свойства (📈 кривая, 🛠 меню) справа от выбранной дорожки.
	// Список свойств лежит под дорожками, поэтому его собственные кнопки недоступны для нажатия.
	const timelineBodyEl = document.querySelector('.m-timeline-body'); // общий прокручиваемый контейнер списка и дорожек
	const tracksElement = document.getElementById('tracks'); // контейнер строк с ключевыми кадрами
	let activeTrackIndex = -1; // индекс кривой, для которой показаны кнопки (-1 — не показаны)

	const rowActionsEl = document.createElement('div'); // плавающая панель кнопок справа от выбранной дорожки
	rowActionsEl.className = 'm-row-actions';
	rowActionsEl.style.display = 'none';
	const curveBtn = document.createElement('button'); // кнопка открытия редактора кривой
	curveBtn.type = 'button';
	curveBtn.textContent = '📈';
	const actionsBtn = document.createElement('button'); // кнопка меню действий со свойством
	actionsBtn.type = 'button';
	actionsBtn.textContent = '🛠';
	rowActionsEl.append(actionsBtn, curveBtn);
	if (timelineBodyEl) {
		timelineBodyEl.appendChild(rowActionsEl);
	}

	// Возвращает кривую выбранной дорожки или null (по trackId строки с учётом группировки свойств)
	function getActiveCurve() {
		if (typeof animationData === 'undefined' || !animationData || !animationData.curves) {
			return null;
		}
		const row = tracksElement.querySelector('.track-row[data-track-index="' + activeTrackIndex + '"]'); // строка выбранной дорожки
		const trackId = row ? row.dataset.trackId : null; // идентификатор кривой выбранной строки
		if (trackId && typeof getCurveById === 'function') {
			return getCurveById(trackId) || null;
		}
		return animationData.curves[activeTrackIndex] || null;
	}

	// Скрывает панель кнопок и снимает подсветку строки
	function hideRowActions() {
		activeTrackIndex = -1;
		rowActionsEl.style.display = 'none';
		tracksElement.querySelectorAll('.track-row.m-row-active').forEach((row) => row.classList.remove('m-row-active'));
	}

	// Ставит панель кнопок справа от строки выбранной дорожки (вызывается после каждой перерисовки дорожек)
	function updateRowActions() {
		if (activeTrackIndex < 0 || !timelineBodyEl) {
			return;
		}
		const row = tracksElement.querySelector('.track-row[data-track-index="' + activeTrackIndex + '"]'); // строка выбранной дорожки
		if (!row || (typeof timelineEventsMode !== 'undefined' && timelineEventsMode) || !getActiveCurve()) {
			hideRowActions();
			return;
		}
		row.classList.add('m-row-active');
		const rowRect = row.getBoundingClientRect(); // положение строки на экране
		const bodyRect = timelineBodyEl.getBoundingClientRect(); // положение контейнера на экране
		rowActionsEl.style.display = 'flex';
		rowActionsEl.style.top = (rowRect.top - bodyRect.top + timelineBodyEl.scrollTop) + 'px';
		rowActionsEl.style.height = rowRect.height + 'px';
	}

	// Тап по дорожке выбирает её свойство и показывает кнопки только для него
	tracksElement.addEventListener('click', (event) => {
		const row = event.target.closest('.track-row'); // строка, по которой нажали
		if (!row || row.dataset.trackIndex === undefined || (typeof timelineEventsMode !== 'undefined' && timelineEventsMode)) {
			return;
		}
		const index = parseInt(row.dataset.trackIndex, 10); // индекс отображаемой строки (учитывает групповые дорожки)
		tracksElement.querySelectorAll('.track-row.m-row-active').forEach((el) => el.classList.remove('m-row-active'));
		activeTrackIndex = index;
		// Выделяем соответствующее свойство в списке, как на десктопе
		document.querySelectorAll('#property-list li').forEach((li) => {
			li.classList.toggle('selected', li.dataset.trackIndex === String(index));
		});
		updateRowActions();
	});

	curveBtn.addEventListener('click', (event) => {
		event.stopPropagation();
		const curve = getActiveCurve(); // кривая выбранного свойства
		if (curve) {
			openCurveEditor(curve);
		}
	});
	actionsBtn.addEventListener('click', (event) => {
		event.stopPropagation();
		const curve = getActiveCurve(); // кривая выбранного свойства
		if (curve) {
			const rect = actionsBtn.getBoundingClientRect(); // положение кнопки для показа меню рядом
			showPropertyActionsMenu(curve, rect.left, rect.bottom);
		}
	});
	// Нажатия по панели кнопок не должны попадать в дорожки и перетаскивание таймлайна
	['touchstart', 'touchmove', 'pointerdown', 'mousedown'].forEach((type) => {
		rowActionsEl.addEventListener(type, (event) => event.stopPropagation());
	});

	// Обновляем положение кнопок после каждой перерисовки дорожек и при прокрутке/смене размера
	if (typeof renderTracks === 'function') {
		const renderTracksBase = renderTracks; // текущая (уже обёрнутая) функция отрисовки дорожек
		renderTracks = function () {
			renderTracksBase.apply(this, arguments);
			updateRowActions();
		};
	}
	window.addEventListener('resize', updateRowActions);

	// Запрещаем масштабирование страницы жестом pinch вне сцены
	document.addEventListener('gesturestart', (event) => event.preventDefault());
})();
