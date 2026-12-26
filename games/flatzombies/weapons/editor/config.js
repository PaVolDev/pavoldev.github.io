//Слушатели событий
function onLoadNewJson(json) {
	if (json["storeInfo.editorIconUpdateMode"] == "onSave") {
		delete json["storeInfo.iconBase64"];
		delete json["storeInfo.editorIconUpdateMode"];
		delete json["storeInfo.silencerPosition"];
	}
	delete json["storeInfo.magazineSize"];
	delete json["targetVersion"];
	delete json["version"];
	delete json["selspriteupd"];
	delete json["hash"];
	if (json["weapon.LineRenderer.startColor"]) {
		json["weapon.laserColor"] = json["weapon.LineRenderer.startColor"];
		delete json["weapon.LineRenderer.startColor"];
		delete json["weapon.LineRenderer.endColor"];
	}
	if (json["idTemplate"] == "sv98") {
		delete json["weapon.boltHandle.Transform.localScale"];
	}
	for (const size of ['magModMid', 'magModLarge', 'magModDrum']) { //Восстановить заглушки групп магазинов, удалённые при сохранении
		const coverKey = 'storeInfo.' + size; //Ключ заглушки группы магазина
		if (!Object.hasOwn(json, coverKey) && Object.keys(json).some(key => key.includes(size))) {
			json[coverKey] = "";
		}
	}
	if (json["weapon.WeaponMagazineMod.alignmentPoint"] && !Object.hasOwn(json, "weapon.WeaponMagazineMod.customPoint")) {
		json["weapon.WeaponMagazineMod.customPoint"] = "(0, 0)"; //Вернуть точку для предпросмотра, удалённую при экспорте: она автообновится под угол прямоугольника магазина
	}
	return json;
}

function onSaveJson(json) {
	if (!editedParams.find(field => field.fieldPath == 'storeInfo.iconBase64') || findValueByPath('storeInfo.editorIconUpdateMode') == "onSave") {
		const imageInfo = renderSpritesToBase64(ignoreIconSprites, ['WeaponSilencerMod.localPoint'], 1, mainIconHeight, mainIconWidth, mainIconSceneScale);
		json['storeInfo.iconBase64'] = imageInfo.base64;
		json["storeInfo.editorIconUpdateMode"] = "onSave";
		const point = imageInfo.points['WeaponSilencerMod.localPoint'];
		if (point) { json['storeInfo.silencerPosition'] = '(' + point.x + ', ' + point.y + ')'; }
	}
	Object.keys(json).forEach(key => {
		if (key.startsWith("weapon.player") && (key.endsWith("Position") || key.endsWith(".z") || key.endsWith("sortingOrder") || key.endsWith("SetActive") || key.endsWith("enabled"))) { //Защита персонажа, удаление строки типа weapon.player.man.body.weaponParent.arm.Transform.localPosition
			delete json[key];
		} else if (key.startsWith("weapon.gunFlash.SpriteRenderer.") || key.endsWith("weapon.gunFlash2.SpriteRenderer.")) {
			delete json[key];
		}
	});
	delete json["weapon.gameObject.SetActive"];
	delete json["weapon.WeaponHandPoints.WeaponAnimation"];
	delete json["storeInfo.magModMid"]; //Заглушки групп магазинов не экспортируются, только их поля option.*
	delete json["storeInfo.magModLarge"];
	delete json["storeInfo.magModDrum"];
	if (json["weapon.WeaponMagazineMod.alignmentPoint"] && json["weapon.WeaponMagazineMod.alignmentPoint"] != "Custom") {
		delete json["weapon.WeaponMagazineMod.customPoint"]; //customPoint использовался только для предпросмотра, в игре точка берётся из угла прямоугольника магазина; при Custom сохраняем его в JSON
	}
	delete json["weapon.Transform.localEulerAngles.z"];
	if (json["weapon.laserColor"]) {
		json["weapon.LineRenderer.startColor"] = json["weapon.laserColor"];
		json["weapon.LineRenderer.endColor"] = json["weapon.laserColor"];
		delete json["weapon.laserColor"];
	}
	if (json["idTemplate"] == "sv98") {
		json["weapon.boltHandle.Transform.localScale"] = "(1, 1, 1)";
	}
	if (Object.hasOwn(json, 'magazineMax') && (json["magazineMax"] == '' || json["magazineMax"] < 0)) {
		json["magazineMax"] = 1;
	}
	return json;
}

function onSceneUpdate() {
	if (findValueByPath("storeInfo.editorIconUpdateMode") == "onSceneUpdate") {
		weaponIconUpdate();
	}
	const magazinePoint = sceneObjects.find(s => s.name == 'WeaponMagazineMod.customPoint'); //Точка крепления магазина на сцене
	if (magazinePoint) spriteScreenListeners['WeaponMagazineMod.customPoint'].updateAlignmentPoint(magazinePoint); //Автообновление customPoint под угол прямоугольника магазина после изменений на сцене
}

function onUpdateParameter(param) {
	if (param.startFieldPath == "storeInfo.editorIconUpdateMode" && param.value == "updateNow") {
		weaponIconUpdate();
		param.value = "never";
	}
}

function weaponIconUpdate() {
	const imageInfo = renderSpritesToBase64(ignoreIconSprites, ['WeaponSilencerMod.localPoint'], 1, mainIconHeight, mainIconWidth, mainIconSceneScale);
	findByPath("storeInfo.iconBase64").value = imageInfo.base64;
	const point = imageInfo.points['WeaponSilencerMod.localPoint'];
	if (point) { findByPath("storeInfo.silencerPosition").value = '(' + point.x + ', ' + point.y + ')'; }
}

//Слушатель события
function onRemoveParameter(param) {
	if (param.startFieldPath == "weapon.WeaponHandPoints.clip") {
		updateParam("weapon.WeaponHandPoints.weaponType", "rifleAK");
	}
}


//Функции для работы с точками в окне предпросмотра
class SpriteScreenListener {
	onSelect(spriteRender) { }
	onRender(spriteRender) { }
	onInactive(spriteRender) { }
	onStartDrag(event, spriteRender) { }
	onDrag(event, spriteRender) { }
	onEndDrag(event, spriteRender) { }
	onSyncSceneToParams(spriteRender) { }
	onSyncParamsToScene(spriteRender) { }

	onSceneStartDrag(event, selectedObject) { }
	onSceneEndDrag(event, selectedObject) { }
	onScenePivotPointEndDrag(event, selectedObject) { }
	onScenePivotPointStartDrag(event, selectedObject) { }
	onSceneLeave(event, spriteRender) { } //Нажатие мыши/touch произошло вне canvas сцены и панели .scene-info (#sceneInfo)
}

//Обновлять fingerPoint при вращении объекта, который используется как точка с рендером пальцев от игрового персонажа
//Внутрь объекта с пальцами помещаем дочерний объект riflePoint, который будет использоваться для преобразования координат
//При вращении пальцев получаем глобальную точку от riflePoint и вычисляем разницу между точкой вращения кисти
class HandRenderListener extends SpriteScreenListener {
	rifleX; rifleY; //Записать координаты смещения оружия от точки вращения кисти
	riflePoint;
	shiftKey;
	constructor(rifleX, rifleY) {
		super(); // Необходимо вызвать конструктор родительского класса
		this.rifleX = rifleX; this.rifleY = rifleY;
		this.shiftKey = false;
	}

	onScenePivotPointEndDrag(selectedObject) {
		const hand = sceneObjects.find(s => s.name == 'fingerRender');
		hand.localPosition.x = 0;
		hand.localPosition.y = 0;
	}

	onEndDrag(event, dragObject) {
		const imageInfo = images["sprite"];
		if (!imageInfo) return;
		const pixelPerUnit = findValueByPath("weapon.SpriteRenderer.sprite.pixelPerUnit");
		if (!pixelPerUnit) return;
		const pivotPointParam = findByPath("weapon.SpriteRenderer.sprite.pivotPoint");
		if (!pivotPointParam) return;
		const pivotPoint = parseVector(pivotPointParam.value);
		const distanceX = (dragObject.localPosition.x * pixelPerUnit) / imageInfo.naturalWidth;
		const distanceY = (dragObject.localPosition.y * pixelPerUnit) / imageInfo.naturalHeight;
		pivotPointParam.value = '(' + mathRound(pivotPoint[0] + distanceX) + ', ' + mathRound(pivotPoint[1] - distanceY) + ')';
		//Двигать дочерние объекты в обратную сторону
		if (!event.shiftKey) {
			sceneObjects.forEach(child => {
				if (child.parent == "sprite") { //Таким образом объекты на экране остаются на месте, когда мы двигаем опорную точку
					child.localPosition.x = Math.round((child.localPosition.x - dragObject.localPosition.x) / 0.01) * 0.01;
					child.localPosition.y = Math.round((child.localPosition.y - dragObject.localPosition.y) / 0.01) * 0.01;
					syncSceneObjectToParams(child);
				}
			});
		}
		syncParamsToScene();
		renderEditedParams();
	}

	onRender(spriteRender) { this.onSyncSceneToParams(spriteRender); }

	//Копирование параметров ИЗ сцены
	onSyncSceneToParams(spriteRender) {
		const sceneParent = sceneObjects.find(s => s.parent == '');
		const point = getWorldPosition('riflePoint');
		const x = -(this.rifleX - (point.x - sceneParent.localPosition.x));
		const y = (this.rifleY - (point.y - sceneParent.localPosition.y));
		const paramId = editedParams.findIndex(p => p.startFieldPath == spriteRender.parameter);
		if (paramId == -1) { console.warn('HandRenderListener: paramId == -1 - ' + spriteRender.parameter); return; } //Параметр должен быть найден
		editedParams[paramId].value = '(' + mathRound(x) + ', ' + mathRound(y) + ')'; //Меняем координаты в парамтерах. Для обновления угла используются настройки из массива editedPoint
		//sceneObjects.find(s => s.name == 'bolt').localPosition = { x: point.x, y: point.y }; //Тестирование
	}
	//Копирование параметров В сцену
	onSyncParamsToScene(spriteRender) {
		spriteRender.localPosition.x = 0;
		spriteRender.localPosition.y = 0;
		sceneObjects.push({
			name: 'riflePoint',
			parent: spriteRender.name,
			texture: '',
			localPosition: { x: this.rifleX, y: this.rifleY }, localAngle: 0,
			sortingOrder: 1000,
			pixelPerUnit: 100,
			pivotPoint: { x: 0.5, y: 0.5 },
			enabled: true, isActive: true,
			canChangePivot: false, canChangeLocalAngle: false,
			parameter: ''
		});
	}
	onInactive(spriteRender) {
		spriteRender.localPosition.x = 0;
		spriteRender.localPosition.y = 0;
		renderEditedParams();
	}
}

//Объекты для анимации. Меняем и возвращаем координаты спрайтов для предпросмотра
class MagazineInsertListener extends SpriteScreenListener {
	magazineName;
	returnLastPosition;
	constructor(sceneObjName, returnLastPosition) {
		super(); // Необходимо вызвать конструктор родительского класса
		this.lastMagazPoint = { x: 0, y: 0, angle: 0 };
		this.magazineName = sceneObjName;
		this.returnLastPosition = returnLastPosition;
	}
	onSelect(spriteRender) {
		const magazine = sceneObjects.find(s => s.name == this.magazineName) || sceneObjects.find(s => s.name == editedParams.find(f => f.fieldPath == this.magazineName)?.value);
		if (!magazine) return;
		if (this.lastMagazPoint.x == 0 && this.lastMagazPoint.y == 0) { this.lastMagazPoint.x = magazine.localPosition.x; this.lastMagazPoint.y = magazine.localPosition.y; this.lastMagazPoint.angle = magazine.localAngle; }
		magazine.localPosition.x = spriteRender.localPosition.x;
		magazine.localPosition.y = spriteRender.localPosition.y;
		magazine.localAngle = spriteRender.localAngle;
	}
	onRender(spriteRender) { this.onSelect(spriteRender); }
	onInactive(spriteRender) {
		if (!this.returnLastPosition) return;
		const magazine = sceneObjects.find(s => s.name == this.magazineName) || sceneObjects.find(s => s.name == editedParams.find(f => f.fieldPath == this.magazineName)?.value);
		if (!magazine) return;
		magazine.localPosition.x = this.lastMagazPoint.x; magazine.localPosition.y = this.lastMagazPoint.y; magazine.localAngle = this.lastMagazPoint.angle;
		this.lastMagazPoint = { x: 0, y: 0, angle: 0 };
	}
	//Полный сброс предпросмотра, когда нажатие мыши/touch произошло вне canvas сцены и панели .scene-info (#sceneInfo):
	//снять выделение с точки (selectObject вызовет onInactive и вернёт магазин на исходную позицию) и перерисовать сцену
	onSceneLeave(event, spriteRender) {
		if (!this.returnLastPosition) return; //Точки без возврата магазина (startPosition) не сбрасываем
		if (selectedObject != spriteRender) return; //Сбрасываем только выбранную точку
		selectObject(null); //Снятие выделения вызывает onInactive: магазин возвращается на исходную позицию
		selectedObject = null; //selectObject(null) не обнуляет выделение сам - иначе onRender вернёт магазин к точке
		objectId = -1; //Индекс выбранного объекта сброшен вместе с выделением
		renderScene(); //selectObject(null) не перерисовывает сцену - перерисовать вручную
	}
}

const magazineGroupSprites = {
	"userSprites": ["storeInfo.magModDrum.option.sprite", "storeInfo.magModLarge.option.sprite", "storeInfo.magModMid.option.sprite"],
	"stanag": { sprite: "images/stanag.png", pivotPoint: { x: 0.5, y: 0.5 }, pixelPerUnit: 100, alignment: "TopLeft" },
	"ak": { sprite: "images/ak.png", pivotPoint: { x: 0.5, y: 0.5 }, pixelPerUnit: 100, alignment: "TopLeft" },
}
//Предпросмотр точки weapon.WeaponMagazineMod.customPoint: штатный магазин скрывается (isActive=false),
//а кастомные магазины показываются временными объектами сцены. Спрайты берутся из magazineGroupSprites по группе из groupParam,
//если группа не указана - используется "userSprites" (спрайты из storeInfo.magModMid/Medium/Large.option.sprite)
//При перемещении точки customPoint магазин смещается так, чтобы его точка alignmentPoint/customPivotPoint совпала с точкой на оружии
//Когда weapon.WeaponMagazineMod.alignmentPoint != Custom, точка customPoint автоматически обновляется под угол прямоугольника магазина на сцене (см. updateAlignmentPoint)
class MagazineCustomPointListener extends MagazineInsertListener {
	groupParam; //Путь к параметру с названием группы магазинов, например weapon.magazineGroup
	previewObjects = []; //Временные объекты магазинов для предпросмотра, добавляются в sceneObjects
	previewActive = false; //Предпросмотр активен, пока точка выбрана на сцене
	magazineParameter = null; //Исходный parameter штатного магазина: отключается на время предпросмотра, чтобы скрытие не записалось в параметры
	waitingMagazineImage = false; //Ожидание загрузки текстуры магазина для автообновления точки customPoint
	constructor(sceneObjName, groupParam) {
		super(sceneObjName, true); // Необходимо вызвать конструктор родительского класса
		this.groupParam = groupParam;
	}
	//Найти объект магазина на сцене: по имени или по значению параметра-ссылки
	findMagazine() {
		return sceneObjects.find(s => s.name == this.magazineName) || sceneObjects.find(s => s.name == editedParams.find(f => f.fieldPath == this.magazineName)?.value);
	}
	//Преобразовать название угла прямоугольника в нормализованную точку [0..1] от нижнего левого угла спрайта
	alignmentToNormalized(alignment, pivot, custom) {
		switch (alignment) {
			case 'Center': return { x: 0.5, y: 0.5 };
			case 'TopCenter': return { x: 0.5, y: 1 };
			case 'BottomCenter': return { x: 0.5, y: 0 };
			case 'MiddleLeft': return { x: 0, y: 0.5 };
			case 'MiddleRight': return { x: 1, y: 0.5 };
			case 'TopLeft': return { x: 0, y: 1 };
			case 'TopRight': return { x: 1, y: 1 };
			case 'BottomLeft': return { x: 0, y: 0 };
			case 'BottomRight': return { x: 1, y: 0 };
			case 'Custom': return { x: custom[0], y: custom[1] };
			default: return { x: pivot.x, y: pivot.y }; //Pivot и неизвестные значения - точка вращения спрайта
		}
	}
	//Собрать описания магазинов для предпросмотра: спрайт, pivot, PPU и нормализованная точка выравнивания
	//Кастомные магазины из userSprites показываются, если у них заданы спрайты в настройках оружия;
	//если кастомных магазинов нет - используется спрайт группы из magazineGroupSprites с выравниванием по его полю alignment
	getPreviewDescriptors() {
		const group = findValueByPath(this.groupParam) || findValueByPath('storeInfo.magazineGroup') || ''; //Название группы магазинов
		if (group && !magazineGroupSprites[group]) console.warn(`MagazineCustomPointListener: группа "${group}" не найдена в magazineGroupSprites, показываются только "userSprites"`);
		const descriptors = []; //Описания временных объектов предпросмотра
		magazineGroupSprites['userSprites'].forEach(spritePath => { //Кастомные магазины: спрайты из параметров мода, у каждого варианта своё выравнивание
			const spriteValue = findValueByPath(spritePath); //Спрайт варианта магазина из параметров мода
			if (!spriteValue) return; //Вариант без спрайта не показываем
			const pivot = parseVector(findValueByPath(spritePath + '.pivotPoint', '(0.5, 0.5)')); //pivotPoint спрайта варианта
			const alignment = findValueByPath(spritePath.replace('.sprite', '.alignmentPoint'), 'Pivot'); //Угол прямоугольника спрайта для совмещения с точкой на оружии
			const custom = parseVector(findValueByPath(spritePath.replace('.sprite', '.customPivotPoint'), '(0, 0)')); //Нормализованная точка при alignmentPoint = Custom
			descriptors.push({
				name: spritePath + '.preview', //Уникальное имя, чтобы не конфликтовать с кэшем изображений магазина
				texture: spriteValue.startsWith('data:') ? spriteValue : 'data:image/png;base64,' + spriteValue, //Текстура с приставкой data: для кэша изображений
				pivotPoint: { x: pivot[0], y: pivot[1] },
				pixelPerUnit: parseFloat(findValueByPath(spritePath + '.pixelPerUnit', 100)) || 100,
				alignPoint: this.alignmentToNormalized(alignment, { x: pivot[0], y: pivot[1] }, custom)
			});
		});
		if (descriptors.length) return descriptors; //В настройках оружия есть кастомные магазины - спрайт группы не нужен
		const source = group ? magazineGroupSprites[group] : null; //Готовый спрайт группы (например stanag или ak), когда кастомных магазинов нет
		if (source && !Array.isArray(source)) {
			descriptors.push({
				name: 'magazineGroup.preview', //Имя временного объекта для спрайта группы
				texture: source.sprite,
				pivotPoint: { x: source.pivotPoint.x, y: source.pivotPoint.y },
				pixelPerUnit: source.pixelPerUnit || 100,
				alignPoint: this.alignmentToNormalized(source.alignment, source.pivotPoint, [0, 0]) //Выравнивание по полю alignment группы, например TopLeft - верхний левый угол спрайта на точке
			});
		}
		return descriptors;
	}
	//Автообновление customPoint под угол прямоугольника магазина на сцене, когда alignmentPoint != Custom.
	//При Custom автообновление отключено - точку задаёт пользователь. Вернуть true, если позиция точки на сцене изменилась
	updateAlignmentPoint(spriteRender) {
		const alignment = findValueByPath('weapon.WeaponMagazineMod.alignmentPoint', 'Custom'); //Угол прямоугольника магазина для совмещения с точкой на оружии
		if (alignment == 'Custom') return false; //Custom - автообновление отключено, точка задаётся вручную
		const magazine = this.findMagazine(); //Магазин на сцене: по его прямоугольнику вычисляется точка
		if (!magazine || !magazine.texture) return false;
		const img = images[magazine.name]; //Изображение спрайта магазина из кэша сцены
		if (!img || !img.complete || lastImageCache[magazine.name] != magazine.texture) { this.waitMagazineImage(spriteRender); return false; } //Текстура ещё грузится или кэш изображений не обновлён
		if (img.naturalWidth == 0) return false; //Битая текстура - размеры прямоугольника неизвестны
		const width = img.naturalWidth / magazine.pixelPerUnit; //Ширина спрайта магазина в метрах
		const height = img.naturalHeight / magazine.pixelPerUnit; //Высота спрайта магазина в метрах
		const align = this.alignmentToNormalized(alignment, magazine.pivotPoint, [0, 0]); //Нормализованный угол прямоугольника от нижнего левого угла
		const offsetLocal = { //Смещение угла прямоугольника от pivot магазина в локальных координатах сцены (ось Y вниз)
			x: (align.x - magazine.pivotPoint.x) * width,
			y: -(align.y - magazine.pivotPoint.y) * height
		};
		const magWorldPos = getWorldPosition(magazine.name); //Мировая позиция pivot магазина с учётом поворотов родителей
		const cornerOffsetWorld = rotateVec(offsetLocal, getWorldAngle(magazine.name)); //Мировое смещение угла прямоугольника с учётом поворота магазина
		const parentWorldPos = getWorldPosition(spriteRender.parent); //Мировая позиция родителя точки (оружия)
		const parentWorldAngle = getWorldAngle(spriteRender.parent); //Мировой угол родителя точки для перевода мировых координат в локальные
		const local = rotateVec({ x: magWorldPos.x + cornerOffsetWorld.x - parentWorldPos.x, y: magWorldPos.y + cornerOffsetWorld.y - parentWorldPos.y }, -parentWorldAngle); //Угол прямоугольника магазина в локальных координатах оружия
		const x = mathRound(local.x); //Локальная координата X точки относительно оружия
		const y = mathRound(-local.y); //Локальная координата Y (вверх, как в Unity)
		const param = findByPath('weapon.WeaponMagazineMod.customPoint'); //Параметр точки крепления магазина
		const current = parseVector(param?.value); //Текущее значение точки для числового сравнения, чтобы не переписывать форматы "(x, y)" и "(x, y, 0)"
		if (param && (mathRound(current[0]) != x || mathRound(current[1]) != y)) {
			param.value = '(' + x + ', ' + y + ')'; //Новое значение точки в формате Vector2
			renderEditedParams();
		}
		if (spriteRender.localPosition.x == x && spriteRender.localPosition.y == -y) return false; //Позиция точки не изменилась
		spriteRender.localPosition.x = x;
		spriteRender.localPosition.y = -y; //Ось Y сцены направлена вниз
		return true;
	}
	//Дождаться загрузки текстуры магазина и повторить автообновление точки (кэш изображений обновляется в конце syncParamsToScene)
	waitMagazineImage(spriteRender) {
		if (this.waitingMagazineImage) return; //Уже ждём загрузку текстуры магазина
		this.waitingMagazineImage = true; //Флаг ожидания загрузки текстуры магазина
		const pointName = spriteRender.name; //Имя точки на сцене для поиска после пересборки сцены
		setTimeout(() => { //Отложить до конца syncParamsToScene, чтобы updateImageCache создал новое изображение магазина
			const point = sceneObjects.find(s => s.name == pointName); //Точка могла быть пересоздана при syncParamsToScene
			const magazine = this.findMagazine(); //Магазин на сцене после пересборки
			const img = magazine && images[magazine.name]; //Изображение спрайта магазина из кэша
			if (img && !img.complete) { //Текстура ещё грузится - повторить автообновление после загрузки
				img.addEventListener('load', () => { this.waitingMagazineImage = false; if (point && this.updateAlignmentPoint(point)) renderScene(); }, { once: true });
				img.addEventListener('error', () => { this.waitingMagazineImage = false; }, { once: true }); //Ошибка загрузки - снять флаг ожидания
			} else {
				this.waitingMagazineImage = false;
				if (point && this.updateAlignmentPoint(point)) renderScene();
			}
		}, 0);
	}
	//При пересборке сцены обновить точку под угол прямоугольника магазина, чтобы автообновление работало всегда, а не только при выбранной точке
	onSyncParamsToScene(spriteRender) { this.updateAlignmentPoint(spriteRender); }
	//Скрыть штатный магазин и показать временные магазины, совмещая их точки выравнивания с точкой customPoint на оружии
	onSelect(spriteRender) {
		this.updateAlignmentPoint(spriteRender); //Обновить точку под угол прямоугольника магазина перед показом предпросмотра
		const magazine = this.findMagazine(); //Штатный магазин на сцене
		if (!magazine) { console.warn(`MagazineCustomPointListener: объект магазина "${this.magazineName}" не найден на сцене`); return; }
		const descriptors = this.getPreviewDescriptors();
		if (!descriptors.length) return; //Нет ни одного спрайта для предпросмотра
		const parentName = spriteRender.parent || magazine.parent || ''; //Родитель точки: предпросмотр в тех же локальных координатах оружия, что и точка
		let cacheChanged = false; //Кэш изображений нужно обновить после изменения списка предпросмотров
		descriptors.forEach(desc => {
			let preview = this.previewObjects.find(p => p.name == desc.name); //Временный объект для этого спрайта
			if (!preview) {
				preview = { //Отдельный объект для предпросмотра, штатный магазин не изменяется
					name: desc.name,
					parent: parentName,
					texture: desc.texture,
					localPosition: { x: spriteRender.localPosition.x, y: spriteRender.localPosition.y }, localAngle: 0,
					sortingOrder: magazine.sortingOrder, //Рисовать на том же слое, что и штатный магазин
					pixelPerUnit: desc.pixelPerUnit,
					pivotPoint: desc.pivotPoint,
					enabled: true, isActive: true,
					canChangePivot: false, canChangeLocalAngle: false, canMove: false,
					parameter: ''
				};
				this.previewObjects.push(preview);
				sceneObjects.push(preview);
				cacheChanged = true;
			} else {
				if (!sceneObjects.includes(preview)) { sceneObjects.push(preview); cacheChanged = true; } //Сцену пересобрали (syncParamsToScene) - вернуть временный объект
				if (preview.texture != desc.texture) { //Спрайт в параметрах изменился во время предпросмотра
					preview.texture = desc.texture;
					cacheChanged = true;
				}
			}
			preview.pixelPerUnit = desc.pixelPerUnit;
			preview.pivotPoint = desc.pivotPoint;
			preview.alignPoint = desc.alignPoint; //Нормализованная точка выравнивания магазина
		});
		for (let i = this.previewObjects.length - 1; i >= 0; i--) { //Удалить предпросмотры, спрайты которых очистили в параметрах
			const preview = this.previewObjects[i]; //Временный объект, которого может уже не быть в описаниях
			if (descriptors.find(d => d.name == preview.name)) continue;
			const index = sceneObjects.indexOf(preview); //Индекс временного объекта в списке сцены
			if (index != -1) sceneObjects.splice(index, 1);
			delete images[preview.name];
			delete lastImageCache[preview.name];
			this.previewObjects.splice(i, 1);
			cacheChanged = true;
		}
		if (!this.previewActive) {
			this.magazineParameter = magazine.parameter; //Запомнить путь параметра штатного магазина
			this.previewActive = true;
		}
		magazine.parameter = ''; //Отключить синхронизацию штатного магазина, чтобы isActive=false не попал в weapon.magazine.gameObject.SetActive
		magazine.isActive = false; //Временно скрыть штатный магазин, не меняя его текстуру и позицию
		if (cacheChanged) updateImageCache(); //Загрузить текстуры предпросмотра в кэш, renderScene вызовется после загрузки
		let positionChanged = false; //Позиция магазина изменилась после отрисовки кадра - нужен повторный рендер
		this.previewObjects.forEach(preview => {
			if (this.moveMagazineToPoint(preview, spriteRender.localPosition.x, spriteRender.localPosition.y)) positionChanged = true;
		});
		if (positionChanged) renderScene(); //Кадр уже отрисован со старой позицией (onRender вызывается в конце renderScene) - перерисовать; повторный вызов не зациклится, позиции больше не меняются
	}
	onRender(spriteRender) { this.onSelect(spriteRender); }
	//Сдвинуть временный магазин так, чтобы его точка выравнивания совпала с точкой customPoint (обе точки в локальных координатах оружия). Вернуть true, если позиция изменилась
	moveMagazineToPoint(preview, pointX, pointY) {
		const img = images[preview.name]; //Изображение спрайта предпросмотра из кэша сцены
		if (!img || !img.complete || img.naturalWidth == 0) return false; //Текстура ещё грузится, позиция обновится после onload -> renderScene -> onRender
		const width = img.naturalWidth / preview.pixelPerUnit; //Ширина спрайта в метрах
		const height = img.naturalHeight / preview.pixelPerUnit; //Высота спрайта в метрах
		const offsetX = (preview.alignPoint.x - preview.pivotPoint.x) * width; //Смещение точки выравнивания от pivot по X
		const offsetY = (preview.alignPoint.y - preview.pivotPoint.y) * height; //Смещение точки выравнивания от pivot по Y (вверх, как в Unity)
		const newX = mathRound(pointX - offsetX); //Новая локальная позиция магазина по X
		const newY = mathRound(pointY + offsetY); //Новая локальная позиция магазина по Y, ось Y сцены направлена вниз, поэтому знак плюс
		if (preview.localPosition.x == newX && preview.localPosition.y == newY) return false; //Позиция не изменилась
		preview.localPosition.x = newX;
		preview.localPosition.y = newY;
		return true;
	}
	//Удалить временные объекты предпросмотра из сцены и вернуть видимость штатному магазину
	onInactive(spriteRender) {
		if (!this.previewActive) return;
		this.previewObjects.forEach(preview => {
			const index = sceneObjects.indexOf(preview); //Индекс временного объекта в списке сцены
			if (index != -1) sceneObjects.splice(index, 1);
			delete images[preview.name];
			delete lastImageCache[preview.name];
		});
		this.previewObjects = [];
		const magazine = this.findMagazine();
		if (!magazine) console.warn(`MagazineCustomPointListener.onInactive: объект магазина "${this.magazineName}" не найден на сцене, штатный магазин не восстановлен`);
		if (magazine) {
			magazine.isActive = true; //Вернуть штатный магазин, его текстура и позиция не менялись
			if (this.magazineParameter != null) magazine.parameter = this.magazineParameter; //Восстановить синхронизацию штатного магазина с параметрами
		}
		this.magazineParameter = null;
		this.previewActive = false;
		updateImageCache();
		refreshHierarchy(); //Обновить дерево объектов без временных объектов
	}
}




const weapons = new Array();

const editedPoint = [ //Окно предпросмотра имеет функцию для вращения точки и нужно указать в какой параметр записывать вращение объекта
	{ name: 'flashlight', angle: null, parentByParam: 'WeaponSilencerMod.bolt', parent: null }, //Для отображения фонаря и глушителя нужно взять его родительский объект из списка параметров
	{ name: 'WeaponSilencerMod.localPoint', angle: null, parentByParam: 'WeaponSilencerMod.bolt', parent: null },
	{ name: 'laserPosition', angle: null, parentByParam: null, parent: null },
	{ name: 'magazineDrop.position', angle: 'magazineDrop.angleRotation', parentByParam: null, parent: null },
	{ name: '.magazineInsert', angle: '.magazineInsertAngle', parentByParam: null, parent: null },
	{ name: 'WeaponHandPoints.fingerPoint', angle: 'WeaponHandPoints.fingerAngle', parentByParam: null, parent: null },
	{ name: 'coverMove.movePosition', angle: 'WeaponHandPoints.coverMove.movePosition.z', parentByParam: null, parent: null },
	{ name: 'coverMove.startPosition', angle: 'WeaponHandPoints.coverMove.startPosition.z', parentByParam: null, parent: null },
	{ name: 'boltMove.movePosition', angle: 'WeaponHandPoints.boltMove.movePosition.z', parentByParam: null, parent: null },
	{ name: 'boltMove.startPosition', angle: 'WeaponHandPoints.boltMove.startPosition.z', parentByParam: null, parent: null },
	{ name: 'handleMove.movePosition', angle: 'WeaponHandPoints.handleMove.movePosition.z', parentByParam: null, parent: null },
	{ name: 'handleMove.startPosition', angle: 'WeaponHandPoints.handleMove.startPosition.z', parentByParam: null, parent: null },
	{ name: 'handleMove.movePosition', angle: 'WeaponHandPoints.handleMove.movePosition.z', parentByParam: null, parent: null },
	{ name: 'handleMove.startPosition', angle: 'WeaponHandPoints.handleMove.startPosition.z', parentByParam: null, parent: null },
	{ name: 'WeaponHandPoints.openCoverPoint', angle: null, parentByParam: null, parent: null },
	{ name: 'WeaponHandPoints.closedCoverPoint', angle: null, parentByParam: null, parent: null },
	{ name: 'WeaponHandPoints.bulletPoint', angle: null, parentByParam: null, parent: null },
	{ name: 'position', angle: 'angle', parentByParam: null, parent: null },
]

const mainIconHeight = 120; //Размеры иконки для генерации
const mainIconWidth = 600; //Размеры иконки для генерации
const mainIconSceneScale = 1;
const ignoreIconSprites = ['gunFlash', ".player", ".player.man"]; //Имена спрайтов, которые следует убрать при генерации иконки оружия для интрфейса
const prefixHide = ['weapon.RifleWithMagazine.', 'weapon.Musket.', 'weapon.Shotgun.', 'weapon.MeleeWeapon.', 'weapon.WeaponArrowBow.', 'weapon.'];
const prefixExport = 'weapon.'; //Вернуть приставку при экспорте

const typeDependencies = { //Для параметров указаного типа добавить остальные связаные параметры в общий список отредактрованных
	'Sprite': [ //При импорте нужно, чтобы в json имел параметр с указаным типом
		'SpriteRenderer.sprite.pivotPoint',
		'SpriteRenderer.sprite.pixelPerUnit',
		'SpriteRenderer.sortingOrder',
		'Transform.localEulerAngles.z',
		'SpriteRenderer.enabled',
		'gameObject.SetActive',
		'Transform.localPosition'
	],
	'TextureSprite': [
		'pivotPoint',
		'pixelPerUnit',
	],
	'MagazineMod': [ //Поля MagazineOption для вариантов магазина, объединяются под заглушкой storeInfo.magModMid/Medium/Large
		'option.title',
		'option.sprite',
		'option.sprite.pivotPoint',
		'option.sprite.pixelPerUnit',
		'option.capacity',
		'option.scaleReload',
		'option.alignmentPoint',
		'option.customPivotPoint',
	],
	'Renderer': [
		'SpriteRenderer.sprite.pivotPoint',
		'SpriteRenderer.sprite.pixelPerUnit',
		'SpriteRenderer.sortingOrder',
		'Transform.localEulerAngles.z',
		'SpriteRenderer.enabled',
		'gameObject.SetActive',
		'Transform.localPosition'
	],
	'WeaponHandPoints': [
		'weaponType',
		"buttstockPoint",
		"buttstockReload",
		"handguardPoint",
		"magazinePoint",
		"magazineInsert",
		"magazineInsertAngle",
		"handInsertPoint",
		"boltPoint",
		"boltMovePoint",
		"bulletPoint",
		"closedCoverPoint",
		"openCoverPoint",
		"boltMove.render",
		"boltMove.startPosition",
		"boltMove.movePosition",
		"coverMove.render",
		"coverMove.startPosition",
		"coverMove.movePosition",
		"handleMove.render",
		"handleMove.startPosition",
		"handleMove.movePosition",
	],
	'WeaponHandPoints.fingerPoint': [
		'WeaponHandPoints.fingerAngle'
	],
	'storeInfo.iconBase64': [
		'storeInfo.editorIconUpdateMode',
		'storeInfo.silencerPosition',
	],

	'weapon.WeaponHandPoints.clip': [
		'weapon.WeaponHandPoints.weaponClipName',
		'weapon.WeaponHandPoints.parentName'
	],
	'storeInfo.magazineGroup': [ //Точка customPoint добавляется вместе с выбором точки крепления магазина на оружии
		'weapon.WeaponMagazineMod.alignmentPoint',
		'weapon.WeaponMagazineMod.customPoint'
	]
	//'weapon.caliber': ['cartridgeList',]
};


const availableByField = {
	'WeaponHandPoints.coverMove.render': { parent: 'WeaponHandPoints.weaponType', value: ['', 'machinegun'] },
	'WeaponHandPoints.coverMove.startPosition': { parent: 'WeaponHandPoints.weaponType', value: ['', 'machinegun'] },
	'WeaponHandPoints.coverMove.movePosition': { parent: 'WeaponHandPoints.weaponType', value: ['', 'machinegun'] },
	'WeaponHandPoints.openCoverPoint': { parent: 'WeaponHandPoints.weaponType', value: ['', 'machinegun'] },
	'WeaponHandPoints.closedCoverPoint': { parent: 'WeaponHandPoints.weaponType', value: ['', 'machinegun'] },
	'WeaponHandPoints.bulletPoint': { parent: 'WeaponHandPoints.weaponType', value: ['', 'machinegun', 'shotgun', 'shotgun+leftBolt', 'barrettM99', 'dp12', 'grizzly85', 'ksg', 'mossberg590', 'mr27'] },
	'storeInfo.magModMid.option.customPivotPoint': { parent: 'magModMid.option.alignmentPoint', value: 'Custom' }, //Показывать точку только при alignmentPoint = Custom
	'storeInfo.magModLarge.option.customPivotPoint': { parent: 'magModLarge.option.alignmentPoint', value: 'Custom' },
	'storeInfo.magModDrum.option.customPivotPoint': { parent: 'magModDrum.option.alignmentPoint', value: 'Custom' },
	//'WeaponMagazineMod.customPoint': { parent: 'WeaponMagazineMod.alignmentPoint', value: 'Custom' },
}

//Перемещение спрайтов за точкой, когда она находится в выбранном состоянии
spriteScreenListeners = {
	'magazineDrop.position': new MagazineInsertListener('magazine', true),
	'magazineInsert': new MagazineInsertListener('magazine', true),
	'WeaponMagazineMod.customPoint': new MagazineCustomPointListener('magazine', 'weapon.magazineGroup'), //Ключ совпадает с spriteName точки customPoint на сцене
	'boltMove.movePosition': new MagazineInsertListener('WeaponHandPoints.boltMove.render', true),
	'boltMove.startPosition': new MagazineInsertListener('WeaponHandPoints.boltMove.render', false),
	'coverMove.movePosition': new MagazineInsertListener('WeaponHandPoints.coverMove.render', true),
	'coverMove.startPosition': new MagazineInsertListener('WeaponHandPoints.coverMove.render', false),
	'handleMove.movePosition': new MagazineInsertListener('WeaponHandPoints.handleMove.render', true),
	'handleMove.startPosition': new MagazineInsertListener('WeaponHandPoints.handleMove.render', false),
	'fingerRender': new HandRenderListener(-0.35, 0.13),
};

const defaultAddedFields = [ //Добавить некоторые параметры сразу в список, если их значений НЕ равно defaultAddedFields[x][1]
	["nameFull", 123456],
	["author", 123456],
	["authorURL", 123456],
	["SpriteRenderer.sprite", ""],
	["luaScriptBase64", ""],
	["bolt", ""],
	["flashlight", "(0, 0, 0)"],
	["laserPosition", "(0, 0)"],
	["shellDrop.position", "(0, 0)"],
	["magazineDrop.position", "(0, 0)"],
	["WeaponSilencerMod.localPoint", "(0, 0)"],
	["silencerGroup", ""],
	["recoilSteps", ""],
	["recoilMax", ""],
	["recoilDecrease", ""],
	["audioShot", 123456],
	["shotAudioList", ""],
	["fireRateInMinute", ""],
	["Musket.chamberSize", 0],
	["weapon.chamberSize", 1],
	["weapon.chamberSize", 0],
	["shellDrop.quantity", 1],
	["shellDrop.quantity", 0],
	["ammoSlotsCapacity", ""],
	["ammoSlotsStep", ""],
	["addBulletsReload", ""],
	["magazineMax", ""],
	["delayBullet", 0],
	["automat", 123456],
	["caliber", 123456],
	["magazineStep", 0], //Добавить magazineStep сразу в список, если он НЕ равен нулю
	["magazineStep", 1], //Добавить magazineStep сразу в список, если он НЕ равен еденице
	["chamberAnimationStep", 0],
	["chamberAnimationStep", 1],
	["AnimationSpriteRenderer.sprites", ""],
	["magazine.AnimationSpriteRenderer.sprites", ""],
	["gameObject.SetActive", true],
	["WeaponHandPoints.coverMove.sprites", ""],
	["WeaponHandPoints.fingerPoint", ""], //(0, 0, 0)
	["WeaponHandPoints.fingerAngle", ""],
	//["shotAnimations", ""], v209
	["shotAnimations[0].animation", ""],
	["WeaponHandPoints.weaponType", "123", "weapon.WeaponHandPoints.WeaponAnimation"],
	["WeaponHandPoints.clip", ""]
];

//Список параметров, которые должны быть отредактированы
var standrtParams = ["weapon.SpriteRenderer.sprite"];
var standrtPoints = [[".magazinePoint", ".handInsertPoint", ".magazineInsert"], [".boltMovePoint", ".boltPoint"]];


//idHTMLInput - взять значение из HTML-элемента по его id
//sourceFieldPath - взять значение из другого параметра по его fieldPath
//value - указать сразу своё значение
var mainParams = [ //Список важных параметров для записи в итоговый файл. Показать ошибку, если параметр не указан
	{ fieldPath: "id", idHTMLInput: "idWeapon", lowerCase: true },
	{ fieldPath: "idTemplate", idHTMLInput: "idTemplate" },
	{ fieldPath: "type", value: "weapon" }, //Указать сразу своё значение 
	{ fieldPath: "weapon.caliber", sourceFieldPath: "caliber" }, //Патрон/калибр оружия
	{ fieldPath: "storeInfo.nameFull", idHTMLInput: "idWeapon" }, //Название оружия в интерфейсе
	{ fieldPath: "storeInfo.magazineSize", sourceFieldPath: "magazineMax" },
	{ fieldPath: "storeInfo.magazineSize", sourceFieldPath: "chamberSize" },
];

const importReplace = [
	{ fieldPath: "storeInfo.autor", newPath: "storeInfo.author" },
	{ fieldPath: "storeInfo.autorURL", newPath: "storeInfo.authorURL" },
	{ fieldPath: "patronOrderSize", newPath: "ammoSlotsCapacity" },
	{ fieldPath: "patronListSpaceStep", newPath: "ammoSlotsStep" },
];
const exportReplace = [
	{ fieldPath: "ammoSlotsCapacity", newPath: "patronOrderSize" },
	{ fieldPath: "ammoSlotsStep", newPath: "patronListSpaceStep" },
];


const audioClipMetaData = [
	{ fieldPath: "audio", comment: "Звук", type: "string", value: "" },
];
const typeFullForm = { //Полная форма для редактирования набора данных с заголовком и комментарием
	'WeaponCartridge[]': function (param, idx) { return renderJsonArray(param, idx); },
	'AudioClip[]': function (param, idx) { return renderFileArray(param, idx, ".wav"); },
	'Sprite[]': function (param, idx) { return renderSpriteArray(param, idx, spriteArrayMetaData); }, //renderObjectArray(param, idx, spriteArrayMetaData);
	'AnimationSprite[]': function (param, idx) { return renderAnimationSprite(param, idx, frameArrayMetaData); },
	'NameAnimationFire[]': function (param, idx) { return renderObjectArray(param, idx, shotAnimationMetaData); },
	'AnimationSounds[]': function (param, idx) { param.value = getSoundsByClip(param.value); return renderObjectArray(param, idx, animationSoundsMetaData); },
}
const typeLightForm = { //Одно поле для редактирования без заголовка
	'WeaponCartridge': function (param, idx) { return renderWeaponCartridge(param, idx); },
	'weapon.WeaponHandPoints.clip': function (param, idx) { return renderWeaponClip(param, idx, "weapon.WeaponHandPoints.weaponType", ""); },
	'MainIcon': function (param, idx) { return getInputForType(param, idx); },
	"weapon.WeaponHandPoints.weaponType": function (param, idx) { return getInputForWeaponClip(param, idx); },
}

function getInputForWeaponClip(param, index) {
	return getInputHTML(param, index) + `<br><button class="fileInputButton" style="background: var(--external-action-bg);" id="open-animation-editor" onclick="openAnimationEditor();">Редактор клипа</button>`;
}

function renderWeaponClip(param, index, changeParam, newValue) {
	const otherParam = findByPath(changeParam);
	if (otherParam.value != newValue) {
		otherParam.value = newValue;
		renderEditedParams();
		syncParamsToScene();
	}
	ensureWeaponClipNames(param.value); //Добавить parentName и weaponClipName из клипа, если их нет у оружия
	return renderClipFieldHTML(param, index);
}

// Извлекает имя оружия и имя его родителя из пути кривой с типом WeaponHandPoints в клипе
// Пример пути: "man/body/weaponParent/arm/forearm/fingers/weapon" => { weaponClipName: "weapon", parentName: "fingers" }
function getWeaponNamesFromClip(clipValue) {
	try {
		const clipData = JSON.parse(decodeClipBase64ToJsonText(clipValue)); //Данные клипа, декодированные из значения параметра
		const curves = Array.isArray(clipData?.curves) ? clipData.curves : []; //Кривые клипа
		const curve = curves.find(c => String(c?.type || "").includes("WeaponHandPoints") && c?.path); //Кривая WeaponHandPoints с путём к оружию
		if (!curve) return null;
		const segments = String(curve.path).split("/").filter(Boolean); //Сегменты пути кривой
		if (segments.length < 2) return null; //В пути нет сегмента-родителя
		return {
			weaponClipName: segments[segments.length - 1], //Имя оружия - последний сегмент пути
			parentName: segments[segments.length - 2] //Родитель оружия - предпоследний сегмент пути
		};
	} catch (err) {
		console.error("Не удалось разобрать клип для извлечения имён оружия:", err);
		return null;
	}
}

// Добавляет параметры weapon.WeaponHandPoints.parentName и weapon.WeaponHandPoints.weaponClipName через addParam,
// если их нет у редактируемого оружия, и заполняет их значениями из кривой WeaponHandPoints клипа
// У меня есть weapon.WeaponHandPoints.clip, он в renderWeaponClip->ensureWeaponClipNames добавляет параметры parentFieldPath и clipNameFieldPath через addParam. 
function ensureWeaponClipNames(clipValue) {
	if (!clipValue || typeof addParam !== "function") return; //Клип пуст или addParam ещё не загружен
	const parentFieldPath = "weapon.WeaponHandPoints.parentName"; //Путь параметра с именем родителя оружия
	const clipNameFieldPath = "weapon.WeaponHandPoints.weaponClipName"; //Путь параметра с именем оружия в клипе
	const hasParent = !!findByPath(parentFieldPath); //Параметр parentName уже есть у оружия
	const hasClipName = !!findByPath(clipNameFieldPath); //Параметр weaponClipName уже есть у оружия
	if (hasParent && hasClipName) return; //Оба параметра уже добавлены - ничего не делаем
	const names = getWeaponNamesFromClip(clipValue); //Имена оружия и родителя из пути кривой клипа
	if (!names) return;
	if (!hasParent) addParam(parentFieldPath, true, false, false); //Добавить без перерисовки списка
	if (!hasClipName) addParam(clipNameFieldPath, true, false, false); //Добавить без перерисовки списка
	if (!hasParent) updateParam(parentFieldPath, names.parentName);
	if (!hasClipName) updateParam(clipNameFieldPath, names.weaponClipName);
	renderEditedParams(); //Одна перерисовка списка после всех изменений
	//syncParamsToScene();
}

//Строит форму для поля клипа: текстовое поле в ширину, под ним строка кнопок Заменить, Сохранить (иконка), Код, Редактор
function renderClipFieldHTML(param, index) {
	const ext = fileType[param.type] || ".json"; //Расширение файла клипа
	return `<input type="text" class="text-input drop-target" value="${textToInput(param.value)}" onchange="updateParam('${param.startFieldPath}', this.value)" placeholder="${ext}" style="margin-bottom: 2px;" id="${param.startFieldPath}" data-file-input-id="${param.startFieldPath}-file">
	<div style="display: flex; gap: 4px; align-items: center;">
		<label class="fileInputLabel">
		<input type="file" class="fileInput" accept="${ext}" oninput="updateSprite(${index}, this)" id="${param.startFieldPath}-file">
		<div class="fileInputButton" data-tooltip="Открыть другой файл" id="${param.startFieldPath}Rplc">Заменить</div>
		</label>
		<div class="iconButton" data-tooltip="${tr("Сохранить в файл")}" onclick="saveWeaponClipToFile('${param.startFieldPath}', '${idWeaponInput.value + "-" + param.fieldPath + ext}')"><img src="images/download.png"></div>
		<div class="fileInputButton add" data-tooltip="Открыть панель для редактирования" onclick="openTextEditor('${param.startFieldPath}')">Код</div>
		<div class="fileInputButton" style="background: var(--external-action-bg);" data-tooltip="Открыть редактор анимации" onclick="openAnimationEditor();">Редактор</div>
	</div>`;
}

//Сохраняет значение клипа в JSON-файл (значение может быть объектом, JSON-текстом или base64)
function saveWeaponClipToFile(fieldPath, filename) {
	const value = findValueByPath(fieldPath); //Текущее значение параметра клипа
	if (value === undefined || value === null || value === "") { alert(tr('Нет данных для сохранения в файл')); return; }
	let jsonText; //JSON-текст клипа для записи в файл
	try {
		jsonText = decodeClipBase64ToJsonText(value); //Декодируем base64 или берём JSON-текст как есть
	} catch (e) {
		alert(tr('Не удалось декодировать клип') + ': ' + e.message);
		return;
	}
	if (!jsonText) { alert(tr('Нет данных для сохранения в файл')); return; }
	const blob = new Blob([jsonText], { type: "application/json" }); //Файл клипа в формате JSON
	const url = URL.createObjectURL(blob); //Ссылка для скачивания
	const a = document.createElement('a'); //Элемент ссылки для имитации клика
	a.href = url; a.download = filename; document.body.appendChild(a);
	a.click();
	URL.revokeObjectURL(url);
	document.body.removeChild(a);
}


// Преобразует значение параметра в bool (поддерживает строки "true"/"false")
function toBoolValue(value, defaultValue = true) {
	if (value === undefined || value === null || value === "") return defaultValue;
	return value === true || String(value).toLowerCase() === "true";
}

// Собирает массив newObjects из спрайтов оружия в editedParams
function buildWeaponNewObjects(clipInfo) {
	if (!clipInfo) return [];
	const spriteSuffix = "SpriteRenderer.sprite"; // Суффикс параметров со спрайтами
	const result = []; // Список объектов для newObjects
	editedParams.forEach(param => {
		const fullPath = param.startFieldPath || param.fieldPath; // Полный путь параметра (fieldPath может быть сокращён)
		if (!fullPath || !fullPath.endsWith("." + spriteSuffix)) return;
		if (!fullPath.startsWith("weapon.")) return;
		if (!param.value || typeof param.value !== "string") return;
		const prefix = fullPath.slice(0, fullPath.length - spriteSuffix.length - 1); // Путь объекта, например weapon.boltBox
		const segments = prefix.split("."); // Сегменты пути объекта
		const isRoot = segments.length === 1; // Корневой объект оружия
		const objectName = isRoot ? clipInfo.weaponEditorName : segments[segments.length - 1]; // Имя объекта в редакторе анимации
		let parentName = clipInfo.parentName; // Имя родителя в редакторе анимации
		if (!isRoot) {
			const parentSegment = segments[segments.length - 2]; // Предыдущий сегмент пути - родитель объекта
			parentName = parentSegment === "weapon" ? clipInfo.weaponEditorName : parentSegment; // Сегмент "weapon" - это само оружие
		}
		let localPos; // Локальная позиция объекта
		if (isRoot) {
			localPos = { x: localWeaponPosition.x, y: localWeaponPosition.y }; // Копия позиции оружия
			const fingerPoint = findValueByPath("weapon.WeaponHandPoints.fingerPoint"); // Точка пальца оружия
			if (fingerPoint) {
				const fp = parseVector(fingerPoint); // Вектор точки пальца
				localPos.x -= fp[0] || 0;
				localPos.y -= fp[1] || 0;
			}
		} else {
			const v = parseVector(findValueByPath(prefix + ".Transform.localPosition")); // Вектор позиции из параметра
			localPos = { x: v[0], y: v[1] };
		}
		const pivot = parseVector(findValueByPath(prefix + ".SpriteRenderer.sprite.pivotPoint", "(0.5, 0.5)")); // Точка вращения
		const texture = param.value.startsWith("data:") ? param.value : "data:image/png;base64," + param.value; // Текстура в формате data URL
		result.push({
			name: objectName,
			parent: parentName,
			localPosition: { x: localPos.x, y: localPos.y },
			localAngle: parseFloat(findValueByPath(prefix + ".Transform.localEulerAngles.z", 0)) || 0,
			sortingOrder: parseInt(findValueByPath(prefix + ".SpriteRenderer.sortingOrder", 0)) || 0,
			pixelPerUnit: parseFloat(findValueByPath(prefix + ".SpriteRenderer.sprite.pixelPerUnit", 100)) || 100,
			pivotPoint: { x: pivot[0], y: pivot[1] },
			texture: texture,
			enabled: toBoolValue(findValueByPath(prefix + ".SpriteRenderer.enabled", true)),
			isActive: toBoolValue(findValueByPath(prefix + ".gameObject.SetActive", true)),
			canChangePivot: !isRoot,
			canChangeLocalAngle: !isRoot,
			canMove: !isRoot
		});
	});
	// Угол наклона рендера по fingerAngle (в сцене объект уже есть, задаётся только имя и угол)
	const fingerAngle = findValueByPath("weapon.WeaponHandPoints.fingerAngle"); // Угол пальца оружия
	if (fingerAngle !== undefined && fingerAngle !== null && fingerAngle !== "" && !isNaN(parseFloat(fingerAngle)) && fingerAngle != 0) {
		result.push({
			name: "tiltedRender",
			localAngle: parseFloat(fingerAngle),
			isActive: true,
			enabled: true
		});
		result.push({
			name: "fingers",
			parent: "forearm",
			enabled: false //скрыть ладонь, вместо неё будет отображаться tiltedRender под углом
		});
	}
	// Второй магазин (во второй руке) использует ту же текстуру, что и магазин оружия
	const magazine = result.find(o => o.name === "magazine" && o.parent === clipInfo.weaponEditorName); // Магазин оружия
	if (clipInfo.useMagazine && magazine) {
		result.push({
			...magazine,
			name: "magazine2",
			parent: "fingers2",
			localPosition: { x: 0.2, y: 0 }, // Положение в ладони второй руки
			pivotPoint: { ...magazine.pivotPoint },
			sortingOrder: 0,
			isActive: false // Скрыт, показывается в процессе анимации
		});
	}

	return result;
}

// Декодирует значение параметра клипа (base64 с data URI заголовком или чистый base64) в JSON-текст
function decodeClipBase64ToJsonText(base64Value) {
	if (base64Value !== null && typeof base64Value === "object") return JSON.stringify(base64Value); // Значение уже является объектом
	const source = String(base64Value || "").trim(); // Исходная строка значения параметра
	if (!source) return "";
	if (source.startsWith("{")) return source; // Обычный JSON-текст без кодирования
	const pureBase64 = source.replace(/^data:[^;]+;base64,/, ""); // Чистый base64 без data URI заголовка
	const binary = atob(pureBase64); // Декодируем base64 в бинарную строку
	const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0)); // Бинарная строка в байты
	return new TextDecoder("utf-8").decode(bytes); // JSON-текст клипа
}

// Определяет настройки размещения оружия в анимации по путям кривых клипа
function detectClipInfoFromCurves(clipData) {
	const curves = Array.isArray(clipData?.curves) ? clipData.curves : []; // Кривые клипа
	for (const curve of curves) {
		const segments = String(curve?.path || "").split("/"); // Сегменты пути кривой, например man/body/.../fingers3/weapon3
		const weaponIndex = segments.findIndex(seg => /^weapon\d*$/.test(seg)); // Индекс сегмента с именем оружия (weapon, weapon2, weapon3); weaponParent не подходит
		if (weaponIndex < 1) continue; // Оружие не найдено в этом пути или у него нет сегмента-родителя
		const parentName = segments[weaponIndex - 1]; // Ладонь, в которой лежит оружие (fingers, fingers2, fingers3)
		if (!/^fingers\d*$/.test(parentName)) continue; // Родитель оружия должен быть ладонью
		const weaponEditorName = segments[weaponIndex]; // Полное имя оружия в клипе (с числовым суффиксом)
		const useMagazine = curves.some(c => { // Есть ли в клипе магазин как дочерний объект оружия
			const parts = String(c?.path || "").split("/"); // Сегменты пути другой кривой
			const magIndex = parts.indexOf("magazine"); // Индекс сегмента магазина
			return magIndex > 0 && parts[magIndex - 1] === weaponEditorName; // Магазин - дочерний объект оружия
		});
		return { parentName, weaponEditorName, useMagazine };
	}
	return null;
}

// Упаковывает клип с текстурами оружия в localStorage и открывает редактор анимации
async function openAnimationEditor() {
	const clipValue = findValueByPath("weapon.WeaponHandPoints.clip"); // Сохранённый клип (base64), если он есть
	const clipName = findValueByPath("weapon.WeaponHandPoints.weaponType"); // Имя выбранного клипа-шаблона
	const editorWindow = window.open("", "_blank"); // Окно открываем сразу, чтобы браузер не заблокировал popup
	try {
		let clipData; // Данные клипа для редактора анимации
		if (clipValue) {
			// Клип сохранён в параметре оружия - берём его, а не файл шаблона (weaponType при этом пустой)
			clipData = JSON.parse(decodeClipBase64ToJsonText(clipValue));
		} else {
			if (!clipName) {
				throw new Error("Клип не выбран: укажите weaponType или загрузите клип в параметр clip");
			}
			const response = await fetch("animation/clips/" + encodeURIComponent(clipName) + ".json"); // Загрузка клипа (только чтение)
			if (!response.ok) throw new Error("Файл клипа не найден: " + clipName + ".json");
			clipData = await response.json();
		}
		const clipInfo = detectClipInfoFromCurves(clipData) || { parentName: "fingers", weaponEditorName: "weapon", useMagazine: true }; // Настройки размещения из путей кривых клипа или значения по умолчанию
		const newObjects = buildWeaponNewObjects(clipInfo); // Объекты оружия с текстурами
		const oldObjects = Array.isArray(clipData.newObjects) ? clipData.newObjects : []; // Объекты, уже имеющиеся в клипе
		const names = new Set(newObjects.map(o => o.name)); // Имена добавляемых объектов
		clipData.newObjects = oldObjects.filter(o => !names.has(o.name)).concat(newObjects);
		localStorage.setItem(animationClipStorageKey, JSON.stringify(clipData));
		if (editorWindow) editorWindow.location.href = "animation/index.html";
		else window.open("animation/index.html", "_blank");
	} catch (err) {
		if (editorWindow) editorWindow.close();
		console.error(err);
		alert("Не удалось открыть редактор клипа: " + err.message + "\n(Для fetch нужен запуск через локальный http-сервер)");
	}
}


// Кодирует JSON-текст клипа в base64 с data URI заголовком (с поддержкой UTF-8)
function encodeClipJsonToBase64(jsonText) {
	const bytes = new TextEncoder().encode(jsonText); // JSON-текст в виде UTF-8 байтов
	let binary = ''; // Бинарная строка для btoa
	bytes.forEach(byte => { binary += String.fromCharCode(byte); });
	return "data:application/json;base64," + btoa(binary); // Клип в формате data URI, как у параметра типа JsonFile
}

const animationEditorClipStorageKey = "animationEditorClip"; // Ключ localStorage для приёма клипа из редактора анимации (должен совпадать с animation/animator.js)
const animationClipStorageKey = "weaponEditorAnimationClip"; // Ключ localStorage для передачи клипа в редактор анимации
// Считывает клип из localStorage и записывает его в параметр weapon.WeaponHandPoints.clip
function importAnimationClipFromStorage() {
	if (document.visibilityState !== "visible") return; // Страница должна быть открыта и видима
	if (typeof addParam !== "function" || !idWeaponInput) return; // Редактор оружия ещё не инициализирован (onLoaded не выполнен)
	if (typeof selectedWeapon === "undefined" || !selectedWeapon) return; // В редакторе не выбрано оружие - клип не применяем и оставляем его в localStorage до выбора оружия
	const clipText = localStorage.getItem(animationEditorClipStorageKey); // JSON клипа, сохранённый редактором анимации
	if (!clipText) return;
	localStorage.removeItem(animationEditorClipStorageKey); // Клип одноразовый, чтобы не применяться повторно
	try {
		JSON.parse(clipText); // Проверяем, что сохранён корректный JSON
	} catch (err) {
		console.error("Некорректный JSON клипа из редактора анимации:", err);
		alert("Не удалось загрузить клип из редактора анимации: некорректный JSON");
		return;
	}
	const weaponTypeFieldPath = "weapon.WeaponHandPoints.weaponType"; // Путь параметра с именем клипа-шаблона
	if (!editedParams.find(p => p.fieldPath === weaponTypeFieldPath || p.startFieldPath === weaponTypeFieldPath)) {
		addParam(weaponTypeFieldPath); // Добавить раньше clip: его форма (renderWeaponClip) обращается к weaponType при рендере
	}
	const clipFieldPath = "weapon.WeaponHandPoints.clip"; // Путь параметра оружия, хранящего клип как base64
	if (!editedParams.find(p => p.fieldPath === clipFieldPath || p.startFieldPath === clipFieldPath)) {
		addParam(clipFieldPath); // Параметра нет в списке редактируемых - добавить через addParam()
	}
	updateParam(weaponTypeFieldPath, "", false); // Сбросить шаблон: клип теперь хранится в параметре clip
	const base64Value = encodeClipJsonToBase64(clipText); // Клип, закодированный в base64
	const clipField = updateParam(clipFieldPath, base64Value, true); // Записать значение и обновить список параметров
	console.log("Клип из редактора анимации применён к параметру " + clipFieldPath);
	if (clipField) showToast("Клип успешно обновлён");
}

// Отлавливаем открытие/возврат на вкладку редактора оружия и забираем клип из localStorage
window.addEventListener("focus", importAnimationClipFromStorage);
window.addEventListener("pageshow", importAnimationClipFromStorage);
document.addEventListener("visibilitychange", importAnimationClipFromStorage);
window.addEventListener("load", importAnimationClipFromStorage); // Случай, когда редактор оружия открыт заново уже после сохранения клипа

const localWeaponPosition = { x: 0.35, y: 0.13, z: 0 }; //Локальные координаты оружия в руке игрока, в объектах "fingers", "fingers2", "fingers3" у анимации




const spriteArrayMetaData = [
	{ fieldPath: "sprite", comment: "Спрайт, PNG-файл", type: "Sprite", value: "" },
	{ fieldPath: "pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 }
];
const frameArrayMetaData = [
	{ fieldPath: "texture", comment: "Спрайт, PNG-файл", type: "Sprite", value: "" },
	{ fieldPath: "pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 }
];

//{ fieldPath: "имяПоля", comment: "Текст из [Tooltip]", type: "типПоля", value: "значениПоУмолчанию" },
const shotAnimationMetaData = [
	{ fieldPath: "animation", comment: "Имя анимации", type: "string", value: "", options: ["fire", "LabelShotFire"] },
	{ fieldPath: "fire", comment: "Анимация огня/дыма", type: "Transform", value: "gunFlash" },
	{ fieldPath: "audioTimeRandom", comment: "Сдвигать звук для следующего выстрела", type: "float", value: 0.05 },
	{ fieldPath: "chamberStep", comment: "Число выстрелов для анимации", type: "int", value: 0 },
	{ fieldPath: "magazineStep", comment: "Число выстрелов для анимации", type: "int", value: 0 },
	{ fieldPath: "timeFreeze", comment: "Задержка/заморозка оружия при работе анимации", type: "float", value: 0 },
	{ fieldPath: "playWhenEmpty", comment: "Показать анимацию после последнего выстрела перед запуском перезарядки. Например для помповых дробовиков следует отключить параметр", type: "bool", value: false }
];

const animationSoundsMetaData = [
	{ fieldPath: "source", comment: "Звук у выбранной анимации<br>PCM 16-bit 44100Hz", type: "AudioClip", value: "" },
	{ fieldPath: "replace", comment: "Новый звук для замены<br>PCM 16-bit 44100Hz", type: "AudioClip", value: "" },
];





var baseParams = [  //Список параметров, доступные для редактирования у всех оружий
	{ fieldPath: "storeInfo.nameFull", comment: "Название оружия в интерфейсе", type: "string", value: "" },
	{ fieldPath: "storeInfo.author", comment: "Автор модификации. Никнейм для отображения в интерфейсе (необязательно)", type: "string", value: "", placeholder: "pavoldev" },
	{ fieldPath: "storeInfo.authorURL", comment: "Ссылка на вашу страницу в социальных сетях (необязательно)", type: "string", value: "https://", placeholder: "https://youtube.com/@pavoldev" },
	{ fieldPath: "storeInfo.donateURL", comment: "Ссылка для доната.<br>Рядом с кнопкой 'лайк' появится кнопка для доната", type: "string", value: "https://", placeholder: "https://" },
	{ fieldPath: "luaScriptBase64", comment: 'Дополнительный скрипт на языке LUA.<br><a href="info/flat-zombies-ai-doc.txt" target="_blank" data-tooltip="Текстовый файл с описанием проекта для нейросети.<br>Дайте этот файл вашему ИИ и попросите его написать код">Документация для ИИ</a>', type: "LuaScript", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.WeaponAnimation", suffix: ".WeaponAnimation", comment: "Настройка анимации оружия", type: "WeaponHandPoints", value: "", displayName: "WeaponAnimation", isCover: true },
	{ fieldPath: "storeInfo.magModMid", comment: "Увеличенный магазин для покупки", type: "MagazineMod", value: "", displayName: "magModMid", isCover: true },
	{ fieldPath: "storeInfo.magModLarge", comment: "Увеличенный магазин для покупки", type: "MagazineMod", value: "", displayName: "magModLarge", isCover: true },
	{ fieldPath: "storeInfo.magModDrum", comment: "Увеличенный магазин для покупки", type: "MagazineMod", value: "", displayName: "magModDrum", isCover: true },
	{ fieldPath: "weapon.SpriteRenderer.sprite", comment: "Основной спрайт/текстура для оружия, PNG-файл<br>1px = 0.3mm (1mm ≈ 3.333px; PPU=100)", type: "Sprite", suffix: "SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	//{ fieldPath: "cartridgeList", comment: "Список разных видов патронов.<br>Создайте патрон в отдельном <a href='ammo/' target='_blank' title='Открыть в новой вкладке'>Редакторе патронов</a><br>В редакторе нажмите Экспорт файла и загрузите его в список:", type: "WeaponCartridge[]", value: "" },
	{ fieldPath: "storeInfo.silencerGroup", comment: "Из какой категории брать глушители", type: "string", value: "", options: ["pistol", "rifle", "shotgun", "seg12", "mr27", "sniper"] },
	{ fieldPath: "storeInfo.magazineGroup", options: ["ak", "stanag"], comment: "Из какой категории брать магазины.", type: "string", value: "" },
	{ fieldPath: "storeInfo.ammoSlotsStep", comment: "Отступ в интерфейсе на экране со списком патронов", type: "int", value: 0 },
	{ fieldPath: "storeInfo.ammoSlotsCapacity", comment: "Размер списка с патронами для двуствольного ружья", type: "int", value: 0 },
	{ fieldPath: "storeInfo.Image.sprite", comment: "Фоновое изображение для кнопки в интерфейсе, 316x128px<br><span class=\"show-tooltip\" data-tooltip=\"Кнопка имеет переключение цвета и этот цвет накладывается на текстуру в режиме 'Умножение' - белые пиксели текустуры будут полностью окрашиваться в цвет кнопки.\">без альфа-канала.</span>", type: "TextureSprite", value: "" },
	{ fieldPath: "storeInfo.iconBase64", comment: "Иконка оружия для интерфейса<br>320x120px", type: "Image", value: "" },
	{ fieldPath: "storeInfo.silencerPosition", comment: "Координаты глушителя от верхнего угла.", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "storeInfo.editorIconUpdateMode", comment: "Режим обновления иконки iconBase64", type: "string", value: "", options: ["never", "onSave", "onSceneUpdate", "updateNow"] },
	//209 - { fieldPath: "weapon.animationSounds", comment: "Звуки анимации при перезарядке", type: "AnimationSounds[]", value: "" },
	{ fieldPath: "weapon.addedGameObjects", comment: "Список добавленных объектов", type: "string", value: "" },
	{ fieldPath: "weapon.addedComponents", comment: "Список добавленных компонентов MonoBehaviour", type: "string", value: "" }, //в формате "child.SpriteRenderer, otherChild.Collider2D"
	{ fieldPath: "weapon.removedGameObjects", comment: "Список объектов для удаления", type: "string", value: "" },
	{ fieldPath: "weapon.removedComponents", comment: "Список компонентов MonoBehaviour для удаления", type: "string", value: "" },
	{ fieldPath: "weapon.laserEnabled", comment: "Оружие имеет лазерный прицел?", type: "bool", value: true },
	{ fieldPath: "weapon.laserColor", comment: "Цвет лазера", type: "Color", value: "#FF0000" },
	{
		fieldPath: "weapon.caliber", comment: "Калибр оружия. Основной тип патрона<br>Все настройки для урона находятся в патроне", type: "WeaponCartridge", value: "", options:
			[
				["", "• Пистолеты:"],
				[".44Mag", ".44Mag"],
				["10x22", "10x22"],
				["11.43x23", "11.43x23"],
				["22HRN", "22-Hornet (5.6x35R)"],
				["22LR", "22-LR (5.6x15R)"],
				["22MAG", "22-Mag (5.6x27R)"],
				["22SRT", "22-Short (5.6x11R)"],
				["4.6x30", "4.6x30"],
				["44RMM", "44-Rem-Mag (10.9x33R)"],
				["5.7x28", "5.7x28"],
				["9x19", "9x19"],

				["", ""],
				["", "• Штурмовые винтовки:"],
				["5.45x39", "5.45x39"],
				["5.56x30", "5.56x30"],
				["5.56x45", "5.56x45"],
				["6.5x47", "6.5x47"],
				["6.8x43", "6.8x43"],
				["6.8x51", "6.8x51"],
				["65CRC", "6.5-Carcano (6.5x52)"],
				["65CRD", "6.5-Creedmore (6.5x48)"],
				["65GRN", "6.5-Grendel (6.5x39)"],
				["65JAP", "6.5-Jap (6.5x50SR)"],
				["65NRM", "6.5mm-284-Norma (6.5x55)"],
				["65RMM", "6.5-Rem-Mag (6.5x55B)"],
				["65SWD", "6.5x55-SWD (6.5x55)"],
				["6mmBR", "6mm-BR (6x39)"],
				["6x35", "6x35"],
				["6x45", "6x45"],
				["7.62x35", ".300 AAC Blackout (7.62x35)"],
				["7.62x39", "7.62x39"],
				["7.62x51", "7.62x51 NATO/Russia"],
				["7.62x40", "7.62x40"],
				["730WTR", "7-30-Waters (7x51R)"],
				["7mm08", "7mm-08-Rem (7x51)"],
				["7mmRMM", "7mm-Rem-Mag (7x64B)"],
				["7mmSAUM", "7mm-Rem-SAUM (7x51)"],
				["7mmSTW", "7mm-STW (7x72B)"],
				["7mmWBY", "7mm-Wtby-Mag (7x65B)"],
				["7mmWSM", "7mm-WSM (7x53)"],
				["7x57M", "7x57-Msr (7x57)"],
				["7x61SH", "7x61mm-S&H (7x61B)"],
				["7x64BRN", "7x64mm-Brenneke (7x64)"],
				["9x39", "9x39"],
				["9.3x74R", "9.3x74R"],
				["93x57M", "9.3x57-Msr (9.3x57)"],
				["93x62M", "9.3x62-Mauser"],
				["93x64B", "9.3x64-Brenneke"],
				["9x57M", "9x57-Msr (9x57)"],
				["7.62x51S", "308-Winchester (7.62x51)"],
				["338SPC", "338-Spectre (8.6x32)"],
				["338WSP", "338-Whisper (8.6x38)"],
				["338WSP2", "338-Whisper (8.6x38)-"],
				["3855W", "38-55 (9.6x53R)"],
				["4570G", "45-70-Gov (11.43x53R)"],
				["458SCM", "458-Socom (11.6x40)"],
				["500WSP", "500-Whisper (13.0x37)"],
				["50BWF", "50-Beowulf (12.7x42)"],

				["", ""],
				["", "• Тяжёлые винтовки:"],
				["7.62x54", "7.62x54R"],
				["10.3x77", "408-Chey-Tac (10.3x77)"],
				["12.7x108", "12.7x108"],
				["12.7x55", "12.7x55"],
				["12.7x81B", "12.7x81-Breda"],
				["12.7x81V", "12.7x81-Vickers"],
				["12.7x99", "12.7x99 - .50BMG"],
				["12.7x99P", "12.7x99P"],
				["12x70", "12x70"],
				["145x114", "14-5mmX114 (14.5x114)"],
				["224WBY", "224-Wtby-Mag (5.7x49B)"],
				["225WIN", "225-Win (5.6x49R)"],
				["240WBY", "240-Wtby-Mag (6.2x63B)"],
				["243WIN", "243-Win (6.2x52)"],
				["243WSSM", "243-WSSM (6.2x42)"],
				["2506R", "25-06-Rem (6.5x63)"],
				["250SVG", "250-Savage (6.5x48)"],
				["2520W", "25-20-Win (6.5x34R)"],
				["2535W", "25-35-Win (6.5x52R)"],
				["257RBT", "257-Roberts (6.5x57)"],
				["257WBY", "257-Wtby-Mag (6.5x65B)"],
				["25REM", "25-Rem (6.5x52)"],
				["25WSSM", "25-WSSM (6.5x42)"],
				["260REM", "260-Rem (6.5x51)"],
				["264WM", "264-Win-Mag (6.5x64B)"],
				["270WBY", "270-Wtby-Mag (7x65B)"],
				["270WIN", "270-Win (7x64)"],
				["270WSM", "270-WSM (7x53)"],
				["280REM", "280-Rem (7x64)"],
				["284WIN", "284-Win (7x55)"],
				["7.62x67", "300-Win-Mag (7.62x67)"],
				["33806", "338-06 (8.6x63)"],
				["338EDG", "338-Edge (8.6x72)"],
				["338FED", "338-Federal (8.6x51)"],
				[".338LM", "338 Lapua Magnum (8.6x70)"],
				["338MLE", "338-Marlin-Express (8.6x48R)"],
				["338NM", "338-Norma-Mag (8.6x64)"],
				["338NMM", "338-Norma-Magnum (8.6x63)"],
				["338RCM", "338-RCM (8.6x51)"],
				["338RUM", "338-RUM (8.6x70)"],
				["338WBY", "338-378-Wtby-Mag (8.6x74B)"],
				["338WM", "338-Win-Mag (8.6x64B)"],
				["340WBY", "340-Wtby-Mag (8.6x72B)"],
				["348WIN", "348-Win (8.8x57R)"],
				["350RGB", "350-Rigby (9.1x70)"],
				["350RM", "350-Rem-Mag (9.1x55B)"],
				["356WIN", "356-Win (9.1x51SR)"],
				["358NM", "358-Norma-Mag (9.1x64B)"],
				["358WIN", "358-Win (9.1x51)"],
				["35REM", "35-Rem (9.1x49)"],
				["35WHL", "35-Whelen (9.1x63)"],
				["370SKO", "370-Sako (9.3x66)"],
				["375CT", "375-CheyTac (9.5x77)"],
				["375FLG", "375-H&H-Flanged (9.5x72R)"],
				["375HH", "375-H&H-Mag (9.5x72B)"],
				["375RUG", "375-Ruger (9.5x65)"],
				["375RUM", "375-RUM (9.5x72)"],
				["375WBY", "375-Wtby (9.5x72B)"],
				["375WIN", "375-Win (9.5x51R)"],
				["378WBY", "378-Wtby-Mag (9.5x74B)"],
				["400HH", "400-H&H (10.2x72B)"],
				["404JEF", "404-Jeffery (10.7x73)"],
				["405WIN", "405-Win (10.5x65R)"],
				[".408CT", "408-Chey-Tac (10.4x77)"],
				["416BTT", "416-Barrett (10.6x83)"],
				["416NE", "416-500-NE (10.6x76R)"],
				["416RGB", "416-Rigby (10.6x74)"],
				["416RMM", "416-Rem-Mag (10.6x72B)"],
				["416RUG", "416-Ruger (10.6x65)"],
				["416RUM", "416-RUM (10.6x72)"],
				["416TYL", "416-Taylor (10.6x64B)"],
				["416WBY", "416-Wtby-Mag (10.6x74B)"],
				["425WR", "425-Westly-Richards (11.0x67)"],
				["444MRL", "444-Marlin (10.9x57R)"],
				["450400", "450-400 (10.3x73R)"],
				["450BMS", "450-Bushmaster (11.5x43)"],
				["450MRL", "450-Marlin (11.6x53B)"],
				["450NE", "450-Nitro-Express (11.6x82R)"],
				["450RGB", "450-Rigby (11.6x73)"],
				["458WM", "458-Win-Mag (11.6x64B)"],
				["460STY", "460-Steyr (11.7x90)"],
				["460WBY", "460-Wtby-Mag (11.6x74B)"],
				["465HH", "465-H&H (11.8x82.5R)"],
				["470NE", "470-Nitro-Express (12.1x82R)"],
				["475NE2", "475-Nitro-Express-#2 (12.3x89R)"],
				["475TRN", "475-Turnbull (12.1x56R)"],
				["476WR", "476-Westly-Richards (12.1x61)"],
				["500465", "500-465-H&H-Flanged (12.2x82R)"],
				["500AS", "500-A-Square (13.0x72B)"],
				["500JEF", "500-Jeffery (13.0x70)"],
				["500NE", "500-Nitro-Express (13.0x76R)"],
				["500NE3", "500-Nitro-Express-3.25 (13.0x83R)"],
				["505GBS", "505-Gibbs (13.0x80)"],
				["50ALK", "50-Alaskan (13x53R)"],
				["577NE", "577-Nitro-Express (14.9x76R)"],
				["600CQR", "600-CQ-Rimless (15.7x76)"],
				["600NE", "600-Nitro-Express (15.7x76R)"],
				["40x46", "40x46"],
				["", ""],
				["arrows", "arrows"]
			]
	}
]



var sampleParams = [ //Список всех параметров, относящиеся только к оружию в руках
	{ fieldPath: "weapon.laserSight.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.laserSight.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.laserSight.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.laserSight.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.laserSight.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.laserSight.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.laserSight.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.laserSight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.magazine.SpriteRenderer.sprite", comment: "Магазин оружия, спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.magazine.bullet.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltRender.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.boltRender.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.boltRender.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltRender.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.boltRender.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.boltRender.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.boltRender.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltHandle.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.boltHandle.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.boltHandle.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltHandle.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.boltHandle.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.boltHandle.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.boltHandle.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.boltHandle.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.sight.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.sight.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.sight.SpriteRenderer.sprite", comment: "Прицел на оружии, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.sight.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.sight.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.sight.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.sight.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.sight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.SpriteRenderer.sprite", comment: "Рукоятка, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.handgrip.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.handgrip.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.handgrip.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.handgrip.SpriteRenderer.sprite", comment: "Рукоятка. Может использоваться для дополнительного отображения пальцев.", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.handgrip.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.handgrip.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.handgrip.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.handgrip.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.handgrip.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.cover.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.cover.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.cover.SpriteRenderer.sprite", comment: "Крышка пулемёта, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.cover.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.cover.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.cover.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.cover.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.cover.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.cover.sight.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.cover.sight.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.cover.sight.SpriteRenderer.sprite", comment: "Прицел на оружии, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.cover.sight.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.cover.sight.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.cover.sight.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.cover.sight.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.cover.sight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.lasersight.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.lasersight.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.lasersight.SpriteRenderer.sprite", comment: "Лазер на оружии, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.lasersight.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.lasersight.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.lasersight.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.lasersight.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.lasersight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltHandle.boltRender.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.boltHandle.boltRender.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.boltHandle.boltRender.SpriteRenderer.sprite", comment: "Рукоятка затвора, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltHandle.boltRender.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.boltHandle.boltRender.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.boltHandle.boltRender.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.boltHandle.boltRender.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.boltHandle.boltRender.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.sight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.audioShot", comment: "Звук выстрела, PCM 16-bit 44100Hz", type: "AudioClip", value: "" },
	{ fieldPath: "weapon.WeaponSilencerMod.localPoint", comment: "Координаты глушителя на стволе", type: "Vector3", value: "(0, 0, 0)", spritePreview: "images/silencer.png", spritePivotPoint: { x: 0, y: 0.5 }, spritePixelPerUnit: 100 },
	{ fieldPath: "weapon.laserPosition", comment: "Позиция лазера от точки вращения оружия", type: "Vector2", value: "(0, 0)", spritePreview: "images/laser.png", spritePivotPoint: { x: 0, y: 0.5 }, spritePixelPerUnit: 100, sortingOrder: 1 },
	{ fieldPath: "weapon.gunFlash.SpriteRenderer.sprite", comment: "Огонь от выстрела", type: "Renderer", value: "", suffix: ".SpriteRenderer.sprite" },
	{ fieldPath: "weapon.gunFlash.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.gunFlash.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.gunFlash.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.gunFlash.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.Transform.localPosition", comment: "Координаты огня от выстрела", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.gunFlash.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	//{ fieldPath: "weapon.shotAnimations", comment: "Анимация выстрела", type: "NameAnimationFire[]", value: "" },
	{ fieldPath: "weapon.shotAnimations[0].animation", comment: "Анимация выстрела", type: "string", value: "fire", options: ["fire", "LabelShotFire"] },
	{ fieldPath: "weapon.strikeAnimations[0]", comment: "Анимация выстрела", type: "string", value: "fire", options: ["fire", "LabelShotFire"] },
	{ fieldPath: "weapon.gunFlash.AnimatorSprite.animations", comment: "Список анимаций", type: "AnimationSprite[]", value: "" },
	{ fieldPath: "weapon.gunFlash.AnimatorSprite.initialAnimation", comment: "Имя текущей анимации", type: "string", value: "" },
	{ fieldPath: "weapon.gunFlash.AnimatorSprite.playStart", comment: "Воспроизвести при старте", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.AnimatorSprite.timeScale", comment: "Множитель скорости анимаций", type: "float", value: 0 },
	{ fieldPath: "weapon.gunFlash.AnimatorSprite.speed", comment: "Скорость/Частота кадров в секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.gunFlash.AnimatorSprite.reverse", comment: "Воспроизвести в обратном порядке", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.AnimatorSprite.loop", comment: "Проигрывать повторно", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.randomRotate", comment: "Случайный поворот", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.flipX", comment: "Отражать случайно по горизонтали/вертикали", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.flipY", comment: "Отражать случайно по горизонтали/вертикали", type: "bool", value: true },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.direction", comment: "Направление движения", type: "float", value: 0 },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.directionRange", comment: "Отклонение по обе стороны от направления ", type: "float", value: 0 },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.speedMin", comment: "Скорость, метр/секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.speedMax", comment: "Макс скорость, метр/секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.gunFlash.WeaponShotEffect.nextEffectShot", comment: "Передать событие следующему эффекту ", type: "WeaponShotEffect", value: "" },
	// { fieldPath: "weapon.gunFlash2.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	// { fieldPath: "weapon.gunFlash2.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	// { fieldPath: "weapon.gunFlash2.AnimatorSprite.initialAnimation", comment: "Имя текущей анимации", type: "string", value: "" },
	// { fieldPath: "weapon.gunFlash2.AnimatorSprite.playStart", comment: "Воспроизвести при старте", type: "bool", value: true },
	// { fieldPath: "weapon.gunFlash2.AnimatorSprite.animations", comment: "Список анимаций", type: "AnimationSprite[]", value: "" },
	// { fieldPath: "weapon.gunFlash2.AnimatorSprite.timeScale", comment: "Множитель скорости анимаций", type: "float", value: 0 },
	// { fieldPath: "weapon.gunFlash2.AnimatorSprite.speed", comment: "Скорость/Частота кадров в секунду", type: "float", value: 0 },
	// { fieldPath: "weapon.gunFlash2.AnimatorSprite.reverse", comment: "Воспроизвести в обратном порядке", type: "bool", value: true },
	// { fieldPath: "weapon.gunFlash2.AnimatorSprite.loop", comment: "Проигрывать повторно", type: "bool", value: true },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.randomRotate", comment: "Случайный поворот", type: "bool", value: true },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.flipX", comment: "Отражать случайно по горизонтали/вертикали", type: "bool", value: true },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.flipY", comment: "Отражать случайно по горизонтали/вертикали", type: "bool", value: true },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.direction", comment: "Направление движения", type: "float", value: 0 },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.directionRange", comment: "Отклонение по обе стороны от направления ", type: "float", value: 0 },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.speedMin", comment: "Скорость, метр/секунду", type: "float", value: 0 },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.speedMax", comment: "Макс скорость, метр/секунду", type: "float", value: 0 },
	// { fieldPath: "weapon.gunFlash2.WeaponShotEffect.nextEffectShot", comment: "Передать событие следующему эффекту ", type: "WeaponShotEffect", value: "" },
	// { fieldPath: "weapon.gunFlash2.SpriteRenderer.sprite", comment: "Спрайт/текстура выстрела, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	// { fieldPath: "weapon.gunFlash2.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	// { fieldPath: "weapon.gunFlash2.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	// { fieldPath: "weapon.gunFlash2.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	// { fieldPath: "weapon.gunFlash2.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	// { fieldPath: "weapon.gunFlash2.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.fingers.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.boltRender.fingers.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.boltRender.fingers.SpriteRenderer.sprite", comment: "Спрайт/текстура пальцев, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltRender.fingers.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.boltRender.fingers.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.boltRender.fingers.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.boltRender.fingers.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.fingers.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltBox.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.boltBox.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.boltBox.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltBox.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.boltBox.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.boltBox.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.boltBox.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.boltBox.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltHandle.fingers.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.boltHandle.fingers.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.boltHandle.fingers.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltHandle.fingers.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltHandle.fingers.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.boltHandle.fingers.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.boltHandle.fingers.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.boltHandle.fingers.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.boltHandle.fingers.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.barrel.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.barrel.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.barrel.SpriteRenderer.sprite", comment: "Спрайт/текстура ствола, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.barrel.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.barrel.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.barrel.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.barrel.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.barrel.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.handgrip.SpriteRenderer.sprite", comment: "Рукоятка. Может использоваться для дополнительного отображения пальцев.", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.boltRender.handgrip.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.boltRender.handgrip.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.boltRender.handgrip.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.boltRender.handgrip.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.handgrip.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.lasersight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.laserSight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.barrel.lasersight.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.barrel.lasersight.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.barrel.lasersight.SpriteRenderer.sprite", comment: "Лазер на оружии, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.barrel.lasersight.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.barrel.lasersight.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.barrel.lasersight.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.barrel.lasersight.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.barrel.lasersight.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.boltRender.fingers.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.strikeAnimations", comment: "Случайная анимация выстрела", type: "String[]", value: "" },
	{ fieldPath: "weapon.delayBullet", comment: "Задержка перед запуском пули после нажатия на курок, в скндх.", type: "float", value: 0 },
	{ fieldPath: "weapon.boltParentName", comment: "Родительский объект для запуска пули", type: "string", value: "" },
	{ fieldPath: "weapon.bloodySkinManager", comment: "Следы крови на оружии после удачных попаданий", type: "ListDamagesSprites", value: "" },
	{ fieldPath: "weapon.boltRender.handgrip.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.boltRender.handgrip.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.id", comment: "Идентификатор патрона, чтобы отличать его от всех остальных", type: "string", value: "" },
	{ fieldPath: "weapon.cartridge.damage", comment: "Наносимый урон от всех пуль.<br>Будет распределен между всеми пулями", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.stopPower", comment: "Останавливающий эффект [0-1]<br>Зомби сам решает как реагировать на этот параметр", type: "float", value: 0, min: 0, max: 1 },
	//{ fieldPath: "weapon.cartridge.noiseVolume", comment: "Громкость шума/выстрела от патрона", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.impulse", comment: "Импульс ForceMode2D.Impulse.<br>Будет распределен между всеми пулями", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.arrowsPerShot", comment: "Кол-в во стрел/снарядов при одном выстреле", type: "int", value: 0 },
	{ fieldPath: "weapon.cartridge.angleScatter", comment: "Максмлн отклонение пули в градусах, для создания разброса", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.evenlySpread", comment: "Равномерное распределение пуль", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.timeTriggers", comment: "Время активности триггеров для снаряда. За это время снаряд должен успеть попасть в цель и затем объекты будут отключены для оптимизации", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.distHitArrow", comment: "Дистанция, в пределах которой снаряд будет фиксировать попадание", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.shellSkin", comment: "Гильза для оружия", type: "Image", value: "" },
	{ fieldPath: "weapon.cartridge.caliberName", comment: "Калибр патрона. Разные типы патрона одного калибра должны иметь одинаковое название", type: "string", value: "" },
	{ fieldPath: "weapon.cartridge.iconButtonSprite", comment: "Иконка патрона для кнопки в интрфейсе", type: "Image", value: "" },
	{ fieldPath: "weapon.cartridge.iconListSprite", comment: "Иконка патрона для отображения в списке с магазином из автоматической винтовки", type: "Image", value: "" },
	{ fieldPath: "weapon.cartridge.bullets", comment: "Кол-в во пуль при одном выстреле", type: "int", value: 0 },
	{ fieldPath: "weapon.cartridge.angleRandom", comment: "Максмлн отклонение пули в градусах, для создания разброса", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.angleSpread", comment: "Равномерное распределение пуль", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.velocityMax", comment: "Ограничение скорости тела после импульса, чтобы тело не улетало далёко", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.angularMax", comment: "Ограничение скорости вращения тела после импульса, чтобы тело не улетало далёко", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.distance", comment: "Дистанция пули для поиска столкновений", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.penetration.modeHit", comment: "• FIRST - Фиксировать все попадания пули, начиная с первого;<br>• RANDOM_ONCE - выбрать только одно попадание в диапазоне [minDist - maxDist], например для взрыва;<br>• RANDOM_FIRST - режим пули с дробью, выбрать любое попадание в диапазоне [minDist - maxDist], а затем фиксировать все остальные проникающие попадания в остальные объекты", type: "ModeHit", value: "" },
	{ fieldPath: "weapon.cartridge.penetration.minHits", comment: "Сколько минимум попаданий фиксировать для одной пули", type: "int", value: 0 },
	{ fieldPath: "weapon.cartridge.penetration.maxHits", comment: "Сколько максимум попаданий фиксировать для одной пули", type: "int", value: 0 },
	{ fieldPath: "weapon.cartridge.penetration.minDist", comment: "Расстояние, на котором фиксировать второе попадание", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.penetration.maxDist", comment: "Расстояние, после которого больше не фиксировать другие попадания", type: "float", value: 0 },
	{ fieldPath: "weapon.cartridge.penetration.findExitPoint", comment: "Для каждого попадания вычислить точку выхода пули из тела после скозного проникновения", type: "bool", value: true },
	{ fieldPath: "weapon.cartridge.penetration", comment: "Параметры проникновения для одной пули. Запись попадания пули, если оно проиcходит в разные игровые объекты, которые находятся в разных родительских объектах", type: "HitsBullet", value: "" },
	{ fieldPath: "weapon.cartridge.penetrationDamage", comment: "Снижение урона после прохождения пули сквозь тела. Для первого попадания сохраняем урон, если оно будет проходить сквозь тела без остановки", type: "PhysicsMaterialMultiply[]", value: "" },
	{ fieldPath: "weapon.cartridge.hitEffects", comment: "Эффекты попадания", type: "WeaponEffectsHits", value: "" },
	{ fieldPath: "weapon.reloadBoltStop", comment: "Винтовка имеет затворную задержку. При перезарядке использовать две анимации reloadEmpty и reload", type: "bool", value: true },
	{ fieldPath: "weapon.beltFeeder", comment: "Оружие устроено как пулемёт с лентой патронов.<br>Сбрасывать патронник при перезарядке и использовать только одну анимацию reloadEmpty", type: "bool", value: true },

	{ fieldPath: "weapon.addBulletsReload", comment: "Добавление патронов в магазин после анимации перезарядки", type: "int", value: 0 },
	{ fieldPath: "weapon.magazinePlayStep", comment: "Кол-во патронов из магазина для запуска анимации", type: "int", value: 0 },
	{ fieldPath: "storeInfo.magazineSize", comment: "Кол-во патронов в магазине", type: "int", value: 0 },
	{ fieldPath: "weapon.magazineMax", displayName: "magazineSize", comment: "Кол-во патронов в одном магазине", type: "int", value: 0 },
	{ fieldPath: "weapon.magazineStep", comment: "Кол-во патронов из магазина для запуска анимации", type: "int", value: 0 },
	{ fieldPath: "weapon.magazineEmptyStep", comment: "Запустить анимацию после полного опустошения одного отсека магазина", type: "bool", value: true },
	{ fieldPath: "weapon.magazineDrop.position", comment: "Выкидывать магазин при перезарядке. Локальные координаты", type: "Vector2", value: "(0, 0)", spritePreview: "images/point.png" },
	{ fieldPath: "weapon.magazineDrop.angleRotation", comment: "Наклон объекта в локальных координатах", type: "int", value: 0 },
	{ fieldPath: "weapon.magazineDrop.angle", comment: "Направление выброса в локальных координатах", type: "int", value: 0 },
	{ fieldPath: "weapon.magazineDrop.angleScatter", comment: "Случаное отклонение от основного направления", type: "int", value: 0 },
	{ fieldPath: "weapon.magazineDrop.impulse.min", comment: "Скорость выбрасывания", type: "float", value: 0 },
	{ fieldPath: "weapon.magazineDrop.impulse.max", comment: "Скорость выбрасывания", type: "float", value: 0 },
	{ fieldPath: "weapon.magazineDrop.angleSpeed.min", comment: "Скорость вращения в секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.magazineDrop.angleSpeed.max", comment: "Скорость вращения в секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.magazineDrop.quantity", comment: "Сколько гильз выбросить одновеременно", type: "int", value: 0 },
	{ fieldPath: "weapon.chamberAnimationStep", comment: "Число выстрелов для анимации", type: "int", value: 0 },
	{ fieldPath: "weapon.timeFreezeShot", comment: "Дополнительная задержка/заморозка оружия после выстрела на основе magazinePlayStep или chamberAnimationStep", type: "float", value: 0 },
	{ fieldPath: "weapon.playEmptyBoltAnimation", comment: "Показать анимацию затвора перед запуском перезарядки. Например для помповых дробовиков лучше отключить параметр", type: "bool", value: true },
	{ fieldPath: "weapon.shotAudioList", comment: "Случайный звук выстрела, PCM 16-bit 44100Hz", type: "AudioClip[]", value: "" },
	{ fieldPath: "weapon.shellDrop.position", comment: "Гильза. Локальные координаты", type: "Vector2", value: "(0, 0)", spritePreview: "images/shell.png", spritePivotPoint: { x: 0.08, y: 0.5 }, spritePixelPerUnit: 100 },
	{ fieldPath: "weapon.shellDrop.angleRotation", comment: "Наклон объекта в локальных координатах", type: "int", value: 0 },
	{ fieldPath: "weapon.shellDrop.angle", comment: "Направление выброса в локальных координатах", type: "int", value: 0 },
	{ fieldPath: "weapon.shellDrop.angleScatter", comment: "Случаное отклонение от основного направления для гильзы", type: "int", value: 0 },
	{ fieldPath: "weapon.shellDrop.impulse.min", comment: "Скорость выбрасывания гильзы", type: "float", value: 0 },
	{ fieldPath: "weapon.shellDrop.impulse.max", comment: "Скорость выбрасывания гильзы", type: "float", value: 0 },
	{ fieldPath: "weapon.shellDrop.angleSpeed.min", comment: "Скорость вращения в секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.shellDrop.angleSpeed.max", comment: "Скорость вращения в секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.shellDrop.quantity", comment: "Сколько гильз выбросить одновеременно", type: "int", value: 0 },

	{ fieldPath: "weapon.recoilSteps", comment: "Скорость увеличения отдачи. Количесво шагов для достижения угла, указанного в recoilMax", type: "int", value: 0 },
	{ fieldPath: "weapon.recoilMax", comment: "Максимальный угол отдачи, в градусах", type: "float", value: 0 },
	{ fieldPath: "weapon.recoilDecrease", comment: "Скорость снижения отдачи до нуля, в градусы/секунду", type: "float", value: 0 },
	{ fieldPath: "weapon.shotDirection", comment: "Угол отклонения после выстрела", type: "float", value: 0 },

	{ fieldPath: "weapon.bolt", comment: "Ствол. Точка где начинается ствол оружия.<br>Точка, где будет появляться пуля и откуда начинается поиск столкновений", type: "Vector3", value: "(0, 0, 0)", spritePreview: "images/point.png" },
	{ fieldPath: "weapon.flashlight", comment: "Локальные координаты фонарика", type: "Vector3", value: "(0, 0, 0)", spritePreview: "images/flashlight.png", spritePivotPoint: { x: 0, y: 0.5 }, spritePixelPerUnit: 100 },
	{ fieldPath: "weapon.flashlightParent", comment: "Родительский объект для фонарика<br>Для холодного оружия использовать плечо для фонарика, т.к. возникает баг, когда оружие вращается и движется во время анимации, фонарик будет вертеться вместе с оружием", type: "string", value: "", options: ["head", "weaponParent"] },
	{ fieldPath: "weapon.scaleAngleScatter", comment: "Множитель угола для разброса пуль, если ствол оружия длинный, то разброс должен быть меньше", type: "float", value: 0 },
	//{ fieldPath: "weapon.damageScale", comment: "Множитель урона", type: "float", value: 0, min: 0.8, max: 3 },
	{ fieldPath: "weapon.animationClip", comment: "Анимация оружия", type: "AnimationClip", value: "" },
	{ fieldPath: "weapon.reloadScaleTime", comment: "Множитель для скорости перезарядки<br>Скорость анимации и время для перезарядки [0.5-2]", type: "float", value: 0, min: 0.5, max: 2 },
	{ fieldPath: "weapon.cameraSnake", comment: "Дистанция для смещения камеры в одну сторону во время тряски при стрельбе", type: "Vector3", value: "(0, 0, 0)" },
	{ fieldPath: "weapon.cameraShakeTime", comment: "Длительность тряски (в секундах)", type: "float", value: 0 },
	{ fieldPath: "weapon.cameraSizeScale", comment: "Размер камеры", type: "float", value: 0 },
	{ fieldPath: "weapon.playerScaleMove", comment: "Множитель для скорости перемещения у игрока [0-1]", type: "float", value: 0, min: 0, max: 1 },
	{ fieldPath: "weapon.automat", comment: "Автоматическое оружие", type: "bool", value: true },
	{ fieldPath: "weapon.fireRateInMinute", comment: "Скорострельность<br>Кол-во выстрелов в минуту", type: "int", value: 0 },
	{ fieldPath: "weapon.chamberSize", comment: "Кол-во патронов в патроннике внутри оружия", type: "int", value: 0 },
	{ fieldPath: "weapon.Musket.chamberSize", comment: "Кол-во патронов в патроннике внутри оружия", type: "int", value: 0 },

	{ fieldPath: "weapon.WeaponSilencerMod.bolt", comment: "Родительский объект для глушителя<br>Глушитель будет размещён в этом объекте", type: "Transform", value: "" },
	{ fieldPath: "weapon.WeaponSilencerMod.smoke", comment: "Дым от выстрела", type: "WeaponShotEffect", value: "" },
	{ fieldPath: "weapon.WeaponSilencerMod.doublePistol", comment: "Второй пистолет", type: "Transform", value: "" },

	{ fieldPath: "storeInfo.silencerSmall.SpriteRenderer.sprite", comment: "Укороченный глушитель.<br>Черно-белая текстура для умножения на RGB-цвет.", type: "TextureSprite", value: "", ignoreValue: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACcAAAAWCAYAAABDhYU9AAAA20lEQVR4AeySMQrCQBBFhyUeIBBSBhtr2/TpvYGdVe4gBLxFwMYb2Nt4AwOp7EyRMnWaBOcLu5h2qx9Y2AczAwuPP2NEZGNpmqZgwPoYLX6vbdtDkiQPBuACKScXx/EZAwasi5NTqX0URcIAXBT5l5M0TSmAGDB1XR+VNxo2jK7xqmzZxOCzWCsGTAQ5322E5EJyvgn4/lvPzY3jKAzYpE3XdTsVumEwDIMwABdgqqr6lGV5QsPGOm5umqY7S3LWxSXX9/1Fh08G4IKgIDdrMed5/sqyrGAALnD6AgAA//86okXkAAAABklEQVQDAHJ/B8D83HhjAAAAAElFTkSuQmCC" },
	{ fieldPath: "storeInfo.silencerSmall.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0, 0.5)" },
	{ fieldPath: "storeInfo.silencerSmall.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "storeInfo.silencerSmall.SpriteRenderer.color", comment: "Цвет глушителя. Цвет используется в режиме 'Умножения'", type: "Color", value: "#434343" },
	{ fieldPath: "storeInfo.silencerMedium.SpriteRenderer.sprite", comment: "Базовый средний глушитель.<br>Черно-белая текстура для умножения на RGB-цвет.", type: "TextureSprite", value: "", ignoreValue: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAATCAYAAAAwE0VbAAABD0lEQVR4AezSP2qEQBTH8ecIKwgKlla5wGJnu1gmIOYY24k5RiqrrT1EirCNVS6x7VbWiv9A2bzfg80d3hDwCzNW85k3hohc2wLKVFUVtG17QV3XXbTWNE3AAzJAUVEUJ9/3z8gYc9ZamqYnRpGgHMd5w0Z7QRCIQ1CHw+FVOwjnfzoE5brui+d5pD04gDN1XX/wwomiiFAYhqQ1ODgyPLJPLGxKnp9NIFj+UbgFDf1Nqu97QuM4ktaeF272ff/GZpom0h4cyJRl+Y6FTcnzW9d1sAHFr04cgmLQD2fDJw5Bbdv2ZYNoWRZxCGqe5yv/uCEe4U1rwzBcMRygHnme37MsO6I4jo9aS5LkzqjHLwAAAP//n0b8ywAAAAZJREFUAwBAFtsZM3pYhQAAAABJRU5ErkJggg==" },
	{ fieldPath: "storeInfo.silencerMedium.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0, 0.5)" },
	{ fieldPath: "storeInfo.silencerMedium.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "storeInfo.silencerMedium.SpriteRenderer.color", comment: "Цвет глушителя. Цвет используется в режиме 'Умножения'", type: "Color", value: "#434343" },
	{ fieldPath: "storeInfo.silencerLarge.SpriteRenderer.sprite", comment: "Удлиненный глушитель.<br>Черно-белая текстура для умножения на RGB-цвет.", type: "TextureSprite", value: "", ignoreValue: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAUCAYAAAA9djs/AAABJUlEQVR4AeyUoW6EQBCGNwsNOBqSYhpS0UPXkBSNgKQSUdOkL1BbxQOgautQlSdKSJM+A7ZBXkNyor4IBALa+TfhcnePsHNkP5jdUd+/E6QQ4myfoigu6rpe6c7iLKlQqyzLKxBF0UcYhhvdadv2BuIqgKqqHoMg2ADDMG7R0B3btjM4SpK/dF33BRtOWJZ1D1/pOM4rFecEq0WTfg1hScUdCq6of4DneYIby4WrAEzTFNw4CGDZcPyqCeAovjifAkASwzAIbsAbqAno+15wA/JABYCCK6cApml643T7x66yaZpnCuHnuKH7npy/4CjzPP+l54kOtgCHHBjH8R2eEq8syz7jOA4ANdbzPG91p+u6NdwRwB8VO5IkefB9f6U7aZp+w/sfAAD//+yP3r4AAAAGSURBVAMADgd8VlJwyOMAAAAASUVORK5CYII=" },
	{ fieldPath: "storeInfo.silencerLarge.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0, 0.5)" },
	{ fieldPath: "storeInfo.silencerLarge.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "storeInfo.silencerLarge.SpriteRenderer.color", comment: "Цвет глушителя. Цвет используется в режиме 'Умножения'", type: "Color", value: "#434343" },


	{ fieldPath: "weapon.WeaponMagazineMod.alignmentPoint", displayName: "alignmentPoint", comment: "Точка на оружии для увеличенного магазина", type: "string", value: "TopLeft", options: ["Pivot", "Center", "TopCenter", "BottomCenter", "MiddleLeft", "MiddleRight", "TopLeft", "TopRight", "BottomLeft", "BottomRight", "Custom"] },
	{ fieldPath: "weapon.WeaponMagazineMod.customPoint", displayName: "customPoint", comment: "Точка на оружии для крепления магазина<br>Локальные координаты относительно оружия при alignmentPoint = Custom", type: "Vector2", value: "(0, 0)", spritePreview: "images/magazinePoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 2500, spriteName: "WeaponMagazineMod.customPoint" },
	{ fieldPath: "storeInfo.magModMid.option.title", comment: "Название варианта", type: "string", value: "" },
	{ fieldPath: "storeInfo.magModMid.option.sprite", comment: "Текстура спрайта магазина", type: "TextureSprite", value: "" },
	{ fieldPath: "storeInfo.magModMid.option.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "storeInfo.magModMid.option.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "storeInfo.magModMid.option.capacity", comment: '<span class="show-tooltip" data-tooltip="Количесво патронов должно быть<br>больше чем magazineSize">Вместимость патронов</span>', type: "int", value: 0 },
	{ fieldPath: "storeInfo.magModMid.option.scaleReload", comment: "Множитель для снижения перезарядки<br>При ниже 1 перезарядка будет замедляться", type: "float", value: 1 },
	{ fieldPath: "storeInfo.magModMid.option.alignmentPoint", comment: "Выравнивание спрайта магазина к точке на оружии", type: "string", value: "TopLeft", options: ["Pivot", "Center", "TopCenter", "BottomCenter", "MiddleLeft", "MiddleRight", "TopLeft", "TopRight", "BottomLeft", "BottomRight", "Custom"] },
	{ fieldPath: "storeInfo.magModMid.option.customPivotPoint", comment: "Нормализованная точка выравнивания внутри прямоугольника спрайта<br>Совмещаем эту точку с точкой на оружии при alignmentPoint = Custom<br>От нижнего левого угла: (0, 0) - нижний левый, (1, 1) - правый верхний", type: "Vector2", value: "(0, 0)", spriteSource: "storeInfo.magModMid.option.sprite" },
	{ fieldPath: "storeInfo.magModLarge.option.title", comment: "Название варианта", type: "string", value: "" },
	{ fieldPath: "storeInfo.magModLarge.option.sprite", comment: "Текстура спрайта магазина", type: "TextureSprite", value: "" },
	{ fieldPath: "storeInfo.magModLarge.option.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "storeInfo.magModLarge.option.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "storeInfo.magModLarge.option.capacity", comment: '<span class="show-tooltip" data-tooltip="Количесво патронов должно быть<br>больше чем magazineSize">Вместимость патронов</span>', type: "int", value: 0 },
	{ fieldPath: "storeInfo.magModLarge.option.scaleReload", comment: "Множитель для снижения перезарядки<br>При ниже 1 перезарядка будет замедляться", type: "float", value: 1 },
	{ fieldPath: "storeInfo.magModLarge.option.alignmentPoint", comment: "Выравнивание спрайта магазина к точке на оружии", type: "string", value: "TopLeft", options: ["Pivot", "Center", "TopCenter", "BottomCenter", "MiddleLeft", "MiddleRight", "TopLeft", "TopRight", "BottomLeft", "BottomRight", "Custom"] },
	{ fieldPath: "storeInfo.magModLarge.option.customPivotPoint", comment: "Нормализованная точка выравнивания внутри прямоугольника спрайта<br>Совмещаем эту точку с точкой на оружии при alignmentPoint = Custom<br>От нижнего левого угла: (0, 0) - нижний левый, (1, 1) - правый верхний", type: "Vector2", value: "(0, 0)", spriteSource: "storeInfo.magModLarge.option.sprite" },
	{ fieldPath: "storeInfo.magModDrum.option.title", comment: "Название варианта", type: "string", value: "" },
	{ fieldPath: "storeInfo.magModDrum.option.sprite", comment: "Текстура спрайта магазина", type: "TextureSprite", value: "" },
	{ fieldPath: "storeInfo.magModDrum.option.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "storeInfo.magModDrum.option.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "storeInfo.magModDrum.option.capacity", comment: '<span class="show-tooltip" data-tooltip="Количесво патронов должно быть<br>больше чем magazineSize">Вместимость патронов</span>', type: "int", value: 0 },
	{ fieldPath: "storeInfo.magModDrum.option.scaleReload", comment: "Множитель для снижения перезарядки<br>При ниже 1 перезарядка будет замедляться", type: "float", value: 1 },
	{ fieldPath: "storeInfo.magModDrum.option.alignmentPoint", comment: "Выравнивание спрайта магазина к точке на оружии", type: "string", value: "TopLeft", options: ["Pivot", "Center", "TopCenter", "BottomCenter", "MiddleLeft", "MiddleRight", "TopLeft", "TopRight", "BottomLeft", "BottomRight", "Custom"] },
	{ fieldPath: "storeInfo.magModDrum.option.customPivotPoint", comment: "Нормализованная точка выравнивания внутри прямоугольника спрайта<br>Совмещаем эту точку с точкой на оружии при alignmentPoint = Custom<br>От нижнего левого угла: (0, 0) - нижний левый, (1, 1) - правый верхний", type: "Vector2", value: "(0, 0)", spriteSource: "storeInfo.magModDrum.option.sprite" },


	{ fieldPath: "weapon.WeaponHandPoints.clip", comment: "Базовая анимация для использования в качестве шаблона", type: "JsonFile", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.weaponType", comment: "Тип анимации<br><br>Список точек для создания анимации перезарядки оружия:", type: "string", value: "", options: ['rifleAK', 'rifleLeftBolt', 'rifleAR15', 'shotgun', 'shotgunBullpupDP12', 'sniper', 'shotgun+magazine', 'shotgun+leftBolt', 'heavyRightBoltRifle', 'machinegun', 'aa12', 'ak12', 'ak74u', 'ak308', 'amb17', 'aug', 'axe', 'barretM107a', 'barrettM99', 'barrettMRAD', 'benelli-m4', 'bow', 'cougarms', 'czbren2', 'czEvo3A1', 'deagle', 'dp12', 'f2000', 'fd12', 'forigin12', 'g36c', 'galilace21', 'gm94', 'grizzly85', 'hk69', 'imbelai2', 'ksg', 'lr300', 'm110', 'm200', 'mossberg590', 'mp5', 'mr27', 'p90', 'pp19bizon', 'pp90m1', 'rem870dm', 'remR11rsass', 'rpk16', 'saiga12', 'scarh', 'scarlcqc', 'scarssr', 'shak12', 'sigmpx', 'six12', 'sr2veresk', 'sr3m', 'srm1212', 'sw686', 'ump45', 'vepr12', 'xtr12'] },
	{ fieldPath: "weapon.WeaponHandPoints.parentName", comment: "Куда поместить оружие. Родительский объект для оружия.", type: "string", value: "", options: ["fingers", "fingers2", "fingers3"] },
	{ fieldPath: "weapon.WeaponHandPoints.weaponClipName", comment: "Сменить имя объекта для работы анимации.", type: "string", value: "", options: ["weapon", "weapon1", "weapon2", "weapon3"] },
	{ fieldPath: "weapon.WeaponHandPoints.buttstockPoint", comment: "Приклад винтовки.<br>По этим координатам оружие будет прижато к плечам персонажа и таким образом размещаем объект в руках.<br>Локальные координаты относительно точки вращения", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "buttstockPoint" },
	{ fieldPath: "weapon.WeaponHandPoints.buttstockReload", comment: "Приклад винтовки при перезарядке", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "buttstockReload" },
	{ fieldPath: "weapon.WeaponHandPoints.handguardPoint", comment: "Цевьё. Локальные координаты относительно точки вращения", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "handguardPoint" },
	{ showInList: false, fieldPath: "weapon.WeaponHandPoints.fingerPoint", comment: "Сдвинуть оружие от указательного пальца<br>Координаты оружия относительно пальца", type: "Vector2", value: "(0, 0)", zeroHide: false, spritePreview: "images/fingers.png", spritePivotPoint: { x: 0.85, y: 0.75 }, spritePixelPerUnit: 100, sortingOrder: 100, spriteName: "fingerRender" },
	{ showInList: false, fieldPath: "weapon.WeaponHandPoints.fingerAngle", comment: "Угол наклона для ладони. Если это ружьё, то оно имеет рукоять под наклоном", type: "float", value: 0 },
	{ fieldPath: "weapon.WeaponHandPoints.magazinePoint", comment: "В каком месте хватать магазин при извлечении<br>Если не указано, взять координаты рендера магазина<br>Локальные координаты относительно точки вращения", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "magazinePoint" },
	{ fieldPath: "weapon.WeaponHandPoints.magazineInsert", comment: "Магазин при вставке. Локальные координаты магазина.", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 2500, spriteName: "magazineInsert" },
	{ fieldPath: "weapon.WeaponHandPoints.magazineInsertAngle", comment: "Магазин. Угол наклона при вставке", type: "float", value: 0 },
	{ fieldPath: "weapon.WeaponHandPoints.handInsertPoint", comment: "Координаты левой ладони при вставке магазина. Координаты указывают в каком месте хватать магазин, в какой части корпуса будет находиться рука<br>По умолчанию для левой руки используется точка вращения магазина", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "handInsertPoint" },
	{ fieldPath: "weapon.WeaponHandPoints.bulletPoint", comment: "Вставка патрона или другое движение рук<br>Локальные координаты относительно точки вращения", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "bulletPoint" },
	{ fieldPath: "weapon.WeaponHandPoints.closedCoverPoint", comment: "Закрытая крышка пулемёта - в каком месте хватать крышку, когда она ещё находится закрытой", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "closedCoverPoint" },
	{ fieldPath: "weapon.WeaponHandPoints.openCoverPoint", comment: "Открытая крышка пулемёта - в каком месте хватать крышку, когда она открыта", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "openCoverPoint" },
	{ fieldPath: "weapon.WeaponHandPoints.boltPoint", comment: "Затвор для задёргивания<br>Локальные координаты относительно точки вращения", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "boltPoint" },
	{ fieldPath: "weapon.WeaponHandPoints.boltMovePoint", comment: "Заднее положение затвора при взведении", type: "Vector2", value: "(0, 0)", zeroHide: true, spritePreview: "images/handpoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 200, sortingOrder: 1500, spriteName: "boltMovePoint" },
	{ fieldPath: "weapon.WeaponHandPoints.handleMove", comment: "Затвор при стрельбе", type: "WeaponAnimationDetail", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.handleMove.move", comment: "Движение для предпросмотра [0-1]<br>Vector2.Lerp(startPosition, movePosition, move)", type: "float", value: 0, zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000 },
	{ fieldPath: "weapon.WeaponHandPoints.handleMove.render", comment: "Рукоятка затвора. Имя объекта для использования в качестве рендера", type: "SpriteRenderer", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.handleMove.startPosition", comment: "Рукоятка затвора в готовом положении.<br>Локальные координаты. Z - угол наклона", type: "Vector3", value: "(0, 0, 0)", zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000, spriteName: "handleMove.startPosition" },
	{ fieldPath: "weapon.WeaponHandPoints.handleMove.movePosition", comment: "Рукоятка затвора в крайнем заднем положении.<br>Локальные координаты. Z - угол наклона", type: "Vector3", value: "(0, 0, 0)", zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000, spriteName: "handleMove.movePosition" },
	{ fieldPath: "weapon.WeaponHandPoints.handleMove.sprites", comment: "Покадровая анимация с помощью спрайтов", type: "Sprite[]", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.coverMove", comment: "Крышка пулемёта", type: "WeaponAnimationDetail", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.coverMove.move", comment: "Движение для предпросмотра [0-1]<br>Vector2.Lerp(startPosition, movePosition, move)", type: "float", value: 0, zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000 },
	{ fieldPath: "weapon.WeaponHandPoints.coverMove.render", comment: "Крышка пулемёта. Имя объекта для использования в качестве рендера", type: "SpriteRenderer", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.coverMove.startPosition", comment: "Крышка пулемёта<br>Локальные координаты. Z - угол наклона", type: "Vector3", value: "(0, 0, 0)", zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000, spriteName: "coverMove.startPosition" },
	{ fieldPath: "weapon.WeaponHandPoints.coverMove.movePosition", comment: "Крышка пулемёта в открытом состоянии<br>Локальные координаты. Z - угол наклона", type: "Vector3", value: "(0, 0, 0)", zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000, spriteName: "coverMove.movePosition" },
	{ fieldPath: "weapon.WeaponHandPoints.coverMove.sprites", comment: "Покадровая анимация с помощью спрайтов", type: "Sprite[]", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.boltMove", comment: "Затворная рама при перезарядке", type: "WeaponAnimationDetail", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.boltMove.move", comment: "Движение для предпросмотра [0-1]<br>Vector2.Lerp(startPosition, movePosition, move)", type: "float", value: 0, zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000 },
	{ fieldPath: "weapon.WeaponHandPoints.boltMove.render", comment: "Затворная рама. Имя объекта для использования в качестве рендера", type: "SpriteRenderer", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.boltMove.startPosition", comment: "Затворная рама.<br>Локальные координаты. Z - угол наклона", type: "Vector3", value: "(0, 0, 0)", zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000, spriteName: "boltMove.startPosition" },
	{ fieldPath: "weapon.WeaponHandPoints.boltMove.movePosition", comment: "Затворная рама в заднем положении.<br>Локальные координаты. Z - угол наклона", type: "Vector3", value: "(0, 0, 0)", zeroHide: true, spritePreview: "images/detailmovepoint.png", spritePivotPoint: { x: 0.5, y: 0.5 }, spritePixelPerUnit: 250, sortingOrder: 3000, spriteName: "boltMove.movePosition" },
	{ fieldPath: "weapon.WeaponHandPoints.boltMove.sprites", comment: "Покадровая анимация с помощью спрайтов", type: "Sprite[]", value: "" },
	{ fieldPath: "weapon.WeaponHandPoints.boltStop", comment: "Остановить затвор в заднем положении для пустого оружия<br>Затвор будет возвращён, когда coverMove будет равен 1 в процессе перезарядки", type: "bool", value: true },
	{ fieldPath: "weapon.WeaponHandPoints.clipFrameMove", comment: "Сдвинуть кадры между двуми событиями. Сдвинуть ключевой кадр, находящийся под вторым событием", type: "WeaponAnimationRange[]", value: "" },

	{ fieldPath: "weapon.magazine.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.magazine.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.magazine.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.magazine.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.magazine.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.magazine.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.magazine.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },
	{ fieldPath: "weapon.AnimationSpriteRenderer.frame", comment: "Текущий кадр [0-1]", type: "float", value: 0, min: 0, max: 1 },
	{ fieldPath: "weapon.AnimationSpriteRenderer.sprites", comment: "Покадровая анимация с использованием спрайтов.", type: "Sprite[]", value: "" },
	{ fieldPath: "weapon.magazine.AnimationSpriteRenderer.frame", comment: "Анимация магазина. Текущий кадр [0-1]", type: "float", value: 0, min: 0, max: 1 },
	{ fieldPath: "weapon.magazine.AnimationSpriteRenderer.sprites", comment: "Анимация магазина. Покадровая анимация с использованием спрайтов.", type: "Sprite[]", value: "" },

	{ fieldPath: "weapon.cartridge.arrowSample.angleTipSpeed", comment: "Скорость вращения стрелы внутри тела, когда кончик упирает в землю.<br>Скорость за 1 секунду", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.damage", comment: "Урон один раз в процессе горения", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.distLivedEntity", comment: "Радиус/Дистанция для попадания в живых существ.<br>Если в пределах этого расстояния нет живых, то фиксируем попадние в трупы", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.floor", comment: "Уровень земли, что бы воткнуть стрелу поглубже в тело", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.floorWall", comment: "Радиус/Дистанция для попадания в живых существ.<br>Если в пределах этого расстояния нет живых, то фиксируем попадние в трупы", type: "PhysicsMaterial2D", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.objectExplode.AnimatorSprite.animations[0].frames", comment: "Эффект взрыва. Покадровая анимация с помощью спрайтов.", type: "Sprite[]", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.pointFrontTip", comment: "Кончик стрелы, который будет упираться о землю", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.pointSpriteCheck", comment: "Координаты для проверки спрайта. Отбрасываем стрелу, если в спрайте образуется дыра. Локальные координаты у стрелы", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.pointTip", comment: "Кончик стрелы, который будет упираться о землю<br>А так же используем для поиска попадания", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.SpriteRenderer.sprite", comment: "Спрайт со стрелой", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },

	{ fieldPath: "weapon.cartridge.arrowSample.renderMaterialHit", comment: "Радиус/Дистанция для попадания в живых существ.<br>Если в пределах этого расстояния нет живых, то фиксируем попадние в трупы", type: "Material", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.scaleGravity", comment: "Действие гравитации во время полёта", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.scaleImpulse", comment: "Множитель импульса, когда стрела ударяется об землю при падении тела", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.slideExplode", comment: "Сдвиг объекта назад, относительно точки, в котором прозишло попадние", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.soundHit", comment: "Звук взрыва при попадании", type: "AudioClip", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.speed", comment: "Скорость полёта", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.speedMoveRotate", comment: "Дистанция/Скорость для наклона на все 90 градусов", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.speedRotateFire", comment: "Скорость вращения огня для достижения необходимого угла", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.spriteHit", comment: "Показать спрайт при успешном попадании", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.timerLive", comment: "Время жизни снаряда во время полёта. Удалить снаряд, если время закончится - стрела улетела далеко за экран", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.timeSnake", comment: "Тряска камеры. Длительность тряски", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.periodSnake", comment: "Тряска камеры. Количество колебаний", type: "int", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.distanceSnake", comment: "Тряска камеры. Дистанция тряски в одну сторону", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.render", comment: "Спрайт со стрелой", type: "SpriteRenderer", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.materialBody", comment: "Материал для пробивания", type: "PhysicsMaterial2D", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.speed", comment: "Скорость полёта", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.timerLive", comment: "Время жизни во время полёта. Удалить стрелу, если время закончится - стрела улетела далеко за экран", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.scaleGravity", comment: "Действие гравитации во время полёта", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.floor", comment: "Уровень земли, что бы воткнуть стрелу поглубже в тело", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.pointTip", comment: "Кончик стрелы, который будет упираться о землю<br>А так же используем для поиска попадания", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.pointFrontTip", comment: "Кончик стрелы, который будет упираться о землю", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.pointSpriteCheck", comment: "Координаты для проверки спрайта. Отбрасываем стрелу, если в спрайте образуется дыра. Локальные координаты у стрелы", type: "Vector2", value: "(0, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.angleTipSpeed", comment: "Скорость вращения стрелы внутри тела, когда кончик упирает в землю.<br>Скорость за 1 секунду", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.spriteHit", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.spriteHit.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.cartridge.arrowSample.spriteHit.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: "100" },
	{ fieldPath: "weapon.cartridge.arrowSample.scaleImpulse", comment: "Множитель импульса, когда стрела ударяется об землю при падении тела", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: "true" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.SpriteRenderer.sprite", comment: "Спрайт со стрелой, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: "100" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: "0" },
	{ fieldPath: "weapon.cartridge.arrowSample.render.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: "true" },

	{ fieldPath: "weapon.player.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },


	{ fieldPath: "weapon.player.man.body.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.head.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.head.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.head.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.head.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.head.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.head.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.head.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.head.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.weaponParent.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },


	{ fieldPath: "weapon.player.man.body.weaponParent.arm.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm.forearm.fingers.render.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.body.weaponParent.arm2.forearm2.fingers2.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.thigh.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.thigh.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.thigh.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.thigh.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.thigh.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.thigh.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.thigh.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.thigh.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.thigh2.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.thigh2.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.thigh2.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.thigh2.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.thigh2.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.thigh2.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.thigh2.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.thigh2.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.thigh.shin.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.thigh.shin.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.thigh.shin.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.thigh.shin.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.thigh.shin.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.thigh.shin.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.thigh.shin.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.thigh.shin.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.thigh2.shin2.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.thigh2.shin2.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.thigh2.shin2.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.thigh2.shin2.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.thigh2.shin2.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.thigh2.shin2.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.thigh2.shin2.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.thigh2.shin2.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.thigh.shin.foot.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.thigh.shin.foot.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.thigh.shin.foot.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.thigh.shin.foot.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.thigh.shin.foot.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.thigh.shin.foot.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.thigh.shin.foot.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.thigh.shin.foot.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.Transform.localPosition", comment: "Координаты объекта для расположения", type: "Vector3", value: "(1.1, 0.2, 0)" },
	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.Transform.localEulerAngles.z", comment: "Угол наклона", type: "float", value: 0 },
	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.SpriteRenderer.sprite", comment: "Спрайт/текстура, PNG-файл", type: "Sprite", suffix: ".SpriteRenderer.sprite", value: "" },
	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.SpriteRenderer.sprite.pivotPoint", comment: "Точка вращения для спрайта", type: "Vector2", value: "(0.5, 0.5)" },
	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.SpriteRenderer.sprite.pixelPerUnit", comment: "Масштаб текстуры в игре<br>Pixels Per Unit (PPU)", type: "float", value: 100 },
	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.SpriteRenderer.sortingOrder", comment: "Порядок прорисовки для рендера", type: "int", value: 0 },
	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.SpriteRenderer.enabled", comment: "Показать/скрыть спрайт при рендеринге", type: "bool", value: true },
	{ fieldPath: "weapon.player.man.thigh2.shin2.foot2.gameObject.SetActive", comment: "Показать/скрыть объект вместе с дочерними спрайтами<br>object.gameObject.SetActive(false/true)", type: "bool", value: true },

];

const sounds = [
	{
		clip: "rifleAK", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "shotgunBullpupDP12", sounds:
			[
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "shotgun", sounds:
			[
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "rifleLeftBolt", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "pistol", sounds:
			[
				{ source: "pistol_clipout", replace: "pistol_clipout" },
				{ source: "pistol_clipin_p250", replace: "pistol_clipin_p250" },
				{ source: "boltforward_922", replace: "boltforward_922" }
			]
	},
	{
		clip: "rsh12", sounds:
			[
				{ source: "clipout-p90", replace: "clipout-p90" },
				{ source: "clipin_tmp", replace: "clipin_tmp" }
			]
	},
	{
		clip: "rifleAN94", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "machinegun", sounds:
			[
				{ source: "m249_boxout", replace: "m249_boxout" },
				{ source: "galil_clipout", replace: "galil_clipout" },
				{ source: "galil_clipin", replace: "galil_clipin" },
				{ source: "m249_chain2", replace: "m249_chain2" },
				{ source: "cliphit-432", replace: "cliphit-432" },
				{ source: "boltback-08", replace: "boltback-08" },
				{ source: "boltforward-210", replace: "boltforward-210" }
			]
	},
	{
		clip: "shotgun+magazine", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "bow", sounds:
			[
			]
	},
	{
		clip: "gm94", sounds:
			[
				{ source: "clipout-51", replace: "clipout-51" },
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "cliphit-247", replace: "cliphit-247" },
				{ source: "boltforward-90", replace: "boltforward-90" },
				{ source: "boltback-41", replace: "boltback-41" }
			]
	},
	{
		clip: "hk69", sounds:
			[
				{ source: "boltforward-151", replace: "boltforward-151" },
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "cliphit-432", replace: "cliphit-432" }
			]
	},
	{
		clip: "barrettM99", sounds:
			[
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "sniper", sounds:
			[
				{ source: "clipout-271", replace: "clipout-271" },
				{ source: "clipin_154", replace: "clipin_154" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltback-22", replace: "boltback-22" }
			]
	},
	{
		clip: "shotgun+leftBolt", sounds:
			[
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "axe", sounds:
			[
			]
	},
	{
		clip: "sw686", sounds:
			[
				{ source: "clipout-p90", replace: "clipout-p90" },
				{ source: "clipin_tmp", replace: "clipin_tmp" }
			]
	},
	{
		clip: "srm1212", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "mr27", sounds:
			[
				{ source: "clipout-51", replace: "clipout-51" },
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "clipin_tmp", replace: "clipin_tmp" }
			]
	},
	{
		clip: "heavyRightBoltRifle", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "p90", sounds:
			[
				{ source: "ump45_clipout", replace: "ump45_clipout" },
				{ source: "ump45_boltforward", replace: "ump45_boltforward" },
				{ source: "cliphit-267", replace: "cliphit-267" },
				{ source: "boltback-254", replace: "boltback-254" },
				{ source: "boltforward-90", replace: "boltforward-90" }
			]
	},
	{
		clip: "aa12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "grizzly85123", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "benelli-m4", sounds:
			[
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "ak308", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "rifleAR15", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "ksg", sounds:
			[
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "ak12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "ak74u", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "aug", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "barrettMRAD", sounds:
			[
				{ source: "clipout-271", replace: "clipout-271" },
				{ source: "clipin_154", replace: "clipin_154" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltback-22", replace: "boltback-22" }
			]
	},
	{
		clip: "amb17", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "cougarms", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "czbren2", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "czEvo3A1", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "dp12", sounds:
			[
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "f2000", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "fd12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "forigin12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "rem870dm", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "imbelai2", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "g36c", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "galilace21", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "lr300", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "m110", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "m200", sounds:
			[
				{ source: "clipout-271", replace: "clipout-271" },
				{ source: "clipin_154", replace: "clipin_154" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltback-22", replace: "boltback-22" }
			]
	},
	{
		clip: "mossberg590", sounds:
			[
				{ source: "shell_insert-144", replace: "shell_insert-144" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	},
	{
		clip: "mp5", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "pp19bizon", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "pp90m1", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "remR11rsass", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "rpk16", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "saiga12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "scarh", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "scarlcqc", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "scarssr", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "shak12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "sigmpx", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "six12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "sr2veresk", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "sr3m", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "ump45", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "vepr12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltpull-215", replace: "boltpull-215" }
			]
	},
	{
		clip: "xtr12", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-845", replace: "boltback-845" },
				{ source: "boltforward-20", replace: "boltforward-20" }
			]
	},
	{
		clip: "grizzly85", sounds:
			[
				{ source: "clipout-ak47", replace: "clipout-ak47" },
				{ source: "clipin_ak74", replace: "clipin_ak74" },
				{ source: "boltback-252", replace: "boltback-252" },
				{ source: "boltback-45", replace: "boltback-45" }
			]
	}
];

let lastSoundAnimationName = "";
function getSoundsByClip(defaultValue) {
	const clipName = findValueByPath("weapon.WeaponHandPoints.weaponType");
	if (clipName != lastSoundAnimationName) {
		lastSoundAnimationName = clipName;
		const list = sounds.find(s => s.clip == clipName);
		if (list) return structuredClone(list.sounds);
		return defaultValue;
	}
	return defaultValue;
}





for (let i = 0; i < window.sourceTextIds.length; i++) { // Перебираем все ключи из sourceText
	console.log(window.sourceTextIds[i]);
}