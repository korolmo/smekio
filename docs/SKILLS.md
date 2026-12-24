# Локальные навыки Смекио

Пять текстовых навыков из [obra/superpowers](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/skills), версия по коммиту 522986dabe61efd8bee711a6ffe30df679cf6195. [Лицензия MIT](../.agents/skills/LICENSE). В проект скопированы только Markdown и лицензия. Сценарии визуального помощника и служебные скрипты не подключены.

| Навык | Когда читать |
|---|---|
| [brainstorming](../.agents/skills/brainstorming/SKILL.md) | Выбор сценариев и обсуждение вариантов с владельцем |
| [writing-plans](../.agents/skills/writing-plans/SKILL.md) | После согласования дизайна, для разбивки сложной реализации на проверяемые задачи |
| [test-driven-development](../.agents/skills/test-driven-development/SKILL.md) | Новое поведение и регрессии. Один пример, ожидаемое падение, минимальная реализация, повторная проверка |
| [systematic-debugging](../.agents/skills/systematic-debugging/SKILL.md) | Воспроизвести сбой, изолировать причину, проверить гипотезу, добавить регрессионный тест |
| [verification-before-completion](../.agents/skills/verification-before-completion/SKILL.md) | До заявления о готовности выполнить актуальные проверки и записать результаты |

Используем подход [TDD из каталога skills.sh](https://skills.sh/mattpocock/skills/tdd). На примере замера сначала проверяем один пользовательский путь «добавил размер → вижу подпись». Следующим циклом проверяем изменение подписи. Для экспорта проверяем содержимое полученного изображения, а не только вызов функции скачивания. Отдельная установка второго TDD-навыка не нужна.
