const eventFunctionsMetaData = [ //functionName - имя фукнций из класса C# в Unity Engine, parameterType - тип параметра, если есть, и какой ключ следует использовать из массива events в загруженной json-анимации
	{ functionName: "LabelReloadEmpty", parameterType: null, drawLine: true, comment: "Диапозон анимации с полной перезарядкой<br>при пустом магазине и патроннике" },
	{ functionName: "LabelReload", parameterType: null, drawLine: true, comment: "Диапозон тактической перезарядки" },
	{ functionName: "LabelReloadToBolt", parameterType: null, drawLine: true, comment: "Диапозон для перескакивания.<br>После вставки магазина нужно взвести затвор у пустой винтовки.<br>В последнем кадре со вставкой магазина резко перескакиваем на кадр, где происходит правное движение руки к рычгу затвора" },
	{ functionName: "LabelMagazineReplace", parameterType: null, drawLine: true, comment: "Диапозон движения магазина для тактической перезарядки.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelMagazineMove", parameterType: null, drawLine: true, comment: "Диапозон движения магазина для тактической перезарядки.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelMagazineEmpty", parameterType: null, drawLine: true, comment: "Диапозон извлечения пустого магазина.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelMagazineNew", parameterType: null, drawLine: true, comment: "Диапозон вставки магазина.<br>Когда оружие переключается и анимация находится в этом диапазоне, то перезапускаем анимацию к крайнему левому ключевому кадру у этого события." },
	{ functionName: "LabelShotFire", parameterType: null, drawLine: true, comment: "Метка момента выстрела" },
	{ functionName: "LabelOnEnable", parameterType: null, drawLine: true, comment: "Диапозон анимации при переключении между оружиями.<br>Достаём оружие и запускаем анимацию в этом диапазоне" },
	{ functionName: "PlaySound", parameterType: "objectReferenceParameter", comment: "Воспроизводит звуковой клип, переданный в objectReferenceParameter" },
	{ functionName: "WeaponMoveName", parameterType: "stringParameter", comment: "Задает имя движения или состояния оружия из stringParameter" },
	{ functionName: "LeftHandOnMagazineReady", displayName: "LeftHand-magazineInsertedPoint", parameterType: null, comment: "Новый магазин вставлен в оружие, а его рендер в руке отключён" },
	{ functionName: "LeftHandOnMagazineOut", displayName: "LeftHand-magazineOutPoint", parameterType: null, comment: "Использованный магазин извлечён из оружия и вышел из корпуса" },
	{ functionName: "LeftHandOnMagazineInsert", displayName: "LeftHand-handInsertPoint", parameterType: null, comment: "Новый магазин плотно поднесён к оружию и готов для резкой вставки" },
	{ functionName: "LeftHandOnMagazine", displayName: "LeftHand-magazinePoint", parameterType: null, comment: "Левая рука находится на магазине; оценка анимаций и создание ключевого кадра для руки" },
	{ functionName: "LeftHandOnHandguard", displayName: "LeftHand-handguardPoint", parameterType: null, comment: "Привязывает левую руку к цевью оружия" },
	{ functionName: "LeftHandOnGrip", displayName: "LeftHand-gripPoint", parameterType: null, comment: "Привязывает левую руку к рукоятке" },
	{ functionName: "LeftHandOnBullet", displayName: "LeftHand-bulletPoint", parameterType: null, comment: "Привязывает левую руку к патрону" },
	{ functionName: "LeftHandOnBolt", displayName: "LeftHand-boltPoint", parameterType: null, comment: "Привязывает левую руку к затвору" },
	{ functionName: "LeftHandOnBoltMove", displayName: "LeftHand-boltMovePoint", parameterType: null, comment: "Перемещает левую руку вместе с движением затвора" },
	{ functionName: "LeftHandOnClosedCover", displayName: "LeftHand-closedCoverPoint", parameterType: null, comment: "Привязывает левую руку к закрытой крышке ствольной коробки" },
	{ functionName: "LeftHandOnOpenCover", displayName: "LeftHand-openCoverPoint", parameterType: null, comment: "Привязывает левую руку к открытой крышке ствольной коробки" },
	{ functionName: "LeftHandSaveOriginal", parameterType: null, comment: "Сохраняет кадр левой руки без изменений, пропуская смешивание и взвешивание клипов" },
	{ functionName: "RightRifleToBody", parameterType: null, comment: "Переводит привязку оружия от правой руки к корпусу" },
	{ functionName: "RightHandOnGrip", displayName: "RightHand-gripPoint", parameterType: null, comment: "Привязывает правую руку к пистолетной рукоятке" },
	{ functionName: "RightHandOnBoltMove", displayName: "RightHand-boltMovePoint", parameterType: null, comment: "Перемещает правую руку вместе с движением затвора" },
	{ functionName: "RightHandOnBolt", displayName: "RightHand-boltPoint", parameterType: null, comment: "Привязывает правую руку к затвору" },
	{ functionName: "RightHandOnBullet", displayName: "RightHand-bulletPoint", parameterType: null, comment: "Привязывает правую руку к патрону" },
	{ functionName: "WeaponShellDrop", parameterType: null, comment: "Выброс стреляной гильзы из оружия" },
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