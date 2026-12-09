
const eventFunctionsMetaData = [ //functionName - имя фукнций из класса C# в Unity Engine, parameterType - тип параметра, если есть, и какой ключ следует использовать из массива events в загруженной json-анимации
	{ functionName: "PlaySound", parameterType: "objectReferenceParameter" }, //функция PlaySound(clip) имеет строковой параметр, значение которого записано в objectReferenceParameter
	{ functionName: "WeaponMoveName", parameterType: "stringParameter" }, //функция WeaponMoveName(name) имеет строковой параметр, значение которого записано в stringParameter
	{ functionName: "LabelMagazineReplace", parameterType: null }, //null - функция LabelMagazineReplace() не имеет параметров
	{ functionName: "LabelMagazineMove", parameterType: null }, //null - функция LabelMagazineMove() не имеет параметров
	{ functionName: "LabelMagazineEmpty", parameterType: null }, //null - функция LabelMagazineEmpty() не имеет параметров
	{ functionName: "LabelMagazineNew", parameterType: null }, //null - функция LabelMagazineNew() не имеет параметров
	{ functionName: "LeftHandOnMagazineReady", parameterType: null }, //null - функция LeftHandOnMagazineReady() не имеет параметров
	{ functionName: "LeftHandOnMagazineOut", parameterType: null }, //null - функция LeftHandOnMagazineOut() не имеет параметров
	{ functionName: "LeftHandOnMagazineInsert", parameterType: null }, //null - функция LeftHandOnMagazineInsert() не имеет параметров
	{ functionName: "LeftHandOnMagazine", parameterType: null }, //null - функция LeftHandOnMagazine() не имеет параметров
	{ functionName: "LeftHandOnHandguard", parameterType: null }, //null - функция LeftHandOnHandguard() не имеет параметров
	{ functionName: "LeftHandOnGrip", parameterType: null }, //null - функция LeftHandOnGrip() не имеет параметров
	{ functionName: "LeftHandOnBullet", parameterType: null }, //null - функция LeftHandOnBullet() не имеет параметров
	{ functionName: "LeftHandOnBolt", parameterType: null }, //null - функция LeftHandOnBolt() не имеет параметров
	{ functionName: "LeftHandSaveOriginal", parameterType: null }, //null - функция LeftHandSaveOriginal() не имеет параметров
	{ functionName: "RightRifleToBody", parameterType: null }, //null - функция RightRifleToBody() не имеет параметров
	{ functionName: "RightHandOnGrip", parameterType: null }, //null - функция RightHandOnGrip() не имеет параметров
	{ functionName: "RightHandOnBoltMove", parameterType: null }, //null - функция RightHandOnBoltMove() не имеет параметров
	{ functionName: "RightHandOnBolt", parameterType: null }, //null - функция RightHandOnBolt() не имеет параметров
	{ functionName: "LabelReloadEmpty", parameterType: null }, //null - функция LabelReloadEmpty() не имеет параметров
	{ functionName: "LabelReload", parameterType: null }, //null - функция LabelReload() не имеет параметров
	{ functionName: "LabelShotFire", parameterType: null }, //null - функция LabelShotFire() не имеет параметров
	{ functionName: "WeaponShellDrop", parameterType: null }, //null - функция WeaponShellDrop() не имеет параметров
]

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