// animation-scene-binding.js - cкрипт-посредник для синхронизации анимации (animator.js) и объектов сцены (render.js)

(function () {
	'use strict';

	// Конфигурация привязок
	const bindingConfig = {
		// Маппинг propertyName из Unity JSON к свойствам объектов сцены
		propertyMappings: {
			// Unity Transform свойства
			'localEulerAnglesRaw.z': 'localAngle', // Основной угол поворота в Unity 2D
			'm_LocalPosition.x': 'localPosition.x',
			'm_LocalPosition.y': 'localPosition.y',
			'enabled': 'enabled',
			'm_IsActive': 'isActive',
			'sortingOrder': 'sortingOrder',
		}
	};


	const defaultComponentTypes = {
		'Transform': 'UnityEngine.Transform, UnityEngine.CoreModule, Version=0.0.0.0, Culture=neutral, PublicKeyToken=null', // Полное имя типа Transform в Unity JSON.
		'GameObject': 'UnityEngine.GameObject, UnityEngine.CoreModule, Version=0.0.0.0, Culture=neutral, PublicKeyToken=null', // Полное имя типа GameObject в Unity JSON.
		'SpriteRenderer': 'UnityEngine.SpriteRenderer, UnityEngine.CoreModule, Version=0.0.0.0, Culture=neutral, PublicKeyToken=null' // Полное имя типа SpriteRenderer в Unity JSON.
	};

	// Возвращает Unity component type для стандартного свойства сцены.
	function getDefaultComponentType(propertyName) {
		if (propertyName === 'm_IsActive') return defaultComponentTypes.GameObject;
		if (propertyName === 'enabled' || propertyName === 'sortingOrder') return defaultComponentTypes.SpriteRenderer;
		return defaultComponentTypes.Transform;
	}

	// Внутреннее состояние
	let isRecordingKeyframes = true; // Флаг записи ключевых кадров при изменении UI
	let lastAppliedTime = -1; // Последнее применённое время анимации
	let lastAppliedAnimation = null;
	const sceneDefaults = new Map(); // Базовые значения свойств сцены для отката при удалении кривых/ключей
	const trackedPropertyPaths = ['localAngle', 'localPosition.x', 'localPosition.y', 'enabled', 'isActive']; // свойства, изменения которых нужно записывать в анимацию
	const allowedRecordSources = new Set(['properties-panel', 'scene-drag']); // источники изменений, которые разрешено записывать в анимацию
	let dragSession = null; // Один клип и один кадр для всего жеста.
	let isWritingKeyframes = false;
	let pendingTimelineRefresh = false;
	let pendingCurveListRefresh = false;

	/**
	 * Получить объект сцены по пути из анимации
	 * @param {string} path - Путь из кривой анимации (например, "man/body/weaponParent")
	 * @returns {SceneObject|null}
	 */
	function getSceneObjectByPath(path) {
		if (!window.scene || !window.scene.sceneObjects) {
			console.warn('[AnimationBinding] Scene not initialized');
			return null;
		}

		// Путь из Unity JSON имеет формат "man/body/weaponParent"
		// Это означает: объект "weaponParent" имеет родителя "body", который имеет родителя "man"
		const parts = path.split('/').filter(p => p.trim());
		if (parts.length === 0) return null;

		// Ищем объект по имени (последняя часть пути)
		const objectName = parts[parts.length - 1];

		// Находим все объекты с таким именем
		const candidates = window.scene.sceneObjects.filter(obj => obj.name === objectName);
		if (candidates.length === 0) {
			console.log(`[AnimationBinding] No object found with name: ${objectName}`);
			return null;
		}

		// Если путь состоит из одной части, возвращаем первый найденный объект
		if (parts.length === 1) {
			return candidates[0];
		}

		// Если путь содержит несколько частей, нужно найти объект с правильной иерархией
		// Для этого строим цепочку родителей для каждого кандидата и сравниваем с путём из JSON
		for (const candidate of candidates) {
			const builtPath = buildObjectPath(candidate);
			if (builtPath === path) {
				return candidate;
			}
		}

		// Точного совпадения нет: путь Unity может быть длиннее пути сцены (относительно корня Animator).
		// Сравниваем хвосты иерархий, требуя совпадения хотя бы имени и непосредственного родителя.
		let bestCandidate = null; // Кандидат с самым длинным совпавшим хвостом иерархии.
		let bestMatchLength = 0; // Количество совпавших сегментов пути от объекта к корню.
		for (const candidate of candidates) {
			const builtParts = buildObjectPath(candidate).split('/'); // Сегменты пути кандидата в сцене.
			let matchLength = 0; // Счётчик совпавших сегментов с конца пути.
			while (matchLength < builtParts.length && matchLength < parts.length &&
				builtParts[builtParts.length - 1 - matchLength] === parts[parts.length - 1 - matchLength]) {
				matchLength++;
			}
			// Совпадение только по имени (matchLength === 1) недостаточно: родитель обязан совпадать.
			if (matchLength >= 2 && matchLength > bestMatchLength) {
				bestMatchLength = matchLength;
				bestCandidate = candidate;
			}
		}
		if (bestCandidate) {
			return bestCandidate;
		}

		// Не привязываем кривую к одноимённому объекту с другой иерархией — это двигало бы чужой объект.
		console.warn(`[AnimationBinding] No object matches path hierarchy: ${path}`);
		return null;
	}

	/**
	 * Построить полный путь объекта до корня
	 * @param {SceneObject} obj - Объект сцены
	 * @returns {string} Путь в формате "man/body/weaponParent"
	 */
	function buildObjectPath(obj) {
		const parts = [];
		let current = obj;

		// Собираем цепочку от объекта к корню
		const visited = new Set();
		while (current && !visited.has(current)) {
			visited.add(current);
			parts.unshift(current.name);
			if (!current.parent) break;
			current = window.scene.sceneObjects.find(o => o.name === current.parent);
		}

		return parts.join('/');
	}

	/**
	 * Применить значение к свойству объекта
	 * @param {SceneObject} obj - Объект сцены
	 * @param {string} propertyName - Имя свойства
	 * @param {number|boolean} value - Значение
	 */
	function applyPropertyToObject(obj, propertyName, value) {
		if (!obj || !propertyName) return;

		const normalizedValue = typeof value === 'number' && (propertyName === 'isActive' || propertyName === 'enabled')
			? value >= 0.5 // нормализованное булево значение для Unity bool-кривых
			: value;
		const props = propertyName.split('.');
		if (props.length === 1) {
			// Простое свойство
			if (propertyName in obj) {
				obj[propertyName] = normalizedValue;
			}
		} else if (props.length === 2) {
			// Вложенное свойство (например, localPosition.x)
			const parentProp = props[0];
			const childProp = props[1];
			if (parentProp in obj && typeof obj[parentProp] === 'object') {
				obj[parentProp][childProp] = normalizedValue;
			}
		}
	}

	function getEffectiveFps() {
		const fps = Number(window.config?.fps ?? window.animationData?.frameRate);
		return Number.isFinite(fps) && fps > 0 ? fps : 30;
	}

	function snapTimeToFrame(time) {
		const fps = getEffectiveFps();
		return Math.round(time * fps) / fps;
	}

	function getFrameIndex(time) {
		const fps = getEffectiveFps();
		return Math.round(time * fps);
	}

	function isConstantKeyframe(key) { // Проверяет, использует ли ключ stepped/constant интерполяцию Unity.
		return key?.inTangent === 'Infinity' || key?.inTangent === Infinity;
	}

	function evaluateCurveValue(curve, time) { // Вычисляет значение через AnimationCurve.Evaluate с запасной поддержкой старого массива keys.
		if (!curve) return undefined;
		if (typeof curve.Evaluate === 'function') return curve.Evaluate(time);
		const keys = Array.isArray(curve) ? curve : curve.keys; // Ключи старого формата для резервного вычисления.
		if (!keys || keys.length === 0) return undefined;
		if (time <= keys[0].time) return keys[0].value;
		if (time >= keys[keys.length - 1].time) return keys[keys.length - 1].value;
		for (let index = 0; index < keys.length - 1; index++) {
			const currentKey = keys[index]; // Начальный ключ сегмента.
			const nextKey = keys[index + 1]; // Конечный ключ сегмента.
			if (time <= currentKey.time || time >= nextKey.time) continue;
			if (isConstantKeyframe(nextKey)) return currentKey.value;
			const normalizedTime = (time - currentKey.time) / (nextKey.time - currentKey.time); // Нормализованное время сегмента.
			return currentKey.value + normalizedTime * (nextKey.value - currentKey.value);
		}
		return keys[keys.length - 1].value;
	}

	const selectedObjectControlRefs = {
		angleInput: document.getElementById('propAngle'), // поле угла выбранного объекта
		angleSlider: document.getElementById('propAngleSlider'), // слайдер угла выбранного объекта
		posXInput: document.getElementById('propPosX'), // поле позиции X выбранного объекта
		posYInput: document.getElementById('propPosY'), // поле позиции Y выбранного объекта
		enabledCheckbox: document.getElementById('propRenderEnabled'), // чекбокс видимости рендера выбранного объекта
		isActiveCheckbox: document.getElementById('propGameObjActive') // чекбокс активности выбранного объекта
	};

	function syncSelectedAngleControl(nextValue) { // Синхронизирует угол выбранного объекта в UI.
		const numericAngle = Number(nextValue); // числовое значение угла для UI
		if (!Number.isFinite(numericAngle)) return;

		if (selectedObjectControlRefs.angleInput) {
			selectedObjectControlRefs.angleInput.value = `${numericAngle}`;
		}
		if (selectedObjectControlRefs.angleSlider) {
			selectedObjectControlRefs.angleSlider.value = `${Math.round(numericAngle)}`;
		}
		window.refreshGlobalAngleField?.(); // Глобальный угол зависит от родителей, пересчитываем его целиком.
	}

	function syncSelectedEnabledControl(nextValue) { // Синхронизирует чекбокс видимости рендера выбранного объекта.
		if (!selectedObjectControlRefs.enabledCheckbox) return;
		selectedObjectControlRefs.enabledCheckbox.checked = Boolean(nextValue);
	}

	function syncSelectedIsActiveControl(nextValue) { // Синхронизирует чекбокс активности выбранного объекта.
		if (!selectedObjectControlRefs.isActiveCheckbox) return;
		selectedObjectControlRefs.isActiveCheckbox.checked = Boolean(nextValue);
	}

	function syncSelectedPosXControl(nextValue) { // Синхронизирует позицию X выбранного объекта в UI.
		const numericPosX = Number(nextValue); // числовое значение позиции X для UI
		if (!Number.isFinite(numericPosX) || !selectedObjectControlRefs.posXInput) return;
		selectedObjectControlRefs.posXInput.value = `${numericPosX}`;
	}

	function syncSelectedPosYControl(nextValue) { // Синхронизирует позицию Y выбранного объекта в UI.
		const numericPosY = Number(nextValue); // числовое значение позиции Y для UI
		if (!Number.isFinite(numericPosY) || !selectedObjectControlRefs.posYInput) return;
		selectedObjectControlRefs.posYInput.value = `${numericPosY}`; //`${-numericPosY}`;
	}

	const selectedObjectControlSyncMap = {
		localAngle: syncSelectedAngleControl,
		enabled: syncSelectedEnabledControl,
		isActive: syncSelectedIsActiveControl,
		'localPosition.x': syncSelectedPosXControl,
		'localPosition.y': syncSelectedPosYControl
	};

	function syncSelectedObjectControls(sceneObj, propertyName, value) { // Синхронизирует UI выбранных объектов во время проигрывания анимации.
		if (!sceneObj) return;
		const selectedObjects = window.getSelectedObjects?.() || []; // Текущий множественный выбор сцены.
		if (selectedObjects.length > 1) { // При множественном выборе обновляем все поля с учётом "--" для разных значений.
			if (selectedObjects.includes(sceneObj)) window.refreshInspectorFields?.();
			return;
		}
		if (window.selectedObject !== sceneObj) return;

		const syncControl = selectedObjectControlSyncMap[propertyName]; // обработчик синхронизации конкретного свойства
		if (!syncControl) return;

		syncControl(value);
	}

	/**
	 * Получить значение свойства объекта
	 * @param {SceneObject} obj - Объект сцены
	 * @param {string} propertyName - Имя свойства
	 * @returns {number|boolean|undefined}
	 */
	function getPropertyFromObject(obj, propertyName) {
		if (!obj || !propertyName) return undefined;

		const props = propertyName.split('.');
		if (props.length === 1) {
			return obj[propertyName];
		} else if (props.length === 2) {
			const parentProp = props[0];
			const childProp = props[1];
			if (parentProp in obj && typeof obj[parentProp] === 'object') {
				return obj[parentProp][childProp];
			}
		}
		return undefined;
	}

	function getUnityPropertyName(scenePropertyName) {
		const propertyEntry = Object.entries(bindingConfig.propertyMappings).find(([, mappedProperty]) => mappedProperty === scenePropertyName); // запись маппинга для свойства сцены
		return propertyEntry ? propertyEntry[0] : null;
	}

	function isComponentProperty(sceneObj, propertyName, componentType = '') { // Проверяет, относится ли имя к дополнительному свойству конкретного объекта.
		return Array.isArray(sceneObj?.componentProperties) && sceneObj.componentProperties.some(item => item?.propertyName === propertyName && (!componentType || item?.type === componentType));
	}

	function setComponentProperty(sceneObj, propertyName, value, componentType = '') { // Создаёт или обновляет числовое дополнительное свойство объекта.
		if (!sceneObj || !propertyName) return;
		if (!Array.isArray(sceneObj.componentProperties)) sceneObj.componentProperties = [];
		const componentProperty = sceneObj.componentProperties.find(item => item?.propertyName === propertyName && item?.type === componentType); // Существующая запись свойства конкретного Unity-компонента.
		if (componentProperty) {
			componentProperty.value = Number(value);
		} else {
			sceneObj.componentProperties.push({ propertyName, type: componentType, value: Number(value) });
		}
	}

	function arePropertyValuesEqual(previousValue, nextValue) {
		if (typeof previousValue === 'number' || typeof nextValue === 'number') {
			return Math.abs(Number(previousValue) - Number(nextValue)) < 0.000001;
		}

		return previousValue === nextValue;
	}

	function recordTrackedPropertyIfChanged(sceneObj, propertyName, value = getPropertyFromObject(sceneObj, propertyName), deferRefresh = false) {
		if (!isRecordingKeyframes || !sceneObj?.parent || !propertyName) return;
		if (dragSession && dragSession.animation !== window.animationData) return;
		const unityPropertyName = getUnityPropertyName(propertyName);
		if (!unityPropertyName || value === undefined) return;
		const time = dragSession?.time ?? window.config?.currentTime ?? 0;
		// Проверяем ключ в текущем кадре, а не кэш значения из другого кадра/клипа.
		addKeyframe(buildObjectPath(sceneObj), unityPropertyName, time, value, getDefaultComponentType(unityPropertyName), deferRefresh);
		syncSelectedObjectControls(sceneObj, propertyName, value);
	}

	function refreshRecordedTimeline() {
		if (!pendingTimelineRefresh) return;
		const refreshList = pendingCurveListRefresh;
		pendingTimelineRefresh = false;
		pendingCurveListRefresh = false;
		isWritingKeyframes = true;
		try {
			if (typeof window.refreshTimelineAfterSceneEdit === 'function') {
				window.refreshTimelineAfterSceneEdit(refreshList);
			} else {
				if (refreshList) window.renderPropertyList?.();
				window.renderTracks?.();
				window.updatePlayhead?.();
			}
		} finally {
			isWritingKeyframes = false;
		}
	}

	function handleSceneObjectsChanged(event) {
		const detail = event?.detail;
		if (!isRecordingKeyframes || !allowedRecordSources.has(detail?.source) || !Array.isArray(detail.changes)) return;
		const byName = new Map((window.scene?.sceneObjects || []).map(obj => [obj.name, obj]));
		// Значения пакета уже сняты с окончательной позы, до обновления таймлайна.
		for (const change of detail.changes) {
			if (!trackedPropertyPaths.includes(change.propertyName)) continue;
			recordTrackedPropertyIfChanged(byName.get(change.objectName), change.propertyName, change.value, true);
		}
		refreshRecordedTimeline();
	}

	function beginSceneDrag() {
		const time = snapTimeToFrame(window.config?.currentTime ?? 0);
		dragSession = { animation: window.animationData, time };
		if (window.config) window.config.currentTime = time;
	}

	function endSceneDrag() {
		refreshRecordedTimeline();
		dragSession = null;
		lastAppliedTime = -1; // Следующий запрос обязан заново вычислить позу.
	}

	function handleSceneObjectChanged(event) { // Обрабатывает пользовательские изменения сцены и записывает ключи анимации.
		if (!isRecordingKeyframes) return;

		const detail = event?.detail || {}; // данные события изменения объекта сцены
		if (!allowedRecordSources.has(detail.source)) return;
		if (!detail.objectName || !detail.propertyName) return;
		const sceneObj = window.scene?.sceneObjects?.find(obj => obj.name === detail.objectName); // объект сцены из события
		if (!sceneObj) return;

		if (trackedPropertyPaths.includes(detail.propertyName)) {
			recordTrackedPropertyIfChanged(sceneObj, detail.propertyName, detail.value);
			return;
		}

		const componentProperty = sceneObj.componentProperties?.find(item => item?.propertyName === detail.propertyName && item?.type === (detail.componentType || '')); // Дополнительное свойство, изменённое в инспекторе.
		if (!componentProperty || !isComponentProperty(sceneObj, detail.propertyName, componentProperty.type)) return;
		const objectPath = buildObjectPath(sceneObj); // Полный путь объекта для дополнительной кривой.
		const currentTime = window.config?.currentTime ?? 0; // Время добавляемого ключа.
		addKeyframe(objectPath, detail.propertyName, currentTime, detail.value, componentProperty.type);
	}

	function captureSceneDefaults() {
		if (!window.scene?.sceneObjects?.length) return;

		window.scene.sceneObjects.forEach(obj => {
			Object.entries(bindingConfig.propertyMappings).forEach(([unityProperty, mappedProperty]) => {
				const value = mappedProperty === 'localAngle'
					? obj.localAngle
					: getPropertyFromObject(obj, mappedProperty);
				if (value === undefined) return;

				const defaultsForObject = sceneDefaults.get(obj.name) || {};
				defaultsForObject[unityProperty] = value;
				sceneDefaults.set(obj.name, defaultsForObject);
			});
		});
	}

	function resetSceneState() {
		if (!window.scene?.sceneObjects?.length) return;

		window.scene.sceneObjects.forEach(obj => {
			const defaultsForObject = sceneDefaults.get(obj.name);
			if (!defaultsForObject) return;

			Object.entries(defaultsForObject).forEach(([unityProperty, value]) => {
				const mappedProperty = bindingConfig.propertyMappings[unityProperty];
				if (!mappedProperty) return;

				if (mappedProperty === 'localAngle') {
					obj.localAngle = value;
				} else {
					applyPropertyToObject(obj, mappedProperty, value);
				}
			});
		});

		lastAppliedTime = -1;
	}

	/**
	 * Применить текущее состояние анимации к сцене
	 * Вызывается при изменении playhead или во время воспроизведения
	 */
	function applyAnimationToScene() {
		// Не перезаписывать ещё редактируемую позу ключами предыдущего состояния.
		if (isWritingKeyframes || dragSession) return;
		// Отладка: проверяем наличие данных
		if (!window.animationData) {
			console.warn('[AnimationBinding] window.animationData is not available');
			return;
		}
		if (!window.animationData.curves) {
			console.warn('[AnimationBinding] window.animationData.curves is not available');
			return;
		}
		if (!window.scene) {
			console.warn('[AnimationBinding] window.scene is not available');
			return;
		}

		const currentTime = window.config?.currentTime ?? 0; // текущее время анимации
		const forceApply = window.config?.forceAnimationRefresh === true; // флаг принудительного обновления сцены

		// Пропускаем если время не изменилось (оптимизация)
		if (!forceApply && currentTime === lastAppliedTime && lastAppliedAnimation === window.animationData) {
			return;
		}
		lastAppliedTime = currentTime;
		lastAppliedAnimation = window.animationData;
		if (forceApply && window.config) {
			window.config.forceAnimationRefresh = false;
		}

		let sceneChanged = false;
		let appliedCount = 0;

		// Проходим по всем кривым анимации
		window.animationData.curves.forEach(curve => {
			const path = curve.path;
			const propertyName = curve.propertyName;
			const componentType = curve.type || ''; // Тип Unity-компонента, которому принадлежит анимируемое свойство.
			const keys = curve.keys;

			if (!keys || keys.length === 0) return;

			// Получим интерполированное значение для текущего времени
			const value = evaluateCurveValue(curve, currentTime); // вычисленное значение текущей кривой

			if (value === undefined) return;

			// Получаем маппинг свойства
			const mappedProperty = bindingConfig.propertyMappings[propertyName];
			const sceneObj = getSceneObjectByPath(path); // Объект, которому принадлежит кривая.
			if (!sceneObj) return;

			if (!mappedProperty) {
				setComponentProperty(sceneObj, propertyName, value, componentType);
				if (window.selectedObject === sceneObj) window.renderComponentProperties?.(sceneObj);
				sceneChanged = true;
				appliedCount++;
				return;
			}

			// Применяем к объекту сцены
			if (sceneObj) {
				// Для углов Unity использует Z-ось в 2D
				if (mappedProperty === 'localAngle') {
					sceneObj.localAngle = value;
					syncSelectedObjectControls(sceneObj, mappedProperty, value);
				} else {
					applyPropertyToObject(sceneObj, mappedProperty, value);
					syncSelectedObjectControls(sceneObj, mappedProperty, getPropertyFromObject(sceneObj, mappedProperty));
				}
				sceneChanged = true;
				appliedCount++;
			}
		});
		// Отладка: выводим количество применённых кривых
		//if (appliedCount > 0) console.log(`[AnimationBinding] Applied ${appliedCount} curves at time ${currentTime.toFixed(3)}s`);
		// Перерисовываем сцену всегда: подсветка костей под playhead меняется даже при неизменных значениях кривых.
		if (typeof window.renderScene === 'function') {
			window.renderScene();
		}
		// Углы родителей могли измениться: обновляем глобальный угол выбранного объекта даже если его собственные кривые не менялись.
		if (sceneChanged) window.refreshGlobalAngleField?.();

	}

	/**
	 * Добавить ключевой кадр в анимацию
	 * @param {string} objectPath - Путь объекта (например, "man/body" или просто "body")
	 * @param {string} propertyName - Имя свойства (например, "localEulerAnglesRaw.z")
	 * @param {number} time - Время в секундах
	 * @param {number|boolean} value - Значение
	 * @param {string} componentType - Полное имя Unity-компонента, которому принадлежит свойство
	 */
	function addKeyframe(objectPath, propertyName, time, value, componentType = '', deferRefresh = false) {
		value = typeof value === 'boolean' ? (value ? 1 : 0) : Number(value);
		if (!Number.isFinite(value) || !Number.isFinite(time)) return false;
		if (!window.animationData || !window.animationData.curves) {
			console.warn('[AnimationBinding] No animation data to add keyframe');
			return false;
		}

		// Если objectPath не содержит '/', возможно это просто имя объекта
		// Нужно найти полный путь в сцене
		let fullPath = objectPath;
		if (!objectPath.includes('/')) {
			// Пытаемся найти объект по имени и построить его полный путь
			const sceneObj = window.scene?.sceneObjects?.find(obj => obj.name === objectPath);
			if (sceneObj) {
				fullPath = buildObjectPath(sceneObj);
				console.log(`[AnimationBinding] Resolved path: ${objectPath} -> ${fullPath}`);
			}
		}

		const resolvedComponentType = componentType || getDefaultComponentType(propertyName); // Тип для новой кривой или уточнения устаревшей записи.
		// Ищем существующую кривую по пути, имени свойства и типу компонента.
		let curve = window.animationData.curves.find(c =>
			c.path === fullPath && c.propertyName === propertyName && (c.type || '') === resolvedComponentType
		);
		if (!curve) {
			curve = window.animationData.curves.find(c => c.path === fullPath && c.propertyName === propertyName && !c.type); // Кривая старого формата без типа.
			if (curve) {
				curve.type = resolvedComponentType;
				pendingCurveListRefresh = true;
			}
		}

		// Импортированные Unity-пути могут быть относительными к корню Animator.
		if (!curve) {
			const sceneObj = getSceneObjectByPath(fullPath);
			curve = window.animationData.curves.find(c => c.propertyName === propertyName &&
				(!c.type || c.type === resolvedComponentType) && sceneObj && getSceneObjectByPath(c.path) === sceneObj);
			if (curve && !curve.type) {
				curve.type = resolvedComponentType;
				pendingCurveListRefresh = true;
			}
		}

		// Если кривой нет - создаём новую
		if (!curve) {
			curve = new window.AnimationCurve({
				path: fullPath,
				propertyName: propertyName,
				type: resolvedComponentType, // Тип Unity-компонента, которому относится propertyName.
				keys: [],
				flags: 0
			});
			window.animationData.curves.push(curve);
			pendingCurveListRefresh = true;
			console.log(`[AnimationBinding] Created new curve: ${fullPath}|${propertyName}`);
		}

		const snappedTime = snapTimeToFrame(time);
		const targetFrame = getFrameIndex(snappedTime);

		const existingKey = curve.keys.find(key => getFrameIndex(key.time) === targetFrame);
		const keysInFrame = curve.keys.filter(key => getFrameIndex(key.time) === targetFrame).length;
		if (keysInFrame === 1 && existingKey.time === snappedTime && arePropertyValuesEqual(existingKey.value, value)) {
			if (pendingCurveListRefresh) pendingTimelineRefresh = true;
			if (!deferRefresh) refreshRecordedTimeline();
			return true;
		}
		// Обновление значения не должно сбрасывать касательные существующего ключа.
		const nextKey = existingKey ? { ...existingKey, time: snappedTime, value } : window.AnimationCurve.normalizeKey({
			time: snappedTime,
			value: value,
			inTangent: 0,
			outTangent: 0,
			inWeight: 1 / 3,
			outWeight: 1 / 3,
			weightedMode: 0,
			linkMode: 'broken',
			inMode: 'free',
			outMode: 'free'
		});
		// Мутируем общий массив: отфильтрованные треки не должны удерживать старые keys.
		for (let index = curve.keys.length - 1; index >= 0; index--) {
			if (getFrameIndex(curve.keys[index].time) === targetFrame) curve.keys.splice(index, 1);
		}
		curve.keys.push(nextKey);
		curve.keys.sort((a, b) => a.time - b.time);
		pendingTimelineRefresh = true;
		if (!deferRefresh) refreshRecordedTimeline();

		// Без логирования на каждом mousemove: одна поза может менять десятки ключей.
		return true;
	}

	/**
	 * Инициализация привязок
	 * Экспортирует публичные функции в глобальную область
	 */
	function initialize() {
		console.log('[AnimationBinding] Initializing...');

		// Проверка доступности глобальных объектов после загрузки всех скриптов
		const checks = {
			window: typeof window !== 'undefined',
			animationData: window.animationData !== undefined,
			config: window.config !== undefined,
			scene: window.scene !== undefined,
			sceneObjectsCount: window.scene?.sceneObjects?.length || 0,
			renderScene: typeof window.renderScene === 'function',
			curvesCount: window.animationData?.curves?.length || 0
		};
		console.log('[AnimationBinding] Global objects:', checks);

		captureSceneDefaults();
		window.addEventListener('scene-object-changed', handleSceneObjectChanged);
		window.addEventListener('scene-objects-changed', handleSceneObjectsChanged);
		window.addEventListener('scene-drag-started', beginSceneDrag);
		window.addEventListener('scene-drag-ended', endSceneDrag);

		// Экспортируем публичные функции в глобальную область
		window.AnimationBinding = {
			applyAnimationToScene,
			addKeyframe,
			buildObjectPath,
			resetSceneState,
			setRecordingEnabled: (enabled) => { isRecordingKeyframes = enabled; },
			isRecordingEnabled: () => isRecordingKeyframes
		};

		console.log('[AnimationBinding] Setup complete. Use AnimationBinding.applyAnimationToScene() to sync.');
	}

	// Запускаем инициализацию
	initialize();

})();
