alghook: Полное руководство
alghook — это небольшая, но мощная JavaScript библиотека для быстрого прототипирования и отладки прямо в браузере. Она предоставляет удобный API для взаимодействия с переменными, DOM, а также для поиска и замены данных.
1. Подключение библиотеки
Самый простой способ подключить alghook — это выполнить следующий код в консоли DevTools или вставить его на страницу. Скрипт подгрузит библиотеку с CDN.
(function() {
  const script = document.createElement('script');
  script.type = 'text/javascript';
  script.src = '[https://cdn.jsdelivr.net/gh/weltydev1/Alogen-Hook-EasyJsHook-/jsHookFullLib.js](https://cdn.jsdelivr.net/gh/weltydev1/Alogen-Hook-EasyJsHook-/jsHookFullLib.js)';

  script.onload = () => {
    console.log("[alghook] connected ✅");
  };

  script.onerror = (err) => {
    console.error("[alghook] ошибка загрузки библиотеки:", err);
  };

  document.head.appendChild(script);
})();

После успешной загрузки в объекте window появится объект alghook, а в консоли вы увидите сообщение [alghook] ready — run alghook.help() for quick usage..
2. Краткий обзор API
alghook предоставляет удобный набор функций для:
 * управления переменными (alghook.variable.*) — прокси-API для чтения, записи и подписок;
 * доступа к глобальным переменным window (alghook.windowProxy);
 * работы с DOM: чтение/запись текста, поиск, замена, подписки на изменения;
 * поиска по окну и по DOM;
 * связывания переменных и элементов (alghook.link);
 * сохранения в localStorage (alghook.persist);
 * низкоуровневых операций read/write/inspect/dump.
3. Загрузка и инициализация
 * После вставки скрипта в консоль, alghook автоматически доступен в window.
 * Вызов alghook.help() напечатает краткое руководство в консоль.
4. Работа с переменными — alghook.variable
alghook.variable — это прокси-неймспейс.
Примеры основных операций
// Установить
alghook.variable.foo("bar");          
alghook.variable.foo.value = 123;     

// Получить
const v = alghook.variable.foo();     // => "bar"
const v2 = alghook.variable.foo.value;// => 123

// Вложенные свойства
alghook.variable.user.name("Egor");
alghook.variable.user.age.set(30);    

// toggle (булевые значения)
alghook.variable.someFlag(true);
alghook.variable.someFlag.toggle();   

// clear (удалить значение из внутреннего хранилища)
alghook.variable.foo.clear();         

Подписки (watchers)
Подписка использует polling по умолчанию (200мс). Возвращается функция-отписка.
const unsub = alghook.variable.foo.subscribe((newVal, oldVal, path) => {
  console.log('foo changed', oldVal, '->', newVal, path);
}, { pollMs: 100 }); 

// Отписаться
unsub();

 * once — подписка, которая выполнится один раз и автоматически отпишется:
<!-- end list -->
alghook.variable.foo.once((v, old) => console.log('однократно', v, old));

 * off(cb) — удаляет конкретный callback:
<!-- end list -->
alghook.variable.foo.off(cbReference);

 * dump() (на прокси верхнего уровня) — возвращает внутреннее состояние:
<!-- end list -->
alghook.variable.dump(); // { store: [...], watchers: [...] }

Поведение при чтении/записи
Если существует глобальная переменная window с соответствующим именем, библиотека попытается читать/писать в неё. В противном случае значение хранится во внутреннем _store (Map) под ключом вида variable.foo.bar.
5. alghook.windowProxy — явный доступ к window
Если вы хотите целенаправленно читать/писать window.someGlobal, используйте:
alghook.windowProxy.someGlobal()      // получить window.someGlobal
alghook.windowProxy.someGlobal("x")   // записать window.someGlobal = "x"

Это гарантирует работу с объектами в window.
6. Низкоуровневые read/write/inspect/dump
 * alghook.read(fullPath) — чтение пути. Поддерживает window. или variable. префиксы.
 * alghook.write(fullPath, value) — запись.
<!-- end list -->
alghook.read('variable.foo.bar');
alghook.write('window.myGlobal', 42);

alghook.inspect(obj) — безопасная попытка JSON.parse(JSON.stringify(obj)), либо fallback в строку.

alghook.dump() — даёт актуальную сводку: store, watchers, domObservers.

7. DOM-утилиты
 * alghook.text(selector[, newValue])
   * Без newValue: возвращает textContent первого найденного элемента.
   * С newValue: записывает строку в textContent.
<!-- end list -->
alghook.text('h1');           // получить текст h1
alghook.text('h1', 'Привет'); // установить

 * alghook.dom(selector) / alghook.domAll(selector)
   * Возвращают Element или массив Element (аналогично querySelector / querySelectorAll).
<!-- end list -->
const el = alghook.dom('.title');
const items = alghook.domAll('.item');

 * alghook.domSubscribe(selectorOrElement, cb)
   * Подписка на изменения DOM (через MutationObserver).
   * selectorOrElement может быть селектором или самим Element.
   * Возвращает функцию-отписку.
<!-- end list -->
const stop = alghook.domSubscribe('.list', (mutations, el)=> {
  console.log('DOM changed for .list', mutations);
});
// ...
stop(); // отписаться

> Если элемент по селектору ещё не существует, наблюдатель ставится на document.body, чтобы поймать создание в будущем.
> 
8. Поиск: alghook.search(opts)
Унифицированный поиск. opts:
 * query — строка или RegExp.
 * scope — 'both' | 'dom' | 'window' (по умолчанию 'both').
 * selector — для поиска селектора в DOM.
 * regex — булево (если true, query трактуется как RegExp).
 * limit — макс. результатов.
 * includeHidden — включить скрытые элементы для DOM-поиска.
Примеры:
 * Поиск строки в именах и значениях window и в DOM-текстах:
<!-- end list -->
alghook.search({ query: 'token', scope: 'both' });

 * Искать только в DOM по селектору:
<!-- end list -->
alghook.search({ selector: '.card', scope: 'dom' });

 * Поиск по регулярному выражению в тексте DOM:
<!-- end list -->
alghook.search({ query: /Ошибка \d+/, regex: true, scope: 'dom' });

Результат — объект: { query, results: [ { scope:'window', items: [...] }, { scope:'dom_text', items: [...] } ] }. Для window-результатов элементы имеют { type:'name'|'value', key, value/snippet }. Для DOM — { type:'textNode'|'element', node/el, snippet, path }.
9. Замена текста: alghook.replace(opts)
opts:
 * scope — сейчас поддерживается только 'dom'.
 * find — строка обязательна (или регекс-строка).
 * replaceWith — строка.
 * selector — ограничить поиск селектором.
 * regex — если true — создаётся RegExp по find.
 * ignoreCase — флаг для RegExp.
 * limit — максимальное число замен.
Пример:
// простая строковая замена
alghook.replace({ scope:'dom', find:'старый текст', replaceWith:'новый' });

// с селектором (меняем только внутри найденных элементов)
alghook.replace({ scope:'dom', selector:'.article', find:'foo', replaceWith:'bar' });

// с регекспом (и ignoreCase)
alghook.replace({ scope:'dom', find:'\\d{4}-\\d{2}-\\d{2}', regex:true, replaceWith:'[DATE]', ignoreCase:true });

Возвращает объект { count, changed }, где changed содержит список изменённых элементов/узлов и их path.
10. Связывание переменной и DOM: alghook.link(pathOrName, selector, opts)
Пример:
// синхронизировать variable.title с текстом <h1 class="title">
const stop = alghook.link('variable.title', 'h1.title', { syncFromDOM: false, syncToDOM: true });

// если хотите указать короткое имя 'title' (будет развернуто в variable.title)
alghook.link('title', 'h1.title');

// отписка / отключение
stop();

 * syncToDOM (по умолчанию true) — изменения в переменной будут записываться в элемент.
 * syncFromDOM (по умолчанию false) — изменения текста элемента будут записываться в переменную.
Поведение:
 * Создаёт watcher на переменной и MutationObserver на элементе (через domSubscribe).
 * При подключении делает начальную синхронизацию.
11. Персист (localStorage): alghook.persist(fullPath, optKey)
Пример:
const p = alghook.persist('variable.settings', 'myApp:settings');

// остановить автосохранение
p.stop();

// восстановить из localStorage вручную
p.restore();

Возвращает объект с:
 * key — ключ в localStorage;
 * restore() — восстановить значение из localStorage;
 * stop() — остановить наблюдение и автосохранение.
> Примечание: значения сохраняются через safeJSON (если объект не сериализуется, сохраняется строковое представление).
> 
12. Подписки / наблюдение (дополнительно)
 * Подписки на variable.* используют polling (по умолчанию 200ms).
 * Можно переопределять интервал в опциях подписки {pollMs: ...}.
Совет: не создавайте очень много подписок с маленьким pollMs — это может нагрузить страницу.
13. Удобные примеры практического использования
 * Автономная подсветка заголовка страницы:
<!-- end list -->
alghook.link('pageTitle', 'h1.page-title', { syncFromDOM:false, syncToDOM:true });
alghook.variable.pageTitle.subscribe((v)=> console.log('Title now:', v));
alghook.variable.pageTitle('Новый заголовок через alghook!');

 * Отслеживание появления новых .item и логирование:
<!-- end list -->
const un = alghook.domSubscribe('.items', (mutations)=> {
  mutations.forEach(m => {
    if (m.addedNodes && m.addedNodes.length) {
      console.log('Добавлены узлы:', m.addedNodes);
    }
  });
});
// когда нужно — отключить:
un();

 * Поиск всех ключей window, содержащих слово "token":
<!-- end list -->
const res = alghook.search({ query: 'token', scope: 'window' });
console.log(res);

 * Замена "foo" -> "bar" в тексте страницы:
<!-- end list -->
alghook.replace({ scope: 'dom', find: 'foo', replaceWith: 'bar' });

 * Сохранить настройки пользователя в localStorage и восстановить:
<!-- end list -->
alghook.variable.settings({ theme: 'dark', itemsPerPage: 20 });
const pers = alghook.persist('variable.settings', 'myApp:settings');
// позже
const restored = pers.restore(); 

14. Возвращаемые значения и ошибки
 * search/replace/persist возвращают объекты с информативными полями.
 * replace вернёт { error: 'no find query provided' }, если не указан find.
 * search вернёт { error:'no query or selector provided' }, если нет ни query, ни selector.
> Примечание: Некоторые операции, затрагивающие window[some], могут бросать исключения; библиотека обёрнута в try/catch и логирует предупреждения.
> 
15. Внутренние детали (полезно знать)
 * Подписки на variable.* устроены через polling, а подписки на DOM — через MutationObserver.
 * DEFAULT_POLL_MS = 200 (мс).
 * Чтение alghook.read('some.path'): если путь начинается с window. или global., читается напрямую из window; иначе — сначала из window, затем из внутреннего _store.
 * Запись alghook.write('some.path', value): если в window уже есть соответствующий путь, запишет туда, иначе сохранит в внутренний _store.
 * Функция alghook.replace не поддерживает scope != 'dom'.
16. Советы и рекомендации по безопасности/производительности
 * Избегайте большого количества подписок с маленьким интервалом pollMs.
 * alghook.search({ scope:'window' }) перебирает Object.getOwnPropertyNames(window) — в больших окружениях это может занимать время.
 * Избегайте сохранения чувствительных данных в localStorage.
 * При работе на сторонних сайтах будьте осторожны, так как запись в window может конфликтовать.
17. Отладка
 * alghook.dump() — быстрый способ увидеть текущий _store, ключи watchers и активные domObservers.
 * В консоли используйте alghook.help() для быстрой справки.
18. Полный список публичных методов/свойств (итогово)
 * alghook.variable — прокси-неймспейс. Поддерживает:
   * вызов alghook.variable.name() — get, alghook.variable.name(val) — set;
   * alghook.variable.name.value — геттер/сеттер;
   * alghook.variable.name.toggle() — переключить булево;
   * alghook.variable.name.subscribe(cb, opts) — подписка (возвращает отписку);
   * alghook.variable.name.once(cb, opts) — одноразовая подписка;
   * alghook.variable.name.off(cb) — удалить cb;
   * alghook.variable.name.clear() — удалить stored значение;
   * alghook.variable.dump() — отладочный дамп.
 * alghook.windowProxy — прокси для window.*.
 * alghook.text(selector[, newValue]) — чтение/запись textContent.
 * alghook.dom(selector) / alghook.domAll(selector) — селекторы.
 * alghook.domSubscribe(selectorOrElement, cb) — подписка на изменения DOM (MutationObserver).
 * alghook.search(opts) — поиск по window и/или DOM.
 * alghook.replace(opts) — поиск + замена в DOM.
 * alghook.link(pathOrName, selector, opts) — связать переменную и DOM-элемент.
 * alghook.persist(fullPath, optKey) — автосохранение в localStorage.
 * alghook.read(fullPath) / alghook.write(fullPath, value) — низкоуровневые операции.
 * alghook.inspect(obj) — безопасное инспектирование объекта.
 * alghook.dump() — общий дамп.
 * alghook.help() — краткая справка в консоль.
19. Частые вопросы (FAQ)
 * Q: Как подписаться только на изменения под-ключей variable.user.*?
 * A: Можно подписаться на namespace variable и при получении в callback смотреть key и value. Подписка namespace-level возвращает {key, value, old} для каждого изменения внутри namespace.
 * Q: Могу ли я синхронизировать не textContent, а value инпута?
 * A: Да — используйте domSubscribe и в коллбеке вручную читайте/пишите el.value и шлите alghook.write('variable.xxx', val).
 * Q: Как отписаться от domSubscribe?
 * A: domSubscribe возвращает функцию-отписку; вызовите её.
20. Заключение
alghook — это удобный небольшой инструмент для быстрой интерактивной работы в DevTools: наблюдения за переменными, быстрой привязки DOM ↔ переменные, поиска и массовой замены текста. Используйте alghook.help() как шпаргалку, alghook.dump() — для диагностики, а alghook.persist() — для удобного хранения настроек.

