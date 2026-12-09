// Загрузка клипа, переданного из редактора оружия через localStorage
(function () {
	const storageKey = "weaponEditorAnimationClip"; // Ключ localStorage, должен совпадать с config.js редактора оружия
	const clipText = localStorage.getItem(storageKey); // Сохранённый JSON клипа
	if (!clipText) return;
	localStorage.removeItem(storageKey); // Клип одноразовый, чтобы не загружаться повторно
	try {
		loadAnimationJson(new Blob([clipText], { type: "application/json" }), true); // true: клип из редактора оружия, newObjects при сохранении не экспортируется.
	} catch (err) {
		console.error("Ошибка загрузки клипа из localStorage:", err);
	}
})();
