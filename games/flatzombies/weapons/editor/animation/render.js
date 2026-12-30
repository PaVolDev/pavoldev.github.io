//render.js - это скрипт для рендинга/визуализации объектов сцены на экране с использованием HTML Canvas

//Класс объекта сцены:
class SceneObject {
	constructor(
		name,
		parent = "", // Имя родительского объекта
		texture = "", // Путь к текстуре или base64
		localPositionX = 0, // Локальная позиция X
		localPositionY = 0, // Локальная позиция Y
		localAngle = 0, // Локальный угол поворота
		sortingOrder = 0, // Порядок сортировки
		pixelPerUnit = 100, // Пикселей на единицу
		pivotPointX = 0.5, // Точка вращения
		pivotPointY = 0.5, // Точка вращения
		enabled = true, // Видимость
		isActive = true, // Активность
		canChangePivot = true, // Можно ли менять точку вращения
		canChangeLocalAngle = true, // Можно ли менять угол
		canMove = true, // Можно ли двигать объект мышью и менять у него раположение
		componentProperties = [],
		comment = ""
	) {
		this.name = name;
		this.parent = parent;
		this.texture = texture;
		this.localPosition = { x: localPositionX, y: localPositionY };
		this.localAngle = localAngle;
		this.sortingOrder = sortingOrder;
		this.pixelPerUnit = pixelPerUnit;
		this.pivotPoint = { x: pivotPointX, y: pivotPointY };
		this.enabled = enabled;
		this.isActive = isActive;
		this.canChangePivot = canChangePivot;
		this.canChangeLocalAngle = canChangeLocalAngle;
		this.canMove = canMove;
		this.componentProperties = componentProperties;
		this.comment = comment;
	}
}



// Класс-менеджер для управления коллекцией объектов сцены
class Scene {
	constructor() {
		this.sceneObjects = []; // Массив объектов сцены
	}

	// Добавить новый объект в сцену
	addObject(newObject) {
		if (!newObject) {
			console.warn("Renderer.addObject: Invalid newObject: " + newObject);
			return null;
		}
		if (this.sceneObjects.find(o => o.name === newObject.name)) {
			console.warn("Renderer.addObject: Duplicate name: " + newObject.name);
			return null;
		}
		this.sceneObjects.push(newObject);
		return newObject;
	}

	// Удалить объект по имени
	removeObject(name) {
		const index = this.sceneObjects.findIndex(o => o.name === name);
		if (index !== -1) {
			this.sceneObjects.splice(index, 1);
			return true;
		}
		return false;
	}

	// Получить объект по имени
	getObject(name) {
		return this.sceneObjects.find(o => o.name === name);
	}

	// Получить все объекты
	getAllObjects() {
		return this.sceneObjects;
	}

	// Получить объект по индексу
	getObjectByIndex(index) {
		return this.sceneObjects[index];
	}

	// Получить количество объектов
	getCount() {
		return this.sceneObjects.length;
	}

	// Очистить все объекты
	clear() {
		this.sceneObjects = [];
	}

	// Импортировать массив объектов (для совместимости со старым кодом)
	importObjects(objectsArray) {
		this.sceneObjects = objectsArray.map(obj => {
			const sceneObj = new SceneObject(obj.name, obj.parent || "", obj.texture || "");
			sceneObj.localPosition = { ...obj.localPosition } || { x: 0, y: 0 };
			sceneObj.localAngle = obj.localAngle || 0;
			sceneObj.sortingOrder = obj.sortingOrder || 0;
			sceneObj.pixelPerUnit = obj.pixelPerUnit || 100;
			sceneObj.pivotPoint = { ...obj.pivotPoint } || { x: 0.5, y: 0.5 };
			sceneObj.enabled = obj.enabled !== undefined ? obj.enabled : true;
			sceneObj.isActive = obj.isActive !== undefined ? obj.isActive : true;
			sceneObj.canChangePivot = obj.canChangePivot !== undefined ? obj.canChangePivot : true;
			sceneObj.canChangeLocalAngle = obj.canChangeLocalAngle !== undefined ? obj.canChangeLocalAngle : true;
			sceneObj.canMove = obj.canMove !== undefined ? obj.canMove : true;
			return sceneObj;
		});
	}

	// Экспортировать массив объектов (для совместимости со старым кодом)
	exportObjects() {
		return this.sceneObjects.map(obj => ({
			name: obj.name,
			parent: obj.parent,
			texture: obj.texture,
			localPosition: { ...obj.localPosition },
			localAngle: obj.localAngle,
			sortingOrder: obj.sortingOrder,
			pixelPerUnit: obj.pixelPerUnit,
			pivotPoint: { ...obj.pivotPoint },
			enabled: obj.enabled,
			isActive: obj.isActive,
			canChangePivot: obj.canChangePivot,
			canChangeLocalAngle: obj.canChangeLocalAngle,
			canMove: obj.canMove
		}));
	}
}

// Глобальный экземпляр сцены
const scene = new Scene();
// Экспортируем в window для доступа из animation-scene-binding.js
window.scene = scene;
window.selectedObject = null; // Будет обновляться в selectObject

// Для обратной совместимости создадим getter/setter
Object.defineProperty(globalThis, 'sceneObjects', {
	get: () => scene.sceneObjects,
	set: (value) => { scene.sceneObjects = value; }
});

//Перемещение спрайтов за точкой, когда она находится в выбранном состоянии
let spriteScreenListeners = {};


const images = {};
let selectedObject = null;
let selectedObjects = []; // Массив выбранных объектов сцены для множественного выбора через Ctrl.
window.selectedObjects = selectedObjects; // Выбранные объекты сцены для доступа из animator.js.
let lastParentPosition = null; // Инициализируется при первом вызове refreshHierarchy
let checkObjectByCursorOnMouseUp = true;
let isDragging = false;
let isDraggingPivot = false;
let dragObject = null;
let dragSelectionToRestore = null; // Исходный объект при временном управлении родителем.
let dragIKChain = [];
let dragIKEnabled = false;
let dragRotateOnly = false;
let dragPreserveWorldAngle = false;
let dragGrabLocal = { x: 0, y: 0 };
let dragHasMoved = false;
const dragMoveThresholdPx = 4; // Порог смещения курсора в экранных пикселях от точки нажатия для начала перемещения и записи ключей.
let dragStartMouseClient = { x: 0, y: 0 }; // Точка нажатия мыши в экранных координатах для замера порога движения.
let isScenePointerDown = false;
// Shift при начале перетаскивания вращает только выбранный объект, Ctrl фиксирует мировой угол при IK.
const sceneIK = { enabled: true, maxChainLength: 32, iterations: 80, tolerance: 0.001, stopAtBranches: true, preserveWorldAngle: false };
window.sceneIK = sceneIK;
let dragStartMouseWorld = { x: 0, y: 0 };
let dragStartWorldPos = { x: 0, y: 0 };
let dragStartTopLeft = { x: 0, y: 0 };
let dragStartWorldAngle = 0;
let dragStartSize = { w: 0, h: 0 };
let lastMouseClickPoint = { x: 0, y: 0 };
let dragStartLocalPos = { x: 0, y: 0 }; // Исходная локальная позицияpivot-drag для canMove===false
let objectSelectionPoint = null; // Точка последнего поиска объектов для циклического выбора
let objectSelectionCandidates = []; // Объекты, найденные под точкой последнего поиска
let objectSelectionIndex = -1; // Индекс следующего объекта в цикле выбора

const canvas = document.getElementById('scene');
const ctx = canvas?.getContext('2d') || null;
let viewPPU = 100; // Pixels per world unit for view
let cameraPosition = { x: 0.8, y: 0.2 }; // Позиция камеры в мировых координатах: сдвигает всю сцену на экране, не меняя координаты объектов.
window.cameraPosition = cameraPosition; // Доступ к камере из других скриптов.
let isDraggingCamera = false; // Флаг режима панорамирования камеры (колесо мыши, два пальца или клик по пустому месту).
let dragStartCameraPos = { x: 0, y: 0 }; // Позиция камеры в момент начала панорамирования.
let dragStartCameraMouseScreen = { x: 0, y: 0 }; // Точка курсора в пикселях канваса в момент начала панорамирования.

const hierarchyDiv = document.getElementById('hierarchy'); //Иерархия объектов. Контейнер с именами, список имён объектов на экране
const propertiesDiv = document.getElementById('properties'); //Свойства выделеных объектов на экране. Контейнер с полями для изменения объекта


function rotateVec(vec, deg) {
	const rad = deg * Math.PI / 180;
	const c = Math.cos(rad);
	const s = Math.sin(rad);
	return {
		x: vec.x * c - vec.y * s,
		y: vec.x * s + vec.y * c
	};
}

// Переводит точку из экранных пикселей канваса в мировые координаты с учётом камеры и зума.
function screenToWorld(mouseSx, mouseSy) {
	return {
		x: (mouseSx - canvas.width / 2) / viewPPU + cameraPosition.x,
		y: (canvas.height / 2 - mouseSy) / viewPPU + cameraPosition.y // Экранная Y вниз преобразуется в Unity Y вверх.
	};
}


const lastImageCache = {};
function updateImageCache() {
	scene.sceneObjects.forEach(({ name, texture }) => {
		if (lastImageCache[name] != texture) {
			const img = new Image();
			img.src = texture; // Используем путь из свойства texture
			images[name] = img; // Записываем в объект под ключом name
			lastImageCache[name] = texture;
			img.onload = () => renderScene();
		}
	});
}


function getByName() {
	return scene.sceneObjects.reduce((acc, o) => ({ ...acc, [o.name]: o }), {});
}


function getWorldPosition(objName) {
	if (!objName) return { x: 0, y: 0 };
	const byName = getByName();
	let chain = [];// Собираем цепочку от objName до корня
	let currentName = objName;
	const visited = new Set();
	while (currentName && !visited.has(currentName)) {
		visited.add(currentName);
		const current = byName[currentName];
		if (!current) { console.log("getWorldPosition: byName[" + currentName + "] == NULL"); break; }
		chain.push(current);
		currentName = current.parent;
	}
	// Теперь идём от корня к objName (в обратном порядке)
	let pos = { x: 0, y: 0 };
	let totalAngle = 0; // накопленный угол
	for (let i = chain.length - 1; i >= 0; i--) {// Цепочка сейчас [obj, parent, grandparent, ..., root] — перевернём
		const obj = chain[i];
		const rotated = rotateVec(obj.localPosition, totalAngle);// Вращаем локальную позицию на накопленный угол
		pos.x += rotated.x;
		pos.y += rotated.y;
		totalAngle += obj.localAngle || 0;// Добавляем локальный угол объекта к общему углу для следующих детей
	}
	return pos;
}
// function getWorldPosition(objName) {
// 	if (!objName) return { x: 0, y: 0 };
// 	const byName = getByName();
// 	let pos = { x: 0, y: 0 };
// 	let currentName = objName;
// 	while (currentName) {
// 		const current = byName[currentName];
// 		if (!current) { console.log("getWorldPosition: byName[" + currentName + "] == NULL"); break; }
// 		const parentAngle = getWorldAngle(current.parent);
// 		const rotated = rotateVec(current.localPosition, parentAngle);
// 		pos.x += rotated.x;
// 		pos.y += rotated.y;
// 		currentName = current.parent;
// 	}
// 	return pos;
// }

function getWorldAngle(objName) {
	if (!objName) return 0;
	const byName = getByName();
	let angle = 0;
	let currentName = objName;
	const visited = new Set();
	while (currentName && !visited.has(currentName)) {
		visited.add(currentName);
		const current = byName[currentName];
		if (!current) { console.log("getWorldAngle: byName[" + currentName + "] == NULL"); break; }
		angle += current.localAngle || 0;
		currentName = current.parent;
	}
	return angle;
}

// Цепочка от основания к концу. Корень сцены никогда не участвует в IK; камера реализована отдельно через cameraPosition.
function createIKChain(endObject) {
	if (!endObject?.parent || !sceneIK.enabled) return [];
	const byName = new Map(scene.sceneObjects.map(obj => [obj.name, obj]));
	const childCounts = new Map();
	for (const obj of scene.sceneObjects) childCounts.set(obj.parent, (childCounts.get(obj.parent) || 0) + 1);
	const visited = new Set([endObject.name]);
	const chain = [];
	let parent = byName.get(endObject.parent);
	while (parent && chain.length < sceneIK.maxChainLength) {
		if (visited.has(parent.name)) return []; // Некорректная циклическая иерархия.
		visited.add(parent.name);
		if (!parent.parent || parent.canChangeLocalAngle === false || parent.isActive === false) break;
		if (sceneIK.stopAtBranches && childCounts.get(parent.name) > 1) break;
		chain.unshift(parent);
		parent = byName.get(parent.parent);
	}
	// Совпадающие точки не дают рычага: для такой цепочки оставляем обычное перемещение.
	const segments = [...chain.slice(1), endObject];
	return chain.length && segments.some(obj => Math.hypot(obj.localPosition.x, obj.localPosition.y) > 1e-8) ? chain : [];
}

// CCD в мировых координатах: меняются только локальные углы, длины костей сохраняются.
function solveSceneIK(endObject, target, chain = createIKChain(endObject), options = {}) {
	if (!sceneIK.enabled || !endObject?.parent || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return false;
	const grabLocal = options.grabLocal || { x: 0, y: 0 };
	if (!Number.isFinite(grabLocal.x) || !Number.isFinite(grabLocal.y)) return false;
	const preserveWorldAngle = options.preserveWorldAngle ?? sceneIK.preserveWorldAngle;
	const worldAngle = options.worldAngle ?? getWorldAngle(endObject.name);
	const keepAngle = preserveWorldAngle && endObject.canChangeLocalAngle !== false;
	// При Ctrl решаем положение опоры, вычитая неизменный мировой вектор захвата.
	// Иначе выбранный объект — последнее звено, а локальная точка захвата — его конец.
	const solveGrabPoint = !keepAngle && Math.hypot(grabLocal.x, grabLocal.y) > 1e-8;
	if (keepAngle) {
		const offset = rotateVec(grabLocal, worldAngle);
		target = { x: target.x - offset.x, y: target.y - offset.y };
	}
	if (!chain.length && (!solveGrabPoint || endObject.canChangeLocalAngle === false)) return false;
	if (solveGrabPoint) chain = [...chain, endObject];
	if ([...chain, endObject].some(obj => !Number.isFinite(obj.localAngle) || !Number.isFinite(obj.localPosition.x) || !Number.isFinite(obj.localPosition.y))) return false;
	const basePosition = getWorldPosition(chain[0].name);
	const baseAngle = getWorldAngle(chain[0].parent);
	const toleranceSquared = sceneIK.tolerance ** 2;
	const getPose = () => {
		const positions = [{ ...basePosition }];
		let angle = baseAngle;
		for (let index = 0; index < chain.length; index++) {
			angle += chain[index].localAngle;
			const child = chain[index + 1] || endObject;
			const offset = rotateVec(chain[index] === endObject ? grabLocal : child.localPosition, angle);
			positions.push({ x: positions[index].x + offset.x, y: positions[index].y + offset.y });
		}
		return positions;
	};
	const error = positions => {
		const tip = positions[positions.length - 1];
		return (target.x - tip.x) ** 2 + (target.y - tip.y) ** 2;
	};
	let bestError = error(getPose());
	let bestAngles = chain.map(obj => obj.localAngle);
	for (let iteration = 0; iteration < sceneIK.iterations && bestError > toleranceSquared; iteration++) {
		let largestStep = 0;
		for (let index = chain.length - 1; index >= 0; index--) {
			if (chain[index].canChangeLocalAngle === false) continue;
			const positions = getPose();
			const pivot = positions[index];
			const tip = positions[positions.length - 1];
			const a = { x: tip.x - pivot.x, y: tip.y - pivot.y };
			const b = { x: target.x - pivot.x, y: target.y - pivot.y };
			if (Math.hypot(a.x, a.y) < 1e-10 || Math.hypot(b.x, b.y) < 1e-10) continue;
			const step = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y) * 180 / Math.PI;
			chain[index].localAngle += step;
			largestStep = Math.max(largestStep, Math.abs(step));
		}
		const nextError = error(getPose());
		if (nextError < bestError) {
			bestError = nextError;
			bestAngles = chain.map(obj => obj.localAngle);
		}
		// Вывод из сингулярности: полностью прямая цепь не сгибается при цели на своей оси.
		if (largestStep < 1e-7 && chain.length > 1 && iteration < 2 && bestError > toleranceSquared) {
			const bendJoint = [...chain].reverse().find(obj => obj.canChangeLocalAngle !== false);
			if (bendJoint) bendJoint.localAngle += 5;
		} else if (largestStep < 1e-7) break;
	}
	chain.forEach((obj, index) => { obj.localAngle = bestAngles[index]; });
	if (keepAngle) {
		endObject.localAngle = worldAngle - getWorldAngle(endObject.parent);
	}
	return true; // Недостижимая цель: сохраняем лучшую позу без растяжения костей.
}
window.solveSceneIK = solveSceneIK;

// Вращение вокруг неподвижной опоры: направление локальной точки захвата следует курсору.
// Радиус захвата сохраняется, родители и локальная позиция не изменяются.
function rotateSceneObjectToCursor(obj, target, grabLocal) {
	if (!obj?.parent || obj.canChangeLocalAngle === false) return false;
	if (![target.x, target.y, grabLocal.x, grabLocal.y, obj.localAngle].every(Number.isFinite)) return false;
	const pivot = getWorldPosition(obj.name);
	const toCursor = { x: target.x - pivot.x, y: target.y - pivot.y };
	if (Math.hypot(grabLocal.x, grabLocal.y) < 1e-8 || Math.hypot(toCursor.x, toCursor.y) < 1e-8) return false;
	const grabWorld = rotateVec(grabLocal, getWorldAngle(obj.name));
	// Кратчайшее приращение не даёт скачка на границе -180/180 градусов.
	const delta = Math.atan2(grabWorld.x * toCursor.y - grabWorld.y * toCursor.x,
		grabWorld.x * toCursor.x + grabWorld.y * toCursor.y) * 180 / Math.PI;
	obj.localAngle += delta;
	return true;
}

function captureSceneTransforms() {
	return new Map(scene.sceneObjects.map(obj => [obj, { x: obj.localPosition.x, y: obj.localPosition.y, angle: obj.localAngle }]));
}

// Объекты, которые жест реально изменяет: перетаскиваемая цель и кости её IK-цепочки.
function getDragAffectedObjects() {
	return new Set([dragObject, ...dragIKChain].filter(Boolean));
}

// Один пакет после решения всей цепочки, а не событие на каждой итерации CCD.
function emitSceneTransformChanges(before, source = 'scene-drag', allowedObjects = null) {
	const changes = [];
	for (const obj of scene.sceneObjects) {
		const previous = before.get(obj);
		if (!obj.parent || !previous) continue;
		if (allowedObjects && !allowedObjects.has(obj)) continue; // Не записываем ключи объектам, которых жест не касался.
		for (const [propertyName, value, oldValue] of [
			['localPosition.x', obj.localPosition.x, previous.x],
			['localPosition.y', obj.localPosition.y, previous.y],
			['localAngle', obj.localAngle, previous.angle]
		]) {
			if (Number.isFinite(value) && Math.abs(value - oldValue) > 1e-8) changes.push({ objectName: obj.name, propertyName, value });
		}
	}
	if (changes.length) window.dispatchEvent(new CustomEvent('scene-objects-changed', { detail: { source, changes } }));
}

// === Рендер костей: линии от дочернего объекта к точке родителя ===
const boneColors = ['#FF4D4D', '#4DFF6A', '#4DA6FF', '#FFA500', '#7A4DFF', '#FFE14D',  '#4DFFE1', '#FF4DD2', '#B0FF4D', '#FF8C4D']; // Палитра из 10 цветов для подсветки костей под ключевые кадры.
let boneRenderVisible = true; // Флаг видимости линий костей на сцене.

// Возвращает множество имён объектов, у которых есть ключевой кадр под курсором playheadEl (config.currentTime).
function getObjectsWithKeyframeAtPlayhead() {
	const keyedObjects = new Set(); // Имена объектов с ключом в текущем времени таймлайна.
	const curves = window.animationData?.curves; // Полный список кривых редактируемой анимации.
	const buildObjectPath = window.AnimationBinding?.buildObjectPath; // Функция построения полного пути объекта сцены.
	if (!Array.isArray(curves) || !curves.length || !buildObjectPath) return keyedObjects;
	const currentTime = window.config?.currentTime ?? 0; // Текущее время под указателем playhead.
	const keyedPaths = []; // Пути кривых, у которых есть ключ в текущем времени.
	for (const curve of curves) {
		if (!curve?.path || !Array.isArray(curve.keys)) continue;
		if (curve.keys.some(key => Math.abs(key.time - currentTime) < 0.001)) keyedPaths.push(curve.path);
	}
	if (!keyedPaths.length) return keyedObjects;
	for (const obj of scene.sceneObjects) {
		if (!obj.parent) continue; // Корень-камера не является костью.
		const scenePath = buildObjectPath(obj); // Полный путь объекта в иерархии сцены.
		// Путь Unity может быть длиннее пути сцены (относительно корня Animator) — сравниваем хвост.
		if (keyedPaths.some(path => path === scenePath || path.endsWith('/' + scenePath))) keyedObjects.add(obj.name);
	}
	return keyedObjects;
}

// Индекс цвета кости: поднимаемся до точки ветвления, чтобы две ветки одного родителя (например руки) имели разные цвета.
function getBoneColorIndex(obj, byName, childrenByParent) {
	let branch = obj; // Основание ветки, чей индекс среди братьев определяет цвет всей цепи.
	const visited = new Set([obj.name]); // Защита от циклической иерархии.
	while (branch.parent && !visited.has(branch.parent)) {
		const siblings = childrenByParent.get(branch.parent) || []; // Дети текущего родителя.
		if (siblings.length > 1) break; // Точка ветвления найдена: индекс ветки среди братьев различает ветки.
		const parentObj = byName.get(branch.parent); // Родитель для подъёма по цепи.
		if (!parentObj) break;
		visited.add(parentObj.name);
		branch = parentObj;
	}
	const siblings = childrenByParent.get(branch.parent) || [branch]; // Братья основания ветки.
	const siblingIndex = Math.max(0, siblings.indexOf(branch)); // Порядковый номер ветки у общего родителя.
	return siblingIndex % boneColors.length;
}

// Рисует сплошные линии костей от дочернего объекта к точке родителя; окрашиваются кости, идущие ОТ объекта с ключом под playhead к его детям.
function renderBones() {
	if (!boneRenderVisible) return;
	const byName = new Map(scene.sceneObjects.map(o => [o.name, o])); // Быстрый доступ к объектам по имени.
	const childrenByParent = new Map(); // Списки детей для каждого родителя.
	for (const o of scene.sceneObjects) {
		if (!o.parent) continue;
		if (!childrenByParent.has(o.parent)) childrenByParent.set(o.parent, []);
		childrenByParent.get(o.parent).push(o);
	}
	const keyedObjects = getObjectsWithKeyframeAtPlayhead(); // Объекты с ключевым кадром под курсором таймлайна.
	ctx.save();
	ctx.setLineDash([]);
	for (const o of scene.sceneObjects) {
		if (!o.parent) continue; // Корень-камера не рисуется как кость.
		if (o.canMove !== false) continue; // Объекты с canMove==true — независимые, не кости: линию не рисуем.
		const parentObj = byName.get(o.parent); // Родительский объект кости.
		if (!parentObj || o.isActive === false || parentObj.isActive === false) continue;
		const childPos = getWorldPosition(o.name); // Мировая точка дочернего объекта.
		const parentPos = getWorldPosition(o.parent); // Мировая точка родителя.
		if (Math.hypot(childPos.x - parentPos.x, childPos.y - parentPos.y) < 1e-8) continue; // Совпадающие точки не дают линию.
		const hasKeyframe = keyedObjects.has(o.parent); // Ключ у родителя: подсвечиваем кость, идущую от него к этому ребёнку, а не входящую в него.
		ctx.strokeStyle = hasKeyframe ? boneColors[getBoneColorIndex(o, byName, childrenByParent)] : '#FFFFFF';
		ctx.lineWidth = (hasKeyframe ? 3 : 2) / viewPPU; // Толщина линии в экранных пикселях.
		ctx.beginPath();
		ctx.moveTo(parentPos.x, parentPos.y);
		ctx.lineTo(childPos.x, childPos.y);
		ctx.stroke();
	}
	ctx.restore();
}

// Переключает видимость линий костей и синхронизирует состояние кнопки таймлайна.
function setBoneRenderVisible(visible) {
	boneRenderVisible = Boolean(visible);
	toggleBoneRenderBtn?.setAttribute('aria-pressed', String(!boneRenderVisible));
	renderScene();
}
window.setBoneRenderVisible = setBoneRenderVisible;

// Экспортируем renderScene в window для доступа из animation-scene-binding.js
window.renderScene = renderScene;
function renderScene() {
	if (ctx == null) return;
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.save();
	ctx.translate(canvas.width / 2, canvas.height / 2);
	ctx.scale(viewPPU, -viewPPU); // Положительная ось Y направлена вверх, как в Unity.
	ctx.translate(-cameraPosition.x, -cameraPosition.y); // Сдвиг камеры: вся сцена движется противоположно камере, локальные координаты объектов не меняются.
	//Удалить объекты без родителя
	//scene.sceneObjects = scene.sceneObjects.filter(obj => !obj.parent || scene.sceneObjects.some(p => p.name === obj.parent));
	if (selectedObject != null && !scene.sceneObjects.find(obj => obj.name == selectedObject.name)) selectedObject = null;
	selectedObjects = selectedObjects.filter(obj => scene.sceneObjects.includes(obj)); // Убираем из выбора удалённые объекты.
	//Соритровка для рендера
	const sortedObjects = [...scene.sceneObjects].sort((a, b) => a.sortingOrder - b.sortingOrder);
	sortedObjects.forEach(o => {
		if (!o.texture || o.enabled === false || o.isActive === false || o.parent && sortedObjects.find(obj => obj.name === o.parent)?.isActive === false) return;
		const img = images[o.name];
		if (!img || !img.complete || img.naturalWidth == 0) return;
		const ppu = o.pixelPerUnit;
		const worldSize = { w: img.width / ppu, h: img.height / ppu };
		const worldPos = getWorldPosition(o.name);
		const worldAngle = getWorldAngle(o.name);

		ctx.save();
		ctx.translate(worldPos.x, worldPos.y);
		ctx.rotate(worldAngle * Math.PI / 180);
		ctx.scale(1, -1); // Изображение остаётся вертикально ориентированным в перевёрнутой мировой оси Y.
		ctx.drawImage(img, -o.pivotPoint.x * worldSize.w, -(1 - o.pivotPoint.y) * worldSize.h, worldSize.w, worldSize.h);
		ctx.restore();
	});

	// 1.5 Рисуем линии костей поверх спрайтов, но под обводкой выделения.
	renderBones();

	// 2. Рисуем обводку выбранных объектов ПОСЛЕ всех спрайтов → она будет сверху
	getSelectedObjects().forEach(selectionItem => {
		if (!selectionItem.parent) return;
		const img = images[selectionItem.name];
		if (img && img.complete) {
			const ppu = selectionItem.pixelPerUnit;
			const worldSize = { w: img.width / ppu, h: img.height / ppu };
			const worldPos = getWorldPosition(selectionItem.name);
			const worldAngle = getWorldAngle(selectionItem.name);
			ctx.save();
			ctx.translate(worldPos.x, worldPos.y);
			ctx.rotate(worldAngle * Math.PI / 180);
			ctx.scale(1, -1); // Контур использует ту же ориентацию, что и спрайт.
			ctx.strokeStyle = '#00FF23';
			ctx.lineWidth = 4 / viewPPU; // обводка в 2 пикселя экрана
			ctx.setLineDash([]);
			ctx.strokeRect(-selectionItem.pivotPoint.x * worldSize.w, -(1 - selectionItem.pivotPoint.y) * worldSize.h, worldSize.w, worldSize.h);
			ctx.restore();
		}
	});

	if (selectedObject && spriteScreenListeners[selectedObject.name]) spriteScreenListeners[selectedObject.name].onRender(selectedObject);

	// Рисуем точки привязки (pivot)
	scene.sceneObjects.forEach(o => {
		if (o.canChangePivot === false) return;
		const wp = getWorldPosition(o.name);
		const sx = wp.x;
		const sy = wp.y;
		ctx.fillStyle = selectedObjects.includes(o) ? 'red' : 'blue';
		ctx.beginPath();
		ctx.arc(sx, sy, (selectedObjects.includes(o) ? 6 : 4) / viewPPU, 0, Math.PI * 2);
		ctx.fill();
	});
	// ctx.fillStyle = 'green';
	// ctx.beginPath();
	// ctx.arc(lastMouseClickPoint.x, lastMouseClickPoint.y, 4 / viewPPU, 0, Math.PI * 2);
	// ctx.fill();
	ctx.restore(); // ← ВЫХОД из мировых координат (если вы делали save/translate/scale)
	// --- Линейка "1 метр" — UI-элемент в пикселях экрана ---
	const rulerLength = viewPPU * 3; // 1 метр = столько пикселей на экране при текущем зуме
	const rulerX = (canvas.width - rulerLength) / 2; // центрируем по горизонтали
	const rulerY = canvas.height - 10; // отступ снизу
	// Линия
	ctx.strokeStyle = '#000';
	ctx.lineWidth = 1;
	ctx.setLineDash([]);
	ctx.beginPath();
	ctx.moveTo(rulerX, rulerY);
	ctx.lineTo(rulerX + rulerLength, rulerY);
	ctx.stroke();
	// Засечки на концах
	ctx.beginPath();
	ctx.moveTo(rulerX, rulerY - 7);
	ctx.lineTo(rulerX, rulerY + 7);
	ctx.moveTo(rulerX + rulerLength, rulerY - 7);
	ctx.lineTo(rulerX + rulerLength, rulerY + 7);
	ctx.stroke();
	// Засечки по 10% от длины (внутри, между концами)
	const step = rulerLength * 0.1; // 10% от длины
	ctx.beginPath(); // начинаем новый путь для всех внутренних засечек
	for (let i = 1; i < 10; i++) { // от 1 до 9 (всего 9 засечек: 10%, 20%, ..., 90%)
		const x = rulerX + i * step;
		ctx.moveTo(x, rulerY - 5); // начало засечки
		ctx.lineTo(x, rulerY + 5); // конец засечки
	}
	ctx.stroke(); // рисуем все засечки разом
	// Подпись
	ctx.fillStyle = '#000';
	ctx.font = 'bold 14px Arial';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'bottom';
	ctx.fillText(tr('1 метр'), rulerX + rulerLength, rulerY - 8);

	ctx.restore();
}

//Показать только спрайты без точек
function renderSpritesToBase64(ignoreNameList = [], convertToPixel = [], alphaThreshold = 1, maxHeight = 1024, maxWidth = 1024) {
	convertedPoint = new Array(); // Сбросим/инициализируем
	const w = canvas.width * 2;
	const h = canvas.height * 2;
	// Экспорт строится в мировых координатах без камеры: панорамирование просмотра не должно влиять на результат.
	const viewPPU = 100; // Сбросить масштаб просмотра
	const off = document.createElement('canvas');
	off.width = w; off.height = h;
	const c = off.getContext('2d');
	c.clearRect(0, 0, w, h); c.save(); c.translate(w / 2, h / 2); // Центр канваса — центр мира (как в Unity)
	c.scale(viewPPU, -viewPPU); // Положительная ось Y направлена вверх.

	// 1. Создаем карту для быстрого доступа к объектам по имени
	// 2. Функция для рекурсивного или итеративного получения пути
	const map = new Map(scene.sceneObjects.map(obj => [obj.name, obj]));
	scene.sceneObjects.forEach(obj => {
		const pathParts = [];
		let current = obj;
		while (current) {
			pathParts.unshift(current.name); // Добавляем имя в начало массива
			current = map.get(current.parent); // Переходим к родителю
		}
		obj.path = pathParts.join('.');// 3. Записываем результат в свойство path через точку
	});
	const sortedObjects = [...scene.sceneObjects].sort((a, b) => a.sortingOrder - b.sortingOrder);
	sortedObjects.forEach(o => {
		const worldPos = getWorldPosition(o.name);
		if (convertToPixel.includes(o.name)) {
			let screenX = (w / 2) + worldPos.x * viewPPU;
			let screenY = (h / 2) - worldPos.y * viewPPU;
			convertedPoint.push({ name: o.name, rawX: screenX, rawY: screenY }); // Сохраняем "сырые" координаты до обрезки — позже скорректируем
		}
		console.log("renderSpritesToBase64: " + o.path);
		if (!o?.texture || o.enabled === false || o.isActive === false || !o.texture.startsWith('data:') || (o.parent && sortedObjects.find(obj => obj.name === o.parent)?.isActive === false)) return;
		if (ignoreNameList && ignoreNameList.findIndex(ignore => ignore == o.name || o.name.endsWith(ignore) || o.path.includes(ignore)) != -1) return;
		const img = images[o.name];
		if (!img || !img.complete) return;
		const ppu = o.pixelPerUnit || 100;
		const worldSize = { w: img.width / ppu, h: img.height / ppu };
		const worldAngle = getWorldAngle(o.name);
		c.save();
		c.translate(worldPos.x, worldPos.y);
		c.rotate(worldAngle * Math.PI / 180);
		c.scale(1, -1); // Сохраняет правильную ориентацию PNG в Unity-системе координат.
		c.drawImage(img, -o.pivotPoint.x * worldSize.w, -(1 - o.pivotPoint.y) * worldSize.h, worldSize.w, worldSize.h);
		c.restore();
	}); // Отрисовка спрайта
	c.restore();
	const imgData = c.getImageData(0, 0, w, h);
	const data = imgData.data;
	let minX = w, minY = h, maxX = -1, maxY = -1;
	for (let y = 0; y < h; y++) {
		const row = y * w * 4;
		for (let x = 0; x < w; x++) {
			const a = data[row + x * 4 + 3];
			if (a >= alphaThreshold) { // альфа
				if (x < minX) minX = x;
				if (y < minY) minY = y;
				if (x > maxX) maxX = x;
				if (y > maxY) maxY = y;
			}
		}
	}
	if (maxX < minX || maxY < minY) {// Поиск границ непустых пикселей по альфа-каналу
		const empty = document.createElement('canvas');
		empty.width = empty.height = 1;
		return { base64: empty.toDataURL('image/png').split(',')[1], points: convertedPoint };// Если всё прозрачно — вернуть 1x1 прозрачный PNG
	}
	const cropW = Math.min(maxX - minX + 1, maxWidth);
	const cropH = Math.min(maxY - minY + 1, maxHeight);
	const out = document.createElement('canvas');
	out.width = cropW;
	out.height = cropH;
	const outCtx = out.getContext('2d');
	outCtx.drawImage(off, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
	convertedPoint = convertedPoint.map(p => ({ name: p.name, x: Math.round(p.rawX - minX), y: Math.round(p.rawY - minY) }));
	const pointsAsObject = {};// --- ВАЖНО: Скорректировать сохранённые точки под обрезку ---
	convertedPoint.forEach(p => { pointsAsObject[p.name] = { x: p.x, y: p.y }; });// --- Преобразуем в объект с ключами по имени ---
	return { base64: out.toDataURL('image/png'), points: pointsAsObject };
}

//Найти объект под точкой
//Записать найденные объекты под точкой в список objectSelectionCandidates для переключения между нмими при нажатии в одной точке на экране.
//Таким образом мы имеем возможность выбирать задние объекты и переключаться между объектами, которые накладываются друг на друга 
function getObjectAtPoint(wx, wy, selectedObject = null) {
	lastMouseClickPoint.x = wx; lastMouseClickPoint.y = wy;
	const selectionRadius = 10 / viewPPU; // Радиус 10 экранных пикселей, в котором повторный клик считается нажатием в той же точке
	const selectionRadiusSquared = selectionRadius * selectionRadius; // Квадрат радиуса повторного выбора
	const distanceX = objectSelectionPoint ? wx - objectSelectionPoint.x : 0; // Смещение нового клика по оси X
	const distanceY = objectSelectionPoint ? wy - objectSelectionPoint.y : 0; // Смещение нового клика по оси Y
	const isRepeatedClick = objectSelectionPoint !== null && distanceX * distanceX + distanceY * distanceY <= selectionRadiusSquared; // Проверка близости двух последовательных кликов

	if (isRepeatedClick && objectSelectionCandidates.length > 0) {
		objectSelectionIndex = (objectSelectionIndex + 1) % objectSelectionCandidates.length;
		return objectSelectionCandidates[objectSelectionIndex];
	}
	const sortedForHit = [...scene.sceneObjects].sort((a, b) => (a.parent === "" ? 1 : 0) - (b.parent === "" ? 1 : 0) || b.sortingOrder - a.sortingOrder); // Объекты в порядке приоритета выбора
	objectSelectionCandidates = [];
	for (const sceneObject of sortedForHit) {
		if (!sceneObject.enabled || !sceneObject.isActive) continue;
		if (isHitTestPoint(wx, wy, sceneObject)) {
			objectSelectionCandidates.push(sceneObject);
		}
	}


	objectSelectionPoint = { x: wx, y: wy };
	objectSelectionIndex = 0;
	if (selectedObject != null && objectSelectionCandidates.includes(selectedObject)) {
		return selectedObject;
	}
	return objectSelectionCandidates[objectSelectionIndex] || scene.sceneObjects.find(o => o.parent == "");
}

function getObjectAtMouse(event, selectedObject = null) {
	const pointer = event.changedTouches?.[0] || event;
	if (!Number.isFinite(pointer.clientX) || !Number.isFinite(pointer.clientY)) return selectedObject;
	const mouseX = pointer.clientX;
	const mouseY = pointer.clientY;
	const rect = canvas.getBoundingClientRect();
	const mouseSx = (mouseX - rect.left) * (canvas.width / rect.width);
	const mouseSy = (mouseY - rect.top) * (canvas.height / rect.height);
	const { x: wx, y: wy } = screenToWorld(mouseSx, mouseSy); // Мировая точка под курсором с учётом камеры.
	return getObjectAtPoint(wx, wy, selectedObject); //Найти объект под курсором мыши
}

function isHitTestPoint(wx, wy, sceneObject) {
	if (sceneObject == null) return false;
	const img = images[sceneObject.name];
	if (!img || !img.complete) return false;
	const ppu = sceneObject.pixelPerUnit;
	const worldSize = { w: img.width / ppu, h: img.height / ppu };
	const wp = getWorldPosition(sceneObject.name);
	const wa = getWorldAngle(sceneObject.name);
	const delta = { x: wx - wp.x, y: wy - wp.y };
	const local = rotateVec(delta, -wa);
	const offsetX = -sceneObject.pivotPoint.x * worldSize.w;
	const offsetY = -sceneObject.pivotPoint.y * worldSize.h;
	return local.x >= offsetX && local.x <= offsetX + worldSize.w && local.y >= offsetY && local.y <= offsetY + worldSize.h;
}

function buildHierarchyUL(nodes) {
	const ul = document.createElement('ul');
	nodes.forEach(node => {
		const li = document.createElement('li');
		const span = document.createElement('span');// Создаем span для текста (кликабельный)
		span.className = "listObjectName";
		span.textContent = node.name;
		span.addEventListener('click', event => selectObject(node, event.ctrlKey || event.metaKey));// Ctrl+клик добавляет/убирает объект из множественного выбора
		// Добавляем span в li
		li.appendChild(span);
		if (node.comment) {
			const commentButton = document.createElement('span');// Квадратная кнопка просмотра описания объекта
			commentButton.className = "objectCommentButton";
			commentButton.textContent = "?";
			commentButton.setAttribute('data-tooltip', trLines(node.comment));// Описание показывается через tooltip.js
			commentButton.addEventListener('click', event => event.stopPropagation());// Клик по справке не должен выбирать объект
			li.appendChild(commentButton);
		}
		if (selectedObjects.some(item => item.name === node.name)) {
			span.classList.add('selected'); // Выделяем только имя объекта, без наследования вложенными элементами.
		}
		ul.appendChild(li);
		if (node.children.length > 0) {
			li.appendChild(buildHierarchyUL(node.children));
		}
	});
	return ul;
}

function refreshHierarchy() {
	hierarchyDiv.innerHTML = '';
	const tree = buildTree();
	const rootUL = buildHierarchyUL(tree);
	hierarchyDiv.appendChild(rootUL);
	if (scene.sceneObjects.length != 0) {//Сохранить позицию родителя для следующего обновления
		const parent = scene.sceneObjects.find(obj => obj.parent == "");
		if (parent) {
			// Сохраняем текущую позицию родителя, а не перезаписываем её
			if (lastParentPosition === null) {
				// Первая инициализация — запоминаем позицию из объекта
				lastParentPosition = { x: parent.localPosition.x, y: parent.localPosition.y };
			} else {
				// Восстанавливаем сохранённую позицию (если была изменена пользователем)
				parent.localPosition.x = lastParentPosition.x;
				parent.localPosition.y = lastParentPosition.y;
			}
		}
	}
}

function buildTree() {
	const byName = {};
	const tree = [];
	scene.sceneObjects.forEach(o => {
		byName[o.name] = { ...o, children: [] };
	});
	scene.sceneObjects.forEach(o => {
		if (o.parent && byName[o.parent]) {
			byName[o.parent].children.push(byName[o.name]);
		} else {
			tree.push(byName[o.name]);
		}
	});
	return tree;
}



// === ВНЕ ФУНКЦИИ: создаём шаблон и кэшируем элементы ===
// Глобальные переменные для кэширования
// Кэшируем ссылки на элементы один раз
const propertyInputs = {
	name: document.getElementById('propName'),
	posX: document.getElementById('propPosX'),
	posY: document.getElementById('propPosY'),
	angle: document.getElementById('propAngle'),
	angleSlider: document.getElementById('propAngleSlider'),
	globalAngle: document.getElementById('propGlobalAngle'), // поле глобального (мирового) угла выбранного объекта
	globalAngleSlider: document.getElementById('propGlobalAngleSlider'), // слайдер глобального угла выбранного объекта
	sortingOrder: document.getElementById('propSortingOrder'),
	pixelsPerUnit: document.getElementById('propPixelsPerUnit'),
	pivotX: document.getElementById('propPivotX'),
	pivotY: document.getElementById('propPivotY'),
	texture: document.getElementById('propTexture'),
	enabled: document.getElementById('propRenderEnabled'),
	isActive: document.getElementById('propGameObjActive'),
	componentProperties: document.getElementById('component-properties') // Контейнер дополнительных анимируемых свойств.
};

// Возвращает актуальный список выбранных объектов сцены (с запасным вариантом из selectedObject).
function getSelectedObjects() {
	const validSelection = selectedObjects.filter(obj => scene.sceneObjects.includes(obj)); // Выбранные объекты, которые ещё существуют в сцене.
	if (!validSelection.length && selectedObject && scene.sceneObjects.includes(selectedObject)) validSelection.push(selectedObject);
	return validSelection;
}

// Возвращает общее значение свойства выбранных объектов: mixed=true, если значения различаются.
function getSharedSelectionValue(getter) {
	const objects = getSelectedObjects(); // Объекты, для которых сравниваем значения.
	if (!objects.length) return { mixed: false, value: undefined };
	const firstValue = getter(objects[0]); // Эталонное значение первого выбранного объекта.
	const mixed = objects.some(obj => {
		const value = getter(obj); // Значение свойства очередного выбранного объекта.
		if (typeof firstValue === 'number' || typeof value === 'number') return Math.abs(Number(firstValue) - Number(value)) > 1e-6;
		return value !== firstValue;
	});
	return { mixed, value: firstValue };
}

// Заполняет поле инспектора: при разных значениях показывает "--" вместо значения.
function setMixedInputValue(input, shared, formatter = value => value) {
	if (!input) return;
	if (input.type !== 'checkbox' && document.activeElement === input) return; // Не перезаписываем поле, которое редактирует пользователь.
	input.classList.toggle('mixed-value', shared.mixed);
	if (shared.mixed) {
		input.value = '';
		input.placeholder = '--';
	} else {
		input.placeholder = '';
		input.value = formatter(shared.value);
	}
}

// Снимает признак смешанного значения с поля после редактирования пользователем.
function clearMixedValueState(input) {
	if (!input) return;
	input.classList.remove('mixed-value');
	input.placeholder = '';
}

// Применяет значение инспектора ко всем выбранным объектам и записывает ключи анимации для каждого.
function applyInspectorValueToSelection(setter, propertyName, permission = null) {
	let changed = false; // Признак того, что хотя бы один объект был изменён.
	getSelectedObjects().forEach(obj => {
		if (permission && obj[permission] === false) return;
		const value = setter(obj); // Новое значение свойства конкретного объекта.
		if (value === undefined) return;
		changed = true;
		if (propertyName) emitSceneObjectChange(obj, propertyName, value, 'properties-panel');
	});
	if (changed) renderScene();
	return changed;
}

// Обновляет все поля инспектора по текущему множественному выбору.
function refreshInspectorFields() {
	const objects = getSelectedObjects(); // Выбранные объекты для отображения в инспекторе.
	if (!objects.length) return;
	propertyInputs.name.textContent = objects.length > 1 ? `${tr("Выбрано объектов:")} ${objects.length}` : (objects[0].name || '');
	setMixedInputValue(propertyInputs.posX, getSharedSelectionValue(obj => Number(obj.localPosition?.x) || 0), value => Math.round(value * 100) / 100);
	propertyInputs.posX.disabled = objects.every(obj => !obj.canMove);
	setMixedInputValue(propertyInputs.posY, getSharedSelectionValue(obj => Number(obj.localPosition?.y) || 0), value => Math.round(value * 100) / 100);
	propertyInputs.posY.disabled = objects.every(obj => !obj.canMove);
	const sharedAngle = getSharedSelectionValue(obj => Number(obj.localAngle) || 0); // Общее значение угла выбранных объектов.
	setMixedInputValue(propertyInputs.angle, sharedAngle);
	propertyInputs.angle.disabled = objects.every(obj => !obj.canChangeLocalAngle);
	propertyInputs.angleSlider.classList.toggle('mixed-value', sharedAngle.mixed);
	propertyInputs.angleSlider.value = sharedAngle.mixed ? 0 : Math.round(sharedAngle.value);
	propertyInputs.angleSlider.disabled = objects.every(obj => !obj.canChangeLocalAngle);
	const sharedGlobalAngle = getSharedSelectionValue(obj => normalizeAngleDegrees(getWorldAngle(obj.name))); // Общее значение глобального угла выбранных объектов в диапазоне (-180, 180].
	setMixedInputValue(propertyInputs.globalAngle, sharedGlobalAngle, value => Math.round(value * 100) / 100);
	// Глобальный угол доступен, пока есть хоть один вращаемый объект в цепочке родителей (угол уйдёт родителю).
	propertyInputs.globalAngle.disabled = objects.every(obj => !resolveSceneDragObject(obj, true));
	propertyInputs.globalAngleSlider?.classList.toggle('mixed-value', sharedGlobalAngle.mixed);
	if (propertyInputs.globalAngleSlider) propertyInputs.globalAngleSlider.value = sharedGlobalAngle.mixed ? 0 : Math.round(sharedGlobalAngle.value);
	if (propertyInputs.globalAngleSlider) propertyInputs.globalAngleSlider.disabled = objects.every(obj => !resolveSceneDragObject(obj, true));
	setMixedInputValue(propertyInputs.sortingOrder, getSharedSelectionValue(obj => obj.sortingOrder || 0));
	setMixedInputValue(propertyInputs.pixelsPerUnit, getSharedSelectionValue(obj => obj.pixelPerUnit || 100));
	setMixedInputValue(propertyInputs.pivotX, getSharedSelectionValue(obj => obj.pivotPoint?.x || 0));
	propertyInputs.pivotX.disabled = objects.every(obj => !obj.canChangePivot);
	setMixedInputValue(propertyInputs.pivotY, getSharedSelectionValue(obj => obj.pivotPoint?.y || 0));
	propertyInputs.pivotY.disabled = objects.every(obj => !obj.canChangePivot);
	setMixedInputValue(propertyInputs.texture, getSharedSelectionValue(obj => obj.texture || ''));
	const sharedEnabled = getSharedSelectionValue(obj => Boolean(obj.enabled)); // Общее состояние видимости рендера.
	propertyInputs.enabled.checked = sharedEnabled.mixed ? false : sharedEnabled.value;
	propertyInputs.enabled.indeterminate = sharedEnabled.mixed;
	const sharedIsActive = getSharedSelectionValue(obj => Boolean(obj.isActive)); // Общее состояние активности объекта.
	propertyInputs.isActive.checked = sharedIsActive.mixed ? false : sharedIsActive.value;
	propertyInputs.isActive.indeterminate = sharedIsActive.mixed;
	renderComponentProperties(objects[0]);
}

// Отрисовывает дополнительные числовые свойства выбранных объектов в инспекторе (объединение свойств при множественном выборе).
function renderComponentProperties(sceneObj) {
	if (!propertyInputs.componentProperties) return;
	const selection = getSelectedObjects(); // Текущий множественный выбор сцены.
	const objectsForRender = selection.includes(sceneObj) && selection.length ? selection : (sceneObj ? [sceneObj] : []); // Объекты, чьи свойства показываем.
	const propertyEntries = new Map(); // Уникальные свойства по ключу "имя|тип компонента".
	objectsForRender.forEach(obj => {
		const componentProperties = Array.isArray(obj?.componentProperties) ? obj.componentProperties : []; // Список дополнительных свойств объекта.
		componentProperties.forEach(componentProperty => {
			const propertyName = componentProperty?.propertyName; // Имя дополнительного свойства из кривой Unity.
			if (!propertyName) return;
			const entryKey = `${propertyName}|${componentProperty.type || ''}`; // Ключ уникальности свойства и компонента.
			if (!propertyEntries.has(entryKey)) propertyEntries.set(entryKey, { propertyName, type: componentProperty.type || '', items: [] });
			propertyEntries.get(entryKey).items.push({ owner: obj, property: componentProperty });
		});
	});

	propertyInputs.componentProperties.innerHTML = '';
	propertyEntries.forEach(entry => {
		const propertyRow = document.createElement('div'); // Строка дополнительного свойства в инспекторе.
		const propertyLabel = document.createElement('label'); // Подпись с именем свойства.
		const propertyInput = document.createElement('input'); // Поле редактирования числового значения.
		propertyRow.style.display = 'grid';
		propertyRow.style.gridTemplateColumns = '55% 45%';
		propertyRow.style.alignItems = 'center';
		propertyLabel.textContent = entry.propertyName;
		propertyLabel.htmlFor = `component-property-${entry.propertyName}`;
		propertyInput.type = 'number';
		propertyInput.step = '0.01';
		propertyInput.id = `component-property-${entry.propertyName}`;
		propertyInput.className = "animate";
		const firstValue = Number(entry.items[0]?.property?.value); // Значение свойства у первого владельца.
		const isMixed = entry.items.length !== objectsForRender.length ||
			entry.items.some(item => !Number.isFinite(Number(item.property.value)) || Math.abs(Number(item.property.value) - firstValue) > 1e-6); // Признак разных значений или отсутствия свойства у части объектов.
		if (isMixed) {
			propertyInput.value = '';
			propertyInput.placeholder = '--';
			propertyInput.classList.add('mixed-value');
		} else {
			propertyInput.value = Number.isFinite(firstValue) ? firstValue : 0;
		}
		propertyInput.addEventListener('input', () => {
			const nextValue = Number(propertyInput.value); // Новое числовое значение дополнительного свойства.
			if (!Number.isFinite(nextValue)) return;
			entry.items.forEach(item => { // Применяем значение всем выбранным объектам, у которых есть это свойство.
				item.property.value = nextValue;
				emitSceneObjectChange(item.owner, entry.propertyName, nextValue, 'properties-panel', entry.type);
			});
			clearMixedValueState(propertyInput);
			renderScene();
		});
		propertyRow.append(propertyLabel, propertyInput);
		propertyInputs.componentProperties.appendChild(propertyRow);
	});
}

// Нормализует угол к диапазону (-180, 180] градусов для полей инспектора.
function normalizeAngleDegrees(angle) {
	let normalized = angle % 360; // остаток от полного оборота
	if (normalized > 180) normalized -= 360;
	if (normalized <= -180) normalized += 360;
	return normalized;
}

// Обновляет поле и слайдер Global Angle инспектора по текущему выбору объектов.
function refreshGlobalAngleField(forceUpdate = false) {
	if (!propertyInputs.globalAngle) return;
	const shared = getSharedSelectionValue(obj => normalizeAngleDegrees(getWorldAngle(obj.name))); // Общее нормализованное значение глобального угла.
	if (propertyInputs.globalAngleSlider && document.activeElement !== propertyInputs.globalAngleSlider) { // Не трогаем слайдер, который двигает пользователь.
		propertyInputs.globalAngleSlider.classList.toggle('mixed-value', shared.mixed);
		propertyInputs.globalAngleSlider.value = shared.mixed ? 0 : Math.round(shared.value);
	}
	if (!forceUpdate && document.activeElement === propertyInputs.globalAngle) return; // Не перезаписываем поле, которое редактирует пользователь.
	propertyInputs.globalAngle.classList.toggle('mixed-value', shared.mixed);
	propertyInputs.globalAngle.placeholder = shared.mixed ? '--' : '';
	propertyInputs.globalAngle.value = shared.mixed ? '' : Math.round(shared.value * 100) / 100;
}

// Применяет глобальный угол ко всем выбранным объектам: конвертирует в локальный и записывает ключи анимации.
// Если объекту запрещено вращаться (canChangeLocalAngle == false), угол передаётся ближайшему
// разрешённому родителю — так же, как при вращении мышью через resolveSceneDragObject.
function applyGlobalAngleToSelection(nextGlobalAngle) {
	let changed = false; // Признак того, что хотя бы один объект был изменён.
	const processedTargets = new Set(); // Уже повёрнутые объекты: несколько выбранных детей могут иметь общего родителя.
	getSelectedObjects().forEach(obj => {
		const rotationTarget = resolveSceneDragObject(obj, true); // Фактически вращаемый объект: сам объект или разрешённый родитель.
		if (!rotationTarget || processedTargets.has(rotationTarget.name)) return;
		processedTargets.add(rotationTarget.name);
		const parentWorldAngle = getWorldAngle(rotationTarget.parent); // Глобальный угол родительской цепочки вращаемого объекта.
		const nextLocalAngle = normalizeAngleDegrees(nextGlobalAngle - parentWorldAngle); // Локальный угол, дающий заданный глобальный.
		rotationTarget.localAngle = nextLocalAngle;
		changed = true;
		emitSceneObjectChange(rotationTarget, 'localAngle', nextLocalAngle, 'properties-panel');
	});
	if (changed) renderScene();
	const sharedLocalAngle = getSharedSelectionValue(obj => Number(obj.localAngle) || 0); // Общее локальное значение после пересчёта.
	setMixedInputValue(propertyInputs.angle, sharedLocalAngle);
	propertyInputs.angleSlider.classList.toggle('mixed-value', sharedLocalAngle.mixed);
	propertyInputs.angleSlider.value = sharedLocalAngle.mixed ? 0 : Math.round(sharedLocalAngle.value);
	clearMixedValueState(propertyInputs.globalAngle);
	clearMixedValueState(propertyInputs.globalAngleSlider);
}

// Настройка обработчиков событий один раз
let objectId = -1;

function emitSceneObjectChange(sceneObj, propertyName, value, source, componentType = '') { // Публикует событие об изменении свойства объекта сцены.
	if (!sceneObj || !propertyName) return;
	if (!sceneObj.parent) return; // Корневой объект не анимируется: панорамирование камеры живёт отдельно в cameraPosition.

	const sceneChangeEvent = new CustomEvent('scene-object-changed', {
		detail: {
			objectName: sceneObj.name,
			propertyName,
			componentType,
			value,
			source
		}
	}); // событие изменения свойства объекта сцены
	window.dispatchEvent(sceneChangeEvent);
}

propertyInputs.posX.addEventListener('input', () => {
	const nextValue = parseFloat(propertyInputs.posX.value); // Новое значение позиции X из поля инспектора.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.localPosition.x = nextValue; return nextValue; }, 'localPosition.x', 'canMove');
	clearMixedValueState(propertyInputs.posX);
});
propertyInputs.posY.addEventListener('input', () => {
	const nextValue = parseFloat(propertyInputs.posY.value); // Новое значение позиции Y из поля инспектора.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.localPosition.y = nextValue; return nextValue; }, 'localPosition.y', 'canMove');
	clearMixedValueState(propertyInputs.posY);
});
propertyInputs.angle.addEventListener('input', () => {
	const nextValue = parseFloat(propertyInputs.angle.value); // Новое значение угла из поля инспектора.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.localAngle = nextValue; return nextValue; }, 'localAngle', 'canChangeLocalAngle');
	propertyInputs.angleSlider.value = nextValue;
	clearMixedValueState(propertyInputs.angle);
	clearMixedValueState(propertyInputs.angleSlider);
	refreshGlobalAngleField();
});
propertyInputs.angleSlider.addEventListener('input', () => {
	const nextValue = Math.round(parseFloat(propertyInputs.angleSlider.value)); // Новое значение угла из слайдера инспектора.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.localAngle = nextValue; return nextValue; }, 'localAngle', 'canChangeLocalAngle');
	propertyInputs.angle.value = nextValue;
	clearMixedValueState(propertyInputs.angle);
	clearMixedValueState(propertyInputs.angleSlider);
	refreshGlobalAngleField();
});
propertyInputs.globalAngle?.addEventListener('input', () => { // Переводит введённый глобальный угол в локальный и записывает его в объект и анимацию.
	const nextGlobalAngle = parseFloat(propertyInputs.globalAngle.value); // Новое значение глобального угла из поля инспектора.
	if (!Number.isFinite(nextGlobalAngle)) return;
	applyGlobalAngleToSelection(nextGlobalAngle);
	refreshGlobalAngleField(); // Обновляем слайдер, числовое поле остаётся нетронутым пока в фокусе.
});
propertyInputs.globalAngle?.addEventListener('change', () => { // Нормализует введённое число после завершения редактирования (blur/Enter).
	refreshGlobalAngleField(true);
});
propertyInputs.globalAngleSlider?.addEventListener('input', () => { // Переводит глобальный угол из слайдера в локальный и записывает его в объект и анимацию.
	const nextGlobalAngle = Math.round(parseFloat(propertyInputs.globalAngleSlider.value)); // Новое значение глобального угла из слайдера инспектора.
	if (!Number.isFinite(nextGlobalAngle)) return;
	applyGlobalAngleToSelection(nextGlobalAngle);
	propertyInputs.globalAngle.value = nextGlobalAngle;
});
propertyInputs.sortingOrder.addEventListener('input', () => {
	const nextValue = parseInt(propertyInputs.sortingOrder.value); // Новое значение порядка сортировки.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.sortingOrder = nextValue; return nextValue; });
	clearMixedValueState(propertyInputs.sortingOrder);
});
propertyInputs.pixelsPerUnit.addEventListener('input', () => {
	const nextValue = parseFloat(propertyInputs.pixelsPerUnit.value); // Новое значение PPU из поля инспектора.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.pixelPerUnit = Math.max(50, Math.min(300, nextValue)); return obj.pixelPerUnit; });
	clearMixedValueState(propertyInputs.pixelsPerUnit);
});
propertyInputs.pivotX.addEventListener('input', () => {
	const nextValue = parseFloat(propertyInputs.pivotX.value); // Новое значение точки вращения X.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.pivotPoint.x = nextValue; return nextValue; }, null, 'canChangePivot');
	clearMixedValueState(propertyInputs.pivotX);
});
propertyInputs.pivotY.addEventListener('input', () => {
	const nextValue = parseFloat(propertyInputs.pivotY.value); // Новое значение точки вращения Y.
	if (!Number.isFinite(nextValue)) return;
	applyInspectorValueToSelection(obj => { obj.pivotPoint.y = nextValue; return nextValue; }, null, 'canChangePivot');
	clearMixedValueState(propertyInputs.pivotY);
});
propertyInputs.texture.addEventListener('input', () => {
	applyInspectorValueToSelection(obj => { obj.texture = propertyInputs.texture.value; return undefined; });
	clearMixedValueState(propertyInputs.texture);
	updateImageCache();
});
propertyInputs.enabled.addEventListener('input', () => {
	const nextValue = propertyInputs.enabled.checked; // Новое состояние видимости рендера.
	applyInspectorValueToSelection(obj => { obj.enabled = nextValue; return nextValue; }, 'enabled');
	propertyInputs.enabled.indeterminate = false;
});
propertyInputs.isActive.addEventListener('input', () => {
	const nextValue = propertyInputs.isActive.checked; // Новое состояние активности объекта.
	applyInspectorValueToSelection(obj => { obj.isActive = nextValue; return nextValue; }, 'isActive');
	propertyInputs.isActive.indeterminate = false;
});

document.getElementById('sceneFileInput').addEventListener('input', (fileEvent) => {
	const file = fileEvent.target.files[0];
	if (!file) return;
	const reader = new FileReader();
	reader.onload = event => {
		const base64 = event.target.result;
		// Обрезаем прозрачные края
		trimTransparentEdges(base64, 512, 1, 1, trimmedBase64 => {
			getSelectedObjects().forEach(obj => { obj.texture = trimmedBase64; }); // Заменяем текстуру всем выбранным объектам.
			propertyInputs.texture.value = trimmedBase64;
			clearMixedValueState(propertyInputs.texture);
			updateImageCache(); //Перезагрузка кэша с изображениями
			renderScene();
			fileEvent.target.value = ''; //Сбрасываем значение инпута, чтобы этот же файл можно было выбрать снова
		});
	};
	reader.onerror = () => { alert('Failed to read file.'); fileEvent.target.value = ''; };
	reader.readAsDataURL(file);
});


function trimTransparentEdges(base64, maxSize, step, padding, callback) {
	const img = new Image();
	img.src = base64;
	img.onload = () => {
		const canvas = document.createElement('canvas');
		const ctx = canvas.getContext('2d');
		// Проверка на слишком большое изображение
		if (img.width > maxSize * 2 || img.height > maxSize * 2) { // Рисуем уменьшенное изображение
			const scale = Math.min(maxSize / img.width, maxSize / img.height);
			canvas.width = Math.round(img.width * scale);
			canvas.height = Math.round(img.height * scale);
			ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; // Улучшаем качество масштабирования
			ctx.drawImage(img, 0, 0, canvas.width, canvas.height);// Рисуем в canvas
		} else {
			// Если уменьшение не нужно — рисуем оригинал
			canvas.width = img.width;
			canvas.height = img.height;
			ctx.drawImage(img, 0, 0);
		}
		const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
		const a = (x, y) => data[(y * width + x) * 4 + 3]; // alpha в точке (x,y)
		const findEdge = (start, end, step, getCoord) => {
			for (let i = start; i !== end; i += step) {
				for (let j = 0; j < (getCoord === 'x' ? height : width); j++) {
					if (a(getCoord === 'x' ? i : j, getCoord === 'x' ? j : i) > 10) return i;
				}
			}
			return getCoord === 'x' ? width : height;
		};
		let top = findEdge(0, height, step, 'y');
		let bottom = findEdge(height - 1, -1, -step, 'y') + 1;
		let left = findEdge(0, width, step, 'x');
		let right = findEdge(width - 1, -1, -step, 'x') + 1;
		console.log("findEdge: top: " + top + "; bottom: " + bottom + "; left: " + left + "; right: " + right);
		if (left >= right || top >= bottom) return callback(base64);
		//ДОБАВЛЯЕМ PADDING
		top = Math.max(0, top - padding);
		bottom = Math.min(height, bottom + padding);
		left = Math.max(0, left - padding);
		right = Math.min(width, right + padding);
		// Создаём canvas с учётом padding
		const trimmed = document.createElement('canvas');
		const tctx = trimmed.getContext('2d');
		trimmed.width = right - left;
		trimmed.height = bottom - top;
		// Рисуем с отступом: исходное изображение вставляется внутрь нового canvas
		tctx.drawImage(canvas, left, top, right - left, bottom - top, 0, 0, trimmed.width, trimmed.height);
		callback(trimmed.toDataURL('image/png'));
	};
	img.onerror = () => callback(base64);
}




//ВЫБРАТЬ ОБЪЕКТ
// addToSelection=true (Ctrl/Cmd/Shift+клик) добавляет объект к выбору или убирает его из множественного выбора.
function selectObject(obj, addToSelection = false) {
	if (selectedObject && spriteScreenListeners[selectedObject.name]) spriteScreenListeners[selectedObject.name].onInactive(selectedObject);
	if (objectMenuButton) objectMenuButton.style.visibility = obj ? 'visible' : 'hidden'; // Кнопка ☰ показывается только при выбранном объекте.
	if (!obj) {
		selectedObjects = [];
		window.selectedObjects = selectedObjects;
		selectedObject = null;
		propertiesDiv.style.display = 'none';
		window.selectedObject = null; // Экспортируем в window
		window.dispatchEvent(new CustomEvent('scene-selection-changed')); // Уведомляем таймлайн о смене выбора объектов.
		return;
	}
	let sceneObj = scene.sceneObjects.find(item => item === obj); // Реальный объект сцены вместо копии из дерева иерархии.
	if (!sceneObj) sceneObj = scene.sceneObjects.find(item => item.name === obj.name);
	if (!sceneObj) {
		console.warn("selectObject: NULL - объект не найден");
		return;
	}
	if (addToSelection) {
		const selectionIndex = selectedObjects.indexOf(sceneObj); // Позиция объекта в текущем множественном выборе.
		if (selectionIndex !== -1) {
			selectedObjects.splice(selectionIndex, 1); // Повторный Ctrl+клик убирает объект из выбора.
			if (selectedObject === sceneObj) selectedObject = selectedObjects[selectedObjects.length - 1] || null;
		} else {
			selectedObjects.push(sceneObj);
			selectedObject = sceneObj;
		}
	} else {
		selectedObjects = [sceneObj];
		selectedObject = sceneObj;
	}
	window.selectedObjects = selectedObjects;
	if (!selectedObject) { // Множественный выбор опустел — скрываем инспектор.
		if (objectMenuButton) objectMenuButton.style.visibility = 'hidden';
		propertiesDiv.style.display = 'none';
		window.selectedObject = null;
		refreshHierarchy();
		renderScene();
		window.dispatchEvent(new CustomEvent('scene-selection-changed'));
		return;
	}
	objectId = scene.sceneObjects.indexOf(selectedObject);
	window.selectedObject = selectedObject; // Экспортируем в window для animation-binding
	if (spriteScreenListeners[selectedObject.name]) spriteScreenListeners[selectedObject.name].onSelect(selectedObject);
	propertiesDiv.style.display = 'block';
	refreshInspectorFields();
	refreshHierarchy();
	renderScene();
	window.dispatchEvent(new CustomEvent('scene-selection-changed'));
}

function selectObjectByName(path) {
	objectId = scene.sceneObjects.findIndex(obj => path.endsWith(obj.name));
	if (objectId != -1) { selectObject(scene.sceneObjects[objectId]); } else { selectObject(null); renderScene(); }
}

//const addButton = document.getElementById('add-object');
//addButton.addEventListener('click', addObject); <button id="add-object" style="margin-top: 10px;">Добавить Объект</button>
function addObject() {
	const name = prompt('Enter object name:');
	if (!name || scene.sceneObjects.find(o => o.name === name)) {
		alert('Invalid or duplicate name.');
		return;
	}
	const parent = prompt('Enter parent name (or empty for root):');
	scene.addObject(name, parent || '', '');
	updateImageCache();
	refreshHierarchy();
	renderScene();
}


// ——— МЕНЮ ДЕЙСТВИЙ ОБЪЕКТА (кнопка ☰ рядом с propName) ———
const objectMenuElement = document.getElementById('objectMenu'); // Выпадающее меню действий выбранного объекта.
const objectMenuButton = document.getElementById('propMenuBtn'); // Кнопка ☰ для открытия меню действий объекта.
if (objectMenuButton && !selectedObject) objectMenuButton.style.visibility = 'hidden'; // До выбора объекта кнопка меню скрыта.

//Показать или скрыть меню действий выбранного объекта по нажатию на кнопку ☰
function toggleObjectMenu(event) {
	event?.stopPropagation();
	if (!objectMenuElement || !objectMenuButton) return;
	if (!selectedObject) { alert(tr('Сначала выберите объект на сцене')); return; }
	if (objectMenuElement.style.display != 'none') { hideObjectMenu(); return; }
	const renameButton = objectMenuElement.querySelector('button'); // Пункт "Переименовать": доступен только для одиночного выбора.
	if (renameButton) renameButton.disabled = getSelectedObjects().length > 1;
	objectMenuElement.style.display = 'block';
	const buttonRect = objectMenuButton.getBoundingClientRect(); // Координаты кнопки для размещения меню под ней.
	objectMenuElement.style.left = Math.max(4, Math.min(buttonRect.left, window.innerWidth - objectMenuElement.offsetWidth - 4)) + 'px';
	objectMenuElement.style.top = (buttonRect.bottom + 2) + 'px';
}

//Скрыть меню действий объекта
function hideObjectMenu() {
	if (objectMenuElement) objectMenuElement.style.display = 'none';
}

//Закрыть меню при клике вне кнопки ☰ и самого меню, а также по клавише Escape
document.addEventListener('click', (event) => {
	if (!objectMenuElement || objectMenuElement.style.display == 'none') return;
	if (objectMenuElement.contains(event.target) || objectMenuButton?.contains(event.target)) return;
	hideObjectMenu();
});
document.addEventListener('keydown', (event) => {
	if (event.key == 'Escape') hideObjectMenu();
});

//Собрать имена выбранных объектов и всех их потомков в иерархии сцены
function collectSceneObjectNamesWithDescendants(rootObjects) {
	const names = new Set(rootObjects.map(obj => obj.name));
	let foundNewChild = true;
	while (foundNewChild) {
		foundNewChild = false;
		scene.sceneObjects.forEach(child => {
			if (names.has(child.parent) && !names.has(child.name)) {
				names.add(child.name);
				foundNewChild = true;
			}
		});
	}
	return names;
}

//Переименовать выбранный объект сцены и обновить пути кривых анимации и список экспорта
function renameSelectedObject() {
	hideObjectMenu();
	const obj = selectedObject;
	if (!obj) { alert(tr('Сначала выберите объект на сцене')); return; }
	if (!obj.parent) { alert(tr('Корневой объект нельзя переименовать')); return; }
	if (getSelectedObjects().length > 1) { alert(tr('Переименование доступно только для одного выбранного объекта')); return; }
	const oldName = obj.name; // Текущее имя объекта до переименования.
	const newName = prompt(tr('Новое имя объекта:'), oldName)?.trim();
	if (!newName || newName == oldName) return;
	if (newName.includes('.')) { alert(tr('Имя объекта не должно содержать точку "."')); return; }
	if (scene.sceneObjects.some(o => o.name == newName)) { alert(tr('Объект с таким именем уже существует!')); return; }
	const oldPath = window.AnimationBinding?.buildObjectPath?.(obj) || oldName; // Старый полный путь объекта в иерархии сцены.
	obj.name = newName;
	scene.sceneObjects.forEach(child => { if (child.parent == oldName) child.parent = newName; }); // Дочерние объекты переносятся к новому имени родителя.
	const newPath = window.AnimationBinding?.buildObjectPath?.(obj) || newName; // Новый полный путь объекта после переименования.
	//Обновить пути кривых анимации, которые ссылаются на объект или его потомков
	const renameCurvePath = (path) => {
		if (!path) return path;
		if (path == oldPath) return newPath;
		if (path.startsWith(oldPath + '/')) return newPath + path.slice(oldPath.length);
		if (path.endsWith('/' + oldPath)) return path.slice(0, path.length - oldPath.length) + newPath;
		const nestedIndex = path.indexOf('/' + oldPath + '/');
		if (nestedIndex != -1) return path.slice(0, nestedIndex + 1) + newPath + path.slice(nestedIndex + 1 + oldPath.length);
		return path;
	};
	const curves = (typeof sourceAnimationCurves !== 'undefined' && sourceAnimationCurves) || window.animationData?.curves || []; // Полный список кривых редактируемого клипа.
	curves.forEach(curve => { curve.path = renameCurvePath(curve.path); });
	//Обновить выделение ключей: trackId имеет формат "path|type|propertyName" и зависит от пути объекта
	if (typeof selectedKeyframes !== 'undefined') {
		selectedKeyframes.forEach(key => {
			const parts = (key.trackId || '').split('|'); // Сегменты идентификатора трека выделенного ключа.
			const renamedPath = renameCurvePath(parts[0]);
			if (renamedPath != parts[0]) {
				parts[0] = renamedPath;
				key.trackId = parts.join('|');
			}
		});
	}
	//Обновить имя в списке созданных объектов, подлежащих экспорту в JSON
	if (typeof createdSceneObjectNames !== 'undefined' && createdSceneObjectNames.has(oldName)) {
		createdSceneObjectNames.delete(oldName);
		createdSceneObjectNames.add(newName);
	}
	if (Array.isArray(window.animationData?.newObjects)) {
		window.animationData.newObjects.forEach(item => {
			if (item.name == oldName) item.name = newName;
			if (item.parent == oldName) item.parent = newName;
		});
	}
	//Перенести слушатели событий и кэш изображений на новое имя объекта
	if (spriteScreenListeners[oldName]) {
		spriteScreenListeners[newName] = spriteScreenListeners[oldName];
		delete spriteScreenListeners[oldName];
	}
	if (images[oldName]) {
		images[newName] = images[oldName];
		delete images[oldName];
	}
	if (lastImageCache[oldName] !== undefined) {
		lastImageCache[newName] = lastImageCache[oldName];
		delete lastImageCache[oldName];
	}
	updateImageCache();
	selectObject(obj);
	if (typeof applyTimelineSearchFilter === 'function') applyTimelineSearchFilter(typeof currentTimelineSearchText !== 'undefined' ? currentTimelineSearchText : '');
	if (typeof recordHistory === 'function') recordHistory(tr('Переименование объекта'));
}

//Удалить выбранные объекты сцены вместе с потомками и их кривыми анимации
function deleteSelectedObject() {
	hideObjectMenu();
	const selection = getSelectedObjects();
	if (!selection.length) { alert(tr('Сначала выберите объект на сцене')); return; }
	const roots = selection.filter(obj => obj.parent); // Корневой объект не удаляется: он управляет панорамированием камеры.
	if (!roots.length) { alert(tr('Корневой объект нельзя удалить')); return; }
	const removedNames = collectSceneObjectNamesWithDescendants(roots);
	const confirmText = roots.length == 1
		? tr('Удалить объект "') + roots[0].name + '"' + (removedNames.size > 1 ? tr(' и его дочерние объекты (') + (removedNames.size - 1) + ')' : '') + '?'
		: tr('Удалить выбранные объекты (') + removedNames.size + tr(') вместе с дочерними?');
	if (!confirm(confirmText)) return;
	const removedPaths = scene.sceneObjects.filter(o => removedNames.has(o.name)).map(o => window.AnimationBinding?.buildObjectPath?.(o) || o.name); // Полные пути удаляемых объектов.
	const parentName = roots[0].parent; // Имя родителя, который будет выбран после удаления.
	//Удалить кривые анимации, которые ссылаются на удаляемые объекты
	const isRemovedCurvePath = (path) => !!path && removedPaths.some(removedPath => path == removedPath || path.startsWith(removedPath + '/') || path.endsWith('/' + removedPath) || path.includes('/' + removedPath + '/'));
	const removeCurve = (curve) => !isRemovedCurvePath(curve.path); // Предикат исключения кривых удаляемых объектов.
	if (typeof sourceAnimationCurves !== 'undefined') sourceAnimationCurves = sourceAnimationCurves.filter(removeCurve);
	if (window.animationData?.curves) window.animationData.curves = window.animationData.curves.filter(removeCurve);
	if (typeof filteredAnimationCurves !== 'undefined') filteredAnimationCurves = filteredAnimationCurves.filter(removeCurve);
	if (typeof selectedKeyframes !== 'undefined') selectedKeyframes = selectedKeyframes.filter(key => !isRemovedCurvePath((key.trackId || '').split('|')[0])); // trackId имеет формат "path|type|propertyName".
	//Убрать объекты из списка созданных для экспорта и из newObjects клипа
	if (typeof createdSceneObjectNames !== 'undefined') removedNames.forEach(name => createdSceneObjectNames.delete(name));
	if (Array.isArray(window.animationData?.newObjects)) {
		window.animationData.newObjects = window.animationData.newObjects.filter(item => !removedNames.has(item.name) && !removedNames.has(item.parent));
	}
	//Удалить объекты из сцены и очистить их кэш
	removedNames.forEach(name => {
		scene.removeObject(name);
		delete images[name];
		delete lastImageCache[name];
		delete spriteScreenListeners[name];
	});
	selectedObjects = selectedObjects.filter(o => !removedNames.has(o.name));
	window.selectedObjects = selectedObjects;
	if (selectedObject && removedNames.has(selectedObject.name)) {
		selectedObject = selectedObjects[selectedObjects.length - 1] || null;
		window.selectedObject = selectedObject;
	}
	objectId = selectedObject ? scene.sceneObjects.indexOf(selectedObject) : -1;
	if (selectedObject) {
		selectObject(selectedObject);
	} else {
		selectObjectByName(parentName);
	}
	if (typeof applyTimelineSearchFilter === 'function') applyTimelineSearchFilter(typeof currentTimelineSearchText !== 'undefined' ? currentTimelineSearchText : '');
	if (typeof recordHistory === 'function') recordHistory(tr('Удаление объекта'));
}


canvas.addEventListener('mousedown', (event) => {
	if (event.button !== 0 && event.button !== 1) return;
	event.preventDefault();
	startMove(event, event.button == 1);
});
canvas.addEventListener('touchstart', (event) => {
	event.preventDefault();
	const touch = event.touches[0];
	startMove(touch, 2 <= event.touches.length);
}, { passive: false });

// Если действие запрещено, поднимаемся до ближайшего разрешённого родителя.
// Корень не перетаскивается как объект: жест на нём превращается в панорамирование камеры.
function resolveSceneDragObject(obj, rotateOnly = false, allowIKRotation = false) {
	const permission = rotateOnly ? 'canChangeLocalAngle' : 'canMove';
	const byName = new Map(scene.sceneObjects.map(item => [item.name, item]));
	const visited = new Set();
	while (obj && !visited.has(obj)) {
		visited.add(obj);
		if (rotateOnly && !obj.parent) return null;
		// Запрет локального сдвига не запрещает вращать эту же кость посредством IK.
		if (obj[permission] !== false || (allowIKRotation && obj.parent && obj.canChangeLocalAngle !== false)) return obj;
		obj = byName.get(obj.parent);
	}
	return null;
}

// Начинает панорамирование камеры: запоминает стартовые точки и не трогает выбор объектов.
function beginCameraDrag(mouseSx, mouseSy) {
	isDraggingCamera = true;
	dragObject = null;
	dragStartCameraPos = { x: cameraPosition.x, y: cameraPosition.y };
	dragStartCameraMouseScreen = { x: mouseSx, y: mouseSy };
	checkObjectByCursorOnMouseUp = false; // Отпускание после панорамирования не должно менять выбор.
}

function startMove(event, cameraMove) {
	if (isScenePointerDown || isDragging || isDraggingPivot || isDraggingCamera) mouseUp({ type: 'touchcancel' });
	dragSelectionToRestore = null;
	isScenePointerDown = true;
	dragIKChain = [];
	dragRotateOnly = false;
	dragHasMoved = false;
	const mouseX = event.clientX;
	const mouseY = event.clientY;
	dragStartMouseClient = { x: mouseX, y: mouseY }; // Запоминаем точку нажатия, чтобы мерить порог движения в экранных пикселях.
	const rect = canvas.getBoundingClientRect();
	const mouseSx = (mouseX - rect.left) * (canvas.width / rect.width);
	const mouseSy = (mouseY - rect.top) * (canvas.height / rect.height);
	const { x: wx, y: wy } = screenToWorld(mouseSx, mouseSy); // Мировая точка под курсором с учётом камеры.
	if (cameraMove) { // Колесо мыши или два пальца: двигаем камеру, выбранные объекты остаются выбранными.
		beginCameraDrag(mouseSx, mouseSy);
		return;
	}
	const additiveSelection = !!(event.ctrlKey || event.metaKey || event.shiftKey); // Ctrl/Cmd/Shift+клик — множественный выбор прямо на сцене.
	let pivotHitObject = null;// Check for pivot hit on any object
	// const sortedForHit = [...scene.sceneObjects].sort((a, b) => (a.parent === "" ? 1 : 0) - (b.parent === "" ? 1 : 0) || b.sortingOrder - a.sortingOrder);
	// for (const o of sortedForHit) {
	// 	if (o.canChangePivot) {
	// 		const pivot = getWorldPosition(o.name);
	// 		const dist = Math.sqrt((wx - pivot.x) ** 2 + (wy - pivot.y) ** 2);
	// 		if (dist < 10 / viewPPU) {
	// 			pivotHitObject = o;
	// 			break;
	// 		}
	// 	}
	// }
	if (!additiveSelection && selectedObject && selectedObject.canChangePivot) { // С модификатором выбора клик не должен начинать перетаскивание pivot.
		const pivot = getWorldPosition(selectedObject.name);
		const dist = Math.sqrt((wx - pivot.x) ** 2 + (wy - pivot.y) ** 2);
		if (dist < 10 / viewPPU) {
			pivotHitObject = selectedObject;
		}
	}
	if (pivotHitObject) {
		if (pivotHitObject !== selectedObject) selectObject(pivotHitObject);
		isDraggingPivot = true;
		dragObject = pivotHitObject;
		dragStartMouseWorld = { x: wx, y: wy };
		dragStartWorldPos = getWorldPosition(pivotHitObject.name);
		dragStartWorldAngle = getWorldAngle(pivotHitObject.name);
		const o = dragObject;
		const img = images[o.name];
		if (!img || !img.complete) {
			isDraggingPivot = false;
			return;
		}
		const ppu = o.pixelPerUnit;
		const worldSize = { w: img.width / ppu, h: img.height / ppu };
		dragStartSize = worldSize;
		const offset = { x: -o.pivotPoint.x * worldSize.w, y: (1 - o.pivotPoint.y) * worldSize.h };
		const rotatedOffset = rotateVec(offset, dragStartWorldAngle); // Смещение верхнего левого угла в Unity-системе координат.
		dragStartTopLeft = { x: dragStartWorldPos.x + rotatedOffset.x, y: dragStartWorldPos.y + rotatedOffset.y };
		dragStartLocalPos = { x: o.localPosition.x, y: o.localPosition.y }; // Сохраняем исходную локальную позицию для canMove===false
		scene.sceneObjects.forEach(child => {
			if (spriteScreenListeners[child.name]) { spriteScreenListeners[child.name].onScenePivotPointStartDrag(event, selectedObject); }
		});
		return;
	}

	// If no pivot hit, check for object body hit
	let hit = null;
	checkObjectByCursorOnMouseUp = false;
	if (isHitTestPoint(wx, wy, selectedObject)) {
		checkObjectByCursorOnMouseUp = true;
	} else {
		hit = getObjectAtMouse(event, selectedObject); //Найти объект под курсором мыши
		if (hit) {
			selectObject(hit, additiveSelection); // Ctrl/Cmd/Shift добавляет объект к выбору или убирает его из множественного выбора.
		}
	}
	if (hit == null) hit = selectedObject;
	if (hit == null) hit = scene.sceneObjects.find(o => o.parent == "");
	if (hit && !hit.parent) { // Корень или пустое место: панорамируем камеру, корень сохраняет свои локальные координаты.
		beginCameraDrag(mouseSx, mouseSy);
		return;
	}
	if (hit) {
		const rotateOnly = !!event.shiftKey && !!hit.parent;
		const allowIKRotation = sceneIK.enabled && !!hit.parent && !rotateOnly;
		const originalHit = hit;
		hit = resolveSceneDragObject(hit, rotateOnly, allowIKRotation);
		if (!hit) return;
		if (!hit.parent) { // Жест поднялся до корня: вместо сдвига корня панорамируем камеру.
			beginCameraDrag(mouseSx, mouseSy);
			return;
		}
		if (hit !== originalHit) dragSelectionToRestore = originalHit;
		if (hit !== selectedObject) {
			selectObject(hit, additiveSelection); // Инспектор и обработчики жеста относятся к реально изменяемому объекту.
		}
		// Режим фиксируется в начале жеста. Shift имеет приоритет над Ctrl.
		dragRotateOnly = !!event.shiftKey && !!hit.parent;
		dragIKEnabled = sceneIK.enabled && !!hit.parent && !event.shiftKey;
		dragPreserveWorldAngle = !!event.ctrlKey || hit.canMove || sceneIK.preserveWorldAngle;
		dragStartWorldAngle = getWorldAngle(hit.name);
		const hitWorldPos = getWorldPosition(hit.name);
		dragGrabLocal = rotateVec({ x: wx - hitWorldPos.x, y: wy - hitWorldPos.y }, -dragStartWorldAngle);
		const ikChain = dragIKEnabled ? createIKChain(hit) : [];
		const canRotateGrabPoint = dragIKEnabled && !dragPreserveWorldAngle && hit.canChangeLocalAngle !== false && Math.hypot(dragGrabLocal.x, dragGrabLocal.y) > 1e-8;
		// Разрешения проверяем уже у фактической цели жеста, после перехода к родителю.
		if (dragRotateOnly) {
			if (hit.canChangeLocalAngle === false || Math.hypot(dragGrabLocal.x, dragGrabLocal.y) < 1e-8) return;
		} else if (hit.canMove === false && !ikChain.length && !canRotateGrabPoint) return;
		if (hit.parent && window.config?.playing) window.togglePlayback?.();
		if (hit.parent) window.dispatchEvent(new CustomEvent('scene-drag-started'));
		isDragging = true;
		dragObject = hit;
		dragIKChain = ikChain;
		dragStartMouseWorld = { x: wx, y: wy };
		dragStartWorldPos = getWorldPosition(hit.name);
		dragStartLocalPos = { x: hit.localPosition.x, y: hit.localPosition.y }; // Сохраняем исходную локальную позицию перед drag для объектов с canMove===false
		if (selectedObject) {
			if (spriteScreenListeners[selectedObject.name]) spriteScreenListeners[selectedObject.name].onStartDrag(event, selectedObject);
			scene.sceneObjects.forEach(child => {
				if (spriteScreenListeners[child.name]) { spriteScreenListeners[child.name].onSceneStartDrag(event, selectedObject); }
			});
		}
	}
}

window.addEventListener('mousemove', (event) => {
	mouseMove(event, event.shiftKey);
});
canvas.addEventListener('touchmove', (event) => {
	event.preventDefault();
	const touch = event.touches[0];
	mouseMove(touch);
}, { passive: false });

function mouseMove(event, shiftKey = false) {
	if (!isDragging && !isDraggingPivot && !isDraggingCamera) return;
	const mouseX = event.clientX;
	const mouseY = event.clientY;
	const rect = canvas.getBoundingClientRect();
	const mouseSx = (mouseX - rect.left) * (canvas.width / rect.width);
	const mouseSy = (mouseY - rect.top) * (canvas.height / rect.height);
	if (isDraggingCamera) { // Панорамирование камеры: сцена следует за курсором, координаты объектов и выбор не меняются.
		cameraPosition.x = dragStartCameraPos.x - (mouseSx - dragStartCameraMouseScreen.x) / viewPPU;
		cameraPosition.y = dragStartCameraPos.y + (mouseSy - dragStartCameraMouseScreen.y) / viewPPU;
		renderScene();
		return;
	}
	const { x: wx, y: wy } = screenToWorld(mouseSx, mouseSy); // Мировая точка под курсором с учётом камеры.

	if (isDragging) {
		const mouseDeltaX = wx - dragStartMouseWorld.x;
		const mouseDeltaY = wy - dragStartMouseWorld.y;
		const newWorldPos = {
			x: dragStartWorldPos.x + mouseDeltaX,
			y: dragStartWorldPos.y + mouseDeltaY
		};

		// Клик без реального движения курсора не должен двигать объект и создавать ключевые кадры.
		if (!dragHasMoved && Math.hypot(mouseX - dragStartMouseClient.x, mouseY - dragStartMouseClient.y) < dragMoveThresholdPx) return;
		dragHasMoved = true;
		const before = captureSceneTransforms();
		if (dragRotateOnly) {
			rotateSceneObjectToCursor(dragObject, { x: wx, y: wy }, dragGrabLocal);
			emitSceneTransformChanges(before, 'scene-drag', getDragAffectedObjects());
			renderScene();
			return; // Даже при вырожденной цели нельзя переходить к переносу или IK родителей.
		}
		const solved = dragIKEnabled && solveSceneIK(dragObject, { x: wx, y: wy }, dragIKChain, {
			grabLocal: dragGrabLocal,
			preserveWorldAngle: dragPreserveWorldAngle,
			worldAngle: dragStartWorldAngle
		});
		if (!solved && dragObject.canMove !== false) {
			const parentPos = getWorldPosition(dragObject.parent);
			const parentAngle = getWorldAngle(dragObject.parent);
			const newLocalPos = rotateVec({ x: newWorldPos.x - parentPos.x, y: newWorldPos.y - parentPos.y }, -parentAngle);
			dragObject.localPosition.x = newLocalPos.x;
			dragObject.localPosition.y = newLocalPos.y;
		}
		emitSceneTransformChanges(before, 'scene-drag', getDragAffectedObjects());
		renderScene();
	} else if (isDraggingPivot) {
		const mouseDeltaX = wx - dragStartMouseWorld.x;
		const mouseDeltaY = wy - dragStartMouseWorld.y;
		const newWorldPos = {
			x: dragStartWorldPos.x + mouseDeltaX,
			y: dragStartWorldPos.y + mouseDeltaY
		};

		const deltaToTopLeft = {
			x: dragStartTopLeft.x - newWorldPos.x,
			y: dragStartTopLeft.y - newWorldPos.y
		};
		const newOffset = rotateVec(deltaToTopLeft, -dragStartWorldAngle);

		let newPivotX = -newOffset.x / dragStartSize.w;
		let newPivotY = 1 - newOffset.y / dragStartSize.h;

		const o = dragObject;
		o.pivotPoint.x = newPivotX;
		o.pivotPoint.y = newPivotY;

		// Update localPosition to match newWorldPos
		const parentPos = getWorldPosition(o.parent);
		const parentAngle = getWorldAngle(o.parent);
		const deltaLocal = {
			x: newWorldPos.x - parentPos.x,
			y: newWorldPos.y - parentPos.y
		};
		const newLocalPos = rotateVec(deltaLocal, -parentAngle);
		if (dragObject.localAngle == 0 && !shiftKey) { //Оставлять объекты на месте, только если родительский объект не имеет угла наклона
			scene.sceneObjects.forEach(child => { //Двигать дочерние объекты в обратную сторону, когда курсор мыши перемещает точку вращения у родительского объекта
				if (child.parent != "" && child.parent == dragObject.name && child.name != dragObject.name) { //Таким образом объекты на экране остаются на месте, когда мы двигаем опорную точку
					child.localPosition.x = Math.round((parseFloat(child.localPosition.x) + parseFloat(dragObject.localPosition.x) - newLocalPos.x) / 0.0001) * 0.0001;
					child.localPosition.y = Math.round((parseFloat(child.localPosition.y) + parseFloat(dragObject.localPosition.y) - newLocalPos.y) / 0.0001) * 0.0001;
				}
			});
		}
		o.localPosition.x = newLocalPos.x;
		o.localPosition.y = newLocalPos.y;

		renderScene();
		if (selectedObject && spriteScreenListeners[selectedObject.name]) spriteScreenListeners[selectedObject.name].onDrag(event, selectedObject);
	}

};


window.addEventListener('mouseup', mouseUp);
window.addEventListener('blur', mouseUp);
canvas.addEventListener('touchcancel', mouseUp, { passive: false });
canvas.addEventListener('touchend', mouseUp, { passive: false });
function mouseUp(event) {
	if (!isScenePointerDown && !isDragging && !isDraggingPivot && !isDraggingCamera) return;
	isScenePointerDown = false;
	if (isDraggingCamera) { // Завершение панорамирования камеры: выбор объектов не трогаем и ключи анимации не пишем.
		isDraggingCamera = false;
		return;
	}
	const wasDragging = isDragging;
	const before = captureSceneTransforms();
	const dragAffectedObjects = isDragging ? getDragAffectedObjects() : null; // Объекты жеста, снятые до сброса dragObject и dragIKChain.
	if (isDragging) {
		// Восстановление расположения объекта на экране, которым запрещено менять позицию.
		// Обновляем pivotPoint, чтобы на экране он остался в том же месте, а по факту его pivotPoint и localPosition будут изменены
		/* Пока убрано, т.к. оно не совмесимо с костной анимацией
		if (dragObject && ((dragObject.canMove === false && !event.ctrlKey) || dragObject.canMove && event.ctrlKey)) {
			const currentWorldPos = getWorldPosition(dragObject.name); // Текущая мировая позиция pivot после временного перемещения мышью
			const dragDeltaWorld = { x: currentWorldPos.x - dragStartWorldPos.x, y: currentWorldPos.y - dragStartWorldPos.y }; // Мировое смещение объекта за время drag
			const desiredTopLeftWorld = { x: dragStartTopLeft.x + dragDeltaWorld.x, y: dragStartTopLeft.y + dragDeltaWorld.y }; // Новый top-left, где должна остаться текстура после отпускания
			dragObject.localPosition.x = dragStartLocalPos.x; // Возвращаем исходную локальную позицию, чтобы pivot вернулся в стартовую точку
			dragObject.localPosition.y = dragStartLocalPos.y;
			const restoredWorldPos = getWorldPosition(dragObject.name); // Подтвержденная мировая позиция pivot после восстановления localPosition
			const restoredWorldAngle = getWorldAngle(dragObject.name); // Мировой угол объекта для перевода мирового смещения top-left в локальное
			const deltaToDesiredTopLeft = { x: desiredTopLeftWorld.x - restoredWorldPos.x, y: desiredTopLeftWorld.y - restoredWorldPos.y }; // Мировое смещение от восстановленного pivot до желаемого top-left
			const newLocalOffset = rotateVec(deltaToDesiredTopLeft, -restoredWorldAngle); // Локальное смещение top-left относительно pivot после отпускания
			const sizeW = dragStartSize.w || 0.000001; // Безопасная ширина для преобразования offset->pivotX
			const sizeH = dragStartSize.h || 0.000001; // Безопасная высота для преобразования offset->pivotY
			dragObject.pivotPoint.x = -newLocalOffset.x / sizeW; // Новый нормализованный pivotX из локального смещения
			dragObject.pivotPoint.y = 1 + newLocalOffset.y / sizeH; // Новый нормализованный pivotY из локального смещения
		}*/
		isDragging = false;
		dragObject = null;
		if (selectedObject) {
			// Округляем только объекты жеста: дробные значения остальных объектов пришли из анимации и не должны порождать ключи.
			if (dragHasMoved) dragAffectedObjects.forEach(obj => { //Округить положение и угол после завершения перемещения
				obj.localAngle = Math.round(obj.localAngle % 360);
				obj.localPosition.x = Math.round(obj.localPosition.x * 100) / 100;
				obj.localPosition.y = Math.round(obj.localPosition.y * 100) / 100;
			});
			if (spriteScreenListeners[selectedObject.name]) spriteScreenListeners[selectedObject.name].onEndDrag(event, selectedObject);
			scene.sceneObjects.forEach(child => {
				if (spriteScreenListeners[child.name]) { spriteScreenListeners[child.name].onSceneEndDrag(event, selectedObject); }
			});
		}
	} else if (isDraggingPivot) {
		// Восстановление localPosition для объектов, которым запрещено менять позицию
		if (dragObject && (dragObject.canMove === false && !event.ctrlKey || dragObject.canMove && event.ctrlKey)) { //
			const fixedChildWorldPositions = sceneObjects // Мировые позиции дочерних объектов до восстановления позиции родителя
				.filter(child => child.parent != "" && child.parent == dragObject.name && child.name != dragObject.name)
				.map(child => ({ child: child, worldPosition: getWorldPosition(child.name) }));
			dragObject.localPosition.x = dragStartLocalPos.x; // Возвращаем исходную локальную позицию
			dragObject.localPosition.y = dragStartLocalPos.y;
			const restoredParentWorldPos = getWorldPosition(dragObject.name); // Мировая позиция после восстановления
			const restoredParentWorldAngle = getWorldAngle(dragObject.name); // Мировой угол после восстановления
			fixedChildWorldPositions.forEach(item => { // Пересчитываем дочерние объекты, чтобы их мировые позиции не изменились
				const childDeltaWorld = {
					x: item.worldPosition.x - restoredParentWorldPos.x,
					y: item.worldPosition.y - restoredParentWorldPos.y
				};
				const childLocalPosition = rotateVec(childDeltaWorld, -restoredParentWorldAngle);
				item.child.localPosition.x = Math.round(childLocalPosition.x / 0.0001) * 0.0001;
				item.child.localPosition.y = Math.round(childLocalPosition.y / 0.0001) * 0.0001;
			});
		}
		//Отправка события
		scene.sceneObjects.forEach(child => {
			if (spriteScreenListeners[child.name]) { spriteScreenListeners[child.name].onScenePivotPointEndDrag(event, selectedObject); }
		});
		isDraggingPivot = false;
		dragObject = null;
	}
	if (wasDragging) {
		// Финальная поза записывается только для объектов жеста и только после реального сдвига курсора дальше порога.
		if (dragHasMoved) emitSceneTransformChanges(before, 'scene-drag', dragAffectedObjects);
		window.dispatchEvent(new CustomEvent('scene-drag-ended'));
	}
	dragIKChain = [];
	if (selectedObject) {
		if (selectedObject.parent == "") {
			lastParentPosition.x = selectedObject.localPosition.x;
			lastParentPosition.y = selectedObject.localPosition.y;
		}
		if (!dragSelectionToRestore) {
			if (selectedObjects.length > 1 && selectedObjects.includes(selectedObject)) { // После жеста сохраняем множественный выбор, обновляем только инспектор.
				refreshInspectorFields();
				refreshHierarchy();
				renderScene();
			} else {
				selectObject(selectedObject); // Refresh properties
			}
		}
	}

	if (dragSelectionToRestore) {
		const originalObject = dragSelectionToRestore;
		dragSelectionToRestore = null;
		// Обработчики завершения и запись позы уже выполнены для фактической цели жеста.
		if (scene.sceneObjects.includes(originalObject)) {
			if (selectedObjects.length > 1 && selectedObjects.includes(originalObject)) { // Множественный выбор не схлопываем до одного объекта.
				refreshInspectorFields();
				refreshHierarchy();
				renderScene();
			} else {
				selectObject(originalObject);
			}
		} else if (selectedObject && scene.sceneObjects.includes(selectedObject)) {
			selectObject(selectedObject);
		}
		//return; // Hit-test при отпускании не должен снова заменить восстановленное выделение.
	}

	// Не менять выбор на другую кость после перетаскивания или отпускания вне сцены.
	if (dragHasMoved || event.type === 'blur' || event.type === 'touchcancel') return;
	if (checkObjectByCursorOnMouseUp) {
		const additiveSelection = !!(event.ctrlKey || event.metaKey || event.shiftKey); // Ctrl/Cmd/Shift при отпускании — переключение объекта в множественном выборе.
		const hit = getObjectAtMouse(event, selectedObject); //Найти объект под курсором мыши
		if (additiveSelection) {
			if (hit) selectObject(hit, true); // Повторный клик с модификатором по выбранному объекту убирает его из выбора.
		} else if (hit !== selectedObject) {
			selectObject(hit);
		}
	}
}
//Увеличение колесом мыши
canvas.addEventListener('wheel', cameraZoom);
function cameraZoom(event) {
	event.preventDefault();
	const zoomFactor = 1.1;
	viewPPU = (event.deltaY < 0) ? viewPPU * zoomFactor : viewPPU / zoomFactor;
	viewPPU = Math.max(10, Math.min(500, viewPPU)); // Clamp to reasonable range
	renderScene();
};

//Увеличение пальцами
let initialPinchDistance = null;
let isPinching = false;
canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });
function getPinchDistance(touches) {
	if (touches.length < 2) return null;
	const dx = touches[0].clientX - touches[1].clientX;
	const dy = touches[0].clientY - touches[1].clientY;
	return Math.sqrt(dx * dx + dy * dy);
}
function handleTouchStart(event) {
	if (event.touches.length === 2) {
		isPinching = true;
		initialPinchDistance = getPinchDistance(event.touches);
		event.preventDefault();
	}
}
function handleTouchMove(event) {
	if (isPinching && event.touches.length === 2) {
		event.preventDefault();
		const currentDistance = getPinchDistance(event.touches);
		if (initialPinchDistance && currentDistance) {
			const scale = currentDistance / initialPinchDistance;// Вычисляем коэффициент масштабирования
			const newViewPPU = viewPPU * scale;// Применяем как мультипликативный zoom (аналог wheel)
			viewPPU = Math.max(10, Math.min(500, newViewPPU));// Ограничиваем диапазон
			initialPinchDistance = currentDistance;// Обновляем начальное расстояние для плавного следования
			renderScene();
		}
	}
}
function handleTouchEnd(event) {
	if (isPinching) {
		isPinching = false;
		initialPinchDistance = null;
	}
}

// Initialize
const toggleBoneRenderBtn = document.getElementById('toggle-bone-render'); // Кнопка-переключатель скрытия линий костей в панели timeline-actions.
toggleBoneRenderBtn?.addEventListener('click', () => setBoneRenderVisible(!boneRenderVisible));
updateImageCache();
// Экспортируем функции в window
window.renderScene = renderScene;
window.refreshHierarchy = refreshHierarchy;
window.selectObject = selectObject;
window.selectObjectByName = selectObjectByName;
window.renderComponentProperties = renderComponentProperties;
window.updateImageCache = updateImageCache;
window.getSelectedObjects = getSelectedObjects;
window.refreshInspectorFields = refreshInspectorFields;
window.refreshGlobalAngleField = refreshGlobalAngleField;
window.SceneObject = SceneObject;

refreshHierarchy();
renderScene();
