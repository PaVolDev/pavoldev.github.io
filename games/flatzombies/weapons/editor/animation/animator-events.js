//События анимации: создание вызовов, инспектор Event Details, диалог добавления и удаление.
//Загружается после animator.js: использует его данные (animationData, config), DOM-ссылки
//(eventsTrackEl, eventInspectorPanelEl) и функции (snapTimeToFrame, refreshTimelineAfterKeyframeChange).

// Создаёт вызов в позиции мыши; имя и параметры можно задать в Event Details.
function addEventAtTimelinePosition(clickClientX, timelineElement = eventsTrackEl, functionName = "") {
	const time = getTimelineTimeFromClientX(clickClientX, timelineElement);
	if (!Array.isArray(animationData.events)) animationData.events = [];
	if (functionName == "" && eventFunctionsMetaData.length != 0) functionName = eventFunctionsMetaData[0].functionName;
	animationData.events.push({
		time,
		functionName,
		stringParameter: "",
		floatParameter: 0,
		intParameter: 0,
		objectReferenceParameter: ""
	});
	selectedKeyframes = [];
	selectedMasterTimes = [];
	// Поиск не должен скрывать только что созданный вызов без имени (сравниваем отображаемое имя).
	if (timelineEventsMode && !getEventDisplayName(functionName).toLowerCase().includes(currentTimelineSearchText.trim().toLowerCase())) {
		applyTimelineSearchFilter("");
	}
	selectedEventIndexes = [animationData.events.length - 1];
	selectedEventFunctionName = functionName;
	refreshTimelineAfterEventChange();
	showEventDetails(getSelectedEventsForInspector());
}

function getEventParameterFieldsHtml(eventIndex, event) { // Возвращает HTML полей параметров для выбранной функции события.
	const functionMeta = findEventFunctionMeta(event.functionName); // метаинформация о выбранной функции события (поиск по functionName или displayName)

	if (functionMeta === undefined) {
		return buildAllParameterFields(eventIndex, event);
	}

	if (functionMeta.parameterType === null) {
		return "";
	}

	return buildParameterField(functionMeta.parameterType, eventIndex, event);
}

function renderEventParameterFields(eventDiv, eventIndex) { // Обновляет DOM блока параметров события в инспекторе.
	const event = animationData?.events?.[eventIndex]; // текущее событие для перерисовки параметров
	if (!eventDiv || !event) return;

	const parameterFieldsContainer = eventDiv.querySelector(`[data-role="event-parameter-fields"]`);
	if (!parameterFieldsContainer) return;

	parameterFieldsContainer.innerHTML = getEventParameterFieldsHtml(eventIndex, event);
	parameterFieldsContainer.querySelectorAll("input").forEach(input => {
		input.addEventListener("change", updateEventData);
	});
}

function showEventDetails(eventsInFrame) {
	eventInspectorPanelEl.style.display = "block"; // Показываем инспектор
	eventDetailsContentEl.innerHTML = ""; // Очищаем содержимое инспектора

	// Формируем опции для выпадающего списка из eventFunctionsMetaData (пользователю показываем displayName)
	let functionOptionsHtml = ''; // HTML для опций выпадающего списка функций
	eventFunctionsMetaData.forEach(meta => {
		functionOptionsHtml += `<option value="${escapeHtml(meta.functionName)}">${escapeHtml(getEventDisplayName(meta.functionName))}</option>`;
	});

	eventsInFrame.forEach((eventEntry, idx) => {
		const event = eventEntry.event; // событие анимации
		const eventIndex = eventEntry.index; // оригинальный индекс события в массиве
		const parameterFieldsHtml = getEventParameterFieldsHtml(eventIndex, event); // HTML параметров для текущей функции события
		const eventDiv = document.createElement("div");
		eventDiv.classList.add("event-detail-item");

		eventDiv.innerHTML = `
			<div class="event-function-name">
				<label for="functionName-${eventIndex}">${idx + 1}) • Function Name:</label>
				<button class="remove-btn" data-original-index="${eventIndex}">⨉</button>
			</div>
			<div class="input-list">
				<input type="text" id="functionName-${eventIndex}" value="${escapeHtml(getEventDisplayName(event.functionName))}" data-original-index="${eventIndex}" data-field="functionName">
				<select id="event-list-${eventIndex}">
					${functionOptionsHtml}
				</select>
			</div>
			<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
				<div>
					<label for="event-time-${eventIndex}">${tr("Cекунды:")}</label>
					<input type="number" id="event-time-${eventIndex}" min="0" step="${1 / getTimelineFrameRate()}" value="${Number(event.time) || 0}" data-original-index="${eventIndex}" data-field="time">
				</div>
				<div>
					<label for="event-frame-${eventIndex}">${tr("Кадр:")}</label>
					<input type="number" id="event-frame-${eventIndex}" min="0" step="1" value="${Math.round((Number(event.time) || 0) * getTimelineFrameRate())}" data-original-index="${eventIndex}" data-field="frame">
				</div>
			</div>
			<div data-role="event-parameter-fields">${parameterFieldsHtml}</div>
			<hr/>
		`;
		eventDetailsContentEl.appendChild(eventDiv);

		eventDiv.querySelectorAll("input").forEach(input => {
			input.addEventListener("change", updateEventData);
		});

		eventDiv.querySelector(".remove-btn").addEventListener("click", deleteEvent);

		// Обработчик изменения выпадающего списка функций
		const eventSelect = eventDiv.querySelector(`#event-list-${eventIndex}`);
		eventSelect.value = event.functionName || "";
		eventSelect.addEventListener("change", () => {
			const functionNameInput = eventDiv.querySelector(`#functionName-${eventIndex}`);
			const selectedFunctionName = eventSelect.value; // выбранное имя функции из списка (functionName)
			functionNameInput.value = getEventDisplayName(selectedFunctionName); // Пользователю показываем displayName
			functionNameInput.dispatchEvent(new Event("change", { bubbles: true }));
			renderEventParameterFields(eventDiv, eventIndex);
		});
	});
}

/**
 * Строит HTML для всех полей параметров (используется когда функция не найдена в metadata)
 */
function buildAllParameterFields(originalIndex, event) {
	return `
		<label for="objectReferenceParameter-${originalIndex}">Sound clip:</label>
		<div style="display: grid; grid-template-columns: 1fr 32px;">
			<input type="text" id="objectReferenceParameter-${originalIndex}" value="${escapeHtml(event.objectReferenceParameter || "")}" data-original-index="${originalIndex}" data-field="objectReferenceParameter">
			<button type="button" id="fileUpload-${originalIndex}" onclick="handleEventFileUpload(${originalIndex})">📂</button>
		</div>
		<label for="data-${originalIndex}">String Parameter:</label>
		<input type="text" id="data-${originalIndex}" value="${escapeHtml(event.stringParameter || "")}" data-original-index="${originalIndex}" data-field="stringParameter">
		<label for="float-${originalIndex}">Float Parameter:</label>
		<input type="number" id="float-${originalIndex}" value="${event.floatParameter || 0}" step="0.01" data-original-index="${originalIndex}" data-field="floatParameter">
		<label for="int-${originalIndex}">Int Parameter:</label>
		<input type="number" id="int-${originalIndex}" value="${event.intParameter || 0}" step="1" data-original-index="${originalIndex}" data-field="intParameter">
	`;
}

/**
 * Строит HTML для одного конкретного поля параметра на основе type
 */
function buildParameterField(parameterType, originalIndex, event) {
	switch (parameterType) {
		case "objectReferenceParameter":
			return `
				<label for="objectReferenceParameter-${originalIndex}">Sound clip:</label>
				<div style="display: grid; grid-template-columns: 1fr 32px;">
					<input type="text" id="objectReferenceParameter-${originalIndex}" value="${escapeHtml(event.objectReferenceParameter || "")}" data-original-index="${originalIndex}" data-field="objectReferenceParameter">
					<button type="button" id="fileUpload-${originalIndex}" onclick="handleEventFileUpload(${originalIndex})">📂</button>
				</div>
			`;
		case "stringParameter":
			return `
				<label for="data-${originalIndex}">String Parameter:</label>
				<input type="text" id="data-${originalIndex}" value="${escapeHtml(event.stringParameter || "")}" data-original-index="${originalIndex}" data-field="stringParameter">
			`;
		case "floatParameter":
			return `
				<label for="float-${originalIndex}">Float Parameter:</label>
				<input type="number" id="float-${originalIndex}" value="${event.floatParameter || 0}" step="0.01" data-original-index="${originalIndex}" data-field="floatParameter">
			`;
		case "intParameter":
			return `
				<label for="int-${originalIndex}">Int Parameter:</label>
				<input type="number" id="int-${originalIndex}" value="${event.intParameter || 0}" step="1" data-original-index="${originalIndex}" data-field="intParameter">
			`;
		default:
			return ""; // Неизвестный тип параметра
	}
}

/**
 * Экранирует HTML-сущности для безопасной вставки в DOM
 */
function escapeHtml(text) {
	const div = document.createElement("div");
	div.appendChild(document.createTextNode(text));
	return div.innerHTML.replace(/"/g, "\u0026quot;").replace(/'/g, "\u0026#39;");
}

function handleEventFileUpload(originalIndex) {
	const hiddenFileInput = document.createElement("input");
	hiddenFileInput.type = "file";
	hiddenFileInput.accept = "*/*";
	hiddenFileInput.style.display = "none";
	document.body.appendChild(hiddenFileInput);

	hiddenFileInput.addEventListener("change", changeEvent => {
		const selectedFile = changeEvent.target.files && changeEvent.target.files[0];
		if (!selectedFile) {
			document.body.removeChild(hiddenFileInput);
			return;
		}

		const reader = new FileReader();
		reader.onload = readerEvent => {
			const base64Value = typeof readerEvent.target.result === "string" ? readerEvent.target.result : "";
			const objectReferenceInput = document.getElementById(`objectReferenceParameter-${originalIndex}`);
			if (!objectReferenceInput) {
				document.body.removeChild(hiddenFileInput);
				return;
			}

			objectReferenceInput.value = base64Value;
			objectReferenceInput.dispatchEvent(new Event("change", { bubbles: true }));
			document.body.removeChild(hiddenFileInput);
		};
		reader.onerror = () => {
			alert(tr("Ошибка чтения файла"));
			document.body.removeChild(hiddenFileInput);
		};
		reader.readAsDataURL(selectedFile);
	}, { once: true });

	hiddenFileInput.click();
}

// Открывает окно добавления вызова и заново заполняет функции из конфигурации.
function addNewEvent() {
	const panel = document.getElementById("add-event-panel");
	const functionSelect = document.getElementById("new-event-function-name");
	const timeInput = document.getElementById("new-event-time");
	if (!panel || !functionSelect || !timeInput) return;

	functionSelect.replaceChildren();
	const functionNames = new Set();
	const metadata = typeof eventFunctionsMetaData !== "undefined" && Array.isArray(eventFunctionsMetaData) ? eventFunctionsMetaData : [];
	metadata.forEach(meta => {
		const name = meta?.functionName;
		if (typeof name !== "string" || !name.trim() || functionNames.has(name)) return;
		functionNames.add(name);
		const option = document.createElement("option");
		option.value = name;
		option.textContent = getEventDisplayName(name); // пользователю показываем displayName
		functionSelect.appendChild(option);
	});
	if (functionNames.has(selectedEventFunctionName)) functionSelect.value = selectedEventFunctionName;

	timeInput.min = "0";
	timeInput.step = String(1 / getTimelineFrameRate());
	timeInput.value = snapTimeToFrame(Math.max(0, Number(config.currentTime) || 0));
	panel.style.display = "block";
	panel.setAttribute("aria-hidden", "false");
	functionSelect.focus();
}

// Закрывает окно, не изменяя данные анимации.
function closeNewEventPanel() {
	const panel = document.getElementById("add-event-panel");
	if (!panel) return;
	panel.style.display = "none";
	panel.setAttribute("aria-hidden", "true");
}

// Добавляет событие в конец массива, сохраняя индексы существующих вызовов.
function confirmNewEvent() {
	const functionSelect = document.getElementById("new-event-function-name");
	const timeInput = document.getElementById("new-event-time");
	if (!functionSelect || !timeInput) return;
	const functionName = functionSelect.value;
	const timeText = timeInput.value.trim();
	const time = Number(timeText);
	if (!functionName) {
		alert(tr("Выберите функцию события. Список функций задаётся в конфигурации."));
		functionSelect.focus();
		return;
	}
	if (!timeText || !Number.isFinite(time) || time < 0) {
		alert(tr("Введите время события в секундах: число не меньше нуля."));
		timeInput.focus();
		return;
	}

	if (!Array.isArray(animationData.events)) animationData.events = [];
	animationData.events.push({
		time: snapTimeToFrame(time),
		functionName,
		stringParameter: "",
		floatParameter: 0,
		intParameter: 0,
		objectReferenceParameter: ""
	});
	selectedKeyframes = [];
	selectedMasterTimes = [];
	// Новый вызов должен быть виден даже при поиске другой функции (сравниваем отображаемое имя).
	if (timelineEventsMode && !getEventDisplayName(functionName).toLowerCase().includes(currentTimelineSearchText.trim().toLowerCase())) {
		applyTimelineSearchFilter("");
	}
	selectedEventIndexes = [animationData.events.length - 1];
	selectedEventFunctionName = functionName;
	closeNewEventPanel();
	refreshTimelineAfterEventChange();
	showEventDetails(getSelectedEventsForInspector());
}

window.addNewEvent = addNewEvent;
window.confirmNewEvent = confirmNewEvent;
window.closeNewEventPanel = closeNewEventPanel;

function updateEventData(e) {
	const input = e.target;
	const originalIndex = parseInt(input.dataset.originalIndex);
	const field = input.dataset.field;
	let value = input.value;

	if (field === "time" || field === "floatParameter" || field === "intParameter") {
		value = parseFloat(value);
		if (isNaN(value)) value = 0; // Default to 0 if invalid number
	} else if (field === "frame") {
		value = parseInt(value, 10);
		if (isNaN(value)) value = 0;
	}

	if (animationData && animationData.events[originalIndex]) {
		if (field === "time" || field === "frame") {
			const frameRate = getTimelineFrameRate();
			const time = field === "frame"
				? Math.max(0, value) / frameRate
				: snapTimeToFrame(Math.max(0, value));
			const frame = Math.round(time * frameRate);
			const eventDiv = input.closest(".event-detail-item");

			animationData.events[originalIndex].time = time;
			input.value = field === "frame" ? frame : time;
			const timeInput = eventDiv?.querySelector(`#event-time-${originalIndex}`);
			const frameInput = eventDiv?.querySelector(`#event-frame-${originalIndex}`);
			if (timeInput) timeInput.value = time;
			if (frameInput) frameInput.value = frame;
		} else {
			if (field === "functionName") {
				const meta = findEventFunctionMeta(value); // метаданные по введённому имени (пользователь вводит displayName)
				if (meta) value = meta.functionName; // в данные анимации всегда записываем functionName
			}
			animationData.events[originalIndex][field] = value;
		}
		// Не сортируем events: инспектор и выделение ссылаются на исходные индексы.
		if (field === "functionName") {
			selectedEventFunctionName = value;
			const eventDiv = input.closest(".event-detail-item"); // блок инспектора текущего события
			input.value = getEventDisplayName(value); // нормализуем поле к отображаемому имени
			const eventSelect = eventDiv?.querySelector(`#event-list-${originalIndex}`); // выпадающий список функций этого события
			if (eventSelect) eventSelect.value = value;
			renderEventParameterFields(eventDiv, originalIndex);
		}
		refreshTimelineAfterEventChange();
	}
}

function refreshTimelineAfterEventChange() {
	updateGlobalAnimationCurveReferences();
	if (timelineEventsMode) renderPropertyList();
	renderTracks();
	updateRulers();
	config.forceAnimationRefresh = true;
	updatePlayhead();
	recordHistory(tr("Изменение событий"));
}

function deleteEvent(e) {
	const originalIndex = parseInt(e.target.dataset.originalIndex);
	if (animationData && animationData.events.hasOwnProperty(originalIndex)) {
		animationData.events.splice(originalIndex, 1);
		selectedEventIndexes = [];
		refreshTimelineAfterEventChange();
		eventInspectorPanelEl.style.display = "none"; // Скрываем инспектор после удаления
	}
}

function deleteSelectedEvents() {
	if (!animationData?.events || selectedEventIndexes.length === 0) return false;

	const uniqueIndexes = Array.from(new Set(selectedEventIndexes))
		.filter(index => Number.isInteger(index) && index >= 0 && index < animationData.events.length)
		.sort((a, b) => b - a);
	if (uniqueIndexes.length === 0) return false;

	uniqueIndexes.forEach(index => {
		animationData.events.splice(index, 1);
	});

	selectedEventIndexes = [];
	refreshTimelineAfterEventChange();
	eventInspectorPanelEl.style.display = "none";
	updatePlayhead();
	return true;
}
