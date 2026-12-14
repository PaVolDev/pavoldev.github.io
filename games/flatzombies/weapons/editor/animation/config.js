const eventFunctionsMetaData = [ //functionName - имя фукнций из класса C# в Unity Engine, parameterType - тип параметра, если есть, и какой ключ следует использовать из массива events в загруженной json-анимации
	{ functionName: "LabelReloadEmpty", parameterType: null, drawLine: true, comment: "Диапозон анимации с полной перезарядкой<br>при пустом магазине и патроннике" },
	{ functionName: "LabelReload", parameterType: null, drawLine: true, comment: "Диапозон тактической перезарядки" },
	{ functionName: "LabelReloadToBolt", parameterType: null, drawLine: true, comment: "Диапозон для перескакивания.<br>После вставки магазина нужно взвести затвор у пустой винтовки.<br>В последнем кадре со вставкой магазина резко перескакиваем на кадр, где происходит движение руки к рукоятке затвора" },

	{ functionName: "LabelShotgunReload", parameterType: null, drawLine: true, comment: "Анимация добавления патронов" },
	{ functionName: "LabelShotgunAddBullet", parameterType: null, drawLine: true, comment: "Анимация после LabelShotgunReload для повторного добавление патрона, если оружие не заражено полностью" },
	{ functionName: "LabelShotgunHandToBody", parameterType: null, drawLine: true, comment: "Анимация после LabelShotgunAddBullet для движения руки к телу и обновления патронов в руке" },
	{ functionName: "LabelShotgunBolt", parameterType: null, drawLine: true, comment: "Анимация затвора после перезарядки, если магазин был пустым" },
	{ functionName: "LabelShotgunComplete", parameterType: null, drawLine: true, comment: "Анимация после добавления патронов, если в оружии уже есть патроны, то нет необходимости дергать затвор" },
	{ functionName: "LabelShotgunReloadOnce", parameterType: null, drawLine: true, comment: "Добавить еще один патрон. Добавлять патроны с учетом chamberSize" },
	{ functionName: "LabelShotgunShot", parameterType: null, drawLine: true, comment: "Анимация выстрела для доробовика" },

	{ functionName: "LabelMagazineReplace", parameterType: null, drawLine: true, comment: "Диапозон движения магазина для тактической перезарядки.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelMagazineMove", parameterType: null, drawLine: true, comment: "Диапозон движения магазина для тактической перезарядки.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelMagazineEmpty", parameterType: null, drawLine: true, comment: "Диапозон извлечения пустого магазина.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelMagazineNew", parameterType: null, drawLine: true, comment: "Диапозон вставки магазина.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelShotFire", parameterType: null, drawLine: true, comment: "Метка момента выстрела" },
	{ functionName: "LabelOnEnable", parameterType: null, drawLine: true, comment: "Диапозон анимации при переключении между оружиями.<br>Достаём оружие и запускаем анимацию в этом диапазоне" },

	{ functionName: "LeftHandOnBoltMove", displayName: "LeftHand-boltMovePoint", parameterType: null, comment: "Сдвинуть левую руку на затвор в заднем положении" },
	{ functionName: "LeftHandOnBolt", displayName: "LeftHand-boltPoint", parameterType: null, comment: "Сдвинуть левую руку к затвору" },
	{ functionName: "LeftHandOnBullet", displayName: "LeftHand-bulletPoint", parameterType: null, comment: "Сдвинуть левую руку к патрону" },
	{ functionName: "LeftHandOnClosedCover", displayName: "LeftHand-closedCoverPoint", parameterType: null, comment: "Сдвинуть левую руку к закрытой крышке ствольной коробки" },
	{ functionName: "LeftHandOnGrip", displayName: "LeftHand-gripPoint", parameterType: null, comment: "Сдвинуть левую руку к рукоятке" },
	{ functionName: "LeftHandOnHandguard", displayName: "LeftHand-handguardPoint", parameterType: null, comment: "Сдвинуть левую руку к цевью оружия" },
	{ functionName: "LeftHandOnMagazineInsert", displayName: "LeftHand-handInsertPoint", parameterType: null, comment: "Новый магазин плотно поднесён к оружию и готов для резкой вставки" },
	{ functionName: "LeftHandOnMagazineReady", displayName: "LeftHand-magazineInsertedPoint", parameterType: null, comment: "Новый магазин вставлен в оружие, а его рендер в руке отключён" },
	{ functionName: "LeftHandOnMagazineOut", displayName: "LeftHand-magazineOutPoint", parameterType: null, comment: "Использованный магазин извлечён из оружия и вышел из корпуса" },
	{ functionName: "LeftHandOnMagazine", displayName: "LeftHand-magazinePoint", parameterType: null, comment: "Левая рука находится на магазине; оценка анимаций и создание ключевого кадра для руки" },
	{ functionName: "LeftHandOnOpenCover", displayName: "LeftHand-openCoverPoint", parameterType: null, comment: "Сдвинуть левую руку к открытой крышке ствольной коробки" },
	{ functionName: "LeftHandSaveOriginal", parameterType: null, comment: "Сохраняет кадр левой руки без изменений.<br>Пропустить смешивание и взвешивание клипов" },
	{ functionName: "RightHandSaveOriginal", parameterType: null, comment: "Сохраняет кадр правой руки без изменений<br>Пропустить смешивание и взвешивание клипов" },
	{ functionName: "RightHandOnBoltMove", displayName: "RightHand-boltMovePoint", parameterType: null, comment: "Перемещает правую руку вместе с движением затвора" },
	{ functionName: "RightHandOnBolt", displayName: "RightHand-boltPoint", parameterType: null, comment: "Сдвинуть правую руку к затвору" },
	{ functionName: "RightHandOnBullet", displayName: "RightHand-bulletPoint", parameterType: null, comment: "Сдвинуть правую руку к патрону" },
	{ functionName: "RightHandOnGrip", displayName: "RightHand-gripPoint", parameterType: null, comment: "Сдвинуть правую руку к пистолетной рукоятке" },
	{ functionName: "RightRifleToBody", parameterType: null, comment: "Оружие в правой руке прижать к плечу" },

	{ functionName: "WeaponShellDrop", parameterType: null, comment: "Выброс стреляной гильзы из оружия" },
	{ functionName: "WeaponKeyframeName", parameterType: "stringParameter", comment: "Пустое событие для хранения строки" },
	{ functionName: "WeaponMoveName", parameterType: "stringParameter", comment: "Задает имя движения или состояния оружия из stringParameter" },
	{ functionName: "PlaySound", parameterType: "objectReferenceParameter", comment: "Воспроизводит звуковой клип, переданный в objectReferenceParameter" },

]




// Находит метаинформацию события по functionName или displayName (displayName уникален и служит вторым ключом поиска).
function findEventFunctionMeta(name) {
	if (typeof name !== "string" || !name) return undefined;
	return eventFunctionsMetaData.find(meta => meta.functionName === name || meta.displayName === name);
}

// Возвращает имя события для отображения пользователю: displayName, если он задан, иначе functionName.
function getEventDisplayName(functionName) {
	const meta = findEventFunctionMeta(functionName); // метаинформация события из конфигурации
	return meta && typeof meta.displayName === "string" && meta.displayName ? meta.displayName : (functionName || "");
}

// Возвращает индекс функции события в eventFunctionsMetaData для сортировки; неизвестные функции уходят в конец списка.
function getEventFunctionOrderIndex(name) {
	const meta = findEventFunctionMeta(name); // метаинформация события из конфигурации
	return meta ? eventFunctionsMetaData.indexOf(meta) : eventFunctionsMetaData.length; // позиция в массиве или за его пределами
}



const saveSceneObjects = ["оружие", "оружие2", "оружие3", "magazine", "magazine2", "magazine3"];


function onLoadFile(json) {
	if (json && Array.isArray(json.curves)) {
		json.curves.forEach(curve => {
			if (curve.path && curve.path.endsWith("оружие3/magazine")) {
				curve.path = curve.path.replace("оружие3/magazine", "оружие3/magazine3");// Заменяет только первое точное совпадение в строке
			}
		});
	}
}



function onSaveFile(json) {
	if (json && Array.isArray(json.curves)) {
		json.curves.forEach(curve => {
			if (curve.path && curve.path.endsWith("оружие3/magazine3")) {
				curve.path = curve.path.replace("оружие3/magazine3", "оружие3/magazine");// Заменяет только первое точное совпадение в строке
			}
		});
	}
}