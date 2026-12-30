
//Исходные тексты на базовом языке (русском) загружаются из lang/ru.js до остальных скриптов.
//Файл перевода выбранного языка задаёт window.translate с теми же числовыми ключами.
window.sourceText = window.sourceText || {}; // словарь исходных строк (заполняется в lang/ru.js)
window.translate = window.translate || {}; // словарь перевода текущего языка (заполняется в lang/<код>.js)
//Атрибуты для перевода у HTML-элементов
window.attrsToTranslate = ['data-tooltip', 'placeholder', 'title', 'aria-label'];
//Перевод текста
function applyTranslation() {
	translateNode(document.body);
}
let translateTimeout;
function translateInNextFrame(node = null) {
	clearTimeout(translateTimeout);
	if (!node) node = document.body;
	translateTimeout = setTimeout(translateNode, 50, node); //50 = 20fps
}
function translateNode(node) {
	if (node.nodeType === Node.TEXT_NODE) {
		let text = node.textContent;
		if (!text.trim()) return;
		const translated = trLines(text.trim()); // перевод текста без окружающих пробелов и переносов разметки
		if (translated !== text.trim()) node.textContent = text.replace(text.trim(), translated);
	} else if (node.nodeType === Node.ELEMENT_NODE) {
		if (node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
		// Специфичная обработка для OPTION, чтобы избежать проблем с форматированием HTML
		if (node.tagName === 'OPTION') {
			node.textContent = tr(node.textContent.trim());
			return; // Остановить обход детей
		}
		// Переводим атрибуты типа data-tooltip, placeholder, title, aria-label, если они есть
		for (const attr of window.attrsToTranslate) {
			const attrValue = node.getAttribute(attr);
			if (attrValue !== null) {
				const translatedAttr = trLines(attrValue); // подсказки могут содержать несколько фраз и <br>
				if (translatedAttr !== attrValue) { node.setAttribute(attr, translatedAttr); }
			}
		}
		//Рекурсивно обрабатываем дочерние узлы
		node.childNodes.forEach(child => translateNode(child));
	}
}

//Перебираем исходные строки в том порядке, в котором они заданы
window.sourceTextIds = new Array();
let newIndex = 0;
let maxIndex = 0;
function tr(text) {
	if (!text || window.sourceTextIds.length == 0) return text;
	//Поиск полного соответствия
	for (let i = 0; i < window.sourceTextIds.length; i++) { //Перебираем все ключи из sourceText
		const key = window.sourceTextIds[i];
		const from = window.sourceText[key];
		const to = window.translate[key]; //перевод по тому же ключу
		if (from && to !== undefined && text === from) {
			return to; //возвращаем перевод
		} else if (key == text) {
			return to; //возвращаем перевод
		}
	}
	//Если текст не удалось найти
	//Частичная замена
	for (let i = 0; i < window.sourceTextIds.length; i++) { //Перебираем все ключи из sourceText
		const key = window.sourceTextIds[i];
		const from = window.sourceText[key];
		const to = window.translate[key]; //перевод по тому же ключу
		if (from && to !== undefined && text.includes(from)) { //console.log(from + " -> " + to);
			return text.replace(from, to); //возвращаем перевод
		}
	}
	if (text.match(/^.*[А-ЯЁ].+$/i)) {
		newIndex++;
		const index = maxIndex + newIndex;
		console.warn(`Не найден перевод для текста:\n${index}: "${text}",`);
	}
	return text;
}

//Частичная замена
function trLines(text, repiat = 30) {
	if (!text || window.sourceTextIds.length == 0 || repiat <= 0) return text;
	for (let i = 0; i < window.sourceTextIds.length; i++) { //Перебираем все ключи из sourceText
		const key = window.sourceTextIds[i];
		const from = window.sourceText[key];
		const to = window.translate[key]; //перевод по тому же ключу
		if (from && to !== undefined && text.includes(from)) { //console.log(from + " -> " + to);
			return trLines(text.replace(from, to), repiat - 1); //возвращаем перевод
		}
	}
	return text;
}


//Функция для динамической загрузки скрипта
//Если не удалось загрузить файл, то пытаемся загрузить defaultFile, если он был указан
function loadScript(src, defaultFile = undefined) {
	return new Promise((resolve, reject) => {
		const attemptLoad = (url, isFallback = false) => {
			const script = document.createElement('script');
			script.src = url;
			script.onload = () => resolve(url);
			script.onerror = () => {
				if (!isFallback && defaultFile) {
					attemptLoad(defaultFile, true);
				} else {
					reject(new Error(`Ошибка загрузки скрипта: ${isFallback ? defaultFile : src}`));
				}
			};
			document.head.append(script);
		};
		attemptLoad(src);
	});
}

//Список доступных языков: код файла из папки lang/ и название на самом языке
window.availableLanguages = [
	{ code: 'ru', name: 'Русский' },
	{ code: 'en', name: 'English' },
	{ code: 'de', name: 'Deutsch' },
	{ code: 'fr', name: 'Français' },
	{ code: 'es-mx', name: 'Español (México)' },
	{ code: 'pt', name: 'Português (Brasil)' },
	{ code: 'da', name: 'Dansk' },
	{ code: 'sv', name: 'Svenska' },
	{ code: 'no', name: 'Norsk' },
	{ code: 'id', name: 'Bahasa Indonesia' },
	{ code: 'zh', name: '简体中文' },
	{ code: 'ja', name: '日本語' },
	{ code: 'hi', name: 'हिंदी' },
	{ code: 'bn', name: 'বাংলা' },
	{ code: 'th', name: 'ไทย' },
];

//Переключение языка: принимает select/элемент с value или строковый код языка
async function switchLanguage(input) {
	const langIsoId = typeof input === 'string' ? input : input?.value; // код выбранного языка
	if (!langIsoId) return;
	try {
		localStorage.setItem('selectedLanguage', langIsoId);//Сохраняем выбранный язык в localStorage
		location.reload(); //Перезагрузить страницу
	} catch (error) {
		alert("Ошибка при переключении языка: " + error);
	}
}

//Найти и загрузить выбранный язык при запуске страницы
document.addEventListener("DOMContentLoaded", loadTranslation);
async function loadTranslation() {
	let directory = document.getElementsByName('langdirectory')[0]?.content || 'lang/';
	let savedLang = localStorage.getItem('selectedLanguage');//Проверяем, есть ли сохраненный язык
	//Если нет сохраненного языка, пробуем определить язык браузера
	if (!savedLang) {
		const browserLangs = (navigator.languages?.length ? navigator.languages : [navigator.language || 'en']).map(l => l.toLowerCase()); // список языков браузера, например ["ru-ru", "ru", "en"]
		// Список кодов доступных языков из window.availableLanguages
		const availableLangs = window.availableLanguages.map(lang => lang.code.toLowerCase());
		// Ищем совпадение: сначала полное ("es-mx"), затем по префиксу ("ru" для "ru-RU"), затем по базовому коду ("pt" для "pt-PT")
		const matchedLang = availableLangs.find(lang => browserLangs.some(bl => bl === lang || bl.startsWith(lang + '-')))
			|| availableLangs.find(lang => browserLangs.some(bl => bl.split('-')[0] === lang.split('-')[0]));
		savedLang = matchedLang || 'en'; // Если нашли — берем его, если нет — ставим 'en'
		//Сохраняем определенный язык
		localStorage.setItem('selectedLanguage', savedLang);
	}
	//Если язык определен (был ранее указан или определен по браузеру), то загружаем соответствующий файл
	//Строки с переводом имеют идентификаторы, записываем их в отдельный массив sourceTextIds
	//Сортируем массив sourceTextIds по длине исходной строки, чтобы короткие слова не были в конце списка. В процессе обработки текста, сначала берем перевод длинных предложений, а затем перевод коротких фраз
	if (savedLang === 'cn') savedLang = 'zh'; //альтернативный код китайского использует файл zh.js
	if (savedLang && savedLang !== 'ru') { //ru.js уже подключен по умолчанию
		try {
			window.translate = {}; //Очистить имеющийся текст с переводом
			await loadScript(directory + savedLang + '.js', directory + 'en.js'); //В случае ошибки загрузки, используем английский язык
			window.sourceTextIds = Object.keys(window.sourceText).sort((a, b) => {
				return window.sourceText[b].length - window.sourceText[a].length; //отсортировать массив по длине строк из sourceText — от самых длинных к самым коротким
			});
			window.sourceTextIds.forEach(id => maxIndex = Math.max(maxIndex, id));
			applyTranslation(); //Применяем перевод
			document.dispatchEvent(new Event('DOMLanguageLoaded'));
		} catch (error) {
			alert(`Ошибка сервера: Не удалось загрузить файл перевода для языка ${directory + savedLang}\n` + error);
		}
	}
}

//Показать выбранный язык
function showSelectedLanguage(input) {
	const savedLang = localStorage.getItem('selectedLanguage');
	if (savedLang) { input.value = savedLang; }
}
// После загрузки DOM
document.addEventListener('DOMContentLoaded', () => {
	const selectors = document.querySelectorAll('select.selectLanguage');
	selectors.forEach(select => showSelectedLanguage(select));
});